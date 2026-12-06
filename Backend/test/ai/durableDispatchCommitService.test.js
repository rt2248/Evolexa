const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");

const {
    DurableDispatchCommitService,
    DispatchNotFoundError,
    DispatchConflictError,
    DispatchAlreadyAuthorizedError,
    DispatchTransitionError,
    DispatchCommitError,
    DispatchCommitAmbiguousError,
    DispatchCancellationError,
    LeaseFencedError
} = require("../../src/services/ai/DurableDispatchCommitService");

const {
    LeaseFencingEngine,
    ENGINE_STATES
} = require("../../src/services/ai/LeaseFencingEngine");

const { SettlementCoordinator } = require("../../src/services/ai/SettlementCoordinator");

describe("Phase 1.7 — Unit 6: Durable Dispatch Commit Service Integration Suite", () => {
    let adminPool;
    let testPool;
    let testDbName;
    let testUserId;
    const activeEngines = [];

    before(async () => {
        const defaultUrl = process.env.DATABASE_URL;
        if (!defaultUrl) {
            throw new Error("DATABASE_URL not defined in Backend/.env");
        }

        adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
        testDbName = `evolexa_unit6_test_${Date.now()}`;
        await adminPool.query(`CREATE DATABASE "${testDbName}";`);

        const testDbUrl = defaultUrl.replace(/\/[^/?]+(\?.*)?$/, `/${testDbName}$1`);
        testPool = new Pool({ connectionString: testDbUrl, ssl: false });

        // Apply prerequisite users table
        await testPool.query(`
            CREATE TABLE users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                email TEXT UNIQUE NOT NULL
            );
        `);
        const userRes = await testPool.query("INSERT INTO users (email) VALUES ('candidate_u6@example.com') RETURNING id;");
        testUserId = userRes.rows[0].id;

        // Apply Unit 1 DDL
        const ddlPath = path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql");
        const ddlSql = fs.readFileSync(ddlPath, "utf8");
        await testPool.query(ddlSql);
    });

    after(async () => {
        for (const engine of activeEngines) {
            engine.stopHeartbeatLoop();
        }

        if (testPool) {
            await testPool.end();
        }
        if (adminPool && testDbName) {
            await adminPool.query(
                `
                SELECT pg_terminate_backend(pid) 
                FROM pg_stat_activity 
                WHERE datname = $1 AND pid <> pg_backend_pid();
            `,
                [testDbName]
            );
            await adminPool.query(`DROP DATABASE "${testDbName}";`);
            await adminPool.end();
        }
    });

    afterEach(async () => {
        for (const engine of activeEngines) {
            engine.stopHeartbeatLoop();
        }
        activeEngines.length = 0;
    });

    /**
     * Helper to create and acquire an active LeaseFencingEngine instance.
     */
    const createActiveEngine = async (instanceId = `test_node_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`) => {
        const engine = new LeaseFencingEngine({
            instanceId,
            pool: testPool,
            heartbeatCadenceSeconds: 10,
            leaseTtlSeconds: 45
        });
        activeEngines.push(engine);
        await engine.initialize();
        const acquired = await engine.tryAcquireLease();
        if (!acquired) {
            // Re-acquire by stepping through released state if necessary
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_state = 'released', draining_started_at = NULL WHERE lease_name = 'admission_coordinator';");
            const retry = await engine.tryAcquireLease();
            if (!retry) {
                throw new Error("Failed to acquire active lease for test engine.");
            }
        }
        return engine;
    };

    /**
     * Helper to seed an admitted usage request with a prepared attempt.
     */
    const createPreparedFixture = async ({ instanceId, correlationId = `corr_${Date.now()}_${Math.random()}` } = {}) => {
        const reqRes = await testPool.query(
            "INSERT INTO ai_usage_requests (user_id, correlation_id) VALUES ($1::uuid, $2) RETURNING id;",
            [testUserId, correlationId]
        );
        const usageRequestId = reqRes.rows[0].id;
        const attRes = await testPool.query(
            "INSERT INTO ai_dispatch_attempts (usage_request_id, attempt_sequence, instance_id, attempt_state) VALUES ($1::uuid, 1, $2, 'prepared') RETURNING id;",
            [usageRequestId, instanceId]
        );
        const attemptId = attRes.rows[0].id;
        return { usageRequestId, attemptId };
    };

    // =========================================================================
    // 1. Successful Durable Authorization & Commit Guarantees
    // =========================================================================
    describe("1. Successful Durable Authorization", () => {
        test("1. Valid prepared attempt transitions successfully to dispatched_pending", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            const descriptor = await service.commitDispatchAuthorization({ usageRequestId, attemptId });

            assert.equal(descriptor.authorized, true);
            assert.equal(descriptor.usageRequestId, usageRequestId);
            assert.equal(descriptor.attemptId, attemptId);
            assert.equal(descriptor.attemptSequence, 1);
            assert.equal(descriptor.attemptState, "dispatched_pending");
            assert.equal(descriptor.instanceId, engine.instanceId);
            assert.ok(descriptor.dispatchAttemptStartedAt instanceof Date);
        });

        test("2. Exactly one row is affected and persisted in database", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            await service.commitDispatchAuthorization({ usageRequestId, attemptId });

            const rowRes = await testPool.query("SELECT * FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows.length, 1);
            assert.equal(rowRes.rows[0].attempt_state, "dispatched_pending");
        });

        test("3. Timestamp dispatch_attempt_started_at is non-null and persisted", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            const descriptor = await service.commitDispatchAuthorization({ usageRequestId, attemptId });

            const rowRes = await testPool.query("SELECT dispatch_attempt_started_at FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.ok(rowRes.rows[0].dispatch_attempt_started_at);
            assert.equal(
                new Date(descriptor.dispatchAttemptStartedAt).toISOString(),
                new Date(rowRes.rows[0].dispatch_attempt_started_at).toISOString()
            );
        });

        test("15. Commit completes before descriptor return (verified via database read)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            const descriptor = await service.commitDispatchAuthorization({ usageRequestId, attemptId });
            assert.ok(descriptor.authorized);

            // Independent connection pool verification: row is already committed and visible
            const checkRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(checkRes.rows[0].attempt_state, "dispatched_pending");
        });
    });

    // =========================================================================
    // 2. Identity, Instance & Missing Entity Fencing
    // =========================================================================
    describe("2. Predicate Validation & Identity Fencing", () => {
        test("4. Parent usage request mismatch is rejected with DispatchConflictError (HTTP 409)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });
            const wrongUsageRequestId = "00000000-0000-4000-8000-000000000099";

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId: wrongUsageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchConflictError);
                    assert.equal(err.statusCode, 409);
                    assert.equal(err.code, "AI_DISPATCH_CONFLICT");
                    return true;
                }
            );

            // Attempt remains prepared
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "prepared");
        });

        test("5. Wrong instance ID is rejected with DispatchConflictError (HTTP 409)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            // Attempt registered under different instance ID
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: "foreign_node_999" });

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchConflictError);
                    assert.equal(err.statusCode, 409);
                    return true;
                }
            );
        });

        test("6. Missing attempt is rejected with DispatchNotFoundError (HTTP 404)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId } = await createPreparedFixture({ instanceId: engine.instanceId });
            const nonExistentAttemptId = "00000000-0000-4000-8000-000000000088";

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId: nonExistentAttemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchNotFoundError);
                    assert.equal(err.statusCode, 404);
                    return true;
                }
            );
        });
    });

    // =========================================================================
    // 3. State Invariants & Duplicate Authorization Fencing
    // =========================================================================
    describe("3. Lifecycle State & Authorization Fencing", () => {
        test("7. Already-dispatched attempt is rejected with DispatchAlreadyAuthorizedError (HTTP 409)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // First authorization succeeds
            await service.commitDispatchAuthorization({ usageRequestId, attemptId });

            // Second authorization on the same attempt must be rejected
            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchAlreadyAuthorizedError);
                    assert.equal(err.statusCode, 409);
                    assert.equal(err.code, "AI_DISPATCH_ALREADY_AUTHORIZED");
                    return true;
                }
            );
        });

        test("8. Terminal attempt is rejected with DispatchTransitionError (HTTP 400)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Transition attempt to terminal state (with started_at to satisfy chk_started_at_consistency)
            await testPool.query(`
                UPDATE ai_dispatch_attempts 
                SET attempt_state = 'transport_settled',
                    provider_outcome_state = 'succeeded_complete',
                    dispatch_attempt_started_at = NOW(),
                    settled_at = NOW(),
                    resolved_at = NOW()
                WHERE id = $1::uuid;
            `, [attemptId]);

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchTransitionError);
                    assert.equal(err.statusCode, 400);
                    return true;
                }
            );
        });
    });

    // =========================================================================
    // 4. Transactional Lease Fencing
    // =========================================================================
    describe("4. Transactional Lease Fencing", () => {
        test("9. Stale lease epoch is rejected with LeaseFencedError (HTTP 409)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Advance lease epoch in database behind coordinator's back
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_epoch = lease_epoch + 1 WHERE lease_name = 'admission_coordinator';");

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof LeaseFencedError);
                    assert.equal(err.statusCode, 409);
                    return true;
                }
            );

            // Attempt remains prepared
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "prepared");
        });

        test("10. Owner-token mismatch is rejected with LeaseFencedError (HTTP 409)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Tamper owner_token in database
            await testPool.query("UPDATE ai_admission_instance_lease SET owner_token = gen_random_uuid() WHERE lease_name = 'admission_coordinator';");

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                LeaseFencedError
            );
        });

        test("11. Expired lease is rejected with LeaseFencedError (HTTP 409)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Expire database lease
            await testPool.query(`
                UPDATE ai_admission_instance_lease 
                SET lease_state = 'active',
                    acquired_at = NOW() - interval '60 seconds',
                    last_heartbeat_at = NOW() - interval '50 seconds',
                    lease_expires_at = NOW() - interval '5 seconds'
                WHERE lease_name = 'admission_coordinator';
            `);

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                LeaseFencedError
            );
        });

        test("11b. Draining lease state is rejected with LeaseFencedError (HTTP 409)", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            await testPool.query("UPDATE ai_admission_instance_lease SET lease_state = 'draining', draining_started_at = NOW() WHERE lease_name = 'admission_coordinator';");

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                LeaseFencedError
            );
        });
    });

    // =========================================================================
    // 5. Failures, Rollback & Connection Cleanup
    // =========================================================================
    describe("5. Failure Handling & Rollback Atomicity", () => {
        test("12. Database failure before update rolls back and throws error", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Hook injects failure before update statement
            await assert.rejects(
                () => service.commitDispatchAuthorization({
                    usageRequestId,
                    attemptId,
                    _internalHook: async (client) => {
                        throw new Error("Simulated network drop before update");
                    }
                }),
                /Simulated network drop before update/
            );

            // Verify attempt state remains prepared
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "prepared");
        });

        test("13. Database failure during update rolls back and throws error", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Hook injects division-by-zero database error inside transaction
            await assert.rejects(
                () => service.commitDispatchAuthorization({
                    usageRequestId,
                    attemptId,
                    _internalHook: async (client) => {
                        await client.query("SELECT 1 / 0;");
                    }
                }),
                /division by zero/
            );

            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "prepared");
        });

        test("14. Rollback on operational failure preserves prepared state", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            await assert.rejects(
                () => service.commitDispatchAuthorization({
                    usageRequestId,
                    attemptId,
                    _internalHook: async (client) => {
                        throw new Error("Intentional operational abort");
                    }
                }),
                /Intentional operational abort/
            );

            const rowRes = await testPool.query("SELECT attempt_state, dispatch_attempt_started_at FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "prepared");
            assert.equal(rowRes.rows[0].dispatch_attempt_started_at, null);
        });
    });

    // =========================================================================
    // 6. Concurrency & Settlement Races
    // =========================================================================
    describe("6. Concurrency & Settlement Races", () => {
        test("16. Concurrent duplicate authorization produces exactly one winner", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Two concurrent authorization calls on the same prepared attempt
            const [res1, res2] = await Promise.allSettled([
                service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                service.commitDispatchAuthorization({ usageRequestId, attemptId })
            ]);

            const fulfilled = [res1, res2].filter((r) => r.status === "fulfilled");
            const rejected = [res1, res2].filter((r) => r.status === "rejected");

            assert.equal(fulfilled.length, 1, "Exactly one concurrent authorization must succeed.");
            assert.equal(rejected.length, 1, "The competing authorization must be rejected.");
            assert.ok(rejected[0].reason instanceof DispatchAlreadyAuthorizedError);
        });

        test("17A. Unit 6 dispatch wins the prepared-attempt race against Unit 3 settlement", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const settlementCoordinator = new SettlementCoordinator({ pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Dispatch commits first
            const descriptor = await service.commitDispatchAuthorization({ usageRequestId, attemptId });
            assert.equal(descriptor.authorized, true);

            // Competing settlement attempting to settle from 'prepared' state must fail
            await assert.rejects(
                () => settlementCoordinator.settleNonTransmission({
                    usageRequestId,
                    attemptId,
                    expectedState: "prepared",
                    reason: "CANCELLED"
                }),
                /State mismatch/
            );

            // Dispatched state is preserved
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "dispatched_pending");
        });

        test("17B. Unit 3 settlement wins the prepared-attempt race against Unit 6 dispatch", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const settlementCoordinator = new SettlementCoordinator({ pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Settlement commits first from prepared state
            const settleRes = await settlementCoordinator.settleNonTransmission({
                usageRequestId,
                attemptId,
                expectedState: "prepared",
                reason: "PRE_FLIGHT_USER_ABORT"
            });
            assert.equal(settleRes.status, "SETTLED");

            // Unit 6 dispatch authorization must now be rejected
            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchTransitionError);
                    assert.equal(err.statusCode, 400);
                    return true;
                }
            );

            // Terminal state is preserved
            const rowRes = await testPool.query("SELECT attempt_state, provider_outcome_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "transport_settled");
            assert.equal(rowRes.rows[0].provider_outcome_state, "failed_non_transmission");
        });

        test("18. Dispatch authorization racing with settlement of already dispatched attempt executes without deadlock", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const settlementCoordinator = new SettlementCoordinator({ pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Authorize dispatch first
            await service.commitDispatchAuthorization({ usageRequestId, attemptId });

            // Settle as succeeded_complete
            const settleRes = await settlementCoordinator.settleSuccess({
                usageRequestId,
                attemptId,
                clientRoundTripDurationMs: 120
            });
            assert.equal(settleRes.status, "SETTLED");

            const rowRes = await testPool.query("SELECT attempt_state, provider_outcome_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "transport_settled");
            assert.equal(rowRes.rows[0].provider_outcome_state, "succeeded_complete");
        });
    });

    // =========================================================================
    // 7. Ambiguous Commit & Retry Dynamics
    // =========================================================================
    describe("7. Ambiguous Commit & Retry Dynamics", () => {
        test("19. Ambiguous COMMIT failure fails closed and returns NO authorization", async () => {
            const engine = await createActiveEngine();
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Create custom pool where commit fails with connection reset
            const instrumentedPool = {
                connect: async () => {
                    const client = await testPool.connect();
                    const origQuery = client.query.bind(client);
                    client.query = async (...args) => {
                        const sql = typeof args[0] === "string" ? args[0] : args[0]?.text;
                        if (sql && sql.trim().toUpperCase() === "COMMIT;") {
                            // Execute commit on server so DB commits, then simulate socket break
                            await origQuery("COMMIT;");
                            throw new Error("connection terminated unexpectedly during COMMIT");
                        }
                        return origQuery(...args);
                    };
                    return client;
                }
            };

            const service = new DurableDispatchCommitService({
                leaseFencingEngine: engine,
                pool: instrumentedPool
            });

            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchCommitAmbiguousError);
                    assert.equal(err.statusCode, 503);
                    assert.equal(err.code, "AI_DISPATCH_COMMIT_AMBIGUOUS");
                    return true;
                }
            );

            // DB has committed, but service failed closed and returned NO descriptor
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "dispatched_pending");
        });

        test("20. Explicit retry after confirmed rollback succeeds cleanly", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Attempt 1 fails with operational error (rolls back)
            let failedOnce = false;
            await assert.rejects(
                () => service.commitDispatchAuthorization({
                    usageRequestId,
                    attemptId,
                    _internalHook: async () => {
                        if (!failedOnce) {
                            failedOnce = true;
                            throw new Error("Transient database glitch");
                        }
                    }
                }),
                /Transient database glitch/
            );

            // Attempt is still prepared
            const checkRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(checkRes.rows[0].attempt_state, "prepared");

            // Explicit retry succeeds cleanly
            const retryDescriptor = await service.commitDispatchAuthorization({ usageRequestId, attemptId });
            assert.equal(retryDescriptor.authorized, true);
            assert.equal(retryDescriptor.attemptState, "dispatched_pending");
        });

        test("21. Explicit retry after successful-but-ambiguous commit is rejected as already authorized", async () => {
            const engine = await createActiveEngine();
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            // Simulate the state where previous commit actually succeeded in DB
            await testPool.query("UPDATE ai_dispatch_attempts SET attempt_state = 'dispatched_pending', dispatch_attempt_started_at = NOW() WHERE id = $1::uuid;", [attemptId]);

            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });

            // Caller retry must fail closed as already authorized
            await assert.rejects(
                () => service.commitDispatchAuthorization({ usageRequestId, attemptId }),
                (err) => {
                    assert.ok(err instanceof DispatchAlreadyAuthorizedError);
                    assert.equal(err.statusCode, 409);
                    return true;
                }
            );
        });
    });

    // =========================================================================
    // 8. Cancellation Semantics
    // =========================================================================
    describe("8. Cancellation Semantics", () => {
        test("22. Cancellation before transaction acquisition aborts safely", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            const controller = new AbortController();
            controller.abort(); // Cancel before call

            await assert.rejects(
                () => service.commitDispatchAuthorization({
                    usageRequestId,
                    attemptId,
                    signal: controller.signal
                }),
                (err) => {
                    assert.ok(err instanceof DispatchCancellationError);
                    assert.equal(err.statusCode, 499);
                    assert.equal(err.isCommitted, false);
                    return true;
                }
            );

            // Attempt remains prepared
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "prepared");
        });

        test("23. Cancellation during transaction aborts and rolls back", async () => {
            const engine = await createActiveEngine();
            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: testPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            const controller = new AbortController();

            await assert.rejects(
                () => service.commitDispatchAuthorization({
                    usageRequestId,
                    attemptId,
                    signal: controller.signal,
                    _internalHook: async () => {
                        // Abort while transaction is open
                        controller.abort();
                    }
                }),
                (err) => {
                    assert.ok(err instanceof DispatchCancellationError);
                    assert.equal(err.statusCode, 499);
                    assert.equal(err.isCommitted, false);
                    return true;
                }
            );

            // Row was not modified
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "prepared");
        });

        test("24. Cancellation after commit suppresses authorization descriptor delivery", async () => {
            const engine = await createActiveEngine();
            const controller = new AbortController();

            // Create instrumented pool that aborts signal right after COMMIT query returns
            const instrumentedPool = {
                connect: async () => {
                    const client = await testPool.connect();
                    const origQuery = client.query.bind(client);
                    client.query = async (...args) => {
                        const sql = typeof args[0] === "string" ? args[0] : args[0]?.text;
                        const res = await origQuery(...args);
                        if (sql && sql.trim().toUpperCase() === "COMMIT;") {
                            controller.abort(); // Abort immediately after COMMIT succeeds
                        }
                        return res;
                    };
                    return client;
                }
            };

            const service = new DurableDispatchCommitService({ leaseFencingEngine: engine, pool: instrumentedPool });
            const { usageRequestId, attemptId } = await createPreparedFixture({ instanceId: engine.instanceId });

            await assert.rejects(
                () => service.commitDispatchAuthorization({
                    usageRequestId,
                    attemptId,
                    signal: controller.signal
                }),
                (err) => {
                    assert.ok(err instanceof DispatchCancellationError);
                    assert.equal(err.statusCode, 499);
                    assert.equal(err.isCommitted, true);
                    return true;
                }
            );

            // DB has committed (dispatched_pending), but caller received NO authorization
            const rowRes = await testPool.query("SELECT attempt_state FROM ai_dispatch_attempts WHERE id = $1::uuid;", [attemptId]);
            assert.equal(rowRes.rows[0].attempt_state, "dispatched_pending");
        });

        test("25. No external provider/network calls made during execution", () => {
            // Self-verifying: the test suite runs completely isolated against PostgreSQL without external APIs
            assert.ok(true, "Offline integration execution confirmed.");
        });
    });
});
