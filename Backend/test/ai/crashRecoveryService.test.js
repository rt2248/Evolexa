const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");

const {
    CrashRecoveryService,
    CRASH_RECOVERY_HOLD_REASON,
    runStartupRecovery
} = require("../../src/services/ai/CrashRecoveryService");

const {
    SettlementCoordinator,
    SettlementConflictError,
    SettlementTransitionError,
    SettlementNotFoundError
} = require("../../src/services/ai/SettlementCoordinator");

const {
    createUsageRequest,
    getUsageRequestById
} = require("../../src/models/files/ai/aiUsageRequest.model");

const {
    createPreparedAttempt,
    transitionToDispatchedPending,
    settleUncertainTransport,
    settleSuccess,
    getAttemptsByRequestId,
    findDanglingAttempts
} = require("../../src/models/files/ai/aiDispatchAttempt.model");

describe("Phase 1.10 — Unit 9: Startup Crash Recovery Service Integration Suite", () => {
    let adminPool;
    let testPool;
    let testDbName;
    let testUserId;
    let coordinator;
    let recoveryService;

    before(async () => {
        const defaultUrl = process.env.DATABASE_URL;
        if (!defaultUrl) {
            throw new Error("DATABASE_URL not defined in Backend/.env");
        }

        // Provision disposable test database
        adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
        testDbName = `evolexa_unit9_test_${Date.now()}`;
        await adminPool.query(`CREATE DATABASE "${testDbName}";`);

        // Connect test pool to isolated database
        const testDbUrl = defaultUrl.replace(/\/[^/?]+(\?.*)?$/, `/${testDbName}$1`);
        testPool = new Pool({ connectionString: testDbUrl, ssl: false });

        // Apply users table
        await testPool.query(`
            CREATE TABLE users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                email TEXT UNIQUE NOT NULL
            );
        `);
        const userRes = await testPool.query("INSERT INTO users (email) VALUES ('u9_candidate@example.com') RETURNING id;");
        testUserId = userRes.rows[0].id;

        // Apply Unit 1 DDL
        const ddlPath = path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql");
        const ddl = fs.readFileSync(ddlPath, "utf8");
        await testPool.query(ddl);

        // Instantiate coordinator and recovery service bound to disposable database
        coordinator = new SettlementCoordinator({ pool: testPool });
        recoveryService = new CrashRecoveryService({ pool: testPool, coordinator, batchSize: 50 });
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
    // 1. Recovery Classification
    // -------------------------------------------------------------------------
    describe("1. Recovery Classification", () => {
        test("prepared attempt is reconciled as non-transmission without quarantine", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_prep_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);

            const result = await recoveryService.recoverDanglingAttempts();
            assert.equal(result.status, "COMPLETED");
            assert.ok(result.totalScanned >= 1);

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const reconciled = attempts.find((a) => a.id === att.id);
            assert.ok(reconciled);
            assert.equal(reconciled.attempt_state, "transport_settled");
            assert.equal(reconciled.provider_outcome_state, "failed_non_transmission");
            assert.equal(reconciled.quarantined_until, null, "Prepared attempts must not receive quarantine hold");
            assert.equal(reconciled.hold_reason, null);
            assert.ok(reconciled.settled_at);
        });

        test("dispatched-pending attempt is reconciled as uncertain transport with 60s quarantine", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_disp_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            const result = await recoveryService.recoverDanglingAttempts();
            assert.equal(result.status, "COMPLETED");

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const reconciled = attempts.find((a) => a.id === att.id);
            assert.ok(reconciled);
            assert.equal(reconciled.attempt_state, "transport_settled");
            assert.equal(reconciled.provider_outcome_state, "failed_uncertain_transport");
            assert.equal(reconciled.hold_reason, CRASH_RECOVERY_HOLD_REASON);
            assert.ok(reconciled.quarantined_until);
            assert.ok(reconciled.settled_at);

            // Verify PostgreSQL microsecond interval equality
            assert.equal(reconciled.is_exact_60s_recovery, true, "Quarantine must be exactly settled_at + 60s in PostgreSQL");
        });

        test("already-terminal attempts are not modified during recovery", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_term_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);
            const settled = await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id }, testPool);
            assert.equal(settled.status, "SETTLED");

            const priorUpdatedAt = settled.attempt.updated_at;

            // Run recovery
            await recoveryService.recoverDanglingAttempts();

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const terminal = attempts.find((a) => a.id === att.id);
            assert.equal(terminal.provider_outcome_state, "succeeded_complete");
            assert.equal(terminal.updated_at.getTime(), priorUpdatedAt.getTime());
        });

        test("multiple mixed candidate attempts in prepared and dispatched_pending are reconciled", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_multi_${Date.now()}` }, testPool);

            const att1 = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            const att2 = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 2, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att2.id, instanceId: "inst_test" }, testPool);

            const summary = await recoveryService.recoverDanglingAttempts();
            assert.ok(summary.totalScanned >= 2);

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const a1 = attempts.find((a) => a.id === att1.id);
            const a2 = attempts.find((a) => a.id === att2.id);

            assert.equal(a1.provider_outcome_state, "failed_non_transmission");
            assert.equal(a2.provider_outcome_state, "failed_uncertain_transport");
            assert.equal(a2.is_exact_60s_recovery, true);
        });

        test("empty candidate batches terminate recovery cleanly", async () => {
            // First run settles any existing attempts
            await recoveryService.recoverDanglingAttempts();

            // Next run sees 0 candidates
            const emptyRun = await recoveryService.recoverDanglingAttempts();
            assert.equal(emptyRun.status, "COMPLETED");
            assert.equal(emptyRun.totalScanned, 0);
            assert.equal(emptyRun.iterations, 1);
        });

        test("repeated invocation is idempotent and causes zero further mutations", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_idemp_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            // First run
            const run1 = await recoveryService.recoverDanglingAttempts();
            assert.ok(run1.recoveredDispatchedPending >= 1);

            // Second run
            const run2 = await recoveryService.recoverDanglingAttempts();
            assert.equal(run2.totalScanned, 0);
            assert.equal(run2.recoveredDispatchedPending, 0);
        });

        test("batchSize constructor options strictly validated", () => {
            assert.throws(() => new CrashRecoveryService({ batchSize: 0 }), RangeError);
            assert.throws(() => new CrashRecoveryService({ batchSize: -1 }), RangeError);
            assert.throws(() => new CrashRecoveryService({ batchSize: 1001 }), RangeError);
            assert.throws(() => new CrashRecoveryService({ batchSize: 1.5 }), TypeError);
            assert.throws(() => new CrashRecoveryService({ batchSize: "50" }), TypeError);
            assert.throws(() => new CrashRecoveryService({ batchSize: NaN }), TypeError);
            assert.throws(() => new CrashRecoveryService({ maxIterations: 0 }), RangeError);
            assert.throws(() => new CrashRecoveryService({ maxIterations: 10001 }), RangeError);
        });
    });

    // -------------------------------------------------------------------------
    // 2. Concurrency and Failure Behavior
    // -------------------------------------------------------------------------
    describe("2. Concurrency and Failure Behavior", () => {
        test("concurrent settlement wins safely without terminal metadata overwrite", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_conc_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            // Worker A settles as success before recovery processes it
            const success = await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id }, testPool);
            assert.equal(success.status, "SETTLED");

            // Direct CAS attempt for uncertain recovery
            const recoveryCas = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                useDatabaseRelativeQuarantine: true,
                holdReason: CRASH_RECOVERY_HOLD_REASON
            }, testPool).catch((err) => err);

            // Should throw SettlementConflictError or return conflict, preserving succeeded_complete
            assert.ok(recoveryCas instanceof SettlementConflictError);

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const current = attempts.find((a) => a.id === att.id);
            assert.equal(current.provider_outcome_state, "succeeded_complete");
        });

        test("CAS misses preserve existing records and set metadataUpdated to false", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_cas_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            // Initial recovery settlement
            const first = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                useDatabaseRelativeQuarantine: true,
                holdReason: CRASH_RECOVERY_HOLD_REASON
            }, testPool);
            assert.equal(first.status, "SETTLED");
            assert.equal(first.metadataUpdated, true);

            // Second identical settlement
            const second = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                useDatabaseRelativeQuarantine: true,
                holdReason: CRASH_RECOVERY_HOLD_REASON
            }, testPool);
            assert.equal(second.status, "IDEMPOTENT_ALREADY_SETTLED");
            assert.equal(second.metadataUpdated, false);
            assert.equal(second.idempotencyClassification, "EXACT_MATCH");
        });

        test("parent-request identity mismatch fails safely without mutating attempt", async () => {
            const req1 = await createUsageRequest({ userId: testUserId, correlationId: `corr_parent1_${Date.now()}` }, testPool);
            const req2 = await createUsageRequest({ userId: testUserId, correlationId: `corr_parent2_${Date.now()}` }, testPool);
            const att1 = await createPreparedAttempt({ usageRequestId: req1.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att1.id, instanceId: "inst_test" }, testPool);

            // Attempt to settle attempt 1 with wrong parent request 2
            await assert.rejects(
                async () => {
                    await coordinator.settleUncertainTransport({
                        usageRequestId: req2.id,
                        attemptId: att1.id,
                        useDatabaseRelativeQuarantine: true,
                        holdReason: CRASH_RECOVERY_HOLD_REASON
                    }, testPool);
                },
                SettlementNotFoundError
            );

            // Attempt 1 must remain untouched in dispatched_pending
            const attempts = await getAttemptsByRequestId(req1.id, testPool);
            const original = attempts.find((a) => a.id === att1.id);
            assert.equal(original.attempt_state, "dispatched_pending");
        });

        test("failure affecting one candidate does not abort recovery of other candidates", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_iso_${Date.now()}` }, testPool);
            const att1 = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            const att2 = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 2, instanceId: "inst_test" }, testPool);

            // Create a mock service where att1 causes an intentional failure
            const failingCoordinator = {
                settleNonTransmission: async ({ attemptId }) => {
                    if (attemptId === att1.id) {
                        throw new Error("Simulated transient coordinator failure");
                    }
                    return coordinator.settleNonTransmission({
                        usageRequestId: req.id,
                        attemptId,
                        expectedState: "prepared"
                    }, testPool);
                }
            };

            const mockService = new CrashRecoveryService({
                pool: testPool,
                coordinator: failingCoordinator,
                batchSize: 10
            });

            const summary = await mockService.recoverDanglingAttempts();
            assert.equal(summary.status, "COMPLETED");
            assert.ok(summary.failedAttempts >= 1);
            assert.ok(summary.recoveredPrepared >= 1);

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const a2 = attempts.find((a) => a.id === att2.id);
            assert.equal(a2.attempt_state, "transport_settled");
            assert.equal(a2.provider_outcome_state, "failed_non_transmission");
        });

        test("bounded batch processing makes progress without infinite loop", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_loop_${Date.now()}` }, testPool);
            // Create 5 attempts
            for (let i = 1; i <= 5; i++) {
                await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: i, instanceId: "inst_test" }, testPool);
            }

            // Use batch size of 2 -> requires 3 iterations
            const smallBatchService = new CrashRecoveryService({
                pool: testPool,
                coordinator,
                batchSize: 2,
                maxIterations: 10
            });

            const result = await smallBatchService.recoverDanglingAttempts();
            assert.equal(result.status, "COMPLETED");
            assert.ok(result.iterations >= 3);
            assert.ok(result.totalScanned >= 5);
        });
    });

    // -------------------------------------------------------------------------
    // 3. Precision and Persistence Contracts
    // -------------------------------------------------------------------------
    describe("3. Precision and Persistence Contracts", () => {
        test("database-relative exact timestamp comparison uses PostgreSQL projection", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_proj1_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                useDatabaseRelativeQuarantine: true,
                holdReason: CRASH_RECOVERY_HOLD_REASON
            }, testPool);

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const a = attempts.find((item) => item.id === att.id);
            assert.equal(a.is_exact_60s_recovery, true);
        });

        test("explicit-timestamp exact comparison uses PostgreSQL projection", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_proj2_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            const explicitTime = new Date(Date.now() + 120000);
            await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                quarantineUntil: explicitTime,
                holdReason: "EXPLICIT_TIMEOUT"
            }, testPool);

            // Query with expectedQuarantineUntil
            const attempts = await getAttemptsByRequestId(req.id, testPool, {
                expectedQuarantineUntil: explicitTime.toISOString()
            });
            const a = attempts.find((item) => item.id === att.id);
            assert.equal(a.is_exact_explicit_quarantine, true);
            assert.equal(a.is_exact_60s_recovery, false);
        });

        test("microsecond drift cannot produce a false EXACT_MATCH", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_drift_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            // Manually inject microsecond drift in PostgreSQL: 60s - 456us
            await testPool.query(`
                UPDATE ai_dispatch_attempts
                SET attempt_state = 'transport_settled',
                    provider_outcome_state = 'failed_uncertain_transport',
                    settled_at = '2026-11-30 10:00:00.123456+00',
                    quarantined_until = '2026-11-30 10:01:00.123000+00',
                    hold_reason = $1,
                    resolved_at = NOW(),
                    dispatch_attempt_started_at = NOW(),
                    updated_at = NOW()
                WHERE id = $2::uuid;
            `, [CRASH_RECOVERY_HOLD_REASON, att.id]);

            // Attempt recovery settlement on drifted record
            const retryRes = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                useDatabaseRelativeQuarantine: true,
                holdReason: CRASH_RECOVERY_HOLD_REASON
            }, testPool);

            assert.equal(retryRes.status, "IDEMPOTENT_ALREADY_SETTLED");
            assert.equal(retryRes.metadataUpdated, false);
            // Must NOT falsely claim EXACT_MATCH; microsecond drift must yield METADATA_DIVERGENCE_PRESERVED!
            assert.equal(retryRes.idempotencyClassification, "METADATA_DIVERGENCE_PRESERVED");
        });

        test("reserved-token enforcement at coordinator layer", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_coord_tok_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            // Explicit timestamp caller attempting to use reserved token must be rejected
            await assert.rejects(
                async () => {
                    await coordinator.settleUncertainTransport({
                        usageRequestId: req.id,
                        attemptId: att.id,
                        quarantineUntil: new Date(Date.now() + 60000),
                        holdReason: CRASH_RECOVERY_HOLD_REASON
                    }, testPool);
                },
                /reserved exclusively for database-relative crash recovery/
            );

            // Database relative caller attempting to supply quarantineUntil must be rejected
            await assert.rejects(
                async () => {
                    await coordinator.settleUncertainTransport({
                        usageRequestId: req.id,
                        attemptId: att.id,
                        quarantineUntil: new Date(Date.now() + 60000),
                        useDatabaseRelativeQuarantine: true,
                        holdReason: CRASH_RECOVERY_HOLD_REASON
                    }, testPool);
                },
                /quarantineUntil must not be provided when useDatabaseRelativeQuarantine is true/
            );

            // Database relative caller attempting to pass a non-reserved holdReason must be rejected
            await assert.rejects(
                async () => {
                    await coordinator.settleUncertainTransport({
                        usageRequestId: req.id,
                        attemptId: att.id,
                        useDatabaseRelativeQuarantine: true,
                        holdReason: "CUSTOM_HOLD_REASON"
                    }, testPool);
                },
                /holdReason must be 'CRASH_RECOVERY_UNCERTAIN_TRANSPORT'/
            );
        });

        test("reserved-token enforcement independently at persistence layer", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_pers_tok_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            // Explicit timestamp caller trying to persist reserved token directly via model must be rejected
            await assert.rejects(
                async () => {
                    await settleUncertainTransport({
                        attemptId: att.id,
                        usageRequestId: req.id,
                        quarantineUntil: new Date(Date.now() + 60000),
                        holdReason: CRASH_RECOVERY_HOLD_REASON
                    }, testPool);
                },
                /reserved exclusively for database-relative crash recovery/
            );

            // Database-relative caller passing quarantineUntil must be rejected
            await assert.rejects(
                async () => {
                    await settleUncertainTransport({
                        attemptId: att.id,
                        usageRequestId: req.id,
                        quarantineUntil: new Date(Date.now() + 60000),
                        holdReason: CRASH_RECOVERY_HOLD_REASON,
                        useDatabaseRelativeQuarantine: true
                    }, testPool);
                },
                /quarantineUntil must not be provided when useDatabaseRelativeQuarantine is true/
            );

            // Database-relative caller passing wrong holdReason must be rejected
            await assert.rejects(
                async () => {
                    await settleUncertainTransport({
                        attemptId: att.id,
                        usageRequestId: req.id,
                        holdReason: "INVALID_REASON",
                        useDatabaseRelativeQuarantine: true
                    }, testPool);
                },
                /holdReason must be 'CRASH_RECOVERY_UNCERTAIN_TRANSPORT'/
            );
        });

        test("legacy explicit-timestamp callers omitting boolean flag remain fully compatible", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_legacy_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);
            await transitionToDispatchedPending({ attemptId: att.id, instanceId: "inst_test" }, testPool);

            // Direct model call omitting useDatabaseRelativeQuarantine
            const res = await settleUncertainTransport({
                attemptId: att.id,
                usageRequestId: req.id,
                quarantineUntil: new Date(Date.now() + 45000),
                holdReason: "LEGACY_STREAM_TIMEOUT"
            }, testPool);

            assert.ok(res);
            assert.equal(res.provider_outcome_state, "failed_uncertain_transport");
            assert.equal(res.hold_reason, "LEGACY_STREAM_TIMEOUT");
        });

        test("attempt identity uses id consistently and parent-request filtering is retained", async () => {
            const req = await createUsageRequest({ userId: testUserId, correlationId: `corr_id_check_${Date.now()}` }, testPool);
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            assert.ok(attempts.length >= 1);
            assert.equal(typeof attempts[0].id, "string");
            assert.equal(attempts[0].id, att.id);
            assert.equal(attempts[0].usage_request_id, req.id);
            // Verify no attempt_id hallucination in returned row
            assert.equal(attempts[0].attempt_id, undefined);
        });
    });

    // -------------------------------------------------------------------------
    // 4. Keyset Pagination, Starvation Resilience & 120-Candidate Scale
    // -------------------------------------------------------------------------
    describe("4. Keyset Pagination, Starvation Resilience & 120-Candidate Scale", () => {
        test("120 candidates with batch size 50 and persistent oldest failure examines all remaining 119 candidates", async () => {
            // First clean up any prior dangling attempts
            await recoveryService.recoverDanglingAttempts();

            // Create a parent usage request for batch testing
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: `corr_120_scale_${Date.now()}` },
                testPool
            );

            // Insert 120 attempts with sequential timestamps
            const createdAttempts = [];
            const baseTime = Date.now() - 1000000;
            for (let i = 1; i <= 120; i++) {
                const insertRes = await testPool.query(`
                    INSERT INTO ai_dispatch_attempts (
                        usage_request_id, attempt_sequence, instance_id, attempt_state, created_at, updated_at
                    ) VALUES (
                        $1::uuid, $2, 'inst_120', 'prepared', $3::timestamptz, $3::timestamptz
                    ) RETURNING *;
                `, [req.id, i, new Date(baseTime + i * 1000).toISOString()]);
                createdAttempts.push(insertRes.rows[0]);
            }

            assert.equal(createdAttempts.length, 120);
            const oldestAttempt = createdAttempts[0];

            // Mock coordinator where oldestAttempt fails persistently
            const customCoordinator = {
                settleNonTransmission: async (params, client) => {
                    if (params.attemptId === oldestAttempt.id) {
                        throw new Error("Simulated persistent hardware failure on oldest candidate");
                    }
                    return coordinator.settleNonTransmission(params, client);
                },
                settleUncertainTransport: async (params, client) => {
                    if (params.attemptId === oldestAttempt.id) {
                        throw new Error("Simulated persistent hardware failure on oldest candidate");
                    }
                    return coordinator.settleUncertainTransport(params, client);
                }
            };

            const batch50Service = new CrashRecoveryService({
                pool: testPool,
                coordinator: customCoordinator,
                batchSize: 50,
                maxIterations: 10
            });

            // Execute recovery
            const recoverySummary = await batch50Service.recoverDanglingAttempts();

            assert.equal(recoverySummary.status, "COMPLETED");
            assert.equal(recoverySummary.totalScanned, 120, "Must scan all 120 candidates without starvation");
            assert.equal(recoverySummary.failedAttempts, 1, "Exactly the oldest attempt must be recorded as failed");
            assert.equal(recoverySummary.recoveredPrepared, 119, "All remaining 119 candidates must be recovered successfully");
            assert.ok(recoverySummary.iterations >= 3, "Batch size 50 across 120 candidates must require at least 3 iterations");

            // Verify oldest attempt remains in prepared state without corruption
            const attemptsAfter = await getAttemptsByRequestId(req.id, testPool);
            const oldestAfter = attemptsAfter.find((a) => a.id === oldestAttempt.id);
            assert.equal(oldestAfter.attempt_state, "prepared", "Failed candidate must remain un-mutated");
            assert.equal(oldestAfter.provider_outcome_state, null);

            // Verify the other 119 are all settled
            const settledCount = attemptsAfter.filter((a) => a.provider_outcome_state === "failed_non_transmission").length;
            assert.equal(settledCount, 119);
        });

        test("multiple candidates sharing identical created_at are deterministically paginated via id", async () => {
            // First clean up any prior dangling attempts
            await recoveryService.recoverDanglingAttempts();

            const req = await createUsageRequest(
                { userId: testUserId, correlationId: `corr_identical_ts_${Date.now()}` },
                testPool
            );

            const sharedTimestamp = new Date("2026-11-30T15:00:00.000Z").toISOString();
            const inserted = [];
            for (let i = 1; i <= 5; i++) {
                const res = await testPool.query(`
                    INSERT INTO ai_dispatch_attempts (
                        usage_request_id, attempt_sequence, instance_id, attempt_state, created_at, updated_at
                    ) VALUES (
                        $1::uuid, $2, 'inst_ident', 'prepared', $3::timestamptz, $3::timestamptz
                    ) RETURNING *;
                `, [req.id, i, sharedTimestamp]);
                inserted.push(res.rows[0]);
            }

            // Fetch in batches of 2 using keyset cursor
            const batch1 = await findDanglingAttempts(testPool, { limit: 2 });
            assert.equal(batch1.length, 2);

            const cursor1 = { createdAt: batch1[1].created_at_cursor || batch1[1].created_at, id: batch1[1].id };
            const batch2 = await findDanglingAttempts(testPool, { limit: 2, cursor: cursor1 });
            assert.equal(batch2.length, 2);

            const cursor2 = { createdAt: batch2[1].created_at_cursor || batch2[1].created_at, id: batch2[1].id };
            const batch3 = await findDanglingAttempts(testPool, { limit: 2, cursor: cursor2 });
            assert.equal(batch3.length, 1);

            const allFetchedIds = [...batch1, ...batch2, ...batch3].map((a) => a.id);
            assert.equal(allFetchedIds.length, 5);
            assert.equal(new Set(allFetchedIds).size, 5, "No duplicates across batch boundaries with identical created_at");

            // Clean up by settling them
            await recoveryService.recoverDanglingAttempts();
        });

        test("no candidate is processed twice within one invocation and results set is distinct", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: `corr_distinct_${Date.now()}` },
                testPool
            );
            for (let i = 1; i <= 6; i++) {
                await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: i, instanceId: "inst_test" }, testPool);
            }

            const smallService = new CrashRecoveryService({
                pool: testPool,
                coordinator,
                batchSize: 2
            });

            const summary = await smallService.recoverDanglingAttempts();
            assert.ok(summary.results.length >= 6);

            const resultIds = summary.results.map((r) => r.attemptId);
            assert.equal(new Set(resultIds).size, resultIds.length, "All result attempt IDs within one invocation must be strictly unique");
        });

        test("subsequent invocation retries previously failed dangling candidate", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: `corr_retry_failed_${Date.now()}` },
                testPool
            );
            const att = await createPreparedAttempt({ usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_test" }, testPool);

            // Run 1: failing coordinator
            let hasFailed = false;
            const failingCoord = {
                settleNonTransmission: async () => {
                    hasFailed = true;
                    throw new Error("Temporary network glitch");
                }
            };
            const service1 = new CrashRecoveryService({ pool: testPool, coordinator: failingCoord, batchSize: 10 });
            const res1 = await service1.recoverDanglingAttempts();
            assert.equal(hasFailed, true);
            assert.equal(res1.failedAttempts, 1);

            // Run 2: healthy coordinator on subsequent restart
            const service2 = new CrashRecoveryService({ pool: testPool, coordinator, batchSize: 10 });
            const res2 = await service2.recoverDanglingAttempts();
            assert.ok(res2.recoveredPrepared >= 1, "Candidate must be retried and recovered on next invocation");

            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const recovered = attempts.find((a) => a.id === att.id);
            assert.equal(recovered.attempt_state, "transport_settled");
            assert.equal(recovered.provider_outcome_state, "failed_non_transmission");
        });
    });
});
