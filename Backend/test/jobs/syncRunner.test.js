const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { runJobSync, seedDefaultSources } = require("../../src/services/jobs/ingestion/syncRunner");
const { parseArgs } = require("../../src/scripts/syncJobs");

describe("syncRunner", () => {
    it("seeds default sources with ON CONFLICT DO NOTHING", async () => {
        const queries = [];
        const pool = {
            query: async (sql, params) => {
                queries.push({ sql, params });
                return { rowCount: 1 };
            },
        };

        const res = await seedDefaultSources({
            pool,
            sources: [
                { provider: "greenhouse", sourceKey: "stripe", displayName: "Stripe" },
                { provider: "ashby", sourceKey: "linear", displayName: "Linear" },
            ],
        });

        assert.equal(res.seeded, 2);
        assert.ok(queries.every((q) => q.sql.includes("ON CONFLICT (provider, source_key) DO NOTHING")));
    });

    it("isolates per-source failures and continues syncing healthy sources", async () => {
        const recordedFailures = [];
        const pool = {
            query: async () => ({
                rows: [
                    { id: "1", provider: "greenhouse", source_key: "broken", display_name: "Broken Co", is_enabled: true },
                    { id: "2", provider: "ashby", source_key: "linear", display_name: "Linear", is_enabled: true },
                ],
            }),
        };

        const repository = {
            reconcileBatch: async ({ sourceKey }) => ({
                source: "ashby",
                sourceKey,
                received: 4,
                filteredNonTech: 1,
                invalid: 0,
                duplicatesRemoved: 0,
                skippedCrossSource: 0,
                inserted: 3,
                updated: 0,
                inactivated: 0,
                activeCount: 3,
            }),
            recordSourceFailure: async (payload) => {
                recordedFailures.push(payload);
            },
        };

        const summary = await runJobSync({
            pool,
            repository,
            autoSeed: false,
            concurrency: 2,
            logger: { log: () => {}, error: () => {} },
            fetchJobsForSource: async (src) => {
                if (src.sourceKey === "broken") throw new Error("HTTP 404");
                return { isFullSnapshot: true, rawListings: [] };
            },
        });

        assert.equal(summary.sourcesTotal, 2);
        assert.equal(summary.sourcesSucceeded, 1);
        assert.equal(summary.sourcesFailed, 1);
        assert.equal(summary.inserted, 3);
        assert.equal(recordedFailures.length, 1);
        assert.equal(recordedFailures[0].sourceKey, "broken");
    });

    it("parses CLI flags cleanly", () => {
        assert.deepEqual(
            parseArgs(["--provider=greenhouse", "--source=stripe", "--concurrency=6"]),
            { seedOnly: false, provider: "greenhouse", sourceKey: "stripe", concurrency: 6 }
        );
        assert.deepEqual(parseArgs(["--seed-only"]), {
            seedOnly: true,
            provider: null,
            sourceKey: null,
            concurrency: 4,
        });
    });
});
