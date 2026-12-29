/**
 * Redis Client Configuration (Optional, Lazy Singleton)
 *
 * - Activates ONLY when process.env.REDIS_URL is configured so offline tests
 *   and fresh local environments never attempt unsolicited socket connections.
 * - Namespaces all Evolexa keys under `evolexa:` so a local Redis instance
 *   can safely be shared with other projects (e.g., Orbix) without collisions.
 * - Uses bounded reconnection backoff and never crashes the HTTP process on
 *   transient Redis outages.
 */

const { createClient } = require("redis");

const REDIS_KEY_PREFIX = process.env.REDIS_KEY_PREFIX || "evolexa:";

let client = null;
let connectPromise = null;
let lastErrorMessage = null;

function isRedisConfigured() {
    return Boolean(process.env.REDIS_URL && process.env.REDIS_URL.trim());
}

function getOrCreateClient() {
    if (!isRedisConfigured()) return null;
    if (client) return client;

    const url = process.env.REDIS_URL.trim();
    const isTls = url.startsWith("rediss://");

    client = createClient({
        url,
        socket: {
            tls: isTls,
            connectTimeout: 5000,
            reconnectStrategy: (retries) => {
                if (retries > 10) {
                    // Keep retrying gently every 10s without spamming logs
                    return 10000;
                }
                return Math.min(retries * 250, 5000);
            },
        },
    });

    client.on("ready", () => {
        lastErrorMessage = null;
        console.log("[REDIS] Connected and ready.");
    });

    client.on("error", (err) => {
        const msg = err?.message || String(err);
        if (msg !== lastErrorMessage) {
            lastErrorMessage = msg;
            console.warn(`[REDIS] Client error (degrading gracefully): ${msg}`);
        }
    });

    return client;
}

async function connectRedis() {
    if (!isRedisConfigured()) return null;
    const instance = getOrCreateClient();
    if (!instance) return null;
    if (instance.isReady) return instance;

    if (!connectPromise) {
        connectPromise = instance
            .connect()
            .then(() => instance)
            .catch((err) => {
                console.warn(`[REDIS] Initial connection failed (continuing with fallback): ${err.message}`);
                return null;
            })
            .finally(() => {
                connectPromise = null;
            });
    }

    return connectPromise;
}

function getRedisClient() {
    return client && client.isReady ? client : null;
}

async function closeRedis() {
    if (!client) return;
    const toClose = client;
    client = null;
    connectPromise = null;
    try {
        if (toClose.isOpen) {
            await toClose.quit();
        }
    } catch {
        try {
            toClose.destroy();
        } catch {
            // ignore shutdown cleanup errors
        }
    }
}

function getRedisStatus() {
    return {
        configured: isRedisConfigured(),
        ready: Boolean(client && client.isReady),
        prefix: REDIS_KEY_PREFIX,
        lastError: lastErrorMessage,
    };
}

module.exports = {
    REDIS_KEY_PREFIX,
    isRedisConfigured,
    connectRedis,
    getRedisClient,
    closeRedis,
    getRedisStatus,
};
