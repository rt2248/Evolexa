/**
 * Job Listing Normalizer
 *
 * Converts heterogeneous external ATS/job-board payloads into Evolexa's
 * canonical job_listings schema without inventing missing seniority, salary,
 * or currency values.
 *
 * Reuses CANONICAL_SKILL_SYNONYMS from Backend/src/utils/skillMatcher.js so
 * extracted tags align 1:1 with jobMatchingEngine.js and Insights skill fit.
 */

const crypto = require("crypto");
const { CANONICAL_SKILL_SYNONYMS, normalizeSkillToken } = require("../../../utils/skillMatcher");

const VALID_JOB_TYPES = new Set(["internship", "fulltime", "parttime", "contract"]);
const VALID_WORK_MODES = new Set(["remote", "onsite", "hybrid"]);
const VALID_EXPERIENCE_LEVELS = new Set(["entry", "mid", "senior"]);
const VALID_PERIODS = new Set(["monthly", "yearly"]);

const KNOWN_SKILL_KEYS_DESC = Object.keys(CANONICAL_SKILL_SYNONYMS).sort(
    (a, b) => b.length - a.length
);

const MAX_DESCRIPTION_LENGTH = 8000;
const MAX_REQUIREMENTS = 20;
const MAX_TAGS = 25;

const HTML_ENTITIES = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&#x27;": "'",
    "&apos;": "'",
    "&nbsp;": " ",
    "&ndash;": "–",
    "&mdash;": "—",
    "&bull;": "•",
};

const LOCATION_CANONICAL_ALIASES = {
    bangalore: "bengaluru",
    bengaluru: "bengaluru",
    bombay: "mumbai",
    mumbai: "mumbai",
    "new delhi": "delhi",
    gurgaon: "gurugram",
    gurugram: "gurugram",
    calcutta: "kolkata",
    madras: "chennai",
    sf: "san francisco",
    "san francisco bay area": "san francisco",
    nyc: "new york",
    "new york city": "new york",
};

function decodeHtmlEntities(text) {
    return text
        .replace(/&(?:amp|lt|gt|quot|#39|#x27|apos|nbsp|ndash|mdash|bull);/gi, (m) => {
            return HTML_ENTITIES[m.toLowerCase()] ?? m;
        })
        .replace(/&#(\d+);/g, (_, num) => {
            const code = Number(num);
            return Number.isFinite(code) && code > 0 && code < 0x10ffff
                ? String.fromCodePoint(code)
                : "";
        });
}

function stripHtml(raw) {
    if (!raw || typeof raw !== "string") return "";
    // Some ATS APIs (e.g. Greenhouse) double-encode HTML entities.
    let text = decodeHtmlEntities(raw);
    text = text
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, "\n")
        .replace(/<\s*li[^>]*>/gi, "\n- ")
        .replace(/<[^>]+>/g, " ");
    text = decodeHtmlEntities(text);
    text = text
        .replace(/[ \t\f\v]+/g, " ")
        .replace(/ *\n */g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    if (text.length > MAX_DESCRIPTION_LENGTH) {
        return text.slice(0, MAX_DESCRIPTION_LENGTH).trim();
    }
    return text;
}

function sanitizeHttpUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    const trimmed = rawUrl.trim();
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        return parsed.toString();
    } catch {
        return null;
    }
}

function normalizeLocation(rawLocation) {
    if (!rawLocation || typeof rawLocation !== "string") return "Unspecified";
    const cleaned = rawLocation.replace(/\s+/g, " ").trim();
    if (!cleaned) return "Unspecified";
    return cleaned;
}

function normalizeLocationForHash(location, workMode) {
    if (workMode === "remote") return "remote";
    const lower = (location || "")
        .toLowerCase()
        .replace(/\([^)]*\)/g, " ")
        .replace(/[^a-z0-9, ]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (!lower || lower === "unspecified") return "";
    const primaryCity = lower.split(",")[0].trim();
    return LOCATION_CANONICAL_ALIASES[primaryCity] || primaryCity;
}

function inferWorkMode(rawWorkMode, location = "", title = "") {
    if (rawWorkMode && typeof rawWorkMode === "string") {
        const clean = rawWorkMode.trim().toLowerCase().replace(/[\s_-]+/g, "");
        if (clean === "remote" || clean === "wfh" || clean === "anywhere") return "remote";
        if (clean === "hybrid") return "hybrid";
        if (clean === "onsite" || clean === "inoffice" || clean === "office") return "onsite";
    }

    const haystack = `${location || ""} ${title || ""}`.toLowerCase();
    if (/\bhybrid\b/.test(haystack)) return "hybrid";
    if (/\b(remote|work from home|wfh|distributed|anywhere)\b/.test(haystack)) return "remote";
    if (/\b(on[\s-]?site|in[\s-]?office|in[\s-]?person)\b/.test(haystack)) return "onsite";
    return null;
}

function inferJobType(rawType, title = "") {
    if (rawType && typeof rawType === "string") {
        const clean = rawType.trim().toLowerCase().replace(/[\s_-]+/g, "");
        if (clean === "fulltime" || clean === "permanent" || clean === "regular") return "fulltime";
        if (clean === "parttime") return "parttime";
        if (clean === "internship" || clean === "intern" || clean === "co-op" || clean === "coop") {
            return "internship";
        }
        if (clean === "contract" || clean === "contractor" || clean === "freelance" || clean === "temporary" || clean === "temp") {
            return "contract";
        }
    }

    const lowerTitle = (title || "").toLowerCase();
    if (/\b(intern|internship|co-op|apprentice)\b/.test(lowerTitle)) return "internship";
    if (/\b(contract|contractor|freelance|consultant)\b/.test(lowerTitle)) return "contract";
    if (/\b(part[\s-]?time)\b/.test(lowerTitle)) return "parttime";
    return "fulltime";
}

function inferExperienceLevel(rawLevel, title = "") {
    if (rawLevel && typeof rawLevel === "string") {
        const clean = rawLevel.trim().toLowerCase();
        if (VALID_EXPERIENCE_LEVELS.has(clean)) return clean;
        if (/\b(intern|entry|junior|jr|new grad|graduate|associate)\b/.test(clean)) return "entry";
        if (/\b(mid|intermediate|mid-level)\b/.test(clean)) return "mid";
        if (/\b(senior|sr|staff|principal|lead|director|executive|manager|head|vp)\b/.test(clean)) {
            return "senior";
        }
    }

    const lowerTitle = (title || "").toLowerCase();
    if (/\b(intern|internship|entry[\s-]?level|junior|jr\.?|new grad|graduate|apprentice)\b/.test(lowerTitle)) {
        return "entry";
    }
    if (/\b(senior|sr\.?|staff|principal|distinguished|fellow|lead|architect|manager|director|vp|head of|chief)\b/.test(lowerTitle)) {
        return "senior";
    }
    if (/\b(mid[\s-]?level|intermediate|\bii\b|\bl2\b)\b/.test(lowerTitle)) {
        return "mid";
    }
    return null;
}

function normalizeCurrency(rawCurrency) {
    if (!rawCurrency || typeof rawCurrency !== "string") return null;
    const clean = rawCurrency.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(clean)) return clean;
    const symbolMap = {
        $: "USD",
        "₹": "INR",
        "€": "EUR",
        "£": "GBP",
    };
    return symbolMap[rawCurrency.trim()] || null;
}

function normalizeCompensationPeriod(rawPeriod) {
    if (!rawPeriod || typeof rawPeriod !== "string") return null;
    const clean = rawPeriod.trim().toLowerCase();
    if (VALID_PERIODS.has(clean)) return clean;
    if (/\b(year|yearly|annual|annually|annum|yr|pa|p\.a\.)\b/.test(clean)) return "yearly";
    if (/\b(month|monthly|mo|pm|p\.m\.)\b/.test(clean)) return "monthly";
    return null;
}

function parsePositiveNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return null;
    return num;
}

function normalizeCompensation({ min = null, max = null, period = null, currency = null } = {}) {
    let compensationMin = parsePositiveNumber(min);
    let compensationMax = parsePositiveNumber(max);

    if (compensationMin !== null && compensationMax !== null && compensationMin > compensationMax) {
        const tmp = compensationMin;
        compensationMin = compensationMax;
        compensationMax = tmp;
    }

    const hasAmount = compensationMin !== null || compensationMax !== null;
    return {
        compensationMin,
        compensationMax,
        compensationPeriod: hasAmount ? normalizeCompensationPeriod(period) : null,
        compensationCurrency: hasAmount ? normalizeCurrency(currency) : null,
    };
}

function normalizePostedDate(rawDate, fallback = new Date()) {
    const parseCandidate = (value) => {
        if (!value) return null;
        const d = value instanceof Date ? value : new Date(value);
        return Number.isNaN(d.getTime()) ? null : d;
    };

    const parsed = parseCandidate(rawDate) || parseCandidate(fallback) || new Date();
    // Return ISO calendar date YYYY-MM-DD for Postgres DATE column
    return parsed.toISOString().slice(0, 10);
}

function buildSkillRegex(skillKey) {
    const escaped = skillKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Word boundaries fail around symbols like "c++", "c#", "node.js", "ci/cd".
    const prefix = /^[a-z0-9]/i.test(skillKey) ? "(?<![a-z0-9])" : "";
    const suffix = /[a-z0-9]$/i.test(skillKey) ? "(?![a-z0-9])" : "";
    return new RegExp(`${prefix}${escaped}${suffix}`, "i");
}

const COMPILED_SKILL_PATTERNS = KNOWN_SKILL_KEYS_DESC.map((key) => ({
    key,
    canonical: CANONICAL_SKILL_SYNONYMS[key],
    regex: key === "go" ? /\b(golang|go\s+programming|go\s+language)\b/i : buildSkillRegex(key),
}));

function extractTags({ explicitTags = [], title = "", description = "", requirements = [] } = {}) {
    const tagSet = new Set();

    if (Array.isArray(explicitTags)) {
        for (const raw of explicitTags) {
            if (!raw || typeof raw !== "string") continue;
            const canonical = normalizeSkillToken(raw);
            if (canonical) {
                tagSet.add(canonical);
            } else {
                const cleaned = raw.trim().toLowerCase();
                if (cleaned && cleaned.length <= 32) {
                    tagSet.add(cleaned);
                }
            }
            if (tagSet.size >= MAX_TAGS) return Array.from(tagSet);
        }
    }

    const corpus = [
        title || "",
        Array.isArray(requirements) ? requirements.join("\n") : "",
        description || "",
    ]
        .join("\n")
        .toLowerCase();

    if (corpus.trim()) {
        for (const entry of COMPILED_SKILL_PATTERNS) {
            // Avoid ultra-ambiguous 2-char abbreviations inside general prose descriptions
            if (entry.key === "js" || entry.key === "ts") continue;
            if (tagSet.has(entry.canonical)) continue;
            if (entry.regex.test(corpus)) {
                tagSet.add(entry.canonical);
                if (tagSet.size >= MAX_TAGS) break;
            }
        }
    }

    return Array.from(tagSet);
}

function extractRequirements(rawRequirements = [], description = "") {
    const result = [];
    const seen = new Set();

    const pushLine = (line) => {
        if (!line || typeof line !== "string") return;
        const clean = line.replace(/^[-•*]\s*/, "").replace(/\s+/g, " ").trim();
        if (clean.length < 8 || clean.length > 260) return;
        const key = clean.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        result.push(clean);
    };

    if (Array.isArray(rawRequirements)) {
        for (const req of rawRequirements) {
            pushLine(req);
            if (result.length >= MAX_REQUIREMENTS) return result;
        }
    }

    if (result.length === 0 && description) {
        const lines = description.split("\n");
        for (const line of lines) {
            if (/^[-•*]\s+/.test(line.trim())) {
                pushLine(line);
                if (result.length >= MAX_REQUIREMENTS) break;
            }
        }
    }

    return result;
}

function computeDedupHash({ company = "", title = "", location = "", workMode = null } = {}) {
    const normCompany = String(company)
        .toLowerCase()
        .replace(/\b(inc|llc|ltd|limited|corp|corporation|pvt|private|co|technologies|labs)\b\.?/g, " ")
        .replace(/[^a-z0-9]/g, "")
        .trim();

    const normTitle = String(title)
        .toLowerCase()
        .replace(/\([^)]*\)/g, " ")
        .replace(/[^a-z0-9]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const normLoc = normalizeLocationForHash(location, workMode);
    const signature = `${normCompany}|${normTitle}|${normLoc}`;
    return crypto.createHash("sha256").update(signature).digest("hex");
}

/**
 * Validates and normalizes a raw job listing DTO into Evolexa's DB-ready shape.
 *
 * @param {Object} raw
 * @param {Object} [options]
 * @param {Date|string} [options.fallbackDate]
 * @returns {{ valid: true, listing: Object } | { valid: false, reason: string }}
 */
function normalizeJobListing(raw, { fallbackDate = new Date() } = {}) {
    if (!raw || typeof raw !== "object") {
        return { valid: false, reason: "missing_payload" };
    }

    const source = typeof raw.source === "string" ? raw.source.trim().toLowerCase() : "";
    const sourceKey =
        typeof raw.sourceKey === "string" && raw.sourceKey.trim()
            ? raw.sourceKey.trim().toLowerCase()
            : source;
    const externalId =
        raw.externalId !== undefined && raw.externalId !== null
            ? String(raw.externalId).trim()
            : "";
    const title = typeof raw.title === "string" ? raw.title.replace(/\s+/g, " ").trim() : "";
    const company = typeof raw.company === "string" ? raw.company.replace(/\s+/g, " ").trim() : "";
    const link = sanitizeHttpUrl(raw.link);

    if (!source) return { valid: false, reason: "missing_source" };
    if (!externalId) return { valid: false, reason: "missing_external_id" };
    if (!title) return { valid: false, reason: "missing_title" };
    if (!company) return { valid: false, reason: "missing_company" };
    if (!link) return { valid: false, reason: "invalid_link" };

    const rawLocation = typeof raw.location === "string" ? raw.location.trim() : null;
    const location = normalizeLocation(raw.location);
    const description = stripHtml(raw.description);
    const workMode = inferWorkMode(raw.workMode, location, title);
    const jobType = inferJobType(raw.jobType, title);
    const experienceLevel = inferExperienceLevel(raw.experienceLevel, title);
    const compensation = normalizeCompensation(raw.compensation || {
        min: raw.compensationMin,
        max: raw.compensationMax,
        period: raw.compensationPeriod,
        currency: raw.compensationCurrency,
    });
    const postedDate = normalizePostedDate(raw.postedDate, fallbackDate);
    const requirements = extractRequirements(raw.requirements, description);
    const tags = extractTags({
        explicitTags: raw.tags,
        title,
        description,
        requirements,
    });
    const sourceUrl = sanitizeHttpUrl(raw.sourceUrl) || link;
    const department =
        typeof raw.department === "string" && raw.department.trim()
            ? raw.department.replace(/\s+/g, " ").trim()
            : null;

    const dedupHash = computeDedupHash({ company, title, location, workMode });

    return {
        valid: true,
        listing: {
            source,
            sourceKey,
            externalId,
            title,
            company,
            location,
            rawLocation,
            department,
            jobType: VALID_JOB_TYPES.has(jobType) ? jobType : "fulltime",
            workMode: workMode && VALID_WORK_MODES.has(workMode) ? workMode : null,
            experienceLevel:
                experienceLevel && VALID_EXPERIENCE_LEVELS.has(experienceLevel)
                    ? experienceLevel
                    : null,
            compensationMin: compensation.compensationMin,
            compensationMax: compensation.compensationMax,
            compensationPeriod: compensation.compensationPeriod,
            compensationCurrency: compensation.compensationCurrency,
            postedDate,
            description: description || null,
            requirements,
            tags,
            link,
            sourceUrl,
            dedupHash,
        },
    };
}

module.exports = {
    stripHtml,
    sanitizeHttpUrl,
    normalizeLocation,
    inferWorkMode,
    inferJobType,
    inferExperienceLevel,
    normalizeCurrency,
    normalizeCompensation,
    normalizePostedDate,
    extractTags,
    extractRequirements,
    computeDedupHash,
    normalizeJobListing,
};
