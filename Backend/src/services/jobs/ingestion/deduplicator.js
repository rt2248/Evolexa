/**
 * Cross-Source Job Deduplicator
 *
 * Ranks direct employer ATS feeds above remote boards and aggregators so
 * canonical apply links always point straight to the employer when available,
 * while backfilling any missing metadata (salary, description, tags) from
 * secondary listings matching the same dedupHash.
 */

const SOURCE_PRIORITY = Object.freeze({
    greenhouse: 100,
    lever: 100,
    ashby: 100,
    himalayas: 70,
    remotive: 65,
    arbeitnow: 60,
    jooble: 40,
    adzuna: 40,
    manual: 20,
});

function getSourcePriority(source) {
    if (!source || typeof source !== "string") return 0;
    return SOURCE_PRIORITY[source.toLowerCase()] ?? 10;
}

function completenessScore(listing) {
    let score = 0;
    if (listing.description) score += 2;
    if (listing.compensationMin !== null || listing.compensationMax !== null) score += 3;
    if (listing.workMode) score += 1;
    if (listing.experienceLevel) score += 1;
    if (Array.isArray(listing.requirements) && listing.requirements.length > 0) score += 1;
    if (Array.isArray(listing.tags) && listing.tags.length > 0) score += 1;
    return score;
}

function shouldPreferCandidate(candidate, existing) {
    const candPri = getSourcePriority(candidate.source);
    const existPri = getSourcePriority(existing.source);
    if (candPri !== existPri) return candPri > existPri;

    const candComplete = completenessScore(candidate);
    const existComplete = completenessScore(existing);
    if (candComplete !== existComplete) return candComplete > existComplete;

    // Newer postedDate wins ties
    if (candidate.postedDate && existing.postedDate && candidate.postedDate !== existing.postedDate) {
        return candidate.postedDate > existing.postedDate;
    }

    return false;
}

function mergeListingPair(preferred, fallback) {
    const mergedTags = Array.from(
        new Set([...(preferred.tags || []), ...(fallback.tags || [])])
    ).slice(0, 25);

    const hasPreferredComp =
        preferred.compensationMin !== null || preferred.compensationMax !== null;

    return {
        ...preferred,
        workMode: preferred.workMode ?? fallback.workMode ?? null,
        experienceLevel: preferred.experienceLevel ?? fallback.experienceLevel ?? null,
        department: preferred.department ?? fallback.department ?? null,
        compensationMin: hasPreferredComp ? preferred.compensationMin : fallback.compensationMin,
        compensationMax: hasPreferredComp ? preferred.compensationMax : fallback.compensationMax,
        compensationPeriod: hasPreferredComp
            ? preferred.compensationPeriod
            : fallback.compensationPeriod,
        compensationCurrency: hasPreferredComp
            ? preferred.compensationCurrency
            : fallback.compensationCurrency,
        description:
            preferred.description && preferred.description.length >= (fallback.description?.length || 0)
                ? preferred.description
                : fallback.description || preferred.description,
        requirements:
            Array.isArray(preferred.requirements) && preferred.requirements.length > 0
                ? preferred.requirements
                : fallback.requirements || [],
        tags: mergedTags,
    };
}

/**
 * Deduplicates a batch of normalized listings:
 * 1. Exact source identity: (source, externalId)
 * 2. Cross-source identity: dedupHash (preferring higher source priority & richer metadata)
 *
 * @param {Object[]} listings
 * @returns {{ unique: Object[], duplicatesRemoved: number }}
 */
function deduplicateBatch(listings = []) {
    if (!Array.isArray(listings) || listings.length === 0) {
        return { unique: [], duplicatesRemoved: 0 };
    }

    const bySourceExternal = new Map();
    let duplicatesRemoved = 0;

    // Pass 1: exact (source, externalId)
    for (const item of listings) {
        if (!item || !item.source || !item.externalId) continue;
        const key = `${item.source}::${item.externalId}`;
        if (!bySourceExternal.has(key)) {
            bySourceExternal.set(key, item);
        } else {
            duplicatesRemoved++;
            const existing = bySourceExternal.get(key);
            const preferred = shouldPreferCandidate(item, existing) ? item : existing;
            const fallback = preferred === item ? existing : item;
            bySourceExternal.set(key, mergeListingPair(preferred, fallback));
        }
    }

    // Pass 2: cross-source dedupHash
    const byDedupHash = new Map();
    const withoutHash = [];

    for (const item of bySourceExternal.values()) {
        if (!item.dedupHash) {
            withoutHash.push(item);
            continue;
        }
        if (!byDedupHash.has(item.dedupHash)) {
            byDedupHash.set(item.dedupHash, item);
        } else {
            duplicatesRemoved++;
            const existing = byDedupHash.get(item.dedupHash);
            const preferred = shouldPreferCandidate(item, existing) ? item : existing;
            const fallback = preferred === item ? existing : item;
            byDedupHash.set(item.dedupHash, mergeListingPair(preferred, fallback));
        }
    }

    return {
        unique: [...byDedupHash.values(), ...withoutHash],
        duplicatesRemoved,
    };
}

module.exports = {
    SOURCE_PRIORITY,
    getSourcePriority,
    mergeListingPair,
    shouldPreferCandidate,
    deduplicateBatch,
};
