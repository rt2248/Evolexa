-- Migration: Evolexa Career Strategist User Context Consent Subsystem
-- Milestone: Phase 1.12-U3 - User-Controlled Context Consent & Grounded Advisory
-- File: Backend/src/models/schema/ai_context_consent.sql
--
-- Design Invariants:
-- 1. All 7 fetchable career context categories default strictly to FALSE (default-deny).
-- 2. Strict 1:1 authenticated user ownership via user_id PRIMARY KEY -> users(id) ON DELETE CASCADE.
-- 3. Unavailable/unimplemented categories (education, job_preferences) are intentionally omitted.
-- 4. Chronological timestamp invariant ensures updated_at >= created_at.

CREATE TABLE IF NOT EXISTS ai_context_consent (
    user_id UUID PRIMARY KEY,
    career_profile BOOLEAN NOT NULL DEFAULT FALSE,
    skills BOOLEAN NOT NULL DEFAULT FALSE,
    experience BOOLEAN NOT NULL DEFAULT FALSE,
    career_insights BOOLEAN NOT NULL DEFAULT FALSE,
    saved_jobs BOOLEAN NOT NULL DEFAULT FALSE,
    job_matching BOOLEAN NOT NULL DEFAULT FALSE,
    resume_metadata BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_ai_context_consent_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT chk_ai_context_consent_timestamps
        CHECK (updated_at >= created_at)
);
