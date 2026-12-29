/**
 * Job Ingestion Repository & Batch Reconciler
 *
 * Orchestrates filtering, normalization, deduplication, transactional Postgres
 * upserts, tag syncing, staleness reaping (soft expiry — never deletes tracked
 * rows), and source health telemetry in `job_sources`.
 */

const defaultPool = require("../../../configs/db");
const { isTechRole } = require("./techRoleFilter");
const { normalizeJobListing } = require("./normalizer");
const { deduplicateBatch, getSourcePriority } = require("./deduplicator");

async function syncTagsForListing(client, listingId, tags = []) {
    const cleanTags = Array.from(
        new Set(
            (Array.isArray(tags) ? tags : [])
                .map((t) => (typeof t === "string" ? t.trim().toLowerCase() : ""))
                .filter(Boolean)
        )
    );

    if (cleanTags.length === 0) {
        await client.query("DELETE FROM listing_tags WHERE listing_id = $1", [listingId]);
        return;
    }

    await client.query(
        `INSERT INTO tags (name)
         SELECT UNNEST($1::text[])
         ON CONFLICT (name) DO NOTHING`,
        [cleanTags]
    );

    const tagRows = await client.query(
        `SELECT id FROM tags WHERE name = ANY($1::text[])`,
        [cleanTags]
    );
    const tagIds = tagRows.rows.map((row) => row.id);

    await client.query(
        `DELETE FROM listing_tags
         WHERE listing_id = $1
           AND NOT (tag_id = ANY($2::uuid[]))`,
        [listingId, tagIds]
    );

    await client.query(
        `INSERT INTO listing_tags (listing_id, tag_id)
         SELECT $1::uuid, UNNEST($2::uuid[])
         ON CONFLICT (listing_id, tag_id) DO NOTHING`,
        [listingId, tagIds]
    );
}

async function upsertSingleListing(client, listing, syncTimestamp) {
    // Check if another active source with higher priority already owns this dedup_hash
    if (listing.dedupHash) {
        const conflictRes = await client.query(
            `SELECT id, source, source_key, external_id
             FROM job_listings
             WHERE dedup_hash = $1
               AND is_active = TRUE
               AND NOT (source = $2 AND external_id = $3)
             LIMIT 1`,
            [listing.dedupHash, listing.source, listing.externalId]
        );

        if (conflictRes.rows.length > 0) {
            const existing = conflictRes.rows[0];
            const incomingPriority = getSourcePriority(listing.source);
            const existingPriority = getSourcePriority(existing.source);
            if (existingPriority >= incomingPriority) {
                return { status: "skipped_duplicate", id: existing.id };
            }
            // Incoming direct ATS source beats an existing aggregator copy: retire the lower-priority copy
            await client.query(
                `UPDATE job_listings
                 SET is_active = FALSE, updated_at = $2
                 WHERE id = $1`,
                [existing.id, syncTimestamp]
            );
        }
    }

    const upsertRes = await client.query(
        `INSERT INTO job_listings (
            source, source_key, external_id, source_url, dedup_hash,
            title, company, location, raw_location, department,
            job_type, work_mode, experience_level,
            compensation_min, compensation_max, compensation_period, compensation_currency,
            posted_date, description, requirements, link,
            is_active, last_seen_at, updated_at
        ) VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9, $10,
            $11, $12, $13,
            $14, $15, $16, $17,
            $18, $19, $20, $21,
            TRUE, $22, $22
        )
        ON CONFLICT (source, external_id)
        WHERE source IS NOT NULL AND external_id IS NOT NULL
        DO UPDATE SET
            source_key = EXCLUDED.source_key,
            source_url = EXCLUDED.source_url,
            dedup_hash = EXCLUDED.dedup_hash,
            title = EXCLUDED.title,
            company = EXCLUDED.company,
            location = EXCLUDED.location,
            raw_location = EXCLUDED.raw_location,
            department = EXCLUDED.department,
            job_type = EXCLUDED.job_type,
            work_mode = EXCLUDED.work_mode,
            experience_level = EXCLUDED.experience_level,
            compensation_min = EXCLUDED.compensation_min,
            compensation_max = EXCLUDED.compensation_max,
            compensation_period = EXCLUDED.compensation_period,
            compensation_currency = EXCLUDED.compensation_currency,
            posted_date = EXCLUDED.posted_date,
            description = EXCLUDED.description,
            requirements = EXCLUDED.requirements,
            link = EXCLUDED.link,
            is_active = TRUE,
            last_seen_at = EXCLUDED.last_seen_at,
            updated_at = EXCLUDED.updated_at
        RETURNING id, (xmax = 0) AS inserted`,
        [
            listing.source,
            listing.sourceKey,
            listing.externalId,
            listing.sourceUrl,
            listing.dedupHash,
            listing.title,
            listing.company,
            listing.location,
            listing.rawLocation,
            listing.department,
            listing.jobType,
            listing.workMode,
            listing.experienceLevel,
            listing.compensationMin,
            listing.compensationMax,
            listing.compensationPeriod,
            listing.compensationCurrency,
            listing.postedDate,
            listing.description,
            listing.requirements,
            listing.link,
            syncTimestamp,
        ]
    );

    const row = upsertRes.rows[0];
    await syncTagsForListing(client, row.id, listing.tags);

    return {
        status: row.inserted ? "inserted" : "updated",
        id: row.id,
    };
}

function createIngestionRepository({ pool = defaultPool } = {}) {
    async function recordSourceFailure({ provider, sourceKey, displayName, errorMessage }) {
        try {
            await pool.query(
                `INSERT INTO job_sources (provider, source_key, display_name, last_synced_at, last_status, last_error, updated_at)
                 VALUES ($1, $2, $3, NOW(), 'error', $4, NOW())
                 ON CONFLICT (provider, source_key)
                 DO UPDATE SET
                     last_synced_at = NOW(),
                     last_status = 'error',
                     last_error = EXCLUDED.last_error,
                     updated_at = NOW()`,
                [provider, sourceKey, displayName || sourceKey, String(errorMessage).slice(0, 500)]
            );
        } catch {
            // Never mask the primary sync error if telemetry update fails
        }
    }

    /**
     * Reconciles a batch of raw listings from a single source into Postgres.
     *
     * @param {Object} params
     * @param {string} params.source - Provider key (e.g. 'greenhouse', 'lever', 'himalayas')
     * @param {string} [params.sourceKey] - Sub-source identifier (e.g. company slug 'stripe' or country 'in')
     * @param {string} [params.displayName] - Human-readable label for job_sources
     * @param {Object[]} params.rawListings - Raw DTOs from provider adapter
     * @param {boolean} [params.isFullSnapshot=false] - True for complete ATS board snapshots
     * @param {boolean} [params.allowEmptySnapshotReap=false] - Safety guard against empty upstream glitches
     * @param {number} [params.staleAfterDays=14] - Rolling TTL for non-snapshot aggregator feeds
     * @param {boolean} [params.applyTechFilter=true] - Filter to broader-tech roles
     * @param {Date} [params.now=new Date()]
     */
    async function reconcileBatch({
        source,
        sourceKey = source,
        displayName = sourceKey,
        rawListings = [],
        isFullSnapshot = false,
        allowEmptySnapshotReap = false,
        staleAfterDays = 14,
        applyTechFilter = true,
        now = new Date(),
    }) {
        const provider = String(source || "").trim().toLowerCase();
        const normalizedKey = String(sourceKey || provider).trim().toLowerCase();
        if (!provider) {
            throw new Error("reconcileBatch requires a non-empty source provider");
        }

        const stats = {
            source: provider,
            sourceKey: normalizedKey,
            received: Array.isArray(rawListings) ? rawListings.length : 0,
            filteredNonTech: 0,
            invalid: 0,
            duplicatesRemoved: 0,
            skippedCrossSource: 0,
            inserted: 0,
            updated: 0,
            inactivated: 0,
            activeCount: 0,
            reapSkipped: false,
        };

        const syncTimestamp = now instanceof Date ? now.toISOString() : new Date(now).toISOString();

        // 1. Filter + normalize purely in memory before touching DB
        const normalized = [];
        for (const raw of Array.isArray(rawListings) ? rawListings : []) {
            if (applyTechFilter && !isTechRole({ title: raw?.title, department: raw?.department })) {
                stats.filteredNonTech++;
                continue;
            }
            const res = normalizeJobListing(
                { ...raw, source: provider, sourceKey: normalizedKey },
                { fallbackDate: syncTimestamp }
            );
            if (!res.valid) {
                stats.invalid++;
                continue;
            }
            normalized.push(res.listing);
        }

        // 2. Deduplicate inside batch
        const { unique, duplicatesRemoved } = deduplicateBatch(normalized);
        stats.duplicatesRemoved = duplicatesRemoved;

        const client = await pool.connect();
        try {
            await client.query("BEGIN");

            await client.query(
                `INSERT INTO job_sources (provider, source_key, display_name, is_enabled, updated_at)
                 VALUES ($1, $2, $3, TRUE, $4)
                 ON CONFLICT (provider, source_key)
                 DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = EXCLUDED.updated_at`,
                [provider, normalizedKey, displayName, syncTimestamp]
            );

            for (const listing of unique) {
                const outcome = await upsertSingleListing(client, listing, syncTimestamp);
                if (outcome.status === "inserted") stats.inserted++;
                else if (outcome.status === "updated") stats.updated++;
                else if (outcome.status === "skipped_duplicate") stats.skippedCrossSource++;
            }

            // 3. Soft-expire stale rows (never deletes rows referenced by user tracker)
            if (isFullSnapshot) {
                if (stats.received === 0 && !allowEmptySnapshotReap) {
                    stats.reapSkipped = true;
                } else {
                    const reapRes = await client.query(
                        `UPDATE job_listings
                         SET is_active = FALSE, updated_at = $3
                         WHERE source = $1
                           AND source_key = $2
                           AND is_active = TRUE
                           AND (last_seen_at IS NULL OR last_seen_at < $3::timestamptz)`,
                        [provider, normalizedKey, syncTimestamp]
                    );
                    stats.inactivated = reapRes.rowCount || 0;
                }
            } else if (staleAfterDays > 0) {
                const cutoff = new Date(new Date(syncTimestamp).getTime() - staleAfterDays * 86400000).toISOString();
                const reapRes = await client.query(
                    `UPDATE job_listings
                     SET is_active = FALSE, updated_at = $3
                     WHERE source = $1
                       AND source_key = $2
                       AND is_active = TRUE
                       AND last_seen_at < $4::timestamptz`,
                    [provider, normalizedKey, syncTimestamp, cutoff]
                );
                stats.inactivated = reapRes.rowCount || 0;
            }

            const countRes = await client.query(
                `SELECT COUNT(*)::int AS active_count
                 FROM job_listings
                 WHERE source = $1 AND source_key = $2 AND is_active = TRUE`,
                [provider, normalizedKey]
            );
            stats.activeCount = countRes.rows[0]?.active_count ?? 0;

            await client.query(
                `UPDATE job_sources
                 SET last_synced_at = $3,
                     last_status = 'success',
                     last_error = NULL,
                     job_count = $4,
                     updated_at = $3
                 WHERE provider = $1 AND source_key = $2`,
                [provider, normalizedKey, syncTimestamp, stats.activeCount]
            );

            await client.query("COMMIT");
            return stats;
        } catch (err) {
            await client.query("ROLLBACK");
            await recordSourceFailure({
                provider,
                sourceKey: normalizedKey,
                displayName,
                errorMessage: err.message || err,
            });
            throw err;
        } finally {
            client.release();
        }
    }

    return {
        reconcileBatch,
        recordSourceFailure,
    };
}

module.exports = {
    createIngestionRepository,
    syncTagsForListing,
    upsertSingleListing,
};
