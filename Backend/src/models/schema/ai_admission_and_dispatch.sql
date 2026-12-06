-- Migration: Evolexa Career Strategist AI Admission & Dispatch Subsystem
-- Milestone: Phase 1.3 - Unit 1: Database Foundation
-- File: Backend/src/models/schema/ai_admission_and_dispatch.sql
--
-- Lock Hierarchy Invariant:
-- Level 1: ai_admission_instance_lease (Singleton row)
-- Level 2: ai_usage_requests
-- Level 3: ai_dispatch_attempts

-- -----------------------------------------------------------------------------
-- 1. Singleton Instance Lease Table (Level 1)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_admission_instance_lease (
    lease_name VARCHAR(64) PRIMARY KEY,
    instance_id VARCHAR(128) NOT NULL,
    lease_epoch BIGINT NOT NULL DEFAULT 1,
    lease_state VARCHAR(32) NOT NULL DEFAULT 'active',
    owner_token UUID NOT NULL DEFAULT gen_random_uuid(),
    heartbeat_cadence_seconds INTEGER NOT NULL DEFAULT 10,
    lease_ttl_seconds INTEGER NOT NULL DEFAULT 45,
    acquired_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    lease_expires_at TIMESTAMPTZ NOT NULL,
    draining_started_at TIMESTAMPTZ NULL,
    released_at TIMESTAMPTZ NULL,

    -- Constraint 1: Strict singleton identity enforcement
    CONSTRAINT chk_singleton_lease_name 
        CHECK (lease_name = 'admission_coordinator'),

    -- Constraint 2: Strictly positive monotonic epoch
    CONSTRAINT chk_lease_epoch_positive 
        CHECK (lease_epoch > 0),

    -- Constraint 3: Valid lifecycle state transition domain
    CONSTRAINT chk_lease_state_valid 
        CHECK (lease_state IN ('active', 'draining', 'released')),

    -- Constraint 4: Draining timestamp populated iff state is draining
    CONSTRAINT chk_draining_timestamp 
        CHECK (
            (lease_state = 'draining' AND draining_started_at IS NOT NULL) OR 
            (lease_state <> 'draining' AND draining_started_at IS NULL)
        ),

    -- Constraint 5: Strictly positive cadence and TTL
    CONSTRAINT chk_lease_cadence_ttl_positive 
        CHECK (heartbeat_cadence_seconds > 0 AND lease_ttl_seconds > 0),

    -- Constraint 6: Static chronological timestamp ordering
    CONSTRAINT chk_lease_timestamps_ordering 
        CHECK (last_heartbeat_at >= acquired_at AND lease_expires_at >= last_heartbeat_at)
);

-- -----------------------------------------------------------------------------
-- 2. AI Usage Requests Table (Level 2)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_usage_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    correlation_id VARCHAR(128) NOT NULL,
    requested_tokens_reserved INTEGER NOT NULL DEFAULT 1,
    priority_tier VARCHAR(32) NOT NULL DEFAULT 'standard',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Foreign Key: Enforce strict RESTRICT to prevent accidental cascade drops
    CONSTRAINT fk_usage_requests_user 
        FOREIGN KEY (user_id) 
        REFERENCES users(id) 
        ON DELETE RESTRICT,

    -- Correlation ID uniqueness
    CONSTRAINT uq_usage_requests_correlation_id 
        UNIQUE (correlation_id),

    -- Constraint 7: Token reservation strictly positive
    CONSTRAINT chk_tokens_reserved_positive 
        CHECK (requested_tokens_reserved > 0)
);

-- Dedicated index for user-scoped timeline queries
CREATE INDEX IF NOT EXISTS idx_requests_user_created 
    ON ai_usage_requests(user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 3. AI Dispatch Attempts Table (Level 3)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_dispatch_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usage_request_id UUID NOT NULL,
    attempt_sequence INTEGER NOT NULL DEFAULT 1,
    instance_id VARCHAR(128) NOT NULL,
    attempt_state VARCHAR(32) NOT NULL DEFAULT 'prepared',
    provider_outcome_state VARCHAR(32) NULL,
    hold_reason VARCHAR(64) NULL,
    quarantined_until TIMESTAMPTZ NULL,
    dispatch_attempt_started_at TIMESTAMPTZ NULL,
    settled_at TIMESTAMPTZ NULL,
    resolved_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Foreign Key: Enforce strict RESTRICT to preserve Level 2 -> Level 3 lock order
    CONSTRAINT fk_attempts_request_id 
        FOREIGN KEY (usage_request_id) 
        REFERENCES ai_usage_requests(id) 
        ON DELETE RESTRICT,

    -- Composite uniqueness: Exactly one record per attempt sequence per request
    CONSTRAINT uq_attempts_request_sequence 
        UNIQUE (usage_request_id, attempt_sequence),

    -- Constraint 8: Valid attempt state domain
    CONSTRAINT chk_attempt_state_valid 
        CHECK (attempt_state IN ('prepared', 'dispatched_pending', 'transport_settled')),

    -- Constraint 9: Valid provider outcome state domain
    CONSTRAINT chk_provider_outcome_state_valid 
        CHECK (
            provider_outcome_state IS NULL OR 
            provider_outcome_state IN ('succeeded_complete', 'failed_non_transmission', 'failed_uncertain_transport')
        ),

    -- Constraint 10: dispatch_attempt_started_at NULL in prepared; NOT NULL otherwise
    CONSTRAINT chk_started_at_consistency 
        CHECK (
            (attempt_state = 'prepared' AND dispatch_attempt_started_at IS NULL) OR 
            (attempt_state <> 'prepared' AND dispatch_attempt_started_at IS NOT NULL)
        ),

    -- Constraint 11: Atomic terminal state resolution (all 3 NULL in active states; all 3 NOT NULL in transport_settled)
    CONSTRAINT chk_terminal_state_resolution_atomic 
        CHECK (
            (attempt_state <> 'transport_settled' AND settled_at IS NULL AND resolved_at IS NULL AND provider_outcome_state IS NULL) OR 
            (attempt_state = 'transport_settled' AND settled_at IS NOT NULL AND resolved_at IS NOT NULL AND provider_outcome_state IS NOT NULL)
        ),

    -- Constraint 12: Quarantine and hold integrity (strictly paired with failed_uncertain_transport; forbidden otherwise)
    CONSTRAINT chk_hold_quarantine_integrity 
        CHECK (
            (provider_outcome_state = 'failed_uncertain_transport' AND quarantined_until IS NOT NULL AND hold_reason IS NOT NULL) OR 
            (provider_outcome_state <> 'failed_uncertain_transport' AND quarantined_until IS NULL AND hold_reason IS NULL) OR 
            (provider_outcome_state IS NULL AND quarantined_until IS NULL AND hold_reason IS NULL)
        ),

    -- Constraint 13: Prepared attempts can never be quarantined or held
    CONSTRAINT chk_quarantine_consistency 
        CHECK (attempt_state <> 'prepared' OR (quarantined_until IS NULL AND hold_reason IS NULL))
);

-- Operational Indexes for Level 3 Dispatch Attempts
CREATE INDEX IF NOT EXISTS idx_attempts_pending_dispatch 
    ON ai_dispatch_attempts(attempt_state) 
    WHERE attempt_state = 'dispatched_pending';

CREATE INDEX IF NOT EXISTS idx_attempts_quarantine_active 
    ON ai_dispatch_attempts(quarantined_until) 
    WHERE quarantined_until IS NOT NULL;
