/**
 * Shared HTTP helper for public job-board provider adapters.
 * Uses Node's built-in fetch (Node 18+) with AbortController timeout and
 * dependency-injectable fetchImpl for strictly offline testing.
 */

const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_USER_AGENT = "EvolexaJobSync/1.0 (+https://evolexa.vercel.app)";

async function fetchJson(
    url,
    { fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}
) {
    if (typeof fetchImpl !== "function") {
        throw new Error("Global fetch is unavailable; provide fetchImpl or use Node 18+");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetchImpl(url, {
            method: "GET",
            headers: {
                Accept: "application/json",
                "User-Agent": DEFAULT_USER_AGENT,
                ...headers,
            },
            signal: controller.signal,
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} fetching ${url}`);
        }

        return await response.json();
    } catch (err) {
        if (err && err.name === "AbortError") {
            throw new Error(`Request timed out after ${timeoutMs}ms fetching ${url}`, { cause: err });
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

async function postJson(
    url,
    body,
    { fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}
) {
    if (typeof fetchImpl !== "function") {
        throw new Error("Global fetch is unavailable; provide fetchImpl or use Node 18+");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetchImpl(url, {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
                "User-Agent": DEFAULT_USER_AGENT,
                ...headers,
            },
            body: JSON.stringify(body ?? {}),
            signal: controller.signal,
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} posting to ${url}`);
        }

        return await response.json();
    } catch (err) {
        if (err && err.name === "AbortError") {
            throw new Error(`Request timed out after ${timeoutMs}ms posting to ${url}`, { cause: err });
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

module.exports = {
    fetchJson,
    postJson,
    DEFAULT_TIMEOUT_MS,
    DEFAULT_USER_AGENT,
};
