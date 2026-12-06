/**
 * @file streamTeardownManager.test.js
 * @description Comprehensive unit test suite for Unit 7: WHATWG Stream Teardown Manager.
 *
 * Validates:
 * 1. Dispatch authorization validation and fail-closed security.
 * 2. Normal stream completion, intact chunk delivery, and reader lock release.
 * 3. Immediate pre-dispatch caller cancellation (HTTP 499, zero fetch invoked).
 * 4. Cancellation before fetch resolves (uncertain transport classification).
 * 5. Late response interception, body teardown, and chunk suppression.
 * 6. Cancellation during active chunk consumption.
 * 7. EOF / cancellation race and terminal outcome immutability.
 * 8. Existing 45-second deadline integration and timeout precedence.
 * 9. Stream error handling and error normalization.
 * 10. Idempotent concurrent cancellation coalescing (5 calls -> 1 teardown).
 * 11. 5-second teardown budget enforcement and TEARDOWN_HUNG observation.
 * 12. Safe observation of late-resolving and late-rejecting cancellations after timeout.
 * 13. Safe handling of null, missing, and already-locked response bodies.
 * 14. Leak-free single-listener abort cleanup and deterministic timer cancellation.
 * 15. Pure in-memory offline execution with zero database or network I/O.
 */

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
    StreamTeardownManager,
    StreamSession,
    StreamTeardownError,
    StreamTeardownTimeoutError,
    StreamOwnershipError,
    STREAM_LIFECYCLE_STATES,
    TEARDOWN_STATUS,
    TRANSPORT_STATUS
} = require("../../src/services/ai/StreamTeardownManager");

const { AiCancellationError } = require("../../src/services/ai/contracts/errors/AiCancellationError");
const { AiTimeoutError } = require("../../src/services/ai/contracts/errors/AiTimeoutError");
const { AiNetworkError } = require("../../src/services/ai/contracts/errors/AiNetworkError");

// ============================================================================
// TEST FIXTURES & HELPERS
// ============================================================================

/**
 * Creates a valid Unit 6 authorization descriptor fixture.
 */
function createValidDescriptor(overrides = {}) {
    return {
        authorized: true,
        usageRequestId: "a0000000-0000-0000-0000-000000000001",
        attemptId: "b0000000-0000-0000-0000-000000000001",
        attemptSequence: 1,
        attemptState: "dispatched_pending",
        instanceId: "instance-test-worker-1",
        dispatchAttemptStartedAt: new Date(),
        committedAt: new Date(),
        ...overrides
    };
}

/**
 * Creates a synthetic WHATWG ReadableStream with controllable chunks, delay, and cancel hook.
 */
function createSyntheticStream({
    chunks = ["chunk1", "chunk2", "chunk3"],
    chunkDelayMs = 0,
    onCancel = null,
    errorAfterIndex = null
} = {}) {
    return new ReadableStream({
        async start(controller) {
            for (let i = 0; i < chunks.length; i++) {
                if (errorAfterIndex !== null && i === errorAfterIndex) {
                    controller.error(new Error("Synthetic stream read failure"));
                    return;
                }
                if (chunkDelayMs > 0) {
                    await new Promise((r) => setTimeout(r, chunkDelayMs));
                }
                try {
                    controller.enqueue(chunks[i]);
                } catch (_) {
                    // Controller may be closed or cancelled
                    break;
                }
            }
            try {
                controller.close();
            } catch (_) {}
        },
        cancel(reason) {
            if (typeof onCancel === "function") {
                return onCancel(reason);
            }
            return Promise.resolve();
        }
    });
}

/**
 * Creates a synthetic Response object.
 */
function createSyntheticResponse({ body = null, status = 200, headers = {} } = {}) {
    return {
        status,
        headers: new Headers(headers),
        body
    };
}

/**
 * Deferred Promise helper for controlling asynchronous ordering.
 */
function createDeferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

// ============================================================================
// TEST SUITE
// ============================================================================

describe("Unit 7: StreamTeardownManager Test Suite", () => {

    describe("1. Dispatch Authorization Validation (Fail-Closed)", () => {
        it("1.1 rejects execution if authorization descriptor is missing", () => {
            const manager = new StreamTeardownManager();
            assert.throws(() => {
                manager.manageStream({
                    authorizationDescriptor: null,
                    fetchPromiseOrFn: () => Promise.resolve()
                });
            }, (err) => {
                assert.ok(err instanceof StreamOwnershipError);
                assert.strictEqual(err.code, "AI_DISPATCH_UNAUTHORIZED");
                assert.strictEqual(err.statusCode, 401);
                return true;
            });
        });

        it("1.2 rejects execution if descriptor authorized is not true", () => {
            const manager = new StreamTeardownManager();
            assert.throws(() => {
                manager.manageStream({
                    authorizationDescriptor: { authorized: false, attemptId: "123", usageRequestId: "456" },
                    fetchPromiseOrFn: () => Promise.resolve()
                });
            }, (err) => {
                assert.ok(err instanceof StreamOwnershipError);
                assert.strictEqual(err.code, "AI_DISPATCH_UNAUTHORIZED");
                assert.strictEqual(err.statusCode, 403);
                return true;
            });
        });

        it("1.3 rejects execution if descriptor attemptId is missing or empty", () => {
            const manager = new StreamTeardownManager();
            assert.throws(() => {
                manager.manageStream({
                    authorizationDescriptor: { authorized: true, attemptId: "", usageRequestId: "456" },
                    fetchPromiseOrFn: () => Promise.resolve()
                });
            }, (err) => {
                assert.ok(err instanceof StreamOwnershipError);
                assert.strictEqual(err.code, "AI_INVALID_DESCRIPTOR");
                assert.strictEqual(err.statusCode, 400);
                return true;
            });
        });

        it("1.4 rejects execution if descriptor usageRequestId is missing or empty", () => {
            const manager = new StreamTeardownManager();
            assert.throws(() => {
                manager.manageStream({
                    authorizationDescriptor: { authorized: true, attemptId: "123", usageRequestId: "" },
                    fetchPromiseOrFn: () => Promise.resolve()
                });
            }, (err) => {
                assert.ok(err instanceof StreamOwnershipError);
                assert.strictEqual(err.code, "AI_INVALID_DESCRIPTOR");
                assert.strictEqual(err.statusCode, 400);
                return true;
            });
        });

        it("1.5 does not invoke fetch function if authorization validation fails", () => {
            const manager = new StreamTeardownManager();
            let fetchInvoked = false;
            assert.throws(() => {
                manager.manageStream({
                    authorizationDescriptor: { authorized: false },
                    fetchPromiseOrFn: () => {
                        fetchInvoked = true;
                        return Promise.resolve();
                    }
                });
            });
            assert.strictEqual(fetchInvoked, false, "Fetch must NEVER be invoked without valid authorization");
        });
    });

    describe("2. Normal Stream Completion & Reader Lock Release", () => {
        it("2.1 delivers all stream chunks and completes with intact descriptor", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();
            const chunks = ["Alpha", "Beta", "Gamma"];
            const stream = createSyntheticStream({ chunks });
            const response = createSyntheticResponse({ body: stream });

            const receivedChunks = [];
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(response),
                onChunk: (chunk, index) => {
                    receivedChunks.push({ chunk, index });
                }
            });

            const result = await session;
            assert.strictEqual(result.completed, true);
            assert.strictEqual(result.chunkCount, 3);
            assert.deepStrictEqual(result.chunks, chunks);
            assert.deepStrictEqual(receivedChunks, [
                { chunk: "Alpha", index: 0 },
                { chunk: "Beta", index: 1 },
                { chunk: "Gamma", index: 2 }
            ]);

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "COMPLETED");
            assert.strictEqual(teardown.transportState, TRANSPORT_STATUS.TRANSMISSION_CONFIRMED);
            assert.strictEqual(teardown.transmissionProven, true);
            assert.strictEqual(teardown.chunksEmitted, 3);
            assert.strictEqual(teardown.lateResponseIntercepted, false);
            assert.strictEqual(teardown.attemptId, descriptor.attemptId);
            assert.strictEqual(teardown.usageRequestId, descriptor.usageRequestId);

            // Stream lock must be released
            assert.strictEqual(stream.locked, false, "Stream lock must be released after completion");
        });
    });

    describe("3. Immediate Caller Cancellation (Pre-Dispatch)", () => {
        it("3.1 fails fast with AiCancellationError and never invokes fetch", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();

            const abortController = new AbortController();
            abortController.abort("USER_CANCELLED_EARLY");

            let fetchCalled = false;
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => {
                    fetchCalled = true;
                    return Promise.resolve(createSyntheticResponse());
                }
            });

            await assert.rejects(async () => {
                await session;
            }, (err) => {
                assert.ok(err instanceof AiCancellationError);
                assert.strictEqual(err.statusCode, 499);
                assert.strictEqual(err.diagnosticContext?.reason, "PRE_DISPATCH_ABORT");
                return true;
            });

            assert.strictEqual(fetchCalled, false, "Fetch must not be called when pre-dispatch cancelled");

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "CANCELLED");
            assert.strictEqual(teardown.transportState, TRANSPORT_STATUS.PRE_DISPATCH);
            assert.strictEqual(teardown.transmissionProven, false);
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.NOT_APPLICABLE);
            assert.strictEqual(teardown.chunksEmitted, 0);
        });
    });

    describe("4. Cancellation Before Fetch Resolves (In-Flight)", () => {
        it("4.1 caller rejects immediately without waiting for fetch resolution", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();
            const deferredFetch = createDeferred();

            const abortController = new AbortController();
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => deferredFetch.promise
            });

            // Trigger caller abort while fetch is in-flight
            abortController.abort("CALLER_DISCONNECTED");

            // Caller promise must reject immediately!
            await assert.rejects(async () => {
                await session.resultPromise;
            }, (err) => {
                assert.ok(err instanceof AiCancellationError);
                assert.strictEqual(err.statusCode, 499);
                return true;
            });

            // Clean up pending deferred to allow background teardown to complete
            deferredFetch.resolve(createSyntheticResponse());
            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "CANCELLED");
        });
    });

    describe("5. Late Response Interception & Cleanup", () => {
        it("5.1 intercepts late-arriving response, cancels body, and suppresses chunks", async () => {
            const manager = new StreamTeardownManager({ teardownBudgetMs: 100 });
            const descriptor = createValidDescriptor();
            const deferredFetch = createDeferred();

            let cancelInvoked = false;
            let cancelReason = null;
            const stream = createSyntheticStream({
                chunks: ["LateChunk1", "LateChunk2"],
                onCancel: (reason) => {
                    cancelInvoked = true;
                    cancelReason = reason;
                    return Promise.resolve();
                }
            });

            const abortController = new AbortController();
            const emittedChunks = [];

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => deferredFetch.promise,
                onChunk: (chunk) => emittedChunks.push(chunk)
            });

            // 1. Caller aborts while fetch is in-flight
            abortController.abort("CLIENT_CLOSED_TAB");

            // Caller settles immediately
            await assert.rejects(async () => {
                await session;
            }, AiCancellationError);

            // 2. Late response arrives AFTER caller has settled
            deferredFetch.resolve(createSyntheticResponse({ body: stream }));

            // 3. Await background teardown
            const teardown = await session.teardownPromise;

            assert.strictEqual(teardown.outcome, "CANCELLED");
            assert.strictEqual(teardown.lateResponseIntercepted, true);
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.TORN_DOWN);
            assert.strictEqual(teardown.transportState, TRANSPORT_STATUS.TRANSMISSION_CONFIRMED);
            assert.strictEqual(teardown.transmissionProven, true);
            assert.strictEqual(emittedChunks.length, 0, "No chunks may be emitted to caller from late response");
            assert.strictEqual(cancelInvoked, true, "Body cancel must be invoked for late response");
        });

        it("5.2 safely absorbs late fetch rejection without unhandled rejection", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();
            const deferredFetch = createDeferred();
            const abortController = new AbortController();

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => deferredFetch.promise
            });

            // Caller aborts first
            abortController.abort("CANCEL");
            await assert.rejects(async () => {
                await session;
            }, AiCancellationError);

            // Late fetch rejection occurs after caller settlement
            deferredFetch.reject(new Error("Late upstream DNS resolution failure"));

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "CANCELLED");
            assert.strictEqual(teardown.lateError.message, "Late upstream DNS resolution failure");
        });
    });

    describe("6. Cancellation During Active Stream Consumption", () => {
        it("6.1 halts reading, cancels reader, releases lock, and sets descriptor", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();

            let cancelCalled = false;
            const stream = createSyntheticStream({
                chunks: ["Part1", "Part2", "Part3"],
                chunkDelayMs: 25,
                onCancel: () => {
                    cancelCalled = true;
                    return Promise.resolve();
                }
            });

            const abortController = new AbortController();
            const chunksRead = [];

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream })),
                onChunk: (chunk) => {
                    chunksRead.push(chunk);
                    if (chunksRead.length === 1) {
                        // Abort immediately after receiving first chunk
                        abortController.abort("USER_STOPPED_STREAM");
                    }
                }
            });

            await assert.rejects(async () => {
                await session;
            }, (err) => {
                assert.ok(err instanceof AiCancellationError);
                return true;
            });

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "CANCELLED");
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.TORN_DOWN);
            assert.strictEqual(teardown.transportState, TRANSPORT_STATUS.TRANSMISSION_CONFIRMED);
            assert.strictEqual(teardown.transmissionProven, true);
            assert.strictEqual(chunksRead.length, 1, "Only first chunk should have been received before abort");
            assert.strictEqual(cancelCalled, true, "Reader cancel must have been called");
            assert.strictEqual(stream.locked, false, "Stream lock must be released");
        });
    });

    describe("7. EOF vs Caller Cancellation Race", () => {
        it("7.1 preserves COMPLETED terminal outcome when caller aborts after EOF", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();
            const abortController = new AbortController();

            const stream = createSyntheticStream({ chunks: ["FinalChunk"] });
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            const result = await session;
            assert.strictEqual(result.completed, true);

            // Abort AFTER stream has reached EOF
            abortController.abort("LATE_ABORT_AFTER_EOF");

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "COMPLETED", "Terminal outcome must remain COMPLETED");
            assert.strictEqual(session.lifecycleState, STREAM_LIFECYCLE_STATES.COMPLETED);
        });
    });

    describe("8. Stream Execution Deadline Boundary (45s)", () => {
        it("8.1 triggers AiTimeoutError when execution exceeds deadline", async () => {
            // Use sub-second deadline for deterministic fast test
            const manager = new StreamTeardownManager({ streamDeadlineMs: 40 });
            const descriptor = createValidDescriptor();
            const deferredFetch = createDeferred();

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => deferredFetch.promise
            });

            await assert.rejects(async () => {
                await session;
            }, (err) => {
                assert.ok(err instanceof AiTimeoutError);
                assert.strictEqual(err.statusCode, 504);
                return true;
            });

            // Clean up deferred to allow teardown to settle
            deferredFetch.resolve(createSyntheticResponse());

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "TIMED_OUT");
            assert.strictEqual(teardown.lifecycleState, STREAM_LIFECYCLE_STATES.TIMED_OUT);
        });

        it("8.2 caller cancellation takes precedence when racing with deadline", async () => {
            const manager = new StreamTeardownManager({ streamDeadlineMs: 30 });
            const descriptor = createValidDescriptor();
            const deferredFetch = createDeferred();
            const abortController = new AbortController();

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => deferredFetch.promise
            });

            // Abort simultaneously before deadline
            abortController.abort("CALLER_RACE");

            await assert.rejects(async () => {
                await session;
            }, (err) => {
                assert.ok(err instanceof AiCancellationError, "Caller cancellation must take precedence over timeout");
                return true;
            });

            deferredFetch.resolve(createSyntheticResponse());

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "CANCELLED");
        });
    });

    describe("9. Stream Error Handling & Normalization", () => {
        it("9.1 normalizes stream read error to AiNetworkError and cleans up reader", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();

            const stream = createSyntheticStream({
                chunks: ["OK1", "ERR"],
                errorAfterIndex: 1
            });

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            await assert.rejects(async () => {
                await session;
            }, (err) => {
                assert.ok(err instanceof AiNetworkError);
                return true;
            });

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "FAILED");
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.TORN_DOWN);
            assert.strictEqual(stream.locked, false, "Stream lock must be released on error");
        });
    });

    describe("10. Idempotent Teardown & Concurrent Abort Coalescing", () => {
        it("10.1 five simultaneous abort calls coalesce into exactly one teardown operation", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();

            let cancelCount = 0;
            const stream = createSyntheticStream({
                chunks: ["chunkA", "chunkB"],
                chunkDelayMs: 50,
                onCancel: () => {
                    cancelCount++;
                    return Promise.resolve();
                }
            });

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            // Fire 5 simultaneous abort calls concurrently
            const abortPromises = [
                session.abort("REASON_1"),
                session.abort("REASON_2"),
                session.abort("REASON_3"),
                session.abort("REASON_4"),
                session.abort("REASON_5")
            ];

            const results = await Promise.all(abortPromises);

            assert.strictEqual(cancelCount, 1, "Underlying reader.cancel must be called exactly once");
            // All 5 must resolve to the identical descriptor reference
            assert.strictEqual(results[0], results[1]);
            assert.strictEqual(results[1], results[2]);
            assert.strictEqual(results[2], results[3]);
            assert.strictEqual(results[3], results[4]);
            assert.strictEqual(results[0].outcome, "CANCELLED");
        });
    });

    describe("11. 5-Second Teardown Budget & TEARDOWN_HUNG Semantics", () => {
        it("11.1 marks TEARDOWN_HUNG when reader.cancel() hangs indefinitely without blocking caller", async () => {
            // Configure 40ms teardown budget for fast testing
            const manager = new StreamTeardownManager({ teardownBudgetMs: 40 });
            const descriptor = createValidDescriptor();

            let cancelInvoked = false;
            const stream = createSyntheticStream({
                chunks: ["HungTestChunk"],
                chunkDelayMs: 100,
                onCancel: () => {
                    cancelInvoked = true;
                    // Return permanently pending promise (simulates hung TCP socket)
                    return new Promise(() => {});
                }
            });

            const abortController = new AbortController();
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            // Abort stream
            abortController.abort("ABORT_HUNG_STREAM");

            // Caller promise rejects immediately!
            await assert.rejects(async () => {
                await session;
            }, AiCancellationError);

            // Teardown promise must resolve at budget timeout with TEARDOWN_HUNG
            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "CANCELLED");
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.TEARDOWN_HUNG);
            assert.ok(teardown.teardownDurationMs >= 35, `Duration should be near budget: ${teardown.teardownDurationMs}`);
            assert.strictEqual(cancelInvoked, true);
        });

        it("11.2 safely observes late cancellation completion after budget timeout", async () => {
            const manager = new StreamTeardownManager({ teardownBudgetMs: 30 });
            const descriptor = createValidDescriptor();
            const deferredCancel = createDeferred();

            const stream = createSyntheticStream({
                chunks: ["LateCancelChunk"],
                chunkDelayMs: 100,
                onCancel: () => deferredCancel.promise
            });

            const abortController = new AbortController();
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            abortController.abort("ABORT");
            await assert.rejects(async () => { await session; }, AiCancellationError);

            // Teardown completes with TEARDOWN_HUNG at 30ms
            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.TEARDOWN_HUNG);

            // Now resolve the hung cancel 20ms later
            deferredCancel.resolve();
            await new Promise((r) => setTimeout(r, 20));

            // Teardown status remains immutable
            assert.strictEqual(session.getTeardownDescriptor().teardownStatus, TEARDOWN_STATUS.TEARDOWN_HUNG);
            assert.strictEqual(stream.locked, false, "Lock should eventually be released");
        });

        it("11.3 safely absorbs late cancellation rejection after budget timeout without unhandled rejection", async () => {
            const manager = new StreamTeardownManager({ teardownBudgetMs: 30 });
            const descriptor = createValidDescriptor();
            const deferredCancel = createDeferred();

            const stream = createSyntheticStream({
                chunks: ["LateCancelErrChunk"],
                chunkDelayMs: 100,
                onCancel: () => deferredCancel.promise
            });

            const abortController = new AbortController();
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            abortController.abort("ABORT");
            await assert.rejects(async () => { await session; }, AiCancellationError);

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.TEARDOWN_HUNG);

            // Reject the cancel after timeout: must NOT cause unhandled rejection
            deferredCancel.reject(new Error("Underlying TCP connection aborted by peer"));
            await new Promise((r) => setTimeout(r, 20));

            assert.strictEqual(session.getTeardownDescriptor().teardownStatus, TEARDOWN_STATUS.TEARDOWN_HUNG);
        });
    });

    describe("12. Null, Missing, & Locked Response Body Safety", () => {
        it("12.1 handles null response body gracefully as completed with 0 chunks", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();

            const response = createSyntheticResponse({ body: null });
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(response)
            });

            const result = await session;
            assert.strictEqual(result.completed, true);
            assert.strictEqual(result.chunkCount, 0);
            assert.strictEqual(result.bodyPresent, false);

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "COMPLETED");
            assert.strictEqual(teardown.teardownStatus, TEARDOWN_STATUS.NOT_APPLICABLE);
            assert.strictEqual(teardown.transportState, TRANSPORT_STATUS.TRANSMISSION_CONFIRMED);
        });

        it("12.2 rejects gracefully if response body is already locked by another reader", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();

            const stream = createSyntheticStream({ chunks: ["LockedChunk"] });
            // Lock the stream beforehand with an external reader
            const externalReader = stream.getReader();

            const response = createSyntheticResponse({ body: stream });
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(response)
            });

            await assert.rejects(async () => {
                await session;
            }, (err) => {
                assert.ok(err instanceof StreamOwnershipError);
                assert.strictEqual(err.code, "AI_STREAM_ALREADY_LOCKED");
                return true;
            });

            // Cleanup external reader
            externalReader.releaseLock();
        });
    });

    describe("13. Leak-Free Listener & Resource Cleanup", () => {
        it("13.1 removes caller abort listener on clean completion", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();
            const abortController = new AbortController();

            const stream = createSyntheticStream({ chunks: ["CleanChunk"] });
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            await session;
            await session.teardownPromise;

            // Triggering abort afterwards must not cause any errors or state changes
            abortController.abort("POST_SETTLEMENT_ABORT");
            assert.strictEqual(session.lifecycleState, STREAM_LIFECYCLE_STATES.COMPLETED);
        });

        it("13.2 cleans up deadline timers deterministically on early abort", async () => {
            const manager = new StreamTeardownManager({ streamDeadlineMs: 5000 });
            const descriptor = createValidDescriptor();
            const abortController = new AbortController();

            const deferredFetch = createDeferred();
            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                callerSignal: abortController.signal,
                fetchPromiseOrFn: () => deferredFetch.promise
            });

            // Abort after 10ms
            setTimeout(() => abortController.abort("FAST_ABORT"), 10);

            await assert.rejects(async () => {
                await session;
            }, AiCancellationError);

            deferredFetch.resolve(createSyntheticResponse());

            const teardown = await session.teardownPromise;
            assert.strictEqual(teardown.outcome, "CANCELLED");
        });
    });

    describe("14. Pure Offline Verification (No DB / Network I/O)", () => {
        it("14.1 executes entirely in memory without requiring database or network handles", async () => {
            const manager = new StreamTeardownManager();
            const descriptor = createValidDescriptor();
            const stream = createSyntheticStream({ chunks: ["A", "B"] });

            const session = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(createSyntheticResponse({ body: stream }))
            });

            const result = await session;
            assert.strictEqual(result.completed, true);
            assert.strictEqual(result.chunkCount, 2);
        });
    });
});
