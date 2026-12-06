/**
 * @file lifecycleAndHealth.test.js
 * @description Comprehensive unit and integration test suite for Unit 10:
 * Service Wiring, Health Probes & Graceful Shutdown.
 *
 * Phase 1.10 — Unit 10 acceptance suite.
 */

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { EventEmitter } = require("node:events");

const {
    ApplicationLifecycleCoordinator,
    LIFECYCLE_STATES,
    DEFAULT_PHASE_TIMEOUTS,
    DEFAULT_HARD_DEADLINE_MS,
    withTimeout
} = require("../../src/services/ai/lifecycle/ApplicationLifecycleCoordinator");

const { StreamTeardownManager, StreamSession, StreamTeardownError } = require("../../src/services/ai/StreamTeardownManager");
const { app, startServer, lifecycleCoordinator: serverLifecycleCoordinator } = require("../../src/server");

// Helper: Creates a deterministic mock session
function createMockStreamSession({
    teardownStatus = "TORN_DOWN",
    delayMs = 10,
    rejectTeardown = false,
    timers = global
} = {}) {
    let aborted = false;
    let abortReason = null;
    let resolveTeardown;
    let rejectTeardownFn;

    const teardownPromise = new Promise((resolve, reject) => {
        resolveTeardown = resolve;
        rejectTeardownFn = reject;
    });

    // Absorb silent rejections
    teardownPromise.catch(() => {});

    const abortFn = (reason = "CALLER_ABORTED") => {
        aborted = true;
        abortReason = reason;
        timers.setTimeout(() => {
            if (rejectTeardown) {
                rejectTeardownFn(new Error("Teardown error"));
            } else {
                resolveTeardown({ teardownStatus, reason });
            }
        }, delayMs);
        return teardownPromise;
    };

    const resultPromise = new Promise((resolve) => {
        timers.setTimeout(() => resolve({ completed: true }), delayMs);
    });

    const session = new StreamSession({
        authorizationDescriptor: { authorized: true, attemptId: "att-mock", usageRequestId: "req-mock" },
        resultPromise,
        teardownPromise,
        abortFn,
        getDescriptorFn: () => ({ teardownStatus, abortReason }),
        stateAccessor: () => ({
            lifecycleState: aborted ? "CANCELLED" : "STREAMING",
            transportState: "TRANSMISSION_CONFIRMED",
            transmissionProven: true,
            chunksEmitted: 1,
            chunks: ["data"],
            callerSettled: true,
            teardownCompleted: true
        })
    });

    return { session, abortFn, resolveTeardown, rejectTeardownFn };
}

describe("Unit 10: Application Lifecycle Coordinator — Core State & Probes", () => {
    it("initializes in STARTING state with zero active streams and zero requests", () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        assert.equal(coordinator.state, LIFECYCLE_STATES.STARTING);
        assert.equal(coordinator.isReady, false);
        assert.equal(coordinator.isShuttingDown, false);
        assert.equal(coordinator.isRecovered, false);
        assert.equal(coordinator.activeRequests, 0);
        assert.equal(coordinator.activeStreamsCount, 0);
    });

    it("GET /health/live returns HTTP 200 in-memory without querying database or AI quota", () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        let resStatus = null;
        let resJson = null;

        const fakeRes = {
            status(code) {
                resStatus = code;
                return this;
            },
            json(payload) {
                resJson = payload;
                return this;
            }
        };

        coordinator.handleLiveness({}, fakeRes);
        assert.equal(resStatus, 200);
        assert.equal(resJson.status, "alive");
        assert.ok(typeof resJson.timestamp === "number");
    });

    it("GET /health/ready returns HTTP 503 during STARTING state", () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        let resStatus = null;
        let resJson = null;

        const fakeRes = {
            status(code) {
                resStatus = code;
                return this;
            },
            json(payload) {
                resJson = payload;
                return this;
            }
        };

        coordinator.handleReadiness({}, fakeRes);
        assert.equal(resStatus, 503);
        assert.equal(resJson.status, "not_ready");
        assert.equal(resJson.reason, "SERVER_STARTING");
    });

    it("GET /health/ready returns HTTP 200 after recovery and markReady transition", () => {
        const fakeLeaseEngine = { state: "ACTIVE_COORDINATOR" };
        const coordinator = new ApplicationLifecycleCoordinator({ leaseFencingEngine: fakeLeaseEngine });

        coordinator.markRecoveryComplete();
        coordinator.markReady();

        assert.equal(coordinator.isReady, true);
        assert.equal(coordinator.state, LIFECYCLE_STATES.READY);

        let resStatus = null;
        let resJson = null;
        const fakeRes = {
            status(code) {
                resStatus = code;
                return this;
            },
            json(payload) {
                resJson = payload;
                return this;
            }
        };

        coordinator.handleReadiness({}, fakeRes);
        assert.equal(resStatus, 200);
        assert.equal(resJson.status, "ready");
        assert.equal(resJson.leaseState, "ACTIVE_COORDINATOR");
        assert.equal(resJson.isCoordinator, true);
    });

    it("Standby readiness reports isCoordinator: false without bypassing lease fencing", () => {
        const fakeLeaseEngine = { state: "STANDBY" };
        const coordinator = new ApplicationLifecycleCoordinator({ leaseFencingEngine: fakeLeaseEngine });

        coordinator.markRecoveryComplete();
        coordinator.markReady();

        let resStatus = null;
        let resJson = null;
        const fakeRes = {
            status(code) {
                resStatus = code;
                return this;
            },
            json(payload) {
                resJson = payload;
                return this;
            }
        };

        coordinator.handleReadiness({}, fakeRes);
        assert.equal(resStatus, 200);
        assert.equal(resJson.leaseState, "STANDBY");
        assert.equal(resJson.isCoordinator, false);
    });

    it("GET /health/ready returns HTTP 503 if connection pool is ending or ended", () => {
        const fakePool = { ending: true, ended: false };
        const fakeLeaseEngine = { state: "ACTIVE_COORDINATOR" };
        const coordinator = new ApplicationLifecycleCoordinator({ pool: fakePool, leaseFencingEngine: fakeLeaseEngine });

        coordinator.markRecoveryComplete();
        coordinator.markReady();

        let resStatus = null;
        let resJson = null;
        const fakeRes = {
            status(code) {
                resStatus = code;
                return this;
            },
            json(payload) {
                resJson = payload;
                return this;
            }
        };

        coordinator.handleReadiness({}, fakeRes);
        assert.equal(resStatus, 503);
        assert.equal(resJson.reason, "POOL_SHUTTING_DOWN");
    });

    it("trackRequest increments synchronously and unregisters idempotently on finish or premature close", () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        assert.equal(coordinator.activeRequests, 0);

        const res1 = new EventEmitter();
        coordinator.trackRequest({}, res1);
        assert.equal(coordinator.activeRequests, 1);

        // Emitting finish decrements once; subsequent close and repeated finish must not double-decrement or go negative
        res1.emit("finish");
        assert.equal(coordinator.activeRequests, 0);
        res1.emit("close");
        assert.equal(coordinator.activeRequests, 0);
        res1.emit("finish");
        assert.equal(coordinator.activeRequests, 0);

        // Concurrent requests with premature close on one and normal finish on the other
        const res2 = new EventEmitter();
        const res3 = new EventEmitter();
        coordinator.trackRequest({}, res2);
        coordinator.trackRequest({}, res3);
        assert.equal(coordinator.activeRequests, 2);

        // Premature close unregisters res2 once; later finish does not double-decrement
        res2.emit("close");
        assert.equal(coordinator.activeRequests, 1);
        res2.emit("finish");
        assert.equal(coordinator.activeRequests, 1);

        // Finishing res3 returns activeRequests to zero; extra close does not go negative
        res3.emit("finish");
        assert.equal(coordinator.activeRequests, 0);
        res3.emit("close");
        assert.equal(coordinator.activeRequests, 0);
    });
});

describe("Unit 10: Active AI Stream Registration & Interception", () => {
    it("wraps StreamTeardownManager.manageStream and registers returned session synchronously", () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        const manager = new StreamTeardownManager();
        coordinator.wrapStreamTeardownManager(manager);

        const descriptor = {
            authorized: true,
            attemptId: "att-test-01",
            usageRequestId: "req-test-01"
        };

        const session = manager.manageStream({
            authorizationDescriptor: descriptor,
            fetchPromiseOrFn: () => Promise.resolve(new Response("hello"))
        });

        assert.ok(session instanceof StreamSession);
        assert.equal(coordinator.activeStreamsCount, 1);
        session.abort("TEST_END");
    });

    it("registers five concurrent sessions independently and tracks all of them", () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        const manager = new StreamTeardownManager();
        coordinator.wrapStreamTeardownManager(manager);

        const sessions = [];
        for (let i = 0; i < 5; i++) {
            const descriptor = {
                authorized: true,
                attemptId: `att-test-0${i}`,
                usageRequestId: `req-test-0${i}`
            };
            const s = manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(new Response(`chunk-${i}`))
            });
            sessions.push(s);
        }

        assert.equal(coordinator.activeStreamsCount, 5);
        for (const s of sessions) {
            s.abort("TEST_CLEANUP");
        }
    });

    it("forwards arguments and preserves original synchronous validation exceptions", () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        const manager = new StreamTeardownManager();
        coordinator.wrapStreamTeardownManager(manager);

        // Missing descriptor -> must throw synchronously
        assert.throws(() => {
            manager.manageStream({});
        }, /dispatch authorization descriptor is missing/);
    });

    it("unregisters session automatically when teardown settles", async () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        const { session } = createMockStreamSession({ delayMs: 5 });

        coordinator._registerActiveSession(session);
        assert.equal(coordinator.activeStreamsCount, 1);

        session.abort("TEST");
        await session.teardownPromise;

        // Allow microtask cycle to flush finally handler
        await new Promise((r) => setTimeout(r, 10));
        assert.equal(coordinator.activeStreamsCount, 0);
    });

    it("teardown rejection does not create unhandled rejection and unregisters session", async () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        const { session } = createMockStreamSession({ delayMs: 5, rejectTeardown: true });

        coordinator._registerActiveSession(session);
        assert.equal(coordinator.activeStreamsCount, 1);

        session.abort("TEST");
        await session.teardownPromise.catch(() => {});

        await new Promise((r) => setTimeout(r, 10));
        assert.equal(coordinator.activeStreamsCount, 0);
    });

    it("rejects new stream registration after shutdown begins with HTTP 503 StreamTeardownError", async () => {
        const coordinator = new ApplicationLifecycleCoordinator();
        const manager = new StreamTeardownManager();
        coordinator.wrapStreamTeardownManager(manager);

        coordinator._isShuttingDown = true;
        coordinator._state = LIFECYCLE_STATES.DRAINING;

        const descriptor = {
            authorized: true,
            attemptId: "att-late",
            usageRequestId: "req-late"
        };

        assert.throws(() => {
            manager.manageStream({
                authorizationDescriptor: descriptor,
                fetchPromiseOrFn: () => Promise.resolve(new Response("never"))
            });
        }, (err) => {
            assert.ok(err instanceof StreamTeardownError);
            assert.equal(err.statusCode, 503);
            assert.equal(err.code, "AI_SERVER_SHUTTING_DOWN");
            return true;
        });
    });
});

describe("Unit 10: Graceful Shutdown Timing & Phase Budget", () => {
    it("phase allocations sum strictly to 7,500ms with a 9,000ms hard deadline", () => {
        const {
            PHASE1_DRAIN_MS,
            PHASE2_SERVER_CLOSE_MS,
            PHASE3_STREAM_TEARDOWN_MS,
            PHASE5_LEASE_RELEASE_MS,
            PHASE6_POOL_END_MS
        } = DEFAULT_PHASE_TIMEOUTS;

        const totalPhaseBudget =
            PHASE1_DRAIN_MS +
            PHASE2_SERVER_CLOSE_MS +
            PHASE3_STREAM_TEARDOWN_MS +
            PHASE5_LEASE_RELEASE_MS +
            PHASE6_POOL_END_MS;

        assert.equal(totalPhaseBudget, 7500);
        assert.equal(DEFAULT_HARD_DEADLINE_MS, 9000);

        const internalSafetyMargin = DEFAULT_HARD_DEADLINE_MS - totalPhaseBudget;
        assert.equal(internalSafetyMargin, 1500);

        const externalSupervisorGrace = 10000;
        const externalSafetyBuffer = externalSupervisorGrace - DEFAULT_HARD_DEADLINE_MS;
        assert.equal(externalSafetyBuffer, 1000);
    });

    it("duplicate shutdown signals return the exact same promise without competing teardown", async () => {
        let drainCount = 0;
        let releaseCount = 0;
        let exitCode = null;

        const fakeLeaseEngine = {
            state: "ACTIVE_COORDINATOR",
            async drain() {
                drainCount++;
                this.state = "DRAINING";
            },
            async release() {
                releaseCount++;
                this.state = "RELEASED";
                return true;
            }
        };

        const fakePool = {
            ending: false,
            ended: false,
            async end() {
                this.ending = true;
                this.ended = true;
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            leaseFencingEngine: fakeLeaseEngine,
            pool: fakePool,
            exitFn: (code) => {
                exitCode = code;
            }
        });

        coordinator.markRecoveryComplete();
        coordinator.markReady();

        const p1 = coordinator.shutdown("SIGTERM");
        const p2 = coordinator.shutdown("SIGINT");

        assert.strictEqual(p1, p2);

        await p1;

        assert.equal(drainCount, 1);
        assert.equal(releaseCount, 1);
        assert.equal(exitCode, 0);
        assert.equal(coordinator.state, LIFECYCLE_STATES.TERMINATED);
    });

    it("aborts all active streaming sessions during Phase 3 of shutdown", async () => {
        let exitCode = null;
        const coordinator = new ApplicationLifecycleCoordinator({
            exitFn: (code) => {
                exitCode = code;
            }
        });

        const s1 = createMockStreamSession({ delayMs: 5 });
        const s2 = createMockStreamSession({ delayMs: 5 });

        coordinator._registerActiveSession(s1.session);
        coordinator._registerActiveSession(s2.session);
        assert.equal(coordinator.activeStreamsCount, 2);

        await coordinator.shutdown("MANUAL_TEST");

        assert.equal(s1.session.getTeardownDescriptor().abortReason, "SERVER_SHUTDOWN");
        assert.equal(s2.session.getTeardownDescriptor().abortReason, "SERVER_SHUTDOWN");
        assert.equal(exitCode, 0);
    });

    it("reports hung stream teardown accurately and marks shutdown unclean", async () => {
        let exitCode = null;
        const coordinator = new ApplicationLifecycleCoordinator({
            exitFn: (code) => {
                exitCode = code;
            }
        });

        const hungSession = createMockStreamSession({
            teardownStatus: "TEARDOWN_HUNG",
            delayMs: 5
        });

        coordinator._registerActiveSession(hungSession.session);

        const result = await coordinator.shutdown("HUNG_STREAM_TEST");

        assert.equal(result.hungStreams, 1);
        assert.equal(result.uncleanShutdown, true);
        assert.equal(exitCode, 1);
    });

    it("timed-out lease drain flags ambiguousDrain and causes non-zero exit", async () => {
        let exitCode = null;
        let drainQueryFinished = false;

        const fakeLeaseEngine = {
            state: "ACTIVE_COORDINATOR",
            async drain() {
                // Simulate slow query exceeding 50ms test timeout
                await new Promise((r) => setTimeout(r, 100));
                drainQueryFinished = true;
            },
            async release() {
                return true;
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            leaseFencingEngine: fakeLeaseEngine,
            exitFn: (code) => {
                exitCode = code;
            },
            phaseTimeouts: { PHASE1_DRAIN_MS: 30 }
        });

        const result = await coordinator.shutdown("SLOW_DRAIN_TEST");

        assert.equal(result.ambiguousDrain, true);
        assert.equal(result.uncleanShutdown, true);
        assert.equal(exitCode, 1);

        // Verify underlying operation continued running
        await new Promise((r) => setTimeout(r, 120));
        assert.equal(drainQueryFinished, true);
    });

    it("timed-out lease release flags ambiguousRelease and relies on TTL", async () => {
        let exitCode = null;

        const fakeLeaseEngine = {
            state: "ACTIVE_COORDINATOR",
            async drain() {},
            async release() {
                await new Promise((r) => setTimeout(r, 100));
                return true;
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            leaseFencingEngine: fakeLeaseEngine,
            exitFn: (code) => {
                exitCode = code;
            },
            phaseTimeouts: { PHASE5_LEASE_RELEASE_MS: 30 }
        });

        const result = await coordinator.shutdown("SLOW_RELEASE_TEST");

        assert.equal(result.ambiguousRelease, true);
        assert.equal(result.uncleanShutdown, true);
        assert.equal(exitCode, 1);
    });

    it("hard deadline timer fires and forces process exit with code 1 if shutdown hangs", async () => {
        let exitCode = null;

        const fakeLeaseEngine = {
            state: "ACTIVE_COORDINATOR",
            async drain() {
                // Hang indefinitely
                await new Promise(() => {});
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            leaseFencingEngine: fakeLeaseEngine,
            hardDeadlineMs: 40,
            exitFn: (code) => {
                exitCode = code;
            }
        });

        coordinator.shutdown("HARD_DEADLINE_TEST");

        await new Promise((r) => setTimeout(r, 60));

        assert.equal(exitCode, 1);
        assert.equal(coordinator.state, LIFECYCLE_STATES.FAILED);
    });

    it("bounds Phase 6 pool.end() timeout at 1,250ms, classifies poolShutdownFailed and uncleanShutdown, exits non-zero, and observes late pool rejection", async () => {
        let exitCode = null;
        let poolEndCalled = false;
        let poolEndSettled = false;
        let rejectPoolEnd = null;
        let nowMs = 1000;
        let nextTimerId = 1;
        const scheduledTimers = new Map();

        const deterministicTimers = {
            setTimeout(fn, ms) {
                const id = nextTimerId++;
                const entry = { id, fn, ms, cleared: false, unref() {} };
                scheduledTimers.set(id, entry);
                // Immediately trigger the Phase 6 1,250ms timeout without real-time delay
                if (ms === DEFAULT_PHASE_TIMEOUTS.PHASE6_POOL_END_MS) {
                    setImmediate(() => {
                        if (!entry.cleared) {
                            nowMs += ms;
                            fn();
                        }
                    });
                }
                return id;
            },
            clearTimeout(id) {
                const entry = scheduledTimers.get(id);
                if (entry) {
                    entry.cleared = true;
                    scheduledTimers.delete(id);
                }
            }
        };

        const fakePool = {
            ending: false,
            ended: false,
            end() {
                poolEndCalled = true;
                const p = new Promise((_, reject) => {
                    rejectPoolEnd = reject;
                });
                p.then(
                    () => { poolEndSettled = true; },
                    () => { poolEndSettled = true; }
                );
                return p;
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            pool: fakePool,
            clock: () => nowMs,
            timers: deterministicTimers,
            exitFn: (code) => {
                exitCode = code;
            }
        });

        coordinator.markRecoveryComplete();
        coordinator.markReady();

        const result = await coordinator.shutdown("POOL_TIMEOUT_TEST");

        assert.equal(poolEndCalled, true);
        // Underlying pool.end() promise was NOT cancelled by Promise.race timeout
        assert.equal(poolEndSettled, false);
        assert.equal(result.poolShutdownFailed, true);
        assert.equal(result.uncleanShutdown, true);
        assert.equal(result.isClean, false);
        assert.equal(exitCode, 1);

        // Late rejection from underlying pool.end() must be safely observed with zero unhandled rejections
        rejectPoolEnd(new Error("Simulated late pool socket teardown error"));
        await new Promise((r) => setImmediate(r));
        assert.equal(poolEndSettled, true);
    });
});

describe("Unit 10: Startup Sequencing & Cleanup Guarantees", () => {
    it("aborts startup if database reachability check fails", async () => {
        let exitCode = null;
        const fakePool = {
            async query() {
                throw new Error("ECONNREFUSED database unavailable");
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            pool: fakePool,
            exitFn: (code) => {
                exitCode = code;
            }
        });

        const res = await coordinator.abortStartup(new Error("ECONNREFUSED"), { stage: "DATABASE_CONNECTIVITY" });

        assert.equal(coordinator.state, LIFECYCLE_STATES.FAILED);
        assert.equal(exitCode, 1);
        assert.equal(res.cleanupStatus, "NO_LEASE_ACQUIRED");
    });

    it("aborts startup if crash recovery reports failed candidates", async () => {
        let exitCode = null;
        const coordinator = new ApplicationLifecycleCoordinator({
            exitFn: (code) => {
                exitCode = code;
            }
        });

        const res = await coordinator.abortStartup(
            new Error("Crash recovery encountered 2 unresolvable attempts"),
            { stage: "CRASH_RECOVERY_UNRESOLVED" }
        );

        assert.equal(coordinator.state, LIFECYCLE_STATES.FAILED);
        assert.equal(exitCode, 1);
        assert.equal(res.cleanupStatus, "NO_LEASE_ACQUIRED");
    });

    it("attempts bounded lease release if listener bind fails after lease acquisition", async () => {
        let exitCode = null;
        let releaseCalled = false;

        const fakeLeaseEngine = {
            state: "ACTIVE_COORDINATOR",
            stopHeartbeatLoop() {},
            async release() {
                releaseCalled = true;
                return true;
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            leaseFencingEngine: fakeLeaseEngine,
            exitFn: (code) => {
                exitCode = code;
            }
        });

        const res = await coordinator.abortStartup(new Error("EADDRINUSE"), { stage: "HTTP_LISTENER_BIND" });

        assert.equal(coordinator.state, LIFECYCLE_STATES.FAILED);
        assert.equal(exitCode, 1);
        assert.equal(releaseCalled, true);
        assert.equal(res.cleanupStatus, "LEASE_RELEASE_CONFIRMED");
    });

    it("falls back to 45s TTL when lease release times out during startup abort", async () => {
        let exitCode = null;

        const fakeLeaseEngine = {
            state: "ACTIVE_COORDINATOR",
            stopHeartbeatLoop() {},
            async release() {
                await new Promise((r) => setTimeout(r, 80));
                return true;
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            leaseFencingEngine: fakeLeaseEngine,
            phaseTimeouts: { PHASE5_LEASE_RELEASE_MS: 30 },
            exitFn: (code) => {
                exitCode = code;
            }
        });

        const res = await coordinator.abortStartup(new Error("EADDRINUSE"), { stage: "HTTP_LISTENER_BIND" });

        assert.equal(coordinator.state, LIFECYCLE_STATES.FAILED);
        assert.equal(exitCode, 1);
        assert.equal(res.cleanupStatus, "LEASE_RELEASE_AMBIGUOUS_TTL_FALLBACK");
    });

    it("aborts startup on LEASE_INITIALIZATION failure without false lease release and observes pool cleanup errors", async () => {
        let exitCode = null;
        let queryCalled = false;
        let poolEndCalled = false;
        let releaseCalled = false;
        let stopHeartbeatCalled = false;
        let observedAbortArgs = null;
        let observedAbortResult = null;

        const fakePool = {
            ending: false,
            ended: false,
            async query(sql) {
                queryCalled = true;
                return { rows: [{ "?column?": 1 }] };
            },
            async end() {
                poolEndCalled = true;
                throw new Error("Simulated pool.end() cleanup failure during startup abort");
            }
        };

        const fakeLeaseEngine = {
            state: "UNINITIALIZED",
            stopHeartbeatLoop() {
                stopHeartbeatCalled = true;
            },
            async initialize() {
                throw new Error("Simulated lease initialization failure");
            },
            async release() {
                releaseCalled = true;
                return true;
            }
        };

        const coordinator = new ApplicationLifecycleCoordinator({
            pool: fakePool,
            leaseFencingEngine: fakeLeaseEngine,
            exitFn: (code) => {
                exitCode = code;
            }
        });

        const origAbortStartup = coordinator.abortStartup.bind(coordinator);
        coordinator.abortStartup = async (err, opts) => {
            observedAbortArgs = { err, opts };
            observedAbortResult = await origAbortStartup(err, opts);
            return observedAbortResult;
        };

        const server = await startServer({
            port: 0,
            pool: fakePool,
            leaseFencingEngine: fakeLeaseEngine,
            lifecycleCoordinator: coordinator
        });

        assert.equal(server, null);
        assert.equal(queryCalled, true);
        assert.equal(coordinator._server, null);
        assert.equal(coordinator.isReady, false);
        assert.equal(coordinator.state, LIFECYCLE_STATES.FAILED);
        assert.equal(stopHeartbeatCalled, true);
        assert.equal(releaseCalled, false);
        assert.equal(poolEndCalled, true);
        assert.equal(exitCode, 1);
        assert.equal(observedAbortArgs?.opts?.stage, "LEASE_INITIALIZATION");
        assert.equal(observedAbortResult?.cleanupStatus, "NO_LEASE_ACQUIRED");
    });
});

describe("Unit 10: Express Route & Middleware Integration Verification", () => {
    it("preserves GET /api/hello endpoint", async () => {
        let resJson = null;
        const fakeRes = {
            json(payload) {
                resJson = payload;
            }
        };

        const stack = (app.router || app._router).stack;
        const helloLayer = stack.find((r) => r.route && r.route.path === "/api/hello");
        assert.ok(helloLayer, "Route /api/hello must exist");
        helloLayer.route.stack[0].handle({}, fakeRes);

        assert.deepEqual(resJson, { message: "Connection Successfull!!!" });
    });

    it("verifies career strategist route mounts verifyToken, careerAssessmentLimiter, and controller", () => {
        const stack = (app.router || app._router).stack;
        const routerLayers = stack.filter((layer) => layer.name === "router");

        // Find the router containing /assessment route
        const strategistMount = routerLayers.find((layer) => {
            return layer.handle?.stack?.some((s) => s.route?.path === "/assessment");
        });
        assert.ok(strategistMount, "Sub-router containing /assessment must be mounted");

        const subRouter = strategistMount.handle;
        const assessmentRoute = subRouter.stack.find((r) => r.route && r.route.path === "/assessment");
        assert.ok(assessmentRoute, "Route /assessment must exist on career-strategist router");

        // Verify the 3-middleware chain: verifyToken, limiter, generateAssessment
        assert.equal(assessmentRoute.route.stack.length, 3);
    });

    it("request-tracking middleware rejects new requests with HTTP 503 SERVER_SHUTTING_DOWN during shutdown without invoking downstream handlers or incrementing activeRequests", async () => {
        const prevShuttingDown = serverLifecycleCoordinator._isShuttingDown;
        const initialActiveRequests = serverLifecycleCoordinator.activeRequests;

        const stack = (app.router || app._router).stack;
        const helloIndex = stack.findIndex((r) => r.route && r.route.path === "/api/hello");
        assert.ok(helloIndex >= 0, "Expected /api/hello route layer");
        const trackingMiddlewareLayer = stack[helloIndex + 1];
        assert.ok(trackingMiddlewareLayer && typeof trackingMiddlewareLayer.handle === "function");

        const server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address();

        try {
            serverLifecycleCoordinator._isShuttingDown = true;

            // 1. Direct middleware check verifying next() is not invoked
            let nextCalled = false;
            let mwStatus = null;
            let mwPayload = null;
            trackingMiddlewareLayer.handle(
                {},
                {
                    status(code) {
                        mwStatus = code;
                        return this;
                    },
                    json(payload) {
                        mwPayload = payload;
                        return this;
                    }
                },
                () => {
                    nextCalled = true;
                }
            );
            assert.equal(nextCalled, false);
            assert.equal(mwStatus, 503);
            assert.equal(mwPayload?.error?.code, "SERVER_SHUTTING_DOWN");
            assert.equal(serverLifecycleCoordinator.activeRequests, initialActiveRequests);

            // 2. Full Express HTTP pipeline check hitting /api/career-strategist/assessment
            const response = await fetch(`http://127.0.0.1:${port}/api/career-strategist/assessment`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({})
            });
            const body = await response.json();

            assert.equal(response.status, 503);
            assert.equal(body?.error?.code, "SERVER_SHUTTING_DOWN");
            assert.equal(serverLifecycleCoordinator.activeRequests, initialActiveRequests);
        } finally {
            serverLifecycleCoordinator._isShuttingDown = prevShuttingDown;
            if (typeof server.closeAllConnections === "function") {
                server.closeAllConnections();
            }
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
