const { fetchGreenhouseJobs } = require("./greenhouse");
const { fetchLeverJobs } = require("./lever");
const { fetchAshbyJobs } = require("./ashby");
const { fetchHimalayasJobs } = require("./himalayas");
const { fetchRemotiveJobs } = require("./remotive");
const { fetchArbeitnowJobs } = require("./arbeitnow");
const { fetchJoobleJobs } = require("./jooble");

const PROVIDER_ADAPTERS = Object.freeze({
    greenhouse: fetchGreenhouseJobs,
    lever: fetchLeverJobs,
    ashby: fetchAshbyJobs,
    himalayas: fetchHimalayasJobs,
    remotive: fetchRemotiveJobs,
    arbeitnow: fetchArbeitnowJobs,
    jooble: fetchJoobleJobs,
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
