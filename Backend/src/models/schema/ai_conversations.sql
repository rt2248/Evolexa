-- Migration: Evolexa Career Strategist Conversation & Message Persistence Subsystem
-- Milestone: Phase 1.11 - Unit 1: Conversation Schema & Persistence Model Foundation
-- File: Backend/src/models/schema/ai_conversations.sql
--
-- Design Invariants:
-- 1. Strictly decoupled from frozen Unit 1 admission/dispatch tables
--    (ai_admission_instance_lease, ai_usage_requests, ai_dispatch_attempts).
-- 2. Engine-enforced cross-user integrity via composite foreign key:
--    (conversation_id, user_id) -> ai_conversations(id, user_id) ON DELETE CASCADE.
-- 3. Deterministic per-conversation ordering via transactionally allocated turn_sequence.
-- 4. Persisted roles restricted strictly to 'user' and 'assistant'; server system prompts are never stored.
-- 5. Non-null, non-empty correlation_id with per-conversation (conversation_id, correlation_id, role) uniqueness.

-- -----------------------------------------------------------------------------
-- 1. Conversations Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    title VARCHAR(120) NOT NULL DEFAULT 'New Career Strategy Chat',
    next_turn_sequence INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Direct user ownership with clean account cascade
    CONSTRAINT fk_ai_conversations_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    -- Composite uniqueness target supporting composite child ownership FK
    CONSTRAINT uq_ai_conversations_id_user_id
        UNIQUE (id, user_id),

    -- Non-empty, trimmed bounded conversation title
    CONSTRAINT chk_ai_conversations_title_non_empty
        CHECK (char_length(btrim(title)) > 0 AND char_length(title) <= 120),

    -- Strictly positive next turn allocator counter
    CONSTRAINT chk_ai_conversations_next_turn_positive
        CHECK (next_turn_sequence >= 1),

    -- Chronological timestamp consistency
    CONSTRAINT chk_ai_conversations_timestamps
        CHECK (updated_at >= created_at)
);

-- Paginated user-scoped conversation listing ordered by most recently updated
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_updated
    ON ai_conversations(user_id, updated_at DESC, id DESC);

-- -----------------------------------------------------------------------------
-- 2. Conversation Messages Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_conversation_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL,
    user_id UUID NOT NULL,
    turn_sequence INTEGER NOT NULL,
    role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    correlation_id VARCHAR(128) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Composite FK guarantees message user_id matches parent conversation's owner
    CONSTRAINT fk_ai_conv_messages_conv_user
        FOREIGN KEY (conversation_id, user_id)
        REFERENCES ai_conversations(id, user_id)
        ON DELETE CASCADE,

    -- Direct FK to users for relational completeness
    CONSTRAINT fk_ai_conv_messages_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    -- Unique, monotonically increasing sequence within each conversation
    CONSTRAINT uq_ai_conv_messages_turn_seq
        UNIQUE (conversation_id, turn_sequence),

    -- Turn sequence must be strictly positive
    CONSTRAINT chk_ai_conv_messages_turn_positive
        CHECK (turn_sequence > 0),

    -- Only conversational participant roles may be persisted
    CONSTRAINT chk_ai_conv_messages_role_valid
        CHECK (role IN ('user', 'assistant')),

    -- Valid message lifecycle status values
    CONSTRAINT chk_ai_conv_messages_status_valid
        CHECK (status IN ('completed', 'aborted', 'failed')),

    -- User messages must always carry status 'completed'
    CONSTRAINT chk_ai_conv_messages_user_status
        CHECK (role <> 'user' OR status = 'completed'),

    -- Content length ceiling and non-emptiness requirement for completed turns
    CONSTRAINT chk_ai_conv_messages_content_bounds
        CHECK (
            char_length(content) <= 32768
            AND (status <> 'completed' OR char_length(btrim(content)) > 0)
        ),

    -- Correlation ID is NOT NULL and must be non-empty / bounded
    CONSTRAINT chk_ai_conv_messages_corr_non_empty
        CHECK (
            correlation_id IS NOT NULL
            AND char_length(btrim(correlation_id)) > 0
            AND char_length(correlation_id) <= 128
        )
);

-- Primary bounded chronological history retrieval index
CREATE INDEX IF NOT EXISTS idx_ai_conv_messages_history
    ON ai_conversation_messages(conversation_id, turn_sequence DESC);

-- Partial unique index for per-turn correlation deduplication scoped per conversation and role
CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_conv_messages_corr_role
    ON ai_conversation_messages(conversation_id, correlation_id, role)
    WHERE correlation_id IS NOT NULL;
