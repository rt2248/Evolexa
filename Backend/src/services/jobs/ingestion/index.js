const { isTechRole } = require("./techRoleFilter");
const {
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
} = require("./normalizer");
const {
    SOURCE_PRIORITY,
    getSourcePriority,
    mergeListingPair,
    deduplicateBatch,
} = require("./deduplicator");
const { createIngestionRepository } = require("./ingestionRepository");
const { DEFAULT_JOB_SOURCES } = require("./defaultSources");
const { PROVIDER_ADAPTERS, getProviderAdapter, fetchJobsForSource } = require("./providers");
const { seedDefaultSources, loadEnabledSources, runJobSync } = require("./syncRunner");

module.exports = {
    isTechRole,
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
    SOURCE_PRIORITY,
    getSourcePriority,
    mergeListingPair,
    deduplicateBatch,
    createIngestionRepository,
    DEFAULT_JOB_SOURCES,
    PROVIDER_ADAPTERS,
    getProviderAdapter,
    fetchJobsForSource,
    seedDefaultSources,
    loadEnabledSources,
    runJobSync,
};
