/**
 * Lever Public Postings Adapter
 * Endpoint (US): https://api.lever.co/v0/postings/{site_slug}?mode=json
 * Endpoint (EU): https://api.eu.lever.co/v0/postings/{site_slug}?mode=json
 * Auth: None (public employer careers endpoint)
 */

const { fetchJson } = require("./httpClient");

function extractLeverRequirements(lists) {
    if (!Array.isArray(lists)) return [];
    const items = [];
    for (const section of lists) {
        const content = typeof section?.content === "string" ? section.content : "";
        if (!content) continue;
        // Lever stores list items as <li>...</li> HTML snippets
        const matches = content.match(/<li[^>]*>([\s\S]*?)<\/li>/gi) || [];
        for (const m of matches) {
            const plain = m.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
            if (plain) items.push(plain);
        }
    }
    return items;
}

function mapLeverWorkMode(workplaceType) {
    if (!workplaceType || typeof workplaceType !== "string") return null;
    const clean = workplaceType.trim().toLowerCase();
    if (clean === "unspecified" || !clean) return null;
    return clean;
}

function mapLeverJob(job, { sourceKey, displayName }) {
    if (!job || !job.id) return null;

    const categories = job.categories || {};
    const location =
        categories.location ||
        (Array.isArray(categories.allLocations) ? categories.allLocations[0] : "") ||
        "";

    const department = [categories.department, categories.team].filter(Boolean).join(" / ") || null;

    let compensation = null;
    if (job.salaryRange && (job.salaryRange.min || job.salaryRange.max)) {
        const rawInterval = String(job.salaryRange.interval || "").toLowerCase();
        const period = rawInterval.includes("month")
            ? "monthly"
            : rawInterval.includes("year") || rawInterval.includes("annual")
            ? "yearly"
            : null;
        compensation = {
            min: job.salaryRange.min ?? null,
            max: job.salaryRange.max ?? null,
            currency: job.salaryRange.currency || null,
            period,
        };
    }

    const link = job.applyUrl || job.hostedUrl || null;
    const sourceUrl = job.hostedUrl || link;

    return {
        source: "lever",
        sourceKey,
        externalId: String(job.id),
        title: job.text || "",
        company: displayName || sourceKey,
        location,
        department,
        workMode: mapLeverWorkMode(job.workplaceType),
        jobType: categories.commitment || null,
        description: job.descriptionPlain || job.description || "",
        requirements: extractLeverRequirements(job.lists),
        postedDate: job.createdAt ? new Date(job.createdAt) : null,
        link,
        sourceUrl,
        compensation,
    };
}

async function fetchLeverJobs(source, options = {}) {
    const sourceKey = String(source?.sourceKey || source?.source_key || "").trim();
    const displayName = String(source?.displayName || source?.display_name || sourceKey).trim();
    if (!sourceKey) {
        throw new Error("Lever adapter requires a non-empty sourceKey");
    }

    const host = source?.region === "eu" ? "api.eu.lever.co" : "api.lever.co";
    const url = `https://${host}/v0/postings/${encodeURIComponent(sourceKey)}?mode=json`;
    const payload = await fetchJson(url, options);
    const rawJobs = Array.isArray(payload) ? payload : [];

    return {
        isFullSnapshot: true,
        rawListings: rawJobs
            .map((job) => mapLeverJob(job, { sourceKey, displayName }))
            .filter(Boolean),
    };
}

module.exports = {
    extractLeverRequirements,
    mapLeverJob,
    fetchLeverJobs,
};
