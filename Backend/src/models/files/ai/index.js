const pool = require("../../../configs/db");
const aiAdmissionLease = require("./aiAdmissionLease.model");
const aiUsageRequest = require("./aiUsageRequest.model");
const aiDispatchAttempt = require("./aiDispatchAttempt.model");

/**
 * Safely disposes of a pool client, destroying the connection if requested or corrupted.
 * Attaches release errors to an existing primary error if present; otherwise propagates.
 * @param {import('pg').PoolClient} client
 * @param {boolean} destroy - If true, terminates the physical socket and removes from pool.
 * @param {Error|null} [primaryError] - Existing operational or commit error being preserved.
 */
const safeRelease = (client, destroy = false, primaryError = null) => {
    try {
        client.release(destroy ? true : undefined);
    } catch (releaseErr) {
        if (primaryError) {
            primaryError.releaseError = releaseErr;
        } else {
            throw releaseErr;
        }
    }
};

/**
 * Executes a callback within an isolated ACID transaction.
 * 
 * Reliability Invariants:
 * 1. Primary operational error is never masked by rollback or release exceptions.
 * 2. Secondary cleanup errors remain diagnostically accessible (err.rollbackError, err.releaseError).
 * 3. A connection with uncertain transaction state is destroyed rather than returned to pool.
 * 4. A client is never released twice through competing cleanup paths.
 * 5. A release failure on an otherwise successful transaction is thrown directly.
 * 6. No unhandled cleanup promise or rejection is introduced.
 *
 * @template T
 * @param {(client: import('pg').PoolClient) => Promise<T>} callback
 * @param {import('pg').Pool} [txPool=pool]
 * @returns {Promise<T>}
 */
const withTransaction = async (callback, txPool = pool) => {
    let client;
    try {
        client = await txPool.connect();
    } catch (connErr) {
        throw connErr;
    }

    try {
        await client.query("BEGIN;");
    } catch (beginErr) {
        safeRelease(client, true, beginErr);
        throw beginErr;
    }

    let result;
    try {
        result = await callback(client);
    } catch (opErr) {
        try {
            await client.query("ROLLBACK;");
            safeRelease(client, false, opErr);
        } catch (rbErr) {
            opErr.rollbackError = rbErr;
            safeRelease(client, true, opErr);
        }
        throw opErr;
    }

    try {
        await client.query("COMMIT;");
    } catch (commitErr) {
        try {
            await client.query("ROLLBACK;");
        } catch (rbErr) {
            commitErr.rollbackError = rbErr;
        }
        safeRelease(client, true, commitErr);
        throw commitErr;
    }

    safeRelease(client, false, null);
    return result;
};

module.exports = {
    // Transaction Helper
    withTransaction,
    safeRelease,

    // Namespace Exports
    aiAdmissionLeaseModel: aiAdmissionLease,
    aiUsageRequestModel: aiUsageRequest,
    aiDispatchAttemptModel: aiDispatchAttempt,

    // Flattened Convenience Exports
    ...aiAdmissionLease,
    ...aiUsageRequest,
    ...aiDispatchAttempt
};
