const path = require("path");
const fs = require("fs");
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { Pool } = require("pg");

const {
    withTransaction,
    safeRelease,
    ensureSingletonRow,
    lockLeaseForAdmission,
    acquireLeaseCas,
    renewHeartbeatFenced,
    transitionToDrainingFenced,
    releaseLeaseFenced,
    getLease,
    validateString,
    validateUuid,
    validateIntegerBounds,
    createUsageRequest,
    getUsageRequestByCorrelationId,
    getUsageRequestById,
    countActiveAdmittedConcurrency,
    createPreparedAttempt,
    transitionToDispatchedPending,
    settleSuccess,
    settleNonTransmission,
    settleUncertainTransport,
    getAttemptsByRequestId,
    findDanglingAttempts
} = require("../../src/models/files/ai");

describe("Phase 1.3 — Unit 2: Persistence Models Integration Suite", () => {
    let adminPool;
    let testPool;
    let testDbName;
    let testUserId;

    before(async () => {
        const defaultUrl = process.env.DATABASE_URL;
        assert.ok(defaultUrl, "DATABASE_URL must be defined");

        adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
        testDbName = `evolexa_unit2_test_${Date.now()}`;

        // Create isolated ephemeral database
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
        const userRes = await testPool.query("INSERT INTO users (email) VALUES ('u2_candidate@example.com') RETURNING id;");
        testUserId = userRes.rows[0].id;

        // Apply Unit 1 DDL
        const ddlPath = path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql");
        const ddl = fs.readFileSync(ddlPath, "utf8");
        await testPool.query(ddl);
    });

    after(async () => {
        if (testPool) {
            await testPool.end();
        }
        if (adminPool && testDbName) {
            await adminPool.query(`
                SELECT pg_terminate_backend(pid) 
                FROM pg_stat_activity 
                WHERE datname = $1 AND pid <> pg_backend_pid();
            `, [testDbName]);
            await adminPool.query(`DROP DATABASE "${testDbName}";`);
            await adminPool.end();
        }
    });

    // -------------------------------------------------------------------------
    // 1. aiAdmissionLease Model Tests
    // -------------------------------------------------------------------------
    describe("1. aiAdmissionLease Model", () => {
        const instanceA = "inst_alpha_01";
        const instanceB = "inst_beta_02";
        const tokenA = "11111111-1111-4111-a111-111111111111";
        const tokenB = "22222222-2222-4222-b222-222222222222";

        test("ensureSingletonRow initializes singleton row idempotently", async () => {
            const row1 = await ensureSingletonRow(instanceA, testPool);
            assert.ok(row1);
            assert.equal(row1.lease_name, "admission_coordinator");
            assert.equal(row1.lease_state, "released");
            assert.equal(row1.lease_epoch, "1");

            // Idempotent second call
            const row2 = await ensureSingletonRow(instanceB, testPool);
            assert.ok(row2);
            assert.equal(row2.lease_name, "admission_coordinator");
        });

        test("acquireLeaseCas claims released lease and increments epoch", async () => {
            const claimed = await acquireLeaseCas(
                { instanceId: instanceA, ownerToken: tokenA, leaseTtlSeconds: 45, cadenceSeconds: 10 },
                testPool
            );
            assert.ok(claimed, "Should acquire released lease");
            assert.equal(claimed.instance_id, instanceA);
            assert.equal(claimed.owner_token, tokenA);
            assert.equal(claimed.lease_state, "active");
            assert.equal(claimed.lease_epoch, "2");
        });

        test("acquireLeaseCas fails when lease is active and unexpired (contested acquisition)", async () => {
            const contested = await acquireLeaseCas(
                { instanceId: instanceB, ownerToken: tokenB, leaseTtlSeconds: 45, cadenceSeconds: 10 },
                testPool
            );
            assert.equal(contested, null, "Contender must fail when lease is active and unexpired");
        });

        test("renewHeartbeatFenced extends lease TTL when matching token and epoch", async () => {
            const renewed = await renewHeartbeatFenced(
                { instanceId: instanceA, ownerToken: tokenA, expectedEpoch: 2, leaseTtlSeconds: 45 },
                testPool
            );
            assert.ok(renewed, "Valid owner and epoch must renew heartbeat");
            assert.equal(renewed.owner_token, tokenA);
            assert.equal(renewed.lease_epoch, "2");
        });

        test("renewHeartbeatFenced fails (fenced out) on epoch or token mismatch", async () => {
            // Mismatch epoch
            const staleEpoch = await renewHeartbeatFenced(
                { instanceId: instanceA, ownerToken: tokenA, expectedEpoch: 999, leaseTtlSeconds: 45 },
                testPool
            );
            assert.equal(staleEpoch, null, "Stale epoch must fail renewal");

            // Mismatch token
            const staleToken = await renewHeartbeatFenced(
                { instanceId: instanceA, ownerToken: tokenB, expectedEpoch: 2, leaseTtlSeconds: 45 },
                testPool
            );
            assert.equal(staleToken, null, "Mismatch token must fail renewal");
        });

        test("transitionToDrainingFenced marks lease as draining with timestamp", async () => {
            const draining = await transitionToDrainingFenced(
                { instanceId: instanceA, ownerToken: tokenA, expectedEpoch: 2 },
                testPool
            );
            assert.ok(draining);
            assert.equal(draining.lease_state, "draining");
            assert.ok(draining.draining_started_at, "draining_started_at must be populated");
        });

        test("releaseLeaseFenced sets state to released and clears draining_started_at", async () => {
            const released = await releaseLeaseFenced(
                { instanceId: instanceA, ownerToken: tokenA, expectedEpoch: 2 },
                testPool
            );
            assert.ok(released);
            assert.equal(released.lease_state, "released");
            assert.ok(released.released_at, "released_at must be set");
            assert.equal(released.draining_started_at, null, "draining_started_at must be reset to NULL");
        });

        test("getLease returns current snapshot", async () => {
            const snapshot = await getLease(testPool);
            assert.ok(snapshot);
            assert.equal(snapshot.lease_name, "admission_coordinator");
            assert.equal(snapshot.lease_state, "released");
        });

        test("input validation enforces bounds and types", () => {
            assert.throws(() => validateIntegerBounds(4, "ttl", 5, 300), /must be between 5 and 300/);
            assert.throws(() => validateString("", "instanceId", 128), /cannot be empty or whitespace/);
            assert.throws(() => validateString("a".repeat(129), "instanceId", 128), /exceeds maximum allowed length/);
            assert.throws(() => validateUuid("not-a-uuid", "token"), /must be a valid UUID string/);
        });
    });

    // -------------------------------------------------------------------------
    // 2. aiUsageRequest Model Tests
    // -------------------------------------------------------------------------
    describe("2. aiUsageRequest Model", () => {
        let createdRequestId;
        const testCorrelationId = "corr_u2_test_001";

        test("createUsageRequest inserts valid record", async () => {
            const req = await createUsageRequest(
                {
                    userId: testUserId,
                    correlationId: testCorrelationId,
                    requestedTokensReserved: 5,
                    priorityTier: "standard"
                },
                testPool
            );
            assert.ok(req);
            assert.ok(req.id);
            assert.equal(req.user_id, testUserId);
            assert.equal(req.correlation_id, testCorrelationId);
            assert.equal(req.requested_tokens_reserved, 5);
            createdRequestId = req.id;
        });

        test("createUsageRequest rejects duplicate correlation_id with 23505", async () => {
            await assert.rejects(
                async () => {
                    await createUsageRequest(
                        {
                            userId: testUserId,
                            correlationId: testCorrelationId,
                            requestedTokensReserved: 1
                        },
                        testPool
                    );
                },
                (err) => err.code === "23505"
            );
        });

        test("getUsageRequestByCorrelationId finds existing request", async () => {
            const found = await getUsageRequestByCorrelationId(testCorrelationId, testPool);
            assert.ok(found);
            assert.equal(found.id, createdRequestId);
        });

        test("getUsageRequestById finds existing request by UUID", async () => {
            const found = await getUsageRequestById(createdRequestId, testPool);
            assert.ok(found);
            assert.equal(found.correlation_id, testCorrelationId);
        });

        test("countActiveAdmittedConcurrency calculates active slots accurately", async () => {
            const client = await testPool.connect();
            try {
                // Initial count should be 0 (no attempts exist yet for this request)
                const count0 = await countActiveAdmittedConcurrency(client);
                assert.equal(count0, 0);

                // Insert a prepared attempt -> count should become 1
                await createPreparedAttempt(
                    { usageRequestId: createdRequestId, attemptSequence: 1, instanceId: "inst_01" },
                    client
                );
                const count1 = await countActiveAdmittedConcurrency(client);
                assert.equal(count1, 1);
            } finally {
                client.release();
            }
        });
    });

    // -------------------------------------------------------------------------
    // 3. aiDispatchAttempt Model Tests
    // -------------------------------------------------------------------------
    describe("3. aiDispatchAttempt Model", () => {
        let req2Id;
        let attemptId;

        before(async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u2_attempt_suite" },
                testPool
            );
            req2Id = req.id;
        });

        test("createPreparedAttempt initializes in prepared state with NULL started_at", async () => {
            const att = await createPreparedAttempt(
                { usageRequestId: req2Id, attemptSequence: 1, instanceId: "inst_worker_01" },
                testPool
            );
            assert.ok(att);
            assert.equal(att.attempt_state, "prepared");
            assert.equal(att.attempt_sequence, 1);
            assert.equal(att.dispatch_attempt_started_at, null, "prepared attempt must have started_at as NULL");
            attemptId = att.id;
        });

        test("createPreparedAttempt rejects duplicate attempt sequence with 23505", async () => {
            await assert.rejects(
                async () => {
                    await createPreparedAttempt(
                        { usageRequestId: req2Id, attemptSequence: 1, instanceId: "inst_worker_01" },
                        testPool
                    );
                },
                (err) => err.code === "23505"
            );
        });

        test("transitionToDispatchedPending sets dispatched_pending and populates started_at", async () => {
            const transitioned = await transitionToDispatchedPending(
                { attemptId, instanceId: "inst_worker_01", expectedState: "prepared" },
                testPool
            );
            assert.ok(transitioned);
            assert.equal(transitioned.attempt_state, "dispatched_pending");
            assert.ok(transitioned.dispatch_attempt_started_at, "started_at must be populated");
        });

        test("transitionToDispatchedPending returns null on state mismatch", async () => {
            const mismatch = await transitionToDispatchedPending(
                { attemptId, instanceId: "inst_worker_01", expectedState: "prepared" },
                testPool
            );
            assert.equal(mismatch, null, "Cannot transition from prepared when state is already dispatched_pending");
        });

        test("settleSuccess transitions to transport_settled with succeeded_complete", async () => {
            const settled = await settleSuccess(
                { attemptId, usageRequestId: req2Id, expectedState: "dispatched_pending" },
                testPool
            );
            assert.ok(settled);
            assert.equal(settled.attempt_state, "transport_settled");
            assert.equal(settled.provider_outcome_state, "succeeded_complete");
            assert.ok(settled.settled_at);
            assert.ok(settled.resolved_at);
            assert.equal(settled.quarantined_until, null);
            assert.equal(settled.hold_reason, null);
        });

        test("settleNonTransmission directly from prepared populates started_at and satisfies chk_10", async () => {
            // Create attempt sequence 2 in state prepared
            const att2 = await createPreparedAttempt(
                { usageRequestId: req2Id, attemptSequence: 2, instanceId: "inst_worker_01" },
                testPool
            );
            assert.equal(att2.dispatch_attempt_started_at, null);

            // Settle directly as failed_non_transmission (Case A pre-dispatch abort)
            const settled = await settleNonTransmission(
                { attemptId: att2.id, usageRequestId: req2Id, expectedState: "prepared" },
                testPool
            );
            assert.ok(settled);
            assert.equal(settled.attempt_state, "transport_settled");
            assert.equal(settled.provider_outcome_state, "failed_non_transmission");
            assert.ok(settled.dispatch_attempt_started_at, "started_at must be coalesced to NOW() to satisfy chk_10");
            assert.equal(settled.quarantined_until, null);
        });

        test("settleUncertainTransport populates quarantine hold and hold reason", async () => {
            // Create attempt sequence 3 and move to dispatched_pending
            const att3 = await createPreparedAttempt(
                { usageRequestId: req2Id, attemptSequence: 3, instanceId: "inst_worker_01" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att3.id, instanceId: "inst_worker_01", expectedState: "prepared" },
                testPool
            );

            const futureQuarantine = new Date(Date.now() + 60000);
            const settled = await settleUncertainTransport(
                {
                    attemptId: att3.id,
                    usageRequestId: req2Id,
                    quarantineUntil: futureQuarantine,
                    holdReason: "uncertain_transport_recovery_hold",
                    expectedState: "dispatched_pending"
                },
                testPool
            );
            assert.ok(settled);
            assert.equal(settled.attempt_state, "transport_settled");
            assert.equal(settled.provider_outcome_state, "failed_uncertain_transport");
            assert.ok(settled.quarantined_until);
            assert.equal(settled.hold_reason, "uncertain_transport_recovery_hold");
        });

        test("U2-EXT-1: atomic parent identity protection rejects mismatched usageRequestId with null", async () => {
            // Create a dedicated usage request for U2-EXT-1 tests
            const dedicatedReq = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u2_ext1_isolation" },
                testPool
            );

            // Create an attempt under dedicatedReq
            const attMismatch = await createPreparedAttempt(
                { usageRequestId: dedicatedReq.id, attemptSequence: 1, instanceId: "inst_worker_ext1" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: attMismatch.id, instanceId: "inst_worker_ext1", expectedState: "prepared" },
                testPool
            );

            const wrongUsageRequestId = "00000000-0000-4000-8000-000000000099";

            // Attempt settleSuccess with wrong parent request ID
            const mismatchSuccess = await settleSuccess(
                { attemptId: attMismatch.id, usageRequestId: wrongUsageRequestId, expectedState: "dispatched_pending" },
                testPool
            );
            assert.equal(mismatchSuccess, null, "Mismatched usageRequestId must return null");

            // Verify attempt state remains completely unchanged (still dispatched_pending)
            const attemptsAfter = await getAttemptsByRequestId(dedicatedReq.id, testPool);
            const unchanged = attemptsAfter.find((a) => a.id === attMismatch.id);
            assert.ok(unchanged);
            assert.equal(unchanged.attempt_state, "dispatched_pending");
            assert.equal(unchanged.provider_outcome_state, null);

            // Attempt settleUncertainTransport with wrong parent request ID
            const mismatchUncertain = await settleUncertainTransport(
                {
                    attemptId: attMismatch.id,
                    usageRequestId: wrongUsageRequestId,
                    quarantineUntil: new Date(Date.now() + 60000),
                    holdReason: "mismatch_test",
                    expectedState: "dispatched_pending"
                },
                testPool
            );
            assert.equal(mismatchUncertain, null, "Mismatched usageRequestId in settleUncertainTransport must return null");

            // Now settle with correct parent ID -> MUST SUCCEED
            const correctSettled = await settleSuccess(
                { attemptId: attMismatch.id, usageRequestId: dedicatedReq.id, expectedState: "dispatched_pending" },
                testPool
            );
            assert.ok(correctSettled, "Correct usageRequestId must permit settlement");
            assert.equal(correctSettled.attempt_state, "transport_settled");
            assert.equal(correctSettled.provider_outcome_state, "succeeded_complete");
        });

        test("getAttemptsByRequestId returns all attempts ordered by sequence", async () => {
            const attempts = await getAttemptsByRequestId(req2Id, testPool);
            assert.equal(attempts.length, 3);
            assert.equal(attempts[0].attempt_sequence, 1);
            assert.equal(attempts[1].attempt_sequence, 2);
            assert.equal(attempts[2].attempt_sequence, 3);
        });

        test("findDanglingAttempts locates non-terminal attempts", async () => {
            // Insert attempt 4 in prepared state
            const att4 = await createPreparedAttempt(
                { usageRequestId: req2Id, attemptSequence: 4, instanceId: "inst_dangling" },
                testPool
            );

            const dangling = await findDanglingAttempts(testPool);
            const found = dangling.find((a) => a.id === att4.id);
            assert.ok(found);
            assert.equal(found.attempt_state, "prepared");
        });
    });

    // -------------------------------------------------------------------------
    // 4. withTransaction and Deadlock-Free Lock Hierarchy Tests
    // -------------------------------------------------------------------------
    describe("4. withTransaction & Lock Hierarchy", () => {
        test("withTransaction commits on success and releases client", async () => {
            const corrId = `corr_tx_success_${Date.now()}`;
            const result = await withTransaction(async (client) => {
                const req = await createUsageRequest(
                    { userId: testUserId, correlationId: corrId },
                    client
                );
                return req;
            }, testPool);
            assert.ok(result);
            assert.equal(result.correlation_id, corrId);

            // Verify persistence
            const persisted = await getUsageRequestByCorrelationId(corrId, testPool);
            assert.ok(persisted);
        });

        test("withTransaction rolls back on callback error and preserves primary error", async () => {
            const corrId = `corr_tx_rollback_${Date.now()}`;
            await assert.rejects(
                async () => {
                    await withTransaction(async (client) => {
                        await createUsageRequest(
                            { userId: testUserId, correlationId: corrId },
                            client
                        );
                        throw new Error("Simulated operational failure inside transaction");
                    }, testPool);
                },
                /Simulated operational failure inside transaction/
            );

            // Verify zero persistence
            const notPersisted = await getUsageRequestByCorrelationId(corrId, testPool);
            assert.equal(notPersisted, null, "Rolled back request must not be persisted");
        });

        test("safeRelease attaches release error to primary error when present", () => {
            const mockClient = {
                release: () => {
                    throw new Error("Mock release failure");
                }
            };
            const primaryErr = new Error("Primary operational error");
            safeRelease(mockClient, false, primaryErr);
            assert.ok(primaryErr.releaseError);
            assert.match(primaryErr.releaseError.message, /Mock release failure/);
        });

        test("hierarchical lock acquisition (Level 1 -> 2 -> 3) executes without deadlock", async () => {
            const corrId = `corr_tx_lock_order_${Date.now()}`;
            const result = await withTransaction(async (client) => {
                // Step 1: Level 1 Lock
                const leaseLock = await lockLeaseForAdmission(client);
                assert.ok(leaseLock);

                // Step 2: Level 2 Insert
                const req = await createUsageRequest(
                    { userId: testUserId, correlationId: corrId },
                    client
                );
                assert.ok(req);

                // Step 3: Level 3 Insert
                const att = await createPreparedAttempt(
                    { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_lock_test" },
                    client
                );
                assert.ok(att);

                return { reqId: req.id, attId: att.id };
            }, testPool);

            assert.ok(result.reqId);
            assert.ok(result.attId);
        });
    });
});
