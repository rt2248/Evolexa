const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    createCacheService,
    cacheKeys,
    buildStableQueryKey,
} = require("../../src/services/cache/cacheService");
const { createListingsController } = require("../../src/controller/listings.controller");
const { createLimiterStore } = require("../../src/middleware/rateLimiter");

describe("unified cacheService", () => {
    it("produces deterministic query cache keys regardless of property order", () => {
        const a = buildStableQueryKey({ page: 1, location: "Bengaluru", tags: ["react", "node.js"] });
        const b = buildStableQueryKey({ tags: ["node.js", "react"], location: "Bengaluru", page: 1 });
        assert.equal(a, b);
        assert.equal(buildStableQueryKey({ empty: "", missing: undefined }), "all");
    });

    it("stores, expires, evicts, and invalidates entries by prefix in memory mode", async () => {
        let now = 1000;
        const cache = createCacheService({
            getClient: () => null,
            maxMemoryEntries: 2,
            nowFn: () => now,
        });

        await cache.set("listings:a", { v: 1 }, 10);
        await cache.set("listings:b", { v: 2 }, 10);
        assert.deepEqual(await cache.get("listings:a"), { v: 1 });

        // Evicts oldest when exceeding maxMemoryEntries
        await cache.set("recommendations:u1", { v: 3 }, 10);
        assert.equal(await cache.get("listings:a"), null);
        assert.deepEqual(await cache.get("listings:b"), { v: 2 });

        // Prefix invalidation removes only matching keys
        await cache.invalidatePrefix("listings:");
        assert.equal(await cache.get("listings:b"), null);
        assert.deepEqual(await cache.get("recommendations:u1"), { v: 3 });

        // TTL expiration
        now += 15000;
        assert.equal(await cache.get("recommendations:u1"), null);
    });

    it("uses namespaced Redis keys with scanIterator invalidation and falls back gracefully on Redis errors", async () => {
        const backing = new Map();
        let shouldThrow = false;

        const fakeRedis = {
            get: async (k) => {
                if (shouldThrow) throw new Error("ECONNRESET");
                return backing.get(k) ?? null;
            },
            set: async (k, v) => {
                if (shouldThrow) throw new Error("ECONNRESET");
                backing.set(k, v);
            },
            del: async (keys) => {
                const list = Array.isArray(keys) ? keys : [keys];
                for (const k of list) backing.delete(k);
            },
            async *scanIterator({ MATCH }) {
                const prefix = MATCH.replace(/\*$/, "");
                for (const k of backing.keys()) {
                    if (k.startsWith(prefix)) yield k;
                }
            },
        };

        const cache = createCacheService({
            getClient: () => fakeRedis,
            keyPrefix: "evolexa:cache:",
        });

        await cache.set("listings:locations", { locations: ["Bengaluru"] }, 60);
        assert.ok(backing.has("evolexa:cache:listings:locations"));
        assert.deepEqual(await cache.get("listings:locations"), { locations: ["Bengaluru"] });

        await cache.invalidatePrefix("listings:");
        assert.equal(backing.has("evolexa:cache:listings:locations"), false);

        // Simulated Redis outage degrades silently to memory
        shouldThrow = true;
        await cache.set("listings:tags", { tags: ["react"] }, 60);
        assert.deepEqual(await cache.get("listings:tags"), { tags: ["react"] });
    });

    it("serves cached listings and sets X-Cache HIT/MISS headers in listings controller", async () => {
        const cache = createCacheService({ getClient: () => null });
        let dbCalls = 0;

        const controller = createListingsController({
            cacheService: cache,
            listingsModel: {
                getListings: async () => [],
                getListingsPage: async () => {
                    dbCalls++;
                    return {
                        rows: [{ id: "1", title: "SWE", company: "Acme", location: "Remote", tags: [] }],
                        total: 1,
                        page: 1,
                        limit: 25,
                        totalPages: 1,
                        hasMore: false,
                    };
                },
                getDistinctLocations: async () => {
                    dbCalls++;
                    return ["Remote"];
                },
                getDistinctTags: async () => [],
            },
            profileModel: { getProfileByUserId: async () => ({}) },
        });

        const makeRes = () => {
            const headers = {};
            let statusCode = 200;
            let body = null;
            return {
                set: (k, v) => { headers[k] = v; },
                status: (c) => { statusCode = c; return resObj; },
                json: (d) => { body = d; return resObj; },
                get headers() { return headers; },
                get statusCode() { return statusCode; },
                get body() { return body; },
            };
        };

        const res1 = makeRes();
        const resObj = res1;
        await controller.getLocations({}, res1);
        assert.equal(res1.headers["X-Cache"], "MISS");
        assert.equal(dbCalls, 1);

        const makeIndependentRes = () => {
            const headers = {};
            const r = {
                headers,
                statusCode: 200,
                body: null,
                set: (k, v) => { headers[k] = v; },
                status: (c) => { r.statusCode = c; return r; },
                json: (d) => { r.body = d; return r; },
            };
            return r;
        };

        const res2 = makeIndependentRes();
        await controller.getLocations({}, res2);
        assert.equal(res2.headers["X-Cache"], "HIT");
        assert.equal(dbCalls, 1);

        // User recommendation cache key matches invalidation helper
        assert.equal(cacheKeys.recommendationsForUser("u-42"), "recommendations:user:u-42");
    });

    it("returns undefined rate-limit store when REDIS_URL is unset", () => {
        const prev = process.env.REDIS_URL;
        delete process.env.REDIS_URL;
        try {
            assert.equal(createLimiterStore("test_limiter"), undefined);
        } finally {
            if (prev !== undefined) process.env.REDIS_URL = prev;
        }
    });
});
