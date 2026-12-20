import { getApiUrl } from "../utils/config.js";
import { clearAuthSessionOnUnauthorized } from "./careerChatService.js";

const WORKFLOWS_BASE_URL = getApiUrl("/api/career-strategist/workflows");
const GOALS_BASE_URL = getApiUrl("/api/career-strategist/goals");

export const STRATEGY_WORKFLOW_CATALOG = Object.freeze([
  Object.freeze({
    id: "transition_plan",
    label: "Career Transition Planner",
    shortLabel: "Transition Plan",
    description: "Map your background to a target role, transferable skills, gaps, and transition milestones.",
    recommendedCategories: Object.freeze(["career_profile", "skills", "experience", "job_matching"]),
  }),
  Object.freeze({
    id: "interview_prep",
    label: "Structured Interview Preparation",
    shortLabel: "Interview Prep",
    description: "6-stage interview plan with technical questions, STAR behavioral practice, and answer feedback.",
    recommendedCategories: Object.freeze(["experience", "skills", "saved_jobs", "job_matching"]),
  }),
  Object.freeze({
    id: "skill_roadmap",
    label: "Skill Development Roadmap",
    shortLabel: "Skill Roadmap",
    description: "Prioritize missing vs. undocumented skills into sequenced exercises and measurable criteria.",
    recommendedCategories: Object.freeze(["skills", "job_matching", "career_insights", "saved_jobs"]),
  }),
  Object.freeze({
    id: "application_strategy",
    label: "Job Application Strategy",
    shortLabel: "Application Strategy",
    description: "Prioritize saved and matched roles using deterministic match scores and pre-apply preparation.",
    recommendedCategories: Object.freeze(["saved_jobs", "job_matching", "career_insights", "skills", "resume_metadata"]),
  }),
]);

export const GOAL_STATUS_OPTIONS = Object.freeze(["active", "paused", "completed", "archived"]);
export const MILESTONE_STATUS_OPTIONS = Object.freeze(["pending", "in_progress", "completed", "blocked"]);

export class CareerStrategyError extends Error {
  constructor(message, { code = "AI_STRATEGY_ERROR", status = 0, isAborted = false } = {}) {
    super(message);
    this.name = "CareerStrategyError";
    this.code = code;
    this.status = status;
    this.isAborted = Boolean(isAborted);
  }
}

function getAuthTokenOrThrow() {
  let token = null;
  try {
    token = globalThis.localStorage?.getItem("token") ?? null;
  } catch {
    token = null;
  }
  if (!token || typeof token !== "string" || token.trim().length === 0) {
    throw new CareerStrategyError("Authentication required. Please sign in again.", {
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
    (response.status === 401 ? "UNAUTHORIZED" : "AI_STRATEGY_ERROR");
  const message =
    (typeof errObj?.message === "string" && errObj.message) ||
    (typeof data?.message === "string" && data.message) ||
    "Unable to complete career strategy request.";
  return new CareerStrategyError(message, { code, status: response.status });
}

async function authorizedJsonRequest(url, { method = "GET", body, signal, onUnauthorized } = {}) {
  const token = getAuthTokenOrThrow();
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new CareerStrategyError("Request cancelled.", {
        code: "ABORTED",
        status: 499,
        isAborted: true,
      });
    }
    throw new CareerStrategyError("Unable to reach career strategy service.", {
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

  return response.json();
}

export async function listStrategyWorkflows({ signal, onUnauthorized } = {}) {
  const data = await authorizedJsonRequest(WORKFLOWS_BASE_URL, { signal, onUnauthorized });
  return Array.isArray(data.workflows) ? data.workflows : STRATEGY_WORKFLOW_CATALOG;
}

export async function prepareStrategyWorkflow({ workflowType, inputs = {}, signal, onUnauthorized } = {}) {
  if (!workflowType || typeof workflowType !== "string") {
    throw new CareerStrategyError("workflowType is required.", {
      code: "AI_WORKFLOW_INVALID_INPUT",
      status: 400,
    });
  }
  return authorizedJsonRequest(`${WORKFLOWS_BASE_URL}/prepare`, {
    method: "POST",
    body: { workflowType, inputs },
    signal,
    onUnauthorized,
  });
}

export async function listCareerGoals({ status, workflowType, limit = 30, offset = 0, signal, onUnauthorized } = {}) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (workflowType) params.set("workflowType", workflowType);
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  return authorizedJsonRequest(`${GOALS_BASE_URL}?${params.toString()}`, { signal, onUnauthorized });
}

export async function createCareerGoal({ goal, signal, onUnauthorized } = {}) {
  if (!goal || goal.confirmed !== true) {
    throw new CareerStrategyError(
      "Explicit user confirmation (confirmed: true) is required before saving a career goal.",
      { code: "AI_GOAL_CONFIRMATION_REQUIRED", status: 400 }
    );
  }
  const data = await authorizedJsonRequest(GOALS_BASE_URL, {
    method: "POST",
    body: goal,
    signal,
    onUnauthorized,
  });
  return data.goal;
}

export async function updateCareerGoal({ goalId, patch, signal, onUnauthorized } = {}) {
  const data = await authorizedJsonRequest(`${GOALS_BASE_URL}/${encodeURIComponent(goalId)}`, {
    method: "PATCH",
    body: patch,
    signal,
    onUnauthorized,
  });
  return data.goal;
}

export async function deleteCareerGoal({ goalId, signal, onUnauthorized } = {}) {
  return authorizedJsonRequest(`${GOALS_BASE_URL}/${encodeURIComponent(goalId)}`, {
    method: "DELETE",
    signal,
    onUnauthorized,
  });
}

export async function addGoalMilestone({ goalId, milestone, signal, onUnauthorized } = {}) {
  const data = await authorizedJsonRequest(
    `${GOALS_BASE_URL}/${encodeURIComponent(goalId)}/milestones`,
    { method: "POST", body: milestone, signal, onUnauthorized }
  );
  return data.goal;
}

export async function updateGoalMilestone({ goalId, milestoneId, patch, signal, onUnauthorized } = {}) {
  const data = await authorizedJsonRequest(
    `${GOALS_BASE_URL}/${encodeURIComponent(goalId)}/milestones/${encodeURIComponent(milestoneId)}`,
    { method: "PATCH", body: patch, signal, onUnauthorized }
  );
  return data.goal;
}

export async function deleteGoalMilestone({ goalId, milestoneId, signal, onUnauthorized } = {}) {
  const data = await authorizedJsonRequest(
    `${GOALS_BASE_URL}/${encodeURIComponent(goalId)}/milestones/${encodeURIComponent(milestoneId)}`,
    { method: "DELETE", signal, onUnauthorized }
  );
  return data.goal;
}
