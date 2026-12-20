import { getApiUrl } from "../utils/config.js";

const CHAT_BASE_URL = getApiUrl("/api/career-strategist/conversations");

export const MAX_CHAT_PROMPT_LENGTH = 4000;
export const MAX_CONVERSATION_TITLE_LENGTH = 120;
export const CHAT_DEFAULT_LIST_LIMIT = 20;
export const CHAT_DEFAULT_MESSAGES_LIMIT = 50;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CHAT_ERROR_CODES = Object.freeze({
  INVALID_REQUEST: "AI_CHAT_INVALID_REQUEST",
  AUTHENTICATION_REQUIRED: "UNAUTHORIZED",
  CONVERSATION_NOT_FOUND: "AI_CHAT_CONVERSATION_NOT_FOUND",
  TURN_IN_PROGRESS: "AI_CHAT_TURN_IN_PROGRESS",
  CORRELATION_CONFLICT: "AI_CHAT_CORRELATION_CONFLICT",
  REPLAY_CONFLICT: "AI_CHAT_REPLAY_CONFLICT",
  ATTEMPT_QUARANTINED: "AI_CHAT_ATTEMPT_QUARANTINED",
  CONCURRENCY_LIMIT: "AI_ADMISSION_CONCURRENCY_LIMIT",
  RATE_LIMITED: "AI_RATE_LIMIT_EXCEEDED",
  USER_RATE_LIMITED: "AI_ADMISSION_USER_RATE_LIMIT",
  GLOBAL_RATE_LIMITED: "AI_ADMISSION_GLOBAL_RATE_LIMIT",
  CONTEXT_WINDOW_EXCEEDED: "AI_CONTEXT_WINDOW_EXCEEDED",
  CONTEXT_DATA_UNAVAILABLE: "AI_CONTEXT_DATA_UNAVAILABLE",
  SERVER_SHUTTING_DOWN: "AI_SERVER_SHUTTING_DOWN",
  STREAM_ABORTED: "AI_REQUEST_CANCELLED",
  PREMATURE_EOF: "AI_CHAT_PREMATURE_EOF",
  MALFORMED_EVENT: "AI_CHAT_MALFORMED_SSE_EVENT",
  NETWORK_ERROR: "AI_NETWORK_ERROR",
  UNKNOWN_ERROR: "AI_CHAT_ERROR",
});

const SUPPORTED_SSE_EVENTS = Object.freeze(
  new Set(["message_start", "content_delta", "message_complete", "error", "done"])
);

export const TRANSMISSION_STATUS = Object.freeze({
  DEFINITELY_NOT_TRANSMITTED: "definitely_not_transmitted",
  HTTP_REJECTED: "http_rejected",
  UNCERTAIN: "uncertain",
  TERMINAL_SSE_ERROR: "terminal_sse_error",
});

export class CareerChatError extends Error {
  constructor(
    message,
    {
      code = CHAT_ERROR_CODES.UNKNOWN_ERROR,
      status = 0,
      retryAfterSeconds = null,
      correlationId = null,
      isPreStream = false,
      isAborted = false,
      isPrematureEof = false,
      isUncertainTransport = false,
      transmissionStatus = null,
    } = {}
  ) {
    super(message);
    this.name = "CareerChatError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.correlationId = correlationId;
    this.isPreStream = Boolean(isPreStream);
    this.isAborted = Boolean(isAborted);
    this.isPrematureEof = Boolean(isPrematureEof);
    this.isUncertainTransport = Boolean(isUncertainTransport);
    this.transmissionStatus =
      transmissionStatus ||
      (this.isUncertainTransport || this.isPrematureEof
        ? TRANSMISSION_STATUS.UNCERTAIN
        : this.isPreStream
          ? TRANSMISSION_STATUS.HTTP_REJECTED
          : TRANSMISSION_STATUS.TERMINAL_SSE_ERROR);
  }
}

export function isValidUuid(value) {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

/**
 * Generates an RFC 4122 v4 UUID using Web Crypto APIs (without Math.random fallback).
 * @returns {string}
 */
export function generateCorrelationId() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID().toLowerCase();
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }
  throw new CareerChatError("Secure cryptographic UUID generator is unavailable in this environment.", {
    code: CHAT_ERROR_CODES.UNKNOWN_ERROR,
    status: 0,
    isPreStream: true,
  });
}

function getAuthTokenOrThrow() {
  let token = null;
  try {
    token = globalThis.localStorage?.getItem("token") ?? null;
  } catch {
    token = null;
  }
  if (!token || typeof token !== "string" || token.trim().length === 0) {
    throw new CareerChatError("Authentication required. Please sign in again.", {
      code: CHAT_ERROR_CODES.AUTHENTICATION_REQUIRED,
      status: 401,
      isPreStream: true,
      transmissionStatus: TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED,
    });
  }
  return token.trim();
}

export function clearAuthSessionOnUnauthorized(onUnauthorized) {
  try {
    const storage = globalThis.localStorage;
    if (storage) {
      const keysToRemove = [];
      for (let i = 0; i < (storage.length || 0); i++) {
        const key = typeof storage.key === "function" ? storage.key(i) : null;
        if (key && key.startsWith("evolexa:")) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        storage.removeItem(key);
      }
      storage.removeItem("token");
    }
  } catch {
    // Ignore storage cleanup errors in restricted environments
  }
  if (typeof onUnauthorized === "function") {
    onUnauthorized();
  }
}

function parseRetryAfterHeader(headers) {
  if (!headers || typeof headers.get !== "function") return null;
  const raw = headers.get("retry-after") || headers.get("Retry-After");
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.ceil(num) : null;
}

function normalizeErrorPayload(status, data, fallbackRetryAfter = null, fallbackCorrelationId = null) {
  const safeData = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const errObj = safeData.error && typeof safeData.error === "object" && !Array.isArray(safeData.error)
    ? safeData.error
    : null;

  const code =
    (typeof errObj?.code === "string" && errObj.code.trim()) ||
    (status === 401
      ? CHAT_ERROR_CODES.AUTHENTICATION_REQUIRED
      : status === 404
        ? CHAT_ERROR_CODES.CONVERSATION_NOT_FOUND
        : status === 429
          ? CHAT_ERROR_CODES.RATE_LIMITED
          : status === 499
            ? CHAT_ERROR_CODES.STREAM_ABORTED
            : status === 400
              ? CHAT_ERROR_CODES.INVALID_REQUEST
              : CHAT_ERROR_CODES.UNKNOWN_ERROR);

  const message =
    (typeof errObj?.message === "string" && errObj.message.trim()) ||
    (typeof safeData.message === "string" && safeData.message.trim()) ||
    "The career advisor request could not be completed.";

  const retryAfterSeconds =
    (typeof errObj?.retryAfterSeconds === "number" && errObj.retryAfterSeconds > 0
      ? Math.ceil(errObj.retryAfterSeconds)
      : null) ?? fallbackRetryAfter;

  const correlationId =
    (typeof safeData.correlationId === "string" && safeData.correlationId.trim()) ||
    (typeof errObj?.correlationId === "string" && errObj.correlationId.trim()) ||
    fallbackCorrelationId ||
    null;

  return new CareerChatError(message, {
    code,
    status,
    retryAfterSeconds,
    correlationId,
    isPreStream: true,
    isAborted: status === 499 || code === CHAT_ERROR_CODES.STREAM_ABORTED,
    isUncertainTransport: false,
    transmissionStatus: TRANSMISSION_STATUS.HTTP_REJECTED,
  });
}

async function requestJson(url, { method = "GET", body, signal, onUnauthorized } = {}) {
  const token = getAuthTokenOrThrow();
  const headers = {
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError" || signal?.aborted) {
      throw new CareerChatError("Request was cancelled.", {
        code: CHAT_ERROR_CODES.STREAM_ABORTED,
        status: 499,
        isPreStream: true,
        isAborted: true,
      });
    }
    throw new CareerChatError("Unable to reach the Career Strategist service.", {
      code: CHAT_ERROR_CODES.NETWORK_ERROR,
      status: 0,
      isPreStream: true,
    });
  }

  let parsed = null;
  try {
    parsed = typeof response.json === "function" ? await response.json() : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const retryAfter = parseRetryAfterHeader(response.headers);
    const normalizedError = normalizeErrorPayload(response.status, parsed, retryAfter);
    if (
      response.status === 401 &&
      normalizedError.code !== "AI_AUTHENTICATION_ERROR" &&
      normalizedError.code !== "AUTHENTICATION_ERROR"
    ) {
      clearAuthSessionOnUnauthorized(onUnauthorized);
    }
    throw normalizedError;
  }

  return parsed || {};
}

export async function listConversations({
  limit = CHAT_DEFAULT_LIST_LIMIT,
  offset = 0,
  signal,
  onUnauthorized,
} = {}) {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(Number(limit) || CHAT_DEFAULT_LIST_LIMIT)));
  const safeOffset = Math.max(0, Math.trunc(Number(offset) || 0));
  const query = `?limit=${safeLimit}&offset=${safeOffset}`;
  const data = await requestJson(`${CHAT_BASE_URL}${query}`, { signal, onUnauthorized });

  return {
    conversations: Array.isArray(data.conversations) ? data.conversations : [],
    limit: typeof data.limit === "number" ? data.limit : safeLimit,
    offset: typeof data.offset === "number" ? data.offset : safeOffset,
    hasMore: Boolean(data.hasMore),
  };
}

export async function createConversation({ title = null, signal, onUnauthorized } = {}) {
  let payload = {};
  if (title !== null && title !== undefined) {
    if (typeof title !== "string" || title.trim().length === 0) {
      throw new CareerChatError("Conversation title cannot be empty.", {
        code: CHAT_ERROR_CODES.INVALID_REQUEST,
        status: 400,
        isPreStream: true,
      });
    }
    const trimmed = title.trim();
    if (trimmed.length > MAX_CONVERSATION_TITLE_LENGTH) {
      throw new CareerChatError(
        `Conversation title must not exceed ${MAX_CONVERSATION_TITLE_LENGTH} characters.`,
        { code: CHAT_ERROR_CODES.INVALID_REQUEST, status: 400, isPreStream: true }
      );
    }
    payload = { title: trimmed };
  }

  const data = await requestJson(CHAT_BASE_URL, {
    method: "POST",
    body: payload,
    signal,
    onUnauthorized,
  });
  return data.conversation;
}

export async function getConversation({
  conversationId,
  limit = CHAT_DEFAULT_MESSAGES_LIMIT,
  beforeTurnSequence = null,
  signal,
  onUnauthorized,
} = {}) {
  if (!isValidUuid(conversationId)) {
    throw new CareerChatError("Invalid conversation identifier.", {
      code: CHAT_ERROR_CODES.INVALID_REQUEST,
      status: 400,
      isPreStream: true,
    });
  }

  const safeLimit = Math.max(1, Math.min(200, Math.trunc(Number(limit) || CHAT_DEFAULT_MESSAGES_LIMIT)));
  const params = new URLSearchParams({ limit: String(safeLimit) });
  if (beforeTurnSequence !== null && beforeTurnSequence !== undefined) {
    const parsedSeq = Math.trunc(Number(beforeTurnSequence));
    if (Number.isFinite(parsedSeq) && parsedSeq >= 1) {
      params.set("beforeTurnSequence", String(parsedSeq));
    }
  }

  const data = await requestJson(`${CHAT_BASE_URL}/${conversationId.trim()}?${params.toString()}`, {
    signal,
    onUnauthorized,
  });

  return {
    conversation: data.conversation || null,
    messages: Array.isArray(data.messages) ? data.messages : [],
    hasMoreOlder: Boolean(data.hasMoreOlder),
  };
}

export async function renameConversation({ conversationId, title, signal, onUnauthorized } = {}) {
  if (!isValidUuid(conversationId)) {
    throw new CareerChatError("Invalid conversation identifier.", {
      code: CHAT_ERROR_CODES.INVALID_REQUEST,
      status: 400,
      isPreStream: true,
    });
  }
  if (typeof title !== "string" || title.trim().length === 0) {
    throw new CareerChatError("Conversation title cannot be empty.", {
      code: CHAT_ERROR_CODES.INVALID_REQUEST,
      status: 400,
      isPreStream: true,
    });
  }
  const trimmed = title.trim();
  if (trimmed.length > MAX_CONVERSATION_TITLE_LENGTH) {
    throw new CareerChatError(
      `Conversation title must not exceed ${MAX_CONVERSATION_TITLE_LENGTH} characters.`,
      { code: CHAT_ERROR_CODES.INVALID_REQUEST, status: 400, isPreStream: true }
    );
  }

  const data = await requestJson(`${CHAT_BASE_URL}/${conversationId.trim()}`, {
    method: "PATCH",
    body: { title: trimmed },
    signal,
    onUnauthorized,
  });
  return data.conversation;
}

export async function deleteConversation({ conversationId, signal, onUnauthorized } = {}) {
  if (!isValidUuid(conversationId)) {
    throw new CareerChatError("Invalid conversation identifier.", {
      code: CHAT_ERROR_CODES.INVALID_REQUEST,
      status: 400,
      isPreStream: true,
    });
  }

  const data = await requestJson(`${CHAT_BASE_URL}/${conversationId.trim()}`, {
    method: "DELETE",
    signal,
    onUnauthorized,
  });
  return {
    deleted: Boolean(data.deleted),
    conversationId: data.conversationId || conversationId.trim(),
  };
}

/**
 * Normalizes CR / LF / CRLF line endings incrementally without corrupting `\r\n` split across chunk boundaries.
 * @private
 */
function normalizeChunkLineEndings(chunkText, prevTrailingCr) {
  let text = chunkText;
  if (prevTrailingCr && text.startsWith("\n")) {
    text = text.slice(1);
  }
  let nextTrailingCr = false;
  if (text.endsWith("\r")) {
    nextTrailingCr = true;
    text = text.slice(0, -1);
  }
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n") + (nextTrailingCr ? "\n" : "");
  return { normalized, nextTrailingCr };
}

/**
 * Parses a single raw SSE frame block separated by blank lines (`\n\n`).
 * Supports comments (`:`), multi-line `data:`, optional single space after `:`, and JSON payload decoding.
 * @private
 */
function parseSseFrame(rawBlock) {
  if (!rawBlock || rawBlock.trim().length === 0) return null;

  const lines = rawBlock.split("\n");
  let eventName = null;
  const dataLines = [];
  let hasFieldLine = false;

  for (const line of lines) {
    if (line === "" || line.startsWith(":")) {
      continue;
    }
    hasFieldLine = true;
    const colonIdx = line.indexOf(":");
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }

    if (field === "event") {
      eventName = value;
    } else if (field === "data") {
      dataLines.push(value);
    }
  }

  if (!hasFieldLine) {
    return { type: "comment" };
  }

  if (dataLines.length === 0) {
    return { type: "malformed", event: eventName || "message", reason: "MISSING_DATA" };
  }

  const rawData = dataLines.join("\n");
  try {
    const parsedData = JSON.parse(rawData);
    return {
      type: "event",
      event: eventName || "message",
      data: parsedData,
    };
  } catch (err) {
    return {
      type: "malformed",
      event: eventName || "message",
      rawData,
      error: err,
    };
  }
}

/**
 * Validates event structure against the U3 backend contract so malformed frames do not corrupt state.
 * @private
 */
function isValidU3EventPayload(eventName, data) {
  if (!SUPPORTED_SSE_EVENTS.has(eventName)) return false;
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;

  if (eventName === "content_delta") {
    return typeof data.textDelta === "string";
  }
  if (eventName === "message_complete") {
    return Boolean(data.assistantMessage && typeof data.assistantMessage === "object");
  }
  return true;
}

/**
 * Incrementally decodes and frames an authenticated Server-Sent Events stream from a WHATWG reader.
 * Handles split UTF-8 bytes, split CRLF delimiters, multiple events per chunk, comments, and cleanup.
 *
 * @param {ReadableStreamDefaultReader<Uint8Array>} reader
 * @param {Object} [options]
 * @param {AbortSignal} [options.signal]
 * @param {Function} [options.onEvent] - Invoked synchronously per valid parsed event `{ event, data }`
 * @param {Function} [options.onMalformedEvent] - Invoked safely if a frame has invalid JSON or unexpected structure
 * @returns {Promise<{ eventCount: number, commentCount: number, malformedCount: number }>}
 */
export async function parseSseStream(reader, { signal, onEvent, onMalformedEvent } = {}) {
  if (!reader || typeof reader.read !== "function") {
    throw new TypeError("parseSseStream requires a valid ReadableStreamDefaultReader.");
  }

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let trailingCr = false;
  let eventCount = 0;
  let commentCount = 0;
  let malformedCount = 0;

  const dispatchFrame = (rawFrame) => {
    const parsed = parseSseFrame(rawFrame);
    if (!parsed) return;
    if (parsed.type === "comment") {
      commentCount += 1;
      return;
    }
    if (parsed.type === "malformed") {
      malformedCount += 1;
      onMalformedEvent?.(parsed);
      return;
    }
    if (!isValidU3EventPayload(parsed.event, parsed.data)) {
      malformedCount += 1;
      onMalformedEvent?.({ type: "malformed", event: parsed.event, data: parsed.data, reason: "INVALID_CONTRACT" });
      return;
    }
    eventCount += 1;
    onEvent?.({ event: parsed.event, data: parsed.data });
  };

  try {
    while (true) {
      if (signal?.aborted) {
        break;
      }

      const { value, done } = await reader.read();

      if (done) {
        const flushed = decoder.decode();
        if (flushed) {
          const { normalized, nextTrailingCr } = normalizeChunkLineEndings(flushed, trailingCr);
          trailingCr = nextTrailingCr;
          buffer += normalized;
        }
        break;
      }

      if (value && value.byteLength > 0) {
        const decodedText = decoder.decode(value, { stream: true });
        if (decodedText) {
          const { normalized, nextTrailingCr } = normalizeChunkLineEndings(decodedText, trailingCr);
          trailingCr = nextTrailingCr;
          buffer += normalized;

          let delimiterIndex = buffer.indexOf("\n\n");
          while (delimiterIndex !== -1) {
            const rawFrame = buffer.slice(0, delimiterIndex);
            buffer = buffer.slice(delimiterIndex + 2);
            dispatchFrame(rawFrame);
            delimiterIndex = buffer.indexOf("\n\n");
          }
        }
      }
    }

    // Drain any complete buffered frames remaining after EOF
    if (!signal?.aborted && buffer.length > 0) {
      let delimiterIndex = buffer.indexOf("\n\n");
      while (delimiterIndex !== -1) {
        const rawFrame = buffer.slice(0, delimiterIndex);
        buffer = buffer.slice(delimiterIndex + 2);
        dispatchFrame(rawFrame);
        delimiterIndex = buffer.indexOf("\n\n");
      }

      // If final block reached EOF without a second trailing newline, dispatch only if complete field block
      if (buffer.trim().length > 0) {
        dispatchFrame(buffer);
        buffer = "";
      }
    }
  } finally {
    if (signal?.aborted && typeof reader.cancel === "function") {
      try {
        await reader.cancel().catch(() => {});
      } catch {
        // Ignore reader cancel errors during abort teardown
      }
    }
    if (typeof reader.releaseLock === "function") {
      try {
        reader.releaseLock();
      } catch {
        // Ignore if already unlocked
      }
    }
  }

  return { eventCount, commentCount, malformedCount };
}

/**
 * Validates and submits a conversational turn via authenticated POST + SSE stream.
 * Never transmits userId, permissions, system prompts, or assistant/system roles.
 *
 * @param {Object} params
 * @param {string} params.conversationId
 * @param {string} params.content
 * @param {string} [params.correlationId] - Canonical turn UUID (generated once by caller for retries/replays)
 * @param {AbortSignal} [params.signal]
 * @param {Function} [params.onStart]
 * @param {Function} [params.onDelta]
 * @param {Function} [params.onComplete]
 * @param {Function} [params.onSseError]
 * @param {Function} [params.onDone]
 * @param {Function} [params.onUnauthorized]
 * @returns {Promise<{ assistantMessage: Object, finishReason: string|null, isReplay: boolean, correlationId: string, sawDone: boolean }>}
 */
export async function streamChatMessage({
  conversationId,
  content,
  correlationId,
  signal,
  onStart,
  onDelta,
  onComplete,
  onSseError,
  onDone,
  onUnauthorized,
} = {}) {
  const token = getAuthTokenOrThrow();

  if (!isValidUuid(conversationId)) {
    throw new CareerChatError("Invalid conversation identifier.", {
      code: CHAT_ERROR_CODES.INVALID_REQUEST,
      status: 400,
      isPreStream: true,
      transmissionStatus: TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED,
    });
  }

  if (typeof content !== "string" || content.trim().length === 0) {
    throw new CareerChatError("Message content cannot be empty.", {
      code: CHAT_ERROR_CODES.INVALID_REQUEST,
      status: 400,
      isPreStream: true,
      transmissionStatus: TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED,
    });
  }

  const trimmedContent = content.trim();
  if (trimmedContent.length > MAX_CHAT_PROMPT_LENGTH) {
    throw new CareerChatError(`Message must not exceed ${MAX_CHAT_PROMPT_LENGTH} characters.`, {
      code: CHAT_ERROR_CODES.INVALID_REQUEST,
      status: 400,
      isPreStream: true,
      transmissionStatus: TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED,
    });
  }

  let effectiveCorrelationId;
  if (correlationId !== undefined && correlationId !== null) {
    if (!isValidUuid(correlationId)) {
      throw new CareerChatError("Correlation ID must be a valid UUID.", {
        code: CHAT_ERROR_CODES.INVALID_REQUEST,
        status: 400,
        isPreStream: true,
        transmissionStatus: TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED,
      });
    }
    effectiveCorrelationId = correlationId.trim().toLowerCase();
  } else {
    effectiveCorrelationId = generateCorrelationId();
  }

  // Aborted BEFORE invoking fetch() -> definitely not transmitted.
  if (signal?.aborted) {
    throw new CareerChatError("Request was cancelled before submission.", {
      code: CHAT_ERROR_CODES.STREAM_ABORTED,
      status: 499,
      correlationId: effectiveCorrelationId,
      isPreStream: true,
      isAborted: true,
      isUncertainTransport: false,
      transmissionStatus: TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED,
    });
  }

  let response;
  try {
    response = await fetch(`${CHAT_BASE_URL}/${conversationId.trim()}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        content: trimmedContent,
        correlationId: effectiveCorrelationId,
      }),
      signal,
    });
  } catch (err) {
    // fetch() rejected AFTER invocation before response headers arrived:
    // server may have prepared or dispatched the attempt, so transport outcome is UNCERTAIN.
    if (err?.name === "AbortError" || signal?.aborted) {
      throw new CareerChatError(
        "Request was cancelled after submission; checking saved conversation state.",
        {
          code: CHAT_ERROR_CODES.STREAM_ABORTED,
          status: 499,
          correlationId: effectiveCorrelationId,
          isPreStream: false,
          isAborted: true,
          isUncertainTransport: true,
          transmissionStatus: TRANSMISSION_STATUS.UNCERTAIN,
        }
      );
    }
    throw new CareerChatError(
      "Connection interrupted before server response headers arrived; checking saved state.",
      {
        code: CHAT_ERROR_CODES.NETWORK_ERROR,
        status: 0,
        correlationId: effectiveCorrelationId,
        isPreStream: false,
        isUncertainTransport: true,
        transmissionStatus: TRANSMISSION_STATUS.UNCERTAIN,
      }
    );
  }

  if (!response.ok) {
    let errorData = null;
    try {
      errorData = typeof response.json === "function" ? await response.json() : null;
    } catch {
      errorData = null;
    }
    const retryAfter = parseRetryAfterHeader(response.headers);
    const normalizedError = normalizeErrorPayload(response.status, errorData, retryAfter, effectiveCorrelationId);
    // Do not wipe the user's Evolexa session when the server's upstream AI provider key fails auth (HTTP 401 AI_AUTHENTICATION_ERROR).
    if (
      response.status === 401 &&
      normalizedError.code !== "AI_AUTHENTICATION_ERROR" &&
      normalizedError.code !== "AUTHENTICATION_ERROR"
    ) {
      clearAuthSessionOnUnauthorized(onUnauthorized);
    }
    throw normalizedError;
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    throw new CareerChatError("Streaming response body is unavailable.", {
      code: CHAT_ERROR_CODES.PREMATURE_EOF,
      status: 0,
      correlationId: effectiveCorrelationId,
      isPreStream: false,
      isPrematureEof: true,
      isUncertainTransport: true,
      transmissionStatus: TRANSMISSION_STATUS.UNCERTAIN,
    });
  }

  let sawStart = false;
  let completedPayload = null;
  let sseErrorPayload = null;
  let sawDone = false;

  const reader = response.body.getReader();

  try {
    await parseSseStream(reader, {
      signal,
      onEvent: ({ event, data }) => {
        if (event === "message_start") {
          sawStart = true;
          onStart?.(data);
        } else if (event === "content_delta") {
          onDelta?.(data);
        } else if (event === "message_complete") {
          completedPayload = data;
          onComplete?.(data);
        } else if (event === "error") {
          sseErrorPayload = data;
          onSseError?.(data);
        } else if (event === "done") {
          sawDone = true;
          onDone?.(data);
        }
      },
      onMalformedEvent: () => {
        // Malformed frames are ignored safely without treating partial stream as complete
      },
    });
  } catch (err) {
    if (err?.name === "AbortError" || signal?.aborted) {
      throw new CareerChatError("Stream was stopped before completion.", {
        code: CHAT_ERROR_CODES.STREAM_ABORTED,
        status: 499,
        correlationId: effectiveCorrelationId,
        isPreStream: false,
        isAborted: true,
        isUncertainTransport: true,
        transmissionStatus: TRANSMISSION_STATUS.UNCERTAIN,
      });
    }
    if (completedPayload) {
      return {
        assistantMessage: completedPayload.assistantMessage,
        finishReason: completedPayload.finishReason || "stop",
        isReplay: Boolean(completedPayload.isReplay),
        correlationId: effectiveCorrelationId,
        contextGrounding: completedPayload.contextGrounding || null,
        sawDone,
      };
    }
    throw new CareerChatError(
      sawStart
        ? "Connection was interrupted while receiving the response."
        : "Stream connection ended unexpectedly.",
      {
        code: CHAT_ERROR_CODES.PREMATURE_EOF,
        status: 0,
        correlationId: effectiveCorrelationId,
        isPreStream: false,
        isPrematureEof: true,
        isUncertainTransport: true,
        transmissionStatus: TRANSMISSION_STATUS.UNCERTAIN,
      }
    );
  }

  if (signal?.aborted) {
    throw new CareerChatError("Stream was stopped before completion.", {
      code: CHAT_ERROR_CODES.STREAM_ABORTED,
      status: 499,
      correlationId: effectiveCorrelationId,
      isPreStream: false,
      isAborted: true,
      isUncertainTransport: true,
      transmissionStatus: TRANSMISSION_STATUS.UNCERTAIN,
    });
  }

  // Authoritative U3 invariant: message_complete guarantees persisted assistant turn + settleSuccess,
  // even if transport closes before trailing `done`.
  if (completedPayload) {
    return {
      assistantMessage: completedPayload.assistantMessage,
      finishReason: completedPayload.finishReason || "stop",
      isReplay: Boolean(completedPayload.isReplay),
      correlationId: effectiveCorrelationId,
      contextGrounding: completedPayload.contextGrounding || null,
      sawDone,
    };
  }

  if (sseErrorPayload) {
    throw new CareerChatError(
      (typeof sseErrorPayload.message === "string" && sseErrorPayload.message.trim()) ||
        "The AI advisor encountered an error completing this response.",
      {
        code: sseErrorPayload.code || CHAT_ERROR_CODES.UNKNOWN_ERROR,
        status: 0,
        retryAfterSeconds:
          typeof sseErrorPayload.retryAfterSeconds === "number"
            ? sseErrorPayload.retryAfterSeconds
            : null,
        correlationId: sseErrorPayload.correlationId || effectiveCorrelationId,
        isPreStream: false,
        isUncertainTransport: false,
        transmissionStatus: TRANSMISSION_STATUS.TERMINAL_SSE_ERROR,
      }
    );
  }

  throw new CareerChatError("Connection closed before the response finished.", {
    code: CHAT_ERROR_CODES.PREMATURE_EOF,
    status: 0,
    correlationId: effectiveCorrelationId,
    isPreStream: false,
    isPrematureEof: true,
    isUncertainTransport: true,
    transmissionStatus: TRANSMISSION_STATUS.UNCERTAIN,
  });
}
