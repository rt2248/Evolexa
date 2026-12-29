/**
 * Jooble Regional REST API Adapter
 * Endpoint: POST https://{host}/api/{api_key}
 * Free Quota: 100 requests/day per country key (resets midnight UTC).
 * Keys are country-specific:
 *   - in -> JOOBLE_API_KEY_IN (in.jooble.org)
 *   - us -> JOOBLE_API_KEY_US (jooble.org)
 *   - gb -> JOOBLE_API_KEY_GB (uk.jooble.org)
 *
 * Gracefully returns { skipped: true, reason } when the region's API key
 * is not configured, so scheduled syncs stay green until keys are added.
 */

const { postJson } = require("./httpClient");
const { parseRemotiveSalary } = require("./remotive");

const JOOBLE_REGIONS = Object.freeze({
    in: {
        host: "in.jooble.org",
        envKey: "JOOBLE_API_KEY_IN",
        defaultLocation: "India",
        defaultCurrency: "INR",
    },
    us: {
        host: "jooble.org",
        envKey: "JOOBLE_API_KEY_US",
        defaultLocation: "United States",
        defaultCurrency: "USD",
    },
    gb: {
        host: "uk.jooble.org",
        envKey: "JOOBLE_API_KEY_GB",
        defaultLocation: "United Kingdom",
        defaultCurrency: "GBP",
    },
});

const DEFAULT_TECH_QUERIES = Object.freeze([
    "software engineer",
    "data engineer",
    "devops engineer",
    "product manager",
]);

function mapJoobleJob(job, { sourceKey, regionConfig }) {
    if (!job || !job.link) return null;

    const externalId = job.id !== undefined && job.id !== null
        ? String(job.id)
        : String(job.link);

    const parsedSalary = parseRemotiveSalary(job.salary);
    const compensation = parsedSalary
        ? {
            ...parsedSalary,
            currency: parsedSalary.currency || regionConfig.defaultCurrency || null,
        }
        : null;

    return {
        source: "jooble",
        sourceKey,
        externalId,
        title: job.title || "",
        company: job.company || job.source || "Unknown",
        location: job.location || regionConfig.defaultLocation,
        jobType: job.type || null,
        description: job.snippet || "",
        postedDate: job.updated || null,
        link: job.link,
        sourceUrl: job.link,
        compensation,
    };
}

async function fetchJoobleJobs(source = {}, options = {}) {
    const sourceKey = String(source?.sourceKey || source?.source_key || "in")
        .trim()
        .toLowerCase();
    const regionConfig = JOOBLE_REGIONS[sourceKey];
    if (!regionConfig) {
        throw new Error(`Unsupported Jooble region '${sourceKey}'. Allowed: ${Object.keys(JOOBLE_REGIONS).join(", ")}`);
    }

    const apiKey = options.apiKey ?? process.env[regionConfig.envKey] ?? "";
    if (!apiKey) {
        return {
            skipped: true,
            reason: `Missing ${regionConfig.envKey}`,
            isFullSnapshot: false,
            rawListings: [],
        };
    }

    const url = `https://${regionConfig.host}/api/${encodeURIComponent(apiKey)}`;
    const queries = Array.isArray(options.queries) && options.queries.length > 0
        ? options.queries
        : DEFAULT_TECH_QUERIES;
    const resultOnPage = Math.min(Math.max(Number(options.resultOnPage) || 20, 1), 50);

    const rawListings = [];
    for (const keywords of queries) {
        const payload = await postJson(
            url,
            {
                keywords,
                location: regionConfig.defaultLocation,
                page: 1,
                ResultOnPage: resultOnPage,
            },
            options
        );

        const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
        for (const job of jobs) {
            const mapped = mapJoobleJob(job, { sourceKey, regionConfig });
            if (mapped) rawListings.push(mapped);
        }
    }

    return {
        isFullSnapshot: false,
        rawListings,
    };
}

module.exports = {
    JOOBLE_REGIONS,
    DEFAULT_TECH_QUERIES,
    mapJoobleJob,
    fetchJoobleJobs,
};
