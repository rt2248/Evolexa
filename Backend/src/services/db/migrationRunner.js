const fs = require("fs");
const path = require("path");

const SCHEMA_DIR = path.join(__dirname, "../../models/schema");
const EXCLUDED_SCHEMA_FILES = new Set(["user.sql", "jobs.sql", "job_listing.sql"]);
const ADVISORY_LOCK_KEY = 739182645; // Stable arbitrary int32/bigint lock key for Evolexa migrations

const tableExists = async (client, tableName) => {
    const res = await client.query(
        `SELECT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = $1
        ) AS exists`,
        [tableName]
    );
    return Boolean(res.rows[0]?.exists);
};

const columnExists = async (client, tableName, columnName) => {
    const res = await client.query(
        `SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2
        ) AS exists`,
        [tableName, columnName]
    );
    return Boolean(res.rows[0]?.exists);
};

const constraintExists = async (client, tableName, constraintName) => {
    const res = await client.query(
        `SELECT EXISTS (
            SELECT 1 FROM pg_constraint c
            JOIN pg_class t ON c.conrelid = t.oid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public' AND t.relname = $1 AND c.conname = $2
        ) AS exists`,
        [tableName, constraintName]
    );
    return Boolean(res.rows[0]?.exists);
};

const enumValueExists = async (client, enumName, enumValue) => {
    const res = await client.query(
        `SELECT EXISTS (
            SELECT 1 FROM pg_enum e
            JOIN pg_type t ON e.enumtypid = t.oid
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE n.nspname = 'public' AND t.typname = $1 AND e.enumlabel = $2
        ) AS exists`,
        [enumName, enumValue]
    );
    return Boolean(res.rows[0]?.exists);
};

/**
 * Dependency-ordered manifest for existing schema files that predate numeric prefixes.
 * Any newly added *.sql file in Backend/src/models/schema/ (excluding *_rollback.sql
 * and bootstrap files) is automatically discovered and appended in sorted order.
 */
const DEFAULT_MIGRATION_MANIFEST = [
    {
        filename: "account_security.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            (await columnExists(client, "users", "token_version")) &&
            (await columnExists(client, "users", "password_changed_at")),
    },
    {
        filename: "google_oauth.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            (await columnExists(client, "users", "google_id")) &&
            (await columnExists(client, "users", "auth_provider")),
    },
    {
        filename: "add_to_tracker.sql",
        transactional: false,
        isAlreadyApplied: async (client) =>
            (await enumValueExists(client, "job_status", "saved")) &&
            (await columnExists(client, "jobs", "source_listing_id")) &&
            (await columnExists(client, "users", "return_prompts_enabled")),
    },
    {
        filename: "profile.sql",
        transactional: true,
        isAlreadyApplied: async (client) => tableExists(client, "user_profiles"),
    },
    {
        filename: "profile_custom_links.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            columnExists(client, "user_profiles", "custom_links"),
    },
    {
        filename: "resume.sql",
        transactional: true,
        isAlreadyApplied: async (client) => tableExists(client, "user_resumes"),
    },
    {
        filename: "status_history.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            (await constraintExists(client, "jobs", "uq_jobs_id_user_id")) &&
            (await tableExists(client, "job_status_history")),
    },
    {
        filename: "ai_admission_and_dispatch.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            (await tableExists(client, "ai_admission_instance_lease")) &&
            (await tableExists(client, "ai_usage_requests")) &&
            (await tableExists(client, "ai_dispatch_attempts")),
    },
    {
        filename: "ai_conversations.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            (await tableExists(client, "ai_conversations")) &&
            (await tableExists(client, "ai_conversation_messages")),
    },
    {
        filename: "ai_context_consent.sql",
        transactional: true,
        isAlreadyApplied: async (client) => tableExists(client, "ai_context_consent"),
    },
    {
        filename: "ai_career_goals.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            (await tableExists(client, "ai_career_goals")) &&
            (await tableExists(client, "ai_career_goal_milestones")),
    },
    {
        filename: "job_ingestion.sql",
        transactional: true,
        isAlreadyApplied: async (client) =>
            (await tableExists(client, "job_sources")) &&
            (await columnExists(client, "job_listings", "source_key")) &&
            (await columnExists(client, "job_listings", "external_id")) &&
            (await columnExists(client, "job_listings", "dedup_hash")) &&
            (await columnExists(client, "job_listings", "is_active")),
    },
];

const discoverMigrations = ({
    schemaDir = SCHEMA_DIR,
    manifest = DEFAULT_MIGRATION_MANIFEST,
    readdirSync = fs.readdirSync,
    existsSync = fs.existsSync,
} = {}) => {
    const ordered = [];
    const seen = new Set();

    for (const entry of manifest) {
        if (existsSync(path.join(schemaDir, entry.filename))) {
            ordered.push(entry);
            seen.add(entry.filename);
        }
    }

    const diskFiles = readdirSync(schemaDir)
        .filter(
            (file) =>
                file.endsWith(".sql") &&
                !file.endsWith("_rollback.sql") &&
                !EXCLUDED_SCHEMA_FILES.has(file) &&
                !seen.has(file)
        )
        .sort((a, b) => a.localeCompare(b));

    for (const filename of diskFiles) {
        ordered.push({
            filename,
            transactional: true,
            isAlreadyApplied: null,
        });
    }

    return ordered;
};

const runSchemaMigrations = async ({
    pool,
    schemaDir = SCHEMA_DIR,
    manifest = DEFAULT_MIGRATION_MANIFEST,
    logger = console,
    readFileSync = fs.readFileSync,
    readdirSync = fs.readdirSync,
    existsSync = fs.existsSync,
} = {}) => {
    if (!pool || typeof pool.connect !== "function") {
        throw new Error("runSchemaMigrations requires a valid pg Pool instance");
    }

    const migrations = discoverMigrations({ schemaDir, manifest, readdirSync, existsSync });
    const summary = {
        applied: [],
        baselined: [],
        skipped: [],
    };

    const client = await pool.connect();
    try {
        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                filename TEXT PRIMARY KEY,
                applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
        `);

        const appliedRes = await client.query("SELECT filename FROM schema_migrations;");
        const appliedSet = new Set(appliedRes.rows.map((r) => r.filename));

        for (const migration of migrations) {
            if (appliedSet.has(migration.filename)) {
                summary.skipped.push(migration.filename);
                continue;
            }

            if (typeof migration.isAlreadyApplied === "function") {
                const alreadyExists = await migration.isAlreadyApplied(client);
                if (alreadyExists) {
                    await client.query(
                        `INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING;`,
                        [migration.filename]
                    );
                    appliedSet.add(migration.filename);
                    summary.baselined.push(migration.filename);
                    logger.log(`[MIGRATE] Baselined existing migration: ${migration.filename}`);
                    continue;
                }
            }

            const sql = readFileSync(path.join(schemaDir, migration.filename), "utf8");

            if (migration.transactional !== false) {
                await client.query("BEGIN");
                try {
                    await client.query("SELECT pg_advisory_xact_lock($1);", [ADVISORY_LOCK_KEY]);
                    const recheck = await client.query(
                        "SELECT 1 FROM schema_migrations WHERE filename = $1;",
                        [migration.filename]
                    );
                    if (recheck.rowCount > 0) {
                        await client.query("COMMIT");
                        summary.skipped.push(migration.filename);
                        continue;
                    }
                    await client.query(sql);
                    await client.query(
                        "INSERT INTO schema_migrations (filename) VALUES ($1);",
                        [migration.filename]
                    );
                    await client.query("COMMIT");
                } catch (err) {
                    await client.query("ROLLBACK");
                    throw new Error(`Migration '${migration.filename}' failed: ${err.message}`, { cause: err });
                }
            } else {
                try {
                    await client.query(sql);
                    await client.query(
                        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING;",
                        [migration.filename]
                    );
                } catch (err) {
                    throw new Error(`Migration '${migration.filename}' failed: ${err.message}`, { cause: err });
                }
            }

            appliedSet.add(migration.filename);
            summary.applied.push(migration.filename);
            logger.log(`[MIGRATE] Applied migration: ${migration.filename}`);
        }
    } finally {
        client.release();
    }

    return summary;
};

module.exports = {
    SCHEMA_DIR,
    EXCLUDED_SCHEMA_FILES,
    DEFAULT_MIGRATION_MANIFEST,
    discoverMigrations,
    runSchemaMigrations,
};
