/**
 * @file careerStrategy.routes.js
 * @description Authenticated Express routers for Career Strategy workflows and user-confirmed goals.
 *
 * Phase 1.12-U5 — Career Strategy Workflows & Development Planning.
 */

const express = require("express");
const verifyToken = require("../middleware/auth.middleware");

function createCareerWorkflowRouter({ controller, authMiddleware = verifyToken } = {}) {
  if (!controller) {
    throw new TypeError("createCareerWorkflowRouter requires a controller.");
  }
  const router = express.Router();
  router.use(authMiddleware);

  router.get("/", controller.listWorkflows);
  router.post("/prepare", controller.prepareWorkflow);

  return router;
}

function createCareerGoalsRouter({ controller, authMiddleware = verifyToken } = {}) {
  if (!controller) {
    throw new TypeError("createCareerGoalsRouter requires a controller.");
  }
  const router = express.Router();
  router.use(authMiddleware);

  router.get("/", controller.listGoals);
  router.get("/:goalId", controller.getGoal);
  router.post("/", controller.createGoal);
  router.patch("/:goalId", controller.updateGoal);
  router.delete("/:goalId", controller.deleteGoal);

  router.post("/:goalId/milestones", controller.addMilestone);
  router.patch("/:goalId/milestones/:milestoneId", controller.updateMilestone);
  router.delete("/:goalId/milestones/:milestoneId", controller.deleteMilestone);

  return router;
}

module.exports = {
  createCareerWorkflowRouter,
  createCareerGoalsRouter
};
