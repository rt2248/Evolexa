const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const pool = require("../configs/db");

const runMigration = async () => {
    const isRollback = process.argv.includes("--rollback");
    const sqlFile = isRollback ? "google_oauth_rollback.sql" : "google_oauth.sql";
    const sqlPath = path.join(__dirname, "../models/schema", sqlFile);

    if (isRollback) {
        if (process.env.NODE_ENV === "production" && !process.argv.includes("--confirm-production-destructive-rollback")) {
            console.error(
                "CRITICAL ERROR: Rollback aborted. Attempting to drop Google OAuth columns in PRODUCTION without '--confirm-production-destructive-rollback' flag."
            );
            process.exitCode = 1;
            return;
        }

        const dbUrl = process.env.DATABASE_URL || "";
        const isRemoteHost = !dbUrl.includes("localhost") && !dbUrl.includes("127.0.0.1");
        if (isRemoteHost && !process.argv.includes("--confirm-remote-rollback")) {
            console.error(
                "CRITICAL ERROR: Rollback aborted. Attempting to drop Google OAuth columns on remote host without '--confirm-remote-rollback' flag."
            );
            process.exitCode = 1;
            return;
        }

        console.warn(
            "WARNING: Executing rollback will drop 'google_id' and 'auth_provider' from the 'users' table."
        );
    }

    console.log(`Starting ${isRollback ? "ROLLBACK" : "MIGRATION"}: ${sqlFile}...`);

    try {
        const sql = fs.readFileSync(sqlPath, "utf8");
        await pool.query(sql);
        console.log(`Successfully executed ${sqlFile}.`);

        const colRes = await pool.query(`
            SELECT column_name, data_type, is_nullable, column_default
            FROM information_schema.columns
            WHERE table_name = 'users' AND column_name IN ('google_id', 'auth_provider', 'password_hash')
            ORDER BY column_name;
        `);

        console.log(
            "Verified users auth columns:",
            colRes.rows.map((r) => `${r.column_name} (nullable=${r.is_nullable})`)
        );
    } catch (err) {
        console.error("Migration failed with error:", err);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
};

if (require.main === module) {
    runMigration();
}

module.exports = { runMigration };
