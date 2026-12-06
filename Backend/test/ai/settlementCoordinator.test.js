const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");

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
    getAttemptsByRequestId
} = require("../../src/models/files/ai/aiDispatchAttempt.model");

const { withTransaction, safeRelease } = require("../../src/models/files/ai");

describe("Phase 1.4 — Unit 3: Settlement Coordinator Integration Suite", () => {
    let adminPool;
    let testPool;
    let testDbName;
    let testUserId;
    let coordinator;

    before(async () => {
        const defaultUrl = process.env.DATABASE_URL;
        if (!defaultUrl) {
            throw new Error("DATABASE_URL not defined in Backend/.env");
        }

        // Connect to admin database to provision disposable test DB
        adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
        testDbName = `evolexa_unit3_test_${Date.now()}`;
        await adminPool.query(`CREATE DATABASE "${testDbName}";`);

        // Connect test pool to isolated disposable database
        const testDbUrl = defaultUrl.replace(/\/[^/?]+(\?.*)?$/, `/${testDbName}$1`);
        testPool = new Pool({ connectionString: testDbUrl, ssl: false });

        // Apply prerequisite users table
        await testPool.query(`
            CREATE TABLE users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                email TEXT UNIQUE NOT NULL
            );
        `);
        const userRes = await testPool.query("INSERT INTO users (email) VALUES ('u3_candidate@example.com') RETURNING id;");
        testUserId = userRes.rows[0].id;

        // Apply Unit 1 DDL
        const ddlPath = path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql");
        const ddl = fs.readFileSync(ddlPath, "utf8");
        await testPool.query(ddl);

        // Instantiate coordinator bound to disposable test database
        coordinator = new SettlementCoordinator({ pool: testPool });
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
    // 1. Successful Settlement from dispatched_pending
    // -------------------------------------------------------------------------
    describe("1. Successful Settlement Transitions", () => {
        test("settleSuccess transitions dispatched_pending attempt to succeeded_complete", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_success_01" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_01" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_01", expectedState: "prepared" },
                testPool
            );

            const res = await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });

            assert.equal(res.status, "SETTLED");
            assert.equal(res.attemptId, att.id);
            assert.equal(res.usageRequestId, req.id);
            assert.equal(res.attemptState, "transport_settled");
            assert.equal(res.providerOutcomeState, "succeeded_complete");
            assert.equal(res.isTerminal, true);
            assert.equal(res.metadataUpdated, true);
            assert.ok(res.settledAt);
            assert.ok(res.resolvedAt);

            // Verify persistence in DB
            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const persisted = attempts.find((a) => a.id === att.id);
            assert.equal(persisted.attempt_state, "transport_settled");
            assert.equal(persisted.provider_outcome_state, "succeeded_complete");
        });
    });

    // -------------------------------------------------------------------------
    // 2. Non-Transmission Settlements & Prepared Attempt Rules
    // -------------------------------------------------------------------------
    describe("2. Non-Transmission Settlement & State Rules", () => {
        test("settleNonTransmission directly from prepared succeeds for pre-dispatch abort", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_non_trans_prep" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_02" },
                testPool
            );

            const res = await coordinator.settleNonTransmission({
                usageRequestId: req.id,
                attemptId: att.id,
                expectedState: "prepared"
            });

            assert.equal(res.status, "SETTLED");
            assert.equal(res.providerOutcomeState, "failed_non_transmission");
            assert.equal(res.isTerminal, true);
            assert.equal(res.metadataUpdated, true);
            assert.ok(res.attempt.dispatch_attempt_started_at, "dispatch_attempt_started_at must be populated to satisfy chk_10");
        });

        test("settleNonTransmission from dispatched_pending succeeds for network pre-flight drop", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_non_trans_disp" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_03" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_03", expectedState: "prepared" },
                testPool
            );

            const res = await coordinator.settleNonTransmission({
                usageRequestId: req.id,
                attemptId: att.id,
                expectedState: "dispatched_pending"
            });

            assert.equal(res.status, "SETTLED");
            assert.equal(res.providerOutcomeState, "failed_non_transmission");
        });

        test("rejection: settleSuccess on prepared attempt throws SettlementTransitionError", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_prep_reject_succ" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_04" },
                testPool
            );

            await assert.rejects(
                async () => {
                    await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });
                },
                (err) => {
                    assert.ok(err instanceof SettlementTransitionError);
                    assert.equal(err.statusCode, 400);
                    assert.match(err.message, /Cannot settle attempt in 'prepared' state as 'succeeded_complete'/);
                    return true;
                }
            );
        });

        test("rejection: settleUncertainTransport on prepared attempt throws SettlementTransitionError", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_prep_reject_uncert" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_05" },
                testPool
            );

            await assert.rejects(
                async () => {
                    await coordinator.settleUncertainTransport({
                        usageRequestId: req.id,
                        attemptId: att.id,
                        quarantineUntil: new Date(Date.now() + 60000),
                        holdReason: "invalid_prepared_quarantine"
                    });
                },
                (err) => {
                    assert.ok(err instanceof SettlementTransitionError);
                    assert.equal(err.statusCode, 400);
                    assert.match(err.message, /Cannot settle attempt in 'prepared' state as 'failed_uncertain_transport'/);
                    return true;
                }
            );
        });
    });

    // -------------------------------------------------------------------------
    // 3. Atomic Parent Identity Protection
    // -------------------------------------------------------------------------
    describe("3. Atomic Parent Identity Protection", () => {
        test("settleSuccess with mismatched usageRequestId leaves attempt untouched and throws SettlementNotFoundError", async () => {
            const reqA = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_parent_a" },
                testPool
            );
            const reqB = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_parent_b" },
                testPool
            );

            const attA = await createPreparedAttempt(
                { usageRequestId: reqA.id, attemptSequence: 1, instanceId: "inst_sc_parent" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: attA.id, instanceId: "inst_sc_parent", expectedState: "prepared" },
                testPool
            );

            // Attempt to settle attempt A using parent request B ID
            await assert.rejects(
                async () => {
                    await coordinator.settleSuccess({ usageRequestId: reqB.id, attemptId: attA.id });
                },
                (err) => {
                    assert.ok(err instanceof SettlementNotFoundError);
                    assert.equal(err.statusCode, 404);
                    assert.match(err.message, /not found under usage request/);
                    return true;
                }
            );

            // Verify attempt A remains completely unmutated in dispatched_pending
            const attempts = await getAttemptsByRequestId(reqA.id, testPool);
            const attFound = attempts.find((a) => a.id === attA.id);
            assert.equal(attFound.attempt_state, "dispatched_pending");
            assert.equal(attFound.provider_outcome_state, null);
        });
    });

    // -------------------------------------------------------------------------
    // 4. Idempotency & Metadata Preservation
    // -------------------------------------------------------------------------
    describe("4. Idempotency & Persisted Metadata Preservation", () => {
        test("repeated settleSuccess returns IDEMPOTENT_ALREADY_SETTLED with metadataUpdated: false", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_idem_succ" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_idem" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_idem", expectedState: "prepared" },
                testPool
            );

            const first = await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });
            assert.equal(first.status, "SETTLED");
            assert.equal(first.metadataUpdated, true);

            // Second identical call
            const second = await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });
            assert.equal(second.status, "IDEMPOTENT_ALREADY_SETTLED");
            assert.equal(second.idempotencyClassification, "EXACT_MATCH");
            assert.equal(second.metadataUpdated, false);
            assert.equal(second.attemptId, att.id);
            assert.equal(second.providerOutcomeState, "succeeded_complete");
        });

        test("repeated settleNonTransmission returns IDEMPOTENT_ALREADY_SETTLED", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_idem_nontrans" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_idem" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_idem", expectedState: "prepared" },
                testPool
            );

            const first = await coordinator.settleNonTransmission({
                usageRequestId: req.id,
                attemptId: att.id,
                expectedState: "dispatched_pending"
            });
            assert.equal(first.status, "SETTLED");

            const second = await coordinator.settleNonTransmission({
                usageRequestId: req.id,
                attemptId: att.id,
                expectedState: "dispatched_pending"
            });
            assert.equal(second.status, "IDEMPOTENT_ALREADY_SETTLED");
            assert.equal(second.idempotencyClassification, "EXACT_MATCH");
            assert.equal(second.metadataUpdated, false);
        });

        test("exact-match uncertain settlement retry returns EXACT_MATCH", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_idem_uncert_exact" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_idem" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_idem", expectedState: "prepared" },
                testPool
            );

            const quarantineDate = new Date(Date.now() + 60000);
            const holdReason = "timeout_gateway_504";

            const first = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                quarantineUntil: quarantineDate,
                holdReason
            });
            assert.equal(first.status, "SETTLED");

            const second = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                quarantineUntil: quarantineDate,
                holdReason
            });
            assert.equal(second.status, "IDEMPOTENT_ALREADY_SETTLED");
            assert.equal(second.idempotencyClassification, "EXACT_MATCH");
            assert.equal(second.metadataUpdated, false);
        });

        test("divergent uncertain metadata preservation preserves original quarantine and returns METADATA_DIVERGENCE_PRESERVED", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_idem_uncert_div" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_idem" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_idem", expectedState: "prepared" },
                testPool
            );

            const initialQuarantine = new Date(Date.now() + 60000);
            const initialReason = "initial_reason_timeout";

            const first = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                quarantineUntil: initialQuarantine,
                holdReason: initialReason
            });
            assert.equal(first.status, "SETTLED");
            const originalQuarantinedUntil = first.quarantinedUntil;

            // Attempt retry with different quarantine timestamp and different reason
            const differentQuarantine = new Date(Date.now() + 120000);
            const differentReason = "divergent_reason_caller_abort";

            const second = await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                quarantineUntil: differentQuarantine,
                holdReason: differentReason
            });

            assert.equal(second.status, "IDEMPOTENT_ALREADY_SETTLED");
            assert.equal(second.idempotencyClassification, "METADATA_DIVERGENCE_PRESERVED");
            assert.equal(second.metadataUpdated, false);
            // Verify original persisted metadata is preserved
            assert.equal(
                new Date(second.quarantinedUntil).getTime(),
                new Date(originalQuarantinedUntil).getTime(),
                "Original quarantine timestamp must NOT be overwritten"
            );
            assert.equal(second.holdReason, initialReason, "Original hold reason must NOT be overwritten");

            // Verify in PostgreSQL database
            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const persisted = attempts.find((a) => a.id === att.id);
            assert.equal(persisted.hold_reason, initialReason);
        });
    });

    // -------------------------------------------------------------------------
    // 5. Conflicting Terminal Outcomes & Late Success Suppression
    // -------------------------------------------------------------------------
    describe("5. Conflicting Outcomes & Late Success Suppression", () => {
        test("conflict: settleNonTransmission on already succeeded attempt throws SettlementConflictError", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_conflict_succ_nontrans" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_conf" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_conf", expectedState: "prepared" },
                testPool
            );
            await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });

            await assert.rejects(
                async () => {
                    await coordinator.settleNonTransmission({
                        usageRequestId: req.id,
                        attemptId: att.id,
                        expectedState: "dispatched_pending"
                    });
                },
                (err) => {
                    assert.ok(err instanceof SettlementConflictError);
                    assert.equal(err.statusCode, 409);
                    assert.match(err.message, /attempt has already succeeded/);
                    return true;
                }
            );
        });

        test("conflict: settleUncertainTransport on already succeeded attempt throws SettlementConflictError", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_conflict_succ_uncert" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_conf" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_conf", expectedState: "prepared" },
                testPool
            );
            await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });

            await assert.rejects(
                async () => {
                    await coordinator.settleUncertainTransport({
                        usageRequestId: req.id,
                        attemptId: att.id,
                        quarantineUntil: new Date(Date.now() + 60000),
                        holdReason: "late_timeout"
                    });
                },
                (err) => {
                    assert.ok(err instanceof SettlementConflictError);
                    assert.equal(err.statusCode, 409);
                    assert.match(err.message, /attempt has already succeeded/);
                    return true;
                }
            );
        });

        test("late success suppression: settleSuccess on attempt in failed_uncertain_transport returns LATE_RESOLUTION_SUPPRESSED", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_late_succ_uncert" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_late" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_late", expectedState: "prepared" },
                testPool
            );

            const initialQuarantine = new Date(Date.now() + 60000);
            await coordinator.settleUncertainTransport({
                usageRequestId: req.id,
                attemptId: att.id,
                quarantineUntil: initialQuarantine,
                holdReason: "timeout_504"
            });

            // Provider responds late after local timeout
            const lateRes = await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });

            assert.equal(lateRes.status, "LATE_RESOLUTION_SUPPRESSED");
            assert.equal(lateRes.idempotencyClassification, "TERMINAL_PRESERVED");
            assert.equal(lateRes.metadataUpdated, false);
            assert.equal(lateRes.providerOutcomeState, "failed_uncertain_transport");

            // Verify quarantine is intact in database
            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const persisted = attempts.find((a) => a.id === att.id);
            assert.equal(persisted.provider_outcome_state, "failed_uncertain_transport");
            assert.ok(persisted.quarantined_until);
        });

        test("late success suppression: settleSuccess on attempt in failed_non_transmission returns LATE_RESOLUTION_SUPPRESSED", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_late_succ_nontrans" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_late2" },
                testPool
            );

            // Aborted prior to dispatch
            await coordinator.settleNonTransmission({
                usageRequestId: req.id,
                attemptId: att.id,
                expectedState: "prepared"
            });

            // Late provider response arrives
            const lateRes = await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id });

            assert.equal(lateRes.status, "LATE_RESOLUTION_SUPPRESSED");
            assert.equal(lateRes.providerOutcomeState, "failed_non_transmission");
            assert.equal(lateRes.metadataUpdated, false);
        });
    });

    // -------------------------------------------------------------------------
    // 6. Concurrency & Competing Races
    // -------------------------------------------------------------------------
    describe("6. Concurrency & Competing Races", () => {
        test("concurrent competing settlement attempts: exactly one commits SETTLED, the other is suppressed or rejected", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_concurrency_race" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_race" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_race", expectedState: "prepared" },
                testPool
            );

            // Launch simultaneous settleSuccess and settleUncertainTransport
            const [resSuccess, resUncertain] = await Promise.allSettled([
                coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id }),
                coordinator.settleUncertainTransport({
                    usageRequestId: req.id,
                    attemptId: att.id,
                    quarantineUntil: new Date(Date.now() + 60000),
                    holdReason: "race_timeout"
                })
            ]);

            // Both operations must settle deterministically
            const successVal = resSuccess.status === "fulfilled" ? resSuccess.value : null;
            const uncertainVal = resUncertain.status === "fulfilled" ? resUncertain.value : null;

            // Exactly one must be "SETTLED"
            const settledCount = (successVal?.status === "SETTLED" ? 1 : 0) + (uncertainVal?.status === "SETTLED" ? 1 : 0);
            assert.equal(settledCount, 1, "Exactly one concurrent operation must win and become SETTLED");

            // Verify database consistency
            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const persisted = attempts.find((a) => a.id === att.id);
            assert.equal(persisted.attempt_state, "transport_settled");
            assert.ok(["succeeded_complete", "failed_uncertain_transport"].includes(persisted.provider_outcome_state));
        });
    });

    // -------------------------------------------------------------------------
    // 7. Missing Entities & Diagnostic Inquiry
    // -------------------------------------------------------------------------
    describe("7. Missing Entities & Read-Only Status Inquiry", () => {
        test("missing usageRequestId throws SettlementNotFoundError", async () => {
            const nonExistentReqId = "00000000-0000-4000-8000-000000000999";
            const dummyAttId = "00000000-0000-4000-8000-000000000888";

            await assert.rejects(
                async () => {
                    await coordinator.settleSuccess({ usageRequestId: nonExistentReqId, attemptId: dummyAttId });
                },
                (err) => {
                    assert.ok(err instanceof SettlementNotFoundError);
                    assert.equal(err.statusCode, 404);
                    assert.match(err.message, /Usage request with ID .* not found/);
                    return true;
                }
            );
        });

        test("missing attemptId throws SettlementNotFoundError", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_missing_att" },
                testPool
            );
            const nonExistentAttId = "00000000-0000-4000-8000-000000000777";

            await assert.rejects(
                async () => {
                    await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: nonExistentAttId });
                },
                (err) => {
                    assert.ok(err instanceof SettlementNotFoundError);
                    assert.equal(err.statusCode, 404);
                    assert.match(err.message, /not found under usage request/);
                    return true;
                }
            );
        });

        test("getAttemptSettlementStatus returns complete descriptor without mutating updated_at", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_status_inquiry" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_inq" },
                testPool
            );

            // Fetch initial status
            const initial = await coordinator.getAttemptSettlementStatus({ usageRequestId: req.id, attemptId: att.id });
            assert.equal(initial.attemptId, att.id);
            assert.equal(initial.attemptState, "prepared");
            assert.equal(initial.isTerminal, false);

            const initialUpdatedAt = initial.attempt.updated_at;

            // Wait a brief tick and re-inquire
            await new Promise((resolve) => setTimeout(resolve, 50));
            const second = await coordinator.getAttemptSettlementStatus({ usageRequestId: req.id, attemptId: att.id });
            assert.equal(
                new Date(second.attempt.updated_at).getTime(),
                new Date(initialUpdatedAt).getTime(),
                "getAttemptSettlementStatus must not mutate database record"
            );
        });
    });

    // -------------------------------------------------------------------------
    // 8. Transaction Error Preservation
    // -------------------------------------------------------------------------
    describe("8. Transaction Error Preservation", () => {
        test("withTransaction preserves primary operational error during settlement rollback", async () => {
            const req = await createUsageRequest(
                { userId: testUserId, correlationId: "corr_u3_tx_error_preservation" },
                testPool
            );
            const att = await createPreparedAttempt(
                { usageRequestId: req.id, attemptSequence: 1, instanceId: "inst_sc_tx_err" },
                testPool
            );
            await transitionToDispatchedPending(
                { attemptId: att.id, instanceId: "inst_sc_tx_err", expectedState: "prepared" },
                testPool
            );

            await assert.rejects(
                async () => {
                    await withTransaction(async (client) => {
                        // Perform settlement inside transaction
                        await coordinator.settleSuccess({ usageRequestId: req.id, attemptId: att.id }, client);
                        // Simulate post-settlement failure inside same transaction
                        throw new Error("Simulated business failure after settlement update");
                    }, testPool);
                },
                /Simulated business failure after settlement update/
            );

            // Verify that attempt remains dispatched_pending (settlement was rolled back)
            const attempts = await getAttemptsByRequestId(req.id, testPool);
            const rolledBack = attempts.find((a) => a.id === att.id);
            assert.equal(rolledBack.attempt_state, "dispatched_pending", "Attempt state must remain rolled back");
            assert.equal(rolledBack.provider_outcome_state, null);
        });
    });
});
