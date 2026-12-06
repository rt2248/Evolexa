const defaultPool = require("../../configs/db");
const {
    SettlementCoordinator,
    defaultCoordinator,
    CRASH_RECOVERY_HOLD_REASON
} = require("./SettlementCoordinator");
const { findDanglingAttempts } = require("../../models/files/ai/aiDispatchAttempt.model");
const { validateIntegerBounds } = require("../../models/files/ai/aiAdmissionLease.model");

/**
 * CrashRecoveryService
 *
 * Reconciles dangling AI dispatch attempts left in non-terminal states
 * ('prepared', 'dispatched_pending') across process termination or machine crash.
 *
 * Reliability Invariants:
 * 1. Startup-only invocation: Executes during application cold start to recover abandoned attempts.
 * 2. Strict classification:
 *    - 'prepared' -> settled as 'failed_non_transmission' (never authorized for dispatch).
 *    - 'dispatched_pending' -> settled as 'failed_uncertain_transport' with PostgreSQL-authoritative
 *      60-second quarantine and reserved hold reason 'CRASH_RECOVERY_UNCERTAIN_TRANSPORT'.
 * 3. Bounded batch execution: Processes candidates in strictly bounded batches (default 50)
 *    to avoid unbounded memory consumption.
 * 4. Terminal record immutability: CAS-miss paths preserve existing terminal outcomes and
 *    never overwrite quarantine timestamps or hold reasons.
 * 5. Isolation: Failure on one candidate does not compromise recovery of subsequent candidates.
 */
class CrashRecoveryService {
    /**
     * @param {object} [options]
     * @param {import('pg').Pool} [options.pool] - Optional database pool override.
     * @param {SettlementCoordinator} [options.coordinator] - Optional coordinator instance override.
     * @param {number} [options.batchSize=50] - Number of candidate attempts to retrieve per batch (1..1000).
     * @param {number} [options.maxIterations=1000] - Circuit breaker limiting maximum batch iterations (1..10000).
     */
    constructor({ pool = null, coordinator = null, batchSize = 50, maxIterations = 1000 } = {}) {
        this._pool = pool || defaultPool;
        this._coordinator = coordinator || (pool ? new SettlementCoordinator({ pool }) : defaultCoordinator);

        if (batchSize === null || batchSize === undefined || typeof batchSize !== "number" || !Number.isInteger(batchSize)) {
            throw new TypeError("batchSize must be an integer.");
        }
        if (batchSize < 1 || batchSize > 1000 || !Number.isFinite(batchSize)) {
            throw new RangeError("batchSize must be a positive integer between 1 and 1000.");
        }
        this._batchSize = batchSize;

        if (maxIterations === null || maxIterations === undefined || typeof maxIterations !== "number" || !Number.isInteger(maxIterations)) {
            throw new TypeError("maxIterations must be an integer.");
        }
        if (maxIterations < 1 || maxIterations > 10000 || !Number.isFinite(maxIterations)) {
            throw new RangeError("maxIterations must be a positive integer between 1 and 10000.");
        }
        this._maxIterations = maxIterations;
    }

    get pool() {
        return this._pool;
    }

    get coordinator() {
        return this._coordinator;
    }

    get batchSize() {
        return this._batchSize;
    }

    /**
     * Executes bounded startup crash recovery, reconciling all dangling non-terminal attempts.
     *
     * @returns {Promise<{
     *   status: "COMPLETED",
     *   totalScanned: number,
     *   recoveredPrepared: number,
     *   recoveredDispatchedPending: number,
     *   alreadySettled: number,
     *   failedAttempts: number,
     *   iterations: number,
     *   batchSize: number,
     *   results: Array<object>
     * }>}
     */
    async recoverDanglingAttempts() {
        let totalScanned = 0;
        let recoveredPrepared = 0;
        let recoveredDispatchedPending = 0;
        let alreadySettled = 0;
        let failedAttempts = 0;
        let iterations = 0;

        let cursor = null;
        const processedAttemptIds = new Set();
        const results = [];

        while (true) {
            iterations++;
            if (iterations > this._maxIterations) {
                throw new Error(
                    `CrashRecoveryService: Maximum recovery iteration limit (${this._maxIterations}) exceeded; aborting to prevent infinite loop.`
                );
            }

            // Retrieve bounded candidate batch ordered chronologically with keyset cursor (Level 3 read)
            const candidates = await findDanglingAttempts(this._pool, {
                limit: this._batchSize,
                cursor
            });

            if (!candidates || candidates.length === 0) {
                break;
            }

            // Filter out candidates already processed in previous iterations of this recovery run
            const unhandledCandidates = candidates.filter((c) => !processedAttemptIds.has(c.id));
            if (unhandledCandidates.length === 0) {
                break;
            }

            for (const candidate of candidates) {
                // Advance pagination cursor past this examined candidate immediately
                cursor = {
                    createdAt: candidate.created_at_cursor || candidate.created_at,
                    id: candidate.id
                };

                // Safeguard against processing any candidate more than once in this invocation
                if (processedAttemptIds.has(candidate.id)) {
                    continue;
                }
                processedAttemptIds.add(candidate.id);
                totalScanned++;

                try {
                    if (candidate.attempt_state === "prepared") {
                        // Prepared attempts never reached network dispatch authorization -> non-transmission
                        const settlement = await this._coordinator.settleNonTransmission(
                            {
                                usageRequestId: candidate.usage_request_id,
                                attemptId: candidate.id,
                                expectedState: "prepared"
                            },
                            this._pool
                        );

                        if (settlement.status === "SETTLED") {
                            recoveredPrepared++;
                        } else if (settlement.status === "IDEMPOTENT_ALREADY_SETTLED") {
                            alreadySettled++;
                        }

                        results.push({
                            attemptId: candidate.id,
                            usageRequestId: candidate.usage_request_id,
                            originalState: "prepared",
                            settlementStatus: settlement.status,
                            providerOutcomeState: settlement.providerOutcomeState,
                            quarantinedUntil: settlement.quarantinedUntil,
                            metadataUpdated: settlement.metadataUpdated,
                            idempotencyClassification: settlement.idempotencyClassification
                        });
                    } else if (candidate.attempt_state === "dispatched_pending") {
                        // Dispatched-pending attempts durably authorized without terminal outcome -> uncertain transport
                        const settlement = await this._coordinator.settleUncertainTransport(
                            {
                                usageRequestId: candidate.usage_request_id,
                                attemptId: candidate.id,
                                useDatabaseRelativeQuarantine: true,
                                holdReason: CRASH_RECOVERY_HOLD_REASON
                            },
                            this._pool
                        );

                        if (settlement.status === "SETTLED") {
                            recoveredDispatchedPending++;
                        } else if (settlement.status === "IDEMPOTENT_ALREADY_SETTLED") {
                            alreadySettled++;
                        }

                        results.push({
                            attemptId: candidate.id,
                            usageRequestId: candidate.usage_request_id,
                            originalState: "dispatched_pending",
                            settlementStatus: settlement.status,
                            providerOutcomeState: settlement.providerOutcomeState,
                            quarantinedUntil: settlement.quarantinedUntil,
                            holdReason: settlement.holdReason,
                            metadataUpdated: settlement.metadataUpdated,
                            idempotencyClassification: settlement.idempotencyClassification
                        });
                    }
                } catch (candidateErr) {
                    failedAttempts++;
                    results.push({
                        attemptId: candidate.id,
                        usageRequestId: candidate.usage_request_id,
                        originalState: candidate.attempt_state,
                        error: candidateErr.message,
                        errorCode: candidateErr.code || null,
                        failed: true
                    });
                }
            }
        }

        return {
            status: "COMPLETED",
            totalScanned,
            recoveredPrepared,
            recoveredDispatchedPending,
            alreadySettled,
            failedAttempts,
            iterations,
            batchSize: this._batchSize,
            results
        };
    }
}

module.exports = {
    CrashRecoveryService,
    CRASH_RECOVERY_HOLD_REASON,
    runStartupRecovery: async (options = {}) => {
        const service = new CrashRecoveryService(options);
        return service.recoverDanglingAttempts();
    }
};
