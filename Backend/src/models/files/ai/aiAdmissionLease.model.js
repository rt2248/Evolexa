const pool = require("../../../configs/db");

/**
 * Validates a string parameter, ensuring non-null, correct type, non-empty, and max length.
 * Values are preserved verbatim without silent truncation.
 */
const validateString = (value, fieldName, maxLength, required = true) => {
    if (value === undefined || value === null) {
        if (required) {
            throw new TypeError(`${fieldName} is required and cannot be null or undefined.`);
        }
        return null;
    }
    if (typeof value !== "string") {
        throw new TypeError(`${fieldName} must be a string.`);
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
        throw new RangeError(`${fieldName} cannot be empty or whitespace only.`);
    }
    if (value.length > maxLength) {
        throw new RangeError(`${fieldName} length (${value.length}) exceeds maximum allowed length of ${maxLength} characters.`);
    }
    return value;
};

/**
 * Validates a standard UUID string format before query execution.
 */
const validateUuid = (value, fieldName, required = true) => {
    if (value === undefined || value === null) {
        if (required) {
            throw new TypeError(`${fieldName} is required and cannot be null or undefined.`);
        }
        return null;
    }
    if (typeof value !== "string") {
        throw new TypeError(`${fieldName} must be a string.`);
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(value.trim())) {
        throw new RangeError(`${fieldName} must be a valid UUID string.`);
    }
    return value.trim();
};

/**
 * Validates numeric integer bounds.
 */
const validateIntegerBounds = (value, fieldName, min, max, required = true) => {
    if (value === undefined || value === null) {
        if (required) {
            throw new TypeError(`${fieldName} is required.`);
        }
        return null;
    }
    if (!Number.isInteger(value)) {
        throw new TypeError(`${fieldName} must be an integer.`);
    }
    if (value < min || value > max) {
        throw new RangeError(`${fieldName} must be between ${min} and ${max}. Got: ${value}`);
    }
    return value;
};

/**
 * Idempotently ensures the singleton coordinator row exists at startup.
 * @param {string} instanceId
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object>}
 */
const ensureSingletonRow = async (instanceId, clientOrPool = pool) => {
    const validInstanceId = validateString(instanceId, "instanceId", 128, true);
    const query = `
        INSERT INTO ai_admission_instance_lease (
            lease_name, instance_id, lease_epoch, lease_state,
            heartbeat_cadence_seconds, lease_ttl_seconds,
            acquired_at, last_heartbeat_at, lease_expires_at
        ) VALUES (
            'admission_coordinator', $1, 1, 'released',
            10, 45,
            NOW(), NOW(), NOW()
        )
        ON CONFLICT (lease_name) DO NOTHING
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [validInstanceId]);
    if (res.rows.length > 0) {
        return res.rows[0];
    }
    const existing = await clientOrPool.query(
        "SELECT * FROM ai_admission_instance_lease WHERE lease_name = 'admission_coordinator';"
    );
    return existing.rows[0] || null;
};

/**
 * Acquires an exclusive row-level lock (FOR UPDATE) on the singleton lease row.
 * Mandatory serialization point for admission transactions.
 * @param {import('pg').PoolClient} client - Must be an active transaction client.
 * @returns {Promise<object|null>}
 */
const lockLeaseForAdmission = async (client) => {
    if (!client || typeof client.query !== "function") {
        throw new TypeError("lockLeaseForAdmission requires an active transactional client.");
    }
    const query = `
        SELECT lease_name, instance_id, lease_epoch, lease_state, owner_token, lease_expires_at
        FROM ai_admission_instance_lease
        WHERE lease_name = 'admission_coordinator'
        FOR UPDATE;
    `;
    const res = await client.query(query);
    return res.rows[0] || null;
};

/**
 * Competes to acquire unowned, expired, or released lease via Compare-And-Swap.
 * Atomically increments lease_epoch upon acquisition.
 * @param {{ instanceId: string, ownerToken: string, leaseTtlSeconds?: number, cadenceSeconds?: number }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const acquireLeaseCas = async (
    { instanceId, ownerToken, leaseTtlSeconds = 45, cadenceSeconds = 10 },
    clientOrPool = pool
) => {
    const validInstanceId = validateString(instanceId, "instanceId", 128, true);
    const validOwnerToken = validateUuid(ownerToken, "ownerToken", true);
    const validTtl = validateIntegerBounds(leaseTtlSeconds, "leaseTtlSeconds", 5, 300, true);
    const validCadence = validateIntegerBounds(cadenceSeconds, "cadenceSeconds", 1, 60, true);
    if (validCadence >= validTtl) {
        throw new RangeError(`cadenceSeconds (${validCadence}) must be strictly less than leaseTtlSeconds (${validTtl}).`);
    }

    const query = `
        UPDATE ai_admission_instance_lease
        SET instance_id = $1,
            owner_token = $2::uuid,
            lease_epoch = lease_epoch + 1,
            lease_state = 'active',
            heartbeat_cadence_seconds = $3,
            lease_ttl_seconds = ($4)::integer,
            acquired_at = NOW(),
            last_heartbeat_at = NOW(),
            lease_expires_at = NOW() + make_interval(secs => ($4)::integer),
            draining_started_at = NULL,
            released_at = NULL
        WHERE lease_name = 'admission_coordinator'
          AND (lease_state = 'released' OR lease_expires_at < NOW())
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validInstanceId,
        validOwnerToken,
        validCadence,
        validTtl
    ]);
    return res.rows[0] || null;
};

/**
 * Fenced heartbeat extension. Extends TTL only if the lease is active, unexpired,
 * and matches instanceId, ownerToken, and leaseEpoch.
 * @param {{ instanceId: string, ownerToken: string, expectedEpoch: number|string, leaseTtlSeconds?: number }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const renewHeartbeatFenced = async (
    { instanceId, ownerToken, expectedEpoch, leaseTtlSeconds = 45 },
    clientOrPool = pool
) => {
    const validInstanceId = validateString(instanceId, "instanceId", 128, true);
    const validOwnerToken = validateUuid(ownerToken, "ownerToken", true);
    const validEpoch = validateIntegerBounds(Number(expectedEpoch), "expectedEpoch", 1, Number.MAX_SAFE_INTEGER, true);
    const validTtl = validateIntegerBounds(leaseTtlSeconds, "leaseTtlSeconds", 5, 300, true);

    const query = `
        UPDATE ai_admission_instance_lease
        SET last_heartbeat_at = NOW(),
            lease_expires_at = NOW() + make_interval(secs => ($4)::integer)
        WHERE lease_name = 'admission_coordinator'
          AND instance_id = $1
          AND owner_token = $2::uuid
          AND lease_epoch = $3
          AND lease_state = 'active'
          AND lease_expires_at >= NOW()
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validInstanceId,
        validOwnerToken,
        validEpoch,
        validTtl
    ]);
    return res.rows[0] || null;
};

/**
 * Transitions active coordinator to draining state during graceful shutdown.
 * Strictly fenced by instanceId, ownerToken, expectedEpoch, and unexpired lease.
 * @param {{ instanceId: string, ownerToken: string, expectedEpoch: number|string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const transitionToDrainingFenced = async (
    { instanceId, ownerToken, expectedEpoch },
    clientOrPool = pool
) => {
    const validInstanceId = validateString(instanceId, "instanceId", 128, true);
    const validOwnerToken = validateUuid(ownerToken, "ownerToken", true);
    const validEpoch = validateIntegerBounds(Number(expectedEpoch), "expectedEpoch", 1, Number.MAX_SAFE_INTEGER, true);

    const query = `
        UPDATE ai_admission_instance_lease
        SET lease_state = 'draining',
            draining_started_at = NOW()
        WHERE lease_name = 'admission_coordinator'
          AND instance_id = $1
          AND owner_token = $2::uuid
          AND lease_epoch = $3
          AND lease_state = 'active'
          AND lease_expires_at >= NOW()
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validInstanceId,
        validOwnerToken,
        validEpoch
    ]);
    return res.rows[0] || null;
};

/**
 * Fenced lease release. Transitions state to 'released', resets draining_started_at,
 * and collapses lease_expires_at to NOW().
 * @param {{ instanceId: string, ownerToken: string, expectedEpoch: number|string }} params
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const releaseLeaseFenced = async (
    { instanceId, ownerToken, expectedEpoch },
    clientOrPool = pool
) => {
    const validInstanceId = validateString(instanceId, "instanceId", 128, true);
    const validOwnerToken = validateUuid(ownerToken, "ownerToken", true);
    const validEpoch = validateIntegerBounds(Number(expectedEpoch), "expectedEpoch", 1, Number.MAX_SAFE_INTEGER, true);

    const query = `
        UPDATE ai_admission_instance_lease
        SET lease_state = 'released',
            released_at = NOW(),
            lease_expires_at = NOW(),
            draining_started_at = NULL
        WHERE lease_name = 'admission_coordinator'
          AND instance_id = $1
          AND owner_token = $2::uuid
          AND lease_epoch = $3
          AND lease_state IN ('active', 'draining')
          AND lease_expires_at >= NOW()
        RETURNING *;
    `;
    const res = await clientOrPool.query(query, [
        validInstanceId,
        validOwnerToken,
        validEpoch
    ]);
    return res.rows[0] || null;
};

/**
 * Reads current snapshot of singleton lease.
 * @param {import('pg').Pool|import('pg').PoolClient} [clientOrPool=pool]
 * @returns {Promise<object|null>}
 */
const getLease = async (clientOrPool = pool) => {
    const query = "SELECT * FROM ai_admission_instance_lease WHERE lease_name = 'admission_coordinator';";
    const res = await clientOrPool.query(query);
    return res.rows[0] || null;
};

module.exports = {
    ensureSingletonRow,
    lockLeaseForAdmission,
    acquireLeaseCas,
    renewHeartbeatFenced,
    transitionToDrainingFenced,
    releaseLeaseFenced,
    getLease,
    // Export validation helpers for testing
    validateString,
    validateUuid,
    validateIntegerBounds
};
