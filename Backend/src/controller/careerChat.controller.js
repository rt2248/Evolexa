/**
 * @file careerChat.controller.js
 * @description HTTP CRUD & Server-Sent Events (SSE) controller for Evolexa Career Strategist conversations.
 *
 * Phase 1.11-U3 — Chat Orchestration & SSE API.
 *
 * Security & Protocol Guarantees:
 * - Derives authenticated userId strictly from `req.user.userId` (set by verifyToken).
 * - Rejects client-supplied permissions, system roles, message arrays, or userId overrides.
 * - Uses JSON HTTP error responses (400/401/404/409/429/503) for pre-stream failures before SSE headers flush.
 * - Uses strict SSE protocol once streaming begins (`message_start`, `content_delta`, `message_complete` / `error`, `done`).
 * - Emits `: keepalive` comment heartbeats every 15s (unref'd timer cleared on close/finish).
 * - Propagates TCP/client disconnects (`res` close before finish / `req` aborted) to `AbortController`.
 */

const crypto = require("crypto");

const DEFAULT_HEARTBEAT_INTERVAL_MS = 15000;

function extractAuthenticatedUserId(req) {
  const userId = req?.user?.userId;
  if (typeof userId !== "string" || userId.trim().length === 0) {
    return null;
  }
  return userId.trim();
}

function resolveCorrelationId(req) {
  if (req?.body && Object.prototype.hasOwnProperty.call(req.body, "correlationId")) {
    return req.body.correlationId;
  }
  const headerVal = req?.headers?.["x-correlation-id"];
  if (typeof headerVal === "string") {
    return headerVal.trim();
  }
  return crypto.randomUUID();
}

function sendJsonError(res, mapped, correlationId) {
  if (mapped.retryAfterSeconds) {
    res.setHeader("Retry-After", String(mapped.retryAfterSeconds));
  }
  return res.status(mapped.statusCode).json({
    message: mapped.message,
    correlationId: typeof correlationId === "string" ? correlationId : undefined,
    error: {
      code: mapped.code,
      message: mapped.message,
      ...(mapped.retryAfterSeconds ? { retryAfterSeconds: mapped.retryAfterSeconds } : {})
    }
  });
}

function parseOptionalInt(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : NaN;
}

function createCareerChatController({
  careerChatService,
  heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS
} = {}) {
  if (!careerChatService) {
    throw new TypeError("createCareerChatController requires careerChatService.");
  }

  const createConversation = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({
        message: "Authentication required.",
        error: { code: "UNAUTHORIZED", message: "Authentication required." }
      });
    }

    try {
      const title = req.body?.title !== undefined ? req.body.title : null;
      const conversation = await careerChatService.createConversation({ userId, title });
      return res.status(201).json({ conversation });
    } catch (err) {
      const mapped = careerChatService._mapPublicError(err);
      return sendJsonError(res, mapped);
    }
  };

  const listConversations = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({
        message: "Authentication required.",
        error: { code: "UNAUTHORIZED", message: "Authentication required." }
      });
    }

    try {
      const limit = parseOptionalInt(req.query?.limit);
      const offset = parseOptionalInt(req.query?.offset);
      const result = await careerChatService.listConversations({
        userId,
        ...(limit !== undefined ? { limit } : {}),
        ...(offset !== undefined ? { offset } : {})
      });
      return res.status(200).json(result);
    } catch (err) {
      const mapped = careerChatService._mapPublicError(err);
      return sendJsonError(res, mapped);
    }
  };

  const getConversation = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({
        message: "Authentication required.",
        error: { code: "UNAUTHORIZED", message: "Authentication required." }
      });
    }

    try {
      const limit = parseOptionalInt(req.query?.limit);
      const beforeTurnSequence = parseOptionalInt(req.query?.beforeTurnSequence);
      const result = await careerChatService.getConversation({
        userId,
        conversationId: req.params?.conversationId,
        ...(limit !== undefined ? { limit } : {}),
        ...(beforeTurnSequence !== undefined ? { beforeTurnSequence } : {})
      });
      return res.status(200).json(result);
    } catch (err) {
      const mapped = careerChatService._mapPublicError(err);
      return sendJsonError(res, mapped);
    }
  };

  const updateConversationTitle = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({
        message: "Authentication required.",
        error: { code: "UNAUTHORIZED", message: "Authentication required." }
      });
    }

    try {
      const conversation = await careerChatService.updateConversationTitle({
        userId,
        conversationId: req.params?.conversationId,
        title: req.body?.title
      });
      return res.status(200).json({ conversation });
    } catch (err) {
      const mapped = careerChatService._mapPublicError(err);
      return sendJsonError(res, mapped);
    }
  };

  const deleteConversation = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({
        message: "Authentication required.",
        error: { code: "UNAUTHORIZED", message: "Authentication required." }
      });
    }

    try {
      const result = await careerChatService.deleteConversation({
        userId,
        conversationId: req.params?.conversationId
      });
      return res.status(200).json(result);
    } catch (err) {
      const mapped = careerChatService._mapPublicError(err);
      return sendJsonError(res, mapped);
    }
  };

  const sendMessage = async (req, res) => {
    const userId = extractAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({
        message: "Authentication required.",
        error: { code: "UNAUTHORIZED", message: "Authentication required." }
      });
    }

    const correlationId = resolveCorrelationId(req);
    const body = req.body || {};

    const abortController = new AbortController();
    let clientDisconnected = false;
    let sseStarted = false;
    let responseCompleted = false;
    let heartbeatTimer = null;

    const clearHeartbeat = () => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const handleDisconnect = () => {
      if (responseCompleted || res.writableEnded) return;
      clientDisconnected = true;
      clearHeartbeat();
      if (!abortController.signal.aborted) {
        abortController.abort(new Error("CLIENT_DISCONNECTED"));
      }
    };

    req.on("aborted", handleDisconnect);
    res.on("close", () => {
      if (!res.writableEnded && !responseCompleted) {
        handleDisconnect();
      } else {
        clearHeartbeat();
      }
    });
    res.on("finish", clearHeartbeat);

    const writeSseEvent = (eventName, payload) => {
      if (clientDisconnected || res.writableEnded || res.destroyed) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const ensureSseStarted = () => {
      if (sseStarted || clientDisconnected || res.headersSent || res.writableEnded) return;
      sseStarted = true;
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof res.flushHeaders === "function") {
        res.flushHeaders();
      }

      heartbeatTimer = setInterval(() => {
        if (clientDisconnected || res.writableEnded || res.destroyed) {
          clearHeartbeat();
          return;
        }
        res.write(": keepalive\n\n");
      }, heartbeatIntervalMs);

      if (typeof heartbeatTimer.unref === "function") {
        heartbeatTimer.unref();
      }
    };

    try {
      const result = await careerChatService.sendMessageTurn(
        {
          userId,
          conversationId: req.params?.conversationId,
          correlationId,
          content: body.content,
          permissions: body.permissions,
          role: body.role,
          messages: body.messages,
          systemPrompt: body.systemPrompt,
          clientUserId: body.userId,
          signal: abortController.signal
        },
        {
          onStart: async (startMeta) => {
            ensureSseStarted();
            writeSseEvent("message_start", {
              conversationId: startMeta.conversationId,
              correlationId: startMeta.correlationId,
              userMessageId: startMeta.userMessageId || null,
              messageId: startMeta.messageId || null,
              isReplay: Boolean(startMeta.isReplay),
              attemptId: startMeta.attemptId,
              usageRequestId: startMeta.usageRequestId,
              contextGrounding: startMeta.contextGrounding || null
            });
          },
          onDelta: async (deltaMeta) => {
            ensureSseStarted();
            writeSseEvent("content_delta", {
              conversationId: deltaMeta.conversationId,
              correlationId: deltaMeta.correlationId,
              chunkIndex: deltaMeta.chunkIndex,
              textDelta: deltaMeta.textDelta
            });
          }
        }
      );

      ensureSseStarted();
      writeSseEvent("message_complete", {
        conversationId: result.conversation.id,
        correlationId,
        assistantMessage: result.assistantMessage,
        finishReason: result.finishReason,
        isReplay: Boolean(result.isReplay),
        contextGrounding: result.contextGrounding || null
      });
      writeSseEvent("done", {
        conversationId: result.conversation.id,
        correlationId,
        status: "completed"
      });

      responseCompleted = true;
      clearHeartbeat();
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      clearHeartbeat();
      const mapped = careerChatService._mapPublicError(err);

      if (!sseStarted && !res.headersSent) {
        if (!clientDisconnected && !res.writableEnded) {
          return sendJsonError(res, mapped, correlationId);
        }
        return undefined;
      }

      if (!clientDisconnected && !res.writableEnded && !res.destroyed) {
        writeSseEvent("error", {
          code: mapped.code,
          message: mapped.message,
          correlationId,
          ...(mapped.retryAfterSeconds ? { retryAfterSeconds: mapped.retryAfterSeconds } : {})
        });
        writeSseEvent("done", {
          conversationId: req.params?.conversationId,
          correlationId,
          status: "error"
        });
        res.end();
      }
    } finally {
      clearHeartbeat();
      req.removeListener("aborted", handleDisconnect);
    }

    return undefined;
  };

  return {
    createConversation,
    listConversations,
    getConversation,
    updateConversationTitle,
    deleteConversation,
    sendMessage
  };
}

module.exports = {
  createCareerChatController,
  DEFAULT_HEARTBEAT_INTERVAL_MS
};
