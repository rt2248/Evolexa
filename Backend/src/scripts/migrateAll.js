const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const pool = require("../configs/db");
const { runSchemaMigrations } = require("../services/db/migrationRunner");

const main = async () => {
    console.log("Starting tracked schema migrations...");
    try {
        const result = await runSchemaMigrations({ pool });
        console.log(
            `Migrations complete: ${result.applied.length} applied, ` +
            `${result.baselined.length} baselined, ${result.skipped.length} already up to date.`
        );
    } catch (err) {
        console.error("Migration runner failed:", err.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
};

if (require.main === module) {
    main();
}

module.exports = { main };
