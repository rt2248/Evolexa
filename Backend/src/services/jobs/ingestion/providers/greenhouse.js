/**
 * Greenhouse Public Job Board Adapter
 * Endpoint: https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true
 * Auth: None (public employer careers endpoint)
 */

const { fetchJson } = require("./httpClient");

function mapGreenhouseJob(job, { sourceKey, displayName }) {
    if (!job || job.id === undefined || job.id === null) return null;

    const departments = Array.isArray(job.departments) ? job.departments : [];
    const department = departments.map((d) => d?.name).filter(Boolean).join(", ") || null;

    let compensation = null;
    if (Array.isArray(job.pay_input_ranges) && job.pay_input_ranges.length > 0) {
        const range = job.pay_input_ranges[0];
        if (range && (range.min_cents || range.max_cents)) {
            compensation = {
                min: range.min_cents ? range.min_cents / 100 : null,
                max: range.max_cents ? range.max_cents / 100 : null,
                currency: range.currency_type || null,
                period: range.interval || "yearly",
            };
        }
    }

    return {
        source: "greenhouse",
        sourceKey,
        externalId: String(job.id),
        title: job.title || "",
        company: displayName || sourceKey,
        location: job.location?.name || "",
        department,
        description: job.content || "",
        postedDate: job.updated_at || job.first_published || null,
        link: job.absolute_url || null,
        sourceUrl: job.absolute_url || `https://boards.greenhouse.io/${sourceKey}`,
        compensation,
    };
}

async function fetchGreenhouseJobs(source, options = {}) {
    const sourceKey = String(source?.sourceKey || source?.source_key || "").trim();
    const displayName = String(source?.displayName || source?.display_name || sourceKey).trim();
    if (!sourceKey) {
        throw new Error("Greenhouse adapter requires a non-empty sourceKey");
    }

    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(sourceKey)}/jobs?content=true`;
    const payload = await fetchJson(url, options);
    const rawJobs = Array.isArray(payload?.jobs) ? payload.jobs : [];

    return {
        isFullSnapshot: true,
        rawListings: rawJobs
            .map((job) => mapGreenhouseJob(job, { sourceKey, displayName }))
            .filter(Boolean),
    };
}

module.exports = {
    mapGreenhouseJob,
    fetchGreenhouseJobs,
};
