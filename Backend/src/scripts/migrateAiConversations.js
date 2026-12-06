const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const pool = require("../configs/db");

/**
 * Migration Runner: Evolexa Career Strategist Conversation & Message Persistence Subsystem
 * Milestone: Phase 1.11 - Unit 1: Conversation Schema & Persistence Model Foundation
 */
const runMigration = async () => {
    const isRollback = process.argv.includes("--rollback");
    const sqlFile = isRollback ? "ai_conversations_rollback.sql" : "ai_conversations.sql";
    const sqlPath = path.join(__dirname, "../models/schema", sqlFile);

    // Safeguards for destructive rollback
    if (isRollback) {
        // 1. Mandatory destructive conversation drop confirmation flag
        if (!process.argv.includes("--confirm-destructive-conversation-drop")) {
            console.error(
                "\n===============================================================================\n" +
                "CRITICAL ERROR: Rollback aborted.\n" +
                "Dropping 'ai_conversation_messages' and 'ai_conversations' will PERMANENTLY DESTROY\n" +
                "all persisted chatbot conversations and message history.\n\n" +
                "To proceed, you must explicitly pass: --confirm-destructive-conversation-drop\n" +
                "===============================================================================\n"
            );
            process.exitCode = 1;
            return;
        }

        // 2. Production environment safeguard
        if (process.argv.includes("--rollback") && process.env.NODE_ENV === "production" && !process.argv.includes("--confirm-production-destructive-rollback")) {
            console.error(
                "CRITICAL ERROR: Rollback aborted. Attempting to drop AI conversation schema in PRODUCTION without '--confirm-production-destructive-rollback' flag."
            );
            process.exitCode = 1;
            return;
        }

        // 3. Remote / Cloud database safeguard
        const dbUrl = process.env.DATABASE_URL || "";
        const isRemoteHost = !dbUrl.includes("localhost") && !dbUrl.includes("127.0.0.1");
        if (isRemoteHost && !process.argv.includes("--confirm-remote-rollback")) {
            console.error(
                "CRITICAL ERROR: Rollback aborted. Attempting to drop AI conversation schema on remote host without '--confirm-remote-rollback' flag."
            );
            process.exitCode = 1;
            return;
        }

        console.warn(
            "WARNING: Executing rollback will permanently drop tables 'ai_conversation_messages' and 'ai_conversations'."
        );
    }

    console.log(`Starting ${isRollback ? "ROLLBACK" : "MIGRATION"}: ${sqlFile}...`);

    const client = await pool.connect();
    try {
        const sql = fs.readFileSync(sqlPath, "utf8");

        await client.query("BEGIN");
        await client.query(sql);
        await client.query("COMMIT");

        console.log(`Successfully executed ${sqlFile}.`);

        // Post-migration table verification
        const tableCheck = await client.query(`
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name IN ('ai_conversations', 'ai_conversation_messages')
            ORDER BY table_name;
        `);

        if (isRollback) {
            if (tableCheck.rows.length === 0) {
                console.log("Rollback verified: both AI conversation tables successfully removed.");
            } else {
                console.error("Rollback incomplete: tables still exist:", tableCheck.rows.map((r) => r.table_name));
                process.exitCode = 1;
            }
        } else {
            console.log(
                `Migration verified: ${tableCheck.rows.length} of 2 tables present in public schema:`,
                tableCheck.rows.map((r) => r.table_name)
            );
            if (tableCheck.rows.length !== 2) {
                console.error("Migration incomplete: expected 2 tables.");
                process.exitCode = 1;
            }
        }
    } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        console.error(`Migration FAILED: ${sqlFile}`);
        console.error(err);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
};

if (require.main === module) {
    runMigration();
}

module.exports = { runMigration };
