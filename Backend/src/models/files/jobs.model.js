const pool = require("../../configs/db");

// Normalise text for comparison: lowercase, strip everything except a-z / 0-9.
const norm = (col) => `regexp_replace(lower(${col}), '[^a-z0-9]', '', 'g')`;

// Single source of truth for "this tracked job (j) is this listing (l)".
// Matches on explicit source listing ID or identical normalized company AND role/title.
// We avoid matching solely on external URL to prevent false duplicates across different
// roles sharing the same company career portal URL.
const MATCH_CONDITION = `(
    j.source_listing_id = l.id
    OR (
        ${norm("l.company")} <> '' AND ${norm("l.title")} <> ''
        AND ${norm("j.company")} = ${norm("l.company")}
        AND ${norm("j.role")} = ${norm("l.title")}
    )
)`;

// Prefer the job that came directly from this listing, then the newest.
const MATCH_PRIORITY = `COALESCE(j.source_listing_id = l.id, false) DESC, j.created_at DESC`;

/**
 * Standardized status history logger executed within an existing client transaction
 * @param {import('pg').PoolClient} client
 * @param {{jobId: string, userId: string, fromStatus: string|null, toStatus: string, changedAt?: Date|string|null}} data
 */
const recordStatusHistory = async (client, { jobId, userId, fromStatus, toStatus, changedAt = null }) => {
    const query = `
        INSERT INTO job_status_history (job_id, user_id, from_status, to_status, changed_at)
        VALUES ($1, $2, $3::job_status, $4::job_status, COALESCE($5, CURRENT_TIMESTAMP))
        RETURNING id, changed_at;
    `;
    const res = await client.query(query, [jobId, userId, fromStatus, toStatus, changedAt]);
    return res.rows[0];
};

const getJobsByUserId = async (userId) => {
    const result = await pool.query(
        "SELECT * FROM jobs WHERE user_id=$1 ORDER BY created_at DESC",
        [userId]
    );
    return result.rows;
};

// Map of listingId -> jobId for every listing the user already tracks.
const getTrackedListingMap = async (userId) => {
    const result = await pool.query(
        `SELECT DISTINCT ON (l.id) l.id AS listing_id, j.id AS job_id
         FROM job_listings l
         JOIN jobs j ON j.user_id = $1 AND ${MATCH_CONDITION}
         ORDER BY l.id, ${MATCH_PRIORITY}`,
        [userId]
    );
    return result.rows;
};

// Creates a manual job entry at the chosen stage unless normalized company+role already exists.
const createManualJob = async (
    userId,
    {
        company,
        role,
        status = "applied",
        jobType = "fulltime",
        workMode = null,
        appliedDate = null,
        deadline = null,
        resumeUsed = null,
        link = null,
        notes = null,
        compensationMin = null,
        compensationMax = null,
        compensationPeriod = null,
        compensationCurrency = "INR",
    }
) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);

        const existing = await client.query(
            `SELECT *
             FROM jobs
             WHERE user_id = $1
               AND ${norm("company")} = ${norm("$2")}
               AND ${norm("role")} = ${norm("$3")}
             ORDER BY created_at DESC
             LIMIT 1`,
            [userId, company, role]
        );
        if (existing.rows.length > 0) {
            await client.query("ROLLBACK");
            return { created: false, job: existing.rows[0] };
        }

        const inserted = await client.query(
            `INSERT INTO jobs (
                user_id, company, role, status, applied_date, deadline,
                resume_used, link, notes, job_type, work_mode,
                compensation_min, compensation_max, compensation_period, compensation_currency
             )
             VALUES (
                 $1,
                 $2,
                 $3,
                 $4::job_status,
                 CASE
                     WHEN $5::date IS NOT NULL THEN $5::date
                     WHEN $4::job_status = 'saved'::job_status THEN NULL
                     ELSE CURRENT_DATE
                 END,
                 $6::date,
                 $7,
                 $8,
                 $9,
                 $10::job_type_enum,
                 $11::work_mode_enum,
                 $12,
                 $13,
                 $14::compensation_period_enum,
                 $15
             )
             RETURNING *`,
            [
                userId,
                company,
                role,
                status,
                appliedDate,
                deadline,
                resumeUsed,
                link,
                notes,
                jobType,
                workMode,
                compensationMin,
                compensationMax,
                compensationPeriod,
                compensationCurrency,
            ]
        );

        await recordStatusHistory(client, {
            jobId: inserted.rows[0].id,
            userId,
            fromStatus: null,
            toStatus: status,
        });

        await client.query("COMMIT");
        return { created: true, job: inserted.rows[0] };
    }
    catch (error) {
        await client.query("ROLLBACK").catch(() => { });
        throw error;
    }
    finally {
        client.release();
    }
};

// Creates a 'saved' job from a listing unless one already matches.
const createJobFromListing = async (userId, listingId) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        // Serialise this user's creates so two simultaneous requests
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);

        const listingResult = await client.query(
            "SELECT * FROM job_listings WHERE id=$1",
            [listingId]
        );
        if (listingResult.rows.length === 0) {
            await client.query("ROLLBACK");
            return { notFound: true };
        }
        const listing = listingResult.rows[0];

        const existing = await client.query(
            `SELECT j.*
             FROM jobs j
             JOIN job_listings l ON l.id = $2
             WHERE j.user_id = $1 AND ${MATCH_CONDITION}
             ORDER BY ${MATCH_PRIORITY}
             LIMIT 1`,
            [userId, listingId]
        );
        if (existing.rows.length > 0) {
            await client.query("ROLLBACK");
            return { created: false, job: existing.rows[0] };
        }

        const inserted = await client.query(
            `INSERT INTO jobs (
                user_id, company, role, status, link,
                job_type, work_mode,
                compensation_min, compensation_max, compensation_period, compensation_currency,
                source_listing_id
            )
            VALUES ($1, $2, $3, 'saved', $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING *`,
            [
                userId, listing.company, listing.title, listing.link,
                listing.job_type, listing.work_mode,
                listing.compensation_min, listing.compensation_max,
                listing.compensation_period, listing.compensation_currency,
                listing.id,
            ]
        );

        // Record initial status history event within the same transaction
        await recordStatusHistory(client, {
            jobId: inserted.rows[0].id,
            userId,
            fromStatus: null,
            toStatus: "saved",
        });

        await client.query("COMMIT");
        return { created: true, job: inserted.rows[0] };
    }
    catch (error) {
        await client.query("ROLLBACK").catch(() => { });
        if (error.code === "23505") {
            const existing = await pool.query(
                `SELECT * FROM jobs WHERE user_id = $1 AND source_listing_id = $2`,
                [userId, listingId]
            );
            if (existing.rows.length > 0) {
                return { created: false, job: existing.rows[0] };
            }
        }
        throw error;
    }
    finally {
        client.release();
    }
};

const updateJobStatus = async (userId, jobId, status) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        // 1. Acquire row-level lock on the target job row owned by this user
        const currentJobRes = await client.query(
            "SELECT * FROM jobs WHERE id = $1 AND user_id = $2 FOR UPDATE",
            [jobId, userId]
        );

        if (currentJobRes.rows.length === 0) {
            await client.query("ROLLBACK");
            return null; // Job not found or not owned by user
        }

        const currentJob = currentJobRes.rows[0];
        const previousStatus = currentJob.status;

        // 2. Prevent duplicate history entries if status matches existing status
        if (previousStatus === status) {
            await client.query("COMMIT");
            return currentJob;
        }

        // 3. Update job row and conditionally set applied_date when moving from saved to applied
        const updateResult = await client.query(
            `UPDATE jobs
             SET status = $1::job_status,
                 applied_date = CASE
                     WHEN status = 'saved'::job_status AND $1::job_status = 'applied'::job_status AND applied_date IS NULL THEN CURRENT_DATE
                     ELSE applied_date
                 END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $2 AND user_id = $3
             RETURNING *`,
            [status, jobId, userId]
        );
        const updatedJob = updateResult.rows[0];

        // 4. Record status transition in job_status_history within same transaction
        await recordStatusHistory(client, {
            jobId,
            userId,
            fromStatus: previousStatus,
            toStatus: status,
        });

        await client.query("COMMIT");
        return updatedJob;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
    } finally {
        client.release();
    }
};

const updateJob = async (userId, jobId, fields) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        const currentJobRes = await client.query(
            "SELECT * FROM jobs WHERE id = $1 AND user_id = $2 FOR UPDATE",
            [jobId, userId]
        );
        if (currentJobRes.rows.length === 0) {
            await client.query("ROLLBACK");
            return null;
        }

        const currentJob = currentJobRes.rows[0];
        const nextStatus = Object.prototype.hasOwnProperty.call(fields, "status")
            ? fields.status
            : currentJob.status;

        const effectiveMin = Object.prototype.hasOwnProperty.call(fields, "compensationMin")
            ? fields.compensationMin
            : currentJob.compensation_min !== null
            ? Number(currentJob.compensation_min)
            : null;
        const effectiveMax = Object.prototype.hasOwnProperty.call(fields, "compensationMax")
            ? fields.compensationMax
            : currentJob.compensation_max !== null
            ? Number(currentJob.compensation_max)
            : null;
        if (
            effectiveMin !== null &&
            effectiveMax !== null &&
            Number.isFinite(effectiveMin) &&
            Number.isFinite(effectiveMax) &&
            effectiveMin > effectiveMax
        ) {
            await client.query("ROLLBACK");
            return { invalidRange: true };
        }

        const columnMap = {
            company: { col: "company", cast: "" },
            role: { col: "role", cast: "" },
            status: { col: "status", cast: "::job_status" },
            appliedDate: { col: "applied_date", cast: "::date" },
            deadline: { col: "deadline", cast: "::date" },
            resumeUsed: { col: "resume_used", cast: "" },
            link: { col: "link", cast: "" },
            notes: { col: "notes", cast: "" },
            jobType: { col: "job_type", cast: "::job_type_enum" },
            workMode: { col: "work_mode", cast: "::work_mode_enum" },
            compensationMin: { col: "compensation_min", cast: "::numeric" },
            compensationMax: { col: "compensation_max", cast: "::numeric" },
            compensationPeriod: { col: "compensation_period", cast: "::compensation_period_enum" },
            compensationCurrency: { col: "compensation_currency", cast: "" },
        };

        const setClauses = [];
        const params = [];
        for (const [key, spec] of Object.entries(columnMap)) {
            if (Object.prototype.hasOwnProperty.call(fields, key)) {
                params.push(fields[key]);
                setClauses.push(`${spec.col} = $${params.length}${spec.cast}`);
            }
        }

        // Automatically stamp applied_date when transitioning saved -> applied without an explicit date
        if (
            !Object.prototype.hasOwnProperty.call(fields, "appliedDate") &&
            currentJob.status === "saved" &&
            nextStatus === "applied" &&
            !currentJob.applied_date
        ) {
            setClauses.push("applied_date = CURRENT_DATE");
        }

        if (setClauses.length === 0) {
            await client.query("COMMIT");
            return currentJob;
        }

        setClauses.push("updated_at = CURRENT_TIMESTAMP");
        params.push(jobId, userId);

        const updateResult = await client.query(
            `UPDATE jobs
             SET ${setClauses.join(", ")}
             WHERE id = $${params.length - 1} AND user_id = $${params.length}
             RETURNING *`,
            params
        );
        const updatedJob = updateResult.rows[0];

        if (nextStatus !== currentJob.status) {
            await recordStatusHistory(client, {
                jobId,
                userId,
                fromStatus: currentJob.status,
                toStatus: nextStatus,
            });
        }

        await client.query("COMMIT");
        return updatedJob;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
    } finally {
        client.release();
    }
};

const deleteJobById = async (userId, jobId) => {
    const result = await pool.query(
        "DELETE FROM jobs WHERE id = $1 AND user_id = $2 RETURNING id",
        [jobId, userId]
    );
    return result.rows[0] || null;
};

const getJobByIdForUser = async (userId, jobId) => {
    const result = await pool.query(
        "SELECT id FROM jobs WHERE id = $1 AND user_id = $2",
        [jobId, userId]
    );
    return result.rows[0] || null;
};

/**
 * Retrieve chronological status history timeline for a specific job
 * Enforces ownership using both jobId and userId
 * @param {string} userId
 * @param {string} jobId
 * @returns {Promise<Array>}
 */
const getJobStatusHistory = async (userId, jobId) => {
    const result = await pool.query(
        `SELECT id, job_id, user_id, from_status, to_status, changed_at
         FROM job_status_history
         WHERE job_id = $1 AND user_id = $2
         ORDER BY changed_at ASC, id ASC`,
        [jobId, userId]
    );
    return result.rows;
};

module.exports = {
    getJobsByUserId,
    getTrackedListingMap,
    createManualJob,
    createJobFromListing,
    updateJobStatus,
    updateJob,
    deleteJobById,
    getJobByIdForUser,
    getJobStatusHistory,
    recordStatusHistory,
};
