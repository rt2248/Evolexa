const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { discoverMigrations, runSchemaMigrations } = require("../../src/services/db/migrationRunner");

describe("migrationRunner", () => {
    it("preserves manifest order, excludes bootstrap & rollback SQL, and appends new SQL sorted", () => {
        const result = discoverMigrations({
            schemaDir: "/fake",
            manifest: [
                { filename: "first.sql", transactional: true },
                { filename: "missing.sql", transactional: true },
            ],
            existsSync: (p) => !p.endsWith("missing.sql"),
            readdirSync: () => [
                "user.sql",
                "jobs.sql",
                "job_listing.sql",
                "z_new_feature.sql",
                "a_new_feature.sql",
                "a_new_feature_rollback.sql",
                "first.sql",
                "notes.txt",
            ],
        });

        assert.deepEqual(
            result.map((r) => r.filename),
            ["first.sql", "a_new_feature.sql", "z_new_feature.sql"]
        );
    });

    it("applies new migrations once, baselines existing ones, and skips recorded ones", async () => {
        const queries = [];
        const recorded = new Set(["already_done.sql"]);
        let released = false;

        const fakeClient = {
            query: async (sql, params = []) => {
                queries.push({ sql, params });
                if (sql.includes("SELECT filename FROM schema_migrations")) {
                    return { rows: Array.from(recorded).map((filename) => ({ filename })) };
                }
                if (sql.includes("SELECT 1 FROM schema_migrations")) {
                    return { rowCount: recorded.has(params[0]) ? 1 : 0, rows: [] };
                }
                if (sql.includes("INSERT INTO schema_migrations")) {
                    recorded.add(params[0]);
                    return { rowCount: 1, rows: [] };
                }
                return { rowCount: 0, rows: [] };
            },
            release: () => {
                released = true;
            },
        };

        const fakePool = { connect: async () => fakeClient };
        const logs = [];
        const summary = await runSchemaMigrations({
            pool: fakePool,
            schemaDir: "/fake",
            manifest: [
                { filename: "already_done.sql", transactional: true },
                { filename: "existing_table.sql", transactional: true, isAlreadyApplied: async () => true },
                { filename: "brand_new.sql", transactional: true, isAlreadyApplied: async () => false },
            ],
            existsSync: () => true,
            readdirSync: () => ["already_done.sql", "existing_table.sql", "brand_new.sql"],
            readFileSync: () => "CREATE TABLE demo (id INT);",
            logger: { log: (m) => logs.push(m) },
        });

        assert.deepEqual(summary, {
            applied: ["brand_new.sql"],
            baselined: ["existing_table.sql"],
            skipped: ["already_done.sql"],
        });
        assert.equal(released, true);
        assert.ok(recorded.has("brand_new.sql"));
        assert.ok(recorded.has("existing_table.sql"));
        assert.ok(queries.some((q) => q.sql === "BEGIN"));
        assert.ok(queries.some((q) => q.sql === "COMMIT"));
        assert.ok(queries.some((q) => q.sql === "CREATE TABLE demo (id INT);"));
    });

    it("rolls back a failing transactional migration and releases the client", async () => {
        const queries = [];
        let released = false;

        const fakeClient = {
            query: async (sql) => {
                queries.push(sql);
                if (sql.includes("SELECT filename FROM schema_migrations")) return { rows: [] };
                if (sql.includes("SELECT 1 FROM schema_migrations")) return { rowCount: 0, rows: [] };
                if (sql === "BROKEN SQL;") throw new Error("syntax error");
                return { rowCount: 0, rows: [] };
            },
            release: () => {
                released = true;
            },
        };

        await assert.rejects(
            () =>
                runSchemaMigrations({
                    pool: { connect: async () => fakeClient },
                    schemaDir: "/fake",
                    manifest: [{ filename: "bad.sql", transactional: true }],
                    existsSync: () => true,
                    readdirSync: () => ["bad.sql"],
                    readFileSync: () => "BROKEN SQL;",
                    logger: { log: () => {} },
                }),
            /Migration 'bad\.sql' failed: syntax error/
        );

        assert.ok(queries.includes("ROLLBACK"));
        assert.equal(released, true);
    });
});
