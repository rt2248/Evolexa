import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  listConversations,
  createConversation,
  getConversation,
  renameConversation,
  deleteConversation,
  streamChatMessage,
  parseSseStream,
  generateCorrelationId,
  isValidUuid,
  CareerChatError,
  CHAT_ERROR_CODES,
  TRANSMISSION_STATUS,
} from "../src/services/careerChatService.js";

function createChunkedStreamResponse(rawChunks, { ok = true, status = 200, headers = {} } = {}) {
  const encoder = new TextEncoder();
  let lockReleased = false;
  let cancelled = false;

  const byteChunks = rawChunks.map((chunk) =>
    chunk instanceof Uint8Array ? chunk : encoder.encode(chunk)
  );

  let idx = 0;
  const reader = {
    async read() {
      if (idx < byteChunks.length) {
        return { value: byteChunks[idx++], done: false };
      }
      return { value: undefined, done: true };
    },
    async cancel() {
      cancelled = true;
    },
    releaseLock() {
      lockReleased = true;
    },
  };

  return {
    response: {
      ok,
      status,
      headers: new Headers(headers),
      body: {
        getReader: () => reader,
      },
    },
    getReaderState: () => ({ lockReleased, cancelled }),
  };
}

describe("Phase 1.11 — U4: careerChatService & SSE Parser Unit Suite", () => {
  let originalFetch;
  let originalLocalStorage;
  let mockStorage = {};

  const convId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    mockStorage = { token: "jwt-test-token-u4" };
    originalLocalStorage = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (k) => mockStorage[k] ?? null,
      setItem: (k, v) => {
        mockStorage[k] = String(v);
      },
      removeItem: (k) => {
        delete mockStorage[k];
      },
    };
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalLocalStorage;
  });

  it("1. lists conversations with pagination parameters and hasMore", async () => {
    let calledUrl = null;
    globalThis.fetch = async (url, opts) => {
      calledUrl = url;
      assert.equal(opts.headers.Authorization, "Bearer jwt-test-token-u4");
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          conversations: [{ id: convId, title: "Interview Prep" }],
          limit: 10,
          offset: 20,
          hasMore: true,
        }),
      };
    };

    const res = await listConversations({ limit: 10, offset: 20 });
    assert.match(calledUrl, /\/api\/career-strategist\/conversations\?limit=10&offset=20$/);
    assert.equal(res.conversations.length, 1);
    assert.equal(res.hasMore, true);
  });

  it("2. creates conversation and validates title length/non-empty", async () => {
    let sentBody = null;
    globalThis.fetch = async (_url, opts) => {
      sentBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 201,
        headers: new Headers(),
        json: async () => ({
          conversation: { id: convId, title: sentBody.title || "New Career Strategy Chat" },
        }),
      };
    };

    const created = await createConversation({ title: "  Backend Strategy  " });
    assert.equal(created.title, "Backend Strategy");
    assert.equal(sentBody.title, "Backend Strategy");

    await assert.rejects(
      () => createConversation({ title: "   " }),
      (err) => err instanceof CareerChatError && err.status === 400
    );
    await assert.rejects(
      () => createConversation({ title: "x".repeat(121) }),
      (err) => err instanceof CareerChatError && err.status === 400
    );
  });

  it("3-4. retrieves conversation history and supports beforeTurnSequence older pagination", async () => {
    const urls = [];
    globalThis.fetch = async (url) => {
      urls.push(url);
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          conversation: { id: convId, title: "Thread" },
          messages: [{ id: "m1", role: "user", turnSequence: 3, content: "Hi" }],
          hasMoreOlder: true,
        }),
      };
    };

    const page1 = await getConversation({ conversationId: convId, limit: 25 });
    assert.equal(page1.hasMoreOlder, true);
    assert.match(urls[0], new RegExp(`${convId}\\?limit=25$`));

    await getConversation({ conversationId: convId, limit: 25, beforeTurnSequence: 3 });
    assert.match(urls[1], new RegExp(`${convId}\\?limit=25&beforeTurnSequence=3$`));

    await assert.rejects(
      () => getConversation({ conversationId: "not-uuid" }),
      (err) => err instanceof CareerChatError && err.status === 400
    );
  });

  it("5. renames and deletes conversations cleanly", async () => {
    const calls = [];
    globalThis.fetch = async (url, opts) => {
      calls.push({ url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null });
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          conversation: { id: convId, title: "Renamed" },
          deleted: true,
          conversationId: convId,
        }),
      };
    };

    const renamed = await renameConversation({ conversationId: convId, title: "Renamed" });
    assert.equal(renamed.title, "Renamed");
    assert.equal(calls[0].method, "PATCH");

    const del = await deleteConversation({ conversationId: convId });
    assert.equal(del.deleted, true);
    assert.equal(calls[1].method, "DELETE");
  });

  it("6. enforces Bearer token presence and clears session on 401", async () => {
    delete mockStorage.token;
    await assert.rejects(
      () => listConversations(),
      (err) => err.status === 401 && err.code === CHAT_ERROR_CODES.AUTHENTICATION_REQUIRED
    );

    mockStorage.token = "expired-token";
    let unauthTriggered = false;
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: async () => ({ message: "Session expired" }),
    });

    await assert.rejects(
      () => listConversations({ onUnauthorized: () => { unauthTriggered = true; } }),
      (err) => err.status === 401
    );
    assert.equal(mockStorage.token, undefined);
    assert.equal(unauthTriggered, true);
  });

  it("7-8. validates outbound chat body privacy, rejects >4000 chars, and preserves canonical UUID correlationId", async () => {
    const generated = generateCorrelationId();
    assert.equal(isValidUuid(generated), true);

    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "   " }),
      (err) => err.status === 400
    );
    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "a".repeat(4001) }),
      (err) => err.status === 400
    );
    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "ok", correlationId: "bad-id" }),
      (err) => err.status === 400
    );

    const corrId = generateCorrelationId();
    let capturedBody = null;
    let capturedHeaders = null;

    globalThis.fetch = async (_url, opts) => {
      capturedHeaders = opts.headers;
      capturedBody = JSON.parse(opts.body);
      const { response } = createChunkedStreamResponse([
        `event: message_start\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId, userMessageId: "u1" })}\n\n`,
        `event: message_complete\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId, assistantMessage: { id: "a1", role: "assistant", status: "completed", content: "Done" }, finishReason: "stop" })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId, status: "completed" })}\n\n`,
      ]);
      return response;
    };

    await streamChatMessage({ conversationId: convId, content: "  Analyze fit  ", correlationId: corrId });
    assert.deepEqual(Object.keys(capturedBody).sort(), ["content", "correlationId"]);
    assert.equal(capturedBody.content, "Analyze fit");
    assert.equal(capturedBody.correlationId, corrId);
    assert.equal(capturedHeaders["X-Correlation-ID"], undefined);
  });

  it("9-15. parseSseStream handles split UTF-8 bytes, split CRLF/CR/LF, multi-events, keepalives, multi-line data, and malformed frames", async () => {
    const encoder = new TextEncoder();
    const multiByteUtf8 = encoder.encode(
      `event: content_delta\r\ndata: {"textDelta":"Café — résumé 日本語 €"}\r\n\r\n`
    );

    // Split right inside multi-byte sequences (bytes 25..31 cut UTF-8 codepoints) and mid-CRLF
    const partA = multiByteUtf8.slice(0, 27);
    const partB = multiByteUtf8.slice(27, multiByteUtf8.length - 3); // ends right at '\r' before '\n\r\n'
    const partC = multiByteUtf8.slice(multiByteUtf8.length - 3);

    const multiEventsChunk = encoder.encode(
      `: keepalive\n\n` +
        `event: content_delta\n` +
        `data: {"textDelta":\n` +
        `data: " line2"}\n\n` +
        `event: content_delta\r` +
        `data: {"textDelta":" cr-only"}\r\r` +
        `event: error\ndata: {bad-json\n\n` +
        `event: done\ndata: {"status":"completed"}\n\n`
    );

    const { response, getReaderState } = createChunkedStreamResponse([
      partA,
      partB,
      partC,
      multiEventsChunk,
    ]);

    const received = [];
    const malformed = [];
    const reader = response.body.getReader();
    const stats = await parseSseStream(reader, {
      onEvent: (evt) => received.push(evt),
      onMalformedEvent: (bad) => malformed.push(bad),
    });

    assert.equal(getReaderState().lockReleased, true);
    assert.equal(stats.commentCount, 1);
    assert.equal(malformed.length, 1);
    assert.deepEqual(
      received.map((e) => e.event),
      ["content_delta", "content_delta", "content_delta", "done"]
    );
    assert.equal(received[0].data.textDelta, "Café — résumé 日本語 €");
    assert.equal(received[1].data.textDelta, " line2");
    assert.equal(received[2].data.textDelta, " cr-only");
  });

  it("16-19. handles message_complete without done, premature EOF, pre-stream JSON errors, and post-header SSE error events", async () => {
    const corrId = generateCorrelationId();

    // Case A: message_complete arrives, TCP closes before `done` -> still succeeds cleanly!
    globalThis.fetch = async () =>
      createChunkedStreamResponse([
        `event: message_start\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId })}\n\n`,
        `event: content_delta\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId, chunkIndex: 0, textDelta: "Hi" })}\n\n`,
        `event: message_complete\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId, assistantMessage: { id: "a1", role: "assistant", status: "completed", content: "Hi" }, finishReason: "stop" })}\n\n`,
      ]).response;

    const completeWithoutDone = await streamChatMessage({
      conversationId: convId,
      content: "Test",
      correlationId: corrId,
    });
    assert.equal(completeWithoutDone.assistantMessage.content, "Hi");
    assert.equal(completeWithoutDone.sawDone, false);

    // Case B: premature EOF after content_delta without message_complete -> isPrematureEof=true
    globalThis.fetch = async () =>
      createChunkedStreamResponse([
        `event: message_start\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId })}\n\n`,
        `event: content_delta\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId, chunkIndex: 0, textDelta: "Half" })}\n\n`,
      ]).response;

    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "Drop", correlationId: corrId }),
      (err) => err instanceof CareerChatError && err.isPrematureEof === true && err.isPreStream === false
    );

    // Case C: pre-stream 409 JSON error
    globalThis.fetch = async () => ({
      ok: false,
      status: 409,
      headers: new Headers(),
      json: async () => ({
        correlationId: corrId,
        error: { code: "AI_CHAT_TURN_IN_PROGRESS", message: "Turn active" },
      }),
    });

    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "Concurrent", correlationId: corrId }),
      (err) => err.isPreStream === true && err.status === 409 && err.code === "AI_CHAT_TURN_IN_PROGRESS"
    );

    // Case D: post-header SSE `error` event -> isPreStream=false
    globalThis.fetch = async () =>
      createChunkedStreamResponse([
        `event: message_start\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId })}\n\n`,
        `event: error\ndata: ${JSON.stringify({ code: "AI_RATE_LIMITED", message: "Limit hit", retryAfterSeconds: 30, correlationId: corrId })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ conversationId: convId, correlationId: corrId, status: "error" })}\n\n`,
      ]).response;

    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "Error SSE", correlationId: corrId }),
      (err) =>
        err.isPreStream === false &&
        err.code === "AI_RATE_LIMITED" &&
        err.retryAfterSeconds === 30 &&
        err.correlationId === corrId
    );
  });

  it("20. R2 Failure Classification: separates definitely-not-transmitted pre-invocation errors from uncertain post-invocation pre-header rejections", async () => {
    const corrId = generateCorrelationId();
    let fetchCalls = 0;

    // Case A1: Already-aborted signal BEFORE fetch() -> definitely_not_transmitted, fetch not called
    const preAborted = new AbortController();
    preAborted.abort();
    globalThis.fetch = async () => {
      fetchCalls++;
      return {};
    };
    await assert.rejects(
      () =>
        streamChatMessage({
          conversationId: convId,
          content: "Pre-aborted",
          correlationId: corrId,
          signal: preAborted.signal,
        }),
      (err) =>
        err instanceof CareerChatError &&
        err.transmissionStatus === TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED &&
        err.isPreStream === true &&
        err.isUncertainTransport === false &&
        err.isAborted === true
    );
    assert.equal(fetchCalls, 0);

    // Case A2: Missing token -> definitely_not_transmitted
    const savedToken = mockStorage.token;
    delete mockStorage.token;
    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "No JWT", correlationId: corrId }),
      (err) =>
        err.transmissionStatus === TRANSMISSION_STATUS.DEFINITELY_NOT_TRANSMITTED &&
        err.isPreStream === true &&
        err.isUncertainTransport === false
    );
    mockStorage.token = savedToken;

    // Case B: Documented pre-stream HTTP JSON rejection -> http_rejected
    globalThis.fetch = async () => ({
      ok: false,
      status: 429,
      headers: new Headers({ "retry-after": "20" }),
      json: async () => ({
        correlationId: corrId,
        error: { code: "AI_ADMISSION_USER_RATE_LIMIT", message: "Slow down", retryAfterSeconds: 20 },
      }),
    });
    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "HTTP 429", correlationId: corrId }),
      (err) =>
        err.transmissionStatus === TRANSMISSION_STATUS.HTTP_REJECTED &&
        err.isPreStream === true &&
        err.isUncertainTransport === false &&
        err.status === 429 &&
        err.correlationId === corrId
    );

    // Case C1: fetch() rejects with network/reset BEFORE headers -> UNCERTAIN transport!
    globalThis.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(
      () => streamChatMessage({ conversationId: convId, content: "Network drop", correlationId: corrId }),
      (err) =>
        err.transmissionStatus === TRANSMISSION_STATUS.UNCERTAIN &&
        err.isPreStream === false &&
        err.isUncertainTransport === true &&
        err.code === CHAT_ERROR_CODES.NETWORK_ERROR &&
        err.correlationId === corrId
    );

    // Case C2: Abort AFTER fetch() invocation before headers -> UNCERTAIN transport!
    const inFlightAc = new AbortController();
    globalThis.fetch = async (_url, _opts) => {
      inFlightAc.abort();
      const abortErr = new Error("The operation was aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    };
    await assert.rejects(
      () =>
        streamChatMessage({
          conversationId: convId,
          content: "Abort after fetch",
          correlationId: corrId,
          signal: inFlightAc.signal,
        }),
      (err) =>
        err.transmissionStatus === TRANSMISSION_STATUS.UNCERTAIN &&
        err.isPreStream === false &&
        err.isUncertainTransport === true &&
        err.isAborted === true &&
        err.correlationId === corrId
    );
  });

  it("21. U7 does not clear user JWT session on upstream AI_AUTHENTICATION_ERROR 401", async () => {
    const convId = "11111111-1111-4111-8111-111111111111";
    const corrId = "22222222-2222-4222-8222-222222222222";
    let unauthorizedCalls = 0;

    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: async () => ({
        message: "AI provider authentication failed. Please verify API configuration.",
        error: {
          code: "AI_AUTHENTICATION_ERROR",
          message: "AI provider authentication failed. Please verify API configuration.",
        },
      }),
    });

    await assert.rejects(
      () =>
        streamChatMessage({
          conversationId: convId,
          content: "Hello with missing server key",
          correlationId: corrId,
          onUnauthorized: () => {
            unauthorizedCalls += 1;
          },
        }),
      (err) => err.code === "AI_AUTHENTICATION_ERROR" && err.status === 401
    );
    assert.equal(unauthorizedCalls, 0);
    assert.equal(mockStorage.token, "jwt-test-token-u4");
  });
});
