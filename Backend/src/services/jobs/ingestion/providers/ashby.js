/**
 * Ashby Public Job Board Adapter
 * Endpoint: https://api.ashbyhq.com/posting-api/job-board/{board_name}?includeCompensation=true
 * Auth: None (public employer careers endpoint)
 */

const { fetchJson } = require("./httpClient");

function extractAshbyCompensation(compensation) {
    if (!compensation || typeof compensation !== "object") return null;

    const components = Array.isArray(compensation.summaryComponents)
        ? compensation.summaryComponents
        : [];
    const salaryComp = components.find(
        (c) => String(c?.compensationType || "").toLowerCase() === "salary"
    );

    if (salaryComp && (salaryComp.minValue || salaryComp.maxValue)) {
        const interval = String(salaryComp.interval || "").toUpperCase();
        const period = interval.includes("MONTH")
            ? "monthly"
            : interval.includes("YEAR") || interval.includes("ANNUAL")
            ? "yearly"
            : null;
        return {
            min: salaryComp.minValue ?? null,
            max: salaryComp.maxValue ?? null,
            currency: salaryComp.currencyCode || null,
            period,
        };
    }

    return null;
}

function mapAshbyEmploymentType(employmentType) {
    if (!employmentType || typeof employmentType !== "string") return null;
    const clean = employmentType.trim().toLowerCase();
    if (clean === "fulltime") return "fulltime";
    if (clean === "parttime") return "parttime";
    if (clean === "intern" || clean === "internship") return "internship";
    if (clean === "contract" || clean === "contractor" || clean === "temporary") return "contract";
    return null;
}

function mapAshbyJob(job, { sourceKey, displayName }) {
    if (!job || !job.id) return null;

    const department = [job.department, job.team].filter(Boolean).join(" / ") || null;
    const workMode = job.workplaceType
        ? String(job.workplaceType).trim().toLowerCase()
        : job.isRemote === true
        ? "remote"
        : null;

    const link = job.applyUrl || job.jobUrl || null;
    const sourceUrl = job.jobUrl || link;

    return {
        source: "ashby",
        sourceKey,
        externalId: String(job.id),
        title: job.title || "",
        company: displayName || sourceKey,
        location: job.location || (job.isRemote ? "Remote" : ""),
        department,
        workMode,
        jobType: mapAshbyEmploymentType(job.employmentType),
        description: job.descriptionPlain || job.descriptionHtml || "",
        postedDate: job.publishedAt || null,
        link,
        sourceUrl,
        compensation: extractAshbyCompensation(job.compensation),
    };
}

async function fetchAshbyJobs(source, options = {}) {
    const sourceKey = String(source?.sourceKey || source?.source_key || "").trim();
    const displayName = String(source?.displayName || source?.display_name || sourceKey).trim();
    if (!sourceKey) {
        throw new Error("Ashby adapter requires a non-empty sourceKey");
    }

    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(sourceKey)}?includeCompensation=true`;
    const payload = await fetchJson(url, options);
    const rawJobs = Array.isArray(payload?.jobs) ? payload.jobs : [];

    return {
        isFullSnapshot: true,
        rawListings: rawJobs
            .map((job) => mapAshbyJob(job, { sourceKey, displayName }))
            .filter(Boolean),
    };
}

module.exports = {
    extractAshbyCompensation,
    mapAshbyJob,
    fetchAshbyJobs,
};
