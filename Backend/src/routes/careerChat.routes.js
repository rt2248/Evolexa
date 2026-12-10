/**
 * @file careerChat.routes.js
 * @description Authenticated Express router for Evolexa Career Strategist conversations and SSE chat turns.
 *
 * Phase 1.11-U3 — Chat Orchestration & SSE API.
 *
 * Rate Limiting Design Decision (Section 13):
 * Conversation message dispatches (`POST /:conversationId/messages`) rely exclusively on
 * Unit 5 `AdmissionController` inside `CareerChatService` for authoritative global concurrency (`N=2`),
 * global RPM (`20`), and per-user rolling window (`10 / 15m`) enforcement backed by PostgreSQL.
 * Duplicating `careerAssessmentLimiter`'s separate in-memory `MemoryStore` on `/messages` is
 * intentionally omitted so quotas cannot drift across instances or penalize idempotent `correlationId` replays.
 */

const express = require("express");
const verifyToken = require("../middleware/auth.middleware");

/**
 * Creates the Express router mounted at `/api/career-strategist/conversations`.
 *
 * @param {object} deps
 * @param {object} deps.controller - Controller instance created via `createCareerChatController`.
 * @param {Function} [deps.authMiddleware=verifyToken] - Authentication middleware enforcing JWT identity.
 * @returns {import('express').Router}
 */
function createCareerChatRouter({ controller, authMiddleware = verifyToken } = {}) {
  if (!controller) {
    throw new TypeError("createCareerChatRouter requires a controller.");
  }
  if (typeof authMiddleware !== "function") {
    throw new TypeError("createCareerChatRouter requires an authMiddleware function.");
  }

  const router = express.Router();

  // Fail closed: require valid authentication on every conversation endpoint.
  router.use(authMiddleware);

  router.post("/", controller.createConversation);
  router.get("/", controller.listConversations);
  router.get("/:conversationId", controller.getConversation);
  router.patch("/:conversationId", controller.updateConversationTitle);
  router.delete("/:conversationId", controller.deleteConversation);
  router.post("/:conversationId/messages", controller.sendMessage);

  return router;
}

module.exports = {
  createCareerChatRouter
};
