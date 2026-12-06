const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const { describe, test, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");

const {
    LeaseFencingEngine,
    LeaseFencedError,
    LeaseContestedError,
    ENGINE_STATES,
    lockLeaseForAdmission
} = require("../../src/services/ai/LeaseFencingEngine");

const {
    ensureSingletonRow,
    getLease,
    acquireLeaseCas
} = require("../../src/models/files/ai/aiAdmissionLease.model");

const { withTransaction } = require("../../src/models/files/ai");

describe("Phase 1.5 — Unit 4: Lease Fencing Engine Integration Suite", () => {
    let adminPool;
    let testPool;
    let testDbName;
    const activeEngines = [];

    before(async () => {
        const defaultUrl = process.env.DATABASE_URL;
        if (!defaultUrl) {
            throw new Error("DATABASE_URL not defined in Backend/.env");
        }

        adminPool = new Pool({ connectionString: defaultUrl, ssl: false });
        testDbName = `evolexa_unit4_test_${Date.now()}`;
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

        // Apply Unit 1 DDL
        const ddlPath = path.join(__dirname, "../../src/models/schema/ai_admission_and_dispatch.sql");
        const ddl = fs.readFileSync(ddlPath, "utf8");
        await testPool.query(ddl);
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

    // Helper to track engines for automatic cleanup
    const createEngine = (options = {}) => {
        const engine = new LeaseFencingEngine({
            pool: testPool,
            leaseTtlSeconds: 45,
            cadenceSeconds: 10,
            ...options
        });
        activeEngines.push(engine);
        return engine;
    };

    // Helper to reset the singleton lease to released state while satisfying all check constraints
    const resetLeaseToReleased = async () => {
        await testPool.query(`
            UPDATE ai_admission_instance_lease 
            SET lease_state = 'released',
                released_at = NOW(),
                acquired_at = NOW(),
                last_heartbeat_at = NOW(),
                lease_expires_at = NOW(),
                draining_started_at = NULL
            WHERE lease_name = 'admission_coordinator';
        `);
    };

    // Helper to expire the active lease while satisfying chk_lease_timestamps_ordering
    const expireActiveLease = async () => {
        await testPool.query(`
            UPDATE ai_admission_instance_lease 
            SET acquired_at = NOW() - interval '60 seconds',
                last_heartbeat_at = NOW() - interval '50 seconds',
                lease_expires_at = NOW() - interval '5 seconds'
            WHERE lease_name = 'admission_coordinator';
        `);
    };

    // -------------------------------------------------------------------------
    // 1. Singleton Initialization & Idempotency
    // -------------------------------------------------------------------------
    describe("1. Singleton Initialization & Idempotency", () => {
        test("initialize idempotently bootstraps singleton lease row", async () => {
            const engine = createEngine({ instanceId: "inst_init_01" });
            const snapshot = await engine.initialize();
            assert.ok(snapshot);
            assert.equal(snapshot.lease_name, "admission_coordinator");
            assert.equal(snapshot.lease_state, "released");
            assert.equal(engine.state, ENGINE_STATES.STANDBY);

            // Re-initialization from another instance is completely idempotent
            const engine2 = createEngine({ instanceId: "inst_init_02" });
            const snapshot2 = await engine2.initialize();
            assert.ok(snapshot2);
            assert.equal(snapshot2.lease_name, "admission_coordinator");
            assert.equal(engine2.state, ENGINE_STATES.STANDBY);
        });

        test("concurrent multi-node initialization executes without conflict", async () => {
            const engines = [
                createEngine({ instanceId: "inst_concurrent_init_1" }),
                createEngine({ instanceId: "inst_concurrent_init_2" }),
                createEngine({ instanceId: "inst_concurrent_init_3" })
            ];

            const results = await Promise.all(engines.map((e) => e.initialize()));
            assert.equal(results.length, 3);
            for (const r of results) {
                assert.ok(r);
                assert.equal(r.lease_name, "admission_coordinator");
            }
        });
    });

    // -------------------------------------------------------------------------
    // 2. Lease Acquisition & Contention
    // -------------------------------------------------------------------------
    describe("2. Lease Acquisition & Contention", () => {
        test("clean acquisition claims released lease and sets ACTIVE_COORDINATOR", async () => {
            const engine = createEngine({ instanceId: "inst_acq_01" });
            await engine.initialize();

            const won = await engine.tryAcquireLease({ autoStartHeartbeat: false });
            assert.equal(won, true);
            assert.equal(engine.state, ENGINE_STATES.ACTIVE_COORDINATOR);
            assert.ok(engine.currentEpoch >= 1);
            assert.ok(engine.lastConfirmedExpiresAt instanceof Date);
            assert.ok(engine.lastConfirmedExpiresAt.getTime() > Date.now());
            assert.ok(engine.monotonicBaseTimestamp !== null);
            assert.ok(engine.monotonicAuthorityDeadline !== null);

            const status = await engine.getStatus();
            assert.equal(status.state, ENGINE_STATES.ACTIVE_COORDINATOR);
            assert.equal(status.dbLease.instance_id, "inst_acq_01");
            assert.equal(status.dbLease.lease_state, "active");
        });

        test("simultaneous acquisition contention allows exactly one winner", async () => {
            await resetLeaseToReleased();

            const engineA = createEngine({ instanceId: "inst_contend_A" });
            const engineB = createEngine({ instanceId: "inst_contend_B" });
            const engineC = createEngine({ instanceId: "inst_contend_C" });

            await Promise.all([engineA.initialize(), engineB.initialize(), engineC.initialize()]);

            const outcomes = await Promise.all([
                engineA.tryAcquireLease({ autoStartHeartbeat: false }),
                engineB.tryAcquireLease({ autoStartHeartbeat: false }),
                engineC.tryAcquireLease({ autoStartHeartbeat: false })
            ]);

            const wins = outcomes.filter((res) => res === true);
            const losses = outcomes.filter((res) => res === false);

            assert.equal(wins.length, 1, "Exactly one node must claim the contested lease");
            assert.equal(losses.length, 2, "All other contenders must receive false");

            const winner = [engineA, engineB, engineC].find((e) => e.state === ENGINE_STATES.ACTIVE_COORDINATOR);
            assert.ok(winner);
        });

        test("repeated acquisition by same owner while active returns false", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_repeat_acq" });
            await engine.initialize();

            const won = await engine.tryAcquireLease({ autoStartHeartbeat: false });
            assert.equal(won, true);

            // Repeated acquisition attempt
            const repeated = await engine.tryAcquireLease({ autoStartHeartbeat: false });
            assert.equal(repeated, false, "Repeated acquisition while active must return false");
            assert.equal(engine.state, ENGINE_STATES.ACTIVE_COORDINATOR);
        });

        test("database error during acquisition rejects cleanly, leaves node in STANDBY, and does not assume ownership", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_acq_timeout" });
            await engine.initialize();

            const failingPool = {
                query: async () => {
                    throw new Error("ETIMEDOUT: Database connection timed out during acquisition");
                }
            };
            engine._pool = failingPool;

            await assert.rejects(
                async () => {
                    await engine.tryAcquireLease({ autoStartHeartbeat: false });
                },
                (err) => {
                    assert.match(err.message, /ETIMEDOUT/);
                    return true;
                }
            );

            assert.equal(engine.state, ENGINE_STATES.STANDBY);
            assert.equal(engine.currentEpoch, null);
            assert.equal(engine.monotonicBaseTimestamp, null);
            assert.throws(
                () => {
                    engine.assertActiveCoordinator();
                },
                (err) => {
                    assert.ok(err instanceof LeaseFencedError);
                    return true;
                }
            );
        });
    });

    // -------------------------------------------------------------------------
    // 3. Heartbeat Renewal & Serialization
    // -------------------------------------------------------------------------
    describe("3. Heartbeat Renewal & Serialization", () => {
        test("current owner heartbeat renewal extends lease_expires_at and updates monotonic deadline", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_hb_owner" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });
            const initialExpiry = engine.lastConfirmedExpiresAt;
            const initialMonoBaseline = engine.monotonicBaseTimestamp;

            // Wait a moment so monotonic and wall clock advance
            await new Promise((resolve) => setTimeout(resolve, 50));

            const renewed = await engine.renewHeartbeat();
            assert.equal(renewed, true);
            assert.ok(engine.lastConfirmedExpiresAt.getTime() >= initialExpiry.getTime());
            assert.ok(engine.monotonicBaseTimestamp >= initialMonoBaseline);

            const dbRow = await getLease(testPool);
            assert.equal(dbRow.instance_id, "inst_hb_owner");
            assert.equal(dbRow.lease_state, "active");
        });

        test("heartbeat serialization prevents overlapping execution", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_hb_serial" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Simulate overlapping tick by setting _isTicking
            engine._isTicking = true;
            const overlapped = await engine.renewHeartbeat();
            assert.equal(overlapped, false, "Concurrent renewal when _isTicking is true must return false immediately");
            engine._isTicking = false;
        });

        test("renewHeartbeat on inactive or standby node returns false", async () => {
            const engine = createEngine({ instanceId: "inst_hb_standby" });
            await engine.initialize();
            assert.equal(engine.state, ENGINE_STATES.STANDBY);

            const renewed = await engine.renewHeartbeat();
            assert.equal(renewed, false);
        });
    });

    // -------------------------------------------------------------------------
    // 4. Stale-Owner Fencing & Expiration
    // -------------------------------------------------------------------------
    describe("4. Stale-Owner Fencing & Expiration", () => {
        test("stale-owner renewal is rejected when newer epoch exists in database", async () => {
            await resetLeaseToReleased();
            const engineA = createEngine({ instanceId: "inst_stale_A" });
            const engineB = createEngine({ instanceId: "inst_stale_B" });

            await engineA.initialize();
            await engineA.tryAcquireLease({ autoStartHeartbeat: false });
            const epochA = engineA.currentEpoch;
            assert.equal(engineA.state, ENGINE_STATES.ACTIVE_COORDINATOR);

            // Simulate lease expiration in DB
            await expireActiveLease();

            // Node B acquires at epoch E+1
            const wonB = await engineB.tryAcquireLease({ autoStartHeartbeat: false });
            assert.equal(wonB, true);
            assert.equal(engineB.currentEpoch, epochA + 1);

            // Stale Node A wakes up and attempts to renew at epoch E
            const renewedA = await engineA.renewHeartbeat();
            assert.equal(renewedA, false, "Stale owner renewal must return false");
            assert.equal(engineA.state, ENGINE_STATES.FENCED_OUT, "Stale owner must transition to FENCED_OUT");

            // Verify Node B remains undisturbed active owner in DB
            const dbRow = await getLease(testPool);
            assert.equal(dbRow.instance_id, "inst_stale_B");
            assert.equal(Number(dbRow.lease_epoch), engineB.currentEpoch);
            assert.equal(dbRow.lease_state, "active");
        });

        test("renewal on expired lease is rejected and fails closed", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_expired_renew" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Expire lease in DB
            await expireActiveLease();

            const renewed = await engine.renewHeartbeat();
            assert.equal(renewed, false);
            assert.equal(engine.state, ENGINE_STATES.FENCED_OUT);
        });

        test("reacquisition succeeds after expiration with incremented epoch", async () => {
            const engineB = createEngine({ instanceId: "inst_reacquire_B" });
            await engineB.initialize();

            // Ensure DB lease is expired
            await expireActiveLease();
            const prevRow = await getLease(testPool);
            const prevEpoch = Number(prevRow.lease_epoch);

            const won = await engineB.tryAcquireLease({ autoStartHeartbeat: false });
            assert.equal(won, true);
            assert.equal(engineB.state, ENGINE_STATES.ACTIVE_COORDINATOR);
            assert.equal(engineB.currentEpoch, prevEpoch + 1);
        });
    });

    // -------------------------------------------------------------------------
    // 5. Draining, Clean Release & Timestamp Cleanup
    // -------------------------------------------------------------------------
    describe("5. Draining, Clean Release & Timestamp Cleanup", () => {
        test("drain transitions unexpired active lease to draining with timestamp", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_drain_01" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: true });

            const drained = await engine.drain();
            assert.equal(drained, true);
            assert.equal(engine.state, ENGINE_STATES.DRAINING);
            assert.equal(engine._heartbeatTimer, null, "Heartbeat loop must stop when draining");

            const dbRow = await getLease(testPool);
            assert.equal(dbRow.lease_state, "draining");
            assert.ok(dbRow.draining_started_at);

            // Repeated drain call is idempotent
            const drainedAgain = await engine.drain();
            assert.equal(drainedAgain, true);
        });

        test("stale-owner drain attempt throws LeaseFencedError and leaves DB unchanged", async () => {
            await resetLeaseToReleased();
            const engineA = createEngine({ instanceId: "inst_drain_stale_A" });
            const engineB = createEngine({ instanceId: "inst_drain_active_B" });

            await engineA.initialize();
            await engineA.tryAcquireLease({ autoStartHeartbeat: false });

            // Expire and let B claim
            await expireActiveLease();
            await engineB.tryAcquireLease({ autoStartHeartbeat: false });

            // Stale engine A tries to drain
            await assert.rejects(
                async () => {
                    await engineA.drain();
                },
                (err) => {
                    assert.ok(err instanceof LeaseFencedError);
                    return true;
                }
            );

            assert.equal(engineA.state, ENGINE_STATES.FENCED_OUT);

            // DB remains in active state under Node B
            const dbRow = await getLease(testPool);
            assert.equal(dbRow.instance_id, "inst_drain_active_B");
            assert.equal(dbRow.lease_state, "active");
        });

        test("clean release sets released state, collapses expires_at, and resets draining_started_at", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_release_clean" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: true });
            await engine.drain();

            const released = await engine.release();
            assert.equal(released, true);
            assert.equal(engine.state, ENGINE_STATES.RELEASED);
            assert.equal(engine.currentEpoch, null);
            assert.equal(engine.monotonicBaseTimestamp, null);
            assert.equal(engine.monotonicAuthorityDeadline, null);

            const dbRow = await getLease(testPool);
            assert.equal(dbRow.lease_state, "released");
            assert.ok(dbRow.released_at);
            assert.equal(dbRow.draining_started_at, null, "draining_started_at must be reset to NULL on release");
            assert.ok(new Date(dbRow.lease_expires_at).getTime() <= Date.now() + 500);
        });

        test("stale-owner release returns false and does not affect newer owner", async () => {
            await resetLeaseToReleased();
            const engineA = createEngine({ instanceId: "inst_rel_stale_A" });
            const engineB = createEngine({ instanceId: "inst_rel_active_B" });

            await engineA.initialize();
            await engineA.tryAcquireLease({ autoStartHeartbeat: false });

            // Expire and let B claim
            await expireActiveLease();
            await engineB.tryAcquireLease({ autoStartHeartbeat: false });

            // Stale engine A calls release()
            const releasedA = await engineA.release();
            assert.equal(releasedA, false, "Stale release must return false");
            assert.equal(engineA.state, ENGINE_STATES.RELEASED);

            // DB remains cleanly owned by Node B
            const dbRow = await getLease(testPool);
            assert.equal(dbRow.instance_id, "inst_rel_active_B");
            assert.equal(dbRow.lease_state, "active");
        });
    });

    // -------------------------------------------------------------------------
    // 6. Monotonic Authority Assertions & Clock Skew Resilience
    // -------------------------------------------------------------------------
    describe("6. Monotonic Authority Assertions & Clock Skew Resilience", () => {
        test("assertActiveCoordinator passes when engine is active and unexpired", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_assert_valid" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            const authority = engine.assertActiveCoordinator(5000);
            assert.ok(authority);
            assert.equal(authority.instanceId, "inst_assert_valid");
            assert.equal(authority.epoch, engine.currentEpoch);
            assert.ok(authority.expiresAt instanceof Date);
            assert.ok(typeof authority.monotonicDeadline === "number");
        });

        test("assertActiveCoordinator throws LeaseFencedError when not in ACTIVE_COORDINATOR state", async () => {
            const engine = createEngine({ instanceId: "inst_assert_inactive" });
            await engine.initialize();
            assert.equal(engine.state, ENGINE_STATES.STANDBY);

            assert.throws(
                () => {
                    engine.assertActiveCoordinator(5000);
                },
                (err) => {
                    assert.ok(err instanceof LeaseFencedError);
                    assert.equal(err.code, "AI_LEASE_FENCED");
                    assert.equal(err.statusCode, 409);
                    return true;
                }
            );
        });

        test("assertActiveCoordinator throws LeaseFencedError when approaching safety margin deadline under monotonic clock", async () => {
            await resetLeaseToReleased();
            let fakeMono = 100000;
            const engine = createEngine({
                instanceId: "inst_assert_margin",
                leaseTtlSeconds: 45,
                monotonicClock: () => fakeMono
            });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Baseline t0 is 100000. With TTL 45s and safetyBuffer 5s, deadline is 100000 + 40000 = 140000.
            // Advance monotonic clock past deadline (e.g. 141000)
            fakeMono += 41000;

            assert.throws(
                () => {
                    engine.assertActiveCoordinator(5000);
                },
                (err) => {
                    assert.ok(err instanceof LeaseFencedError);
                    return true;
                }
            );

            assert.equal(engine.state, ENGINE_STATES.FENCED_OUT, "Approaching deadline without renewal must fail closed");
        });

        test("application wall-clock jumping forward does not invalidate monotonic authority", async () => {
            await resetLeaseToReleased();
            let fakeMono = 200000;
            const engine = createEngine({
                instanceId: "inst_wall_forward",
                monotonicClock: () => fakeMono
            });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Simulate wall-clock jumping forward by 10 hours
            const originalDateNow = Date.now;
            try {
                Date.now = () => originalDateNow() + 10 * 3600 * 1000;
                // Monotonic time only advanced by 500ms
                fakeMono += 500;

                const authority = engine.assertActiveCoordinator(5000);
                assert.ok(authority);
                assert.equal(authority.instanceId, "inst_wall_forward");
            } finally {
                Date.now = originalDateNow;
            }
        });

        test("application wall-clock stepping backward does not prolong expired monotonic authority", async () => {
            await resetLeaseToReleased();
            let fakeMono = 300000;
            const engine = createEngine({
                instanceId: "inst_wall_backward",
                leaseTtlSeconds: 45,
                monotonicClock: () => fakeMono
            });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Simulate wall-clock stepping backward by 2 hours (e.g. NTP step)
            const originalDateNow = Date.now;
            try {
                Date.now = () => originalDateNow() - 2 * 3600 * 1000;
                // But monotonic time advanced by 46 seconds (> 45s TTL)
                fakeMono += 46000;

                assert.throws(
                    () => {
                        engine.assertActiveCoordinator(5000);
                    },
                    (err) => {
                        assert.ok(err instanceof LeaseFencedError);
                        return true;
                    }
                );
                assert.equal(engine.state, ENGINE_STATES.FENCED_OUT);
            } finally {
                Date.now = originalDateNow;
            }
        });
    });

    // -------------------------------------------------------------------------
    // 7. Latency Consumption & Ambiguous Database Failures
    // -------------------------------------------------------------------------
    describe("7. Latency Consumption & Ambiguous Database Failures", () => {
        test("slow acquisition query latency exceeding conservative deadline fails closed", async () => {
            await resetLeaseToReleased();
            let fakeMono = 400000;
            const engine = createEngine({
                instanceId: "inst_slow_acq",
                leaseTtlSeconds: 45,
                monotonicClock: () => fakeMono
            });
            await engine.initialize();

            // Simulate 42 seconds of round-trip network/DB latency
            const realQuery = testPool.query.bind(testPool);
            const slowPool = {
                query: async (...args) => {
                    fakeMono += 42000;
                    return realQuery(...args);
                }
            };
            engine._pool = slowPool;

            // With TTL 45s and safety buffer 5s, deadline is t0 + 40,000ms.
            // Since query returns at t0 + 42,000ms, conservative deadline has elapsed!
            const acquired = await engine.tryAcquireLease({ autoStartHeartbeat: false, safetyBufferMs: 5000 });
            assert.equal(acquired, false, "Slow acquisition must fail closed and return false");
            assert.equal(engine.state, ENGINE_STATES.FENCED_OUT, "Slow acquisition must transition to FENCED_OUT");

            assert.throws(
                () => {
                    engine.assertActiveCoordinator(5000);
                },
                (err) => {
                    assert.ok(err instanceof LeaseFencedError);
                    return true;
                }
            );
        });

        test("slow renewal query latency exceeding conservative deadline fails closed", async () => {
            await resetLeaseToReleased();
            let fakeMono = 500000;
            const engine = createEngine({
                instanceId: "inst_slow_renew",
                leaseTtlSeconds: 45,
                monotonicClock: () => fakeMono
            });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });
            assert.equal(engine.state, ENGINE_STATES.ACTIVE_COORDINATOR);

            // Simulate renewal query taking 42,000ms
            const realQuery = testPool.query.bind(testPool);
            const slowPool = {
                query: async (...args) => {
                    fakeMono += 42000;
                    return realQuery(...args);
                }
            };
            engine._pool = slowPool;

            const renewed = await engine.renewHeartbeat(5000);
            assert.equal(renewed, false, "Slow renewal must return false");
            assert.equal(engine.state, ENGINE_STATES.FENCED_OUT, "Slow renewal must transition to FENCED_OUT");
        });

        test("ambiguous database error during renewal retains ownership while within safety margin", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_ambiguous_ok" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Create a mock pool that rejects queries with a simulated network timeout
            const failingPool = {
                query: async () => {
                    throw new Error("ETIMEDOUT: Connection timed out");
                }
            };
            engine._pool = failingPool;

            // Attempt heartbeat renewal with failing pool
            await assert.rejects(
                async () => {
                    await engine.renewHeartbeat(5000);
                },
                (err) => {
                    assert.match(err.message, /ETIMEDOUT/);
                    return true;
                }
            );

            // Because the lease has ~45s remaining, well before safety margin (5s), it does NOT immediately fence out
            assert.equal(engine.state, ENGINE_STATES.ACTIVE_COORDINATOR);
            assert.ok(engine.lastHeartbeatError);
            assert.match(engine.lastHeartbeatError.message, /ETIMEDOUT/);

            // Restore pool
            engine._pool = testPool;
        });

        test("ambiguous database error when lease deadline is near safety margin fails closed to FENCED_OUT", async () => {
            await resetLeaseToReleased();
            let fakeMono = 600000;
            const engine = createEngine({
                instanceId: "inst_ambiguous_fence",
                leaseTtlSeconds: 45,
                monotonicClock: () => fakeMono
            });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Advance monotonic time past conservative deadline (t0 + 41s > t0 + 40s)
            fakeMono += 41000;

            const failingPool = {
                query: async () => {
                    throw new Error("ECONNRESET: Connection reset by peer");
                }
            };
            engine._pool = failingPool;

            await assert.rejects(
                async () => {
                    await engine.renewHeartbeat(5000);
                },
                (err) => {
                    assert.match(err.message, /ECONNRESET/);
                    return true;
                }
            );

            // Since deadline elapsed under monotonic clock, engine must immediately fail closed
            assert.equal(engine.state, ENGINE_STATES.FENCED_OUT);
            engine._pool = testPool;
        });
    });

    // -------------------------------------------------------------------------
    // 8. Lifecycle Concurrency: Concurrent Release & Renewal
    // -------------------------------------------------------------------------
    describe("8. Lifecycle Concurrency", () => {
        test("concurrent release and renewal settles cleanly without unhandled rejection", async () => {
            await resetLeaseToReleased();
            const engine = createEngine({ instanceId: "inst_conc_rel_renew" });
            await engine.initialize();
            await engine.tryAcquireLease({ autoStartHeartbeat: false });

            // Execute release and renewal concurrently
            const [relResult, renewResult] = await Promise.all([
                engine.release(),
                engine.renewHeartbeat()
            ]);

            assert.equal(engine.state, ENGINE_STATES.RELEASED);
            assert.ok(typeof relResult === "boolean");
            assert.ok(typeof renewResult === "boolean");

            const dbRow = await getLease(testPool);
            assert.equal(dbRow.lease_state, "released");
        });
    });

    // -------------------------------------------------------------------------
    // 9. Level 1 Lock Helper Integration & Transaction Rollback
    // -------------------------------------------------------------------------
    describe("9. Level 1 Lock Helper Integration & Transaction Rollback", () => {
        test("lockLeaseForAdmission locks row in transaction without error", async () => {
            await withTransaction(async (client) => {
                const row = await lockLeaseForAdmission(client);
                assert.ok(row);
                assert.equal(row.lease_name, "admission_coordinator");
            }, testPool);
        });

        test("lockLeaseForAdmission throws TypeError when non-transactional client is passed", async () => {
            await assert.rejects(
                async () => {
                    await lockLeaseForAdmission(null);
                },
                (err) => {
                    assert.ok(err instanceof TypeError);
                    return true;
                }
            );
        });

        test("transaction failure inside withTransaction releases Level 1 lock cleanly", async () => {
            await resetLeaseToReleased();

            // Transaction 1 locks row and rolls back on error
            await assert.rejects(
                async () => {
                    await withTransaction(async (client) => {
                        const row = await lockLeaseForAdmission(client);
                        assert.ok(row);
                        throw new Error("Simulated admission transaction failure");
                    }, testPool);
                },
                (err) => {
                    assert.match(err.message, /Simulated admission transaction failure/);
                    return true;
                }
            );

            // Transaction 2 immediately acquires the same Level 1 lock without deadlock or hang
            const result2 = await withTransaction(async (client) => {
                const row = await lockLeaseForAdmission(client);
                return row;
            }, testPool);

            assert.ok(result2);
            assert.equal(result2.lease_name, "admission_coordinator");
        });
    });

    // -------------------------------------------------------------------------
    // 10. Timer Loop Lifecycle & Observability
    // -------------------------------------------------------------------------
    describe("10. Timer Loop Lifecycle & Observability", () => {
        test("startHeartbeatLoop and stopHeartbeatLoop manage interval timer cleanly", () => {
            const engine = createEngine({ instanceId: "inst_timer_test", cadenceSeconds: 1 });
            engine.state = ENGINE_STATES.ACTIVE_COORDINATOR;

            engine.startHeartbeatLoop();
            assert.ok(engine._heartbeatTimer);

            // Starting again is idempotent
            engine.startHeartbeatLoop();
            assert.ok(engine._heartbeatTimer);

            engine.stopHeartbeatLoop();
            assert.equal(engine._heartbeatTimer, null);
        });

        test("getStatus returns complete diagnostic descriptor including monotonic remaining ms", async () => {
            const engine = createEngine({ instanceId: "inst_status_test" });
            await engine.initialize();
            const status = await engine.getStatus();

            assert.equal(status.instanceId, "inst_status_test");
            assert.ok(status.ownerToken);
            assert.equal(status.state, ENGINE_STATES.STANDBY);
            assert.equal(status.isHeartbeatActive, false);
            assert.equal(status.isTicking, false);
            assert.equal(status.monotonicRemainingMs, null);
            assert.ok(status.dbLease);
            assert.equal(status.dbLease.lease_name, "admission_coordinator");
        });
    });
});
