const defaultPool = require("../../configs/db");
const { withTransaction } = require("../../models/files/ai");
const {
    settleSuccess: modelSettleSuccess,
    settleNonTransmission: modelSettleNonTransmission,
    settleUncertainTransport: modelSettleUncertainTransport,
    getAttemptsByRequestId,
    validateQuarantineTimestamp,
    CRASH_RECOVERY_HOLD_REASON
} = require("../../models/files/ai/aiDispatchAttempt.model");
const { getUsageRequestById } = require("../../models/files/ai/aiUsageRequest.model");
const { validateUuid, validateString } = require("../../models/files/ai/aiAdmissionLease.model");
const { AiError } = require("./contracts/errors/AiError");

/**
 * Base settlement domain error.
 */
class SettlementError extends AiError {
    constructor(message, options = {}) {
        super(message, options);
    }
}

/**
 * Thrown when settlement encounters a conflicting terminal outcome (HTTP 409).
 */
class SettlementConflictError extends SettlementError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_SETTLEMENT_CONFLICT",
            statusCode: 409,
            ...options
        });
    }
}

/**
 * Thrown when an illegal lifecycle transition is requested (HTTP 400).
 */
class SettlementTransitionError extends SettlementError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_SETTLEMENT_INVALID_TRANSITION",
            statusCode: 400,
            ...options
        });
    }
}

/**
 * Thrown when an attempt or parent usage request cannot be found (HTTP 404).
 */
class SettlementNotFoundError extends SettlementError {
    constructor(message, options = {}) {
        super(message, {
            code: "AI_SETTLEMENT_NOT_FOUND",
            statusCode: 404,
            ...options
        });
    }
}

/**
 * SettlementCoordinator
 *
 * Centralized, idempotent, race-safe coordinator for settling AI usage requests
 * and dispatch attempts using the Unit 1 schema and Unit 2 persistence models.
 *
 * Invariant Guarantees:
 * 1. Fast-path settlement executes an atomic CAS update on Level 3 (ai_dispatch_attempts)
 *    filtering by both attempt ID and parent usageRequestId. Zero check-then-update race.
 * 2. Terminal outcomes (transport_settled) and quarantine metadata are immutable.
 * 3. Conflicting settlements are rejected fail-closed (HTTP 409).
 * 4. Late provider responses arriving after cancellation/timeout are suppressed (LATE_RESOLUTION_SUPPRESSED).
 * 5. Deadlock freedom: Fast-path settlement acquires Level 3 only; multi-statement diagnostic
 *    paths acquire Level 2 before Level 3; settlement never acquires Level 1.
 */
class SettlementCoordinator {
    /**
     * @param {object} [options]
     * @param {import('pg').Pool} [options.pool] - Optional database pool override (e.g. test pool).
     */
    constructor({ pool = null } = {}) {
        this._pool = pool || defaultPool;
    }

    get pool() {
        return this._pool;
    }

    /**
     * Formats a standardized settlement result descriptor.
     * @private
     */
    _formatResult(status, attempt, options = {}) {
        return {
            status,
            attemptId: attempt.id,
            usageRequestId: attempt.usage_request_id,
            attemptSequence: attempt.attempt_sequence,
            attemptState: attempt.attempt_state,
            providerOutcomeState: attempt.provider_outcome_state,
            settledAt: attempt.settled_at,
            resolvedAt: attempt.resolved_at,
            quarantinedUntil: attempt.quarantined_until || null,
            holdReason: attempt.hold_reason || null,
            isTerminal: attempt.attempt_state === "transport_settled",
            metadataUpdated: Boolean(options.metadataUpdated),
            idempotencyClassification: options.idempotencyClassification || null,
            attempt
        };
    }

    /**
     * Diagnostic fallback invoked on CAS miss to disambiguate root cause.
     * Supports optional diagnosticOptions for PostgreSQL native timestamp precision evaluation.
     * @private
     */
    async _diagnoseCasMiss(validAttemptId, validRequestId, clientOrPool, diagnosticOptions = {}) {
        const attempts = await getAttemptsByRequestId(validRequestId, clientOrPool, diagnosticOptions);
        const currentAttempt = attempts.find((a) => a.id === validAttemptId);

        if (!currentAttempt) {
            // Verify if the usage request itself exists
            const request = await getUsageRequestById(validRequestId, clientOrPool);
            if (!request) {
                throw new SettlementNotFoundError(
                    `Usage request with ID '${validRequestId}' not found.`
                );
            }
            throw new SettlementNotFoundError(
                `Attempt with ID '${validAttemptId}' not found under usage request '${validRequestId}'.`
            );
        }

        return currentAttempt;
    }

    /**
     * Settles an attempt as 'succeeded_complete' in 'transport_settled' state.
     *
     * @param {{ usageRequestId: string, attemptId: string }} params
     * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool]
     * @returns {Promise<object>}
     */
    async settleSuccess({ usageRequestId, attemptId }, clientOrPool = this._pool) {
        const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
        const validAttemptId = validateUuid(attemptId, "attemptId", true);

        // Fast-path: atomic conditional CAS update
        const updated = await modelSettleSuccess(
            { attemptId: validAttemptId, usageRequestId: validRequestId, expectedState: "dispatched_pending" },
            clientOrPool
        );

        if (updated) {
            return this._formatResult("SETTLED", updated, { metadataUpdated: true });
        }

        // CAS miss: execute diagnostic evaluation
        const currentAttempt = await this._diagnoseCasMiss(validAttemptId, validRequestId, clientOrPool);

        if (currentAttempt.attempt_state === "prepared") {
            throw new SettlementTransitionError(
                `Cannot settle attempt in 'prepared' state as 'succeeded_complete'. Attempt must be in 'dispatched_pending'.`
            );
        }

        if (currentAttempt.attempt_state === "transport_settled") {
            if (currentAttempt.provider_outcome_state === "succeeded_complete") {
                return this._formatResult("IDEMPOTENT_ALREADY_SETTLED", currentAttempt, {
                    metadataUpdated: false,
                    idempotencyClassification: "EXACT_MATCH"
                });
            }

            // Outcome is failed_non_transmission or failed_uncertain_transport
            // A provider success arriving after terminal failure/quarantine is suppressed
            return this._formatResult("LATE_RESOLUTION_SUPPRESSED", currentAttempt, {
                metadataUpdated: false,
                idempotencyClassification: "TERMINAL_PRESERVED"
            });
        }

        throw new SettlementTransitionError(
            `Attempt '${validAttemptId}' is in unrecognized state '${currentAttempt.attempt_state}'.`
        );
    }

    /**
     * Settles an attempt as 'failed_non_transmission' in 'transport_settled' state.
     * Safe for immediate client retry. Compatible with both 'dispatched_pending' and 'prepared' aborts.
     *
     * @param {{ usageRequestId: string, attemptId: string, expectedState?: 'prepared'|'dispatched_pending' }} params
     * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool]
     * @returns {Promise<object>}
     */
    async settleNonTransmission(
        { usageRequestId, attemptId, expectedState = "dispatched_pending" },
        clientOrPool = this._pool
    ) {
        const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
        const validAttemptId = validateUuid(attemptId, "attemptId", true);
        const validExpectedState = validateString(expectedState, "expectedState", 32, true);

        if (validExpectedState !== "prepared" && validExpectedState !== "dispatched_pending") {
            throw new RangeError("expectedState for non-transmission settlement must be 'prepared' or 'dispatched_pending'.");
        }

        // Fast-path: atomic conditional CAS update
        const updated = await modelSettleNonTransmission(
            { attemptId: validAttemptId, usageRequestId: validRequestId, expectedState: validExpectedState },
            clientOrPool
        );

        if (updated) {
            return this._formatResult("SETTLED", updated, { metadataUpdated: true });
        }

        // CAS miss: execute diagnostic evaluation
        const currentAttempt = await this._diagnoseCasMiss(validAttemptId, validRequestId, clientOrPool);

        if (currentAttempt.attempt_state === "transport_settled") {
            if (currentAttempt.provider_outcome_state === "failed_non_transmission") {
                return this._formatResult("IDEMPOTENT_ALREADY_SETTLED", currentAttempt, {
                    metadataUpdated: false,
                    idempotencyClassification: "EXACT_MATCH"
                });
            }

            if (currentAttempt.provider_outcome_state === "succeeded_complete") {
                throw new SettlementConflictError(
                    `Cannot settle attempt as 'failed_non_transmission': attempt has already succeeded.`
                );
            }

            if (currentAttempt.provider_outcome_state === "failed_uncertain_transport") {
                throw new SettlementConflictError(
                    `Cannot settle attempt as 'failed_non_transmission': attempt is already quarantined under 'failed_uncertain_transport'.`
                );
            }
        }

        if (currentAttempt.attempt_state !== validExpectedState) {
            throw new SettlementTransitionError(
                `State mismatch: attempt is in '${currentAttempt.attempt_state}', but expected '${validExpectedState}'.`
            );
        }

        throw new SettlementTransitionError(
            `Attempt '${validAttemptId}' could not be transitioned from '${currentAttempt.attempt_state}'.`
        );
    }

    /**
     * Settles an attempt as 'failed_uncertain_transport' in 'transport_settled' state, enforcing quarantine hold.
     * Supports dual-mode: explicit timestamp or PostgreSQL-authoritative database-relative expiry.
     *
     * @param {{
     *   usageRequestId: string,
     *   attemptId: string,
     *   quarantineUntil?: Date|string,
     *   holdReason?: string,
     *   useDatabaseRelativeQuarantine?: boolean
     * }} params
     * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool]
     * @returns {Promise<object>}
     */
    async settleUncertainTransport(
        { usageRequestId, attemptId, quarantineUntil, holdReason, useDatabaseRelativeQuarantine = false },
        clientOrPool = this._pool
    ) {
        const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
        const validAttemptId = validateUuid(attemptId, "attemptId", true);

        if (useDatabaseRelativeQuarantine !== undefined && typeof useDatabaseRelativeQuarantine !== "boolean") {
            throw new TypeError("useDatabaseRelativeQuarantine must be a boolean when supplied.");
        }

        const isDbRelative = useDatabaseRelativeQuarantine === true;
        let validQuarantine = null;
        let validHoldReason = null;

        if (isDbRelative) {
            if (quarantineUntil !== undefined && quarantineUntil !== null) {
                throw new RangeError("quarantineUntil must not be provided when useDatabaseRelativeQuarantine is true.");
            }
            if (holdReason === undefined || holdReason === null) {
                validHoldReason = CRASH_RECOVERY_HOLD_REASON;
            } else {
                if (holdReason !== CRASH_RECOVERY_HOLD_REASON) {
                    throw new RangeError(`holdReason must be '${CRASH_RECOVERY_HOLD_REASON}' when useDatabaseRelativeQuarantine is true.`);
                }
                validHoldReason = CRASH_RECOVERY_HOLD_REASON;
            }
        } else {
            validQuarantine = validateQuarantineTimestamp(quarantineUntil, "quarantineUntil");
            validHoldReason = validateString(holdReason, "holdReason", 64, true);

            if (validHoldReason === CRASH_RECOVERY_HOLD_REASON) {
                throw new RangeError(`SettlementCoordinator: holdReason '${CRASH_RECOVERY_HOLD_REASON}' is reserved exclusively for database-relative crash recovery.`);
            }
        }

        // Fast-path: atomic conditional CAS update
        const updated = await modelSettleUncertainTransport(
            {
                attemptId: validAttemptId,
                usageRequestId: validRequestId,
                quarantineUntil: validQuarantine,
                holdReason: validHoldReason,
                expectedState: "dispatched_pending",
                useDatabaseRelativeQuarantine: isDbRelative
            },
            clientOrPool
        );

        if (updated) {
            return this._formatResult("SETTLED", updated, { metadataUpdated: true });
        }

        // CAS miss: execute diagnostic evaluation passing expectedQuarantineUntil to leverage PostgreSQL native TIMESTAMPTZ equality
        const currentAttempt = await this._diagnoseCasMiss(
            validAttemptId,
            validRequestId,
            clientOrPool,
            { expectedQuarantineUntil: validQuarantine }
        );

        if (currentAttempt.attempt_state === "prepared") {
            throw new SettlementTransitionError(
                `Cannot settle attempt in 'prepared' state as 'failed_uncertain_transport'. Attempt was never dispatched.`
            );
        }

        if (currentAttempt.attempt_state === "transport_settled") {
            if (currentAttempt.provider_outcome_state === "failed_uncertain_transport") {
                let isExactMatch = false;

                if (isDbRelative) {
                    isExactMatch =
                        currentAttempt.hold_reason === CRASH_RECOVERY_HOLD_REASON &&
                        currentAttempt.is_exact_60s_recovery === true;
                } else {
                    isExactMatch =
                        currentAttempt.hold_reason === validHoldReason &&
                        currentAttempt.is_exact_explicit_quarantine === true;
                }

                const classification = isExactMatch ? "EXACT_MATCH" : "METADATA_DIVERGENCE_PRESERVED";

                return this._formatResult("IDEMPOTENT_ALREADY_SETTLED", currentAttempt, {
                    metadataUpdated: false,
                    idempotencyClassification: classification
                });
            }

            if (currentAttempt.provider_outcome_state === "succeeded_complete") {
                throw new SettlementConflictError(
                    `Cannot settle attempt as 'failed_uncertain_transport': attempt has already succeeded.`
                );
            }

            if (currentAttempt.provider_outcome_state === "failed_non_transmission") {
                throw new SettlementConflictError(
                    `Cannot settle attempt as 'failed_uncertain_transport': attempt already finalized as 'failed_non_transmission'.`
                );
            }
        }

        throw new SettlementTransitionError(
            `Attempt '${validAttemptId}' could not be quarantined from '${currentAttempt.attempt_state}'.`
        );
    }

    /**
     * Idempotent inquiry returning the authoritative settlement state of an attempt.
     * Read-only; causes zero database mutations.
     *
     * @param {{ usageRequestId: string, attemptId: string }} params
     * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool]
     * @returns {Promise<object>}
     */
    async getAttemptSettlementStatus({ usageRequestId, attemptId }, clientOrPool = this._pool) {
        const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
        const validAttemptId = validateUuid(attemptId, "attemptId", true);

        const currentAttempt = await this._diagnoseCasMiss(validAttemptId, validRequestId, clientOrPool);

        return {
            attemptId: currentAttempt.id,
            usageRequestId: currentAttempt.usage_request_id,
            attemptSequence: currentAttempt.attempt_sequence,
            attemptState: currentAttempt.attempt_state,
            providerOutcomeState: currentAttempt.provider_outcome_state,
            isTerminal: currentAttempt.attempt_state === "transport_settled",
            quarantinedUntil: currentAttempt.quarantined_until || null,
            holdReason: currentAttempt.hold_reason || null,
            startedAt: currentAttempt.dispatch_attempt_started_at || null,
            settledAt: currentAttempt.settled_at || null,
            resolvedAt: currentAttempt.resolved_at || null,
            attempt: currentAttempt
        };
    }
}

const defaultCoordinator = new SettlementCoordinator();

module.exports = {
    SettlementCoordinator,
    defaultCoordinator,
    settleSuccess: (params, client) => defaultCoordinator.settleSuccess(params, client),
    settleNonTransmission: (params, client) => defaultCoordinator.settleNonTransmission(params, client),
    settleUncertainTransport: (params, client) => defaultCoordinator.settleUncertainTransport(params, client),
    getAttemptSettlementStatus: (params, client) => defaultCoordinator.getAttemptSettlementStatus(params, client),
    CRASH_RECOVERY_HOLD_REASON,
    // Error Classes
    SettlementError,
    SettlementConflictError,
    SettlementTransitionError,
    SettlementNotFoundError
};
