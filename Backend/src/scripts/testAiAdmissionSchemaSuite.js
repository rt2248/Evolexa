const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { Pool } = require("pg");

/**
 * Automated PostgreSQL 18+ Integration Test Suite for Unit 1: Database Foundation
 * Milestone: Phase 1.3-U1-R2 — Bounded UUID Contract Correction & Verification
 *
 * Verifies:
 * - Frozen UUID owner_token contract (data_type=uuid, default=gen_random_uuid(), NOT NULL, syntax rejection 22P02)
 * - Absence of redundant standalone index idx_attempts_request_lookup
 * - Presence of UNIQUE constraint uq_attempts_request_sequence and remaining 3 operational indexes
 * - All 13 CHECK constraints, NOT NULL constraints, PKs, FKs
 * - Forward migration (UP), Rollback (DOWN), and Reapplication (UP) against an isolated disposable PostgreSQL database.
 */
async function runUnit1Verification() {
    console.log("===============================================================================");
    console.log("   EVOSA CAREER STRATEGIST — UNIT 1 DATABASE FOUNDATION INTEGRATION SUITE      ");
    console.log("   (Phase 1.3-U1-R2: UUID Owner Token & Index De-duplication Verification)     ");
    console.log("===============================================================================\n");

    const defaultUrl = process.env.DATABASE_URL;
    if (!defaultUrl) {
        console.error("FATAL: DATABASE_URL not defined in Backend/.env");
        process.exitCode = 1;
        return;
    }

    // Connect to administrative database to manage disposable test DB
    const adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
    const versionRes = await adminPool.query("SELECT version();");
    const pgVersion = versionRes.rows[0].version;
    console.log(`[TARGET POSTGRESQL INSTANCE]: ${pgVersion}\n`);

    const timestamp = Date.now();
    const testDbName = `evolexa_unit1_test_${timestamp}`;

    console.log(`[STAGE 0]: Creating disposable test database: ${testDbName}...`);
    await adminPool.query(`CREATE DATABASE "${testDbName}";`);
    await adminPool.end();

    // Construct connection URL for disposable test database
    const testDbUrl = defaultUrl.replace(/\/[^/?]+(\?.*)?$/, `/${testDbName}$1`);
    const testPool = new Pool({ connectionString: testDbUrl, ssl: false });

    let passed = 0;
    let failed = 0;

    const assert = (condition, description) => {
        if (condition) {
            console.log(`  [PASS] ${description}`);
            passed++;
        } else {
            console.error(`  [FAIL] ${description}`);
            failed++;
        }
    };

    const assertThrows = async (fn, expectedErrorCodeOrMsg, description) => {
        try {
            await fn();
            console.error(`  [FAIL] Expected exception not thrown: ${description}`);
            failed++;
        } catch (err) {
            const matches = expectedErrorCodeOrMsg ? (err.message.includes(expectedErrorCodeOrMsg) || err.code === expectedErrorCodeOrMsg) : true;
            if (matches) {
                console.log(`  [PASS] Correctly rejected: ${description} (Error: ${err.message.split("\n")[0]})`);
                passed++;
            } else {
                console.error(`  [FAIL] Unexpected error thrown: ${err.message}`);
                failed++;
            }
        }
    };

    try {
        // ---------------------------------------------------------------------
        // Step 0: Prerequisite Fixture Setup (users table)
        // ---------------------------------------------------------------------
        console.log("\n--- Step 0: Setting Up Prerequisite Fixtures in Disposable DB ---");
        await testPool.query(`
            CREATE TABLE users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                email TEXT NOT NULL UNIQUE,
                user_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            );
        `);
        const userRes = await testPool.query(`
            INSERT INTO users (email, user_name, password_hash)
            VALUES ('test_candidate@example.com', 'candidate1', 'hash123')
            RETURNING id;
        `);
        const testUserId = userRes.rows[0].id;
        assert(testUserId !== null, `Prerequisite user created with UUID: ${testUserId}`);

        // ---------------------------------------------------------------------
        // Step 1: Forward Migration (UP)
        // ---------------------------------------------------------------------
        console.log("\n--- Step 1: Executing Forward Migration (ai_admission_and_dispatch.sql) ---");
        const forwardSqlPath = path.join(__dirname, "../models/schema/ai_admission_and_dispatch.sql");
        const forwardSql = fs.readFileSync(forwardSqlPath, "utf8");
        await testPool.query(forwardSql);
        assert(true, "Forward migration SQL executed cleanly without syntax or DDL errors");

        // ---------------------------------------------------------------------
        // Step 2: Schema Inspection & Table / Column / UUID Catalog Verification
        // ---------------------------------------------------------------------
        console.log("\n--- Step 2: Schema Structure & Catalog Verification ---");
        const tablesRes = await testPool.query(`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' 
              AND table_name IN ('ai_admission_instance_lease', 'ai_usage_requests', 'ai_dispatch_attempts')
            ORDER BY table_name;
        `);
        assert(tablesRes.rows.length === 3, `All 3 tables present in catalog: ${tablesRes.rows.map(r => r.table_name).join(", ")}`);

        // Check NOT NULL columns for Lease
        const leaseCols = await testPool.query(`
            SELECT column_name, is_nullable, data_type, column_default 
            FROM information_schema.columns 
            WHERE table_name = 'ai_admission_instance_lease'
            ORDER BY ordinal_position;
        `);
        const leaseNotNullCols = leaseCols.rows.filter(c => c.is_nullable === 'NO').map(c => c.column_name);
        const expectedLeaseNotNull = ['lease_name', 'instance_id', 'lease_epoch', 'lease_state', 'owner_token', 'heartbeat_cadence_seconds', 'lease_ttl_seconds', 'acquired_at', 'last_heartbeat_at', 'lease_expires_at'];
        const allLeaseNotNullPresent = expectedLeaseNotNull.every(c => leaseNotNullCols.includes(c));
        assert(allLeaseNotNullPresent, `ai_admission_instance_lease has all expected NOT NULL columns: ${expectedLeaseNotNull.join(", ")}`);

        // Catalog verification of owner_token UUID type and default
        const ownerTokenCol = leaseCols.rows.find(c => c.column_name === 'owner_token');
        assert(ownerTokenCol && ownerTokenCol.data_type === 'uuid', "owner_token is catalog-verified as PostgreSQL UUID data type");
        assert(ownerTokenCol && ownerTokenCol.is_nullable === 'NO', "owner_token is catalog-verified as NOT NULL");
        assert(ownerTokenCol && ownerTokenCol.column_default && ownerTokenCol.column_default.includes('gen_random_uuid'), `owner_token default expression is catalog-verified as gen_random_uuid() (Actual: ${ownerTokenCol.column_default})`);

        // Verify the 13 CHECK constraints
        const checkConstraintsRes = await testPool.query(`
            SELECT conname, pg_get_constraintdef(c.oid) as definition
            FROM pg_constraint c
            JOIN pg_namespace n ON n.oid = c.connamespace
            WHERE n.nspname = 'public' AND c.contype = 'c'
            ORDER BY conname;
        `);
        const checkNames = checkConstraintsRes.rows.map(r => r.conname);
        console.log(`  Discovered ${checkNames.length} CHECK constraints in PostgreSQL catalog:`);
        checkNames.forEach(n => console.log(`    - ${n}`));

        const expected13Constraints = [
            'chk_singleton_lease_name',
            'chk_lease_epoch_positive',
            'chk_lease_state_valid',
            'chk_draining_timestamp',
            'chk_lease_cadence_ttl_positive',
            'chk_lease_timestamps_ordering',
            'chk_tokens_reserved_positive',
            'chk_attempt_state_valid',
            'chk_provider_outcome_state_valid',
            'chk_started_at_consistency',
            'chk_terminal_state_resolution_atomic',
            'chk_hold_quarantine_integrity',
            'chk_quarantine_consistency'
        ];

        const all13Present = expected13Constraints.every(c => checkNames.includes(c));
        assert(all13Present, `All 13 frozen CHECK constraints exist in catalog: ${expected13Constraints.length} / 13 verified`);

        // Verify Indexes & Absence of Redundant Index
        const idxRes = await testPool.query(`
            SELECT indexname 
            FROM pg_indexes 
            WHERE schemaname = 'public' 
              AND tablename IN ('ai_admission_instance_lease', 'ai_usage_requests', 'ai_dispatch_attempts')
            ORDER BY indexname;
        `);
        const idxNames = idxRes.rows.map(r => r.indexname);
        assert(idxNames.includes('idx_requests_user_created'), "Index 'idx_requests_user_created' exists");
        assert(idxNames.includes('idx_attempts_pending_dispatch'), "Index 'idx_attempts_pending_dispatch' exists");
        assert(idxNames.includes('idx_attempts_quarantine_active'), "Index 'idx_attempts_quarantine_active' exists");
        assert(idxNames.includes('uq_attempts_request_sequence'), "Unique constraint supporting index 'uq_attempts_request_sequence' exists");
        assert(!idxNames.includes('idx_attempts_request_lookup'), "Redundant standalone index 'idx_attempts_request_lookup' is confirmed ABSENT");

        // ---------------------------------------------------------------------
        // Step 3: Singleton Lease Verification & UUID Owner Token Live Tests
        // ---------------------------------------------------------------------
        console.log("\n--- Step 3: Singleton Lease & UUID Owner Token Live Tests ---");

        // Valid Insert relying on default gen_random_uuid()
        const leaseDefaultRes = await testPool.query(`
            INSERT INTO ai_admission_instance_lease (
                lease_name, instance_id, lease_epoch, lease_state,
                heartbeat_cadence_seconds, lease_ttl_seconds,
                acquired_at, last_heartbeat_at, lease_expires_at
            ) VALUES (
                'admission_coordinator', 'inst_alpha_001', 1, 'active',
                10, 45,
                NOW(), NOW(), NOW() + interval '45 seconds'
            ) RETURNING owner_token;
        `);
        const autoToken = leaseDefaultRes.rows[0].owner_token;
        const isUuidV4Format = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(autoToken);
        assert(isUuidV4Format, `Default gen_random_uuid() successfully populated valid UUID: ${autoToken}`);

        // Update with explicit valid UUID
        const explicitUuid = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
        await testPool.query(`
            UPDATE ai_admission_instance_lease 
            SET owner_token = $1 
            WHERE lease_name = 'admission_coordinator';
        `, [explicitUuid]);
        assert(true, `Explicit UUID successfully updated: ${explicitUuid}`);

        // Query using UUID equality comparison
        const tokenQueryRes = await testPool.query(`
            SELECT lease_name, owner_token 
            FROM ai_admission_instance_lease 
            WHERE lease_name = 'admission_coordinator' AND owner_token = $1;
        `, [explicitUuid]);
        assert(tokenQueryRes.rows.length === 1 && tokenQueryRes.rows[0].owner_token === explicitUuid, "UUID owner_token equality query matches accurately");

        // Reject invalid UUID string (syntax rejection 22P02)
        await assertThrows(async () => {
            await testPool.query(`
                UPDATE ai_admission_instance_lease 
                SET owner_token = 'token_secret_123' 
                WHERE lease_name = 'admission_coordinator';
            `);
        }, "22P02", "PostgreSQL rejects non-UUID string 'token_secret_123' with 22P02 syntax error");

        // Reject another invalid string
        await assertThrows(async () => {
            await testPool.query(`
                UPDATE ai_admission_instance_lease 
                SET owner_token = 'not-a-valid-uuid' 
                WHERE lease_name = 'admission_coordinator';
            `);
        }, "22P02", "PostgreSQL rejects arbitrary text 'not-a-valid-uuid' with 22P02 syntax error");

        // Reject NULL owner_token (NOT NULL constraint 23502)
        await assertThrows(async () => {
            await testPool.query(`
                UPDATE ai_admission_instance_lease 
                SET owner_token = NULL 
                WHERE lease_name = 'admission_coordinator';
            `);
        }, "23502", "NOT NULL constraint rejects NULL owner_token");

        // chk_singleton_lease_name: non-singleton name rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_admission_instance_lease (
                    lease_name, instance_id, lease_epoch, lease_state, owner_token,
                    heartbeat_cadence_seconds, lease_ttl_seconds,
                    acquired_at, last_heartbeat_at, lease_expires_at
                ) VALUES (
                    'second_coordinator', 'inst_beta_002', 1, 'active', gen_random_uuid(),
                    10, 45, NOW(), NOW(), NOW() + interval '45 seconds'
                );
            `);
        }, "chk_singleton_lease_name", "chk_singleton_lease_name rejects 'second_coordinator'");

        // PK: Duplicate lease_name rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_admission_instance_lease (
                    lease_name, instance_id, lease_epoch, lease_state, owner_token,
                    heartbeat_cadence_seconds, lease_ttl_seconds,
                    acquired_at, last_heartbeat_at, lease_expires_at
                ) VALUES (
                    'admission_coordinator', 'inst_gamma_003', 2, 'active', gen_random_uuid(),
                    10, 45, NOW(), NOW(), NOW() + interval '45 seconds'
                );
            `);
        }, "ai_admission_instance_lease_pkey", "Primary key rejects duplicate 'admission_coordinator'");

        // chk_lease_epoch_positive: epoch <= 0 rejected
        await assertThrows(async () => {
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_epoch = 0;");
        }, "chk_lease_epoch_positive", "chk_lease_epoch_positive rejects epoch = 0");

        // chk_lease_state_valid: invalid state rejected
        await assertThrows(async () => {
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_state = 'zombie';");
        }, "chk_lease_state_valid", "chk_lease_state_valid rejects lease_state = 'zombie'");

        // chk_draining_timestamp: state='draining' with NULL draining_started_at rejected
        await assertThrows(async () => {
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_state = 'draining', draining_started_at = NULL;");
        }, "chk_draining_timestamp", "chk_draining_timestamp rejects draining state without timestamp");

        // chk_draining_timestamp: state='active' with non-NULL draining_started_at rejected
        await assertThrows(async () => {
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_state = 'active', draining_started_at = NOW();");
        }, "chk_draining_timestamp", "chk_draining_timestamp rejects active state with non-NULL timestamp");

        // chk_lease_cadence_ttl_positive: ttl <= 0 rejected
        await assertThrows(async () => {
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_ttl_seconds = 0;");
        }, "chk_lease_cadence_ttl_positive", "chk_lease_cadence_ttl_positive rejects lease_ttl_seconds = 0");

        // chk_lease_timestamps_ordering: expires_at < last_heartbeat_at rejected
        await assertThrows(async () => {
            await testPool.query("UPDATE ai_admission_instance_lease SET lease_expires_at = last_heartbeat_at - interval '1 second';");
        }, "chk_lease_timestamps_ordering", "chk_lease_timestamps_ordering rejects expires_at < last_heartbeat_at");

        // ---------------------------------------------------------------------
        // Step 4: Usage Requests Verification & Constraint 7
        // ---------------------------------------------------------------------
        console.log("\n--- Step 4: AI Usage Requests & Constraint 7 Live Verification ---");

        // Valid Insert
        const reqRes = await testPool.query(`
            INSERT INTO ai_usage_requests (
                user_id, correlation_id, requested_tokens_reserved, priority_tier
            ) VALUES (
                $1, 'corr_test_001', 1, 'standard'
            ) RETURNING id;
        `, [testUserId]);
        const testRequestId = reqRes.rows[0].id;
        assert(testRequestId !== null, `Valid usage request inserted with UUID: ${testRequestId}`);

        // chk_tokens_reserved_positive: <= 0 rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_usage_requests (
                    user_id, correlation_id, requested_tokens_reserved
                ) VALUES ($1, 'corr_test_invalid_tok', 0);
            `, [testUserId]);
        }, "chk_tokens_reserved_positive", "chk_tokens_reserved_positive rejects requested_tokens_reserved = 0");

        // FK: Invalid user_id rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_usage_requests (
                    user_id, correlation_id, requested_tokens_reserved
                ) VALUES ('00000000-0000-0000-0000-000000000000', 'corr_nonexistent_user', 1);
            `);
        }, "fk_usage_requests_user", "fk_usage_requests_user rejects non-existent user_id");

        // Unique correlation_id rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_usage_requests (
                    user_id, correlation_id, requested_tokens_reserved
                ) VALUES ($1, 'corr_test_001', 1);
            `, [testUserId]);
        }, "uq_usage_requests_correlation_id", "uq_usage_requests_correlation_id rejects duplicate correlation ID");

        // ---------------------------------------------------------------------
        // Step 5: Dispatch Attempts Verification & Constraints 8–13
        // ---------------------------------------------------------------------
        console.log("\n--- Step 5: Dispatch Attempts & Constraints 8–13 Live Verification ---");

        // Case 1: Valid 'prepared' attempt (Case A Recovery Compatible)
        const att1Res = await testPool.query(`
            INSERT INTO ai_dispatch_attempts (
                usage_request_id, attempt_sequence, instance_id, attempt_state
            ) VALUES (
                $1, 1, 'inst_alpha_001', 'prepared'
            ) RETURNING id;
        `, [testRequestId]);
        const attempt1Id = att1Res.rows[0].id;
        assert(attempt1Id !== null, `Valid 'prepared' attempt inserted with UUID: ${attempt1Id}`);

        // chk_attempt_state_valid: invalid attempt_state rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state
                ) VALUES ($1, 2, 'inst_alpha_001', 'running');
            `, [testRequestId]);
        }, "chk_attempt_state_valid", "chk_attempt_state_valid rejects attempt_state = 'running'");

        // chk_provider_outcome_state_valid: invalid outcome rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state, provider_outcome_state
                ) VALUES ($1, 2, 'inst_alpha_001', 'transport_settled', 'failed_timeout');
            `, [testRequestId]);
        }, "chk_provider_outcome_state_valid", "chk_provider_outcome_state_valid rejects outcome = 'failed_timeout'");

        // chk_started_at_consistency: prepared with started_at NOT NULL rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state, dispatch_attempt_started_at
                ) VALUES ($1, 2, 'inst_alpha_001', 'prepared', NOW());
            `, [testRequestId]);
        }, "chk_started_at_consistency", "chk_started_at_consistency rejects 'prepared' with dispatch_attempt_started_at NOT NULL");

        // chk_started_at_consistency: dispatched_pending with started_at NULL rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state, dispatch_attempt_started_at
                ) VALUES ($1, 2, 'inst_alpha_001', 'dispatched_pending', NULL);
            `, [testRequestId]);
        }, "chk_started_at_consistency", "chk_started_at_consistency rejects 'dispatched_pending' with dispatch_attempt_started_at NULL");

        // chk_terminal_state_resolution_atomic: partial settlement rejected (settled_at set, resolved_at NULL)
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state,
                    dispatch_attempt_started_at, settled_at, resolved_at, provider_outcome_state
                ) VALUES (
                    $1, 2, 'inst_alpha_001', 'transport_settled',
                    NOW(), NOW(), NULL, 'succeeded_complete'
                );
            `, [testRequestId]);
        }, "chk_terminal_state_resolution_atomic", "chk_terminal_state_resolution_atomic rejects transport_settled with resolved_at NULL");

        // chk_terminal_state_resolution_atomic: prepared with non-NULL outcome rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state,
                    provider_outcome_state
                ) VALUES (
                    $1, 2, 'inst_alpha_001', 'prepared', 'succeeded_complete'
                );
            `, [testRequestId]);
        }, "chk_terminal_state_resolution_atomic", "chk_terminal_state_resolution_atomic rejects 'prepared' with non-NULL outcome");

        // chk_hold_quarantine_integrity: succeeded_complete with quarantine hold rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state,
                    dispatch_attempt_started_at, settled_at, resolved_at, provider_outcome_state,
                    quarantined_until, hold_reason
                ) VALUES (
                    $1, 2, 'inst_alpha_001', 'transport_settled',
                    NOW(), NOW(), NOW(), 'succeeded_complete',
                    NOW() + interval '60 seconds', 'uncertain_transport_recovery_hold'
                );
            `, [testRequestId]);
        }, "chk_hold_quarantine_integrity", "chk_hold_quarantine_integrity rejects succeeded_complete with quarantine hold");

        // chk_hold_quarantine_integrity: failed_non_transmission with quarantine hold rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state,
                    dispatch_attempt_started_at, settled_at, resolved_at, provider_outcome_state,
                    quarantined_until, hold_reason
                ) VALUES (
                    $1, 2, 'inst_alpha_001', 'transport_settled',
                    NOW(), NOW(), NOW(), 'failed_non_transmission',
                    NOW() + interval '60 seconds', 'uncertain_transport_recovery_hold'
                );
            `, [testRequestId]);
        }, "chk_hold_quarantine_integrity", "chk_hold_quarantine_integrity rejects failed_non_transmission with quarantine hold");

        // chk_hold_quarantine_integrity: failed_uncertain_transport without quarantine hold rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state,
                    dispatch_attempt_started_at, settled_at, resolved_at, provider_outcome_state,
                    quarantined_until, hold_reason
                ) VALUES (
                    $1, 2, 'inst_alpha_001', 'transport_settled',
                    NOW(), NOW(), NOW(), 'failed_uncertain_transport',
                    NULL, NULL
                );
            `, [testRequestId]);
        }, "chk_hold_quarantine_integrity", "chk_hold_quarantine_integrity rejects failed_uncertain_transport without quarantine hold");

        // chk_quarantine_consistency: prepared attempt with quarantine hold rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state,
                    quarantined_until, hold_reason
                ) VALUES (
                    $1, 2, 'inst_alpha_001', 'prepared',
                    NOW() + interval '60 seconds', 'uncertain_transport_recovery_hold'
                );
            `, [testRequestId]);
        }, "chk_quarantine_consistency", "chk_quarantine_consistency rejects 'prepared' attempt with quarantine hold");

        // Case 2: Valid 'dispatched_pending' (Case B in flight)
        await testPool.query(`
            INSERT INTO ai_dispatch_attempts (
                usage_request_id, attempt_sequence, instance_id, attempt_state,
                dispatch_attempt_started_at
            ) VALUES (
                $1, 2, 'inst_alpha_001', 'dispatched_pending', NOW()
            );
        `, [testRequestId]);
        assert(true, "Valid 'dispatched_pending' attempt inserted with started_at NOT NULL");

        // Case 3: Valid 'transport_settled' + 'succeeded_complete'
        await testPool.query(`
            INSERT INTO ai_dispatch_attempts (
                usage_request_id, attempt_sequence, instance_id, attempt_state,
                dispatch_attempt_started_at, settled_at, resolved_at, provider_outcome_state
            ) VALUES (
                $1, 3, 'inst_alpha_001', 'transport_settled',
                NOW(), NOW(), NOW(), 'succeeded_complete'
            );
        `, [testRequestId]);
        assert(true, "Valid 'transport_settled' + 'succeeded_complete' inserted without quarantine");

        // Case 4: Valid 'transport_settled' + 'failed_non_transmission'
        await testPool.query(`
            INSERT INTO ai_dispatch_attempts (
                usage_request_id, attempt_sequence, instance_id, attempt_state,
                dispatch_attempt_started_at, settled_at, resolved_at, provider_outcome_state
            ) VALUES (
                $1, 4, 'inst_alpha_001', 'transport_settled',
                NOW(), NOW(), NOW(), 'failed_non_transmission'
            );
        `, [testRequestId]);
        assert(true, "Valid 'transport_settled' + 'failed_non_transmission' inserted without quarantine");

        // Case 5: Valid 'transport_settled' + 'failed_uncertain_transport' + quarantine
        await testPool.query(`
            INSERT INTO ai_dispatch_attempts (
                usage_request_id, attempt_sequence, instance_id, attempt_state,
                dispatch_attempt_started_at, settled_at, resolved_at, provider_outcome_state,
                quarantined_until, hold_reason
            ) VALUES (
                $1, 5, 'inst_alpha_001', 'transport_settled',
                NOW(), NOW(), NOW(), 'failed_uncertain_transport',
                NOW() + interval '60 seconds', 'uncertain_transport_recovery_hold'
            );
        `, [testRequestId]);
        assert(true, "Valid 'transport_settled' + 'failed_uncertain_transport' inserted with 60s quarantine hold");

        // Unique sequence per request: duplicate sequence 1 rejected
        await assertThrows(async () => {
            await testPool.query(`
                INSERT INTO ai_dispatch_attempts (
                    usage_request_id, attempt_sequence, instance_id, attempt_state
                ) VALUES ($1, 1, 'inst_alpha_001', 'prepared');
            `, [testRequestId]);
        }, "uq_attempts_request_sequence", "uq_attempts_request_sequence rejects duplicate sequence number for same request");

        // ---------------------------------------------------------------------
        // Step 6: Foreign Key Invariants & ON DELETE RESTRICT
        // ---------------------------------------------------------------------
        console.log("\n--- Step 6: Foreign Key Invariants & ON DELETE RESTRICT Verification ---");

        // Attempt to delete parent request when child attempts exist: MUST BE REJECTED
        await assertThrows(async () => {
            await testPool.query("DELETE FROM ai_usage_requests WHERE id = $1;", [testRequestId]);
        }, "fk_attempts_request_id", "ON DELETE RESTRICT on fk_attempts_request_id prevents deleting parent request");

        // Attempt to delete user when usage request exists: MUST BE REJECTED
        await assertThrows(async () => {
            await testPool.query("DELETE FROM users WHERE id = $1;", [testUserId]);
        }, "fk_usage_requests_user", "ON DELETE RESTRICT on fk_usage_requests_user prevents deleting parent user");

        // ---------------------------------------------------------------------
        // Step 7: Rollback Verification (DOWN)
        // ---------------------------------------------------------------------
        console.log("\n--- Step 7: Executing Rollback Migration (ai_admission_and_dispatch_rollback.sql) ---");
        const rollbackSqlPath = path.join(__dirname, "../models/schema/ai_admission_and_dispatch_rollback.sql");
        const rollbackSql = fs.readFileSync(rollbackSqlPath, "utf8");
        await testPool.query(rollbackSql);
        assert(true, "Rollback SQL executed cleanly without error");

        // Verify all 3 tables are gone
        const postRollbackTables = await testPool.query(`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' 
              AND table_name IN ('ai_admission_instance_lease', 'ai_usage_requests', 'ai_dispatch_attempts');
        `);
        assert(postRollbackTables.rows.length === 0, "Post-rollback table check: all 3 tables confirmed completely dropped");

        // Verify pre-existing users table is intact
        const usersCheck = await testPool.query("SELECT COUNT(*) as count FROM users;");
        assert(parseInt(usersCheck.rows[0].count) === 1, "Pre-existing 'users' table remains 100% intact with data preserved");

        // ---------------------------------------------------------------------
        // Step 8: Reapplication Verification (UP again)
        // ---------------------------------------------------------------------
        console.log("\n--- Step 8: Reapplying Forward Migration (Idempotent Roundtrip) ---");
        await testPool.query(forwardSql);
        const recheckTables = await testPool.query(`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' 
              AND table_name IN ('ai_admission_instance_lease', 'ai_usage_requests', 'ai_dispatch_attempts')
            ORDER BY table_name;
        `);
        assert(recheckTables.rows.length === 3, `Reapplication successful: all 3 tables restored (${recheckTables.rows.map(r => r.table_name).join(", ")})`);

        // Verify constraints re-created
        const recheckConstraints = await testPool.query(`
            SELECT conname 
            FROM pg_constraint c
            JOIN pg_namespace n ON n.oid = c.connamespace
            WHERE n.nspname = 'public' AND c.contype = 'c';
        `);
        const recheckNames = recheckConstraints.rows.map(r => r.conname);
        const recheckAllPresent = expected13Constraints.every(c => recheckNames.includes(c));
        assert(recheckAllPresent, "Reapplication verified: all 13 CHECK constraints successfully restored");

        // Verify redundant index remains absent on reapplication
        const recheckIdxRes = await testPool.query(`
            SELECT indexname 
            FROM pg_indexes 
            WHERE schemaname = 'public' AND tablename = 'ai_dispatch_attempts';
        `);
        const recheckIdxNames = recheckIdxRes.rows.map(r => r.indexname);
        assert(!recheckIdxNames.includes('idx_attempts_request_lookup'), "Reapplication verified: redundant index 'idx_attempts_request_lookup' remains absent");

    } finally {
        await testPool.end();

        // ---------------------------------------------------------------------
        // Step 9: Cleanup Disposable Test Database
        // ---------------------------------------------------------------------
        console.log(`\n--- Step 9: Tearing Down Disposable Database (${testDbName}) ---`);
        const cleanupPool = new Pool({ connectionString: defaultUrl, ssl: false });
        // Terminate any remaining connections to test DB
        await cleanupPool.query(`
            SELECT pg_terminate_backend(pid) 
            FROM pg_stat_activity 
            WHERE datname = $1 AND pid <> pg_backend_pid();
        `, [testDbName]);
        await cleanupPool.query(`DROP DATABASE "${testDbName}";`);
        console.log(`  [PASS] Disposable database '${testDbName}' dropped cleanly.`);
        await cleanupPool.end();
    }

    console.log("\n===============================================================================");
    console.log(`   UNIT 1 DATABASE VERIFICATION COMPLETE: ${passed} PASSED, ${failed} FAILED   `);
    console.log("===============================================================================\n");

    if (failed > 0) {
        process.exitCode = 1;
    }
}

if (require.main === module) {
    runUnit1Verification().catch(err => {
        console.error("FATAL SUITE ERROR:", err);
        process.exitCode = 1;
    });
}

module.exports = { runUnit1Verification };
