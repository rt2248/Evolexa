const pool = require("../../../configs/db");
const { validateString, validateUuid, validateIntegerBounds } = require("./aiAdmissionLease.model");

/**
 * Creates a durable AI usage request (Level 2).
 * @param {{ userId: string, correlationId: string, requestedTokensReserved?: number, priorityTier?: string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object>}
 */
const createUsageRequest = async (
    { userId, correlationId, requestedTokensReserved = 1, priorityTier = "standard" },
    clientOrPool = pool
) => {
    const validUserId = validateUuid(userId, "userId", true);
    const validCorrelationId = validateString(correlationId, "correlationId", 128, true);
    const validTokens = validateIntegerBounds(requestedTokensReserved, "requestedTokensReserved", 1, 10000000, true);
    const validTier = validateString(priorityTier, "priorityTier", 32, true);

    const query = `
        INSERT INTO ai_usage_requests (
            user_id, correlation_id, requested_tokens_reserved, priority_tier
        ) VALUES (
            $1::uuid, $2, $3, $4
        )
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validUserId,
        validCorrelationId,
        validTokens,
        validTier
    ]);
    return res.rows[0] || null;
};

/**
 * Retrieves a usage request by its unique idempotency correlation ID.
 * @param {string} correlationId
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const getUsageRequestByCorrelationId = async (correlationId, clientOrPool = pool) => {
    const validCorrelationId = validateString(correlationId, "correlationId", 128, true);
    const query = "SELECT * FROM ai_usage_requests WHERE correlation_id = $1;";
    const res = await clientOrPool.query(query, [validCorrelationId]);
    return res.rows[0] || null;
};

/**
 * Retrieves a usage request by its primary key UUID.
 * @param {string} requestId
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const getUsageRequestById = async (requestId, clientOrPool = pool) => {
    const validId = validateUuid(requestId, "requestId", true);
    const query = "SELECT * FROM ai_usage_requests WHERE id = $1::uuid;";
    const res = await clientOrPool.query(query, [validId]);
    return res.rows[0] || null;
};

/**
 * Counts occupied admission slots across the cluster for the global N <= 2 admission limit.
 * Mandatory execution within an admission transaction serialized under the Level 1 lease lock.
 * @param {import('pg').PoolClient} client - Must be an active transaction client.
 * @returns {Promise<number>}
 */
const countActiveAdmittedConcurrency = async (client) => {
    if (!client || typeof client.query !== "function") {
        throw new TypeError("countActiveAdmittedConcurrency requires an active transactional client.");
    }
    const query = `
        SELECT COUNT(DISTINCT r.id)::int AS active_count
        FROM ai_usage_requests r
        JOIN ai_dispatch_attempts a ON a.usage_request_id = r.id
        WHERE a.attempt_state IN ('prepared', 'dispatched_pending')
           OR (
               a.attempt_state = 'transport_settled'
               AND a.provider_outcome_state = 'failed_uncertain_transport'
               AND a.quarantined_until > NOW()
           );
    `;
    const res = await client.query(query);
    return res.rows[0] ? parseInt(res.rows[0].active_count, 10) : 0;
};

module.exports = {
    createUsageRequest,
    getUsageRequestByCorrelationId,
    getUsageRequestById,
    countActiveAdmittedConcurrency
};
