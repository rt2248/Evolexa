const pool = require("../../../configs/db");
const { validateString, validateUuid, validateIntegerBounds } = require("./aiAdmissionLease.model");

/**
 * Reserved hold reason token for database-relative crash recovery settlements.
 */
const CRASH_RECOVERY_HOLD_REASON = "CRASH_RECOVERY_UNCERTAIN_TRANSPORT";

/**
 * Validates a quarantine timestamp argument, ensuring valid Date or ISO string.
 */
const validateQuarantineTimestamp = (value, fieldName = "quarantineUntil") => {
    if (!value) {
        throw new TypeError(`${fieldName} is required for uncertain transport settlement.`);
    }
    const date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) {
        throw new RangeError(`${fieldName} must be a valid Date object or ISO timestamp string.`);
    }
    return date.toISOString();
};

/**
 * Inserts an initial Level 3 dispatch attempt in 'prepared' state.
 * @param {{ usageRequestId: string, attemptSequence?: number, instanceId: string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object>}
 */
const createPreparedAttempt = async (
    { usageRequestId, attemptSequence = 1, instanceId },
    clientOrPool = pool
) => {
    const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
    const validSequence = validateIntegerBounds(attemptSequence, "attemptSequence", 1, 1000, true);
    const validInstanceId = validateString(instanceId, "instanceId", 128, true);

    const query = `
        INSERT INTO ai_dispatch_attempts (
            usage_request_id, attempt_sequence, instance_id, attempt_state
        ) VALUES (
            $1::uuid, $2, $3, 'prepared'
        )
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validRequestId,
        validSequence,
        validInstanceId
    ]);
    return res.rows[0] || null;
};

/**
 * Fenced transition to 'dispatched_pending' immediately prior to network I/O.
 * Populates dispatch_attempt_started_at with durable authorization timestamp.
 * @param {{ attemptId: string, instanceId: string, expectedState?: string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const transitionToDispatchedPending = async (
    { attemptId, instanceId, expectedState = "prepared" },
    clientOrPool = pool
) => {
    const validAttemptId = validateUuid(attemptId, "attemptId", true);
    const validInstanceId = validateString(instanceId, "instanceId", 128, true);
    const validExpectedState = validateString(expectedState, "expectedState", 32, true);

    const query = `
        UPDATE ai_dispatch_attempts
        SET attempt_state = 'dispatched_pending',
            dispatch_attempt_started_at = NOW(),
            updated_at = NOW()
        WHERE id = $1::uuid
          AND instance_id = $2
          AND attempt_state = $3
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validAttemptId,
        validInstanceId,
        validExpectedState
    ]);
    return res.rows[0] || null;
};

/**
 * Atomically settles attempt as 'succeeded_complete' in 'transport_settled' state.
 * Enforces atomic parent-request identity protection via usage_request_id predicate.
 * @param {{ attemptId: string, usageRequestId: string, expectedState?: string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const settleSuccess = async (
    { attemptId, usageRequestId, expectedState = "dispatched_pending" },
    clientOrPool = pool
) => {
    const validAttemptId = validateUuid(attemptId, "attemptId", true);
    const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
    const validExpectedState = validateString(expectedState, "expectedState", 32, true);

    const query = `
        UPDATE ai_dispatch_attempts
        SET attempt_state = 'transport_settled',
            provider_outcome_state = 'succeeded_complete',
            dispatch_attempt_started_at = COALESCE(dispatch_attempt_started_at, NOW()),
            settled_at = NOW(),
            resolved_at = NOW(),
            updated_at = NOW()
        WHERE id = $1::uuid
          AND usage_request_id = $2::uuid
          AND attempt_state = $3
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validAttemptId,
        validRequestId,
        validExpectedState
    ]);
    return res.rows[0] || null;
};

/**
 * Atomically settles attempt as 'failed_non_transmission'.
 * Safe for immediate client retry. Compatible with both 'dispatched_pending' and 'prepared' aborts.
 * Enforces atomic parent-request identity protection via usage_request_id predicate.
 * @param {{ attemptId: string, usageRequestId: string, expectedState?: string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const settleNonTransmission = async (
    { attemptId, usageRequestId, expectedState = "dispatched_pending" },
    clientOrPool = pool
) => {
    const validAttemptId = validateUuid(attemptId, "attemptId", true);
    const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
    const validExpectedState = validateString(expectedState, "expectedState", 32, true);

    const query = `
        UPDATE ai_dispatch_attempts
        SET attempt_state = 'transport_settled',
            provider_outcome_state = 'failed_non_transmission',
            dispatch_attempt_started_at = COALESCE(dispatch_attempt_started_at, NOW()),
            settled_at = NOW(),
            resolved_at = NOW(),
            updated_at = NOW()
        WHERE id = $1::uuid
          AND usage_request_id = $2::uuid
          AND attempt_state = $3
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validAttemptId,
        validRequestId,
        validExpectedState
    ]);
    return res.rows[0] || null;
};

/**
 * Atomically settles attempt as 'failed_uncertain_transport' and sets quarantine hold.
 * Enforces atomic parent-request identity protection via usage_request_id predicate.
 * Supports dual-mode quarantine: explicit timestamp or PostgreSQL-authoritative relative expiry.
 *
 * @param {{
 *   attemptId: string,
 *   usageRequestId: string,
 *   quarantineUntil?: Date|string,
 *   holdReason?: string,
 *   expectedState?: string,
 *   useDatabaseRelativeQuarantine?: boolean
 * }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const settleUncertainTransport = async (
    {
        attemptId,
        usageRequestId,
        quarantineUntil,
        holdReason,
        expectedState = "dispatched_pending",
        useDatabaseRelativeQuarantine = false
    },
    clientOrPool = pool
) => {
    const validAttemptId = validateUuid(attemptId, "attemptId", true);
    const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
    const validExpectedState = validateString(expectedState, "expectedState", 32, true);

    if (useDatabaseRelativeQuarantine !== undefined && typeof useDatabaseRelativeQuarantine !== "boolean") {
        throw new TypeError("useDatabaseRelativeQuarantine must be a boolean when supplied.");
    }

    const isDbRelative = useDatabaseRelativeQuarantine === true;

    if (isDbRelative) {
        if (quarantineUntil !== undefined && quarantineUntil !== null) {
            throw new RangeError("quarantineUntil must not be provided when useDatabaseRelativeQuarantine is true.");
        }
        if (holdReason !== CRASH_RECOVERY_HOLD_REASON) {
            throw new RangeError(`holdReason must be '${CRASH_RECOVERY_HOLD_REASON}' when useDatabaseRelativeQuarantine is true.`);
        }

        const query = `
            UPDATE ai_dispatch_attempts
            SET attempt_state = 'transport_settled',
                provider_outcome_state = 'failed_uncertain_transport',
                settled_at = NOW(),
                quarantined_until = NOW() + INTERVAL '60 seconds',
                hold_reason = $3,
                dispatch_attempt_started_at = COALESCE(dispatch_attempt_started_at, NOW()),
                resolved_at = NOW(),
                updated_at = NOW()
            WHERE id = $1::uuid
              AND usage_request_id = $2::uuid
              AND attempt_state = $4
            RETURNING *;
        `;
        const res = await clientOrPool.query(query, [
            validAttemptId,
            validRequestId,
            CRASH_RECOVERY_HOLD_REASON,
            validExpectedState
        ]);
        return res.rows[0] || null;
    }

    // Explicit-timestamp mode (default/legacy)
    const validQuarantine = validateQuarantineTimestamp(quarantineUntil, "quarantineUntil");
    const validHoldReason = validateString(holdReason, "holdReason", 64, true);

    if (validHoldReason === CRASH_RECOVERY_HOLD_REASON) {
        throw new RangeError(`holdReason '${CRASH_RECOVERY_HOLD_REASON}' is reserved exclusively for database-relative crash recovery.`);
    }

    const query = `
        UPDATE ai_dispatch_attempts
        SET attempt_state = 'transport_settled',
            provider_outcome_state = 'failed_uncertain_transport',
            quarantined_until = $3::timestamptz,
            hold_reason = $4,
            dispatch_attempt_started_at = COALESCE(dispatch_attempt_started_at, NOW()),
            settled_at = NOW(),
            resolved_at = NOW(),
            updated_at = NOW()
        WHERE id = $1::uuid
          AND usage_request_id = $2::uuid
          AND attempt_state = $5
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validAttemptId,
        validRequestId,
        validQuarantine,
        validHoldReason,
        validExpectedState
    ]);
    return res.rows[0] || null;
};

/**
 * Retrieves all attempts for a given usage request ordered by attempt sequence.
 * Supports native PostgreSQL microsecond equality projections for CAS-miss diagnostics.
 *
 * @param {string} usageRequestId
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @param {{ expectedQuarantineUntil?: string|Date|null }} [diagnosticOptions={}]
 * @returns {Promise<Array<object>>}
 */
const getAttemptsByRequestId = async (
    usageRequestId,
    clientOrPool = pool,
    diagnosticOptions = {}
) => {
    const validRequestId = validateUuid(usageRequestId, "usageRequestId", true);
    const expectedQuarantine = diagnosticOptions?.expectedQuarantineUntil
        ? validateQuarantineTimestamp(diagnosticOptions.expectedQuarantineUntil, "expectedQuarantineUntil")
        : null;

    const query = `
        SELECT
            id,
            usage_request_id,
            attempt_sequence,
            instance_id,
            attempt_state,
            provider_outcome_state,
            hold_reason,
            quarantined_until,
            dispatch_attempt_started_at,
            settled_at,
            resolved_at,
            created_at,
            updated_at,
            (quarantined_until = (settled_at + INTERVAL '60 seconds')) AS is_exact_60s_recovery,
            ($2::timestamptz IS NOT NULL AND quarantined_until = $2::timestamptz) AS is_exact_explicit_quarantine
        FROM ai_dispatch_attempts
        WHERE usage_request_id = $1::uuid
        ORDER BY attempt_sequence ASC;
    `;
    const res = await clientOrPool.query(query, [validRequestId, expectedQuarantine]);
    return res.rows;
};

/**
 * Finds dangling active attempts across crashes or restarts (Unit 9 Startup Crash Recovery).
 * Supports configurable bounded batch size and stable keyset pagination via (created_at, id).
 *
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @param {number|{ limit?: number, cursor?: { createdAt: Date|string, id: string }|null }} [limitOrOptions=50]
 * @returns {Promise<Array<object>>}
 */
const findDanglingAttempts = async (clientOrPool = pool, limitOrOptions = 50) => {
    const rawLimit = typeof limitOrOptions === "object" && limitOrOptions !== null
        ? (limitOrOptions.limit ?? 50)
        : limitOrOptions;
    const cursor = typeof limitOrOptions === "object" && limitOrOptions !== null
        ? (limitOrOptions.cursor ?? null)
        : null;

    const validLimit = validateIntegerBounds(rawLimit, "limit", 1, 1000, true);

    if (cursor) {
        if (!cursor.createdAt || !cursor.id) {
            throw new TypeError("Keyset cursor requires both createdAt and id when supplied.");
        }
        const cursorCreatedAtStr = typeof cursor.createdAt === "string"
            ? cursor.createdAt
            : (cursor.createdAt instanceof Date ? cursor.createdAt.toISOString() : String(cursor.createdAt));
        const validId = validateUuid(cursor.id, "cursor.id", true);

        const query = `
            SELECT *, created_at::text AS created_at_cursor
            FROM ai_dispatch_attempts
            WHERE attempt_state IN ('prepared', 'dispatched_pending')
              AND (created_at > $2::timestamptz OR (created_at = $2::timestamptz AND id > $3::uuid))
            ORDER BY created_at ASC, id ASC
            LIMIT $1;
        `;
        const res = await clientOrPool.query(query, [validLimit, cursorCreatedAtStr, validId]);
        return res.rows;
    }

    const query = `
        SELECT *, created_at::text AS created_at_cursor
        FROM ai_dispatch_attempts
        WHERE attempt_state IN ('prepared', 'dispatched_pending')
        ORDER BY created_at ASC, id ASC
        LIMIT $1;
    `;
    const res = await clientOrPool.query(query, [validLimit]);
    return res.rows;
};

module.exports = {
    createPreparedAttempt,
    transitionToDispatchedPending,
    settleSuccess,
    settleNonTransmission,
    settleUncertainTransport,
    getAttemptsByRequestId,
    findDanglingAttempts,
    validateQuarantineTimestamp,
    CRASH_RECOVERY_HOLD_REASON
};
