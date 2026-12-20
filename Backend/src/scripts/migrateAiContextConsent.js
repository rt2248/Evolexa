const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const pool = require("../configs/db");

/**
 * Migration Runner: Evolexa Career Strategist User Context Consent Subsystem
 * Milestone: Phase 1.12-U3 — User-Controlled Context Consent & Grounded Advisory
 */
const runMigration = async () => {
    const isRollback = process.argv.includes("--rollback");
    const sqlFile = isRollback ? "ai_context_consent_rollback.sql" : "ai_context_consent.sql";
    const sqlPath = path.join(__dirname, "../models/schema", sqlFile);

    if (isRollback) {
        if (!process.argv.includes("--confirm-destructive-consent-drop")) {
            console.error(
                "\n===============================================================================\n" +
                "CRITICAL ERROR: Rollback aborted.\n" +
                "Dropping 'ai_context_consent' will permanently delete all user consent preferences.\n\n" +
                "To proceed, explicitly pass: --confirm-destructive-consent-drop\n" +
                "===============================================================================\n"
            );
            process.exitCode = 1;
            return;
        }

        if (process.env.NODE_ENV === "production" && !process.argv.includes("--confirm-production-destructive-rollback")) {
            console.error(
                "CRITICAL ERROR: Rollback aborted in PRODUCTION without '--confirm-production-destructive-rollback'."
            );
            process.exitCode = 1;
            return;
        }

        const dbUrl = process.env.DATABASE_URL || "";
        const isRemoteHost = !dbUrl.includes("localhost") && !dbUrl.includes("127.0.0.1");
        if (isRemoteHost && !process.argv.includes("--confirm-remote-rollback")) {
            console.error(
                "CRITICAL ERROR: Rollback aborted on remote host without '--confirm-remote-rollback'."
            );
            process.exitCode = 1;
            return;
        }
    }

    console.log(`Starting ${isRollback ? "ROLLBACK" : "MIGRATION"}: ${sqlFile}...`);

    const client = await pool.connect();
    try {
        const sql = fs.readFileSync(sqlPath, "utf8");

        await client.query("BEGIN");
        await client.query(sql);
        await client.query("COMMIT");

        console.log(`Successfully executed ${sqlFile}.`);

        const tableCheck = await client.query(`
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name = 'ai_context_consent';
        `);

        if (isRollback) {
            if (tableCheck.rows.length === 0) {
                console.log("Rollback verified: 'ai_context_consent' table removed.");
            } else {
                console.error("Rollback verification failed: 'ai_context_consent' still exists.");
                process.exitCode = 1;
            }
        } else {
            if (tableCheck.rows.length === 1) {
                console.log("Schema verification complete: 'ai_context_consent' table is present.");
            } else {
                console.error("Schema verification incomplete: 'ai_context_consent' missing.");
                process.exitCode = 1;
            }
        }
    } catch (err) {
        try {
            await client.query("ROLLBACK");
        } catch {
            // Safe ignore rollback failure
        }
        console.error(`${isRollback ? "Rollback" : "Migration"} failed:`, err.message);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
};

runMigration();
