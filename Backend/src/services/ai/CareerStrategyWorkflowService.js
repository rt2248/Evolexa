/**
 * @file CareerStrategyWorkflowService.js
 * @description Read-only structured workflow preparation service layered cleanly over
 * Evolexa's existing persisted consent resolver, CareerContextBuilder, deterministic
 * matching/skill-gap utilities, and user-confirmed career goals model.
 *
 * Phase 1.12-U5 — Career Strategy Workflows & Development Planning.
 *
 * Architectural Invariants:
 * 1. Zero Direct LLM Calls: Generates structured, bounded prompts (<= 4000 chars) executed
 *    exclusively through the existing U3/U4 CareerChatService SSE pipeline so admission,
 *    durable dispatch, lease fencing, settlement, and recovery guarantees stay intact.
 * 2. Strict Read-Only Boundary: Never mutates profiles, jobs, listings, or goals.
 *    Returned `suggestedGoalDraft` objects are explicitly `confirmed: false`.
 * 3. Consent-First Enforcement: Resolves persisted permissions server-side via U3
 *    trustedPermissionResolver and calls CareerContextBuilder.buildContext() — never
 *    trusts client permission flags or bypasses sanitizer limits.
 * 4. Anti-Fabrication Discipline: Distinguishes documented evidence, undocumented/empty
 *    fields, and disabled consent categories.
 */

const defaultPool = require("../../configs/db");
const { validateUuid } = require("../../models/files/ai/aiAdmissionLease.model");
const defaultConsentModel = require("../../models/files/ai/aiContextConsent.model");
const defaultGoalModel = require("../../models/files/ai/aiCareerGoal.model");

const MAX_PROMPT_LENGTH = 4000;

const INTERVIEW_STAGES = Object.freeze([
    "Role and company understanding",
    "Technical preparation",
    "Behavioral preparation",
    "Experience-based question preparation",
    "Mock interview practice",
    "Feedback and improvement"
]);

const WORKFLOW_DEFINITIONS = Object.freeze([
    Object.freeze({
        id: "transition_plan",
        label: "Career Transition Planner",
        shortLabel: "Transition Plan",
        description: "Map your current background to a target role, highlight transferable skills, and outline realistic milestones.",
        recommendedCategories: Object.freeze(["career_profile", "skills", "experience", "job_matching"]),
        stages: Object.freeze([
            "Current position & verified strengths",
            "Target role requirements & transferable skills",
            "Skill & qualification gaps",
            "Milestone transition roadmap & challenges"
        ])
    }),
    Object.freeze({
        id: "interview_prep",
        label: "Structured Interview Preparation",
        shortLabel: "Interview Prep",
        description: "Build a 6-stage interview plan with role-relevant technical and STAR behavioral practice grounded in your history.",
        recommendedCategories: Object.freeze(["experience", "skills", "saved_jobs", "job_matching"]),
        stages: INTERVIEW_STAGES
    }),
    Object.freeze({
        id: "skill_roadmap",
        label: "Skill Development Roadmap",
        shortLabel: "Skill Roadmap",
        description: "Turn documented skill gaps into prioritized learning sequences, practical exercises, and measurable criteria.",
        recommendedCategories: Object.freeze(["skills", "job_matching", "career_insights", "saved_jobs"]),
        stages: Object.freeze([
            "Gap prioritization (missing vs undocumented)",
            "Learning sequence & milestones",
            "Practical exercises & portfolio projects",
            "Measurable completion criteria & review cadence"
        ])
    }),
    Object.freeze({
        id: "application_strategy",
        label: "Job Application Strategy",
        shortLabel: "Application Strategy",
        description: "Prioritize saved and matched roles using deterministic match scores, prep requirements, and positioning advice.",
        recommendedCategories: Object.freeze(["saved_jobs", "job_matching", "career_insights", "skills", "resume_metadata"]),
        stages: Object.freeze([
            "Opportunity prioritization & match scores",
            "Pre-application preparation gaps",
            "Role positioning & strengths",
            "Roles to deprioritize & rationale"
        ])
    })
]);

const WORKFLOW_DEFINITION_MAP = Object.freeze(
    WORKFLOW_DEFINITIONS.reduce((acc, def) => {
        acc[def.id] = def;
        return acc;
    }, {})
);

class WorkflowValidationError extends Error {
    constructor(message, { code = "AI_WORKFLOW_INVALID_INPUT", statusCode = 400 } = {}) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.statusCode = statusCode;
    }
}

function sanitizeBriefInput(value, maxLength = 200) {
    if (typeof value !== "string") return "";
    return value.replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function collectMissingSkillsFromContext(categories = {}) {
    const counts = new Map();
    const record = (skill) => {
        if (typeof skill !== "string") return;
        const key = skill.trim().toLowerCase();
        if (!key) return;
        counts.set(key, (counts.get(key) || 0) + 1);
    };

    if (Array.isArray(categories.job_matching)) {
        for (const match of categories.job_matching) {
            if (Array.isArray(match?.missingSkills)) {
                match.missingSkills.forEach(record);
            }
        }
    }
    if (Array.isArray(categories.career_insights?.skillFitSummaries)) {
        for (const fit of categories.career_insights.skillFitSummaries) {
            if (Array.isArray(fit?.missingSkills)) {
                fit.missingSkills.forEach(record);
            }
        }
    }

    return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 6)
        .map(([skill]) => skill);
}

function pickTopOpportunities(categories = {}) {
    if (Array.isArray(categories.job_matching) && categories.job_matching.length > 0) {
        return categories.job_matching.slice(0, 3).map((m) => ({
            title: m.title,
            company: m.company,
            score: m.score,
            tier: m.tier,
            isSavedOpportunity: Boolean(m.isSavedOpportunity),
            missingSkills: Array.isArray(m.missingSkills) ? m.missingSkills.slice(0, 5) : []
        }));
    }
    if (Array.isArray(categories.saved_jobs) && categories.saved_jobs.length > 0) {
        return categories.saved_jobs.slice(0, 3).map((j) => ({
            title: j.role,
            company: j.company,
            score: null,
            tier: null,
            isSavedOpportunity: true,
            missingSkills: []
        }));
    }
    return [];
}

function buildSuggestedGoalDraft({ workflowType, targetRole, company, categories, activeGoalsCount }) {
    const missingSkills = collectMissingSkillsFromContext(categories);
    const opportunities = pickTopOpportunities(categories);
    const focusRole = targetRole || opportunities[0]?.title || "";
    const focusCompany = company || opportunities[0]?.company || "";

    if (workflowType === "transition_plan") {
        const title = focusRole
            ? `Transition toward ${focusRole}`.slice(0, 160)
            : "Define career transition roadmap";
        const milestones = [
            {
                title: "Audit current transferable skills and documented experience",
                stage: "Current position",
                successCriteria: "List top 5 verified strengths supported by completed projects or roles."
            },
            {
                title: missingSkills.length > 0
                    ? `Close priority gap: ${missingSkills.slice(0, 2).join(", ")}`
                    : "Validate target role skill requirements against your profile",
                stage: "Skill gaps",
                successCriteria: "Document each required skill as verified, developing, or undocumented."
            },
            {
                title: "Build one focused proof-of-work project or case study",
                stage: "Transition milestone",
                successCriteria: "Complete a shareable artifact demonstrating target-role competencies."
            }
        ];
        return {
            confirmed: false,
            workflowType,
            title,
            targetRole: focusRole || null,
            summary: focusRole
                ? `Structured transition plan exploring movement into ${focusRole} based on verified account evidence and confirmed milestones.`
                : "Structured transition plan mapping current experience to a target role.",
            progressMetric: "Completed transition milestones and documented target-role evidence",
            milestones
        };
    }

    if (workflowType === "interview_prep") {
        const label = focusCompany && focusRole
            ? `Interview prep: ${focusRole} at ${focusCompany}`
            : focusRole
                ? `Interview prep: ${focusRole}`
                : "Structured interview preparation plan";
        return {
            confirmed: false,
            workflowType,
            title: label.slice(0, 160),
            targetRole: focusRole || null,
            summary: "Six-stage preparation plan covering role context, technical fundamentals, STAR behavioral stories, experience deep-dives, mock practice, and feedback.",
            progressMetric: "6 interview preparation stages practiced and reviewed",
            milestones: INTERVIEW_STAGES.map((stage) => ({
                title: stage,
                stage,
                successCriteria: `Complete focused notes or practice responses for ${stage.toLowerCase()}.`
            }))
        };
    }

    if (workflowType === "skill_roadmap") {
        const primarySkills = missingSkills.slice(0, 3);
        const title = primarySkills.length > 0
            ? `Develop priority skills: ${primarySkills.join(", ")}`.slice(0, 160)
            : focusRole
                ? `Skill roadmap for ${focusRole}`.slice(0, 160)
                : "Build personalized skill development roadmap";
        const milestones = primarySkills.length > 0
            ? primarySkills.map((skill) => ({
                title: `Build practical proficiency in ${skill}`,
                stage: "Skill milestone",
                successCriteria: `Complete one scoped exercise or project applying ${skill} and explain key trade-offs.`
            }))
            : [
                {
                    title: "Identify top 3 missing vs. undocumented skills",
                    stage: "Gap prioritization",
                    successCriteria: "Separate actual learning needs from skills missing only from your profile."
                },
                {
                    title: "Complete one hands-on implementation exercise",
                    stage: "Practice",
                    successCriteria: "Finish and document a concrete technical or domain exercise."
                }
            ];
        return {
            confirmed: false,
            workflowType,
            title,
            targetRole: focusRole || null,
            summary: "Prioritized learning sequence turning verified skill gaps into achievable milestones without assuming unavailable courses or certifications.",
            progressMetric: "Milestones completed with demonstrated practical exercises",
            milestones
        };
    }

    return {
        confirmed: false,
        workflowType: "application_strategy",
        title: focusRole
            ? `Application strategy targeting ${focusRole}`.slice(0, 160)
            : `Job application strategy (${activeGoalsCount + 1})`,
        targetRole: focusRole || null,
        summary: "Structured plan to prioritize saved opportunities using deterministic match scores, prepare before applying, and strengthen positioning.",
        progressMetric: "Priority roles reviewed and tailored applications prepared",
        milestones: [
            {
                title: "Rank saved opportunities by deterministic match score and readiness",
                stage: "Prioritization",
                successCriteria: "Classify roles into Apply Now, Prep First, or Deprioritize with clear rationale."
            },
            {
                title: "Align documented experience highlights with top-priority role",
                stage: "Positioning",
                successCriteria: "Prepare truthful talking points grounded strictly in your real work history."
            },
            {
                title: "Close pre-application preparation gaps for target listings",
                stage: "Preparation",
                successCriteria: "Review role requirements and verify resume readiness before applying."
            }
        ]
    };
}

function buildWorkflowPrompt({
    workflowDef,
    targetRole,
    company,
    focusNotes,
    timeframe,
    missingConsentCategories,
    incompleteDataNotes,
    activeGoals,
    categories
}) {
    const lines = [];
    const headerTarget = targetRole && company
        ? ` for ${targetRole} at ${company}`
        : targetRole
            ? ` for ${targetRole}`
            : company
                ? ` targeting ${company}`
                : "";

    lines.push(`Run the **${workflowDef.label}** workflow${headerTarget}.`);
    if (timeframe) {
        lines.push(`Target timeframe: ${timeframe}.`);
    }
    if (focusNotes) {
        lines.push(`Additional user context/goals: ${focusNotes}`);
    }

    if (Array.isArray(activeGoals) && activeGoals.length > 0) {
        const goalTitles = activeGoals.slice(0, 3).map((g) => `"${g.title}" (${g.progress.completedMilestones}/${g.progress.totalMilestones} milestones)`).join("; ");
        lines.push(`Confirmed active career goals to keep aligned with: ${goalTitles}.`);
    }

    if (workflowDef.id === "transition_plan") {
        lines.push(
            "",
            "Please produce a structured transition plan covering:",
            "1. Current verified position vs. target role requirements (separate verified account data from assumptions).",
            "2. Transferable skills and documented experience that carry over directly.",
            "3. Missing skills vs. undocumented profile items (do not assume absence means inability).",
            "4. Realistic transition opportunities and key challenges.",
            "5. Milestone-based learning and preparation roadmap with measurable completion checks.",
            "Do not invent qualifications, achievements, or certifications."
        );
    } else if (workflowDef.id === "interview_prep") {
        lines.push(
            "",
            "Please structure the interview preparation across these exact 6 stages:",
            ...INTERVIEW_STAGES.map((stage, i) => `${i + 1}. ${stage}`),
            "",
            "Include role-relevant technical and STAR behavioral questions, explain what interviewers assess, map answer structures strictly to documented experience (never invent personal achievements), and invite me to submit draft answers for constructive feedback and mock follow-ups."
        );
    } else if (workflowDef.id === "skill_roadmap") {
        lines.push(
            "",
            "Please build a prioritized skill development roadmap covering:",
            "1. Priority skills to develop (distinguish deterministic skill gaps from skills merely undocumented in my profile).",
            "2. Ordered learning sequence broken into achievable milestones.",
            "3. Practical hands-on exercises and portfolio project ideas.",
            "4. Measurable completion criteria and progress-review cadence.",
            "Do not invent specific paid course availability, schedules, or certifications."
        );
    } else if (workflowDef.id === "application_strategy") {
        lines.push(
            "",
            "Please create a structured job application strategy covering:",
            "1. Opportunity prioritization using existing Evolexa deterministic match scores and tiers (keep numeric scores distinct from qualitative advice).",
            "2. What to prepare before applying to top-priority roles.",
            "3. Relevant documented skills and experience to highlight for positioning.",
            "4. Clear rationale for any unsuitable or lower-fit opportunities.",
            "5. Read-only reminder: provide strategic guidance only; do not assume applications were submitted or records updated."
        );
    }

    if (missingConsentCategories.length > 0) {
        lines.push(
            "",
            `Note: These recommended categories are currently disabled in Data Access Settings: ${missingConsentCategories.join(", ")}. Please explicitly acknowledge what cannot be inspected and do not fabricate missing data.`
        );
    }

    if (incompleteDataNotes.length > 0) {
        lines.push(`Data availability notes: ${incompleteDataNotes.join(" ")}`);
    }

    const opportunities = pickTopOpportunities(categories);
    if (workflowDef.id === "application_strategy" && opportunities.length > 0 && !company && !targetRole) {
        lines.push(
            `Opportunities available in context include: ${opportunities.map((o) => `${o.title} at ${o.company}`).join(", ")}.`
        );
    }

    const assembled = lines.join("\n").trim();
    return assembled.length > MAX_PROMPT_LENGTH ? assembled.slice(0, MAX_PROMPT_LENGTH - 3).trim() + "..." : assembled;
}

class CareerStrategyWorkflowService {
    constructor({
        pool = defaultPool,
        careerContextBuilder,
        consentModel = defaultConsentModel,
        goalModel = defaultGoalModel
    } = {}) {
        if (!careerContextBuilder || typeof careerContextBuilder.buildContext !== "function") {
            throw new TypeError("CareerStrategyWorkflowService requires careerContextBuilder with buildContext().");
        }
        this._pool = pool || defaultPool;
        this._careerContextBuilder = careerContextBuilder;
        this._consentModel = consentModel || defaultConsentModel;
        this._goalModel = goalModel || defaultGoalModel;
    }

    listWorkflowDefinitions() {
        return WORKFLOW_DEFINITIONS;
    }

    /**
     * Prepares a read-only structured workflow session using the user's real persisted consent
     * and existing CareerContextBuilder without executing direct provider calls or saving goals.
     */
    async prepareWorkflowSession({ userId, workflowType, inputs = {} } = {}) {
        let validUserId;
        try {
            validUserId = validateUuid(userId, "userId", true);
        } catch {
            throw new WorkflowValidationError("Invalid authenticated user identifier.");
        }

        const workflowDef = WORKFLOW_DEFINITION_MAP[workflowType];
        if (!workflowDef) {
            throw new WorkflowValidationError(
                `Unsupported workflowType '${workflowType}'. Expected one of: ${WORKFLOW_DEFINITIONS.map((w) => w.id).join(", ")}.`
            );
        }

        const safeInputs = inputs && typeof inputs === "object" && !Array.isArray(inputs) ? inputs : {};
        const targetRole = sanitizeBriefInput(safeInputs.targetRole, 120);
        const company = sanitizeBriefInput(safeInputs.company, 120);
        const timeframe = sanitizeBriefInput(safeInputs.timeframe, 60);
        const focusNotes = sanitizeBriefInput(safeInputs.focusNotes, 400);

        // 1. Resolve real persisted consent server-side (fail-closed default-deny)
        const permissions = await this._consentModel.resolvePermissionsForUser(validUserId, this._pool);

        // 2. Determine which recommended categories are disabled by user consent
        const missingConsentCategories = workflowDef.recommendedCategories.filter(
            (cat) => permissions[cat] !== true
        );

        // 3. Build bounded sanitized context exclusively via existing CareerContextBuilder
        let sanitizedContext = null;
        let contextUnavailable = false;
        try {
            sanitizedContext = await this._careerContextBuilder.buildContext({
                userId: validUserId,
                permissions
            });
        } catch {
            contextUnavailable = true;
            sanitizedContext = { categories: {}, categoryStatuses: {} };
        }

        const categories = sanitizedContext?.categories || {};
        const statuses = sanitizedContext?.categoryStatuses || {};

        const incompleteDataNotes = [];
        if (contextUnavailable) {
            incompleteDataNotes.push("Authorized account data sources were temporarily unavailable.");
        }
        if (permissions.skills && (!Array.isArray(categories.skills) || categories.skills.length === 0)) {
            incompleteDataNotes.push("No skills are currently documented in your profile (undocumented does not mean absent).");
        }
        if (permissions.experience && (!Array.isArray(categories.experience) || categories.experience.length === 0)) {
            incompleteDataNotes.push("No work experience entries are currently saved in your profile.");
        }
        if (permissions.saved_jobs && (!Array.isArray(categories.saved_jobs) || categories.saved_jobs.length === 0)) {
            incompleteDataNotes.push("No saved or tracked jobs are currently recorded.");
        }
        if (permissions.job_matching && (!Array.isArray(categories.job_matching) || categories.job_matching.length === 0)) {
            incompleteDataNotes.push("No deterministic job-match results are currently available.");
        }
        if (permissions.resume_metadata && categories.resume_metadata?.hasResume === false) {
            incompleteDataNotes.push("No resume metadata is currently uploaded.");
        }

        // 4. Load user's own confirmed active goals for conversational continuity
        let activeGoals = [];
        try {
            const goalsRes = await this._goalModel.listGoalsByUserId(
                validUserId,
                { status: "active", limit: 5 },
                this._pool
            );
            activeGoals = goalsRes.goals || [];
        } catch {
            activeGoals = [];
        }

        const prompt = buildWorkflowPrompt({
            workflowDef,
            targetRole,
            company,
            focusNotes,
            timeframe,
            missingConsentCategories,
            incompleteDataNotes,
            activeGoals,
            categories
        });

        const suggestedGoalDraft = buildSuggestedGoalDraft({
            workflowType: workflowDef.id,
            targetRole,
            company,
            categories,
            activeGoalsCount: activeGoals.length
        });

        const enabledRecommendedCategories = workflowDef.recommendedCategories.filter(
            (cat) => permissions[cat] === true && statuses[cat] !== "FAILED_DEGRADED"
        );

        return {
            workflow: workflowDef,
            prompt,
            suggestedGoalDraft,
            evidenceSummary: {
                enabledRecommendedCategories,
                missingConsentCategories,
                incompleteDataNotes,
                topOpportunities: pickTopOpportunities(categories),
                priorityMissingSkills: collectMissingSkillsFromContext(categories),
                activeGoalsCount: activeGoals.length,
                requiresConfirmationToSaveGoal: true
            }
        };
    }
}

module.exports = {
    CareerStrategyWorkflowService,
    WorkflowValidationError,
    WORKFLOW_DEFINITIONS,
    INTERVIEW_STAGES
};
