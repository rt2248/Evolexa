const crypto = require("crypto");

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const OAUTH_STATE_COOKIE = "evolexa_oauth_state";
const OAUTH_PKCE_COOKIE = "evolexa_oauth_pkce";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const ALLOWED_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

const toBase64Url = (input) => Buffer.from(input).toString("base64url");

const parseCookies = (cookieHeader = "") => {
    const cookies = {};
    if (!cookieHeader || typeof cookieHeader !== "string") {
        return cookies;
    }
    for (const part of cookieHeader.split(";")) {
        const eqIdx = part.indexOf("=");
        if (eqIdx === -1) continue;
        const name = part.slice(0, eqIdx).trim();
        const value = part.slice(eqIdx + 1).trim();
        if (name) {
            try {
                cookies[name] = decodeURIComponent(value);
            } catch {
                cookies[name] = value;
            }
        }
    }
    return cookies;
};

const safeEqualString = (a, b) => {
    if (typeof a !== "string" || typeof b !== "string") return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

const deriveStateKey = (secret = process.env.JWT_SECRET) => {
    if (!secret) {
        throw new Error("JWT_SECRET is required to sign OAuth state");
    }
    return crypto.createHash("sha256").update(`evolexa-google-oauth-state:${secret}`).digest();
};

const generatePkcePair = () => {
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
    return { codeVerifier, codeChallenge };
};

const createSignedState = (nonce, now = Date.now(), secret = process.env.JWT_SECRET) => {
    const payload = {
        n: nonce,
        iat: now,
        exp: now + OAUTH_STATE_TTL_MS,
    };
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const key = deriveStateKey(secret);
    const sig = crypto.createHmac("sha256", key).update(encodedPayload).digest("base64url");
    return `${encodedPayload}.${sig}`;
};

const verifySignedState = (stateParam, cookieNonce, now = Date.now(), secret = process.env.JWT_SECRET) => {
    if (typeof stateParam !== "string" || typeof cookieNonce !== "string" || !cookieNonce) {
        return { valid: false, reason: "missing_state" };
    }
    const parts = stateParam.split(".");
    if (parts.length !== 2) {
        return { valid: false, reason: "malformed_state" };
    }
    const [encodedPayload, sig] = parts;
    let key;
    try {
        key = deriveStateKey(secret);
    } catch {
        return { valid: false, reason: "missing_secret" };
    }

    const expectedSig = crypto.createHmac("sha256", key).update(encodedPayload).digest("base64url");
    if (!safeEqualString(sig, expectedSig)) {
        return { valid: false, reason: "invalid_signature" };
    }

    let payload;
    try {
        payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    } catch {
        return { valid: false, reason: "invalid_payload" };
    }

    if (!payload || typeof payload.n !== "string" || typeof payload.iat !== "number" || typeof payload.exp !== "number") {
        return { valid: false, reason: "invalid_claims" };
    }
    if (now > payload.exp || payload.iat > now + 5000) {
        return { valid: false, reason: "expired_state" };
    }
    if (!safeEqualString(payload.n, cookieNonce)) {
        return { valid: false, reason: "nonce_mismatch" };
    }

    return { valid: true, payload };
};

const getRequestProtocol = (req) => {
    const forwardedProto = req.get?.("x-forwarded-proto");
    if (forwardedProto) {
        return forwardedProto.split(",")[0].trim().toLowerCase();
    }
    return req.protocol || "http";
};

const getFrontendUrl = (envValue = process.env.FRONTEND_URL) => {
    const candidate = (envValue || "http://localhost:5173").trim().replace(/\/+$/, "");
    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        return "http://localhost:5173";
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return "http://localhost:5173";
    }
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
};

const getRedirectUri = (req, envValue = process.env.GOOGLE_REDIRECT_URI) => {
    if (envValue && envValue.trim()) {
        return envValue.trim();
    }
    const proto = getRequestProtocol(req);
    const host = req.get("host");
    return `${proto}://${host}/api/auth/google/callback`;
};

const buildOAuthCookie = (name, value, { maxAgeSeconds, secure }) => {
    const parts = [
        `${name}=${encodeURIComponent(value)}`,
        "Path=/api/auth/google/callback",
        "HttpOnly",
        "SameSite=Lax",
        `Max-Age=${maxAgeSeconds}`,
    ];
    if (secure) {
        parts.push("Secure");
    }
    return parts.join("; ");
};

const buildGoogleAuthorizationUrl = ({ clientId, redirectUri, state, codeChallenge }) => {
    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        access_type: "online",
        prompt: "select_account",
    });
    return `${GOOGLE_AUTH_URL}?${params.toString()}`;
};

const exchangeCodeForTokens = async ({
    code,
    codeVerifier,
    clientId,
    clientSecret,
    redirectUri,
    fetchImpl = fetch,
}) => {
    const body = new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
    });

    const response = await fetchImpl(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: AbortSignal.timeout(10000),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.id_token) {
        const err = new Error(data.error_description || data.error || "Google token exchange failed");
        err.code = "TOKEN_EXCHANGE_FAILED";
        throw err;
    }
    return data;
};

/**
 * Validates claims on an ID token received directly from Google's HTTPS token endpoint
 * during the server-side Authorization Code exchange (OIDC Core Section 3.1.3.7).
 */
const verifyGoogleIdTokenPayload = (idToken, { expectedClientId, nowSec = Math.floor(Date.now() / 1000) }) => {
    if (typeof idToken !== "string") {
        throw new Error("Missing Google ID token");
    }
    const parts = idToken.split(".");
    if (parts.length !== 3) {
        throw new Error("Malformed Google ID token");
    }

    let claims;
    try {
        claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
        throw new Error("Invalid Google ID token payload");
    }

    if (!ALLOWED_ISSUERS.has(claims.iss)) {
        throw new Error("Invalid Google token issuer");
    }
    if (claims.aud !== expectedClientId) {
        throw new Error("Google token audience mismatch");
    }
    if (typeof claims.exp !== "number" || claims.exp <= nowSec - 30) {
        throw new Error("Google ID token expired");
    }
    if (typeof claims.sub !== "string" || !claims.sub.trim()) {
        throw new Error("Missing Google account identifier");
    }
    if (typeof claims.email !== "string" || !claims.email.includes("@")) {
        throw new Error("Missing Google email claim");
    }

    const emailVerified = claims.email_verified === true || claims.email_verified === "true";
    if (!emailVerified) {
        const err = new Error("Google email is not verified");
        err.code = "EMAIL_UNVERIFIED";
        throw err;
    }

    return {
        googleId: claims.sub.trim(),
        email: claims.email.trim().toLowerCase(),
        firstName: (claims.given_name || "").trim() || claims.email.split("@")[0].slice(0, 40) || "Evolexa",
        lastName: (claims.family_name || "").trim() || "User",
        emailVerified: true,
    };
};

const buildUsernameBase = (email) => {
    const localPart = String(email || "user").split("@")[0].toLowerCase();
    let cleaned = localPart.replace(/[^a-z0-9_.-]+/g, "_").replace(/^[_.-]+|[_.-]+$/g, "");
    if (!cleaned || !/^[a-z]/.test(cleaned)) {
        cleaned = `u_${cleaned || "user"}`;
    }
    return cleaned.slice(0, 24);
};

const appendRandomSuffix = (base) => {
    const suffix = crypto.randomBytes(3).toString("hex");
    return `${base.slice(0, 24)}_${suffix}`;
};

module.exports = {
    OAUTH_STATE_COOKIE,
    OAUTH_PKCE_COOKIE,
    parseCookies,
    generatePkcePair,
    createSignedState,
    verifySignedState,
    getRequestProtocol,
    getFrontendUrl,
    getRedirectUri,
    buildOAuthCookie,
    buildGoogleAuthorizationUrl,
    exchangeCodeForTokens,
    verifyGoogleIdTokenPayload,
    buildUsernameBase,
    appendRandomSuffix,
};
