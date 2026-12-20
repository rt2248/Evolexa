-- Migration: Evolexa Career Strategist Goals & Milestones Persistence
-- Milestone: Phase 1.12-U5 - Career Strategy Workflows & Development Planning
-- File: Backend/src/models/schema/ai_career_goals.sql
--
-- Design Invariants:
-- 1. Goals are explicitly confirmed by the authenticated user before persistence (no auto-memory).
-- 2. Engine-enforced cross-user isolation on milestones via composite foreign key:
--    (goal_id, user_id) -> ai_career_goals(id, user_id) ON DELETE CASCADE.
-- 3. Optional conversation_id link uses ON DELETE SET NULL so deleting a chat never destroys goals.
-- 4. Bounded text lengths, explicit workflow/status enums, and completed_at atomicity CHECK.

-- -----------------------------------------------------------------------------
-- 1. Career Goals Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_career_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    conversation_id UUID,
    workflow_type VARCHAR(32) NOT NULL DEFAULT 'custom',
    title VARCHAR(160) NOT NULL,
    summary VARCHAR(1000),
    target_role VARCHAR(120),
    status VARCHAR(24) NOT NULL DEFAULT 'active',
    progress_metric VARCHAR(240),
    target_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_ai_career_goals_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_ai_career_goals_conversation
        FOREIGN KEY (conversation_id)
        REFERENCES ai_conversations(id)
        ON DELETE SET NULL,

    CONSTRAINT uq_ai_career_goals_id_user_id
        UNIQUE (id, user_id),

    CONSTRAINT chk_ai_career_goals_workflow_type
        CHECK (workflow_type IN ('transition_plan', 'interview_prep', 'skill_roadmap', 'application_strategy', 'custom')),

    CONSTRAINT chk_ai_career_goals_status
        CHECK (status IN ('active', 'paused', 'completed', 'archived')),

    CONSTRAINT chk_ai_career_goals_title_non_empty
        CHECK (char_length(btrim(title)) > 0 AND char_length(title) <= 160),

    CONSTRAINT chk_ai_career_goals_timestamps
        CHECK (updated_at >= created_at)
);

CREATE INDEX IF NOT EXISTS idx_ai_career_goals_user_status_updated
    ON ai_career_goals (user_id, status, updated_at DESC, id DESC);

-- -----------------------------------------------------------------------------
-- 2. Career Goal Milestones Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_career_goal_milestones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    goal_id UUID NOT NULL,
    user_id UUID NOT NULL,
    title VARCHAR(160) NOT NULL,
    description VARCHAR(500),
    stage VARCHAR(64),
    success_criteria VARCHAR(240),
    status VARCHAR(24) NOT NULL DEFAULT 'pending',
    sort_order INTEGER NOT NULL DEFAULT 1,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_ai_career_goal_milestones_goal_user
        FOREIGN KEY (goal_id, user_id)
        REFERENCES ai_career_goals(id, user_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_ai_career_goal_milestones_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT chk_ai_career_goal_milestones_status
        CHECK (status IN ('pending', 'in_progress', 'completed', 'blocked')),

    CONSTRAINT chk_ai_career_goal_milestones_title_non_empty
        CHECK (char_length(btrim(title)) > 0 AND char_length(title) <= 160),

    CONSTRAINT chk_ai_career_goal_milestones_sort_positive
        CHECK (sort_order >= 1),

    CONSTRAINT chk_ai_career_goal_milestones_completed_atomicity
        CHECK (
            (status = 'completed' AND completed_at IS NOT NULL)
            OR (status <> 'completed' AND completed_at IS NULL)
        ),

    CONSTRAINT chk_ai_career_goal_milestones_timestamps
        CHECK (updated_at >= created_at)
);

CREATE INDEX IF NOT EXISTS idx_ai_career_goal_milestones_goal_order
    ON ai_career_goal_milestones (goal_id, sort_order ASC, id ASC);
