/**
 * Standalone Job Sync CLI
 *
 * Usage:
 *   npm run sync:jobs
 *   node src/scripts/syncJobs.js --seed-only
 *   node src/scripts/syncJobs.js --provider=greenhouse
 *   node src/scripts/syncJobs.js --provider=ashby --source=linear
 *   node src/scripts/syncJobs.js --concurrency=4
 */

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });

const pool = require("../configs/db");
const { isRedisConfigured, connectRedis, closeRedis } = require("../configs/redis");
const { defaultCacheService } = require("../services/cache/cacheService");
const { seedDefaultSources, runJobSync } = require("../services/jobs/ingestion/syncRunner");

function parseArgs(argv = process.argv.slice(2)) {
    const opts = {
        seedOnly: false,
        provider: null,
        sourceKey: null,
        concurrency: 4,
    };

    for (const arg of argv) {
        if (arg === "--seed-only") {
            opts.seedOnly = true;
        } else if (arg.startsWith("--provider=")) {
            opts.provider = arg.slice("--provider=".length).trim() || null;
        } else if (arg.startsWith("--source=")) {
            opts.sourceKey = arg.slice("--source=".length).trim() || null;
        } else if (arg.startsWith("--concurrency=")) {
            const parsed = Number(arg.slice("--concurrency=".length));
            if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12) {
                opts.concurrency = parsed;
            }
        }
    }

    return opts;
}

async function main() {
    const opts = parseArgs();
    const startedAt = Date.now();

    try {
        if (opts.seedOnly) {
            const res = await seedDefaultSources({ pool });
            console.log(`[JOB-SYNC] Seeded ${res.seeded} new source(s) into job_sources.`);
            return;
        }

        console.log(
            `[JOB-SYNC] Starting ATS sync (provider=${opts.provider || "all"}, source=${opts.sourceKey || "all"}, concurrency=${opts.concurrency})...`
        );

        const summary = await runJobSync({
            pool,
            provider: opts.provider,
            sourceKey: opts.sourceKey,
            concurrency: opts.concurrency,
        });

        const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
        console.log(
            `[JOB-SYNC] Complete in ${elapsedSec}s — ` +
            `sources=${summary.sourcesSucceeded}/${summary.sourcesTotal} ok (${summary.sourcesSkipped || 0} skipped, ${summary.sourcesFailed} failed), ` +
            `seeded=${summary.seeded}, received=${summary.received}, ` +
            `inserted=${summary.inserted}, updated=${summary.updated}, ` +
            `filteredNonTech=${summary.filteredNonTech}, invalidated=${summary.invalid}, ` +
            `dupes=${summary.duplicatesRemoved + summary.skippedCrossSource}, ` +
            `inactivated=${summary.inactivated}`
        );

        if (isRedisConfigured() && (summary.inserted + summary.updated + summary.inactivated) > 0) {
            const redisClient = await connectRedis();
            if (redisClient) {
                await defaultCacheService.invalidatePrefix("listings:");
                await defaultCacheService.invalidatePrefix("recommendations:");
                console.log("[JOB-SYNC] Invalidated cached listings and recommendations in Redis.");
            }
        }

        if (summary.sourcesSucceeded === 0 && summary.sourcesFailed > 0) {
            process.exitCode = 1;
        }
    } catch (err) {
        console.error("[JOB-SYNC] Fatal sync error:", err.message || err);
        process.exitCode = 1;
    } finally {
        await closeRedis();
        await pool.end();
    }
}

if (require.main === module) {
    main();
}

module.exports = { parseArgs, main };
