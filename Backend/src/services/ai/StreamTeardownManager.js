/**
 * @file StreamTeardownManager.js
 * @description Dedicated in-memory manager for WHATWG response-stream lifecycle,
 * caller-facing settlement separation, and bounded teardown with 5-second budget.
 *
 * Phase 1.8 — Unit 7: WHATWG Stream Teardown Manager.
 *
 * Architectural Invariants:
 * 1. Separation of Four Distinct Concerns:
 *    - Caller-facing settlement: Resolves on stream EOF or rejects immediately on abort/timeout/error.
 *      Caller NEVER blocks waiting for remote TCP teardown or hanging cancellation.
 *    - Provider response handling: Retains responsibility for pending fetch Promises.
 *    - WHATWG stream teardown: Cancels active readers or response bodies with explicit lock ownership.
 *    - Late-response cleanup: Intercepts late arrivals after caller settlement, cancels bodies, suppresses chunks.
 * 2. Strict 5-Second Teardown Budget:
 *    - Actual cancellation operation is raced against a 5,000ms budget timer.
 *    - Timeout produces an observable TEARDOWN_HUNG descriptor without hanging the application.
 *    - Late completion/rejection of hanging cancellation is safely observed without unhandled rejections.
 * 3. WHATWG Stream Ownership & Reader Lock Safety:
 *    - If reader is active: calls reader.cancel(reason), releases lock in finally block.
 *    - If body has no reader: calls response.body.cancel(reason) only when unlocked.
 *    - Never calls body.cancel() on a locked stream (prevents TypeError: Invalid state).
 * 4. Dispatch Authorization Prerequisite:
 *    - Requires valid Unit 6 durable dispatch authorization descriptor.
 *    - Rejects unadmitted or unauthorized dispatches fail-closed.
 * 5. Strict Zero Database & Zero External Network Footprint:
 *    - Operates 100% in-memory using Node.js / WHATWG stream primitives.
 *    - Does not execute PostgreSQL queries or mutate database state.
 */

const { AiError } = require("./contracts/errors/AiError");
const { AiCancellationError } = require("./contracts/errors/AiCancellationError");
const { AiTimeoutError } = require("./contracts/errors/AiTimeoutError");
const { AiNetworkError } = require("./contracts/errors/AiNetworkError");

/**
 * Base stream teardown domain error extending the normalized AiError taxonomy.
 */
class StreamTeardownError extends AiError {
    constructor(message, options = {}) {
        super(message, {
            code: options.code || "AI_STREAM_TEARDOWN_ERROR",
            statusCode: options.statusCode || 500,
            ...options
        });
    }
}

/**
 * Raised when stream teardown exceeds the maximum duration budget (5000ms).
 */
class StreamTeardownTimeoutError extends StreamTeardownError {
    constructor(message = "Stream teardown exceeded maximum duration budget", options = {}) {
        super(message, {
            code: "AI_STREAM_TEARDOWN_TIMEOUT",
            statusCode: 504,
            publicMessage: "Stream cleanup timed out.",
            ...options
        });
    }
}

/**
 * Raised when stream ownership or reader-lock invariants are violated.
 */
class StreamOwnershipError extends StreamTeardownError {
    constructor(message, options = {}) {
        super(message, {
            code: options.code || "AI_STREAM_OWNERSHIP_ERROR",
            statusCode: options.statusCode || 500,
            publicMessage: "Stream ownership violation.",
            ...options
        });
    }
}

/**
 * Observable lifecycle states of a stream session.
 */
const STREAM_LIFECYCLE_STATES = Object.freeze({
    IDLE: "IDLE",
    REGISTERED: "REGISTERED",
    INVOKING_FETCH: "INVOKING_FETCH",
    FETCH_IN_FLIGHT: "FETCH_IN_FLIGHT",
    HEADERS_RECEIVED: "HEADERS_RECEIVED",
    STREAMING: "STREAMING",
    COMPLETED: "COMPLETED",
    CANCELLED: "CANCELLED",
    TIMED_OUT: "TIMED_OUT",
    FAILED: "FAILED",
    LATE_RESPONSE_INTERCEPTED: "LATE_RESPONSE_INTERCEPTED"
});

/**
 * Observable physical teardown statuses.
 */
const TEARDOWN_STATUS = Object.freeze({
    NOT_STARTED: "NOT_STARTED",
    TEARING_DOWN: "TEARING_DOWN",
    TORN_DOWN: "TORN_DOWN",
    TEARDOWN_HUNG: "TEARDOWN_HUNG",
    NOT_APPLICABLE: "NOT_APPLICABLE"
});

/**
 * Transmission certainty classification for Unit 3 settlement coordination.
 */
const TRANSPORT_STATUS = Object.freeze({
    PRE_DISPATCH: "PRE_DISPATCH",              // Cancelled prior to fetch invocation -> Proven non-transmission
    UNCERTAIN_TRANSPORT: "UNCERTAIN_TRANSPORT", // Fetch invoked, aborted/timed-out before response confirmed
    TRANSMISSION_CONFIRMED: "TRANSMISSION_CONFIRMED" // Headers received or chunks emitted -> Transport confirmed
});

/**
 * Represents an active or completed streaming session managed by StreamTeardownManager.
 * Implements Thenable interface so callers can await the session directly or access handles.
 */
class StreamSession {
    constructor({
        authorizationDescriptor,
        resultPromise,
        teardownPromise,
        abortFn,
        getDescriptorFn,
        stateAccessor
    }) {
        this.authorizationDescriptor = authorizationDescriptor;
        this.resultPromise = resultPromise;
        this.teardownPromise = teardownPromise;
        this._abortFn = abortFn;
        this._getDescriptorFn = getDescriptorFn;
        this._stateAccessor = stateAccessor;

        // Internal silent catch to prevent unhandled rejection warnings if consumer inspects
        // teardownPromise or descriptors prior to awaiting resultPromise
        this.resultPromise.catch(() => {});
        this.teardownPromise.catch(() => {});
    }

    /**
     * Thenable delegation to the caller-facing result promise.
     */
    then(onFulfilled, onRejected) {
        return this.resultPromise.then(onFulfilled, onRejected);
    }

    /**
     * Catch delegation to the caller-facing result promise.
     */
    catch(onRejected) {
        return this.resultPromise.catch(onRejected);
    }

    /**
     * Finally delegation to the caller-facing result promise.
     */
    finally(onFinally) {
        return this.resultPromise.finally(onFinally);
    }

    /**
     * Explicit idempotent abort method.
     * @param {string} [reason="CALLER_ABORTED"]
     * @returns {Promise<Object>} Resolves to the teardown descriptor.
     */
    abort(reason = "CALLER_ABORTED") {
        return this._abortFn(reason);
    }

    /**
     * Returns the structured teardown descriptor.
     * @returns {Object|null}
     */
    getTeardownDescriptor() {
        return this._getDescriptorFn();
    }

    get lifecycleState() {
        return this._stateAccessor().lifecycleState;
    }

    get transportState() {
        return this._stateAccessor().transportState;
    }

    get transmissionProven() {
        return this._stateAccessor().transmissionProven;
    }

    get chunksEmitted() {
        return this._stateAccessor().chunksEmitted;
    }

    get chunks() {
        return this._stateAccessor().chunks;
    }

    get isSettled() {
        return this._stateAccessor().callerSettled;
    }

    get isTornDown() {
        return this._stateAccessor().teardownCompleted;
    }
}

/**
 * Central WHATWG Stream Teardown Manager.
 */
class StreamTeardownManager {
    /**
     * @param {Object} [options]
     * @param {number} [options.teardownBudgetMs=5000] - Maximum duration budget for WHATWG teardown.
     * @param {number} [options.streamDeadlineMs=45000] - Stream execution deadline timeout.
     * @param {Function|Object} [options.clock] - Clock function or object ({ now: () => number }).
     * @param {Object} [options.timers] - Timer implementations ({ setTimeout, clearTimeout }).
     */
    constructor({
        teardownBudgetMs = 5000,
        streamDeadlineMs = 45000,
        clock = null,
        timers = null
    } = {}) {
        if (typeof teardownBudgetMs !== "number" || teardownBudgetMs <= 0 || !Number.isFinite(teardownBudgetMs)) {
            throw new StreamTeardownError("StreamTeardownManager initialization failed: teardownBudgetMs must be a positive finite number.");
        }
        if (typeof streamDeadlineMs !== "number" || streamDeadlineMs <= 0 || !Number.isFinite(streamDeadlineMs)) {
            throw new StreamTeardownError("StreamTeardownManager initialization failed: streamDeadlineMs must be a positive finite number.");
        }

        this._teardownBudgetMs = teardownBudgetMs;
        this._streamDeadlineMs = streamDeadlineMs;

        // Clock resolution (supports Date.now, performance.now, or test mock clock)
        if (typeof clock === "function") {
            this._clockNow = clock;
        } else if (clock && typeof clock.now === "function") {
            this._clockNow = () => clock.now();
        } else {
            this._clockNow = () => Date.now();
        }

        // Timer overrides for deterministic sub-second unit tests
        this._setTimeout = timers?.setTimeout || global.setTimeout.bind(global);
        this._clearTimeout = timers?.clearTimeout || global.clearTimeout.bind(global);

        this._latestSession = null;
    }

    get teardownBudgetMs() {
        return this._teardownBudgetMs;
    }

    get streamDeadlineMs() {
        return this._streamDeadlineMs;
    }

    get latestSession() {
        return this._latestSession;
    }

    /**
     * Validates a Unit 6 durable dispatch authorization descriptor.
     * Fails closed if missing, unauthorized, or invalid.
     *
     * @param {Object} descriptor
     * @throws {StreamOwnershipError}
     */
    validateAuthorizationDescriptor(descriptor) {
        if (!descriptor || typeof descriptor !== "object") {
            throw new StreamOwnershipError(
                "Cannot manage stream: dispatch authorization descriptor is missing.",
                { code: "AI_DISPATCH_UNAUTHORIZED", statusCode: 401 }
            );
        }
        if (descriptor.authorized !== true) {
            throw new StreamOwnershipError(
                "Cannot manage stream: dispatch attempt is not authorized for transmission.",
                { code: "AI_DISPATCH_UNAUTHORIZED", statusCode: 403 }
            );
        }
        if (!descriptor.attemptId || typeof descriptor.attemptId !== "string" || descriptor.attemptId.trim().length === 0) {
            throw new StreamOwnershipError(
                "Cannot manage stream: authorization descriptor is missing valid attemptId.",
                { code: "AI_INVALID_DESCRIPTOR", statusCode: 400 }
            );
        }
        if (!descriptor.usageRequestId || typeof descriptor.usageRequestId !== "string" || descriptor.usageRequestId.trim().length === 0) {
            throw new StreamOwnershipError(
                "Cannot manage stream: authorization descriptor is missing valid usageRequestId.",
                { code: "AI_INVALID_DESCRIPTOR", statusCode: 400 }
            );
        }
    }

    /**
     * Manages the lifecycle and bounded teardown of a WHATWG stream.
     *
     * @param {Object} params
     * @param {Object} params.authorizationDescriptor - Unit 6 authorization descriptor.
     * @param {Function|Promise<Response>} params.fetchPromiseOrFn - Provider fetch promise or (signal) => Promise<Response>.
     * @param {AbortSignal} [params.callerSignal=null] - Caller cancellation signal.
     * @param {AbortSignal} [params.deadlineSignal=null] - Optional shared deadline signal (reuses existing boundary).
     * @param {Function} [params.onChunk=null] - Optional streaming chunk callback: (chunk, index) => void.
     * @param {Object} [params.options={}] - Per-stream overrides.
     * @returns {StreamSession} StreamSession instance (Thenable).
     */
    manageStream({
        authorizationDescriptor,
        fetchPromiseOrFn,
        callerSignal = null,
        deadlineSignal = null,
        onChunk = null,
        options = {}
    } = {}) {
        // 1. Mandatory authorization validation (fail-closed)
        this.validateAuthorizationDescriptor(authorizationDescriptor);

        if (!fetchPromiseOrFn) {
            throw new StreamOwnershipError(
                "Cannot manage stream: fetchPromiseOrFn must be a valid Promise or fetch function.",
                { code: "AI_INVALID_FETCH_TARGET" }
            );
        }

        const effectiveBudgetMs = options.teardownBudgetMs || this._teardownBudgetMs;
        const effectiveDeadlineMs = options.streamDeadlineMs || this._streamDeadlineMs;

        // Session state trackers
        let lifecycleState = STREAM_LIFECYCLE_STATES.REGISTERED;
        let transportState = TRANSPORT_STATUS.PRE_DISPATCH;
        let transmissionProven = false;
        let callerSettled = false;
        let callerSettledError = null;
        let streamCompletedNormally = false;
        let callerAbortFired = false;
        let deadlineFired = false;
        let lateResponseIntercepted = false;
        let lateFetchError = null;
        let fetchInvoked = false;
        let fetchSettled = false;
        let fetchResponse = null;
        let headersReceived = false;

        let activeReader = null;
        let responseBody = null;
        let chunksEmitted = 0;
        const chunks = [];

        let deadlineTimerId = null;
        let onCallerAbort = null;
        let onDeadlineAbort = null;

        const internalController = new AbortController();

        // Deferred handles for caller-facing promise
        let resolveCaller = null;
        let rejectCaller = null;
        const resultPromise = new Promise((resolve, reject) => {
            resolveCaller = resolve;
            rejectCaller = reject;
        });

        // Deferred handles for teardown descriptor promise
        let resolveTeardown = null;
        const teardownPromise = new Promise((resolve) => {
            resolveTeardown = resolve;
        });

        let memoizedTeardownOp = null;
        let terminalDescriptor = null;

        const clockNow = this._clockNow;
        const setTimeoutFn = this._setTimeout;
        const clearTimeoutFn = this._clearTimeout;

        // Helper: Immediate caller settlement
        const settleCallerReject = (err) => {
            if (callerSettled) return;
            callerSettled = true;
            callerSettledError = err;
            rejectCaller(err);
        };

        const settleCallerResolve = (val) => {
            if (callerSettled) return;
            callerSettled = true;
            resolveCaller(val);
        };

        // Helper: Bounded physical stream teardown with 5s budget
        const executePhysicalTeardown = async (body, reader, reason) => {
            if (!body && !reader) {
                return TEARDOWN_STATUS.NOT_APPLICABLE;
            }

            // Case A: Active reader owns the body
            if (reader) {
                let cancelOp;
                try {
                    cancelOp = reader.cancel(reason);
                } catch (syncErr) {
                    try { reader.releaseLock(); } catch (_) {}
                    return TEARDOWN_STATUS.TORN_DOWN;
                }

                if (!cancelOp || typeof cancelOp.then !== "function") {
                    try { reader.releaseLock(); } catch (_) {}
                    return TEARDOWN_STATUS.TORN_DOWN;
                }

                let isHung = false;
                let budgetTimerId = null;

                const budgetTimeoutPromise = new Promise((resolve) => {
                    budgetTimerId = setTimeoutFn(() => {
                        isHung = true;
                        resolve({ hung: true });
                    }, effectiveBudgetMs);
                });

                // Attach safe listener to cancelOp so that lock is released safely
                // if/when it eventually resolves or rejects, preventing unhandled rejections
                cancelOp
                    .then(() => {
                        try { reader.releaseLock(); } catch (_) {}
                    })
                    .catch(() => {
                        try { reader.releaseLock(); } catch (_) {}
                    });

                const raceResult = await Promise.race([
                    cancelOp.then(() => ({ hung: false })).catch(() => ({ hung: false })),
                    budgetTimeoutPromise
                ]);

                if (budgetTimerId) {
                    clearTimeoutFn(budgetTimerId);
                    budgetTimerId = null;
                }

                if (raceResult.hung) {
                    return TEARDOWN_STATUS.TEARDOWN_HUNG;
                }

                return TEARDOWN_STATUS.TORN_DOWN;
            }

            // Case B: Response body exists without active reader
            if (body) {
                if (body.locked) {
                    // Cannot cancel locked stream without owning reader
                    return TEARDOWN_STATUS.TORN_DOWN;
                }

                if (typeof body.cancel !== "function") {
                    return TEARDOWN_STATUS.NOT_APPLICABLE;
                }

                let cancelOp;
                try {
                    cancelOp = body.cancel(reason);
                } catch (syncErr) {
                    return TEARDOWN_STATUS.TORN_DOWN;
                }

                if (!cancelOp || typeof cancelOp.then !== "function") {
                    return TEARDOWN_STATUS.TORN_DOWN;
                }

                let isHung = false;
                let budgetTimerId = null;

                const budgetTimeoutPromise = new Promise((resolve) => {
                    budgetTimerId = setTimeoutFn(() => {
                        isHung = true;
                        resolve({ hung: true });
                    }, effectiveBudgetMs);
                });

                cancelOp.catch(() => {}); // prevent unhandled rejection

                const raceResult = await Promise.race([
                    cancelOp.then(() => ({ hung: false })).catch(() => ({ hung: false })),
                    budgetTimeoutPromise
                ]);

                if (budgetTimerId) {
                    clearTimeoutFn(budgetTimerId);
                    budgetTimerId = null;
                }

                if (raceResult.hung) {
                    return TEARDOWN_STATUS.TEARDOWN_HUNG;
                }

                return TEARDOWN_STATUS.TORN_DOWN;
            }

            return TEARDOWN_STATUS.NOT_APPLICABLE;
        };

        // Helper: Memoized idempotent teardown initiator
        const initiateTeardown = (reason = "CLEANUP") => {
            if (memoizedTeardownOp) {
                return memoizedTeardownOp;
            }

            memoizedTeardownOp = (async () => {
                const teardownStartTime = clockNow();

                // 1. Deterministic listener and timer cleanup
                if (deadlineTimerId) {
                    clearTimeoutFn(deadlineTimerId);
                    deadlineTimerId = null;
                }
                if (callerSignal && onCallerAbort) {
                    callerSignal.removeEventListener("abort", onCallerAbort);
                    onCallerAbort = null;
                }
                if (deadlineSignal && onDeadlineAbort) {
                    deadlineSignal.removeEventListener("abort", onDeadlineAbort);
                    onDeadlineAbort = null;
                }

                let physicalStatus = TEARDOWN_STATUS.NOT_APPLICABLE;

                // 2. If provider fetch is still in flight, await its resolution/rejection within budget
                if (fetchInvoked && !fetchSettled && fetchPromise) {
                    let fetchBudgetTimerId = null;
                    const fetchBudgetPromise = new Promise((resolve) => {
                        fetchBudgetTimerId = setTimeoutFn(() => resolve({ timedOut: true }), effectiveBudgetMs);
                    });

                    const fetchRace = await Promise.race([
                        fetchPromise.then(res => ({ res })).catch(err => ({ err })),
                        fetchBudgetPromise
                    ]);

                    if (fetchBudgetTimerId) {
                        clearTimeoutFn(fetchBudgetTimerId);
                        fetchBudgetTimerId = null;
                    }

                    if (fetchRace.timedOut) {
                        physicalStatus = TEARDOWN_STATUS.TEARDOWN_HUNG;
                    } else if (fetchRace.res) {
                        fetchResponse = fetchRace.res;
                        if (fetchResponse && fetchResponse.body) {
                            responseBody = fetchResponse.body;
                        }
                        headersReceived = true;
                        if (callerSettled) {
                            lateResponseIntercepted = true;
                        }
                    } else if (fetchRace.err) {
                        if (callerSettled) {
                            lateFetchError = fetchRace.err;
                        }
                    }
                }

                // 3. Perform physical WHATWG stream teardown with remaining/allocated budget
                if (physicalStatus !== TEARDOWN_STATUS.TEARDOWN_HUNG) {
                    try {
                        physicalStatus = await executePhysicalTeardown(responseBody, activeReader, reason);
                    } catch (_) {
                        physicalStatus = TEARDOWN_STATUS.TORN_DOWN;
                    }
                }

                const teardownDurationMs = Math.max(0, clockNow() - teardownStartTime);

                // 4. Freeze terminal lifecycle outcome with deterministic precedence
                let outcome = "COMPLETED";
                if (callerAbortFired) {
                    outcome = "CANCELLED";
                } else if (deadlineFired) {
                    outcome = "TIMED_OUT";
                } else if (lifecycleState === STREAM_LIFECYCLE_STATES.FAILED) {
                    outcome = "FAILED";
                }

                // 5. Transport classification
                if (headersReceived || chunksEmitted > 0) {
                    transportState = TRANSPORT_STATUS.TRANSMISSION_CONFIRMED;
                    transmissionProven = true;
                } else if (!fetchInvoked) {
                    transportState = TRANSPORT_STATUS.PRE_DISPATCH;
                    transmissionProven = false;
                } else {
                    transportState = TRANSPORT_STATUS.UNCERTAIN_TRANSPORT;
                    transmissionProven = false;
                }

                terminalDescriptor = Object.freeze({
                    attemptId: authorizationDescriptor.attemptId,
                    usageRequestId: authorizationDescriptor.usageRequestId,
                    outcome,
                    lifecycleState,
                    transportState,
                    transmissionProven,
                    teardownStatus: physicalStatus,
                    teardownDurationMs,
                    lateResponseIntercepted,
                    chunksEmitted,
                    error: callerSettledError || null,
                    lateError: lateFetchError || null
                });

                resolveTeardown(terminalDescriptor);
                return terminalDescriptor;
            })();

            return memoizedTeardownOp;
        };

        // Helper: Session abort implementation ensuring full cancellation semantics
        const abortSession = (reason = "CALLER_ABORTED") => {
            if (!callerSettled) {
                callerAbortFired = true;
                internalController.abort(reason);
                lifecycleState = STREAM_LIFECYCLE_STATES.CANCELLED;
                settleCallerReject(
                    new AiCancellationError("AI operation was cancelled by caller during stream execution", {
                        diagnosticContext: { reason }
                    })
                );
            }
            return initiateTeardown(reason);
        };

        // 2. Pre-dispatch cancellation check: fail fast immediately if already aborted
        if (callerSignal?.aborted) {
            callerAbortFired = true;
            lifecycleState = STREAM_LIFECYCLE_STATES.CANCELLED;
            transportState = TRANSPORT_STATUS.PRE_DISPATCH;
            transmissionProven = false;

            const preDispatchErr = new AiCancellationError(
                "AI operation was cancelled by caller prior to stream dispatch",
                { diagnosticContext: { reason: "PRE_DISPATCH_ABORT" } }
            );

            settleCallerReject(preDispatchErr);
            initiateTeardown("PRE_DISPATCH_ABORT");

            const session = new StreamSession({
                authorizationDescriptor,
                resultPromise,
                teardownPromise,
                abortFn: abortSession,
                getDescriptorFn: () => terminalDescriptor,
                stateAccessor: () => ({
                    lifecycleState,
                    transportState,
                    transmissionProven,
                    chunksEmitted,
                    chunks,
                    callerSettled,
                    teardownCompleted: terminalDescriptor !== null
                })
            });
            this._latestSession = session;
            return session;
        }

        // 3. Register single caller abort listener
        if (callerSignal) {
            onCallerAbort = () => {
                if (!callerSettled) {
                    callerAbortFired = true;
                    internalController.abort("CALLER_CANCELLED");
                    lifecycleState = STREAM_LIFECYCLE_STATES.CANCELLED;
                    settleCallerReject(
                        new AiCancellationError("AI operation was cancelled by caller during stream execution", {
                            diagnosticContext: { reason: "CALLER_SIGNAL_ABORTED" }
                        })
                    );
                    initiateTeardown("CALLER_CANCELLED");
                }
            };
            callerSignal.addEventListener("abort", onCallerAbort, { once: true });
        }

        // 4. Setup 45-second stream deadline boundary
        if (deadlineSignal) {
            onDeadlineAbort = () => {
                if (!callerSettled) {
                    if (callerSignal?.aborted) {
                        onCallerAbort();
                        return;
                    }
                    deadlineFired = true;
                    internalController.abort("DEADLINE_EXCEEDED");
                    lifecycleState = STREAM_LIFECYCLE_STATES.TIMED_OUT;
                    settleCallerReject(
                        new AiTimeoutError(`AI operation timed out after ${effectiveDeadlineMs}ms`, {
                            diagnosticContext: { timeoutMs: effectiveDeadlineMs }
                        })
                    );
                    initiateTeardown("DEADLINE_EXCEEDED");
                }
            };
            if (deadlineSignal.aborted) {
                onDeadlineAbort();
            } else {
                deadlineSignal.addEventListener("abort", onDeadlineAbort, { once: true });
            }
        } else {
            deadlineTimerId = setTimeoutFn(() => {
                if (!callerSettled) {
                    if (callerSignal?.aborted) {
                        if (onCallerAbort) onCallerAbort();
                        return;
                    }
                    deadlineFired = true;
                    internalController.abort("DEADLINE_EXCEEDED");
                    lifecycleState = STREAM_LIFECYCLE_STATES.TIMED_OUT;
                    settleCallerReject(
                        new AiTimeoutError(`AI operation timed out after ${effectiveDeadlineMs}ms`, {
                            diagnosticContext: { timeoutMs: effectiveDeadlineMs }
                        })
                    );
                    initiateTeardown("DEADLINE_EXCEEDED");
                }
            }, effectiveDeadlineMs);
        }

        // 5. Invoke provider fetch within internal boundary
        lifecycleState = STREAM_LIFECYCLE_STATES.INVOKING_FETCH;
        fetchInvoked = true;
        transportState = TRANSPORT_STATUS.UNCERTAIN_TRANSPORT;

        let fetchPromise;
        try {
            if (typeof fetchPromiseOrFn === "function") {
                fetchPromise = fetchPromiseOrFn(internalController.signal);
            } else {
                fetchPromise = fetchPromiseOrFn;
            }
        } catch (syncFetchErr) {
            fetchPromise = Promise.reject(syncFetchErr);
        }

        lifecycleState = STREAM_LIFECYCLE_STATES.FETCH_IN_FLIGHT;

        // 6. Handle fetch resolution and streaming body lifecycle
        fetchPromise
            .then(async (response) => {
                fetchSettled = true;
                fetchResponse = response;
                headersReceived = true;
                transportState = TRANSPORT_STATUS.TRANSMISSION_CONFIRMED;
                transmissionProven = true;

                // Check for late response arrival after caller has already settled
                if (callerSettled) {
                    lateResponseIntercepted = true;
                    if (lifecycleState !== STREAM_LIFECYCLE_STATES.CANCELLED && lifecycleState !== STREAM_LIFECYCLE_STATES.TIMED_OUT) {
                        lifecycleState = STREAM_LIFECYCLE_STATES.LATE_RESPONSE_INTERCEPTED;
                    }
                    if (response && response.body) {
                        responseBody = response.body;
                    }
                    await initiateTeardown("LATE_RESPONSE_CLEANUP");
                    return;
                }

                lifecycleState = STREAM_LIFECYCLE_STATES.HEADERS_RECEIVED;

                // Handle missing or null response body
                if (!response || !response.body) {
                    lifecycleState = STREAM_LIFECYCLE_STATES.COMPLETED;
                    streamCompletedNormally = true;
                    settleCallerResolve({
                        completed: true,
                        chunkCount: 0,
                        chunks: [],
                        bodyPresent: false
                    });
                    await initiateTeardown("NULL_BODY_COMPLETED");
                    return;
                }

                responseBody = response.body;

                // Guard against already-locked response body
                if (responseBody.locked) {
                    const lockErr = new StreamOwnershipError(
                        "Cannot read response: body is already locked by another reader.",
                        { code: "AI_STREAM_ALREADY_LOCKED", statusCode: 500 }
                    );
                    lifecycleState = STREAM_LIFECYCLE_STATES.FAILED;
                    settleCallerReject(lockErr);
                    await initiateTeardown("STREAM_ALREADY_LOCKED");
                    return;
                }

                // Acquire WHATWG reader
                try {
                    activeReader = responseBody.getReader();
                } catch (readerErr) {
                    const lockErr = new StreamOwnershipError(
                        `Failed to acquire WHATWG reader: ${readerErr.message}`,
                        { code: "AI_STREAM_GET_READER_ERROR", originalError: readerErr }
                    );
                    lifecycleState = STREAM_LIFECYCLE_STATES.FAILED;
                    settleCallerReject(lockErr);
                    await initiateTeardown("GET_READER_ERROR");
                    return;
                }

                lifecycleState = STREAM_LIFECYCLE_STATES.STREAMING;

                // Active chunk reading loop
                try {
                    while (true) {
                        if (callerSettled) {
                            break;
                        }

                        const { value, done } = await activeReader.read();

                        if (done) {
                            streamCompletedNormally = true;
                            lifecycleState = STREAM_LIFECYCLE_STATES.COMPLETED;
                            break;
                        }

                        if (callerSettled) {
                            // Cancelled while read was pending
                            break;
                        }

                        chunksEmitted++;
                        chunks.push(value);

                        if (typeof onChunk === "function") {
                            onChunk(value, chunksEmitted - 1);
                        }
                    }

                    if (streamCompletedNormally && !callerSettled) {
                        settleCallerResolve({
                            completed: true,
                            chunkCount: chunksEmitted,
                            chunks,
                            bodyPresent: true
                        });
                    }

                    await initiateTeardown(streamCompletedNormally ? "NORMAL_EOF" : "STREAM_ABORTED");
                } catch (streamErr) {
                    if (!callerSettled) {
                        const normalizedErr = (streamErr instanceof AiError)
                            ? streamErr
                            : new AiNetworkError(`Stream reading encountered an error: ${streamErr.message}`, {
                                originalError: streamErr
                            });
                        lifecycleState = STREAM_LIFECYCLE_STATES.FAILED;
                        settleCallerReject(normalizedErr);
                    }
                    await initiateTeardown("STREAM_READ_ERROR");
                }
            })
            .catch(async (fetchErr) => {
                fetchSettled = true;
                if (callerSettled) {
                    // Late fetch rejection: safely absorbed to prevent unhandled rejection
                    lateFetchError = fetchErr;
                    await initiateTeardown("LATE_FETCH_REJECTION");
                } else {
                    lifecycleState = STREAM_LIFECYCLE_STATES.FAILED;
                    const normalizedErr = (fetchErr instanceof AiError)
                        ? fetchErr
                        : new AiNetworkError(`Provider request failed: ${fetchErr.message}`, {
                            originalError: fetchErr
                        });
                    settleCallerReject(normalizedErr);
                    await initiateTeardown("FETCH_REJECTED");
                }
            });

        const session = new StreamSession({
            authorizationDescriptor,
            resultPromise,
            teardownPromise,
            abortFn: abortSession,
            getDescriptorFn: () => terminalDescriptor,
            stateAccessor: () => ({
                lifecycleState,
                transportState,
                transmissionProven,
                chunksEmitted,
                chunks,
                callerSettled,
                teardownCompleted: terminalDescriptor !== null
            })
        });

        this._latestSession = session;
        return session;
    }

    /**
     * Idempotently aborts the latest streaming session if active.
     * @param {string} [reason="ABORT_CALLED"]
     * @returns {Promise<Object>} Teardown descriptor.
     */
    abort(reason = "ABORT_CALLED") {
        if (!this._latestSession) {
            return Promise.resolve(null);
        }
        return this._latestSession.abort(reason);
    }

    /**
     * Returns the latest session teardown descriptor.
     * @returns {Object|null}
     */
    getTeardownDescriptor() {
        return this._latestSession ? this._latestSession.getTeardownDescriptor() : null;
    }
}

// Attach static enum references
StreamTeardownManager.STREAM_LIFECYCLE_STATES = STREAM_LIFECYCLE_STATES;
StreamTeardownManager.TEARDOWN_STATUS = TEARDOWN_STATUS;
StreamTeardownManager.TRANSPORT_STATUS = TRANSPORT_STATUS;
StreamTeardownManager.StreamTeardownError = StreamTeardownError;
StreamTeardownManager.StreamTeardownTimeoutError = StreamTeardownTimeoutError;
StreamTeardownManager.StreamOwnershipError = StreamOwnershipError;

module.exports = {
    StreamTeardownManager,
    StreamSession,
    StreamTeardownError,
    StreamTeardownTimeoutError,
    StreamOwnershipError,
    STREAM_LIFECYCLE_STATES,
    TEARDOWN_STATUS,
    TRANSPORT_STATUS
};
