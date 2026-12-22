const pool = require("../../configs/db");

const findUserbyEmail = async (email) => {
    const result = await pool.query("SELECT * FROM users WHERE email=$1", [email]);
    return result.rows[0] || null;
};

const findUserbyUsername = async (userName) => {
    const result = await pool.query("SELECT * FROM users WHERE user_name=$1", [userName]);
    return result.rows[0] || null;
};

const findUserByGoogleId = async (googleId) => {
    const result = await pool.query("SELECT * FROM users WHERE google_id=$1", [googleId]);
    return result.rows[0] || null;
};

const createUser = async ({ firstName, middleName, lastName, email, userName, passwordHash }) => {
    const result = await pool.query(
        `INSERT INTO users (first_name, middle_name, last_name, email, user_name, password_hash) VALUES ($1,$2,$3,$4,$5,$6)
        RETURNING id, first_name, middle_name, last_name, email, user_name, created_at, token_version, password_changed_at, auth_provider`,
        [firstName, middleName || null, lastName, email, userName, passwordHash]
    );
    return result.rows[0] || null;
};

const createGoogleUser = async ({ firstName, lastName, email, userName, googleId }) => {
    const result = await pool.query(
        `INSERT INTO users (first_name, middle_name, last_name, email, user_name, password_hash, google_id, auth_provider)
        VALUES ($1, NULL, $2, $3, $4, NULL, $5, 'google')
        RETURNING id, first_name, middle_name, last_name, email, user_name, created_at, token_version, password_changed_at, google_id, auth_provider`,
        [firstName, lastName, email, userName, googleId]
    );
    return result.rows[0] || null;
};

/**
 * Atomically links a Google subject ID to an existing local user account if not already linked.
 */
const linkGoogleAccountToUser = async (userId, googleId) => {
    const result = await pool.query(
        `UPDATE users
         SET google_id = $1
         WHERE id = $2 AND google_id IS NULL
         RETURNING id, first_name, middle_name, last_name, email, user_name, created_at, token_version, password_changed_at, google_id, auth_provider`,
        [googleId, userId]
    );
    return result.rows[0] || null;
};

const findUserById = async (id) => {
    const result = await pool.query(
        "SELECT id, first_name, middle_name, last_name, email, user_name, created_at, password_changed_at, auth_provider, (password_hash IS NOT NULL) AS has_password FROM users WHERE id=$1",
        [id]
    );
    return result.rows[0] || null;
};

/**
 * Retrieves full user authentication state including hash and token version
 * Used strictly for password verification and session invalidation
 */
const getUserAuthDetailsById = async (id) => {
    const result = await pool.query(
        "SELECT id, email, user_name, password_hash, token_version, password_changed_at, google_id, auth_provider FROM users WHERE id=$1",
        [id]
    );
    return result.rows[0] || null;
};

/**
 * Atomically updates user password, increments token version to revoke other sessions,
 * and updates password_changed_at timestamp.
 * Uses optimistic concurrency check (expectedTokenVersion) to prevent race conditions.
 */
const updateUserPasswordAndInvalidateSessions = async (userId, newPasswordHash, expectedTokenVersion) => {
    const result = await pool.query(
        `UPDATE users
         SET password_hash = $1,
             token_version = token_version + 1,
             password_changed_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND token_version = $3
         RETURNING id, email, user_name, token_version, password_changed_at`,
        [newPasswordHash, userId, expectedTokenVersion]
    );
    return result.rows[0] || null;
};

module.exports = {
    findUserbyEmail,
    findUserbyUsername,
    findUserByGoogleId,
    findUserById,
    getUserAuthDetailsById,
    createUser,
    createGoogleUser,
    linkGoogleAccountToUser,
    updateUserPasswordAndInvalidateSessions,
};
