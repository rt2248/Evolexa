const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    parseCookies,
    generatePkcePair,
    createSignedState,
    verifySignedState,
    getFrontendUrl,
    getRedirectUri,
    buildOAuthCookie,
    buildGoogleAuthorizationUrl,
    exchangeCodeForTokens,
    verifyGoogleIdTokenPayload,
    buildUsernameBase,
    appendRandomSuffix,
} = require("../../src/services/auth/googleOAuth");

const TEST_SECRET = "unit-test-jwt-secret-key-for-google-oauth";

const makeJwt = (payload) => {
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${header}.${body}.signature`;
};

describe("googleOAuth helpers", () => {
    it("parses cookie headers safely", () => {
        const cookies = parseCookies("a=1; evolexa_oauth_state=hello%20world; bad=%E0%A4%A");
        assert.equal(cookies.a, "1");
        assert.equal(cookies.evolexa_oauth_state, "hello world");
        assert.equal(cookies.bad, "%E0%A4%A");
    });

    it("generates distinct PKCE S256 pairs", () => {
        const p1 = generatePkcePair();
        const p2 = generatePkcePair();
        assert.ok(p1.codeVerifier.length >= 43);
        assert.ok(p1.codeChallenge.length >= 43);
        assert.notEqual(p1.codeVerifier, p2.codeVerifier);
        assert.notEqual(p1.codeVerifier, p1.codeChallenge);
    });

    it("signs and verifies OAuth state with matching cookie nonce", () => {
        const now = 1_700_000_000_000;
        const nonce = "nonce-abc-123";
        const state = createSignedState(nonce, now, TEST_SECRET);
        const result = verifySignedState(state, nonce, now + 1000, TEST_SECRET);
        assert.equal(result.valid, true);
        assert.equal(result.payload.n, nonce);
    });

    it("rejects tampered, mismatched, and expired OAuth states", () => {
        const now = 1_700_000_000_000;
        const nonce = "nonce-xyz";
        const state = createSignedState(nonce, now, TEST_SECRET);

        assert.equal(verifySignedState(`${state}x`, nonce, now, TEST_SECRET).valid, false);
        assert.equal(verifySignedState(state, "other-nonce", now, TEST_SECRET).valid, false);
        assert.equal(verifySignedState(state, nonce, now + 11 * 60 * 1000, TEST_SECRET).valid, false);
        assert.equal(verifySignedState(state, nonce, now, "different-secret").valid, false);
        assert.equal(verifySignedState(state, "", now, TEST_SECRET).valid, false);
    });

    it("builds safe frontend and redirect URLs", () => {
        assert.equal(getFrontendUrl("https://evolexa.vercel.app/"), "https://evolexa.vercel.app");
        assert.equal(getFrontendUrl("javascript:alert(1)"), "http://localhost:5173");
        assert.equal(getFrontendUrl(""), "http://localhost:5173");

        const req = {
            protocol: "http",
            get: (header) => {
                if (header === "x-forwarded-proto") return "https, http";
                if (header === "host") return "evolexa-api.onrender.com";
                return undefined;
            },
        };
        assert.equal(getRedirectUri(req, ""), "https://evolexa-api.onrender.com/api/auth/google/callback");
        assert.equal(
            getRedirectUri(req, "https://custom.example.com/callback"),
            "https://custom.example.com/callback"
        );
    });

    it("builds HttpOnly SameSite=Lax OAuth cookies and respects Secure flag", () => {
        const prodCookie = buildOAuthCookie("evolexa_oauth_state", "val 1", { maxAgeSeconds: 600, secure: true });
        assert.match(prodCookie, /HttpOnly/);
        assert.match(prodCookie, /SameSite=Lax/);
        assert.match(prodCookie, /Path=\/api\/auth\/google\/callback/);
        assert.match(prodCookie, /Max-Age=600/);
        assert.match(prodCookie, /Secure/);

        const devCookie = buildOAuthCookie("evolexa_oauth_state", "val", { maxAgeSeconds: 600, secure: false });
        assert.doesNotMatch(devCookie, /Secure/);
    });

    it("builds Google authorization URL with PKCE S256 and required scopes", () => {
        const url = new URL(
            buildGoogleAuthorizationUrl({
                clientId: "cid.apps.googleusercontent.com",
                redirectUri: "http://localhost:5000/api/auth/google/callback",
                state: "signed-state",
                codeChallenge: "challenge-123",
            })
        );
        assert.equal(url.origin, "https://accounts.google.com");
        assert.equal(url.searchParams.get("response_type"), "code");
        assert.equal(url.searchParams.get("scope"), "openid email profile");
        assert.equal(url.searchParams.get("code_challenge_method"), "S256");
        assert.equal(url.searchParams.get("code_challenge"), "challenge-123");
        assert.equal(url.searchParams.get("state"), "signed-state");
    });

    it("exchanges code for tokens and surfaces failures clearly", async () => {
        const okRes = await exchangeCodeForTokens({
            code: "auth-code",
            codeVerifier: "verifier",
            clientId: "cid",
            clientSecret: "csecret",
            redirectUri: "http://localhost:5000/api/auth/google/callback",
            fetchImpl: async () => ({
                ok: true,
                json: async () => ({ id_token: "id-tok", access_token: "acc-tok" }),
            }),
        });
        assert.equal(okRes.id_token, "id-tok");

        await assert.rejects(
            () =>
                exchangeCodeForTokens({
                    code: "bad",
                    codeVerifier: "verifier",
                    clientId: "cid",
                    clientSecret: "csecret",
                    redirectUri: "http://localhost:5000/api/auth/google/callback",
                    fetchImpl: async () => ({
                        ok: false,
                        json: async () => ({ error: "invalid_grant" }),
                    }),
                }),
            (err) => err.code === "TOKEN_EXCHANGE_FAILED"
        );
    });

    it("validates Google ID token claims strictly", () => {
        const nowSec = 1_700_000_000;
        const validToken = makeJwt({
            iss: "https://accounts.google.com",
            aud: "cid-1",
            exp: nowSec + 300,
            sub: "google-sub-123",
            email: "User@Example.com",
            email_verified: true,
            given_name: "Ada",
            family_name: "Lovelace",
        });

        const profile = verifyGoogleIdTokenPayload(validToken, { expectedClientId: "cid-1", nowSec });
        assert.deepEqual(profile, {
            googleId: "google-sub-123",
            email: "user@example.com",
            firstName: "Ada",
            lastName: "Lovelace",
            emailVerified: true,
        });

        assert.throws(
            () => verifyGoogleIdTokenPayload(validToken, { expectedClientId: "wrong-cid", nowSec }),
            /audience mismatch/
        );
        assert.throws(
            () =>
                verifyGoogleIdTokenPayload(
                    makeJwt({
                        iss: "https://evil.example.com",
                        aud: "cid-1",
                        exp: nowSec + 300,
                        sub: "123",
                        email: "a@b.com",
                        email_verified: true,
                    }),
                    { expectedClientId: "cid-1", nowSec }
                ),
            /issuer/
        );
        assert.throws(
            () =>
                verifyGoogleIdTokenPayload(
                    makeJwt({
                        iss: "https://accounts.google.com",
                        aud: "cid-1",
                        exp: nowSec - 60,
                        sub: "123",
                        email: "a@b.com",
                        email_verified: true,
                    }),
                    { expectedClientId: "cid-1", nowSec }
                ),
            /expired/
        );
        assert.throws(
            () =>
                verifyGoogleIdTokenPayload(
                    makeJwt({
                        iss: "https://accounts.google.com",
                        aud: "cid-1",
                        exp: nowSec + 300,
                        sub: "123",
                        email: "a@b.com",
                        email_verified: false,
                    }),
                    { expectedClientId: "cid-1", nowSec }
                ),
            (err) => err.code === "EMAIL_UNVERIFIED"
        );
    });

    it("generates policy-compliant usernames from emails", () => {
        assert.equal(buildUsernameBase("John.Doe+test@gmail.com"), "john.doe_test");
        assert.equal(buildUsernameBase("123user@gmail.com"), "u_123user");
        const suffixed = appendRandomSuffix("john_doe");
        assert.match(suffixed, /^john_doe_[a-f0-9]{6}$/);
    });
});
