const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const pool = require("../configs/db");

/**
 * Migration Runner: Evolexa Career Strategist Goals & Milestones Persistence
 * Milestone: Phase 1.12-U5 — Career Strategy Workflows & Development Planning
 */
const runMigration = async () => {
    const isRollback = process.argv.includes("--rollback");
    const sqlFile = isRollback ? "ai_career_goals_rollback.sql" : "ai_career_goals.sql";
    const sqlPath = path.join(__dirname, "../models/schema", sqlFile);

    if (isRollback) {
        if (!process.argv.includes("--confirm-destructive-goals-drop")) {
            console.error(
                "\n===============================================================================\n" +
                "CRITICAL ERROR: Rollback aborted.\n" +
                "Dropping 'ai_career_goal_milestones' and 'ai_career_goals' will permanently\n" +
                "delete all persisted user career goals and milestone progress.\n\n" +
                "To proceed, explicitly pass: --confirm-destructive-goals-drop\n" +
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
              AND table_name IN ('ai_career_goals', 'ai_career_goal_milestones')
            ORDER BY table_name;
        `);

        if (isRollback) {
            if (tableCheck.rows.length === 0) {
                console.log("Rollback verified: both career goals tables removed.");
            } else {
                console.error("Rollback verification failed: career goals tables still exist.");
                process.exitCode = 1;
            }
        } else {
            if (tableCheck.rows.length === 2) {
                console.log("Schema verification complete: both career goals tables are present.");
            } else {
                console.error("Schema verification incomplete: expected 2 career goals tables.");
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
