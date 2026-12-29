/**
 * Job Sync Runner
 *
 * Seeds verified default ATS sources into `job_sources` (never overwriting
 * admin toggles), fetches active postings with bounded concurrency, isolates
 * per-source failures, and reconciles batches through ingestionRepository.
 */

const defaultPool = require("../../../configs/db");
const { DEFAULT_JOB_SOURCES } = require("./defaultSources");
const { createIngestionRepository } = require("./ingestionRepository");
const { fetchJobsForSource: defaultFetchJobsForSource } = require("./providers");

async function seedDefaultSources({ pool = defaultPool, sources = DEFAULT_JOB_SOURCES } = {}) {
    if (!Array.isArray(sources) || sources.length === 0) {
        return { seeded: 0 };
    }

    let seeded = 0;
    for (const src of sources) {
        const provider = String(src.provider || "").trim().toLowerCase();
        const sourceKey = String(src.sourceKey || "").trim().toLowerCase();
        const displayName = String(src.displayName || sourceKey).trim();
        if (!provider || !sourceKey) continue;

        const res = await pool.query(
            `INSERT INTO job_sources (provider, source_key, display_name, is_enabled)
             VALUES ($1, $2, $3, TRUE)
             ON CONFLICT (provider, source_key) DO NOTHING`,
            [provider, sourceKey, displayName]
        );
        seeded += res.rowCount || 0;
    }

    return { seeded };
}

async function loadEnabledSources({ pool = defaultPool, provider = null, sourceKey = null } = {}) {
    const conditions = ["is_enabled = TRUE"];
    const values = [];

    if (provider) {
        values.push(String(provider).trim().toLowerCase());
        conditions.push(`provider = $${values.length}`);
    }
    if (sourceKey) {
        values.push(String(sourceKey).trim().toLowerCase());
        conditions.push(`source_key = $${values.length}`);
    }

    const res = await pool.query(
        `SELECT id, provider, source_key, display_name, is_enabled, last_synced_at
         FROM job_sources
         WHERE ${conditions.join(" AND ")}
         ORDER BY provider ASC, display_name ASC`,
        values
    );

    return res.rows.map((row) => ({
        id: row.id,
        provider: row.provider,
        sourceKey: row.source_key,
        displayName: row.display_name,
        isEnabled: row.is_enabled,
        lastSyncedAt: row.last_synced_at,
    }));
}

async function runWithConcurrency(items, concurrency, worker) {
    const results = new Array(items.length);
    let nextIndex = 0;
    const limit = Math.max(1, Math.min(concurrency, items.length || 1));

    const workers = Array.from({ length: limit }, async () => {
        while (true) {
            const idx = nextIndex++;
            if (idx >= items.length) break;
            results[idx] = await worker(items[idx], idx);
        }
    });

    await Promise.all(workers);
    return results;
}

async function runJobSync({
    pool = defaultPool,
    repository = createIngestionRepository({ pool }),
    fetchJobsForSource = defaultFetchJobsForSource,
    provider = null,
    sourceKey = null,
    concurrency = 4,
    autoSeed = true,
    logger = console,
    fetchOptions = {},
    now = new Date(),
} = {}) {
    let seededCount = 0;
    if (autoSeed) {
        const seedRes = await seedDefaultSources({ pool });
        seededCount = seedRes.seeded;
    }

    const sources = await loadEnabledSources({ pool, provider, sourceKey });
    const summary = {
        seeded: seededCount,
        sourcesTotal: sources.length,
        sourcesSucceeded: 0,
        sourcesSkipped: 0,
        sourcesFailed: 0,
        received: 0,
        filteredNonTech: 0,
        invalid: 0,
        duplicatesRemoved: 0,
        skippedCrossSource: 0,
        inserted: 0,
        updated: 0,
        inactivated: 0,
        failures: [],
        results: [],
    };

    if (sources.length === 0) {
        logger.log("[JOB-SYNC] No enabled sources matched the current filter.");
        return summary;
    }

    await runWithConcurrency(sources, concurrency, async (source) => {
        const label = `${source.provider}:${source.sourceKey}`;
        try {
            const fetched = await fetchJobsForSource(source, fetchOptions);
            if (fetched?.skipped) {
                summary.sourcesSkipped++;
                summary.results.push({ label, status: "skipped", reason: fetched.reason || "Skipped" });
                logger.log(`[JOB-SYNC] ${label} SKIPPED — ${fetched.reason || "not configured"}`);
                return;
            }
            const stats = await repository.reconcileBatch({
                source: source.provider,
                sourceKey: source.sourceKey,
                displayName: source.displayName,
                rawListings: fetched.rawListings,
                isFullSnapshot: Boolean(fetched.isFullSnapshot),
                now,
            });

            summary.sourcesSucceeded++;
            summary.received += stats.received;
            summary.filteredNonTech += stats.filteredNonTech;
            summary.invalid += stats.invalid;
            summary.duplicatesRemoved += stats.duplicatesRemoved;
            summary.skippedCrossSource += stats.skippedCrossSource;
            summary.inserted += stats.inserted;
            summary.updated += stats.updated;
            summary.inactivated += stats.inactivated;
            summary.results.push({ label, status: "ok", ...stats });

            logger.log(
                `[JOB-SYNC] ${label} — received=${stats.received} inserted=${stats.inserted} updated=${stats.updated} filtered=${stats.filteredNonTech} inactivated=${stats.inactivated}`
            );
        } catch (err) {
            const message = err?.message || String(err);
            summary.sourcesFailed++;
            summary.failures.push({ label, error: message });
            summary.results.push({ label, status: "error", error: message });

            await repository.recordSourceFailure({
                provider: source.provider,
                sourceKey: source.sourceKey,
                displayName: source.displayName,
                errorMessage: message,
            });

            logger.error(`[JOB-SYNC] ${label} FAILED — ${message}`);
        }
    });

    return summary;
}

module.exports = {
    seedDefaultSources,
    loadEnabledSources,
    runWithConcurrency,
    runJobSync,
};
