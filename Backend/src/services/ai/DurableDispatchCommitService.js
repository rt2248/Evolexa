const defaultPool = require("../../configs/db");
const { withTransaction } = require("../../models/files/ai");
const {
    lockLeaseForAdmission,
    validateString,
    validateUuid
} = require("../../models/files/ai/aiAdmissionLease.model");
const { AiError } = require("./contracts/errors/AiError");
const { LeaseFencedError } = require("./LeaseFencingEngine");

/**
 * Base dispatch commit domain error extending the normalized AiError taxonomy.
 */
class DispatchError extends AiError {
    constructor(message, options = {}) {
        super(message, {
            code: options.code || "AI_DISPATCH_ERROR",
            statusCode: options.statusCode || 500,
            ...options
        });
    }
}

/**
 * Thrown when an attempt or parent usage request cannot be found (HTTP 404).
 */
class DispatchNotFoundError extends DispatchError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_DISPATCH_NOT_FOUND",
            statusCode: 404,
            publicMessage: "The specified dispatch attempt or usage request was not found.",
            ...options
        });
    }
}

/**
 * Thrown when an attempt is in a conflict state or foreign parent request (HTTP 409).
 */
class DispatchConflictError extends DispatchError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_DISPATCH_CONFLICT",
            statusCode: 409,
            publicMessage: "The dispatch attempt is conflicted or registered under a different identity.",
            ...options
        });
    }
}

/**
 * Thrown when an attempt has already been authorized for provider transmission (HTTP 409).
 * Crucial invariant: Never allow re-dispatching an already authorized attempt.
 */
class DispatchAlreadyAuthorizedError extends DispatchError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_DISPATCH_ALREADY_AUTHORIZED",
            statusCode: 409,
            publicMessage: "The dispatch attempt has already been authorized for provider transmission.",
            ...options
        });
        this.attemptId = options.attemptId || null;
        this.dispatchAttemptStartedAt = options.dispatchAttemptStartedAt || null;
    }
}

/**
 * Thrown when an attempt is in an invalid lifecycle state (e.g. already terminal) (HTTP 400).
 */
class DispatchTransitionError extends DispatchError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_DISPATCH_INVALID_TRANSITION",
            statusCode: 400,
            publicMessage: "The dispatch attempt is not in a valid state for dispatch authorization.",
            ...options
        });
    }
}

/**
 * Thrown when the transaction commit fails (HTTP 500).
 */
class DispatchCommitError extends DispatchError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_DISPATCH_COMMIT_ERROR",
            statusCode: 500,
            publicMessage: "Failed to durably commit the dispatch attempt authorization.",
            ...options
        });
    }
}

/**
 * Thrown when transaction commit outcome is uncertain due to socket disconnect or timeout (HTTP 503).
 * Invariant: Caller must never initiate provider transmission upon ambiguous commit.
 */
class DispatchCommitAmbiguousError extends DispatchError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_DISPATCH_COMMIT_AMBIGUOUS",
            statusCode: 503,
            publicMessage: "Dispatch commit outcome was uncertain due to database connection loss. Provider transmission is forbidden.",
            ...options
        });
    }
}

/**
 * Thrown when dispatch authorization is cancelled via AbortSignal (HTTP 499).
 */
class DispatchCancellationError extends DispatchError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_CANCELLATION",
            statusCode: 499,
            publicMessage: "The dispatch authorization request was cancelled.",
            ...options
        });
        this.isCommitted = Boolean(options.isCommitted);
    }
}

/**
 * Unit 6 — Durable Dispatch Commit Service.
 *
 * Responsibilities:
 * 1. Establishes the durable boundary between an admitted, prepared request and an authorized provider transmission.
 * 2. Enforces the frozen invariant: prepared -> dispatched_pending must commit in PostgreSQL before any network I/O.
 * 3. Enforces Level 1 lease fencing and local monotonic clock authority assertion.
 * 4. Executes atomic Level 3 CAS with parent-request and instance-identity predicates.
 * 5. Returns a durable authorization descriptor strictly after PostgreSQL transaction COMMIT succeeds.
 * 6. Fails closed on zero-row updates, rollbacks, ambiguous commits, and caller cancellations.
 */
class DurableDispatchCommitService {
    /**
     * @param {object} options
     * @param {import('./LeaseFencingEngine').LeaseFencingEngine} options.leaseFencingEngine - Mandatory active lease engine.
     * @param {import('pg').Pool} [options.pool=defaultPool] - PostgreSQL connection pool.
     * @param {number} [options.safetyBufferMs=1000] - Monotonic authority safety buffer in ms.
     */
    constructor({
        leaseFencingEngine,
        pool = defaultPool,
        safetyBufferMs = 1000
    } = {}) {
        if (!leaseFencingEngine || typeof leaseFencingEngine.assertActiveCoordinator !== "function") {
            throw new TypeError("DurableDispatchCommitService requires an active LeaseFencingEngine instance.");
        }
        this.leaseFencingEngine = leaseFencingEngine;
        this._pool = pool;
        this._safetyBufferMs = safetyBufferMs;
    }

    /**
     * Atomically commits dispatch authorization for a prepared attempt.
     *
     * @param {object} params
     * @param {string} params.usageRequestId - UUID of parent usage request.
     * @param {string} params.attemptId - UUID of dispatch attempt.
     * @param {AbortSignal} [params.signal] - Optional cancellation signal.
     * @param {number} [params.safetyBufferMs] - Optional override for safety buffer.
     * @param {Function} [params._internalHook] - Test instrumentation hook for simulating mid-transaction races.
     * @returns {Promise<{ authorized: boolean, usageRequestId: string, attemptId: string, attemptSequence: number, attemptState: string, instanceId: string, dispatchAttemptStartedAt: Date, committedAt: Date }>}
     */
    async commitDispatchAuthorization({
        usageRequestId,
        attemptId,
        signal = null,
        safetyBufferMs = this._safetyBufferMs,
        _internalHook = null
    }) {
        // 1. Validate supplied identifiers
        const validUsageRequestId = validateUuid(usageRequestId, "usageRequestId", true);
        const validAttemptId = validateUuid(attemptId, "attemptId", true);

        // 2. Check cancellation before acquiring transaction resources
        if (signal && signal.aborted) {
            throw new DispatchCancellationError("Dispatch authorization aborted prior to transaction start.", {
                usageRequestId: validUsageRequestId,
                attemptId: validAttemptId
            });
        }

        // 3. Fast-fail local guard: assert local coordinator authority under monotonic clock
        this.leaseFencingEngine.assertActiveCoordinator(safetyBufferMs);

        // 4. Begin transaction using withTransaction helper
        let updatedRow = null;

        try {
            updatedRow = await withTransaction(async (client) => {
                // 5. Acquire Level 1 singleton lease exclusive row lock (FOR UPDATE)
                const lockedLease = await lockLeaseForAdmission(client);
                if (!lockedLease) {
                    throw new LeaseFencedError("Admission coordinator lease row not found in database.");
                }

                // 6. Validate database-authoritative lease identity, owner token, epoch, state, expiry
                const localInstanceId = this.leaseFencingEngine.instanceId;
                const localOwnerToken = this.leaseFencingEngine.ownerToken;
                const localEpoch = this.leaseFencingEngine.leaseEpoch !== undefined
                    ? this.leaseFencingEngine.leaseEpoch
                    : this.leaseFencingEngine.currentEpoch;

                if (
                    lockedLease.instance_id !== localInstanceId ||
                    lockedLease.owner_token !== localOwnerToken ||
                    Number(lockedLease.lease_epoch) !== Number(localEpoch) ||
                    lockedLease.lease_state !== "active"
                ) {
                    if (typeof this.leaseFencingEngine._handleFencedOut === "function") {
                        this.leaseFencingEngine._handleFencedOut("DATABASE_AUTHORITATIVE_LEASE_MISMATCH");
                    }
                    throw new LeaseFencedError(
                        `Lease ownership validation failed on locked singleton row. Database state: epoch=${lockedLease.lease_epoch}, state=${lockedLease.lease_state}, owner=${lockedLease.owner_token}. Local state: epoch=${localEpoch}, owner=${localOwnerToken}.`
                    );
                }

                // Authoritative database-side lease expiration check using PostgreSQL NOW()
                const expCheckRes = await client.query(
                    "SELECT (NOW() >= $1::timestamptz) AS is_expired;",
                    [lockedLease.lease_expires_at]
                );
                if (expCheckRes.rows[0]?.is_expired) {
                    if (typeof this.leaseFencingEngine._handleFencedOut === "function") {
                        this.leaseFencingEngine._handleFencedOut("DATABASE_AUTHORITATIVE_LEASE_EXPIRED");
                    }
                    throw new LeaseFencedError(
                        `Authoritative database lease has expired at ${lockedLease.lease_expires_at}.`
                    );
                }

                // Test instrumentation hook (e.g. for concurrency, abortion, or failure simulation)
                if (typeof _internalHook === "function") {
                    await _internalHook(client);
                }

                // 7. Revalidate cancellation before dispatch authorization inside transaction
                if (signal && signal.aborted) {
                    throw new DispatchCancellationError("Dispatch authorization aborted during transaction execution.", {
                        isCommitted: false,
                        usageRequestId: validUsageRequestId,
                        attemptId: validAttemptId
                    });
                }

                // 8. Execute parameterized conditional CAS update on Level 3
                const updateQuery = `
                    UPDATE ai_dispatch_attempts
                    SET attempt_state = 'dispatched_pending',
                        dispatch_attempt_started_at = NOW(),
                        updated_at = NOW()
                    WHERE id = $1::uuid
                      AND usage_request_id = $2::uuid
                      AND instance_id = $3
                      AND attempt_state = 'prepared'
                    RETURNING *;
                `;
                const res = await client.query(updateQuery, [
                    validAttemptId,
                    validUsageRequestId,
                    localInstanceId
                ]);

                // 9. Require exactly one returned row
                if (res.rows.length === 1) {
                    return res.rows[0];
                }

                // 10. If no row returned, perform non-locking diagnostic read and raise appropriate error
                await this._diagnoseCasMiss(client, validAttemptId, validUsageRequestId, localInstanceId);
            }, this._pool);
        } catch (err) {
            // Preserve domain errors and lease fenced errors
            if (err instanceof DispatchError || err instanceof LeaseFencedError) {
                throw err;
            }
            // Classify commit failure or ambiguous commit
            if (err.rollbackError || (err.message && (err.message.includes("COMMIT") || err.message.includes("terminat") || err.message.includes("connection")))) {
                throw new DispatchCommitAmbiguousError(
                    `Commit outcome was uncertain due to database connection failure: ${err.message}`,
                    {
                        originalError: err,
                        usageRequestId: validUsageRequestId,
                        attemptId: validAttemptId
                    }
                );
            }
            throw new DispatchCommitError(`Dispatch transaction failed: ${err.message}`, {
                originalError: err,
                usageRequestId: validUsageRequestId,
                attemptId: validAttemptId
            });
        }

        // Check cancellation after commit but before descriptor delivery:
        // Commit has succeeded, but caller cancelled or disconnected.
        // Return no authorization so no provider transmission is triggered.
        if (signal && signal.aborted) {
            throw new DispatchCancellationError(
                "Request was cancelled after database commit succeeded. Authorization descriptor delivery suppressed.",
                {
                    isCommitted: true,
                    usageRequestId: validUsageRequestId,
                    attemptId: validAttemptId
                }
            );
        }

        // 12. Return the authorization descriptor only after COMMIT succeeds
        return {
            authorized: true,
            usageRequestId: updatedRow.usage_request_id,
            attemptId: updatedRow.id,
            attemptSequence: updatedRow.attempt_sequence,
            attemptState: updatedRow.attempt_state,
            instanceId: updatedRow.instance_id,
            dispatchAttemptStartedAt: updatedRow.dispatch_attempt_started_at,
            committedAt: new Date()
        };
    }

    /**
     * Diagnostic non-locking read to classify why conditional CAS returned 0 rows.
     * Does not acquire row locks or violate the lock hierarchy.
     *
     * @private
     */
    async _diagnoseCasMiss(client, attemptId, usageRequestId, instanceId) {
        const diagRes = await client.query(
            "SELECT * FROM ai_dispatch_attempts WHERE id = $1::uuid;",
            [attemptId]
        );
        const attempt = diagRes.rows[0];

        if (!attempt) {
            const reqRes = await client.query(
                "SELECT id FROM ai_usage_requests WHERE id = $1::uuid;",
                [usageRequestId]
            );
            if (!reqRes.rows[0]) {
                throw new DispatchNotFoundError(
                    `Parent usage request with ID '${usageRequestId}' not found.`
                );
            }
            throw new DispatchNotFoundError(
                `Dispatch attempt with ID '${attemptId}' not found under usage request '${usageRequestId}'.`
            );
        }

        if (attempt.usage_request_id !== usageRequestId) {
            throw new DispatchConflictError(
                `Dispatch attempt '${attemptId}' belongs to usage request '${attempt.usage_request_id}', not '${usageRequestId}'.`,
                { attemptId, usageRequestId }
            );
        }

        if (attempt.instance_id !== instanceId) {
            throw new DispatchConflictError(
                `Dispatch attempt '${attemptId}' is registered to instance '${attempt.instance_id}', not local instance '${instanceId}'.`,
                { attemptId, instanceId, registeredInstanceId: attempt.instance_id }
            );
        }

        if (attempt.attempt_state === "dispatched_pending") {
            throw new DispatchAlreadyAuthorizedError(
                `Dispatch attempt '${attemptId}' has already been authorized (started_at: ${attempt.dispatch_attempt_started_at}).`,
                {
                    attemptId,
                    attemptState: attempt.attempt_state,
                    dispatchAttemptStartedAt: attempt.dispatch_attempt_started_at
                }
            );
        }

        if (attempt.attempt_state === "transport_settled") {
            throw new DispatchTransitionError(
                `Cannot authorize dispatch for attempt '${attemptId}' in terminal state '${attempt.attempt_state}' (outcome: '${attempt.provider_outcome_state}').`,
                {
                    attemptId,
                    attemptState: attempt.attempt_state,
                    providerOutcomeState: attempt.provider_outcome_state
                }
            );
        }

        throw new DispatchTransitionError(
            `Cannot authorize dispatch for attempt '${attemptId}': expected state 'prepared', found '${attempt.attempt_state}'.`,
            { attemptId, attemptState: attempt.attempt_state }
        );
    }
}

module.exports = {
    DurableDispatchCommitService,
    DispatchError,
    DispatchNotFoundError,
    DispatchConflictError,
    DispatchAlreadyAuthorizedError,
    DispatchTransitionError,
    DispatchCommitError,
    DispatchCommitAmbiguousError,
    DispatchCancellationError,
    LeaseFencedError
};
