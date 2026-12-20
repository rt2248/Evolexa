/**
 * @file CareerContextBuilder.js
 * @description Bounded, permission-aware, least-privilege career context builder
 * for the Evolexa Career Strategist chatbot.
 *
 * Phase 1.11 — Unit 2: Bounded Career Context Builder & Privacy Sanitizer.
 *
 * Architecture Invariants:
 * 1. Authenticated Identity Boundary: userId must be a valid UUID supplied by trusted server auth
 *    context (req.user.userId). Never accepts client-supplied userId overrides.
 * 2. Default-Deny Permissions: All categories default to denied. Only explicit boolean `true`
 *    in trusted server-side permissions authorizes retrieval. Never trusts client permission flags.
 * 3. Least-Privilege Column Projection & Bounded SQL: Queries explicitly select only safe columns
 *    with deterministic ORDER BY and SQL LIMIT parameters. Never retrieves jobs.notes,
 *    user_resumes.storage_filename, user_resumes.original_filename, users.email, or password hashes.
 * 4. Ephemeral & Production Pool Compatibility: Uses injected pool cleanly for targeted queries,
 *    or explicitly injected model test doubles when supplied.
 * 5. Graceful Partial Degradation vs. Total Abort: Individual optional category query failures
 *    degrade to FAILED_DEGRADED while total failure of all permitted categories aborts (HTTP 503).
 */

const defaultPool = require("../../../configs/db");
const { validateUuid } = require("../../../models/files/ai/aiAdmissionLease.model");
const defaultExperienceCalculator = require("../../../utils/experienceCalculator");
const defaultJobMatchingEngine = require("../../../utils/jobMatchingEngine");
const { parseAndClassifyListing, computeMatchFit } = require("../../../utils/skillMatcher");
const { AiConfigurationError } = require("../contracts/errors/AiConfigurationError");
const {
    CONTEXT_BOUNDS,
    SUPPORTED_CATEGORIES,
    SUPPORTED_CATEGORY_SET,
    sanitizeCareerContext
} = require("./CareerContextSanitizer");

const UNAVAILABLE_CATEGORIES = Object.freeze(new Set(["education", "job_preferences"]));
const MAX_MATCH_CANDIDATE_LISTINGS = 50;

const STAGE_LABELS = Object.freeze({
    saved: "Saved",
    applied: "Applied",
    oa: "Online Assessment",
    interview: "Interview",
    offer: "Offer",
    accepted: "Accepted",
    rejected: "Rejected"
});

const ACTIVE_STATUSES = Object.freeze(["saved", "applied", "oa", "interview", "offer"]);
const CLOSED_STATUSES = Object.freeze(["accepted", "rejected"]);

class CareerContextBuilder {
    /**
     * @param {Object} [dependencies]
     * @param {import('pg').Pool} [dependencies.pool=defaultPool] - PostgreSQL connection pool.
     * @param {Object|null} [dependencies.profileModel=null] - Optional custom/mocked profile model.
     * @param {Object|null} [dependencies.insightsModel=null] - Optional custom/mocked insights model.
     * @param {Object|null} [dependencies.resumeModel=null] - Optional custom/mocked resume model.
     * @param {Object} [dependencies.experienceCalculator=defaultExperienceCalculator]
     * @param {Object} [dependencies.jobMatchingEngine=defaultJobMatchingEngine]
     */
    constructor({
        pool = defaultPool,
        profileModel = null,
        insightsModel = null,
        resumeModel = null,
        experienceCalculator = defaultExperienceCalculator,
        jobMatchingEngine = defaultJobMatchingEngine
    } = {}) {
        this._pool = pool || defaultPool;
        this._customProfileModel = profileModel;
        this._customInsightsModel = insightsModel;
        this._customResumeModel = resumeModel;
        this._experienceCalculator = experienceCalculator || defaultExperienceCalculator;
        this._jobMatchingEngine = jobMatchingEngine || defaultJobMatchingEngine;
    }

    /**
     * Validates authenticated user UUID before executing any database queries.
     * Throws AiConfigurationError(AI_CONTEXT_INVALID_USER) on invalid or missing identity.
     * @private
     */
    _validateAuthenticatedUserId(userId) {
        try {
            return validateUuid(userId, "userId", true);
        } catch (err) {
            throw new AiConfigurationError("Invalid or missing authenticated userId for context retrieval.", {
                code: "AI_CONTEXT_INVALID_USER",
                statusCode: 400,
                originalError: err,
                diagnosticContext: { reason: "AI_CONTEXT_INVALID_USER" }
            });
        }
    }

    /**
     * Resolves trusted server-side permissions with strict default-deny semantics.
     * Ignores unknown keys and rejects non-boolean truthy values safely.
     * @private
     */
    _resolvePermissions(permissions, auditWarnings) {
        const resolved = {};
        for (const cat of SUPPORTED_CATEGORIES) {
            resolved[cat] = false;
        }

        if (permissions === undefined || permissions === null) {
            return resolved;
        }

        if (typeof permissions !== "object" || Array.isArray(permissions)) {
            auditWarnings.push("INVALID_PERMISSIONS_POLICY");
            return resolved;
        }

        for (const key of Object.keys(permissions)) {
            if (!SUPPORTED_CATEGORY_SET.has(key)) {
                auditWarnings.push("UNKNOWN_PERMISSION_CATEGORY_IGNORED");
                continue;
            }

            const rawFlag = permissions[key];
            if (typeof rawFlag !== "boolean") {
                auditWarnings.push(`MALFORMED_PERMISSION_FLAG:${key}`);
                resolved[key] = false;
                continue;
            }

            resolved[key] = rawFlag === true;
        }

        return resolved;
    }

    /**
     * Queries only the strictly required profile columns for permitted categories.
     * Never calls getProfileByUsername() and never queries email, location, or passwords.
     * @private
     */
    async _fetchProfileSlice(userId, { needHeadline, needBio, needSkills, needExperience }) {
        if (this._customProfileModel && typeof this._customProfileModel.getProfileByUserId === "function") {
            const profile = await this._customProfileModel.getProfileByUserId(userId);
            if (!profile) return null;
            if (profile.id && profile.id !== userId) {
                throw new AiConfigurationError("Profile ownership mismatch detected.", {
                    code: "AI_CONTEXT_INVALID_USER",
                    statusCode: 403
                });
            }
            return profile;
        }

        const cols = [];
        if (needHeadline) cols.push("headline");
        if (needBio) cols.push("bio");
        if (needSkills) cols.push("COALESCE(skills, '[]'::jsonb) AS skills");
        if (needExperience) cols.push("COALESCE(experience, '[]'::jsonb) AS experience");

        if (cols.length === 0) return null;

        const res = await this._pool.query(
            `SELECT ${cols.join(", ")}
             FROM user_profiles
             WHERE user_id = $1::uuid
             LIMIT 1;`,
            [userId]
        );
        return res.rows[0] || null;
    }

    /**
     * Fetches bounded, column-projected tracked/saved jobs for the authenticated user.
     * Optionally extracts listing-linked skills via deterministic skillMatcher,
     * falling back cleanly if add_to_tracker columns/tables are absent.
     * Never selects jobs.notes, jobs.link, or jobs.resume_used.
     * @private
     */
    async _fetchBoundedSavedJobs(userId) {
        try {
            const res = await this._pool.query(
                `SELECT
                    j.company, j.role, j.status, j.job_type, j.work_mode, j.applied_date, j.deadline,
                    (j.source_listing_id IS NOT NULL) AS is_listing_linked,
                    jl.requirements,
                    COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
                 FROM jobs j
                 LEFT JOIN job_listings jl ON jl.id = j.source_listing_id
                 LEFT JOIN listing_tags lt ON lt.listing_id = jl.id
                 LEFT JOIN tags t ON t.id = lt.tag_id
                 WHERE j.user_id = $1::uuid
                 GROUP BY j.id, jl.id
                 ORDER BY j.updated_at DESC, j.created_at DESC, j.id DESC
                 LIMIT $2;`,
                [userId, CONTEXT_BOUNDS.MAX_SAVED_JOBS_COUNT]
            );
            return (res.rows || []).map((row) => {
                const isLinked = Boolean(row.is_listing_linked);
                const hasListingMeta =
                    isLinked &&
                    ((Array.isArray(row.tags) && row.tags.length > 0) ||
                        (Array.isArray(row.requirements) && row.requirements.length > 0));
                const requiredSkills = hasListingMeta
                    ? parseAndClassifyListing(row.tags || [], row.requirements || []).identifiableSkills
                    : [];
                return {
                    company: row.company,
                    role: row.role,
                    status: row.status,
                    job_type: row.job_type,
                    work_mode: row.work_mode,
                    applied_date: row.applied_date,
                    deadline: row.deadline,
                    isListingLinked: isLinked,
                    requiredSkills
                };
            });
        } catch (err) {
            if (err && (err.code === "42703" || err.code === "42P01")) {
                const fallbackRes = await this._pool.query(
                    `SELECT company, role, status, job_type, work_mode, applied_date, deadline
                     FROM jobs
                     WHERE user_id = $1::uuid
                     ORDER BY updated_at DESC, created_at DESC, id DESC
                     LIMIT $2;`,
                    [userId, CONTEXT_BOUNDS.MAX_SAVED_JOBS_COUNT]
                );
                return fallbackRes.rows || [];
            }
            throw err;
        }
    }

    /**
     * Computes deterministic bounded insights against injected insightsModel or pool.
     * @private
     */
    async _fetchCareerInsights(userId) {
        if (this._customInsightsModel) {
            const [summary, pipeline, skillFit] = await Promise.all([
                this._customInsightsModel.getInsightsSummary(userId, { range: "all" }),
                this._customInsightsModel.getPipelineSnapshot(userId),
                typeof this._customInsightsModel.getSkillFitAnalytics === "function"
                    ? this._customInsightsModel.getSkillFitAnalytics(userId)
                    : Promise.resolve(null)
            ]);

            return {
                volumeMetrics: summary?.volumeMetrics,
                snapshotMetrics: summary?.snapshotMetrics,
                staleCount: summary?.staleAlerts?.staleCount || 0,
                activeStages: pipeline?.activeSegment?.stages || [],
                closedStages: pipeline?.closedSegment?.stages || [],
                skillCoverage: skillFit?.coverage || null,
                ruleBasedInsights: summary?.ruleBasedInsights || [],
                skillFitSummaries: skillFit?.jobFitSummaries || []
            };
        }

        // Aggregate job metrics from pool scoped strictly to userId
        const [metricsRes, staleCountRes, stageRes, coverageRes, linkedRes, skillsRes] = await Promise.all([
            this._pool.query(
                `SELECT
                    COUNT(*)::int AS total_tracked,
                    COUNT(*) FILTER (WHERE status != 'saved')::int AS total_submitted,
                    COUNT(*) FILTER (WHERE status IN ('applied', 'oa', 'interview'))::int AS active_in_pipeline,
                    COUNT(*) FILTER (WHERE status = 'interview')::int AS interviews_in_progress,
                    COUNT(*) FILTER (WHERE status = 'offer')::int AS pending_offers,
                    COUNT(*) FILTER (WHERE status IN ('offer', 'accepted'))::int AS cumulative_offers,
                    COUNT(*) FILTER (WHERE status = 'rejected')::int AS cumulative_rejections,
                    COUNT(*) FILTER (WHERE status = 'saved')::int AS saved_count
                 FROM jobs
                 WHERE user_id = $1::uuid;`,
                [userId]
            ),
            this._pool.query(
                `SELECT COUNT(*)::int AS stale_count
                 FROM jobs j
                 LEFT JOIN LATERAL (
                     SELECT MAX(changed_at) AS stage_entered_at
                     FROM job_status_history
                     WHERE job_id = j.id AND user_id = j.user_id AND to_status = j.status
                 ) h ON true
                 WHERE j.user_id = $1::uuid
                   AND j.status IN ('applied', 'oa')
                   AND (NOW() - COALESCE(h.stage_entered_at, j.applied_date::timestamptz, j.created_at)) >= INTERVAL '14 days';`,
                [userId]
            ),
            this._pool.query(
                `SELECT status, COUNT(*)::int AS count
                 FROM jobs
                 WHERE user_id = $1::uuid
                 GROUP BY status;`,
                [userId]
            ),
            this._pool.query(
                `SELECT
                    COUNT(*)::int AS total_tracked,
                    COUNT(*) FILTER (WHERE source_listing_id IS NOT NULL)::int AS listing_linked
                 FROM jobs
                 WHERE user_id = $1::uuid;`,
                [userId]
            ),
            this._pool.query(
                `SELECT
                    j.company, j.role, j.status,
                    jl.requirements,
                    COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
                 FROM jobs j
                 JOIN job_listings jl ON jl.id = j.source_listing_id
                 LEFT JOIN listing_tags lt ON lt.listing_id = jl.id
                 LEFT JOIN tags t ON t.id = lt.tag_id
                 WHERE j.user_id = $1::uuid
                 GROUP BY j.id, jl.id
                 ORDER BY j.updated_at DESC, j.created_at DESC
                 LIMIT $2;`,
                [userId, CONTEXT_BOUNDS.MAX_SKILL_FIT_COUNT]
            ),
            this._pool.query(
                `SELECT COALESCE(skills, '[]'::jsonb) AS skills
                 FROM user_profiles
                 WHERE user_id = $1::uuid
                 LIMIT 1;`,
                [userId]
            )
        ]);

        const m = metricsRes.rows[0] || {};
        const trackedOpportunities = Number(m.total_tracked) || 0;
        const submittedApplications = Number(m.total_submitted) || 0;
        const activeInPipeline = Number(m.active_in_pipeline) || 0;
        const interviewsInProgress = Number(m.interviews_in_progress) || 0;
        const pendingOffers = Number(m.pending_offers) || 0;
        const cumulativeOffers = Number(m.cumulative_offers) || 0;
        const cumulativeRejections = Number(m.cumulative_rejections) || 0;
        const savedCount = Number(m.saved_count) || 0;
        const staleCount = Number(staleCountRes.rows[0]?.stale_count) || 0;

        const countsByStatus = {};
        for (const row of stageRes.rows) {
            countsByStatus[row.status] = Number(row.count) || 0;
        }

        let totalActive = 0;
        const activeStagesRaw = ACTIVE_STATUSES.map((status) => {
            const count = countsByStatus[status] || 0;
            totalActive += count;
            return { status, label: STAGE_LABELS[status], count };
        });

        let totalClosed = 0;
        const closedStagesRaw = CLOSED_STATUSES.map((status) => {
            const count = countsByStatus[status] || 0;
            totalClosed += count;
            return { status, label: STAGE_LABELS[status], count };
        });

        const snapshotTotal = totalActive + totalClosed;
        const addPct = (stage) => ({
            ...stage,
            percentage: snapshotTotal > 0 ? Number(((stage.count / snapshotTotal) * 100).toFixed(1)) : 0
        });

        const ruleBasedInsights = [];
        if (staleCount > 0) {
            ruleBasedInsights.push({
                type: "warning",
                title: `${staleCount} Stale Application${staleCount > 1 ? "s" : ""} Detected`,
                message: `You have ${staleCount} application${staleCount > 1 ? "s" : ""} in Applied or OA with no activity for over 14 days.`
            });
        }
        if (interviewsInProgress > 0) {
            ruleBasedInsights.push({
                type: "positive",
                title: "Active Interview Loop",
                message: `You currently have ${interviewsInProgress} interview${interviewsInProgress > 1 ? "s" : ""} in progress.`
            });
        }
        if (pendingOffers > 0) {
            ruleBasedInsights.push({
                type: "positive",
                title: `${pendingOffers} Offer${pendingOffers > 1 ? "s" : ""} Received`,
                message: `You have ${pendingOffers} offer${pendingOffers > 1 ? "s" : ""} awaiting your response.`
            });
        }
        if (savedCount >= 5 && (submittedApplications === 0 || savedCount > submittedApplications * 1.5)) {
            ruleBasedInsights.push({
                type: "tip",
                title: "Convert Saved Opportunities",
                message: `You have ${savedCount} saved opportunities ready for review.`
            });
        }
        if (trackedOpportunities === 0) {
            ruleBasedInsights.push({
                type: "info",
                title: "Start Tracking Opportunities",
                message: "Add jobs from the Job Search board or your tracker to unlock pipeline analytics."
            });
        }

        const cov = coverageRes.rows[0] || {};
        const totalTrackedJobs = Number(cov.total_tracked) || 0;
        const listingLinkedJobs = Number(cov.listing_linked) || 0;
        const unlinkedJobs = Math.max(0, totalTrackedJobs - listingLinkedJobs);
        const coveragePercentage =
            totalTrackedJobs > 0 ? Number(((listingLinkedJobs / totalTrackedJobs) * 100).toFixed(1)) : 0;

        const userSkills = Array.isArray(skillsRes.rows[0]?.skills) ? skillsRes.rows[0].skills : [];
        const skillFitSummaries = linkedRes.rows.map((row) => {
            const classification = parseAndClassifyListing(row.tags || [], row.requirements || []);
            const fit = computeMatchFit(userSkills, classification.identifiableSkills);
            return {
                company: row.company,
                role: row.role,
                status: row.status,
                matchedSkills: fit.matchedSkills,
                missingSkills: fit.missingSkills,
                matchPercentage: fit.matchPercentage
            };
        });

        return {
            volumeMetrics: {
                trackedOpportunities,
                submittedApplications,
                cumulativeOffers,
                cumulativeRejections
            },
            snapshotMetrics: {
                activeInPipeline,
                interviewsInProgress,
                pendingOffers
            },
            staleCount,
            activeStages: activeStagesRaw.map(addPct),
            closedStages: closedStagesRaw.map(addPct),
            skillCoverage: {
                totalTrackedJobs,
                listingLinkedJobs,
                unlinkedJobs,
                coveragePercentage
            },
            ruleBasedInsights,
            skillFitSummaries
        };
    }

    /**
     * Fetches bounded recent listings (and saved-linked opportunities when saved_jobs is permitted)
     * and scores deterministically via jobMatchingEngine.
     * Never exposes user physical location to the matcher, and never leaks saved-job linkage when denied.
     * @private
     */
    async _fetchJobMatches(candidateProfile, userId = null, { includeSavedOpportunities = false } = {}) {
        const runStandardMatchesQuery = () =>
            this._pool.query(
                `SELECT
                    jl.id, jl.title, jl.company, jl.job_type, jl.work_mode, jl.experience_level,
                    jl.posted_date, jl.requirements,
                    COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
                 FROM job_listings jl
                 LEFT JOIN listing_tags lt ON lt.listing_id = jl.id
                 LEFT JOIN tags t ON t.id = lt.tag_id
                 GROUP BY jl.id
                 ORDER BY jl.posted_date DESC, jl.id ASC
                 LIMIT $1;`,
                [MAX_MATCH_CANDIDATE_LISTINGS]
            );

        let res;
        if (includeSavedOpportunities && userId) {
            try {
                res = await this._pool.query(
                    `SELECT
                        jl.id, jl.title, jl.company, jl.job_type, jl.work_mode, jl.experience_level,
                        jl.posted_date, jl.requirements,
                        COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags,
                        EXISTS (
                            SELECT 1 FROM jobs j
                            WHERE j.user_id = $2::uuid AND j.source_listing_id = jl.id
                        ) AS is_saved_opportunity
                     FROM job_listings jl
                     LEFT JOIN listing_tags lt ON lt.listing_id = jl.id
                     LEFT JOIN tags t ON t.id = lt.tag_id
                     GROUP BY jl.id
                     ORDER BY is_saved_opportunity DESC, jl.posted_date DESC, jl.id ASC
                     LIMIT $1;`,
                    [MAX_MATCH_CANDIDATE_LISTINGS, userId]
                );
            } catch (err) {
                if (err && (err.code === "42703" || err.code === "42P01")) {
                    res = await runStandardMatchesQuery();
                } else {
                    throw err;
                }
            }
        } else {
            res = await runStandardMatchesQuery();
        }

        const safeCandidate = {
            headline: candidateProfile?.headline || "",
            skills: Array.isArray(candidateProfile?.skills) ? candidateProfile.skills : [],
            experience: Array.isArray(candidateProfile?.experience) ? candidateProfile.experience : [],
            location: ""
        };

        const { TIERS, scoreListing } = this._jobMatchingEngine;
        const scored = [];

        for (const row of res.rows) {
            const isSaved = includeSavedOpportunities && Boolean(row.is_saved_opportunity);
            const listing = {
                id: row.id,
                title: row.title,
                company: row.company,
                location: "",
                jobType: row.job_type,
                workMode: row.work_mode,
                experienceLevel: row.experience_level,
                postedDate: row.posted_date,
                requirements: row.requirements,
                tags: row.tags
            };

            const match = scoreListing(safeCandidate, listing);
            if (
                !isSaved &&
                (match.score <= 0 ||
                    match.tier === TIERS.EXCLUDED ||
                    match.tier === TIERS.ONBOARDING_BASELINE)
            ) {
                continue;
            }

            const entry = {
                id: row.id,
                postedDate: row.posted_date,
                rawScore: match.rawScore,
                title: row.title,
                company: row.company,
                jobType: row.job_type,
                workMode: row.work_mode,
                experienceLevel: row.experience_level,
                score: match.score,
                tier: match.tier,
                matchedSkills: match.breakdown?.skills?.matchedSkills || [],
                transferableMatches: match.breakdown?.skills?.transferableMatches || [],
                missingSkills: match.breakdown?.skills?.missingSkills || [],
                scoreBreakdown: {
                    evaluatedDimensions: match.evidence?.evaluatedDimensions || [],
                    applicableCoverage: match.evidence?.applicableCoverage ?? null,
                    evaluatedFit: match.evaluatedFit ?? null,
                    skillsEarned: match.breakdown?.skills?.earned ?? null,
                    skillsMax: match.breakdown?.skills?.max ?? null,
                    seniorityEarned: match.breakdown?.seniority?.earned ?? null,
                    seniorityMax: match.breakdown?.seniority?.max ?? null,
                    candidateLevel: match.breakdown?.seniority?.candidateLevel || null,
                    listingLevel: match.breakdown?.seniority?.listingLevel || null,
                    titleEarned: match.breakdown?.title?.earned ?? null,
                    titleMax: match.breakdown?.title?.max ?? null,
                    titleMatchType: match.breakdown?.title?.matchType || null
                }
            };
            if (isSaved) {
                entry.isSavedOpportunity = true;
            }

            scored.push(entry);
        }

        scored.sort((a, b) => {
            if (Boolean(b.isSavedOpportunity) !== Boolean(a.isSavedOpportunity)) {
                return b.isSavedOpportunity ? 1 : -1;
            }
            if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
            const timeA = a.postedDate ? new Date(a.postedDate).getTime() : 0;
            const timeB = b.postedDate ? new Date(b.postedDate).getTime() : 0;
            if (timeB !== timeA) return timeB - timeA;
            return String(a.id).localeCompare(String(b.id));
        });

        return scored.slice(0, CONTEXT_BOUNDS.MAX_JOB_MATCHES_COUNT);
    }

    /**
     * Fetches resume upload status metadata only (excludes original_filename, storage_filename, contents).
     * @private
     */
    async _fetchResumeMetadata(userId) {
        if (this._customResumeModel && typeof this._customResumeModel.getResumeByUserId === "function") {
            const row = await this._customResumeModel.getResumeByUserId(userId);
            if (!row) {
                return { hasResume: false, mimeType: null, fileSizeBytes: null, uploadedAt: null };
            }
            return {
                hasResume: true,
                mimeType: row.mime_type || row.mimeType || "application/pdf",
                fileSizeBytes: row.file_size ?? row.fileSize ?? null,
                uploadedAt: row.created_at || row.uploadedAt || null
            };
        }

        const res = await this._pool.query(
            `SELECT mime_type, file_size, created_at
             FROM user_resumes
             WHERE user_id = $1::uuid
             LIMIT 1;`,
            [userId]
        );
        if (res.rows.length === 0) {
            return { hasResume: false, mimeType: null, fileSizeBytes: null, uploadedAt: null };
        }
        const row = res.rows[0];
        return {
            hasResume: true,
            mimeType: row.mime_type,
            fileSizeBytes: row.file_size !== null && row.file_size !== undefined ? Number(row.file_size) : null,
            uploadedAt: row.created_at
        };
    }

    /**
     * Builds a bounded, privacy-sanitized, immutable CareerContextDTO for the authenticated user.
     *
     * @param {Object} params
     * @param {string} params.userId - Authenticated server user UUID (never client-supplied).
     * @param {Record<string, boolean>} [params.permissions] - Trusted server-side category opt-ins.
     * @param {Object} [params.options]
     * @param {number} [params.options.maxBytes=12288] - Optional UTF-8 serialized byte limit.
     * @returns {Promise<{
     *   schemaVersion: string,
     *   trustBoundary: string,
     *   categories: object,
     *   categoryStatuses: object,
     *   auditMetadata: object
     * }>}
     */
    async buildContext({ userId, permissions, options = {} } = {}) {
        // 1. Validate authenticated user UUID before executing any SQL
        const validUserId = this._validateAuthenticatedUserId(userId);

        const auditWarnings = [];
        // 2. Resolve permissions strictly with default-deny (ignores any options.permissions/userId)
        const resolvedPermissions = this._resolvePermissions(permissions, auditWarnings);

        const rawContextByCategory = {};
        const categoryStatuses = {};

        let attemptedCategoriesCount = 0;
        let failedCategoriesCount = 0;

        // Track unavailable categories upfront
        for (const cat of UNAVAILABLE_CATEGORIES) {
            if (resolvedPermissions[cat]) {
                categoryStatuses[cat] = "UNAVAILABLE_NO_SOURCE";
            } else {
                categoryStatuses[cat] = "DENIED_BY_POLICY";
            }
        }

        // Mark explicitly denied fetchable categories
        const fetchableCategories = [
            "career_profile",
            "skills",
            "experience",
            "career_insights",
            "saved_jobs",
            "job_matching",
            "resume_metadata"
        ];

        for (const cat of fetchableCategories) {
            if (!resolvedPermissions[cat]) {
                categoryStatuses[cat] = "DENIED_BY_POLICY";
            }
        }

        // Determine if any profile-backed category is permitted
        const needProfileSlice =
            resolvedPermissions.career_profile ||
            resolvedPermissions.skills ||
            resolvedPermissions.experience ||
            resolvedPermissions.job_matching;

        let profileRow = null;
        let profileFetchFailed = false;

        if (needProfileSlice) {
            try {
                profileRow = await this._fetchProfileSlice(validUserId, {
                    needHeadline: resolvedPermissions.career_profile || resolvedPermissions.job_matching,
                    needBio: resolvedPermissions.career_profile,
                    needSkills: resolvedPermissions.skills || resolvedPermissions.job_matching,
                    needExperience:
                        resolvedPermissions.career_profile ||
                        resolvedPermissions.experience ||
                        resolvedPermissions.job_matching
                });
            } catch (err) {
                profileFetchFailed = true;
                // Re-throw security/ownership mismatches immediately
                if (err instanceof AiConfigurationError && err.code === "AI_CONTEXT_INVALID_USER") {
                    throw err;
                }
            }
        }

        // Populate profile-derived categories
        if (resolvedPermissions.career_profile) {
            attemptedCategoriesCount++;
            if (profileFetchFailed) {
                failedCategoriesCount++;
                categoryStatuses.career_profile = "FAILED_DEGRADED";
                auditWarnings.push("CATEGORY_QUERY_FAILED:career_profile");
            } else {
                const yoe = profileRow
                    ? this._experienceCalculator.calculateYearsOfExperienceFromHistory(profileRow.experience)
                    : 0;
                rawContextByCategory.career_profile = {
                    headline: profileRow?.headline || "",
                    summary: profileRow?.bio || null,
                    yearsOfExperience: yoe
                };
            }
        }

        if (resolvedPermissions.skills) {
            attemptedCategoriesCount++;
            if (profileFetchFailed) {
                failedCategoriesCount++;
                categoryStatuses.skills = "FAILED_DEGRADED";
                auditWarnings.push("CATEGORY_QUERY_FAILED:skills");
            } else {
                rawContextByCategory.skills = Array.isArray(profileRow?.skills) ? profileRow.skills : [];
            }
        }

        if (resolvedPermissions.experience) {
            attemptedCategoriesCount++;
            if (profileFetchFailed) {
                failedCategoriesCount++;
                categoryStatuses.experience = "FAILED_DEGRADED";
                auditWarnings.push("CATEGORY_QUERY_FAILED:experience");
            } else {
                rawContextByCategory.experience = Array.isArray(profileRow?.experience)
                    ? profileRow.experience
                    : [];
            }
        }

        // Execute independent permitted category queries concurrently
        const tasks = [];

        if (resolvedPermissions.career_insights) {
            attemptedCategoriesCount++;
            tasks.push(
                this._fetchCareerInsights(validUserId)
                    .then((insights) => {
                        rawContextByCategory.career_insights = insights;
                    })
                    .catch(() => {
                        failedCategoriesCount++;
                        categoryStatuses.career_insights = "FAILED_DEGRADED";
                        auditWarnings.push("CATEGORY_QUERY_FAILED:career_insights");
                    })
            );
        }

        if (resolvedPermissions.saved_jobs) {
            attemptedCategoriesCount++;
            tasks.push(
                this._fetchBoundedSavedJobs(validUserId)
                    .then((jobs) => {
                        rawContextByCategory.saved_jobs = jobs;
                    })
                    .catch(() => {
                        failedCategoriesCount++;
                        categoryStatuses.saved_jobs = "FAILED_DEGRADED";
                        auditWarnings.push("CATEGORY_QUERY_FAILED:saved_jobs");
                    })
            );
        }

        if (resolvedPermissions.job_matching) {
            attemptedCategoriesCount++;
            if (profileFetchFailed) {
                failedCategoriesCount++;
                categoryStatuses.job_matching = "FAILED_DEGRADED";
                auditWarnings.push("CATEGORY_QUERY_FAILED:job_matching");
            } else {
                tasks.push(
                    this._fetchJobMatches(profileRow, validUserId, {
                        includeSavedOpportunities: Boolean(resolvedPermissions.saved_jobs)
                    })
                        .then((matches) => {
                            rawContextByCategory.job_matching = matches;
                        })
                        .catch(() => {
                            failedCategoriesCount++;
                            categoryStatuses.job_matching = "FAILED_DEGRADED";
                            auditWarnings.push("CATEGORY_QUERY_FAILED:job_matching");
                        })
                );
            }
        }

        if (resolvedPermissions.resume_metadata) {
            attemptedCategoriesCount++;
            tasks.push(
                this._fetchResumeMetadata(validUserId)
                    .then((meta) => {
                        rawContextByCategory.resume_metadata = meta;
                    })
                    .catch(() => {
                        failedCategoriesCount++;
                        categoryStatuses.resume_metadata = "FAILED_DEGRADED";
                        auditWarnings.push("CATEGORY_QUERY_FAILED:resume_metadata");
                    })
            );
        }

        if (tasks.length > 0) {
            await Promise.all(tasks);
        }

        // Total failure of ALL permitted queries aborts fail-closed
        if (attemptedCategoriesCount > 0 && failedCategoriesCount === attemptedCategoriesCount) {
            throw new AiConfigurationError(
                "All permitted career context data sources failed to load due to database unavailability.",
                {
                    code: "AI_CONTEXT_DATA_UNAVAILABLE",
                    statusCode: 503,
                    isOperational: true,
                    diagnosticContext: {
                        reason: "ALL_PERMITTED_SOURCES_FAILED",
                        attemptedCategoriesCount
                    }
                }
            );
        }

        // Delegate allowlisting, PII redaction, byte budget enforcement, and deep-freezing to sanitizer
        return sanitizeCareerContext(rawContextByCategory, {
            maxBytes: options?.maxBytes,
            categoryStatuses,
            auditWarnings
        });
    }
}

module.exports = {
    CareerContextBuilder
};
