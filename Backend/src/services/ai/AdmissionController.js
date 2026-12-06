const defaultPool = require("../../configs/db");
const { withTransaction } = require("../../models/files/ai");
const {
    lockLeaseForAdmission,
    validateString,
    validateUuid,
    validateIntegerBounds
} = require("../../models/files/ai/aiAdmissionLease.model");
const {
    createUsageRequest,
    getUsageRequestByCorrelationId,
    getUsageRequestById,
    countActiveAdmittedConcurrency
} = require("../../models/files/ai/aiUsageRequest.model");
const attemptModel = require("../../models/files/ai/aiDispatchAttempt.model");
const { AiError } = require("./contracts/errors/AiError");
const { LeaseFencedError } = require("./LeaseFencingEngine");

/**
 * Base admission domain error extending the normalized AiError taxonomy.
 */
class AdmissionError extends AiError {
    constructor(message, options = {}) {
        super(message, {
            code: options.code || "AI_ADMISSION_ERROR",
            statusCode: options.statusCode || 500,
            ...options
        });
    }
}

/**
 * Thrown when global active concurrency limit is reached (HTTP 503).
 */
class AdmissionConcurrencyLimitError extends AdmissionError {
    constructor(message, { retryAfterSeconds = 1, currentActiveConcurrency = 2, maxActiveConcurrency = 2, ...options } = {}) {
        super(message, {
            code: "AI_ADMISSION_CONCURRENCY_LIMIT",
            statusCode: 503,
            publicMessage: "AI assessment capacity is currently saturated. Please retry shortly.",
            ...options
        });
        this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
        this.currentActiveConcurrency = currentActiveConcurrency;
        this.maxActiveConcurrency = maxActiveConcurrency;
    }
}

/**
 * Thrown when cluster-wide global rate limit is reached (HTTP 429).
 */
class AdmissionRateLimitError extends AdmissionError {
    constructor(message, { retryAfterSeconds = 60, currentCount = 20, limit = 20, windowSeconds = 60, ...options } = {}) {
        super(message, {
            code: "AI_ADMISSION_GLOBAL_RATE_LIMIT",
            statusCode: 429,
            publicMessage: "Global AI rate limit reached. Please retry shortly.",
            ...options
        });
        this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
        this.currentCount = currentCount;
        this.limit = limit;
        this.windowSeconds = windowSeconds;
    }
}

/**
 * Thrown when per-user rolling window rate limit is reached (HTTP 429).
 */
class AdmissionUserRateLimitError extends AdmissionError {
    constructor(message, { retryAfterSeconds = 900, currentCount = 10, limit = 10, windowSeconds = 900, userId = null, ...options } = {}) {
        super(message, {
            code: "AI_ADMISSION_USER_RATE_LIMIT",
            statusCode: 429,
            publicMessage: "You have exceeded your career assessment limit. Please retry later.",
            ...options
        });
        this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
        this.currentCount = currentCount;
        this.limit = limit;
        this.windowSeconds = windowSeconds;
        this.userId = userId;
    }
}

/**
 * Thrown when a correlation ID already exists but belongs to another user (HTTP 409).
 */
class AdmissionConflictError extends AdmissionError {
    constructor(message, { correlationId = null, ...options } = {}) {
        super(message, {
            code: "AI_ADMISSION_CONFLICT",
            statusCode: 409,
            publicMessage: "The specified correlation ID is already bound to another user.",
            ...options
        });
        this.correlationId = correlationId;
    }
}

/**
 * Unit 5 — Atomic Admission Controller.
 *
 * Responsibilities:
 * 1. Enforces global active concurrency limit (max 2 active admitted requests cluster-wide).
 * 2. Enforces cluster-wide global rate limit (max 20 requests per rolling 60 seconds).
 * 3. Enforces per-user rate limit (max 10 requests per rolling 900 seconds).
 * 4. Ensures strict lock hierarchy order: Level 1 (Lease) -> Level 2 (Request) -> Level 3 (Attempt).
 * 5. Guarantees complete transaction atomicity (all-or-nothing insertion and rollback).
 * 6. Guarantees strict idempotency for repeated submissions with identical correlation IDs.
 * 7. Enforces database-authoritative lease fencing and local monotonic clock authority assertions.
 */
class AdmissionController {
    /**
     * @param {object} options
     * @param {import('./LeaseFencingEngine').LeaseFencingEngine} options.leaseFencingEngine - Mandatory lease engine instance.
     * @param {import('pg').Pool} [options.pool=defaultPool] - PostgreSQL connection pool.
     * @param {number} [options.maxActiveConcurrency=2] - Cluster-wide maximum active admitted requests.
     * @param {number} [options.maxGlobalRpm=20] - Cluster-wide maximum admissions per rolling 60 seconds.
     * @param {number} [options.maxUserRequestsPerWindow=10] - Per-user maximum admissions per rolling 900 seconds.
     * @param {number} [options.globalWindowSeconds=60] - Global rolling window in seconds.
     * @param {number} [options.userWindowSeconds=900] - Per-user rolling window in seconds.
     * @param {number} [options.safetyBufferMs=1000] - Local authority assertion safety buffer in ms.
     */
    constructor({
        leaseFencingEngine,
        pool = defaultPool,
        maxActiveConcurrency = 2,
        maxGlobalRpm = 20,
        maxUserRequestsPerWindow = 10,
        globalWindowSeconds = 60,
        userWindowSeconds = 900,
        safetyBufferMs = 1000
    } = {}) {
        if (!leaseFencingEngine || typeof leaseFencingEngine.assertActiveCoordinator !== "function") {
            throw new TypeError("AdmissionController requires an active LeaseFencingEngine instance.");
        }
        this.leaseFencingEngine = leaseFencingEngine;
        this._pool = pool;
        this._maxActiveConcurrency = maxActiveConcurrency;
        this._maxGlobalRpm = maxGlobalRpm;
        this._maxUserRequestsPerWindow = maxUserRequestsPerWindow;
        this._globalWindowSeconds = globalWindowSeconds;
        this._userWindowSeconds = userWindowSeconds;
        this._safetyBufferMs = safetyBufferMs;
    }

    /**
     * Atomically admits an AI assessment request.
     *
     * @param {object} params
     * @param {string} params.userId - Authenticated user UUID.
     * @param {string} params.correlationId - Client idempotency correlation key.
     * @param {number} [params.requestedTokensReserved=1] - Estimated token reservation.
     * @param {string} [params.priorityTier="standard"] - Workload priority tier.
     * @returns {Promise<{ usageRequestId: string, correlationId: string, userId: string, attemptId: string, attemptSequence: number, attemptState: string, instanceId: string, isReplay: boolean, usageRequest: object, attempt: object }>}
     */
    async admitRequest({
        userId,
        correlationId,
        requestedTokensReserved = 1,
        priorityTier = "standard"
    }) {
        const validUserId = validateUuid(userId, "userId", true);
        const validCorrelationId = validateString(correlationId, "correlationId", 128, true);
        const validTokens = validateIntegerBounds(requestedTokensReserved, "requestedTokensReserved", 1, 10000000, true);
        const validTier = validateString(priorityTier, "priorityTier", 32, true);

        // 1. Fast-fail local guard: assert local coordinator authority under monotonic clock
        this.leaseFencingEngine.assertActiveCoordinator(this._safetyBufferMs);

        // 2. Fast-path correlation check (non-blocking read)
        const fastReq = await getUsageRequestByCorrelationId(validCorrelationId, this._pool);
        if (fastReq) {
            if (fastReq.user_id !== validUserId) {
                throw new AdmissionConflictError(
                    `Correlation ID '${validCorrelationId}' is already associated with another user.`,
                    { correlationId: validCorrelationId }
                );
            }
            const attempts = await attemptModel.getAttemptsByRequestId(fastReq.id, this._pool);
            const initialAttempt = attempts[0] || null;
            return {
                usageRequestId: fastReq.id,
                correlationId: fastReq.correlation_id,
                userId: fastReq.user_id,
                attemptId: initialAttempt ? initialAttempt.id : null,
                attemptSequence: initialAttempt ? initialAttempt.attempt_sequence : 1,
                attemptState: initialAttempt ? initialAttempt.attempt_state : null,
                instanceId: initialAttempt ? initialAttempt.instance_id : null,
                isReplay: true,
                usageRequest: fastReq,
                attempt: initialAttempt
            };
        }

        // 3. Begin atomic admission transaction
        return await withTransaction(async (client) => {
            // A. Acquire Level 1 singleton lease exclusive row lock (FOR UPDATE)
            const lockedLease = await lockLeaseForAdmission(client);
            if (!lockedLease) {
                throw new LeaseFencedError("Admission coordinator lease row not found in database.");
            }

            // B. Authoritative database lease fencing validation
            const localInstanceId = this.leaseFencingEngine.instanceId;
            const localOwnerToken = this.leaseFencingEngine.ownerToken;
            const localEpoch = this.leaseFencingEngine.leaseEpoch !== undefined
                ? this.leaseFencingEngine.leaseEpoch
                : this.leaseFencingEngine.currentEpoch;

            if (
                lockedLease.instance_id !== localInstanceId ||
                lockedLease.owner_token !== localOwnerToken ||
                Number(lockedLease.lease_epoch) !== Number(localEpoch) ||
                lockedLease.lease_state !== "active"
            ) {
                if (typeof this.leaseFencingEngine._handleFencedOut === "function") {
                    this.leaseFencingEngine._handleFencedOut("DATABASE_AUTHORITATIVE_LEASE_MISMATCH");
                }
                throw new LeaseFencedError(
                    `Lease ownership validation failed on locked singleton row. Database state: epoch=${lockedLease.lease_epoch}, state=${lockedLease.lease_state}, owner=${lockedLease.owner_token}. Local state: epoch=${localEpoch}, owner=${localOwnerToken}.`
                );
            }

            // Authoritative database-side expiration check using PostgreSQL NOW()
            const expCheckRes = await client.query(
                "SELECT (NOW() >= $1::timestamptz) AS is_expired;",
                [lockedLease.lease_expires_at]
            );
            if (expCheckRes.rows[0]?.is_expired) {
                if (typeof this.leaseFencingEngine._handleFencedOut === "function") {
                    this.leaseFencingEngine._handleFencedOut("DATABASE_AUTHORITATIVE_LEASE_EXPIRED");
                }
                throw new LeaseFencedError(
                    `Authoritative database lease has expired at ${lockedLease.lease_expires_at}.`
                );
            }

            // C. Mandatory transactional correlation ID recheck under Level 1 lock
            const existingReq = await getUsageRequestByCorrelationId(validCorrelationId, client);
            if (existingReq) {
                if (existingReq.user_id !== validUserId) {
                    throw new AdmissionConflictError(
                        `Correlation ID '${validCorrelationId}' is already associated with another user.`,
                        { correlationId: validCorrelationId }
                    );
                }
                const attempts = await attemptModel.getAttemptsByRequestId(existingReq.id, client);
                const initialAttempt = attempts[0] || null;
                return {
                    usageRequestId: existingReq.id,
                    correlationId: existingReq.correlation_id,
                    userId: existingReq.user_id,
                    attemptId: initialAttempt ? initialAttempt.id : null,
                    attemptSequence: initialAttempt ? initialAttempt.attempt_sequence : 1,
                    attemptState: initialAttempt ? initialAttempt.attempt_state : null,
                    instanceId: initialAttempt ? initialAttempt.instance_id : null,
                    isReplay: true,
                    usageRequest: existingReq,
                    attempt: initialAttempt
                };
            }

            // D. Global Active Concurrency Check (N < maxActiveConcurrency)
            const activeConcurrency = await countActiveAdmittedConcurrency(client);
            if (activeConcurrency >= this._maxActiveConcurrency) {
                const retryRes = await client.query(`
                    SELECT 
                        MIN(
                            CASE 
                                WHEN a.attempt_state = 'transport_settled' 
                                     AND a.provider_outcome_state = 'failed_uncertain_transport' 
                                     AND a.quarantined_until > NOW()
                                THEN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (a.quarantined_until - NOW()))))
                                ELSE 5
                            END
                        )::int AS retry_after_seconds
                    FROM ai_usage_requests r
                    JOIN ai_dispatch_attempts a ON a.usage_request_id = r.id
                    WHERE a.attempt_state IN ('prepared', 'dispatched_pending')
                       OR (
                           a.attempt_state = 'transport_settled'
                           AND a.provider_outcome_state = 'failed_uncertain_transport'
                           AND a.quarantined_until > NOW()
                       );
                `);
                const retryAfterSeconds = Math.max(1, retryRes.rows[0]?.retry_after_seconds || 5);
                throw new AdmissionConcurrencyLimitError(
                    `Global AI active concurrency limit reached (max ${this._maxActiveConcurrency} active requests).`,
                    {
                        retryAfterSeconds,
                        currentActiveConcurrency: activeConcurrency,
                        maxActiveConcurrency: this._maxActiveConcurrency
                    }
                );
            }

            // E. Global Rolling Window Rate Limit Check (< maxGlobalRpm)
            const globalRpmRes = await client.query(`
                SELECT 
                    COUNT(*)::int AS count,
                    MIN(created_at) AS oldest_in_window,
                    GREATEST(1, CEIL(EXTRACT(EPOCH FROM (MIN(created_at) + ($1::text || ' seconds')::interval - NOW()))))::int AS retry_after_seconds
                FROM ai_usage_requests
                WHERE created_at >= NOW() - ($1::text || ' seconds')::interval;
            `, [this._globalWindowSeconds.toString()]);
            const globalCount = globalRpmRes.rows[0]?.count || 0;
            if (globalCount >= this._maxGlobalRpm) {
                const retryAfterSeconds = Math.max(1, globalRpmRes.rows[0]?.retry_after_seconds || this._globalWindowSeconds);
                throw new AdmissionRateLimitError(
                    `Global AI rate limit exceeded (max ${this._maxGlobalRpm} requests per ${this._globalWindowSeconds}s).`,
                    {
                        retryAfterSeconds,
                        currentCount: globalCount,
                        limit: this._maxGlobalRpm,
                        windowSeconds: this._globalWindowSeconds
                    }
                );
            }

            // F. Per-User Rolling Window Rate Limit Check (< maxUserRequestsPerWindow)
            const userLimitRes = await client.query(`
                SELECT 
                    COUNT(*)::int AS count,
                    MIN(created_at) AS oldest_in_window,
                    GREATEST(1, CEIL(EXTRACT(EPOCH FROM (MIN(created_at) + ($2::text || ' seconds')::interval - NOW()))))::int AS retry_after_seconds
                FROM ai_usage_requests
                WHERE user_id = $1::uuid
                  AND created_at >= NOW() - ($2::text || ' seconds')::interval;
            `, [validUserId, this._userWindowSeconds.toString()]);
            const userCount = userLimitRes.rows[0]?.count || 0;
            if (userCount >= this._maxUserRequestsPerWindow) {
                const retryAfterSeconds = Math.max(1, userLimitRes.rows[0]?.retry_after_seconds || this._userWindowSeconds);
                throw new AdmissionUserRateLimitError(
                    `User AI rate limit exceeded (max ${this._maxUserRequestsPerWindow} requests per ${this._userWindowSeconds}s).`,
                    {
                        retryAfterSeconds,
                        currentCount: userCount,
                        limit: this._maxUserRequestsPerWindow,
                        windowSeconds: this._userWindowSeconds,
                        userId: validUserId
                    }
                );
            }

            // G. Insert Level 2 Usage Request
            const usageRequest = await createUsageRequest(
                {
                    userId: validUserId,
                    correlationId: validCorrelationId,
                    requestedTokensReserved: validTokens,
                    priorityTier: validTier
                },
                client
            );

            // H. Insert Level 3 initial attempt in 'prepared' state
            const initialAttempt = await attemptModel.createPreparedAttempt(
                {
                    usageRequestId: usageRequest.id,
                    attemptSequence: 1,
                    instanceId: localInstanceId
                },
                client
            );

            // I. Return admission descriptor
            return {
                usageRequestId: usageRequest.id,
                correlationId: usageRequest.correlation_id,
                userId: usageRequest.user_id,
                attemptId: initialAttempt.id,
                attemptSequence: initialAttempt.attempt_sequence,
                attemptState: initialAttempt.attempt_state,
                instanceId: initialAttempt.instance_id,
                isReplay: false,
                usageRequest,
                attempt: initialAttempt
            };
        }, this._pool);
    }

    /**
     * Read-only status inquiry for monitoring and pre-flight checks.
     * Does not acquire row locks, create records, or mutate admission state.
     *
     * @param {object} params
     * @param {string} params.userId - Authenticated user UUID.
     * @returns {Promise<object>}
     */
    async getAdmissionStatus({ userId }) {
        const validUserId = validateUuid(userId, "userId", true);

        // 1. Check local coordinator authority
        let isCoordinatorActive = false;
        try {
            this.leaseFencingEngine.assertActiveCoordinator(0);
            isCoordinatorActive = true;
        } catch {
            isCoordinatorActive = false;
        }

        // 2. Query active concurrency across the cluster
        const concurrencyRes = await this._pool.query(`
            SELECT COUNT(DISTINCT r.id)::int AS active_count
            FROM ai_usage_requests r
            JOIN ai_dispatch_attempts a ON a.usage_request_id = r.id
            WHERE a.attempt_state IN ('prepared', 'dispatched_pending')
               OR (
                   a.attempt_state = 'transport_settled'
                   AND a.provider_outcome_state = 'failed_uncertain_transport'
                   AND a.quarantined_until > NOW()
               );
        `);
        const currentActiveConcurrency = concurrencyRes.rows[0]?.active_count || 0;

        // 3. Query global rolling count
        const globalRes = await this._pool.query(`
            SELECT 
                COUNT(*)::int AS count,
                GREATEST(1, CEIL(EXTRACT(EPOCH FROM (MIN(created_at) + ($1::text || ' seconds')::interval - NOW()))))::int AS retry_after_seconds
            FROM ai_usage_requests
            WHERE created_at >= NOW() - ($1::text || ' seconds')::interval;
        `, [this._globalWindowSeconds.toString()]);
        const globalCount = globalRes.rows[0]?.count || 0;
        const globalRetryAfter = globalCount >= this._maxGlobalRpm ? (globalRes.rows[0]?.retry_after_seconds || this._globalWindowSeconds) : 0;

        // 4. Query user rolling count
        const userRes = await this._pool.query(`
            SELECT 
                COUNT(*)::int AS count,
                GREATEST(1, CEIL(EXTRACT(EPOCH FROM (MIN(created_at) + ($2::text || ' seconds')::interval - NOW()))))::int AS retry_after_seconds
            FROM ai_usage_requests
            WHERE user_id = $1::uuid
              AND created_at >= NOW() - ($2::text || ' seconds')::interval;
        `, [validUserId, this._userWindowSeconds.toString()]);
        const userCount = userRes.rows[0]?.count || 0;
        const userRetryAfter = userCount >= this._maxUserRequestsPerWindow ? (userRes.rows[0]?.retry_after_seconds || this._userWindowSeconds) : 0;

        const isConcurrencySaturated = currentActiveConcurrency >= this._maxActiveConcurrency;
        const isGlobalRateLimited = globalCount >= this._maxGlobalRpm;
        const isUserRateLimited = userCount >= this._maxUserRequestsPerWindow;

        const canAdmit = isCoordinatorActive &&
            !isConcurrencySaturated &&
            !isGlobalRateLimited &&
            !isUserRateLimited;

        return {
            isCoordinatorActive,
            canAdmit,
            activeConcurrency: {
                current: currentActiveConcurrency,
                max: this._maxActiveConcurrency,
                isSaturated: isConcurrencySaturated
            },
            globalRateLimit: {
                currentCount: globalCount,
                limit: this._maxGlobalRpm,
                windowSeconds: this._globalWindowSeconds,
                isLimited: isGlobalRateLimited,
                retryAfterSeconds: globalRetryAfter
            },
            userRateLimit: {
                userId: validUserId,
                currentCount: userCount,
                limit: this._maxUserRequestsPerWindow,
                windowSeconds: this._userWindowSeconds,
                isLimited: isUserRateLimited,
                retryAfterSeconds: userRetryAfter
            }
        };
    }
}

module.exports = {
    AdmissionController,
    AdmissionError,
    AdmissionConcurrencyLimitError,
    AdmissionRateLimitError,
    AdmissionUserRateLimitError,
    AdmissionConflictError,
    LeaseFencedError
};
