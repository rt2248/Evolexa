import { getApiUrl } from "../utils/config.js";
import { clearAuthSessionOnUnauthorized } from "./careerChatService.js";

const CONSENT_BASE_URL = getApiUrl("/api/career-strategist/consent");

export const CONSENT_CATEGORY_METADATA = Object.freeze([
  Object.freeze({
    key: "career_profile",
    label: "Career Profile",
    description: "Headline, professional summary, and computed years of experience. Excludes contact details.",
  }),
  Object.freeze({
    key: "skills",
    label: "Recorded Skills",
    description: "Saved technical and professional skills from your profile (up to 50 items).",
  }),
  Object.freeze({
    key: "experience",
    label: "Work Experience",
    description: "Role titles, companies, dates, and scrubbed descriptions (up to 8 entries; locations excluded).",
  }),
  Object.freeze({
    key: "career_insights",
    label: "Career Insights",
    description: "Application pipeline counts, stale follow-up alerts, and computed skill coverage.",
  }),
  Object.freeze({
    key: "saved_jobs",
    label: "Saved & Tracked Jobs",
    description: "Company, role, stage, work mode, and dates for up to 10 recent jobs (personal notes excluded).",
  }),
  Object.freeze({
    key: "job_matching",
    label: "Job Matching & Fit",
    description: "Top job-match scores and skill-alignment breakdowns against tracked roles.",
  }),
  Object.freeze({
    key: "resume_metadata",
    label: "Resume Metadata",
    description: "Upload status, file format, size, and upload date only (filenames and contents never shared).",
  }),
]);

export const SUPPORTED_CONSENT_KEYS = Object.freeze(
  CONSENT_CATEGORY_METADATA.map((item) => item.key)
);

export const DEFAULT_DENY_PERMISSIONS = Object.freeze(
  SUPPORTED_CONSENT_KEYS.reduce((acc, key) => {
    acc[key] = false;
    return acc;
  }, {})
);

export class ContextConsentError extends Error {
  constructor(message, { code = "AI_CONSENT_ERROR", status = 0, isAborted = false } = {}) {
    super(message);
    this.name = "ContextConsentError";
    this.code = code;
    this.status = status;
    this.isAborted = Boolean(isAborted);
  }
}

export function normalizePersistedPermissions(rawPermissions) {
  const normalized = {};
  for (const key of SUPPORTED_CONSENT_KEYS) {
    normalized[key] = rawPermissions?.[key] === true;
  }
  return Object.freeze(normalized);
}

function getAuthTokenOrThrow() {
  let token = null;
  try {
    token = globalThis.localStorage?.getItem("token") ?? null;
  } catch {
    token = null;
  }
  if (!token || typeof token !== "string" || token.trim().length === 0) {
    throw new ContextConsentError("Authentication required. Please sign in again.", {
      code: "UNAUTHORIZED",
      status: 401,
    });
  }
  return token.trim();
}

async function parseErrorResponse(response) {
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  const errObj = data?.error && typeof data.error === "object" ? data.error : null;
  const code =
    (typeof errObj?.code === "string" && errObj.code) ||
    (response.status === 401 ? "UNAUTHORIZED" : "AI_CONSENT_ERROR");
  const message =
    (typeof errObj?.message === "string" && errObj.message) ||
    (typeof data?.message === "string" && data.message) ||
    "Unable to process context consent request.";
  return new ContextConsentError(message, { code, status: response.status });
}

function normalizeConsentResponsePayload(payload) {
  const rawConsent = payload?.consent && typeof payload.consent === "object" ? payload.consent : {};
  return {
    permissions: normalizePersistedPermissions(rawConsent.permissions),
    isPersisted: Boolean(rawConsent.isPersisted),
    updatedAt: typeof rawConsent.updatedAt === "string" ? rawConsent.updatedAt : null,
  };
}

/**
 * Fetches authoritative persisted consent state for the authenticated user.
 */
export async function getContextConsent({ signal, onUnauthorized } = {}) {
  const token = getAuthTokenOrThrow();
  let response;
  try {
    response = await fetch(CONSENT_BASE_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new ContextConsentError("Consent request cancelled.", {
        code: "ABORTED",
        status: 499,
        isAborted: true,
      });
    }
    throw new ContextConsentError("Unable to reach context consent service.", {
      code: "AI_NETWORK_ERROR",
      status: 0,
    });
  }

  if (response.status === 401) {
    clearAuthSessionOnUnauthorized(onUnauthorized);
    throw await parseErrorResponse(response);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data = await response.json();
  return normalizeConsentResponsePayload(data);
}

/**
 * Persists user consent changes for one or more explicitly specified categories.
 */
export async function updateContextConsent({ permissions, signal, onUnauthorized } = {}) {
  if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
    throw new ContextConsentError("permissions object is required.", {
      code: "AI_CONSENT_INVALID_INPUT",
      status: 400,
    });
  }

  const validatedPatch = {};
  for (const key of Object.keys(permissions)) {
    if (!SUPPORTED_CONSENT_KEYS.includes(key)) {
      throw new ContextConsentError(`Unsupported consent category: ${key}.`, {
        code: "AI_CONSENT_INVALID_INPUT",
        status: 400,
      });
    }
    if (typeof permissions[key] !== "boolean") {
      throw new ContextConsentError(`Consent value for ${key} must be a boolean.`, {
        code: "AI_CONSENT_INVALID_INPUT",
        status: 400,
      });
    }
    validatedPatch[key] = permissions[key];
  }

  if (Object.keys(validatedPatch).length === 0) {
    throw new ContextConsentError("At least one category permission must be supplied.", {
      code: "AI_CONSENT_INVALID_INPUT",
      status: 400,
    });
  }

  const token = getAuthTokenOrThrow();
  let response;
  try {
    response = await fetch(CONSENT_BASE_URL, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ permissions: validatedPatch }),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new ContextConsentError("Consent update cancelled.", {
        code: "ABORTED",
        status: 499,
        isAborted: true,
      });
    }
    throw new ContextConsentError("Unable to reach context consent service.", {
      code: "AI_NETWORK_ERROR",
      status: 0,
    });
  }

  if (response.status === 401) {
    clearAuthSessionOnUnauthorized(onUnauthorized);
    throw await parseErrorResponse(response);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data = await response.json();
  return normalizeConsentResponsePayload(data);
}
