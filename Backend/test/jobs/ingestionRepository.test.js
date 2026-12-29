const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createIngestionRepository } = require("../../src/services/jobs/ingestion/ingestionRepository");

function createMockPool({ onQuery } = {}) {
    const queries = [];
    let released = false;

    const client = {
        query: async (sql, params = []) => {
            queries.push({ sql, params });
            if (onQuery) {
                const handled = await onQuery(sql, params);
                if (handled !== undefined) return handled;
            }
            if (sql.includes("INSERT INTO job_listings")) {
                return { rows: [{ id: "listing-uuid-1", inserted: true }], rowCount: 1 };
            }
            if (sql.includes("SELECT id FROM tags")) {
                return { rows: (params[0] || []).map((_, idx) => ({ id: `tag-${idx}` })) };
            }
            if (sql.includes("COUNT(*)::int AS active_count")) {
                return { rows: [{ active_count: 1 }] };
            }
            if (sql.includes("UPDATE job_listings") && sql.includes("is_active = FALSE")) {
                return { rows: [], rowCount: 2 };
            }
            return { rows: [], rowCount: 0 };
        },
        release: () => {
            released = true;
        },
    };

    const pool = {
        connect: async () => client,
        query: async (sql, params = []) => {
            queries.push({ sql, params });
            return { rows: [], rowCount: 0 };
        },
    };

    return { pool, queries, isReleased: () => released };
}

describe("ingestionRepository", () => {
    it("filters non-tech roles, upserts active tech listings, reaps stale snapshot rows, and updates source health", async () => {
        const mock = createMockPool();
        const repo = createIngestionRepository({ pool: mock.pool });

        const stats = await repo.reconcileBatch({
            source: "greenhouse",
            sourceKey: "acme",
            displayName: "Acme Corp",
            isFullSnapshot: true,
            now: new Date("2026-12-29T08:00:00Z"),
            rawListings: [
                {
                    externalId: "1",
                    title: "Senior Backend Engineer",
                    company: "Acme Corp",
                    location: "Remote",
                    description: "Build APIs with Node.js and PostgreSQL",
                    link: "https://boards.greenhouse.io/acme/jobs/1",
                },
                {
                    externalId: "2",
                    title: "Account Executive",
                    company: "Acme Corp",
                    location: "Remote",
                    link: "https://boards.greenhouse.io/acme/jobs/2",
                },
                {
                    externalId: "3",
                    title: "Frontend Engineer",
                    company: "Acme Corp",
                    link: "javascript:alert(1)",
                },
            ],
        });

        assert.equal(stats.received, 3);
        assert.equal(stats.filteredNonTech, 1);
        assert.equal(stats.invalid, 1);
        assert.equal(stats.inserted, 1);
        assert.equal(stats.inactivated, 2);
        assert.equal(stats.activeCount, 1);
        assert.equal(stats.reapSkipped, false);
        assert.equal(mock.isReleased(), true);
        assert.ok(mock.queries.some((q) => q.sql === "COMMIT"));
        assert.ok(mock.queries.some((q) => q.sql.includes("INSERT INTO tags")));
    });

    it("guards against reaping a full snapshot when upstream returns zero listings", async () => {
        const mock = createMockPool();
        const repo = createIngestionRepository({ pool: mock.pool });

        const stats = await repo.reconcileBatch({
            source: "greenhouse",
            sourceKey: "acme",
            isFullSnapshot: true,
            rawListings: [],
        });

        assert.equal(stats.reapSkipped, true);
        assert.equal(stats.inactivated, 0);
        assert.ok(!mock.queries.some((q) => q.sql.includes("SET is_active = FALSE")));
    });

    it("skips inserting an aggregator copy when a higher-priority active listing owns the dedup_hash", async () => {
        const mock = createMockPool({
            onQuery: (sql) => {
                if (sql.includes("WHERE dedup_hash = $1")) {
                    return {
                        rows: [{ id: "existing-gh-id", source: "greenhouse", source_key: "acme", external_id: "99" }],
                    };
                }
                return undefined;
            },
        });
        const repo = createIngestionRepository({ pool: mock.pool });

        const stats = await repo.reconcileBatch({
            source: "jooble",
            sourceKey: "in",
            rawListings: [
                {
                    externalId: "j-1",
                    title: "Senior Backend Engineer",
                    company: "Acme",
                    location: "Remote",
                    link: "https://jooble.org/jobs/j-1",
                },
            ],
        });

        assert.equal(stats.skippedCrossSource, 1);
        assert.equal(stats.inserted, 0);
        assert.ok(!mock.queries.some((q) => q.sql.includes("INSERT INTO job_listings")));
    });

    it("rolls back and records source error telemetry when DB write fails", async () => {
        const mock = createMockPool({
            onQuery: (sql) => {
                if (sql.includes("INSERT INTO job_listings")) {
                    throw new Error("connection lost");
                }
                return undefined;
            },
        });
        const repo = createIngestionRepository({ pool: mock.pool });

        await assert.rejects(
            () =>
                repo.reconcileBatch({
                    source: "lever",
                    sourceKey: "beta",
                    rawListings: [
                        {
                            externalId: "l-1",
                            title: "Platform Engineer",
                            company: "Beta",
                            location: "London",
                            link: "https://jobs.lever.co/beta/l-1",
                        },
                    ],
                }),
            /connection lost/
        );

        assert.ok(mock.queries.some((q) => q.sql === "ROLLBACK"));
        assert.ok(mock.queries.some((q) => q.sql.includes("'error'")));
        assert.equal(mock.isReleased(), true);
    });
});
