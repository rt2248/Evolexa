const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { fetchJoobleJobs } = require("../../src/services/jobs/ingestion/providers/jooble");
const { runJobSync } = require("../../src/services/jobs/ingestion/syncRunner");

describe("jooble provider adapter", () => {
    it("skips gracefully when the regional API key is missing", async () => {
        const res = await fetchJoobleJobs({ sourceKey: "in" }, { apiKey: "" });
        assert.equal(res.skipped, true);
        assert.match(res.reason, /JOOBLE_API_KEY_IN/);
        assert.deepEqual(res.rawListings, []);
    });

    it("posts JSON queries to the correct regional host and maps jobs cleanly", async () => {
        const calls = [];
        const fetchImpl = async (url, init) => {
            calls.push({ url, init, body: JSON.parse(init.body) });
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    totalCount: 1,
                    jobs: [
                        {
                            id: 778899,
                            title: "Backend Software Engineer",
                            location: "Bengaluru, India",
                            company: "Example Tech Pvt Ltd",
                            salary: "₹20,00,000 - ₹32,00,000",
                            snippet: "Node.js and PostgreSQL role.",
                            type: "Full-time",
                            link: "https://in.jooble.org/desc/778899",
                            updated: "2026-12-28T10:00:00",
                        },
                    ],
                }),
            };
        };

        const res = await fetchJoobleJobs(
            { sourceKey: "in" },
            { apiKey: "fake-key", queries: ["software engineer"], fetchImpl }
        );

        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, "https://in.jooble.org/api/fake-key");
        assert.equal(calls[0].init.method, "POST");
        assert.equal(calls[0].body.keywords, "software engineer");
        assert.equal(calls[0].body.location, "India");
        assert.equal(res.isFullSnapshot, false);
        assert.equal(res.rawListings.length, 1);
        assert.equal(res.rawListings[0].externalId, "778899");
        assert.equal(res.rawListings[0].source, "jooble");
        assert.equal(res.rawListings[0].sourceKey, "in");
        assert.equal(res.rawListings[0].sourceUrl, "https://in.jooble.org/desc/778899");
        assert.deepEqual(res.rawListings[0].compensation, {
            min: 2000000,
            max: 3200000,
            currency: "INR",
            period: "yearly",
        });
    });

    it("counts skipped sources separately in runJobSync without marking failures", async () => {
        const pool = {
            query: async () => ({
                rows: [
                    { id: "1", provider: "jooble", source_key: "in", display_name: "Jooble (India)", is_enabled: true },
                    { id: "2", provider: "remotive", source_key: "software-dev", display_name: "Remotive", is_enabled: true },
                ],
            }),
        };

        const repository = {
            reconcileBatch: async ({ source, sourceKey }) => ({
                source,
                sourceKey,
                received: 2,
                filteredNonTech: 0,
                invalid: 0,
                duplicatesRemoved: 0,
                skippedCrossSource: 0,
                inserted: 2,
                updated: 0,
                inactivated: 0,
                activeCount: 2,
            }),
            recordSourceFailure: async () => {
                throw new Error("recordSourceFailure must not be called for skipped sources");
            },
        };

        const summary = await runJobSync({
            pool,
            repository,
            autoSeed: false,
            logger: { log: () => {}, error: () => {} },
            fetchJobsForSource: async (src) => {
                if (src.provider === "jooble") {
                    return { skipped: true, reason: "Missing JOOBLE_API_KEY_IN", rawListings: [] };
                }
                return { isFullSnapshot: false, rawListings: [] };
            },
        });

        assert.equal(summary.sourcesTotal, 2);
        assert.equal(summary.sourcesSucceeded, 1);
        assert.equal(summary.sourcesSkipped, 1);
        assert.equal(summary.sourcesFailed, 0);
    });

    it("rejects unsupported Jooble regions", async () => {
        await assert.rejects(
            () => fetchJoobleJobs({ sourceKey: "zz" }, { apiKey: "x" }),
            /Unsupported Jooble region/
        );
    });
});
