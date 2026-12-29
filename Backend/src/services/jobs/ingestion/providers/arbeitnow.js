/**
 * Arbeitnow Public Job Board Adapter
 * Endpoint: https://www.arbeitnow.com/api/job-board-api?page={page}
 * Auth: None. Coverage: Europe & remote tech roles.
 * Attribution: MUST visibly link back to Arbeitnow.com.
 */

const { fetchJson } = require("./httpClient");

function mapArbeitnowJob(job, { sourceKey }) {
    if (!job || !job.slug) return null;

    const location = job.location
        ? job.remote && !/remote/i.test(job.location)
            ? `${job.location} (Remote)`
            : job.location
        : job.remote
        ? "Remote"
        : "";

    const jobType = Array.isArray(job.job_types) && job.job_types.length > 0
        ? job.job_types[0]
        : null;

    const postedDate =
        typeof job.created_at === "number" && Number.isFinite(job.created_at)
            ? new Date(job.created_at * 1000)
            : job.created_at || null;

    return {
        source: "arbeitnow",
        sourceKey,
        externalId: String(job.slug),
        title: job.title || "",
        company: job.company_name || "Unknown",
        location,
        workMode: job.remote === true ? "remote" : null,
        jobType,
        description: job.description || "",
        tags: Array.isArray(job.tags) ? job.tags : [],
        postedDate,
        link: job.url || null,
        sourceUrl: job.url || "https://www.arbeitnow.com",
        compensation: null,
    };
}

async function fetchArbeitnowJobs(source = {}, options = {}) {
    const sourceKey = String(source?.sourceKey || source?.source_key || "global").trim();
    const maxPages = Math.min(Math.max(Number(options.maxPages) || 2, 1), 5);
    const rawListings = [];

    for (let page = 1; page <= maxPages; page++) {
        const url = `https://www.arbeitnow.com/api/job-board-api?page=${page}`;
        const payload = await fetchJson(url, options);
        const jobs = Array.isArray(payload?.data) ? payload.data : [];
        if (jobs.length === 0) break;

        for (const job of jobs) {
            const mapped = mapArbeitnowJob(job, { sourceKey });
            if (mapped) rawListings.push(mapped);
        }

        if (!payload?.links?.next) break;
    }

    return {
        isFullSnapshot: false,
        rawListings,
    };
}

module.exports = {
    mapArbeitnowJob,
    fetchArbeitnowJobs,
};
