import { getApiUrl } from "./config";
import { STATUS_ORDER } from "../constants/jobStatus";

const POST_AUTH_REDIRECT_KEY = "post_auth_redirect";
const PENDING_INTENT_KEY = "pending_intent";
const INTENT_TTL_MS = 30 * 60 * 1000;
const MAX_FIELD_LENGTH = 160;

const ALLOWED_REDIRECT_PATHS = new Set([
  "/dashboard",
  "/jobsearch",
  "/applications",
  "/insights",
  "/career-strategist",
  "/network",
  "/profile",
]);

function normalizeRedirectPath(path) {
  if (typeof path !== "string") return null;
  const trimmed = path.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  const basePath = trimmed.split("?")[0].split("#")[0];
  if (!ALLOWED_REDIRECT_PATHS.has(basePath)) return null;
  return trimmed;
}

export function savePostAuthRedirect(path) {
  const safePath = normalizeRedirectPath(path);
  if (!safePath) return;
  try {
    sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, safePath);
    sessionStorage.removeItem(PENDING_INTENT_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function consumePostAuthRedirect(fallback = "/dashboard") {
  try {
    const raw = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    return normalizeRedirectPath(raw) || fallback;
  } catch {
    return fallback;
  }
}

export function savePendingIntent({ company, role, status }) {
  const cleanCompany = typeof company === "string" ? company.trim().slice(0, MAX_FIELD_LENGTH) : "";
  const cleanRole = typeof role === "string" ? role.trim().slice(0, MAX_FIELD_LENGTH) : "";
  const cleanStatus = STATUS_ORDER.includes(status) ? status : "applied";

  if (!cleanCompany || !cleanRole) return false;

  try {
    sessionStorage.setItem(
      PENDING_INTENT_KEY,
      JSON.stringify({
        company: cleanCompany,
        role: cleanRole,
        status: cleanStatus,
        createdAt: Date.now(),
      })
    );
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    return true;
  } catch {
    return false;
  }
}

export function clearPendingIntent() {
  try {
    sessionStorage.removeItem(PENDING_INTENT_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

function readValidPendingIntent() {
  try {
    const raw = sessionStorage.getItem(PENDING_INTENT_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const createdAt = Number(parsed?.createdAt);
    if (Number.isFinite(createdAt) && Date.now() - createdAt > INTENT_TTL_MS) {
      sessionStorage.removeItem(PENDING_INTENT_KEY);
      return null;
    }

    const company = typeof parsed?.company === "string" ? parsed.company.trim().slice(0, MAX_FIELD_LENGTH) : "";
    const role = typeof parsed?.role === "string" ? parsed.role.trim().slice(0, MAX_FIELD_LENGTH) : "";
    const status = STATUS_ORDER.includes(parsed?.status) ? parsed.status : "applied";

    if (!company || !role) {
      sessionStorage.removeItem(PENDING_INTENT_KEY);
      return null;
    }

    return { company, role, status };
  } catch {
    clearPendingIntent();
    return null;
  }
}

/**
 * Persists a landing-page first application intent after signup, login, or OAuth.
 * Clears sessionStorage on success, duplicate (409), or client validation error (4xx).
 */
export async function syncPendingIntentAfterAuth(token) {
  if (!token) return null;
  const intent = readValidPendingIntent();
  if (!intent) return null;

  try {
    const response = await fetch(getApiUrl("/api/jobs"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(intent),
    });

    if (response.status >= 400 && response.status < 500 && response.status !== 409) {
      clearPendingIntent();
      return null;
    }

    if (response.status === 201 || response.status === 409) {
      const data = await response.json();
      clearPendingIntent();
      return {
        created: response.status === 201,
        duplicate: response.status === 409,
        job: data.job || null,
      };
    }

    return null;
  } catch (err) {
    console.error("Failed to sync pending application intent:", err);
    return null;
  }
}

export async function resolvePostAuthDestination(token, fallback = "/dashboard") {
  const intentResult = await syncPendingIntentAfterAuth(token);
  const savedRedirect = consumePostAuthRedirect(fallback);

  if (intentResult?.job?.id) {
    return `/applications?job=${encodeURIComponent(intentResult.job.id)}`;
  }
  return savedRedirect;
}
