/**
 * Himalayas Public Remote Jobs Adapter
 * Endpoint: https://himalayas.app/jobs/api?limit=50&offset={offset}
 * Auth: Optional free API key via HIMALAYAS_API_KEY (60 req/min, 10k/day); works keyless too.
 * Attribution: MUST link visibly back to Himalayas and keep applicationLink unchanged.
 */

const { fetchJson } = require("./httpClient");

function mapHimalayasJob(job, { sourceKey }) {
    if (!job) return null;

    const externalId = job.guid || job.applicationLink;
    if (!externalId) return null;

    const restrictions = Array.isArray(job.locationRestrictions)
        ? job.locationRestrictions.filter(Boolean)
        : [];
    const location =
        restrictions.length === 0
            ? "Remote - Worldwide"
            : restrictions.length <= 3
            ? `Remote - ${restrictions.join(", ")}`
            : `Remote - ${restrictions.slice(0, 3).join(", ")} +${restrictions.length - 3}`;

    const seniority = Array.isArray(job.seniority) ? job.seniority[0] || null : job.seniority || null;
    const department = Array.isArray(job.parentCategories)
        ? job.parentCategories.filter(Boolean).join(", ") || null
        : null;

    let compensation = null;
    if (job.minSalary || job.maxSalary) {
        const rawPeriod = String(job.salaryPeriod || "").toLowerCase();
        const period = rawPeriod.includes("month")
            ? "monthly"
            : rawPeriod.includes("year") || rawPeriod.includes("annual") || !rawPeriod
            ? "yearly"
            : null;
        compensation = {
            min: job.minSalary ?? null,
            max: job.maxSalary ?? null,
            currency: job.currency || null,
            period,
        };
    }

    const postedDate =
        typeof job.pubDate === "number" && Number.isFinite(job.pubDate)
            ? new Date(job.pubDate * 1000)
            : job.pubDate || null;

    return {
        source: "himalayas",
        sourceKey,
        externalId: String(externalId),
        title: job.title || "",
        company: job.companyName || "Unknown",
        location,
        department,
        workMode: "remote",
        jobType: job.employmentType || null,
        experienceLevel: seniority,
        description: job.description || job.excerpt || "",
        tags: Array.isArray(job.categories) ? job.categories : [],
        postedDate,
        // Keep applicationLink unchanged per Himalayas API terms
        link: job.applicationLink || job.guid || null,
        sourceUrl: job.guid || "https://himalayas.app/jobs",
        compensation,
    };
}

async function fetchHimalayasJobs(source = {}, options = {}) {
    const sourceKey = String(source?.sourceKey || source?.source_key || "global").trim();
    const limit = Math.min(Math.max(Number(options.limit) || 50, 1), 50);
    const maxPages = Math.min(Math.max(Number(options.maxPages) || 4, 1), 10);
    const apiKey = options.apiKey ?? process.env.HIMALAYAS_API_KEY ?? "";
    const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

    const rawListings = [];
    for (let page = 0; page < maxPages; page++) {
        const offset = page * limit;
        const url = `https://himalayas.app/jobs/api?limit=${limit}&offset=${offset}`;
        const payload = await fetchJson(url, { ...options, headers });
        const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
        if (jobs.length === 0) break;

        for (const job of jobs) {
            const mapped = mapHimalayasJob(job, { sourceKey });
            if (mapped) rawListings.push(mapped);
        }

        if (jobs.length < limit) break;
    }

    return {
        isFullSnapshot: false,
        rawListings,
    };
}

module.exports = {
    mapHimalayasJob,
    fetchHimalayasJobs,
};
