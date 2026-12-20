/**
 * @file careerStrategy.controller.js
 * @description Authenticated HTTP controllers for Career Strategy workflows and user-confirmed
 * career goals & milestone tracking.
 *
 * Phase 1.12-U5 — Career Strategy Workflows & Development Planning.
 */

const defaultGoalModel = require("../models/files/ai/aiCareerGoal.model");

function extractAuthenticatedUserId(req) {
  const userId = req?.user?.userId;
  if (typeof userId !== "string" || userId.trim().length === 0) {
    return null;
  }
  return userId.trim();
}

function sendError(res, statusCode, code, message) {
  return res.status(statusCode).json({
    message,
    error: { code, message }
  });
}

function mapDomainError(res, err, fallbackMessage = "Career strategy service error.") {
  if (
    err?.name === "GoalValidationError" ||
    err?.name === "WorkflowValidationError"
  ) {
    return sendError(res, err.statusCode || 400, err.code || "AI_STRATEGY_INVALID_INPUT", err.message);
  }
  if (err?.name === "GoalNotFoundError") {
    return sendError(res, err.statusCode || 404, err.code || "AI_GOAL_NOT_FOUND", err.message);
  }
  if (err?.name === "GoalConflictError") {
    return sendError(res, err.statusCode || 409, err.code || "AI_GOAL_CONFLICT", err.message);
  }
  return sendError(res, 503, "AI_STRATEGY_UNAVAILABLE", fallbackMessage);
}

function rejectIdentityOrPermissionOverride(body, res) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return false;
  }
  if (
    Object.prototype.hasOwnProperty.call(body, "userId") ||
    Object.prototype.hasOwnProperty.call(body, "user_id") ||
    Object.prototype.hasOwnProperty.call(body, "permissions")
  ) {
    sendError(
      res,
      400,
      "AI_STRATEGY_OVERRIDE_FORBIDDEN",
      "Client-supplied user identifiers or permission overrides are not permitted."
    );
    return true;
  }
  return false;
}

function createCareerStrategyController({ workflowService, goalModel = defaultGoalModel } = {}) {
  if (!workflowService) {
    throw new TypeError("createCareerStrategyController requires workflowService.");
  }

  const listWorkflows = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");
    return res.status(200).json({ workflows: workflowService.listWorkflowDefinitions() });
  };

  const prepareWorkflow = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return sendError(res, 400, "AI_WORKFLOW_INVALID_INPUT", "Request body must be a JSON object.");
    }
    if (rejectIdentityOrPermissionOverride(req.body, res)) return undefined;

    try {
      const prepared = await workflowService.prepareWorkflowSession({
        userId,
        workflowType: req.body.workflowType,
        inputs: req.body.inputs || {}
      });
      return res.status(200).json(prepared);
    } catch (err) {
      return mapDomainError(res, err, "Unable to prepare career strategy workflow.");
    }
  };

  const listGoals = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");

    try {
      const result = await goalModel.listGoalsByUserId(userId, {
        status: req.query?.status,
        workflowType: req.query?.workflowType,
        limit: req.query?.limit,
        offset: req.query?.offset
      });
      return res.status(200).json(result);
    } catch (err) {
      return mapDomainError(res, err, "Unable to load career goals.");
    }
  };

  const getGoal = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");

    try {
      const goal = await goalModel.getGoalById(userId, req.params?.goalId);
      if (!goal) {
        return sendError(res, 404, "AI_GOAL_NOT_FOUND", "Career goal not found.");
      }
      return res.status(200).json({ goal });
    } catch (err) {
      return mapDomainError(res, err, "Unable to load career goal.");
    }
  };

  const createGoal = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return sendError(res, 400, "AI_GOAL_INVALID_INPUT", "Request body must be a JSON object.");
    }
    if (rejectIdentityOrPermissionOverride(req.body, res)) return undefined;

    try {
      const goal = await goalModel.createGoal(userId, req.body);
      return res.status(201).json({ goal });
    } catch (err) {
      return mapDomainError(res, err, "Unable to save career goal.");
    }
  };

  const updateGoal = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return sendError(res, 400, "AI_GOAL_INVALID_INPUT", "Request body must be a JSON object.");
    }
    if (rejectIdentityOrPermissionOverride(req.body, res)) return undefined;

    try {
      const goal = await goalModel.updateGoal(userId, req.params?.goalId, req.body);
      if (!goal) {
        return sendError(res, 404, "AI_GOAL_NOT_FOUND", "Career goal not found.");
      }
      return res.status(200).json({ goal });
    } catch (err) {
      return mapDomainError(res, err, "Unable to update career goal.");
    }
  };

  const deleteGoal = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");

    try {
      const result = await goalModel.deleteGoal(userId, req.params?.goalId);
      if (!result.deleted) {
        return sendError(res, 404, "AI_GOAL_NOT_FOUND", "Career goal not found.");
      }
      return res.status(200).json({ deleted: true });
    } catch (err) {
      return mapDomainError(res, err, "Unable to delete career goal.");
    }
  };

  const addMilestone = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return sendError(res, 400, "AI_GOAL_INVALID_INPUT", "Request body must be a JSON object.");
    }
    if (rejectIdentityOrPermissionOverride(req.body, res)) return undefined;

    try {
      const goal = await goalModel.addMilestone(userId, req.params?.goalId, req.body);
      if (!goal) {
        return sendError(res, 404, "AI_GOAL_NOT_FOUND", "Career goal not found.");
      }
      return res.status(201).json({ goal });
    } catch (err) {
      return mapDomainError(res, err, "Unable to add milestone.");
    }
  };

  const updateMilestone = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return sendError(res, 400, "AI_GOAL_INVALID_INPUT", "Request body must be a JSON object.");
    }
    if (rejectIdentityOrPermissionOverride(req.body, res)) return undefined;

    try {
      const goal = await goalModel.updateMilestone(
        userId,
        req.params?.goalId,
        req.params?.milestoneId,
        req.body
      );
      if (!goal) {
        return sendError(res, 404, "AI_GOAL_NOT_FOUND", "Career goal or milestone not found.");
      }
      return res.status(200).json({ goal });
    } catch (err) {
      return mapDomainError(res, err, "Unable to update milestone.");
    }
  };

  const deleteMilestone = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) return sendError(res, 401, "UNAUTHORIZED", "Authentication required.");

    try {
      const goal = await goalModel.deleteMilestone(
        userId,
        req.params?.goalId,
        req.params?.milestoneId
      );
      if (!goal) {
        return sendError(res, 404, "AI_GOAL_NOT_FOUND", "Career goal or milestone not found.");
      }
      return res.status(200).json({ goal });
    } catch (err) {
      return mapDomainError(res, err, "Unable to delete milestone.");
    }
  };

  return {
    listWorkflows,
    prepareWorkflow,
    listGoals,
    getGoal,
    createGoal,
    updateGoal,
    deleteGoal,
    addMilestone,
    updateMilestone,
    deleteMilestone
  };
}

module.exports = {
  createCareerStrategyController
};
