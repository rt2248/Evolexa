/**
 * @file aiContextConsent.model.js
 * @description Persistent, per-user PostgreSQL consent model for Career Strategist context sharing.
 *
 * Phase 1.12-U3 — User-Controlled Context Consent & Grounded Advisory.
 *
 * Security & Concurrency Invariants:
 * 1. Explicit Default-Deny: All 7 supported categories default to false when no row exists
 *    or when trusted resolution encounters an error / malformed value.
 * 2. Strict Category Allowlist: Only the 7 implemented CareerContextBuilder categories are accepted.
 *    Unavailable categories (education, job_preferences) and unknown fields are rejected.
 * 3. Atomic Concurrent Updates: Single-statement INSERT ... ON CONFLICT (user_id) DO UPDATE
 *    using COALESCE ensures concurrent toggles to different categories never clobber one another.
 * 4. Strict User Isolation: Reads and writes are always scoped to validated authenticated user UUID.
 */

const defaultPool = require("../../../configs/db");
const { validateUuid } = require("./aiAdmissionLease.model");

const CONSENT_CATEGORIES = Object.freeze([
    "career_profile",
    "skills",
    "experience",
    "career_insights",
    "saved_jobs",
    "job_matching",
    "resume_metadata"
]);

const CONSENT_CATEGORY_SET = Object.freeze(new Set(CONSENT_CATEGORIES));

const DEFAULT_DENY_CONSENT = Object.freeze({
    career_profile: false,
    skills: false,
    experience: false,
    career_insights: false,
    saved_jobs: false,
    job_matching: false,
    resume_metadata: false
});

class ConsentValidationError extends Error {
    constructor(message, { code = "AI_CONSENT_INVALID_INPUT", statusCode = 400 } = {}) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.statusCode = statusCode;
    }
}

class ConsentNotFoundError extends Error {
    constructor(message = "Authenticated user account not found.", { code = "AI_CONSENT_USER_NOT_FOUND", statusCode = 404 } = {}) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.statusCode = statusCode;
    }
}

function assertValidUserId(userId) {
    try {
        return validateUuid(userId, "userId", true);
    } catch (err) {
        throw new ConsentValidationError("Invalid authenticated user identifier.", {
            code: "AI_CONSENT_INVALID_USER",
            statusCode: 400
        });
    }
}

/**
 * Normalizes a database consent row strictly: only explicit boolean `true` enables a category.
 * Returns a frozen 7-key permission map.
 */
function normalizeConsentPermissions(row) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
        return DEFAULT_DENY_CONSENT;
    }
    const normalized = {};
    for (const category of CONSENT_CATEGORIES) {
        normalized[category] = row[category] === true;
    }
    return Object.freeze(normalized);
}

/**
 * Validates an incoming permission update object.
 * Rejects empty objects, unknown categories, and non-boolean values cleanly.
 *
 * @param {object} permissionsInput
 * @returns {Record<string, boolean|null>} Sparse map with validated booleans or null for omitted keys
 */
function validateConsentPatchInput(permissionsInput) {
    if (!permissionsInput || typeof permissionsInput !== "object" || Array.isArray(permissionsInput)) {
        throw new ConsentValidationError("permissions must be an object mapping category keys to booleans.");
    }

    const keys = Object.keys(permissionsInput);
    if (keys.length === 0) {
        throw new ConsentValidationError("At least one consent category boolean must be provided.");
    }

    const patch = {};
    for (const category of CONSENT_CATEGORIES) {
        patch[category] = null;
    }

    for (const key of keys) {
        if (!CONSENT_CATEGORY_SET.has(key)) {
            throw new ConsentValidationError(`Unsupported or unavailable context consent category: '${key}'.`);
        }
        const val = permissionsInput[key];
        if (typeof val !== "boolean") {
            throw new ConsentValidationError(`Consent value for '${key}' must be a strict boolean (true or false).`);
        }
        patch[key] = val;
    }

    return patch;
}

function toConsentDto(userId, row) {
    if (!row) {
        return Object.freeze({
            userId,
            permissions: DEFAULT_DENY_CONSENT,
            isPersisted: false,
            createdAt: null,
            updatedAt: null
        });
    }

    return Object.freeze({
        userId: row.user_id || userId,
        permissions: normalizeConsentPermissions(row),
        isPersisted: true,
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at || null),
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : (row.updated_at || null)
    });
}

/**
 * Retrieves the authenticated user's persisted consent state.
 * Returns default-deny (`isPersisted: false`, all false) if no consent record exists yet.
 * Database errors propagate cleanly so API read/update callers can signal unavailability (503).
 */
async function getConsentByUserId(userId, db = defaultPool) {
    const validUserId = assertValidUserId(userId);
    const client = db || defaultPool;

    const result = await client.query(
        `SELECT user_id, career_profile, skills, experience, career_insights,
                saved_jobs, job_matching, resume_metadata, created_at, updated_at
         FROM ai_context_consent
         WHERE user_id = $1::uuid
         LIMIT 1;`,
        [validUserId]
    );

    return toConsentDto(validUserId, result.rows[0] || null);
}

/**
 * Atomically inserts or updates the authenticated user's context consent preferences.
 * Omitted categories remain unchanged on existing records (or default to FALSE on insert).
 */
async function updateConsentByUserId(userId, permissionsInput, db = defaultPool) {
    const validUserId = assertValidUserId(userId);
    const patch = validateConsentPatchInput(permissionsInput);
    const client = db || defaultPool;

    try {
        const result = await client.query(
            `INSERT INTO ai_context_consent (
                user_id, career_profile, skills, experience, career_insights,
                saved_jobs, job_matching, resume_metadata
             )
             VALUES (
                $1::uuid,
                COALESCE($2::boolean, FALSE),
                COALESCE($3::boolean, FALSE),
                COALESCE($4::boolean, FALSE),
                COALESCE($5::boolean, FALSE),
                COALESCE($6::boolean, FALSE),
                COALESCE($7::boolean, FALSE),
                COALESCE($8::boolean, FALSE)
             )
             ON CONFLICT (user_id) DO UPDATE SET
                career_profile = COALESCE($2::boolean, ai_context_consent.career_profile),
                skills = COALESCE($3::boolean, ai_context_consent.skills),
                experience = COALESCE($4::boolean, ai_context_consent.experience),
                career_insights = COALESCE($5::boolean, ai_context_consent.career_insights),
                saved_jobs = COALESCE($6::boolean, ai_context_consent.saved_jobs),
                job_matching = COALESCE($7::boolean, ai_context_consent.job_matching),
                resume_metadata = COALESCE($8::boolean, ai_context_consent.resume_metadata),
                updated_at = GREATEST(CURRENT_TIMESTAMP, ai_context_consent.created_at)
             RETURNING user_id, career_profile, skills, experience, career_insights,
                       saved_jobs, job_matching, resume_metadata, created_at, updated_at;`,
            [
                validUserId,
                patch.career_profile,
                patch.skills,
                patch.experience,
                patch.career_insights,
                patch.saved_jobs,
                patch.job_matching,
                patch.resume_metadata
            ]
        );

        return toConsentDto(validUserId, result.rows[0]);
    } catch (err) {
        // PostgreSQL 23503: fk_ai_context_consent_user violated (user deleted/non-existent)
        if (err && err.code === "23503") {
            throw new ConsentNotFoundError("Authenticated user account does not exist.");
        }
        throw err;
    }
}

/**
 * Fail-closed permission resolver for CareerChatService.
 * Guarantees default-deny (all false) whenever userId is invalid, no row exists,
 * row values are malformed, or PostgreSQL is unreachable.
 */
async function resolvePermissionsForUser(userId, db = defaultPool, { logger = null } = {}) {
    try {
        const dto = await getConsentByUserId(userId, db);
        return dto.permissions;
    } catch (err) {
        if (logger && typeof logger.warn === "function") {
            logger.warn("[ConsentResolver] Falling back to default-deny due to consent resolution failure.", {
                code: err?.code || "UNKNOWN_ERROR",
                message: err?.message || "Consent lookup failed"
            });
        }
        return DEFAULT_DENY_CONSENT;
    }
}

/**
 * Factory creating a trustedPermissionResolver compatible with frozen CareerChatService.
 */
function createTrustedPermissionResolver({ pool = defaultPool, logger = console } = {}) {
    const db = pool || defaultPool;
    return async function trustedPermissionResolver({ userId } = {}) {
        return resolvePermissionsForUser(userId, db, { logger });
    };
}

module.exports = {
    CONSENT_CATEGORIES,
    CONSENT_CATEGORY_SET,
    DEFAULT_DENY_CONSENT,
    ConsentValidationError,
    ConsentNotFoundError,
    normalizeConsentPermissions,
    validateConsentPatchInput,
    getConsentByUserId,
    updateConsentByUserId,
    resolvePermissionsForUser,
    createTrustedPermissionResolver
};
