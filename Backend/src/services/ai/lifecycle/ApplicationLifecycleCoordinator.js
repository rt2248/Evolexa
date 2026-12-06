/**
 * @file ApplicationLifecycleCoordinator.js
 * @description Master application lifecycle, health probe, and graceful shutdown coordinator.
 *
 * Phase 1.10 — Unit 10: Service Wiring, Health Probes & Graceful Shutdown.
 *
 * Architectural Invariants:
 * 1. Explicit State Machine: Enforces linear lifecycle transitions:
 *    STARTING -> READY -> DRAINING -> TERMINATING -> TERMINATED (or FAILED).
 * 2. Idempotent Shutdown: Multiple SIGTERM/SIGINT signals return the exact same in-flight
 *    shutdown promise without starting competing teardowns.
 * 3. 7,500ms Sequential Phase Budget & 9,000ms Hard Safety Deadline:
 *    Phase 1 (500ms) -> Phase 2 (250ms) -> Phases 3-4 (5000ms) -> Phase 5 (500ms) -> Phase 6 (1250ms).
 *    Leaves 1,500ms internal safety margin before the 9,000ms hard safety deadline, which leaves
 *    1,000ms external safety margin before the 10,000ms supervisor termination grace.
 * 4. Active AI Stream Interception & Bounded Teardown:
 *    Wraps StreamTeardownManager.manageStream() to register all returned sessions synchronously,
 *    rejects new stream dispatch during draining, and coordinates session.abort() within the 5,000ms budget.
 * 5. Underlying Operation Safety:
 *    Does not represent timeout as cancellation; unconfirmed lease drain/release mutations are classified
 *    as ambiguous and result in non-zero exit codes.
 * 6. Health & Probe Isolation:
 *    Liveness and Readiness checks are 100% in-memory, consuming zero AI quota and zero PostgreSQL queries.
 */

const crypto = require("crypto");
const defaultPool = require("../../../configs/db");
const { StreamTeardownError } = require("../StreamTeardownManager");

/**
 * Valid lifecycle states of the application runtime.
 */
const LIFECYCLE_STATES = Object.freeze({
    STARTING: "STARTING",
    READY: "READY",
    DRAINING: "DRAINING",
    TERMINATING: "TERMINATING",
    TERMINATED: "TERMINATED",
    FAILED: "FAILED"
});

/**
 * Standard phase budget timeouts in milliseconds.
 * Total bounded phase sum: 500 + 250 + 5000 + 500 + 1250 = 7,500ms.
 */
const DEFAULT_PHASE_TIMEOUTS = Object.freeze({
    PHASE1_DRAIN_MS: 500,
    PHASE2_SERVER_CLOSE_MS: 250,
    PHASE3_STREAM_TEARDOWN_MS: 5000,
    PHASE5_LEASE_RELEASE_MS: 500,
    PHASE6_POOL_END_MS: 1250
});

const DEFAULT_HARD_DEADLINE_MS = 9000;

/**
 * Bounded Promise timeout wrapper that distinguishes caller-wait timeout from underlying execution.
 * Attaches a passive rejection handler to absorb late background errors if timed out.
 *
 * @param {Promise} promise - Target asynchronous operation.
 * @param {number} ms - Timeout duration in milliseconds.
 * @param {string} timeoutErrorMsg - Error message on timeout.
 * @param {Object} timers - Timer implementations ({ setTimeout, clearTimeout }).
 * @returns {Promise} Resolves with target result or rejects with timeout error.
 */
function withTimeout(promise, ms, timeoutErrorMsg, timers = global) {
    let timerId;
    let timedOut = false;

    // Passive catch handler absorbing late background rejections if caller wait timed out
    promise.catch(() => {
        // Late background rejection observed and suppressed to avoid unhandled rejection
    });

    const timeoutPromise = new Promise((_, reject) => {
        timerId = timers.setTimeout(() => {
            timedOut = true;
            const err = new Error(timeoutErrorMsg);
            err.code = "OPERATION_TIMEOUT";
            reject(err);
        }, ms);
    });

    return Promise.race([
        promise.finally(() => {
            timers.clearTimeout(timerId);
        }),
        timeoutPromise
    ]);
}

class ApplicationLifecycleCoordinator {
    /**
     * @param {Object} [options]
     * @param {import('pg').Pool} [options.pool=defaultPool] - PostgreSQL connection pool singleton.
     * @param {import('../LeaseFencingEngine').LeaseFencingEngine} [options.leaseFencingEngine=null] - Unit 4 lease engine.
     * @param {import('../StreamTeardownManager').StreamTeardownManager} [options.streamTeardownManager=null] - Unit 7 teardown manager.
     * @param {string} [options.instanceId=null] - Unique node instance identifier.
     * @param {Function} [options.exitFn=process.exit] - Exit function seam for testing.
     * @param {Function} [options.clock=Date.now] - Clock function seam.
     * @param {Object} [options.timers=global] - Timer implementation seam.
     * @param {number} [options.hardDeadlineMs=9000] - Hard safety cutoff in milliseconds.
     * @param {Object} [options.phaseTimeouts=DEFAULT_PHASE_TIMEOUTS] - Per-phase timeout overrides.
     */
    constructor({
        pool = defaultPool,
        leaseFencingEngine = null,
        streamTeardownManager = null,
        instanceId = null,
        exitFn = null,
        clock = null,
        timers = null,
        hardDeadlineMs = DEFAULT_HARD_DEADLINE_MS,
        phaseTimeouts = DEFAULT_PHASE_TIMEOUTS
    } = {}) {
        this._pool = pool;
        this._leaseFencingEngine = leaseFencingEngine;
        this._streamTeardownManager = streamTeardownManager;
        this._instanceId = instanceId || (typeof process !== "undefined" && process.env?.INSTANCE_ID) || crypto.randomUUID();

        this._exit = typeof exitFn === "function" ? exitFn : (code) => process.exit(code);
        this._clock = typeof clock === "function" ? clock : () => Date.now();
        this._timers = timers || global;
        this._setTimeout = this._timers.setTimeout.bind(this._timers);
        this._clearTimeout = this._timers.clearTimeout.bind(this._timers);

        this._hardDeadlineMs = hardDeadlineMs;
        this._phaseTimeouts = { ...DEFAULT_PHASE_TIMEOUTS, ...phaseTimeouts };

        // Lifecycle state
        this._state = LIFECYCLE_STATES.STARTING;
        this._isRecovered = false;
        this._isShuttingDown = false;
        this._shutdownPromise = null;
        this._server = null;

        // Resource & request registries
        this._activeRequests = 0;
        this._activeStreams = new Set();

        // Shutdown diagnostics & safety timer
        this._hardDeadlineTimer = null;
        this._isHardDeadlineFired = false;
        this._signalListenersRegistered = false;
        this._diagnostics = {
            startedAt: this._clock(),
            recoveryCompletedAt: null,
            readyAt: null,
            shutdownStartedAt: null,
            shutdownCompletedAt: null,
            ambiguousDrain: false,
            ambiguousRelease: false,
            poolShutdownFailed: false,
            hungStreams: 0,
            uncleanShutdown: false
        };
    }

    get state() {
        return this._state;
    }

    get isReady() {
        return this._state === LIFECYCLE_STATES.READY && !this._isShuttingDown && this._isRecovered;
    }

    get isShuttingDown() {
        return this._isShuttingDown;
    }

    get isRecovered() {
        return this._isRecovered;
    }

    get instanceId() {
        return this._instanceId;
    }

    get activeRequests() {
        return this._activeRequests;
    }

    get activeStreamsCount() {
        return this._activeStreams.size;
    }

    get diagnostics() {
        return { ...this._diagnostics };
    }

    get leaseFencingEngine() {
        return this._leaseFencingEngine;
    }

    /**
     * Attaches the created HTTP server instance after listener binding.
     * @param {import('http').Server} server
     */
    attachServer(server) {
        this._server = server;
    }

    /**
     * Marks startup recovery as completed with zero unresolvable attempts.
     */
    markRecoveryComplete() {
        this._isRecovered = true;
        this._diagnostics.recoveryCompletedAt = this._clock();
    }

    /**
     * Transitions the application to READY state once all bootstrap steps succeed.
     */
    markReady() {
        if (!this._isRecovered) {
            throw new Error("Cannot transition to READY before startup crash recovery has completed successfully.");
        }
        if (this._isShuttingDown) {
            throw new Error("Cannot transition to READY: application is currently shutting down.");
        }
        this._state = LIFECYCLE_STATES.READY;
        this._diagnostics.readyAt = this._clock();
    }

    /**
     * Tracks an active HTTP request in-flight count.
     * @param {Object} req - Express request
     * @param {Object} res - Express response
     */
    trackRequest(req, res) {
        this._activeRequests++;
        let decremented = false;

        const onFinishOrClose = () => {
            if (!decremented) {
                decremented = true;
                this._activeRequests = Math.max(0, this._activeRequests - 1);
            }
        };

        if (res && typeof res.once === "function") {
            res.once("finish", onFinishOrClose);
            res.once("close", onFinishOrClose);
        }
    }

    /**
     * Wraps the public manageStream method on StreamTeardownManager to intercept,
     * register, and track every created StreamSession without prototype monkey-patching.
     *
     * @param {import('../StreamTeardownManager').StreamTeardownManager} manager
     * @returns {import('../StreamTeardownManager').StreamTeardownManager} The wrapped manager
     */
    wrapStreamTeardownManager(manager) {
        if (!manager || typeof manager.manageStream !== "function") {
            throw new TypeError("wrapStreamTeardownManager requires a valid StreamTeardownManager instance.");
        }

        const originalManageStream = manager.manageStream.bind(manager);
        const self = this;

        manager.manageStream = function wrappedManageStream(params) {
            if (
                self._isShuttingDown ||
                self._state === LIFECYCLE_STATES.DRAINING ||
                self._state === LIFECYCLE_STATES.TERMINATING ||
                self._state === LIFECYCLE_STATES.TERMINATED
            ) {
                throw new StreamTeardownError("Cannot initiate stream: server is shutting down.", {
                    code: "AI_SERVER_SHUTTING_DOWN",
                    statusCode: 503,
                    publicMessage: "AI streaming service is shutting down."
                });
            }

            const session = originalManageStream(params);
            self._registerActiveSession(session);
            return session;
        };

        return manager;
    }

    /**
     * Synchronously registers an active stream session and unregisters it upon terminal teardown.
     * @private
     */
    _registerActiveSession(session) {
        if (!session || typeof session.abort !== "function") {
            return;
        }

        this._activeStreams.add(session);

        const unregister = () => {
            this._activeStreams.delete(session);
        };

        if (session.teardownPromise && typeof session.teardownPromise.then === "function") {
            session.teardownPromise.then(unregister, unregister).catch(() => {});
        } else if (session.resultPromise && typeof session.resultPromise.finally === "function") {
            session.resultPromise.finally(unregister).catch(() => {});
        }
    }

    /**
     * Registers process signal listeners for SIGTERM and SIGINT idempotently.
     */
    registerSignalHandlers() {
        if (this._signalListenersRegistered) {
            return;
        }
        this._signalListenersRegistered = true;

        const onSignal = (signal) => {
            console.log(`[LIFECYCLE] Received termination signal ${signal}. Initiating graceful shutdown.`);
            this.shutdown(signal).catch((err) => {
                console.error(`[LIFECYCLE_FATAL] Error during shutdown execution: ${err.message}`, err);
            });
        };

        if (typeof process !== "undefined" && typeof process.on === "function") {
            process.on("SIGTERM", () => onSignal("SIGTERM"));
            process.on("SIGINT", () => onSignal("SIGINT"));
        }
    }

    /**
     * HTTP Handler: GET /health/live
     * Pure in-memory check. Never touches PostgreSQL or AI providers.
     */
    handleLiveness(req, res) {
        if (
            this._state === LIFECYCLE_STATES.TERMINATING ||
            this._state === LIFECYCLE_STATES.TERMINATED ||
            this._state === LIFECYCLE_STATES.FAILED
        ) {
            return res.status(503).json({
                status: "not_alive",
                reason: this._state
            });
        }

        return res.status(200).json({
            status: "alive",
            uptime: typeof process !== "undefined" && process.uptime ? process.uptime() : 0,
            timestamp: this._clock()
        });
    }

    /**
     * HTTP Handler: GET /health/ready
     * Reflects authoritative startup, recovery, and pool readiness.
     */
    handleReadiness(req, res) {
        if (
            this._state !== LIFECYCLE_STATES.READY ||
            this._isShuttingDown ||
            !this._isRecovered
        ) {
            const reason = this._isShuttingDown
                ? "SERVER_SHUTTING_DOWN"
                : (this._state === LIFECYCLE_STATES.STARTING ? "SERVER_STARTING" : this._state);

            return res.status(503).json({
                status: "not_ready",
                reason
            });
        }

        if (this._pool && (this._pool.ending || this._pool.ended)) {
            return res.status(503).json({
                status: "not_ready",
                reason: "POOL_SHUTTING_DOWN"
            });
        }

        const leaseState = this._leaseFencingEngine ? this._leaseFencingEngine.state : "UNKNOWN";
        const isCoordinator = leaseState === "ACTIVE_COORDINATOR";

        return res.status(200).json({
            status: "ready",
            instanceId: this._instanceId,
            leaseState,
            isCoordinator,
            activeRequests: this._activeRequests,
            activeStreams: this._activeStreams.size
        });
    }

    /**
     * Aborts startup sequence upon failure and performs bounded defensive cleanup.
     *
     * @param {Error} err - Root failure cause.
     * @param {Object} [options]
     * @param {string} [options.stage="STARTUP"] - Lifecycle stage at failure.
     * @returns {Promise<{ diagnostic: Object, cleanupStatus: string }>}
     */
    async abortStartup(err, { stage = "STARTUP" } = {}) {
        this._state = LIFECYCLE_STATES.FAILED;
        const diagnostic = {
            stage,
            error: err?.message || String(err),
            stack: err?.stack || null,
            timestamp: this._clock()
        };
        console.error(`[LIFECYCLE_FATAL] Application startup failed during stage '${stage}': ${diagnostic.error}`);

        let leaseReleaseConfirmed = false;
        let leaseReleaseAttempted = false;

        // If lease engine was initialized, stop heartbeat and attempt bounded release if active
        if (this._leaseFencingEngine) {
            if (typeof this._leaseFencingEngine.stopHeartbeatLoop === "function") {
                this._leaseFencingEngine.stopHeartbeatLoop();
            }

            if (this._leaseFencingEngine.state === "ACTIVE_COORDINATOR" || this._leaseFencingEngine.state === "DRAINING") {
                leaseReleaseAttempted = true;
                try {
                    const released = await withTimeout(
                        this._leaseFencingEngine.release(),
                        this._phaseTimeouts.PHASE5_LEASE_RELEASE_MS,
                        "Startup abort lease release timed out",
                        this._timers
                    );
                    leaseReleaseConfirmed = Boolean(released);
                } catch (releaseErr) {
                    console.warn(
                        `[LIFECYCLE_WARN] Lease release during startup abort failed or timed out: ${releaseErr.message}. Relying on 45s TTL expiry.`
                    );
                }
            }
        }

        // Attempt bounded pool termination (500ms)
        if (this._pool && typeof this._pool.end === "function" && !this._pool.ending && !this._pool.ended) {
            try {
                await withTimeout(
                    this._pool.end(),
                    500,
                    "Startup abort pool end timed out",
                    this._timers
                );
            } catch {
                // Ignore pool end errors during abort
            }
        }

        const cleanupStatus = leaseReleaseConfirmed
            ? "LEASE_RELEASE_CONFIRMED"
            : (leaseReleaseAttempted ? "LEASE_RELEASE_AMBIGUOUS_TTL_FALLBACK" : "NO_LEASE_ACQUIRED");

        console.error(`[LIFECYCLE_FATAL] Startup abort cleanup status: ${cleanupStatus}`);
        this._exit(1);
        return { diagnostic, cleanupStatus };
    }

    /**
     * Arms the unref'd 9,000ms hard safety deadline timer.
     * @private
     */
    _armHardDeadline(ms) {
        if (this._hardDeadlineTimer) {
            return;
        }

        this._hardDeadlineTimer = this._setTimeout(() => {
            this._isHardDeadlineFired = true;
            this._state = LIFECYCLE_STATES.FAILED;
            this._diagnostics.uncleanShutdown = true;
            console.error(
                `[LIFECYCLE_FATAL] Graceful shutdown exceeded hard deadline of ${ms}ms. Forcing process exit.`
            );
            this._exit(1);
        }, ms);

        if (this._hardDeadlineTimer && typeof this._hardDeadlineTimer.unref === "function") {
            this._hardDeadlineTimer.unref();
        }
    }

    /**
     * Clears the hard deadline timer upon completion.
     * @private
     */
    _clearHardDeadline() {
        if (this._hardDeadlineTimer) {
            this._clearTimeout(this._hardDeadlineTimer);
            this._hardDeadlineTimer = null;
        }
    }

    /**
     * Coordinates the phased, bounded graceful shutdown sequence idempotently.
     *
     * @param {string} [reason="MANUAL"] - Triggering signal or reason.
     * @returns {Promise<Object>} Final shutdown diagnostic summary.
     */
    shutdown(reason = "MANUAL") {
        if (this._shutdownPromise) {
            return this._shutdownPromise;
        }

        this._isShuttingDown = true;
        this._state = LIFECYCLE_STATES.DRAINING;
        this._diagnostics.shutdownStartedAt = this._clock();
        this._diagnostics.shutdownReason = reason;

        // Arm 9,000ms unref'd hard safety deadline immediately
        this._armHardDeadline(this._hardDeadlineMs);

        this._shutdownPromise = this._executePhasedShutdown(reason);
        return this._shutdownPromise;
    }

    /**
     * Sequential execution of the 5 bounded shutdown phases totaling 7,500ms.
     * @private
     */
    async _executePhasedShutdown(reason) {
        // --------------------------------------------------------------------
        // Phase 1: Readiness Drop & Lease Drain (Max: 500ms)
        // --------------------------------------------------------------------
        if (this._leaseFencingEngine && this._leaseFencingEngine.state === "ACTIVE_COORDINATOR") {
            try {
                await withTimeout(
                    this._leaseFencingEngine.drain(),
                    this._phaseTimeouts.PHASE1_DRAIN_MS,
                    "Phase 1 lease drain timed out after 500ms",
                    this._timers
                );
            } catch (drainErr) {
                this._diagnostics.ambiguousDrain = true;
                this._diagnostics.uncleanShutdown = true;
                console.warn(
                    `[LIFECYCLE_WARN] Phase 1 lease drain timed out or failed: ${drainErr.message}. Underlying query remains in-flight.`
                );
            }
        }

        // --------------------------------------------------------------------
        // Phase 2: HTTP Listener Close (Max: 250ms)
        // --------------------------------------------------------------------
        if (this._server && typeof this._server.close === "function") {
            try {
                const closeServerPromise = new Promise((resolve, reject) => {
                    this._server.close((err) => {
                        if (err) reject(err);
                        else resolve();
                    });
                });

                await withTimeout(
                    closeServerPromise,
                    this._phaseTimeouts.PHASE2_SERVER_CLOSE_MS,
                    "Phase 2 server close timed out after 250ms",
                    this._timers
                );
            } catch (serverErr) {
                console.warn(`[LIFECYCLE_WARN] Phase 2 server.close did not close all sockets within 250ms: ${serverErr.message}`);
            }
        }

        // --------------------------------------------------------------------
        // Phases 3 & 4: In-Flight Request Draining & Active Stream Teardown (Max: 5,000ms)
        // --------------------------------------------------------------------
        const activeSessions = Array.from(this._activeStreams);
        for (const session of activeSessions) {
            try {
                session.abort("SERVER_SHUTDOWN");
            } catch {
                // Ignore synchronous abort errors
            }
        }

        if (this._streamTeardownManager && typeof this._streamTeardownManager.abort === "function") {
            try {
                this._streamTeardownManager.abort("SERVER_SHUTDOWN");
            } catch {
                // Secondary safety abort
            }
        }

        if (activeSessions.length > 0) {
            try {
                const teardownPromises = activeSessions.map((s) => s.teardownPromise || Promise.resolve());
                const settledResults = await withTimeout(
                    Promise.allSettled(teardownPromises),
                    this._phaseTimeouts.PHASE3_STREAM_TEARDOWN_MS,
                    "Phases 3-4 stream teardown timed out after 5000ms",
                    this._timers
                );

                // Inspect teardown descriptors for TEARDOWN_HUNG
                for (const res of settledResults) {
                    if (res.status === "fulfilled" && res.value?.teardownStatus === "TEARDOWN_HUNG") {
                        this._diagnostics.hungStreams++;
                        this._diagnostics.uncleanShutdown = true;
                    }
                }
            } catch (streamWaitErr) {
                this._diagnostics.hungStreams += activeSessions.length;
                this._diagnostics.uncleanShutdown = true;
                console.warn(`[LIFECYCLE_WARN] Phases 3-4 stream teardown wait timed out: ${streamWaitErr.message}`);
            }
        }

        // --------------------------------------------------------------------
        // Phase 5: Coordinator Lease Release (Max: 500ms)
        // --------------------------------------------------------------------
        this._state = LIFECYCLE_STATES.TERMINATING;

        if (
            this._leaseFencingEngine &&
            (this._leaseFencingEngine.state === "ACTIVE_COORDINATOR" || this._leaseFencingEngine.state === "DRAINING")
        ) {
            try {
                const released = await withTimeout(
                    this._leaseFencingEngine.release(),
                    this._phaseTimeouts.PHASE5_LEASE_RELEASE_MS,
                    "Phase 5 lease release timed out after 500ms",
                    this._timers
                );
                if (!released) {
                    this._diagnostics.ambiguousRelease = true;
                    this._diagnostics.uncleanShutdown = true;
                }
            } catch (releaseErr) {
                this._diagnostics.ambiguousRelease = true;
                this._diagnostics.uncleanShutdown = true;
                console.warn(
                    `[LIFECYCLE_WARN] Phase 5 lease release timed out or failed: ${releaseErr.message}. Relying on 45s TTL expiry.`
                );
            }
        }

        // --------------------------------------------------------------------
        // Phase 6: PostgreSQL Connection Pool Termination (Max: 1,250ms)
        // --------------------------------------------------------------------
        if (this._pool && typeof this._pool.end === "function" && !this._pool.ending && !this._pool.ended) {
            try {
                await withTimeout(
                    this._pool.end(),
                    this._phaseTimeouts.PHASE6_POOL_END_MS,
                    "Phase 6 pool.end timed out after 1250ms",
                    this._timers
                );
            } catch (poolErr) {
                this._diagnostics.poolShutdownFailed = true;
                this._diagnostics.uncleanShutdown = true;
                console.warn(`[LIFECYCLE_WARN] Phase 6 pool.end timed out or failed: ${poolErr.message}`);
            }
        }

        // --------------------------------------------------------------------
        // Phase 7: Final Process Termination
        // --------------------------------------------------------------------
        this._clearHardDeadline();
        this._state = LIFECYCLE_STATES.TERMINATED;
        this._diagnostics.shutdownCompletedAt = this._clock();

        const isClean =
            !this._diagnostics.ambiguousDrain &&
            !this._diagnostics.ambiguousRelease &&
            !this._diagnostics.poolShutdownFailed &&
            this._diagnostics.hungStreams === 0 &&
            !this._isHardDeadlineFired;

        if (isClean) {
            console.log(`[LIFECYCLE] Graceful shutdown completed cleanly within sequential phase budget.`);
            this._exit(0);
        } else {
            console.warn(
                `[LIFECYCLE_WARN] Shutdown completed with ambiguous or unconfirmed outcomes. Exiting with status 1.`
            );
            this._exit(1);
        }

        return { ...this._diagnostics, isClean };
    }
}

module.exports = {
    ApplicationLifecycleCoordinator,
    LIFECYCLE_STATES,
    DEFAULT_PHASE_TIMEOUTS,
    DEFAULT_HARD_DEADLINE_MS,
    withTimeout
};
