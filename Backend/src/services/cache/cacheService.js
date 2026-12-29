/**
 * Unified Cache Service (Redis + In-Memory TTL Fallback)
 *
 * - Prefixes every key with `${REDIS_KEY_PREFIX}cache:` (default: `evolexa:cache:`).
 * - Uses Redis when connected (shared across instances, survives restarts,
 *   inspectable via redis-cli / Upstash console).
 * - Transparently falls back to a bounded in-memory Map TTL cache when
 *   REDIS_URL is unset or Redis is temporarily unreachable.
 * - Never throws cache errors into request handlers.
 */

const { REDIS_KEY_PREFIX, getRedisClient } = require("../../configs/redis");

const DEFAULT_MAX_MEMORY_ENTRIES = 500;

function buildStableQueryKey(obj = {}) {
    const entries = Object.entries(obj)
        .filter(([, value]) => value !== undefined && value !== null && value !== "")
        .map(([key, value]) => [key, Array.isArray(value) ? [...value].sort().join(",") : String(value)])
        .sort(([a], [b]) => a.localeCompare(b));

    if (entries.length === 0) return "all";
    return entries.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

const cacheKeys = Object.freeze({
    listingsLocations: () => "listings:locations",
    listingsTags: () => "listings:tags",
    listingsCatalog: (filters, pagination) =>
        `listings:catalog:${buildStableQueryKey({ ...filters, ...pagination })}`,
    recommendationsForUser: (userId) => `recommendations:user:${userId}`,
});

function createCacheService({
    getClient = getRedisClient,
    keyPrefix = `${REDIS_KEY_PREFIX}cache:`,
    maxMemoryEntries = DEFAULT_MAX_MEMORY_ENTRIES,
    nowFn = () => Date.now(),
} = {}) {
    const memoryStore = new Map();

    function fullKey(key) {
        return `${keyPrefix}${key}`;
    }

    function memoryGet(key) {
        const entry = memoryStore.get(key);
        if (!entry) return null;
        if (entry.expiresAt <= nowFn()) {
            memoryStore.delete(key);
            return null;
        }
        return entry.value;
    }

    function memorySet(key, value, ttlSeconds) {
        if (ttlSeconds <= 0) {
            memoryStore.delete(key);
            return;
        }
        if (memoryStore.size >= maxMemoryEntries && !memoryStore.has(key)) {
            const oldestKey = memoryStore.keys().next().value;
            if (oldestKey !== undefined) memoryStore.delete(oldestKey);
        }
        memoryStore.set(key, {
            value,
            expiresAt: nowFn() + ttlSeconds * 1000,
        });
    }

    async function get(key) {
        const redis = getClient();
        if (redis) {
            try {
                const raw = await redis.get(fullKey(key));
                if (raw === null || raw === undefined) return null;
                return JSON.parse(raw);
            } catch {
                // Fall back to in-memory read on transient Redis failure
            }
        }
        return memoryGet(key);
    }

    async function set(key, value, ttlSeconds = 300) {
        const safeTtl = Math.max(Math.floor(Number(ttlSeconds) || 0), 0);
        if (safeTtl <= 0) return;

        const redis = getClient();
        if (redis) {
            try {
                await redis.set(fullKey(key), JSON.stringify(value), { EX: safeTtl });
                return;
            } catch {
                // Fall back to in-memory cache so the hot path still stays warm
            }
        }
        memorySet(key, value, safeTtl);
    }

    async function del(key) {
        memoryStore.delete(key);
        const redis = getClient();
        if (redis) {
            try {
                await redis.del(fullKey(key));
            } catch {
                // Best-effort invalidation
            }
        }
    }

    async function invalidatePrefix(prefix) {
        const normalizedPrefix = String(prefix || "");
        for (const memKey of Array.from(memoryStore.keys())) {
            if (memKey.startsWith(normalizedPrefix)) {
                memoryStore.delete(memKey);
            }
        }

        const redis = getClient();
        if (redis) {
            try {
                const pattern = `${keyPrefix}${normalizedPrefix}*`;
                const keysToDelete = [];
                for await (const key of redis.scanIterator({ MATCH: pattern, COUNT: 100 })) {
                    if (Array.isArray(key)) {
                        keysToDelete.push(...key);
                    } else if (key) {
                        keysToDelete.push(key);
                    }
                    if (keysToDelete.length >= 200) {
                        await redis.del(keysToDelete.splice(0, keysToDelete.length));
                    }
                }
                if (keysToDelete.length > 0) {
                    await redis.del(keysToDelete);
                }
            } catch {
                // Best-effort invalidation
            }
        }
    }

    function clearMemory() {
        memoryStore.clear();
    }

    return {
        get,
        set,
        del,
        invalidatePrefix,
        clearMemory,
        fullKey,
        _memoryStore: memoryStore,
    };
}

const defaultCacheService = createCacheService();

module.exports = {
    cacheKeys,
    buildStableQueryKey,
    createCacheService,
    defaultCacheService,
};
