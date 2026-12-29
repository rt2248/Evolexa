const { fetchGreenhouseJobs } = require("./greenhouse");
const { fetchLeverJobs } = require("./lever");
const { fetchAshbyJobs } = require("./ashby");

const PROVIDER_ADAPTERS = Object.freeze({
    greenhouse: fetchGreenhouseJobs,
    lever: fetchLeverJobs,
    ashby: fetchAshbyJobs,
});

function getProviderAdapter(provider) {
    const key = String(provider || "").trim().toLowerCase();
    return PROVIDER_ADAPTERS[key] || null;
}

async function fetchJobsForSource(source, options = {}) {
    const adapter = getProviderAdapter(source?.provider);
    if (!adapter) {
        throw new Error(`Unsupported job source provider: '${source?.provider}'`);
    }
    return adapter(source, options);
}

module.exports = {
    PROVIDER_ADAPTERS,
    getProviderAdapter,
    fetchJobsForSource,
};
