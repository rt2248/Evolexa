/**
 * Remotive Public Remote Jobs Adapter
 * Endpoint: https://remotive.com/api/remote-jobs?category={category}
 * Auth: None. Limit: fetch <= 4x/day (delayed 24h by Remotive).
 * Attribution: MUST visibly credit Remotive and link back to original URL.
 */

const { fetchJson } = require("./httpClient");

function parseRemotiveSalary(rawSalary) {
    if (!rawSalary || typeof rawSalary !== "string") return null;
    const text = rawSalary.trim();
    if (!text) return null;

    let currency = null;
    if (/€|\beur\b/i.test(text)) currency = "EUR";
    else if (/£|\bgbp\b/i.test(text)) currency = "GBP";
    else if (/₹|\binr\b/i.test(text)) currency = "INR";
    else if (/\$|\busd\b/i.test(text)) currency = "USD";

    const matches = Array.from(text.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?/gi));
    const amounts = matches
        .map((m) => {
            const base = Number(m[1].replace(/,/g, ""));
            if (!Number.isFinite(base) || base <= 0) return null;
            return m[2] ? base * 1000 : base;
        })
        .filter((n) => n !== null);

    if (amounts.length === 0) return null;
    // Ignore obvious hourly rates when storing monthly/yearly compensation
    if (/\b(hour|hourly|\/hr|per\s+hr)\b/i.test(text)) return null;

    const period = /\b(month|monthly|\/mo)\b/i.test(text) ? "monthly" : "yearly";
    const min = amounts[0];
    const max = amounts.length > 1 ? amounts[1] : amounts[0];

    return { min, max, currency, period };
}

function mapRemotiveJob(job, { sourceKey }) {
    if (!job || job.id === undefined || job.id === null) return null;

    const location = job.candidate_required_location
        ? `Remote - ${job.candidate_required_location}`
        : "Remote - Worldwide";

    return {
        source: "remotive",
        sourceKey,
        externalId: String(job.id),
        title: job.title || "",
        company: job.company_name || "Unknown",
        location,
        department: job.category || null,
        workMode: "remote",
        jobType: job.job_type || null,
        description: job.description || "",
        tags: Array.isArray(job.tags) ? job.tags : [],
        postedDate: job.publication_date || null,
        link: job.url || null,
        sourceUrl: job.url || "https://remotive.com",
        compensation: parseRemotiveSalary(job.salary),
    };
}

async function fetchRemotiveJobs(source = {}, options = {}) {
    const sourceKey = String(source?.sourceKey || source?.source_key || "software-dev").trim();
    const url = `https://remotive.com/api/remote-jobs?category=${encodeURIComponent(sourceKey)}`;
    const payload = await fetchJson(url, options);
    const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];

    return {
        isFullSnapshot: false,
        rawListings: jobs
            .map((job) => mapRemotiveJob(job, { sourceKey }))
            .filter(Boolean),
    };
}

module.exports = {
    parseRemotiveSalary,
    mapRemotiveJob,
    fetchRemotiveJobs,
};
