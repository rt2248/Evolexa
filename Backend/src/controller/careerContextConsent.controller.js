/**
 * @file careerContextConsent.controller.js
 * @description Authenticated HTTP controller for user-controlled Career Strategist context consent.
 *
 * Phase 1.12-U3 — User-Controlled Context Consent & Grounded Advisory.
 *
 * Security Invariants:
 * - User identity is derived strictly from `req.user.userId` (set by verifyToken).
 * - Rejects client-supplied userId/user_id overrides, unsupported categories, and non-boolean values.
 * - Fails with HTTP 503 when consent persistence is unavailable on GET/PATCH (never fabricates state).
 */

const defaultConsentModel = require("../models/files/ai/aiContextConsent.model");

function extractAuthenticatedUserId(req) {
  const userId = req?.user?.userId;
  if (typeof userId !== "string" || userId.trim().length === 0) {
    return null;
  }
  return userId.trim();
}

function sendConsentError(res, { statusCode, code, message }) {
  return res.status(statusCode).json({
    message,
    error: {
      code,
      message
    }
  });
}

function createCareerContextConsentController({ consentModel = defaultConsentModel } = {}) {
  if (
    !consentModel ||
    typeof consentModel.getConsentByUserId !== "function" ||
    typeof consentModel.updateConsentByUserId !== "function"
  ) {
    throw new TypeError("createCareerContextConsentController requires a valid consentModel.");
  }

  const getConsent = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return sendConsentError(res, {
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Authentication required."
      });
    }

    try {
      const consent = await consentModel.getConsentByUserId(userId);
      return res.status(200).json({
        consent,
        categories: consentModel.CONSENT_CATEGORIES
      });
    } catch (err) {
      if (err?.name === "ConsentValidationError") {
        return sendConsentError(res, {
          statusCode: err.statusCode || 400,
          code: err.code || "AI_CONSENT_INVALID_INPUT",
          message: err.message
        });
      }
      return sendConsentError(res, {
        statusCode: 503,
        code: "AI_CONSENT_UNAVAILABLE",
        message: "Context consent preferences are temporarily unavailable."
      });
    }
  };

  const updateConsent = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return sendConsentError(res, {
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Authentication required."
      });
    }

    const body = req?.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return sendConsentError(res, {
        statusCode: 400,
        code: "AI_CONSENT_INVALID_INPUT",
        message: "Request body must be a JSON object."
      });
    }

    if (
      Object.prototype.hasOwnProperty.call(body, "userId") ||
      Object.prototype.hasOwnProperty.call(body, "user_id")
    ) {
      return sendConsentError(res, {
        statusCode: 400,
        code: "AI_CONSENT_IDENTITY_OVERRIDE_FORBIDDEN",
        message: "Client-supplied user identifiers are not permitted."
      });
    }

    if (!Object.prototype.hasOwnProperty.call(body, "permissions")) {
      return sendConsentError(res, {
        statusCode: 400,
        code: "AI_CONSENT_INVALID_INPUT",
        message: "Request body must include a permissions object."
      });
    }

    try {
      const consent = await consentModel.updateConsentByUserId(userId, body.permissions);
      return res.status(200).json({
        consent,
        categories: consentModel.CONSENT_CATEGORIES
      });
    } catch (err) {
      if (err?.name === "ConsentValidationError") {
        return sendConsentError(res, {
          statusCode: err.statusCode || 400,
          code: err.code || "AI_CONSENT_INVALID_INPUT",
          message: err.message
        });
      }
      if (err?.name === "ConsentNotFoundError") {
        return sendConsentError(res, {
          statusCode: 404,
          code: err.code || "AI_CONSENT_USER_NOT_FOUND",
          message: err.message
        });
      }
      return sendConsentError(res, {
        statusCode: 503,
        code: "AI_CONSENT_UNAVAILABLE",
        message: "Unable to save context consent preferences."
      });
    }
  };

  return {
    getConsent,
    updateConsent
  };
}

module.exports = {
  createCareerContextConsentController
};
