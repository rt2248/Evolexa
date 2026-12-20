/**
 * @file aiCareerGoal.model.js
 * @description Persistent PostgreSQL model for user-confirmed career goals and milestones.
 *
 * Phase 1.12-U5 — Career Strategy Workflows & Development Planning.
 *
 * Security & Integrity Invariants:
 * 1. Explicit Confirmation Gate: createGoal() strictly requires `confirmed === true`
 *    so unconfirmed model suggestions or implicit extraction can never persist goals.
 * 2. Strict User Isolation: Every query scopes strictly by validated authenticated userId UUID;
 *    composite FK (goal_id, user_id) -> ai_career_goals(id, user_id) blocks cross-user attachment.
 * 3. Conversation Ownership Verification: Optional conversationId is verified to belong to userId
 *    before association.
 * 4. Atomic Sort Allocation: Adding milestones locks the parent goal row via SELECT ... FOR UPDATE.
 */

const defaultPool = require("../../../configs/db");
const { validateUuid } = require("./aiAdmissionLease.model");

const GOAL_WORKFLOW_TYPES = Object.freeze([
    "transition_plan",
    "interview_prep",
    "skill_roadmap",
    "application_strategy",
    "custom"
]);
const GOAL_WORKFLOW_TYPE_SET = Object.freeze(new Set(GOAL_WORKFLOW_TYPES));

const GOAL_STATUSES = Object.freeze(["active", "paused", "completed", "archived"]);
const GOAL_STATUS_SET = Object.freeze(new Set(GOAL_STATUSES));

const MILESTONE_STATUSES = Object.freeze(["pending", "in_progress", "completed", "blocked"]);
const MILESTONE_STATUS_SET = Object.freeze(new Set(MILESTONE_STATUSES));

const GOAL_BOUNDS = Object.freeze({
    MAX_GOALS_PER_USER: 50,
    MAX_MILESTONES_PER_GOAL: 25,
    MAX_TITLE_LENGTH: 160,
    MAX_SUMMARY_LENGTH: 1000,
    MAX_TARGET_ROLE_LENGTH: 120,
    MAX_PROGRESS_METRIC_LENGTH: 240,
    MAX_MILESTONE_DESCRIPTION_LENGTH: 500,
    MAX_STAGE_LENGTH: 64,
    MAX_SUCCESS_CRITERIA_LENGTH: 240,
    DEFAULT_LIST_LIMIT: 20,
    MAX_LIST_LIMIT: 50
});

const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

class GoalValidationError extends Error {
    constructor(message, { code = "AI_GOAL_INVALID_INPUT", statusCode = 400 } = {}) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.statusCode = statusCode;
    }
}

class GoalNotFoundError extends Error {
    constructor(message = "Career goal not found.", { code = "AI_GOAL_NOT_FOUND", statusCode = 404 } = {}) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.statusCode = statusCode;
    }
}

class GoalConflictError extends Error {
    constructor(message, { code = "AI_GOAL_CONFLICT", statusCode = 409 } = {}) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.statusCode = statusCode;
    }
}

function assertUuid(value, fieldName) {
    try {
        return validateUuid(value, fieldName, true);
    } catch {
        throw new GoalValidationError(`Invalid ${fieldName}.`, {
            code: "AI_GOAL_INVALID_ID"
        });
    }
}

function normalizeRequiredText(value, fieldName, maxLength) {
    if (typeof value !== "string") {
        throw new GoalValidationError(`${fieldName} must be a non-empty string.`);
    }
    const trimmed = value.trim();
    if (!trimmed) {
        throw new GoalValidationError(`${fieldName} cannot be empty.`);
    }
    if (trimmed.length > maxLength) {
        throw new GoalValidationError(`${fieldName} exceeds maximum length of ${maxLength} characters.`);
    }
    return trimmed;
}

function normalizeOptionalText(value, fieldName, maxLength) {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    if (typeof value !== "string") {
        throw new GoalValidationError(`${fieldName} must be a string.`);
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    if (trimmed.length > maxLength) {
        throw new GoalValidationError(`${fieldName} exceeds maximum length of ${maxLength} characters.`);
    }
    return trimmed;
}

function normalizeOptionalDate(value, fieldName) {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    if (typeof value !== "string" || !DATE_ISO_RE.test(value.trim())) {
        throw new GoalValidationError(`${fieldName} must be a valid YYYY-MM-DD date string.`);
    }
    const dateStr = value.trim();
    const parsed = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
        throw new GoalValidationError(`${fieldName} is not a valid calendar date.`);
    }
    return dateStr;
}

function toIsoString(val) {
    if (!val) return null;
    if (val instanceof Date) {
        return Number.isNaN(val.getTime()) ? null : val.toISOString();
    }
    return String(val);
}

function toDateOnlyString(val) {
    if (!val) return null;
    if (val instanceof Date) {
        return Number.isNaN(val.getTime()) ? null : val.toISOString().slice(0, 10);
    }
    return String(val).slice(0, 10);
}

function mapMilestoneRow(row) {
    return Object.freeze({
        id: row.id,
        goalId: row.goal_id,
        title: row.title,
        description: row.description || null,
        stage: row.stage || null,
        successCriteria: row.success_criteria || null,
        status: row.status,
        sortOrder: Number(row.sort_order),
        completedAt: toIsoString(row.completed_at),
        createdAt: toIsoString(row.created_at),
        updatedAt: toIsoString(row.updated_at)
    });
}

function mapGoalRow(row, milestones = []) {
    const totalMilestones = milestones.length;
    const completedMilestones = milestones.filter((m) => m.status === "completed").length;
    const completionPercent = totalMilestones > 0
        ? Math.round((completedMilestones / totalMilestones) * 100)
        : (row.status === "completed" ? 100 : 0);

    return Object.freeze({
        id: row.id,
        userId: row.user_id,
        conversationId: row.conversation_id || null,
        workflowType: row.workflow_type,
        title: row.title,
        summary: row.summary || null,
        targetRole: row.target_role || null,
        status: row.status,
        progressMetric: row.progress_metric || null,
        targetDate: toDateOnlyString(row.target_date),
        milestones: Object.freeze(milestones),
        progress: Object.freeze({
            totalMilestones,
            completedMilestones,
            completionPercent
        }),
        createdAt: toIsoString(row.created_at),
        updatedAt: toIsoString(row.updated_at)
    });
}

async function withTransaction(db, fn) {
    const poolOrClient = db || defaultPool;
    if (typeof poolOrClient.connect === "function") {
        const client = await poolOrClient.connect();
        try {
            await client.query("BEGIN");
            const result = await fn(client);
            await client.query("COMMIT");
            return result;
        } catch (err) {
            try {
                await client.query("ROLLBACK");
            } catch {
                // Ignore rollback cleanup failure
            }
            throw err;
        } finally {
            client.release();
        }
    }
    return fn(poolOrClient);
}

/**
 * Lists authenticated user's career goals with ordered milestones and progress metrics.
 */
async function listGoalsByUserId(userId, options = {}, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");
    const client = db || defaultPool;

    const conditions = ["user_id = $1::uuid"];
    const params = [validUserId];

    if (options.status !== undefined && options.status !== null && options.status !== "") {
        if (!GOAL_STATUS_SET.has(options.status)) {
            throw new GoalValidationError(`Invalid goal status filter: '${options.status}'.`);
        }
        params.push(options.status);
        conditions.push(`status = $${params.length}`);
    }

    if (options.workflowType !== undefined && options.workflowType !== null && options.workflowType !== "") {
        if (!GOAL_WORKFLOW_TYPE_SET.has(options.workflowType)) {
            throw new GoalValidationError(`Invalid workflowType filter: '${options.workflowType}'.`);
        }
        params.push(options.workflowType);
        conditions.push(`workflow_type = $${params.length}`);
    }

    const rawLimit = options.limit !== undefined ? Number(options.limit) : GOAL_BOUNDS.DEFAULT_LIST_LIMIT;
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1
        ? Math.min(rawLimit, GOAL_BOUNDS.MAX_LIST_LIMIT)
        : GOAL_BOUNDS.DEFAULT_LIST_LIMIT;

    const rawOffset = options.offset !== undefined ? Number(options.offset) : 0;
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    params.push(limit);
    const limitIdx = params.length;
    params.push(offset);
    const offsetIdx = params.length;

    const goalsRes = await client.query(
        `SELECT id, user_id, conversation_id, workflow_type, title, summary, target_role,
                status, progress_metric, target_date, created_at, updated_at
         FROM ai_career_goals
         WHERE ${conditions.join(" AND ")}
         ORDER BY updated_at DESC, id DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx};`,
        params
    );

    if (goalsRes.rows.length === 0) {
        return { goals: [], pagination: { limit, offset, hasMore: false } };
    }

    const goalIds = goalsRes.rows.map((r) => r.id);
    const milestonesRes = await client.query(
        `SELECT id, goal_id, title, description, stage, success_criteria,
                status, sort_order, completed_at, created_at, updated_at
         FROM ai_career_goal_milestones
         WHERE user_id = $1::uuid
           AND goal_id = ANY($2::uuid[])
         ORDER BY sort_order ASC, id ASC;`,
        [validUserId, goalIds]
    );

    const byGoal = new Map();
    for (const row of milestonesRes.rows) {
        if (!byGoal.has(row.goal_id)) byGoal.set(row.goal_id, []);
        byGoal.get(row.goal_id).push(mapMilestoneRow(row));
    }

    return {
        goals: goalsRes.rows.map((row) => mapGoalRow(row, byGoal.get(row.id) || [])),
        pagination: {
            limit,
            offset,
            hasMore: goalsRes.rows.length === limit
        }
    };
}

/**
 * Fetches one owned career goal and its milestones, or null if not found/not owned.
 */
async function getGoalById(userId, goalId, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");
    const validGoalId = assertUuid(goalId, "goalId");
    const client = db || defaultPool;

    const goalRes = await client.query(
        `SELECT id, user_id, conversation_id, workflow_type, title, summary, target_role,
                status, progress_metric, target_date, created_at, updated_at
         FROM ai_career_goals
         WHERE id = $1::uuid AND user_id = $2::uuid
         LIMIT 1;`,
        [validGoalId, validUserId]
    );

    if (goalRes.rows.length === 0) return null;

    const milestonesRes = await client.query(
        `SELECT id, goal_id, title, description, stage, success_criteria,
                status, sort_order, completed_at, created_at, updated_at
         FROM ai_career_goal_milestones
         WHERE goal_id = $1::uuid AND user_id = $2::uuid
         ORDER BY sort_order ASC, id ASC;`,
        [validGoalId, validUserId]
    );

    return mapGoalRow(goalRes.rows[0], milestonesRes.rows.map(mapMilestoneRow));
}

function validateMilestoneDraft(raw, index) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new GoalValidationError(`Milestone at index ${index} must be an object.`);
    }
    const status = raw.status !== undefined ? raw.status : "pending";
    if (!MILESTONE_STATUS_SET.has(status)) {
        throw new GoalValidationError(`Invalid milestone status '${status}'.`);
    }
    return {
        title: normalizeRequiredText(raw.title, `milestones[${index}].title`, GOAL_BOUNDS.MAX_TITLE_LENGTH),
        description: normalizeOptionalText(raw.description, `milestones[${index}].description`, GOAL_BOUNDS.MAX_MILESTONE_DESCRIPTION_LENGTH),
        stage: normalizeOptionalText(raw.stage, `milestones[${index}].stage`, GOAL_BOUNDS.MAX_STAGE_LENGTH),
        successCriteria: normalizeOptionalText(raw.successCriteria, `milestones[${index}].successCriteria`, GOAL_BOUNDS.MAX_SUCCESS_CRITERIA_LENGTH),
        status
    };
}

/**
 * Persists a new career goal and optional milestones ONLY when `confirmed === true`.
 */
async function createGoal(userId, input = {}, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");

    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new GoalValidationError("Goal payload must be an object.");
    }

    // Mandatory explicit user confirmation guard (prevents implicit/auto-persisted goals)
    if (input.confirmed !== true) {
        throw new GoalValidationError(
            "Explicit user confirmation (confirmed: true) is required before saving a career goal.",
            { code: "AI_GOAL_CONFIRMATION_REQUIRED" }
        );
    }

    const workflowType = input.workflowType !== undefined ? input.workflowType : "custom";
    if (!GOAL_WORKFLOW_TYPE_SET.has(workflowType)) {
        throw new GoalValidationError(`Unsupported workflowType '${workflowType}'.`);
    }

    const title = normalizeRequiredText(input.title, "title", GOAL_BOUNDS.MAX_TITLE_LENGTH);
    const summary = normalizeOptionalText(input.summary, "summary", GOAL_BOUNDS.MAX_SUMMARY_LENGTH);
    const targetRole = normalizeOptionalText(input.targetRole, "targetRole", GOAL_BOUNDS.MAX_TARGET_ROLE_LENGTH);
    const progressMetric = normalizeOptionalText(input.progressMetric, "progressMetric", GOAL_BOUNDS.MAX_PROGRESS_METRIC_LENGTH);
    const targetDate = normalizeOptionalDate(input.targetDate, "targetDate");
    const conversationId = input.conversationId ? assertUuid(input.conversationId, "conversationId") : null;

    const rawMilestones = input.milestones === undefined ? [] : input.milestones;
    if (!Array.isArray(rawMilestones)) {
        throw new GoalValidationError("milestones must be an array.");
    }
    if (rawMilestones.length > GOAL_BOUNDS.MAX_MILESTONES_PER_GOAL) {
        throw new GoalValidationError(`A goal can have at most ${GOAL_BOUNDS.MAX_MILESTONES_PER_GOAL} milestones.`);
    }
    const milestones = rawMilestones.map((m, idx) => validateMilestoneDraft(m, idx));

    return withTransaction(db, async (client) => {
        const countRes = await client.query(
            `SELECT COUNT(*)::int AS count FROM ai_career_goals WHERE user_id = $1::uuid;`,
            [validUserId]
        );
        if (Number(countRes.rows[0]?.count || 0) >= GOAL_BOUNDS.MAX_GOALS_PER_USER) {
            throw new GoalConflictError(
                `Maximum of ${GOAL_BOUNDS.MAX_GOALS_PER_USER} saved career goals reached. Archive or remove an older goal first.`,
                { code: "AI_GOAL_LIMIT_REACHED" }
            );
        }

        if (conversationId) {
            const convRes = await client.query(
                `SELECT id FROM ai_conversations WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1;`,
                [conversationId, validUserId]
            );
            if (convRes.rows.length === 0) {
                throw new GoalNotFoundError("Referenced conversation was not found.", {
                    code: "AI_GOAL_CONVERSATION_NOT_FOUND"
                });
            }
        }

        const goalRes = await client.query(
            `INSERT INTO ai_career_goals (
                user_id, conversation_id, workflow_type, title, summary,
                target_role, status, progress_metric, target_date
             )
             VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, 'active', $7, $8::date)
             RETURNING id, user_id, conversation_id, workflow_type, title, summary,
                       target_role, status, progress_metric, target_date, created_at, updated_at;`,
            [validUserId, conversationId, workflowType, title, summary, targetRole, progressMetric, targetDate]
        );
        const goalRow = goalRes.rows[0];

        const insertedMilestones = [];
        for (let i = 0; i < milestones.length; i++) {
            const m = milestones[i];
            const msRes = await client.query(
                `INSERT INTO ai_career_goal_milestones (
                    goal_id, user_id, title, description, stage, success_criteria,
                    status, sort_order, completed_at
                 )
                 VALUES (
                    $1::uuid, $2::uuid, $3, $4, $5, $6,
                    $7::varchar, $8::integer,
                    CASE WHEN $7::varchar = 'completed' THEN CURRENT_TIMESTAMP ELSE NULL END
                 )
                 RETURNING id, goal_id, title, description, stage, success_criteria,
                           status, sort_order, completed_at, created_at, updated_at;`,
                [goalRow.id, validUserId, m.title, m.description, m.stage, m.successCriteria, m.status, i + 1]
            );
            insertedMilestones.push(mapMilestoneRow(msRes.rows[0]));
        }

        return mapGoalRow(goalRow, insertedMilestones);
    });
}

/**
 * Updates mutable fields on an owned career goal.
 */
async function updateGoal(userId, goalId, patch = {}, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");
    const validGoalId = assertUuid(goalId, "goalId");

    if (!patch || typeof patch !== "object" || Array.isArray(patch) || Object.keys(patch).length === 0) {
        throw new GoalValidationError("At least one goal field must be provided for update.");
    }

    const allowedKeys = new Set(["title", "summary", "targetRole", "status", "progressMetric", "targetDate", "workflowType"]);
    for (const key of Object.keys(patch)) {
        if (!allowedKeys.has(key)) {
            throw new GoalValidationError(`Unsupported goal update field: '${key}'.`);
        }
    }

    const setClauses = [];
    const params = [validGoalId, validUserId];

    if (Object.prototype.hasOwnProperty.call(patch, "title")) {
        params.push(normalizeRequiredText(patch.title, "title", GOAL_BOUNDS.MAX_TITLE_LENGTH));
        setClauses.push(`title = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "summary")) {
        params.push(normalizeOptionalText(patch.summary, "summary", GOAL_BOUNDS.MAX_SUMMARY_LENGTH));
        setClauses.push(`summary = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "targetRole")) {
        params.push(normalizeOptionalText(patch.targetRole, "targetRole", GOAL_BOUNDS.MAX_TARGET_ROLE_LENGTH));
        setClauses.push(`target_role = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "progressMetric")) {
        params.push(normalizeOptionalText(patch.progressMetric, "progressMetric", GOAL_BOUNDS.MAX_PROGRESS_METRIC_LENGTH));
        setClauses.push(`progress_metric = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "targetDate")) {
        params.push(normalizeOptionalDate(patch.targetDate, "targetDate"));
        setClauses.push(`target_date = $${params.length}::date`);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "workflowType")) {
        if (!GOAL_WORKFLOW_TYPE_SET.has(patch.workflowType)) {
            throw new GoalValidationError(`Invalid workflowType '${patch.workflowType}'.`);
        }
        params.push(patch.workflowType);
        setClauses.push(`workflow_type = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "status")) {
        if (!GOAL_STATUS_SET.has(patch.status)) {
            throw new GoalValidationError(`Invalid goal status '${patch.status}'.`);
        }
        params.push(patch.status);
        setClauses.push(`status = $${params.length}`);
    }

    setClauses.push("updated_at = GREATEST(CURRENT_TIMESTAMP, created_at)");

    const client = db || defaultPool;
    const res = await client.query(
        `UPDATE ai_career_goals
         SET ${setClauses.join(", ")}
         WHERE id = $1::uuid AND user_id = $2::uuid
         RETURNING id, user_id, conversation_id, workflow_type, title, summary,
                   target_role, status, progress_metric, target_date, created_at, updated_at;`,
        params
    );

    if (res.rows.length === 0) return null;

    const msRes = await client.query(
        `SELECT id, goal_id, title, description, stage, success_criteria,
                status, sort_order, completed_at, created_at, updated_at
         FROM ai_career_goal_milestones
         WHERE goal_id = $1::uuid AND user_id = $2::uuid
         ORDER BY sort_order ASC, id ASC;`,
        [validGoalId, validUserId]
    );

    return mapGoalRow(res.rows[0], msRes.rows.map(mapMilestoneRow));
}

/**
 * Deletes an owned career goal (cascades milestones).
 */
async function deleteGoal(userId, goalId, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");
    const validGoalId = assertUuid(goalId, "goalId");
    const client = db || defaultPool;

    const res = await client.query(
        `DELETE FROM ai_career_goals
         WHERE id = $1::uuid AND user_id = $2::uuid
         RETURNING id;`,
        [validGoalId, validUserId]
    );
    return { deleted: res.rows.length > 0 };
}

/**
 * Adds a milestone to an owned goal, allocating sort_order under parent row lock.
 */
async function addMilestone(userId, goalId, input = {}, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");
    const validGoalId = assertUuid(goalId, "goalId");
    const draft = validateMilestoneDraft(input, 0);

    return withTransaction(db, async (client) => {
        const goalRes = await client.query(
            `SELECT id, created_at FROM ai_career_goals
             WHERE id = $1::uuid AND user_id = $2::uuid
             FOR UPDATE;`,
            [validGoalId, validUserId]
        );
        if (goalRes.rows.length === 0) {
            return null;
        }

        const statsRes = await client.query(
            `SELECT COUNT(*)::int AS count, COALESCE(MAX(sort_order), 0)::int AS max_order
             FROM ai_career_goal_milestones
             WHERE goal_id = $1::uuid AND user_id = $2::uuid;`,
            [validGoalId, validUserId]
        );

        const count = Number(statsRes.rows[0]?.count || 0);
        if (count >= GOAL_BOUNDS.MAX_MILESTONES_PER_GOAL) {
            throw new GoalConflictError(
                `A goal can have at most ${GOAL_BOUNDS.MAX_MILESTONES_PER_GOAL} milestones.`,
                { code: "AI_GOAL_MILESTONE_LIMIT_REACHED" }
            );
        }

        const nextOrder = Number(statsRes.rows[0]?.max_order || 0) + 1;
        await client.query(
            `INSERT INTO ai_career_goal_milestones (
                goal_id, user_id, title, description, stage, success_criteria,
                status, sort_order, completed_at
             )
             VALUES (
                $1::uuid, $2::uuid, $3, $4, $5, $6,
                $7::varchar, $8::integer,
                CASE WHEN $7::varchar = 'completed' THEN CURRENT_TIMESTAMP ELSE NULL END
             );`,
            [validGoalId, validUserId, draft.title, draft.description, draft.stage, draft.successCriteria, draft.status, nextOrder]
        );

        const updatedGoalRes = await client.query(
            `UPDATE ai_career_goals
             SET updated_at = GREATEST(CURRENT_TIMESTAMP, created_at)
             WHERE id = $1::uuid AND user_id = $2::uuid
             RETURNING id, user_id, conversation_id, workflow_type, title, summary,
                       target_role, status, progress_metric, target_date, created_at, updated_at;`,
            [validGoalId, validUserId]
        );
        const msRes = await client.query(
            `SELECT id, goal_id, title, description, stage, success_criteria,
                    status, sort_order, completed_at, created_at, updated_at
             FROM ai_career_goal_milestones
             WHERE goal_id = $1::uuid AND user_id = $2::uuid
             ORDER BY sort_order ASC, id ASC;`,
            [validGoalId, validUserId]
        );

        return mapGoalRow(updatedGoalRes.rows[0], msRes.rows.map(mapMilestoneRow));
    });
}

/**
 * Updates an owned milestone and maintains completed_at CHECK atomicity.
 */
async function updateMilestone(userId, goalId, milestoneId, patch = {}, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");
    const validGoalId = assertUuid(goalId, "goalId");
    const validMilestoneId = assertUuid(milestoneId, "milestoneId");

    if (!patch || typeof patch !== "object" || Array.isArray(patch) || Object.keys(patch).length === 0) {
        throw new GoalValidationError("At least one milestone field must be provided for update.");
    }

    const allowedKeys = new Set(["title", "description", "stage", "successCriteria", "status"]);
    for (const key of Object.keys(patch)) {
        if (!allowedKeys.has(key)) {
            throw new GoalValidationError(`Unsupported milestone update field: '${key}'.`);
        }
    }

    return withTransaction(db, async (client) => {
        const setClauses = [];
        const params = [validMilestoneId, validGoalId, validUserId];

        if (Object.prototype.hasOwnProperty.call(patch, "title")) {
            params.push(normalizeRequiredText(patch.title, "title", GOAL_BOUNDS.MAX_TITLE_LENGTH));
            setClauses.push(`title = $${params.length}`);
        }
        if (Object.prototype.hasOwnProperty.call(patch, "description")) {
            params.push(normalizeOptionalText(patch.description, "description", GOAL_BOUNDS.MAX_MILESTONE_DESCRIPTION_LENGTH));
            setClauses.push(`description = $${params.length}`);
        }
        if (Object.prototype.hasOwnProperty.call(patch, "stage")) {
            params.push(normalizeOptionalText(patch.stage, "stage", GOAL_BOUNDS.MAX_STAGE_LENGTH));
            setClauses.push(`stage = $${params.length}`);
        }
        if (Object.prototype.hasOwnProperty.call(patch, "successCriteria")) {
            params.push(normalizeOptionalText(patch.successCriteria, "successCriteria", GOAL_BOUNDS.MAX_SUCCESS_CRITERIA_LENGTH));
            setClauses.push(`success_criteria = $${params.length}`);
        }
        if (Object.prototype.hasOwnProperty.call(patch, "status")) {
            if (!MILESTONE_STATUS_SET.has(patch.status)) {
                throw new GoalValidationError(`Invalid milestone status '${patch.status}'.`);
            }
            params.push(patch.status);
            const statusIdx = params.length;
            setClauses.push(`status = $${statusIdx}::varchar`);
            setClauses.push(`completed_at = CASE WHEN $${statusIdx}::varchar = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP) ELSE NULL END`);
        }

        setClauses.push("updated_at = GREATEST(CURRENT_TIMESTAMP, created_at)");

        const updateRes = await client.query(
            `UPDATE ai_career_goal_milestones
             SET ${setClauses.join(", ")}
             WHERE id = $1::uuid AND goal_id = $2::uuid AND user_id = $3::uuid
             RETURNING id;`,
            params
        );

        if (updateRes.rows.length === 0) return null;

        const goalRes = await client.query(
            `UPDATE ai_career_goals
             SET updated_at = GREATEST(CURRENT_TIMESTAMP, created_at)
             WHERE id = $1::uuid AND user_id = $2::uuid
             RETURNING id, user_id, conversation_id, workflow_type, title, summary,
                       target_role, status, progress_metric, target_date, created_at, updated_at;`,
            [validGoalId, validUserId]
        );
        const msRes = await client.query(
            `SELECT id, goal_id, title, description, stage, success_criteria,
                    status, sort_order, completed_at, created_at, updated_at
             FROM ai_career_goal_milestones
             WHERE goal_id = $1::uuid AND user_id = $2::uuid
             ORDER BY sort_order ASC, id ASC;`,
            [validGoalId, validUserId]
        );

        return mapGoalRow(goalRes.rows[0], msRes.rows.map(mapMilestoneRow));
    });
}

/**
 * Deletes an owned milestone and returns the refreshed parent goal DTO (or null if absent).
 */
async function deleteMilestone(userId, goalId, milestoneId, db = defaultPool) {
    const validUserId = assertUuid(userId, "userId");
    const validGoalId = assertUuid(goalId, "goalId");
    const validMilestoneId = assertUuid(milestoneId, "milestoneId");

    return withTransaction(db, async (client) => {
        const delRes = await client.query(
            `DELETE FROM ai_career_goal_milestones
             WHERE id = $1::uuid AND goal_id = $2::uuid AND user_id = $3::uuid
             RETURNING id;`,
            [validMilestoneId, validGoalId, validUserId]
        );

        if (delRes.rows.length === 0) return null;

        const goalRes = await client.query(
            `UPDATE ai_career_goals
             SET updated_at = GREATEST(CURRENT_TIMESTAMP, created_at)
             WHERE id = $1::uuid AND user_id = $2::uuid
             RETURNING id, user_id, conversation_id, workflow_type, title, summary,
                       target_role, status, progress_metric, target_date, created_at, updated_at;`,
            [validGoalId, validUserId]
        );
        const msRes = await client.query(
            `SELECT id, goal_id, title, description, stage, success_criteria,
                    status, sort_order, completed_at, created_at, updated_at
             FROM ai_career_goal_milestones
             WHERE goal_id = $1::uuid AND user_id = $2::uuid
             ORDER BY sort_order ASC, id ASC;`,
            [validGoalId, validUserId]
        );

        return mapGoalRow(goalRes.rows[0], msRes.rows.map(mapMilestoneRow));
    });
}

module.exports = {
    GOAL_WORKFLOW_TYPES,
    GOAL_STATUSES,
    MILESTONE_STATUSES,
    GOAL_BOUNDS,
    GoalValidationError,
    GoalNotFoundError,
    GoalConflictError,
    listGoalsByUserId,
    getGoalById,
    createGoal,
    updateGoal,
    deleteGoal,
    addMilestone,
    updateMilestone,
    deleteMilestone
};
