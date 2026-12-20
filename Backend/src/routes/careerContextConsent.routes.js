/**
 * @file careerContextConsent.routes.js
 * @description Authenticated Express router for Career Strategist user consent preferences.
 *
 * Phase 1.12-U3 — User-Controlled Context Consent & Grounded Advisory.
 */

const express = require("express");
const verifyToken = require("../middleware/auth.middleware");

/**
 * Creates the Express router mounted at `/api/career-strategist/consent`.
 *
 * @param {object} deps
 * @param {object} deps.controller - Controller instance created via `createCareerContextConsentController`.
 * @param {Function} [deps.authMiddleware=verifyToken] - Authentication middleware enforcing JWT identity.
 * @returns {import('express').Router}
 */
function createCareerContextConsentRouter({ controller, authMiddleware = verifyToken } = {}) {
  if (!controller) {
    throw new TypeError("createCareerContextConsentRouter requires a controller.");
  }
  if (typeof authMiddleware !== "function") {
    throw new TypeError("createCareerContextConsentRouter requires an authMiddleware function.");
  }

  const router = express.Router();

  // Fail closed: require valid authentication on every consent endpoint.
  router.use(authMiddleware);

  router.get("/", controller.getConsent);
  router.patch("/", controller.updateConsent);

  return router;
}

module.exports = {
  createCareerContextConsentRouter
};
