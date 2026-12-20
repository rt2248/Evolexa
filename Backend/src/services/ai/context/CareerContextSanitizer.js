/**
 * @file CareerContextSanitizer.js
 * @description Deterministic, pure in-memory privacy sanitizer, PII scrubber,
 * prompt-injection boundary normalizer, and UTF-8 byte-budget enforcer for
 * conversational career context.
 *
 * Phase 1.11 — Unit 2: Bounded Career Context Builder & Privacy Sanitizer.
 *
 * Architectural & Privacy Invariants:
 * 1. Strict Allowlisting: Only explicitly approved category names and field names survive.
 *    Never spreads raw database rows or passes unexpected nested objects.
 * 2. Sensitive Data Exclusion: Explicitly omits credentials, tokens, hashes, account IDs,
 *    locations, resume filenames/paths/contents, jobs.notes, social links, and contact PII.
 * 3. Deterministic PII Redaction: Scrubs detectable emails, phone numbers, URLs, IPv4 addresses,
 *    street addresses, SSNs, payment cards, API keys, and Bearer tokens without corrupting
 *    ordinary career terms (e.g., Node.js, C++, CI/CD, 50k req/s).
 * 4. Untrusted Content Boundary: Delimiter neutralization does NOT prevent prompt injection on its own.
 *    All serialized career context remains strictly untrusted read-only user data that U3 must place
 *    inside clearly separated data delimiters with explicit provider instructions.
 * 5. Exact UTF-8 Byte Budget: Enforces the 12,288-byte ceiling on serialized UTF-8 bytes using
 *    priority-based truncation, failing closed with AI_CONTEXT_SIZE_EXCEEDED if skeleton exceeds budget.
 * 6. Immutability: Input objects are never mutated; output DTO and nested structures are deep-frozen.
 */

const { BOUNDS } = require("../sanitizers/telemetryMinimizer");
const { AiConfigurationError } = require("../contracts/errors/AiConfigurationError");

const SCHEMA_VERSION = "1.0.0";
const TRUST_BOUNDARY_TAG = "UNTRUSTED_READ_ONLY_CAREER_DATA";

const SUPPORTED_CATEGORIES = Object.freeze([
    "career_profile",
    "skills",
    "experience",
    "career_insights",
    "saved_jobs",
    "job_matching",
    "resume_metadata",
    "education",
    "job_preferences"
]);

const SUPPORTED_CATEGORY_SET = Object.freeze(new Set(SUPPORTED_CATEGORIES));

const CONTEXT_BOUNDS = Object.freeze({
    MAX_SERIALIZED_BYTES: 12288,
    MAX_HEADLINE_LENGTH: BOUNDS.MAX_HEADLINE_LENGTH, // 120
    MAX_SUMMARY_LENGTH: BOUNDS.MAX_NOTES_LENGTH,   // 1000
    MAX_SKILLS_COUNT: BOUNDS.MAX_SKILLS_COUNT,     // 50
    MAX_SKILL_LENGTH: BOUNDS.MAX_SKILL_LENGTH,     // 40
    MAX_EXPERIENCE_COUNT: 8,
    MAX_EXPERIENCE_DESCRIPTION_LENGTH: 300,
    MAX_SAVED_JOBS_COUNT: 10,
    MAX_JOB_MATCHES_COUNT: 5,
    MAX_INSIGHTS_COUNT: 5,
    MAX_SKILL_FIT_COUNT: 5,
    MAX_SHORT_TEXT_LENGTH: 120,
    MAX_DATE_STRING_LENGTH: 32,
    MAX_EXPERIENCE_YEARS: BOUNDS.MAX_EXPERIENCE_YEARS // 70
});

/**
 * Recursively deep-freezes plain objects and arrays.
 * @private
 */
function deepFreeze(obj) {
    if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) {
        return obj;
    }
    Object.freeze(obj);
    for (const key of Object.getOwnPropertyNames(obj)) {
        const val = obj[key];
        if (val && typeof val === "object") {
            deepFreeze(val);
        }
    }
    return obj;
}

/**
 * Normalizes newlines, strips control characters, and neutralizes known instruction-like delimiters.
 * Note: This hardens data framing only; it does not prevent prompt injection by itself.
 *
 * @param {string} text
 * @returns {string}
 */
function cleanControlCharsAndDelimiters(text) {
    if (typeof text !== "string") return "";

    let cleaned = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    // Strip non-printable ASCII control characters except tab and newline
    cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
    // Neutralize XML-style instruction/role/boundary tags
    cleaned = cleaned.replace(
        /<\/?(?:system|instruction|instructions|prompt|admin|context|output|assistant|developer|tool_call|untrusted_read_only_career_data)[^>]*>/gi,
        "[TAG]"
    );
    // Neutralize markdown code fences targeting system/instruction roles
    cleaned = cleaned.replace(
        /```(?:system|instruction|instructions|prompt|developer|admin)\b/gi,
        "```untrusted"
    );

    return cleaned.trim();
}

/**
 * Deterministically scrubs PII patterns from free-text career fields while preserving
 * ordinary career vocabulary (e.g., Node.js, React.js, CI/CD, C++, C#, version numbers).
 *
 * @param {string} text
 * @param {Set<string>} redactionTypes
 * @returns {string}
 */
function scrubFreeTextPii(text, redactionTypes) {
    if (typeof text !== "string" || text.length === 0) return "";

    let result = text;

    // 1. Email addresses
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    if (emailRegex.test(result)) {
        redactionTypes.add("email");
        result = result.replace(emailRegex, "[REDACTED_EMAIL]");
    }

    // 2. Phone numbers (explicitly labeled or structured 10-digit/international patterns)
    const phoneLabeledRegex = /(?:\b(?:phone|tel|mobile|cell|fax|contact)[:\s]+)[+\d\s().-]{7,20}\b/gi;
    if (phoneLabeledRegex.test(result)) {
        redactionTypes.add("phone");
        result = result.replace(phoneLabeledRegex, "[REDACTED_PHONE]");
    }

    const phoneStructuredRegex = /(?:\+\d{1,3}[-.\s])?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g;
    if (phoneStructuredRegex.test(result)) {
        redactionTypes.add("phone");
        result = result.replace(phoneStructuredRegex, "[REDACTED_PHONE]");
    }

    // 3. URLs and social handles (preserves framework names like Node.js or React.js)
    const urlRegex = /https?:\/\/[^\s"'<>]+|www\.[^\s"'<>]+/gi;
    if (urlRegex.test(result)) {
        redactionTypes.add("url");
        result = result.replace(urlRegex, "[REDACTED_URL]");
    }

    const socialHandleRegex =
        /(?:github|linkedin|twitter|x|instagram|facebook)\.com\/[a-zA-Z0-9_.-]+/gi;
    if (socialHandleRegex.test(result)) {
        redactionTypes.add("url");
        result = result.replace(socialHandleRegex, "[REDACTED_URL]");
    }

    // 4. IPv4 addresses
    const ipRegex =
        /\b(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g;
    if (ipRegex.test(result)) {
        redactionTypes.add("ip_address");
        result = result.replace(ipRegex, "[REDACTED_IP]");
    }

    // 5. Physical street addresses (avoid corrupting phrases like "2 years faster way")
    const streetRegex =
        /\b\d{1,5}\s+[A-Z][a-zA-Z0-9.\s]{1,25}\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Terrace|Ter|Place|Pl)\.?\b/g;
    if (streetRegex.test(result)) {
        redactionTypes.add("physical_address");
        result = result.replace(streetRegex, "[REDACTED_ADDRESS]");
    }

    // 6. Government IDs / SSN
    const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
    if (ssnRegex.test(result)) {
        redactionTypes.add("government_id");
        result = result.replace(ssnRegex, "[REDACTED_ID]");
    }

    // 7. Payment cards
    const ccRegex = /\b(?:\d{4}[-\s]){3}\d{4}\b/g;
    if (ccRegex.test(result)) {
        redactionTypes.add("financial_info");
        result = result.replace(ccRegex, "[REDACTED_PAYMENT]");
    }

    // 8. API credentials & Bearer tokens
    const apiKeyRegex = /\b(?:gsk_|AIza|sk-|ghp_|xox[baprs]-)[a-zA-Z0-9_-]{8,}\b/g;
    if (apiKeyRegex.test(result)) {
        redactionTypes.add("api_key");
        result = result.replace(apiKeyRegex, "[REDACTED_API_KEY]");
    }

    const bearerRegex = /Bearer\s+[A-Za-z0-9_\-.=]+/gi;
    if (bearerRegex.test(result)) {
        redactionTypes.add("credential_token");
        result = result.replace(bearerRegex, "Bearer [REDACTED]");
    }

    return result;
}

/**
 * Sanitizes and truncates an arbitrary string value safely.
 * Returns null if input is not a string or becomes empty after sanitization (when allowEmpty=false).
 * @private
 */
function sanitizeBoundedText(rawVal, maxLen, auditState, { allowEmpty = false } = {}) {
    if (typeof rawVal !== "string") {
        return allowEmpty ? "" : null;
    }

    let cleaned = cleanControlCharsAndDelimiters(rawVal);
    cleaned = scrubFreeTextPii(cleaned, auditState.piiRedactionTypes);

    if (cleaned.length > maxLen) {
        cleaned = cleaned.slice(0, maxLen).trim();
        auditState.textTruncated = true;
    }

    if (!cleaned && !allowEmpty) {
        return null;
    }

    return cleaned;
}

/**
 * Sanitizes ISO / date-like fields to a bounded safe string or null.
 * @private
 */
function sanitizeSafeDate(rawDate) {
    if (rawDate === null || rawDate === undefined) return null;
    if (rawDate instanceof Date) {
        return Number.isNaN(rawDate.getTime()) ? null : rawDate.toISOString().slice(0, 10);
    }
    if (typeof rawDate === "string") {
        const trimmed = cleanControlCharsAndDelimiters(rawDate).slice(0, CONTEXT_BOUNDS.MAX_DATE_STRING_LENGTH);
        return trimmed || null;
    }
    return null;
}

function sanitizeCareerProfile(rawProfile, auditState) {
    if (!rawProfile || typeof rawProfile !== "object" || Array.isArray(rawProfile)) {
        return null;
    }

    const headline =
        sanitizeBoundedText(rawProfile.headline, CONTEXT_BOUNDS.MAX_HEADLINE_LENGTH, auditState, {
            allowEmpty: true
        }) || "";

    const summaryInput = rawProfile.summary !== undefined ? rawProfile.summary : rawProfile.bio;
    const summary =
        sanitizeBoundedText(summaryInput, CONTEXT_BOUNDS.MAX_SUMMARY_LENGTH, auditState, {
            allowEmpty: false
        }) || null;

    let yearsOfExperience = null;
    if (typeof rawProfile.yearsOfExperience === "number" && Number.isFinite(rawProfile.yearsOfExperience)) {
        const clamped = Math.min(CONTEXT_BOUNDS.MAX_EXPERIENCE_YEARS, Math.max(0, rawProfile.yearsOfExperience));
        yearsOfExperience = Math.round(clamped * 10) / 10;
    }

    return {
        headline,
        summary,
        yearsOfExperience
    };
}

function sanitizeSkills(rawSkills, auditState) {
    if (!Array.isArray(rawSkills)) return [];

    const seen = new Set();
    const out = [];

    for (const entry of rawSkills) {
        if (typeof entry !== "string") continue;
        const skill = sanitizeBoundedText(entry, CONTEXT_BOUNDS.MAX_SKILL_LENGTH, auditState);
        if (!skill) continue;

        const key = skill.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            out.push(skill);
        }

        if (out.length >= CONTEXT_BOUNDS.MAX_SKILLS_COUNT) {
            if (rawSkills.length > CONTEXT_BOUNDS.MAX_SKILLS_COUNT) {
                auditState.textTruncated = true;
            }
            break;
        }
    }

    return out;
}

function sanitizeExperience(rawExpList, auditState) {
    if (!Array.isArray(rawExpList)) return [];

    const out = [];
    for (const item of rawExpList) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;

        const title = sanitizeBoundedText(
            item.title || item.role || item.jobTitle,
            CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH,
            auditState
        );
        const company = sanitizeBoundedText(item.company, CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH, auditState);

        if (!title && !company) continue;

        const description =
            sanitizeBoundedText(
                item.description,
                CONTEXT_BOUNDS.MAX_EXPERIENCE_DESCRIPTION_LENGTH,
                auditState,
                { allowEmpty: true }
            ) || "";

        // Explicitly omit item.location to protect physical location PII
        out.push({
            title: title || "",
            company: company || "",
            startDate: sanitizeSafeDate(item.startDate),
            endDate: item.current ? null : sanitizeSafeDate(item.endDate),
            current: Boolean(item.current),
            description
        });

        if (out.length >= CONTEXT_BOUNDS.MAX_EXPERIENCE_COUNT) {
            if (rawExpList.length > CONTEXT_BOUNDS.MAX_EXPERIENCE_COUNT) {
                auditState.textTruncated = true;
            }
            break;
        }
    }

    return out;
}

function toSafeCount(val) {
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
}

function sanitizeCareerInsights(rawInsights, auditState) {
    if (!rawInsights || typeof rawInsights !== "object" || Array.isArray(rawInsights)) {
        return null;
    }

    const vm = rawInsights.volumeMetrics && typeof rawInsights.volumeMetrics === "object"
        ? rawInsights.volumeMetrics
        : {};
    const sm = rawInsights.snapshotMetrics && typeof rawInsights.snapshotMetrics === "object"
        ? rawInsights.snapshotMetrics
        : {};

    const sanitizeStageArray = (arr) => {
        if (!Array.isArray(arr)) return [];
        const list = [];
        for (const s of arr) {
            if (!s || typeof s !== "object") continue;
            const status = sanitizeBoundedText(s.status, 32, auditState);
            if (!status) continue;
            list.push({
                status,
                label: sanitizeBoundedText(s.label, 40, auditState) || status,
                count: toSafeCount(s.count),
                percentage:
                    typeof s.percentage === "number" && Number.isFinite(s.percentage)
                        ? Math.round(s.percentage * 10) / 10
                        : 0
            });
            if (list.length >= 10) break;
        }
        return list;
    };

    const rawRuleInsights = Array.isArray(rawInsights.ruleBasedInsights) ? rawInsights.ruleBasedInsights : [];
    const ruleBasedInsights = [];
    for (const item of rawRuleInsights) {
        if (!item || typeof item !== "object") continue;
        const title = sanitizeBoundedText(item.title, CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH, auditState);
        const message = sanitizeBoundedText(item.message, 240, auditState);
        if (!title && !message) continue;
        ruleBasedInsights.push({
            type: sanitizeBoundedText(item.type, 24, auditState) || "info",
            title: title || "",
            message: message || ""
        });
        if (ruleBasedInsights.length >= CONTEXT_BOUNDS.MAX_INSIGHTS_COUNT) {
            if (rawRuleInsights.length > CONTEXT_BOUNDS.MAX_INSIGHTS_COUNT) {
                auditState.textTruncated = true;
            }
            break;
        }
    }

    const rawSkillFit = Array.isArray(rawInsights.skillFitSummaries) ? rawInsights.skillFitSummaries : [];
    const skillFitSummaries = [];
    for (const item of rawSkillFit) {
        if (!item || typeof item !== "object") continue;
        const company = sanitizeBoundedText(item.company, CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH, auditState);
        const role = sanitizeBoundedText(item.role, CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH, auditState);
        if (!company && !role) continue;

        skillFitSummaries.push({
            company: company || "",
            role: role || "",
            status: sanitizeBoundedText(item.status, 32, auditState) || "",
            matchPercentage:
                typeof item.matchPercentage === "number" && Number.isFinite(item.matchPercentage)
                    ? Math.round(item.matchPercentage * 10) / 10
                    : 0,
            matchedSkills: sanitizeSkills(item.matchedSkills, auditState).slice(0, 15),
            missingSkills: sanitizeSkills(item.missingSkills, auditState).slice(0, 15)
        });

        if (skillFitSummaries.length >= CONTEXT_BOUNDS.MAX_SKILL_FIT_COUNT) {
            if (rawSkillFit.length > CONTEXT_BOUNDS.MAX_SKILL_FIT_COUNT) {
                auditState.textTruncated = true;
            }
            break;
        }
    }

    const cov = rawInsights.skillCoverage && typeof rawInsights.skillCoverage === "object"
        ? {
            totalTrackedJobs: toSafeCount(rawInsights.skillCoverage.totalTrackedJobs),
            listingLinkedJobs: toSafeCount(rawInsights.skillCoverage.listingLinkedJobs),
            unlinkedJobs: toSafeCount(rawInsights.skillCoverage.unlinkedJobs),
            coveragePercentage:
                typeof rawInsights.skillCoverage.coveragePercentage === "number" &&
                Number.isFinite(rawInsights.skillCoverage.coveragePercentage)
                    ? Math.round(rawInsights.skillCoverage.coveragePercentage * 10) / 10
                    : 0
        }
        : null;

    return {
        volumeMetrics: {
            trackedOpportunities: toSafeCount(vm.trackedOpportunities),
            submittedApplications: toSafeCount(vm.submittedApplications),
            cumulativeOffers: toSafeCount(vm.cumulativeOffers),
            cumulativeRejections: toSafeCount(vm.cumulativeRejections)
        },
        snapshotMetrics: {
            activeInPipeline: toSafeCount(sm.activeInPipeline),
            interviewsInProgress: toSafeCount(sm.interviewsInProgress),
            pendingOffers: toSafeCount(sm.pendingOffers)
        },
        staleCount: toSafeCount(rawInsights.staleCount),
        activeStages: sanitizeStageArray(rawInsights.activeStages),
        closedStages: sanitizeStageArray(rawInsights.closedStages),
        skillCoverage: cov,
        ruleBasedInsights,
        skillFitSummaries
    };
}

function sanitizeSavedJobs(rawJobs, auditState) {
    if (!Array.isArray(rawJobs)) return [];

    const out = [];
    for (const job of rawJobs) {
        if (!job || typeof job !== "object" || Array.isArray(job)) continue;
        const company = sanitizeBoundedText(job.company, CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH, auditState);
        const role = sanitizeBoundedText(job.role, CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH, auditState);
        if (!company && !role) continue;

        // Strictly omit job.id, job.user_id, job.notes, job.link, job.resume_used
        const sanitizedJob = {
            company: company || "",
            role: role || "",
            status: sanitizeBoundedText(job.status, 32, auditState) || "saved",
            jobType: sanitizeBoundedText(job.jobType || job.job_type, 32, auditState),
            workMode: sanitizeBoundedText(job.workMode || job.work_mode, 32, auditState),
            appliedDate: sanitizeSafeDate(job.appliedDate || job.applied_date),
            deadline: sanitizeSafeDate(job.deadline)
        };
        if (job.isListingLinked === true || Boolean(job.source_listing_id)) {
            sanitizedJob.isListingLinked = true;
        }
        const safeRequiredSkills = sanitizeSkills(job.requiredSkills, auditState).slice(0, 15);
        if (safeRequiredSkills.length > 0) {
            sanitizedJob.requiredSkills = safeRequiredSkills;
        }
        out.push(sanitizedJob);

        if (out.length >= CONTEXT_BOUNDS.MAX_SAVED_JOBS_COUNT) {
            if (rawJobs.length > CONTEXT_BOUNDS.MAX_SAVED_JOBS_COUNT) {
                auditState.textTruncated = true;
            }
            break;
        }
    }

    return out;
}

function sanitizeJobMatches(rawMatches, auditState) {
    if (!Array.isArray(rawMatches)) return [];

    const out = [];
    for (const item of rawMatches) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const title = sanitizeBoundedText(
            item.title || item.role || item.jobTitle,
            CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH,
            auditState
        );
        const company = sanitizeBoundedText(item.company, CONTEXT_BOUNDS.MAX_SHORT_TEXT_LENGTH, auditState);
        if (!title && !company) continue;

        const matchEntry = {
            title: title || "",
            company: company || "",
            jobType: sanitizeBoundedText(item.jobType, 32, auditState),
            workMode: sanitizeBoundedText(item.workMode, 32, auditState),
            experienceLevel: sanitizeBoundedText(item.experienceLevel, 32, auditState),
            score:
                typeof item.score === "number" && Number.isFinite(item.score)
                    ? Math.max(0, Math.min(100, Math.round(item.score)))
                    : 0,
            tier: sanitizeBoundedText(item.tier, 40, auditState) || "POTENTIAL",
            matchedSkills: sanitizeSkills(item.matchedSkills, auditState).slice(0, 15),
            transferableMatches: sanitizeSkills(item.transferableMatches, auditState).slice(0, 10),
            missingSkills: sanitizeSkills(item.missingSkills, auditState).slice(0, 15)
        };

        if (item.isSavedOpportunity === true) {
            matchEntry.isSavedOpportunity = true;
        }

        if (item.scoreBreakdown && typeof item.scoreBreakdown === "object" && !Array.isArray(item.scoreBreakdown)) {
            const sb = item.scoreBreakdown;
            const roundNum = (val) => (typeof val === "number" && Number.isFinite(val) ? Math.round(val * 100) / 100 : null);
            matchEntry.scoreBreakdown = {
                evaluatedDimensions: Array.isArray(sb.evaluatedDimensions)
                    ? sb.evaluatedDimensions.map((d) => sanitizeBoundedText(d, 24, auditState)).filter(Boolean).slice(0, 4)
                    : [],
                applicableCoverage: roundNum(sb.applicableCoverage),
                evaluatedFit: roundNum(sb.evaluatedFit),
                skillsEarned: roundNum(sb.skillsEarned),
                skillsMax: roundNum(sb.skillsMax),
                seniorityEarned: roundNum(sb.seniorityEarned),
                seniorityMax: roundNum(sb.seniorityMax),
                candidateLevel: sanitizeBoundedText(sb.candidateLevel, 24, auditState),
                listingLevel: sanitizeBoundedText(sb.listingLevel, 24, auditState),
                titleEarned: roundNum(sb.titleEarned),
                titleMax: roundNum(sb.titleMax),
                titleMatchType: sanitizeBoundedText(sb.titleMatchType, 32, auditState)
            };
        }

        out.push(matchEntry);

        if (out.length >= CONTEXT_BOUNDS.MAX_JOB_MATCHES_COUNT) {
            if (rawMatches.length > CONTEXT_BOUNDS.MAX_JOB_MATCHES_COUNT) {
                auditState.textTruncated = true;
            }
            break;
        }
    }

    return out;
}

function sanitizeResumeMetadata(rawMeta, auditState) {
    if (!rawMeta || typeof rawMeta !== "object" || Array.isArray(rawMeta)) {
        return {
            hasResume: false,
            mimeType: null,
            fileSizeBytes: null,
            uploadedAt: null
        };
    }

    const hasResume = Boolean(rawMeta.hasResume);
    if (!hasResume) {
        return {
            hasResume: false,
            mimeType: null,
            fileSizeBytes: null,
            uploadedAt: null
        };
    }

    // Strictly omit original_filename, storage_filename, id, userId, and contents
    return {
        hasResume: true,
        mimeType: sanitizeBoundedText(rawMeta.mimeType || rawMeta.mime_type, 64, auditState) || "application/pdf",
        fileSizeBytes:
            typeof (rawMeta.fileSizeBytes ?? rawMeta.file_size) === "number" &&
            Number.isFinite(rawMeta.fileSizeBytes ?? rawMeta.file_size) &&
            (rawMeta.fileSizeBytes ?? rawMeta.file_size) >= 0
                ? Math.floor(rawMeta.fileSizeBytes ?? rawMeta.file_size)
                : null,
        uploadedAt: sanitizeSafeDate(rawMeta.uploadedAt || rawMeta.created_at)
    };
}

/**
 * Produces deterministic JSON serialization of provider-ready context payload.
 * Excludes auditMetadata and categoryStatuses so internal diagnostics are never sent to AI providers.
 *
 * @param {object} sanitizedContext - Output from sanitizeCareerContext() or { schemaVersion, trustBoundary, categories }
 * @returns {string} Canonical JSON string
 */
function serializeCareerContext(sanitizedContext) {
    if (!sanitizedContext || typeof sanitizedContext !== "object" || Array.isArray(sanitizedContext)) {
        throw new AiConfigurationError("Cannot serialize invalid career context object.", {
            code: "AI_CONTEXT_SERIALIZATION_ERROR"
        });
    }

    const payload = {
        schemaVersion: sanitizedContext.schemaVersion || SCHEMA_VERSION,
        trustBoundary: sanitizedContext.trustBoundary || TRUST_BOUNDARY_TAG,
        categories: sanitizedContext.categories || {}
    };

    return JSON.stringify(payload);
}

/**
 * Enforces UTF-8 serialized byte budget using deterministic priority-based truncation:
 * 1. Trim lower-priority job_matching items
 * 2. Trim lower-priority saved_jobs items
 * 3. Trim experience descriptions, then trailing experience entries
 * 4. Trim career_insights detail arrays, trailing skills, and profile summary
 * Throws AiConfigurationError(AI_CONTEXT_SIZE_EXCEEDED) if minimum skeleton still exceeds budget.
 * @private
 */
function enforceUtf8ByteBudget(categories, maxBytes, auditState) {
    const measureBytes = () =>
        Buffer.byteLength(
            serializeCareerContext({
                schemaVersion: SCHEMA_VERSION,
                trustBoundary: TRUST_BOUNDARY_TAG,
                categories
            }),
            "utf8"
        );

    if (measureBytes() <= maxBytes) {
        return measureBytes();
    }

    auditState.budgetTruncated = true;

    // 0. Strip optional secondary diagnostic metadata before removing full records
    if (Array.isArray(categories.job_matching)) {
        for (let i = categories.job_matching.length - 1; i >= 0 && measureBytes() > maxBytes; i--) {
            if (categories.job_matching[i].scoreBreakdown) {
                delete categories.job_matching[i].scoreBreakdown;
            }
        }
    }
    if (Array.isArray(categories.saved_jobs)) {
        for (let i = categories.saved_jobs.length - 1; i >= 0 && measureBytes() > maxBytes; i--) {
            if (categories.saved_jobs[i].requiredSkills) {
                delete categories.saved_jobs[i].requiredSkills;
            }
        }
    }

    // 1. Pop lower-priority job_matching items
    if (Array.isArray(categories.job_matching)) {
        while (categories.job_matching.length > 0 && measureBytes() > maxBytes) {
            categories.job_matching.pop();
        }
    }

    // 2. Pop lower-priority saved_jobs items
    if (Array.isArray(categories.saved_jobs)) {
        while (categories.saved_jobs.length > 0 && measureBytes() > maxBytes) {
            categories.saved_jobs.pop();
        }
    }

    // 3. Trim experience descriptions, then trailing entries
    if (Array.isArray(categories.experience)) {
        for (let i = categories.experience.length - 1; i >= 0 && measureBytes() > maxBytes; i--) {
            if (categories.experience[i].description) {
                categories.experience[i].description = "";
            }
        }
        while (categories.experience.length > 0 && measureBytes() > maxBytes) {
            categories.experience.pop();
        }
    }

    // 4a. Trim optional career_insights lists
    if (categories.career_insights && typeof categories.career_insights === "object") {
        const ci = categories.career_insights;
        while (Array.isArray(ci.skillFitSummaries) && ci.skillFitSummaries.length > 0 && measureBytes() > maxBytes) {
            ci.skillFitSummaries.pop();
        }
        while (Array.isArray(ci.ruleBasedInsights) && ci.ruleBasedInsights.length > 0 && measureBytes() > maxBytes) {
            ci.ruleBasedInsights.pop();
        }
        if (measureBytes() > maxBytes) {
            ci.activeStages = [];
            ci.closedStages = [];
        }
    }

    // 4b. Pop trailing skills
    if (Array.isArray(categories.skills)) {
        while (categories.skills.length > 0 && measureBytes() > maxBytes) {
            categories.skills.pop();
        }
    }

    // 4c. Trim career_profile summary
    if (categories.career_profile && typeof categories.career_profile === "object" && measureBytes() > maxBytes) {
        categories.career_profile.summary = null;
        if (measureBytes() > maxBytes && categories.career_profile.headline) {
            categories.career_profile.headline = categories.career_profile.headline.slice(0, 40);
        }
    }

    // 4d. If still over budget, drop emptied optional categories cleanly before checking skeleton
    const dropOrder = [
        "job_matching",
        "saved_jobs",
        "experience",
        "career_insights",
        "skills",
        "resume_metadata",
        "career_profile"
    ];
    for (const cat of dropOrder) {
        if (measureBytes() <= maxBytes) break;
        if (Object.prototype.hasOwnProperty.call(categories, cat)) {
            delete categories[cat];
            auditState.evictedCategories.push(cat);
        }
    }

    const finalBytes = measureBytes();
    if (finalBytes > maxBytes) {
        throw new AiConfigurationError(
            `Career context skeleton (${finalBytes} UTF-8 bytes) exceeds maximum allowed ceiling of ${maxBytes} bytes.`,
            {
                code: "AI_CONTEXT_SIZE_EXCEEDED",
                statusCode: 400,
                diagnosticContext: {
                    reason: "AI_CONTEXT_SIZE_EXCEEDED",
                    maxBytes
                }
            }
        );
    }

    return finalBytes;
}

/**
 * Sanitizes, allowlists, redacts PII, enforces bounds, and deep-freezes career context.
 *
 * @param {Record<string, any>} rawContextByCategory - Object keyed by approved category names.
 * @param {Object} [options]
 * @param {number} [options.maxBytes=12288] - Maximum UTF-8 serialized byte ceiling.
 * @param {Record<string, string>} [options.categoryStatuses] - External category statuses merged cleanly.
 * @param {string[]} [options.auditWarnings] - Safe non-PII diagnostic warnings from retrieval stage.
 * @returns {{
 *   schemaVersion: string,
 *   trustBoundary: string,
 *   categories: object,
 *   categoryStatuses: object,
 *   auditMetadata: object
 * }} Immutable CareerContextDTO
 */
function sanitizeCareerContext(rawContextByCategory, options = {}) {
    if (!rawContextByCategory || typeof rawContextByCategory !== "object" || Array.isArray(rawContextByCategory)) {
        throw new AiConfigurationError("rawContextByCategory must be a non-null plain object.", {
            code: "AI_CONTEXT_INVALID_INPUT",
            statusCode: 400
        });
    }

    const maxBytes =
        typeof options.maxBytes === "number" && Number.isFinite(options.maxBytes) && options.maxBytes > 0
            ? Math.floor(options.maxBytes)
            : CONTEXT_BOUNDS.MAX_SERIALIZED_BYTES;

    const auditState = {
        piiRedactionTypes: new Set(),
        textTruncated: false,
        budgetTruncated: false,
        discardedCategories: [],
        evictedCategories: []
    };

    for (const key of Object.keys(rawContextByCategory)) {
        if (!SUPPORTED_CATEGORY_SET.has(key)) {
            auditState.discardedCategories.push(key);
        }
    }

    const categories = {};
    const externalStatuses =
        options.categoryStatuses && typeof options.categoryStatuses === "object"
            ? options.categoryStatuses
            : {};
    const categoryStatuses = {};

    for (const cat of SUPPORTED_CATEGORIES) {
        if (externalStatuses[cat]) {
            categoryStatuses[cat] = String(externalStatuses[cat]);
        }

        if (!Object.prototype.hasOwnProperty.call(rawContextByCategory, cat) || rawContextByCategory[cat] === undefined) {
            if (!categoryStatuses[cat]) {
                categoryStatuses[cat] =
                    cat === "education" || cat === "job_preferences" ? "UNAVAILABLE_NO_SOURCE" : "OMITTED";
            }
            continue;
        }

        const rawVal = rawContextByCategory[cat];

        switch (cat) {
            case "career_profile": {
                const sanitized = sanitizeCareerProfile(rawVal, auditState);
                if (sanitized) {
                    categories.career_profile = sanitized;
                    categoryStatuses[cat] = categoryStatuses[cat] || "INCLUDED";
                }
                break;
            }
            case "skills": {
                const sanitized = sanitizeSkills(rawVal, auditState);
                categories.skills = sanitized;
                categoryStatuses[cat] = sanitized.length > 0 ? "INCLUDED" : "EMPTY";
                break;
            }
            case "experience": {
                const sanitized = sanitizeExperience(rawVal, auditState);
                categories.experience = sanitized;
                categoryStatuses[cat] = sanitized.length > 0 ? "INCLUDED" : "EMPTY";
                break;
            }
            case "career_insights": {
                const sanitized = sanitizeCareerInsights(rawVal, auditState);
                if (sanitized) {
                    categories.career_insights = sanitized;
                    categoryStatuses[cat] = "INCLUDED";
                }
                break;
            }
            case "saved_jobs": {
                const sanitized = sanitizeSavedJobs(rawVal, auditState);
                categories.saved_jobs = sanitized;
                categoryStatuses[cat] = sanitized.length > 0 ? "INCLUDED" : "EMPTY";
                break;
            }
            case "job_matching": {
                const sanitized = sanitizeJobMatches(rawVal, auditState);
                categories.job_matching = sanitized;
                categoryStatuses[cat] = sanitized.length > 0 ? "INCLUDED" : "EMPTY";
                break;
            }
            case "resume_metadata": {
                const sanitized = sanitizeResumeMetadata(rawVal, auditState);
                categories.resume_metadata = sanitized;
                categoryStatuses[cat] = sanitized.hasResume ? "INCLUDED" : "EMPTY";
                break;
            }
            case "education":
            case "job_preferences":
            default: {
                // Unavailable categories are never included as persisted sources
                categoryStatuses[cat] = "UNAVAILABLE_NO_SOURCE";
                break;
            }
        }
    }

    const serializedBytes = enforceUtf8ByteBudget(categories, maxBytes, auditState);

    const auditWarnings = Array.isArray(options.auditWarnings)
        ? options.auditWarnings.filter((w) => typeof w === "string").slice(0, 20)
        : [];

    const result = {
        schemaVersion: SCHEMA_VERSION,
        trustBoundary: TRUST_BOUNDARY_TAG,
        categories,
        categoryStatuses,
        auditMetadata: {
            schemaVersion: SCHEMA_VERSION,
            serializedBytes,
            maxBytes,
            budgetTruncated: auditState.budgetTruncated,
            textTruncated: auditState.textTruncated,
            piiRedacted: auditState.piiRedactionTypes.size > 0,
            piiRedactionTypes: Array.from(auditState.piiRedactionTypes).sort(),
            discardedCategories: auditState.discardedCategories.sort(),
            evictedCategories: auditState.evictedCategories,
            warnings: auditWarnings
        }
    };

    return deepFreeze(result);
}

module.exports = {
    SCHEMA_VERSION,
    TRUST_BOUNDARY_TAG,
    CONTEXT_BOUNDS,
    SUPPORTED_CATEGORIES,
    SUPPORTED_CATEGORY_SET,
    sanitizeCareerContext,
    serializeCareerContext,
    cleanControlCharsAndDelimiters,
    scrubFreeTextPii
};
