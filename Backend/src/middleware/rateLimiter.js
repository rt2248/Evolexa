const rateLimit = require("express-rate-limit");
const { RedisStore } = require("rate-limit-redis");
const { REDIS_KEY_PREFIX, isRedisConfigured, connectRedis, getRedisClient } = require("../configs/redis");

/**
 * Rate Limiting Middleware Suite
 *
 * Store Strategy:
 * - When REDIS_URL is configured, EVERY limiter uses Redis via `rate-limit-redis`
 *   under its own namespaced prefix (`evolexa:rl:<limiterName>:`).
 * - When REDIS_URL is unset (offline tests / fresh local dev), falls back to
 *   express-rate-limit's default in-memory MemoryStore so zero sockets are opened.
 * - `passOnStoreError: true` ensures transient Redis blips degrade gracefully
 *   instead of returning 500 on auth or browsing endpoints.
 */

function createLimiterStore(limiterName) {
    if (!isRedisConfigured()) return undefined;

    return new RedisStore({
        prefix: `${REDIS_KEY_PREFIX}rl:${limiterName}:`,
        sendCommand: async (...args) => {
            const client = getRedisClient() || (await connectRedis());
            if (!client) {
                throw new Error("Redis client unavailable");
            }
            return client.sendCommand(args);
        },
    });
}

function userOrIpKeyGenerator(req) {
    return req.user?.userId ? `user_${req.user.userId}` : req.ip;
}

function createLimiter(name, options) {
    const store = createLimiterStore(name);
    return rateLimit({
        standardHeaders: "draft-7",
        legacyHeaders: false,
        passOnStoreError: true,
        ...(store ? { store } : {}),
        ...options,
    });
}

// 1. Login Limiter: Max 10 attempts per 15 minutes per IP
const loginLimiter = createLimiter("login", {
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { message: "Too many login attempts. Please try again after 15 minutes." },
});

// 2. Signup Limiter: Max 10 account registrations per hour per IP
const signupLimiter = createLimiter("signup", {
    windowMs: 60 * 60 * 1000,
    max: 10,
    message: { message: "Too many accounts created from this IP. Please try again later." },
});

// 3. Password Change Limiter: Max 5 attempts per 15 minutes per user/IP
const changePasswordLimiter = createLimiter("change_password", {
    windowMs: 15 * 60 * 1000,
    max: 5,
    keyGenerator: userOrIpKeyGenerator,
    validate: { keyGeneratorIpFallback: false },
    message: { message: "Too many password change attempts. Please try again after 15 minutes." },
});

// 4. Career Assessment Limiter: Max 10 assessment generations per 15 minutes per user/IP
const careerAssessmentLimiter = createLimiter("career_assessment", {
    windowMs: 15 * 60 * 1000,
    max: 10,
    keyGenerator: userOrIpKeyGenerator,
    validate: { keyGeneratorIpFallback: false },
    message: { message: "Too many career assessment requests. Please try again after 15 minutes." },
});

// 5. Google OAuth Limiter: Max 30 OAuth flow requests per 15 minutes per IP
const googleAuthLimiter = createLimiter("google_oauth", {
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: { message: "Too many Google sign-in attempts. Please try again later." },
});

// 6. Job Listings Catalog Limiter: Max 60 requests per minute per user/IP
const listingsLimiter = createLimiter("listings", {
    windowMs: 60 * 1000,
    max: 60,
    keyGenerator: userOrIpKeyGenerator,
    validate: { keyGeneratorIpFallback: false },
    message: { message: "Too many job search requests. Please slow down and try again shortly." },
});

// 7. Job Recommendations Limiter: Max 30 requests per minute per user/IP
const recommendationsLimiter = createLimiter("recommendations", {
    windowMs: 60 * 1000,
    max: 30,
    keyGenerator: userOrIpKeyGenerator,
    validate: { keyGeneratorIpFallback: false },
    message: { message: "Too many recommendation refreshes. Please wait a moment and try again." },
});

// 8. Tracker Jobs Limiter: Max 60 requests per minute per user/IP
const jobsLimiter = createLimiter("jobs", {
    windowMs: 60 * 1000,
    max: 60,
    keyGenerator: userOrIpKeyGenerator,
    validate: { keyGeneratorIpFallback: false },
    message: { message: "Too many application tracker requests. Please try again shortly." },
});

module.exports = {
    createLimiterStore,
    loginLimiter,
    signupLimiter,
    changePasswordLimiter,
    careerAssessmentLimiter,
    googleAuthLimiter,
    listingsLimiter,
    recommendationsLimiter,
    jobsLimiter,
};
