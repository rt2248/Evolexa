const crypto = require("crypto");
const defaultPool = require("../../configs/db");
const {
    ensureSingletonRow,
    lockLeaseForAdmission,
    acquireLeaseCas,
    renewHeartbeatFenced,
    transitionToDrainingFenced,
    releaseLeaseFenced,
    getLease,
    validateString,
    validateUuid,
    validateIntegerBounds
} = require("../../models/files/ai/aiAdmissionLease.model");
const { AiError } = require("./contracts/errors/AiError");

/**
 * Default monotonic clock function using Node.js high-resolution performance timer.
 * Immune to application wall-clock adjustments, leap seconds, and NTP clock steps.
 *
 * @returns {number} Monotonic time in milliseconds.
 */
const defaultMonotonicClock = () => performance.now();

/**
 * Valid runtime lifecycle states for the Lease Fencing Engine.
 */
const ENGINE_STATES = Object.freeze({
    UNINITIALIZED: "UNINITIALIZED",
    STANDBY: "STANDBY",
    ACTIVE_COORDINATOR: "ACTIVE_COORDINATOR",
    DRAINING: "DRAINING",
    RELEASED: "RELEASED",
    FENCED_OUT: "FENCED_OUT"
});

/**
 * Base lease fencing domain error extending the normalized AiError taxonomy.
 */
class LeaseFencingError extends AiError {
    constructor(message, options = {}) {
        super(message, options);
    }
}

/**
 * Thrown when an operation is attempted by a coordinator that has been fenced out,
 * superseded by a newer epoch, expired, or failed local authority assertions (HTTP 409).
 */
class LeaseFencedError extends LeaseFencingError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_LEASE_FENCED",
            statusCode: 409,
            ...options
        });
    }
}

/**
 * Thrown when an explicit lease acquisition requirement is contested by an active,
 * unexpired coordinator lease held by another instance (HTTP 409).
 */
class LeaseContestedError extends LeaseFencingError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_LEASE_CONTESTED",
            statusCode: 409,
            ...options
        });
    }
}

/**
 * LeaseFencingEngine
 *
 * Centralized, PostgreSQL-authoritative lease fencing orchestrator for the AI admission coordinator.
 * Manages monotonic epoch fencing, single-tick background heartbeat renewals, conservative deadline tracking
 * for ambiguous database failures, graceful draining, voluntary release, and local authority assertions.
 *
 * Monotonic Deadline Tracking Architecture:
 * - Application wall-clock timestamps (Date.now()) are strictly decoupled from coordinator authority decisions.
 * - Local authority deadlines are derived from pre-query monotonic timestamps (t0), configured TTL, and
 *   conservative safety margins (Profile C1: 17s).
 * - Database round-trip latency is fully accounted for by anchoring the authority window at query dispatch (t0),
 *   never starting a fresh TTL when the database response returns.
 * - If round-trip latency consumes the authority window before the query returns, the engine fails closed immediately.
 * - In ambiguous failure states (network drops, query timeouts), authority is never assumed. The engine tracks the
 *   pre-existing monotonic deadline and fails closed to FENCED_OUT once the conservative safety window is reached.
 *
 * Adheres strictly to Lease Profile C1:
 * - Lease TTL: 45 seconds
 * - Heartbeat Cadence: 10 seconds
 * - Standby Detection: 5 seconds
 * - Termination Grace Period: 10 seconds
 * - Kill Allowance: 1 second
 * - Conservative Safety Margin: +17 to +19 seconds
 *
 * Global Lock Order:
 * Level 1 (ai_admission_instance_lease) -> Level 2 (ai_usage_requests) -> Level 3 (ai_dispatch_attempts)
 * Unit 4 operates strictly on Level 1.
 */
class LeaseFencingEngine {
    /**
     * @param {object} [options]
     * @param {string} options.instanceId - Unique identifier for this runtime process.
     * @param {import('pg').Pool} [options.pool] - Optional PostgreSQL pool (defaults to configs/db.js).
     * @param {number} [options.leaseTtlSeconds=45] - Lease TTL in seconds (Profile C1: 45).
     * @param {number} [options.cadenceSeconds=10] - Heartbeat cadence in seconds (Profile C1: 10).
     * @param {string} [options.ownerToken] - Optional pre-allocated UUID owner token.
     * @param {Function} [options.monotonicClock] - Monotonic time source (defaults to performance.now).
     */
    constructor({
        instanceId,
        pool: customPool,
        leaseTtlSeconds = 45,
        cadenceSeconds = 10,
        ownerToken = null,
        monotonicClock = null
    } = {}) {
        this.instanceId = validateString(instanceId, "instanceId", 128, true);
        this.leaseTtlSeconds = validateIntegerBounds(leaseTtlSeconds, "leaseTtlSeconds", 5, 300, true);
        this.cadenceSeconds = validateIntegerBounds(cadenceSeconds, "cadenceSeconds", 1, 60, true);

        if (this.cadenceSeconds >= this.leaseTtlSeconds) {
            throw new RangeError(
                `cadenceSeconds (${this.cadenceSeconds}) must be strictly less than leaseTtlSeconds (${this.leaseTtlSeconds}).`
            );
        }

        this.ownerToken = ownerToken ? validateUuid(ownerToken, "ownerToken", true) : crypto.randomUUID();
        this._pool = customPool || defaultPool;
        this.monotonicClock = typeof monotonicClock === "function" ? monotonicClock : defaultMonotonicClock;

        // In-memory runtime state
        this.state = ENGINE_STATES.UNINITIALIZED;
        this.currentEpoch = null;
        this.lastConfirmedExpiresAt = null;
        this.lastConfirmedHeartbeatAt = null;
        this.lastHeartbeatError = null;

        // Monotonic deadline tracking
        this.monotonicBaseTimestamp = null;
        this.monotonicAuthorityDeadline = null;
        this.monotonicAcquiredAt = null;
        this.monotonicLastRenewedAt = null;

        // Background heartbeat timer and concurrency guards
        this._heartbeatTimer = null;
        this._isTicking = false;
        this._isTransitioning = false;
    }

    /**
     * Bootstraps the singleton lease row in PostgreSQL idempotently.
     * Safe under concurrent multi-node invocation.
     *
     * @returns {Promise<object>} Current snapshot of the singleton lease row.
     */
    async initialize() {
        const row = await ensureSingletonRow(this.instanceId, this._pool);
        if (this.state === ENGINE_STATES.UNINITIALIZED) {
            this.state = ENGINE_STATES.STANDBY;
        }
        return row;
    }

    /**
     * Competes to acquire unowned, expired, or released lease via Compare-And-Swap (CAS).
     * Atomically advances lease_epoch in PostgreSQL upon successful claim.
     *
     * Monotonic Latency Accountability:
     * Records pre-query monotonic timestamp t0. The conservative local authority deadline
     * is anchored at t0 + ttlMs - safetyBufferMs. If database round-trip latency consumes
     * this window (t1 >= conservativeDeadline), the engine fails closed immediately.
     *
     * @param {object} [options]
     * @param {boolean} [options.autoStartHeartbeat=true] - Whether to automatically start background heartbeat loop on win.
     * @param {number} [options.safetyBufferMs=5000] - Safety margin buffer in milliseconds.
     * @returns {Promise<boolean>} True if lease was claimed and authority established, false if contested, unexpired, or latency-exhausted.
     */
    async tryAcquireLease({ autoStartHeartbeat = true, safetyBufferMs = 5000 } = {}) {
        // Prevent reacquisition by active coordinator
        if (this.state === ENGINE_STATES.ACTIVE_COORDINATOR) {
            return false;
        }

        // Generate a fresh owner token for each new acquisition session if previously released or fenced
        if (!this.ownerToken || this.state === ENGINE_STATES.RELEASED || this.state === ENGINE_STATES.FENCED_OUT) {
            this.ownerToken = crypto.randomUUID();
        }

        const t0 = this.monotonicClock();

        let row;
        try {
            row = await acquireLeaseCas(
                {
                    instanceId: this.instanceId,
                    ownerToken: this.ownerToken,
                    leaseTtlSeconds: this.leaseTtlSeconds,
                    cadenceSeconds: this.cadenceSeconds
                },
                this._pool
            );
        } catch (err) {
            // Acquisition failure: do NOT assume ownership, state remains STANDBY
            if (this.state === ENGINE_STATES.UNINITIALIZED) {
                this.state = ENGINE_STATES.STANDBY;
            }
            throw err;
        }

        if (!row) {
            // Contested acquisition: lease is held by another active coordinator or unexpired
            if (this.state === ENGINE_STATES.UNINITIALIZED) {
                this.state = ENGINE_STATES.STANDBY;
            }
            return false;
        }

        const t1 = this.monotonicClock();
        const ttlMs = this.leaseTtlSeconds * 1000;
        const conservativeDeadline = t0 + ttlMs - safetyBufferMs;

        if (t1 >= conservativeDeadline) {
            // Slow acquisition: round-trip latency consumed the conservative authority window.
            // Immediately fail closed: do not assume coordinator authority.
            this.currentEpoch = Number(row.lease_epoch);
            this.lastConfirmedExpiresAt = new Date(row.lease_expires_at);
            this.lastConfirmedHeartbeatAt = new Date(row.last_heartbeat_at);
            this.monotonicBaseTimestamp = t0;
            this.monotonicAuthorityDeadline = conservativeDeadline;
            this._handleFencedOut("Acquisition query round-trip latency exceeded conservative authority deadline.");
            return false;
        }

        // Successfully acquired within conservative monotonic window
        this.currentEpoch = Number(row.lease_epoch);
        this.lastConfirmedExpiresAt = new Date(row.lease_expires_at);
        this.lastConfirmedHeartbeatAt = new Date(row.last_heartbeat_at);
        this.monotonicBaseTimestamp = t0;
        this.monotonicAcquiredAt = t0;
        this.monotonicLastRenewedAt = t0;
        this.monotonicAuthorityDeadline = conservativeDeadline;
        this.state = ENGINE_STATES.ACTIVE_COORDINATOR;
        this.lastHeartbeatError = null;

        if (autoStartHeartbeat) {
            this.startHeartbeatLoop();
        }

        return true;
    }

    /**
     * Executes a single serialized heartbeat renewal tick against PostgreSQL.
     * Fenced against stale epochs, instance ID mismatches, and expired leases.
     *
     * Concurrency Guarantee:
     * Guarantees non-overlapping execution via internal _isTicking mutex guard.
     * Slow ticks are serialized and concurrent calls return false without issuing overlapping SQL queries.
     * Also serializes against local release and draining transitions to prevent misleading ownership states.
     *
     * Monotonic Deadline Guarantee:
     * Records pre-query monotonic timestamp t0. The conservative local authority deadline
     * is anchored at t0 + ttlMs - safetyBufferMs. Round-trip query latency is accounted for.
     *
     * Ambiguous Failure Guarantee:
     * On network timeout or driver error, the engine does not assume ownership was retained or lost.
     * It tracks the previous confirmed monotonic deadline and fails closed (FENCED_OUT) if the
     * monotonic clock has crossed the deadline without confirmed renewal.
     *
     * @param {number} [safetyBufferMs=5000] - Safety margin buffer in milliseconds.
     * @returns {Promise<boolean>} True if heartbeat confirmed by PostgreSQL, false if fenced out or skipped.
     */
    async renewHeartbeat(safetyBufferMs = 5000) {
        // Heartbeat tick serialization & lifecycle guard:
        // Never allow overlapping renewal queries, and do not renew if transitioning or released
        if (this._isTicking || this._isTransitioning) {
            return false;
        }

        if (this.state !== ENGINE_STATES.ACTIVE_COORDINATOR) {
            return false;
        }

        this._isTicking = true;
        const t0 = this.monotonicClock();

        try {
            const row = await renewHeartbeatFenced(
                {
                    instanceId: this.instanceId,
                    ownerToken: this.ownerToken,
                    expectedEpoch: this.currentEpoch,
                    leaseTtlSeconds: this.leaseTtlSeconds
                },
                this._pool
            );

            // Re-verify that local state was not released while the query was in-flight
            if (this.state === ENGINE_STATES.RELEASED) {
                return false;
            }

            if (!row) {
                // Fenced out by PostgreSQL: another node claimed lease (epoch mismatch),
                // lease expired (lease_expires_at < NOW()), or state is no longer 'active'.
                this._handleFencedOut(
                    "Heartbeat rejected by PostgreSQL CAS: epoch mismatch, lease expired, or lease state no longer active."
                );
                return false;
            }

            const t1 = this.monotonicClock();
            const ttlMs = this.leaseTtlSeconds * 1000;
            const conservativeDeadline = t0 + ttlMs - safetyBufferMs;

            if (t1 >= conservativeDeadline) {
                // Slow renewal: round-trip latency consumed the conservative authority window.
                this.lastConfirmedExpiresAt = new Date(row.lease_expires_at);
                this.lastConfirmedHeartbeatAt = new Date(row.last_heartbeat_at);
                this.monotonicBaseTimestamp = t0;
                this.monotonicAuthorityDeadline = conservativeDeadline;
                this._handleFencedOut("Heartbeat renewal round-trip latency exceeded conservative authority deadline.");
                return false;
            }

            // Confirmed renewal: advance confirmed monotonic deadline and timestamps
            this.lastConfirmedExpiresAt = new Date(row.lease_expires_at);
            this.lastConfirmedHeartbeatAt = new Date(row.last_heartbeat_at);
            this.monotonicBaseTimestamp = t0;
            this.monotonicLastRenewedAt = t0;
            this.monotonicAuthorityDeadline = conservativeDeadline;
            this.lastHeartbeatError = null;
            return true;
        } catch (err) {
            // Ambiguous failure: track failure and fail closed if conservative monotonic deadline elapsed
            this._handleAmbiguousHeartbeatFailure(err);
            throw err;
        } finally {
            this._isTicking = false;
        }
    }

    /**
     * Handles ambiguous database errors during heartbeat renewal.
     * Evaluates remaining conservative deadline strictly using the monotonic clock.
     *
     * @private
     */
    _handleAmbiguousHeartbeatFailure(err) {
        this.lastHeartbeatError = err;
        if (this.state === ENGINE_STATES.RELEASED) {
            return;
        }
        const tNow = this.monotonicClock();
        if (
            this.monotonicAuthorityDeadline === null ||
            tNow >= this.monotonicAuthorityDeadline
        ) {
            // Conservative authority deadline has elapsed under monotonic clock: fail closed immediately
            this._handleFencedOut(
                `Heartbeat renewal failed with ambiguous database error and conservative lease deadline elapsed: ${err.message}`
            );
        }
    }

    /**
     * Transitions engine to FENCED_OUT and safely stops the background heartbeat timer.
     * Does not overwrite RELEASED state.
     *
     * @private
     */
    _handleFencedOut(reason) {
        if (this.state === ENGINE_STATES.RELEASED) {
            return;
        }
        this.state = ENGINE_STATES.FENCED_OUT;
        this.stopHeartbeatLoop();
    }

    /**
     * Starts the background heartbeat loop with an unreferenced timer.
     * Handles promise rejections cleanly to prevent unhandled rejections.
     */
    startHeartbeatLoop() {
        if (this._heartbeatTimer) {
            return;
        }

        const intervalMs = this.cadenceSeconds * 1000;
        this._heartbeatTimer = setInterval(async () => {
            try {
                if (this.state !== ENGINE_STATES.ACTIVE_COORDINATOR) {
                    this.stopHeartbeatLoop();
                    return;
                }
                await this.renewHeartbeat();
            } catch (err) {
                // Catch error inside timer callback to prevent unhandled promise rejections.
                // The error is recorded in this.lastHeartbeatError and conservative deadline is enforced.
            }
        }, intervalMs);

        // Unreference timer so it does not block process exit or test runners
        if (typeof this._heartbeatTimer.unref === "function") {
            this._heartbeatTimer.unref();
        }
    }

    /**
     * Safely halts and clears the background heartbeat loop.
     */
    stopHeartbeatLoop() {
        if (this._heartbeatTimer) {
            clearInterval(this._heartbeatTimer);
            this._heartbeatTimer = null;
        }
    }

    /**
     * Local coordinator authority assertion guard.
     *
     * Invariant:
     * Evaluates local coordinator authority strictly using the monotonic clock.
     * Application wall-clock changes or NTP steps cannot affect authority decisions.
     *
     * DOWNSTREAM FENCING NOTE:
     * This assertion is a local memory guard to short-circuit operations early.
     * It is NOT a substitute for downstream atomic database fencing.
     * Unit 6's durable dispatch authorization must enforce the authoritative PostgreSQL lease
     * ownership and epoch contract in SQL.
     *
     * @param {number} [safetyBufferMs=5000] - Conservative margin buffer before lease expiration (ms).
     * @returns {{ instanceId: string, ownerToken: string, epoch: number, expiresAt: Date, monotonicDeadline: number }} Valid descriptor.
     * @throws {LeaseFencedError} If node is not active coordinator or monotonic deadline has passed.
     */
    assertActiveCoordinator(safetyBufferMs = 5000) {
        if (this.state !== ENGINE_STATES.ACTIVE_COORDINATOR) {
            throw new LeaseFencedError(
                `Coordinator authority check failed: engine state is '${this.state}' (epoch: ${this.currentEpoch}).`
            );
        }

        if (this.monotonicBaseTimestamp === null) {
            throw new LeaseFencedError(
                "Coordinator authority check failed: no confirmed monotonic authority baseline recorded."
            );
        }

        const tNow = this.monotonicClock();
        const ttlMs = this.leaseTtlSeconds * 1000;
        const effectiveDeadline = this.monotonicBaseTimestamp + ttlMs - safetyBufferMs;

        if (tNow >= effectiveDeadline) {
            this._handleFencedOut(
                `Lease authority deadline has elapsed under monotonic clock (${safetyBufferMs}ms buffer) without confirmed renewal.`
            );
            throw new LeaseFencedError(
                `Coordinator authority expired or within conservative safety buffer under monotonic clock. Monotonic baseline: ${this.monotonicBaseTimestamp}, now: ${tNow}, deadline: ${effectiveDeadline}.`
            );
        }

        return {
            instanceId: this.instanceId,
            ownerToken: this.ownerToken,
            epoch: this.currentEpoch,
            expiresAt: this.lastConfirmedExpiresAt,
            monotonicDeadline: effectiveDeadline
        };
    }

    /**
     * Fenced transition to 'draining' state during graceful shutdown.
     * Halts heartbeat loop and marks draining_started_at in PostgreSQL.
     * Serialized against concurrent heartbeat operations.
     *
     * @returns {Promise<boolean>} True if draining state was confirmed by database.
     * @throws {LeaseFencedError} If node is not active coordinator or CAS is rejected.
     */
    async drain() {
        if (this.state === ENGINE_STATES.DRAINING) {
            return true;
        }

        if (this.state !== ENGINE_STATES.ACTIVE_COORDINATOR) {
            throw new LeaseFencedError(`Cannot drain coordinator from state '${this.state}'.`);
        }

        this.stopHeartbeatLoop();
        this._isTransitioning = true;
        try {
            const row = await transitionToDrainingFenced(
                {
                    instanceId: this.instanceId,
                    ownerToken: this.ownerToken,
                    expectedEpoch: this.currentEpoch
                },
                this._pool
            );

            if (!row) {
                this._handleFencedOut("Draining transition rejected by database CAS (stale owner or expired lease).");
                throw new LeaseFencedError("Draining transition rejected by database CAS.");
            }

            this.state = ENGINE_STATES.DRAINING;
            return true;
        } finally {
            this._isTransitioning = false;
        }
    }

    /**
     * Voluntary fenced release of the coordinator lease.
     * Halts heartbeat loop, collapses lease_expires_at = NOW(), and resets draining_started_at = NULL.
     * Fenced so a stale owner cannot release a lease claimed by a newer epoch.
     * Serialized against concurrent heartbeat renewals.
     *
     * @returns {Promise<boolean>} True if cleanly released, false if stale or already released.
     */
    async release() {
        if (this.state === ENGINE_STATES.RELEASED) {
            return true;
        }

        this.stopHeartbeatLoop();
        this._isTransitioning = true;

        if (this.state !== ENGINE_STATES.ACTIVE_COORDINATOR && this.state !== ENGINE_STATES.DRAINING) {
            this.state = ENGINE_STATES.RELEASED;
            this._isTransitioning = false;
            return false;
        }

        try {
            const row = await releaseLeaseFenced(
                {
                    instanceId: this.instanceId,
                    ownerToken: this.ownerToken,
                    expectedEpoch: this.currentEpoch
                },
                this._pool
            );

            this.state = ENGINE_STATES.RELEASED;
            this.currentEpoch = null;
            this.lastConfirmedExpiresAt = null;
            this.monotonicBaseTimestamp = null;
            this.monotonicAuthorityDeadline = null;
            this.monotonicAcquiredAt = null;
            this.monotonicLastRenewedAt = null;

            if (!row) {
                // Stale release rejected by database: newer owner or already expired
                return false;
            }

            return true;
        } finally {
            this._isTransitioning = false;
        }
    }

    /**
     * Inspects current in-memory coordinator status and PostgreSQL singleton lease snapshot.
     *
     * @returns {Promise<object>} Comprehensive status descriptor.
     */
    async getStatus() {
        let dbSnapshot = null;
        try {
            dbSnapshot = await getLease(this._pool);
        } catch (err) {
            dbSnapshot = { error: err.message };
        }

        const tNow = this.monotonicClock();
        const ttlMs = this.leaseTtlSeconds * 1000;
        const monotonicRemainingMs = this.monotonicBaseTimestamp !== null
            ? Math.max(0, (this.monotonicBaseTimestamp + ttlMs) - tNow)
            : null;

        return {
            instanceId: this.instanceId,
            ownerToken: this.ownerToken,
            state: this.state,
            currentEpoch: this.currentEpoch,
            lastConfirmedExpiresAt: this.lastConfirmedExpiresAt ? this.lastConfirmedExpiresAt.toISOString() : null,
            lastConfirmedHeartbeatAt: this.lastConfirmedHeartbeatAt ? this.lastConfirmedHeartbeatAt.toISOString() : null,
            monotonicBaseTimestamp: this.monotonicBaseTimestamp,
            monotonicAuthorityDeadline: this.monotonicAuthorityDeadline,
            monotonicRemainingMs,
            isHeartbeatActive: Boolean(this._heartbeatTimer),
            isTicking: this._isTicking,
            lastHeartbeatError: this.lastHeartbeatError ? this.lastHeartbeatError.message : null,
            dbLease: dbSnapshot
        };
    }
}

module.exports = {
    LeaseFencingEngine,
    LeaseFencedError,
    LeaseContestedError,
    ENGINE_STATES,
    lockLeaseForAdmission,
    defaultMonotonicClock
};
