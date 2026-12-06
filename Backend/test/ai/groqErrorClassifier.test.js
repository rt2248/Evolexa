/**
 * @file groqErrorClassifier.test.js
 * @description Comprehensive automated test suite for Unit 8: Provider Error Classifier & Groq Adapter Integration.
 *
 * Phase 1.9-U8-C1 Acceptance Corrections:
 * 1. Full integration between GroqProviderAdapter and Unit 7 StreamTeardownManager.
 * 2. Complete Unit 6 authorization descriptor structural validation (UUIDs, instanceId, attemptState).
 * 3. Evidence-based HTTP 413 classification (context window vs generic payload vs insufficient evidence).
 * 4. Single-transmission invariant under Unit 6 authorization (zero hidden retries).
 * 5. Strict security anti-leakage verification.
 *
 * Execution: Strictly OFFLINE / Mocked HTTP Transport Only.
 * Zero live API calls, zero quota consumed, zero external network traffic.
 */

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  GroqErrorClassifier,
  TRANSPORT_STATUS,
} = require("../../src/services/ai/providers/groq/GroqErrorClassifier");

const {
  GroqProviderAdapter,
  DEFAULT_GROQ_MODEL,
  DEFAULT_GROQ_ENDPOINT,
} = require("../../src/services/ai/providers/groq/GroqProviderAdapter");

const {
  StreamTeardownManager,
  STREAM_LIFECYCLE_STATES,
  TEARDOWN_STATUS,
} = require("../../src/services/ai/StreamTeardownManager");

const {
  AiError,
  AI_ERROR_CODES,
  AiAuthenticationError,
  AiConfigurationError,
  AiContextWindowExceededError,
  AiRateLimitError,
  AiQuotaExhaustedError,
  AiCapacityError,
  AiBadGatewayError,
  AiGatewayTimeoutError,
  AiModelFailureError,
  AiCancellationError,
  AiTimeoutError,
  AiNetworkError,
  AiSchemaValidationError,
  minimizeCareerAssessmentTelemetry,
} = require("../../src/services/ai");

// Helper: standard valid CareerAssessmentRequest fixture processed through minimizer
const createValidAssessmentRequest = (overrides = {}) => {
  const raw = {
    correlationId: "corr-test-123e4567-e89b",
    candidateProfile: {
      headline: "Staff Infrastructure Engineer",
      yearsOfExperience: 10,
      declaredSkills: ["Go", "Kubernetes", "PostgreSQL", "Distributed Systems"],
      targetRoles: ["Principal Architect", "Director of Infrastructure"],
      userNotes: "Focus on distributed database reliability and consensus.",
    },
    pipelineTelemetry: {
      trackedOpportunities: 12,
      submittedApplications: 8,
      savedCount: 4,
      activeInPipeline: 4,
      interviewsInProgress: 2,
      pendingOffers: 1,
      cumulativeOffers: 1,
      cumulativeRejections: 2,
      stageDistribution: [
        { status: "Applied", count: 2 },
        { status: "Interview", count: 2 },
      ],
      staleAlerts: {
        staleCount: 1,
        thresholdDays: 14,
      },
    },
    options: {},
    ...overrides,
  };
  return minimizeCareerAssessmentTelemetry(raw).minimizedRequest;
};

// Helper: standard valid ChatStreamRequest fixture
const createValidChatRequest = (overrides = {}) => ({
  correlationId: "corr-stream-test-uuid-1",
  messages: [
    { role: "system", content: "You are a career strategist." },
    { role: "user", content: "Analyze my distributed systems experience." },
  ],
  options: {},
  ...overrides,
});

// Helper: canonical valid Unit 6 authorization descriptor
const createValidDescriptor = (overrides = {}) => ({
  authorized: true,
  usageRequestId: "a0000000-0000-0000-0000-000000000001",
  attemptId: "b0000000-0000-0000-0000-000000000001",
  attemptSequence: 1,
  attemptState: "dispatched_pending",
  instanceId: "worker-instance-01",
  dispatchAttemptStartedAt: new Date(),
  committedAt: new Date(),
  ...overrides,
});

// Helper: create mock HTTP Response
function createMockResponse({
  status = 200,
  ok = true,
  headers = {},
  bodyText = "",
  bodyStream = null,
}) {
  const headerMap = new Map();
  for (const [k, v] of Object.entries(headers)) {
    headerMap.set(k.toLowerCase(), String(v));
  }

  return {
    status,
    ok,
    headers: {
      get: (k) => headerMap.get(k.toLowerCase()) || null,
      has: (k) => headerMap.has(k.toLowerCase()),
      entries: () => headerMap.entries(),
      forEach: (fn) => headerMap.forEach((v, k) => fn(v, k)),
    },
    text: async () => bodyText,
    json: async () => JSON.parse(bodyText),
    body: bodyStream,
  };
}

// Helper: create WHATWG ReadableStream
function createSyntheticWhatwgStream({
  chunks = [],
  chunkDelayMs = 0,
  onCancel = null,
  errorAfterIndex = null,
} = {}) {
  let cancelCalled = false;
  const stream = new ReadableStream({
    async start(controller) {
      for (let i = 0; i < chunks.length; i++) {
        if (errorAfterIndex !== null && i === errorAfterIndex) {
          controller.error(new Error("Simulated stream read failure"));
          return;
        }
        if (chunkDelayMs > 0) {
          await new Promise((r) => setTimeout(r, chunkDelayMs));
        }
        try {
          controller.enqueue(typeof chunks[i] === "string" ? Buffer.from(chunks[i], "utf8") : chunks[i]);
        } catch (_) {
          break;
        }
      }
      try {
        controller.close();
      } catch (_) {}
    },
    cancel(reason) {
      cancelCalled = true;
      if (typeof onCancel === "function") {
        return onCancel(reason);
      }
      return Promise.resolve();
    },
  });
  stream.isCancelCalled = () => cancelCalled;
  return stream;
}

describe("Phase 1.9 — Unit 8: Provider Error Classifier & Groq Adapter Integration", () => {
  const classifier = new GroqErrorClassifier({
    providerId: "groq",
    modelIdentifier: "openai/gpt-oss-120b",
  });

  // =========================================================================
  // 1. Error Envelope Parsing & Fallback Handling
  // =========================================================================
  describe("1. Structured Error Envelope Parsing", () => {
    it("1.1 parses standard nested OpenAI/Groq JSON error envelope", () => {
      const payload = {
        error: {
          message: "The requested model does not exist or you do not have access.",
          type: "invalid_request_error",
          code: "model_not_found",
          param: "model",
        },
      };

      const result = classifier.parseErrorEnvelope(payload);
      assert.equal(result.message, "The requested model does not exist or you do not have access.");
      assert.equal(result.type, "invalid_request_error");
      assert.equal(result.code, "model_not_found");
      assert.equal(result.param, "model");
    });

    it("1.2 parses flat JSON error envelope", () => {
      const payload = {
        message: "Invalid API Key provided",
        type: "invalid_api_key",
        code: "invalid_api_key",
        param: null,
      };

      const result = classifier.parseErrorEnvelope(payload);
      assert.equal(result.message, "Invalid API Key provided");
      assert.equal(result.type, "invalid_api_key");
      assert.equal(result.code, "invalid_api_key");
    });

    it("1.3 parses stringified JSON error envelope", () => {
      const jsonString = JSON.stringify({
        error: {
          message: "Rate limit reached for model",
          type: "tokens",
          code: "rate_limit_exceeded",
        },
      });

      const result = classifier.parseErrorEnvelope(jsonString);
      assert.equal(result.message, "Rate limit reached for model");
      assert.equal(result.type, "tokens");
      assert.equal(result.code, "rate_limit_exceeded");
    });

    it("1.4 falls back safely to plain text string if JSON is malformed", () => {
      const plainText = "502 Bad Gateway: Upstream connection timeout";
      const result = classifier.parseErrorEnvelope(plainText);
      assert.equal(result.message, plainText);
      assert.equal(result.type, null);
      assert.equal(result.code, null);
    });

    it("1.5 safely handles null, undefined, empty string, and non-object inputs", () => {
      const resNull = classifier.parseErrorEnvelope(null);
      assert.equal(resNull.message, "");
      assert.equal(resNull.type, null);

      const resUndef = classifier.parseErrorEnvelope(undefined);
      assert.equal(resUndef.message, "");

      const resEmpty = classifier.parseErrorEnvelope("");
      assert.equal(resEmpty.message, "");

      const resNumber = classifier.parseErrorEnvelope(500);
      assert.equal(resNumber.message, "500");
    });
  });

  // =========================================================================
  // 2. Comprehensive HTTP Status Code Classification (All 13 Statuses & 413)
  // =========================================================================
  describe("2. Comprehensive HTTP Status Code Classification", () => {
    it("2.1 HTTP 400: maps to AiConfigurationError (INVALID_PARAMETERS) by default", () => {
      const err = classifier.classifyHttpError(400, {
        error: { message: "Invalid temperature: must be between 0 and 2", code: "invalid_param" },
      });
      assert.ok(err instanceof AiConfigurationError);
      assert.equal(err.statusCode, 400);
      assert.equal(err.diagnosticContext.reason, "INVALID_PARAMETERS");
    });

    it("2.2 HTTP 400: maps to AiContextWindowExceededError when code is context_length_exceeded", () => {
      const err = classifier.classifyHttpError(400, {
        error: { message: "Prompt tokens exceed maximum limit", code: "context_length_exceeded" },
      });
      assert.ok(err instanceof AiContextWindowExceededError);
      assert.equal(err.statusCode, 400);
      assert.equal(err.diagnosticContext.reason, "CONTEXT_LENGTH_EXCEEDED");
    });

    it("2.3 HTTP 400: maps to AiContextWindowExceededError when message mentions maximum context length", () => {
      const err = classifier.classifyHttpError(400, "This model's maximum context length is 8192 tokens");
      assert.ok(err instanceof AiContextWindowExceededError);
      assert.equal(err.statusCode, 400);
      assert.equal(err.diagnosticContext.reason, "CONTEXT_LENGTH_EXCEEDED");
    });

    it("2.4 HTTP 401: maps to AiAuthenticationError (AUTHENTICATION_FAILED)", () => {
      const err = classifier.classifyHttpError(401, {
        error: { message: "Invalid API key provided", type: "invalid_request_error" },
      });
      assert.ok(err instanceof AiAuthenticationError);
      assert.equal(err.statusCode, 401);
      assert.equal(err.diagnosticContext.reason, "AUTHENTICATION_FAILED");
    });

    it("2.5 HTTP 403: maps to AiAuthenticationError (ACCOUNT_RESTRICTED)", () => {
      const err = classifier.classifyHttpError(403, {
        error: { message: "Account has been restricted or lacks permissions", type: "forbidden" },
      });
      assert.ok(err instanceof AiAuthenticationError);
      assert.equal(err.statusCode, 403);
      assert.equal(err.diagnosticContext.reason, "ACCOUNT_RESTRICTED");
    });

    it("2.6 HTTP 404: maps to AiConfigurationError (MODEL_OR_ENDPOINT_NOT_FOUND)", () => {
      const err = classifier.classifyHttpError(404, {
        error: { message: "The model 'deprecated-model' does not exist", code: "model_not_found" },
      });
      assert.ok(err instanceof AiConfigurationError);
      assert.equal(err.statusCode, 404);
      assert.equal(err.diagnosticContext.reason, "MODEL_OR_ENDPOINT_NOT_FOUND");
    });

    it("2.7 HTTP 408: maps to AiGatewayTimeoutError (UPSTREAM_REQUEST_TIMEOUT)", () => {
      const err = classifier.classifyHttpError(408, "Request timed out upstream");
      assert.ok(err instanceof AiGatewayTimeoutError);
      assert.equal(err.statusCode, 408);
      assert.equal(err.diagnosticContext.reason, "UPSTREAM_REQUEST_TIMEOUT");
    });

    // Evidence-based HTTP 413 Classification (Section 6)
    it("2.8a HTTP 413: explicit structured context-window error maps to AiContextWindowExceededError", () => {
      const err = classifier.classifyHttpError(413, {
        error: {
          code: "context_length_exceeded",
          message: "Request tokens exceed maximum context capacity for model",
        },
      });
      assert.ok(err instanceof AiContextWindowExceededError);
      assert.equal(err.statusCode, 413);
      assert.equal(err.diagnosticContext.reason, "CONTEXT_CAPACITY_EXCEEDED");
    });

    it("2.8b HTTP 413: generic payload-too-large error maps to AiConfigurationError (PAYLOAD_TOO_LARGE)", () => {
      const err = classifier.classifyHttpError(413, {
        error: {
          message: "Request entity too large: payload size exceeds 25MB HTTP limit",
        },
      });
      assert.ok(err instanceof AiConfigurationError);
      assert.equal(err.statusCode, 413);
      assert.equal(err.diagnosticContext.reason, "PAYLOAD_TOO_LARGE");
    });

    it("2.8c HTTP 413: missing provider error body maps to AiConfigurationError (INSUFFICIENT_EVIDENCE)", () => {
      const err = classifier.classifyHttpError(413, null);
      assert.ok(err instanceof AiConfigurationError);
      assert.ok(!(err instanceof AiContextWindowExceededError));
      assert.equal(err.statusCode, 413);
      assert.equal(err.diagnosticContext.reason, "INSUFFICIENT_EVIDENCE");
    });

    it("2.8d HTTP 413: malformed provider error body maps to AiConfigurationError (INSUFFICIENT_EVIDENCE)", () => {
      const err = classifier.classifyHttpError(413, "<html><head><title>413</title></head><body>error</body></html>");
      assert.ok(err instanceof AiConfigurationError);
      assert.ok(!(err instanceof AiContextWindowExceededError));
      assert.equal(err.statusCode, 413);
      assert.equal(err.diagnosticContext.reason, "INSUFFICIENT_EVIDENCE");
    });

    it("2.9 HTTP 422: maps to AiSchemaValidationError (UNPROCESSABLE_ENTITY)", () => {
      const err = classifier.classifyHttpError(422, {
        error: { message: "JSON schema validation failed for response_format", code: "schema_error" },
      });
      assert.ok(err instanceof AiSchemaValidationError);
      assert.equal(err.statusCode, 422);
      assert.equal(err.diagnosticContext.reason, "UNPROCESSABLE_ENTITY");
    });

    it("2.10 HTTP 429: maps to AiRateLimitError for transient TPM/RPM limits", () => {
      const headers = { "retry-after": "5", "x-ratelimit-reset-tokens": "2.5s" };
      const err = classifier.classifyHttpError(429, "Rate limit reached for requests per minute (rpm)", headers);
      assert.ok(err instanceof AiRateLimitError);
      assert.equal(err.statusCode, 429);
      assert.equal(err.retryAfterMs, 5000);
    });

    it("2.11 HTTP 429: maps to AiQuotaExhaustedError for daily or billing exhaustion", () => {
      const headers = { "retry-after": "86400" };
      const err = classifier.classifyHttpError(429, "Organization daily request limit reached for today", headers);
      assert.ok(err instanceof AiQuotaExhaustedError);
      assert.equal(err.statusCode, 429);
      assert.equal(err.retryAfterMs, 86400000);
    });

    it("2.12 HTTP 500: maps to AiBadGatewayError (PROVIDER_INTERNAL_ERROR)", () => {
      const err = classifier.classifyHttpError(500, "Internal Server Error in Groq inference cluster");
      assert.ok(err instanceof AiBadGatewayError);
      assert.equal(err.statusCode, 500);
      assert.equal(err.diagnosticContext.reason, "PROVIDER_INTERNAL_ERROR");
    });

    it("2.13 HTTP 502: maps to AiBadGatewayError (BAD_GATEWAY)", () => {
      const err = classifier.classifyHttpError(502, "Bad Gateway from Groq proxy edge");
      assert.ok(err instanceof AiBadGatewayError);
      assert.equal(err.statusCode, 502);
      assert.equal(err.diagnosticContext.reason, "BAD_GATEWAY");
    });

    it("2.14 HTTP 503: maps to AiCapacityError (CAPACITY_UNAVAILABLE)", () => {
      const err = classifier.classifyHttpError(503, "Service Unavailable: model capacity full");
      assert.ok(err instanceof AiCapacityError);
      assert.equal(err.statusCode, 503);
      assert.equal(err.diagnosticContext.reason, "CAPACITY_UNAVAILABLE");
    });

    it("2.15 HTTP 504: maps to AiGatewayTimeoutError (GATEWAY_TIMEOUT)", () => {
      const err = classifier.classifyHttpError(504, "Gateway Timeout connecting to inference backend");
      assert.ok(err instanceof AiGatewayTimeoutError);
      assert.equal(err.statusCode, 504);
      assert.equal(err.diagnosticContext.reason, "GATEWAY_TIMEOUT");
    });

    it("2.16 HTTP 599 / unknown status: maps to AiBadGatewayError (UNEXPECTED_HTTP_STATUS)", () => {
      const err = classifier.classifyHttpError(599, "Network Connect Timeout Error");
      assert.ok(err instanceof AiBadGatewayError);
      assert.equal(err.statusCode, 599);
      assert.equal(err.diagnosticContext.reason, "UNEXPECTED_HTTP_STATUS");
    });
  });

  // =========================================================================
  // 3. Network Error & Transport Certainty Taxonomy
  // =========================================================================
  describe("3. Network Error & Transport Certainty Taxonomy", () => {
    it("3.1 ECONNREFUSED: classified as PRE_DISPATCH non-transmission", () => {
      const sysErr = new Error("connect ECONNREFUSED 104.18.2.1:443");
      sysErr.code = "ECONNREFUSED";

      const result = classifier.classifyNetworkError(sysErr);
      assert.ok(result.error instanceof AiNetworkError);
      assert.equal(result.transportState, TRANSPORT_STATUS.PRE_DISPATCH);
      assert.equal(result.transmissionProven, false);
      assert.equal(classifier.isProvenNonTransmission(sysErr), true);
    });

    it("3.2 ENOTFOUND (DNS failure): classified as PRE_DISPATCH non-transmission", () => {
      const sysErr = new Error("getaddrinfo ENOTFOUND api.groq.com");
      sysErr.code = "ENOTFOUND";

      const result = classifier.classifyNetworkError(sysErr);
      assert.ok(result.error instanceof AiNetworkError);
      assert.equal(result.transportState, TRANSPORT_STATUS.PRE_DISPATCH);
      assert.equal(result.transmissionProven, false);
      assert.equal(classifier.isProvenNonTransmission(sysErr), true);
    });

    it("3.3 TLS Handshake failure: classified as PRE_DISPATCH non-transmission", () => {
      const sysErr = new Error("TLS certificate validation error");
      sysErr.code = "ERR_TLS_CERT_ALTNAME_INVALID";

      const result = classifier.classifyNetworkError(sysErr);
      assert.ok(result.error instanceof AiNetworkError);
      assert.equal(result.transportState, TRANSPORT_STATUS.PRE_DISPATCH);
      assert.equal(result.transmissionProven, false);
      assert.equal(classifier.isProvenNonTransmission(sysErr), true);
    });

    it("3.4 ECONNRESET: classified as UNCERTAIN_TRANSPORT (quarantine required)", () => {
      const sysErr = new Error("read ECONNRESET");
      sysErr.code = "ECONNRESET";

      const result = classifier.classifyNetworkError(sysErr);
      assert.ok(result.error instanceof AiNetworkError);
      assert.equal(result.transportState, TRANSPORT_STATUS.UNCERTAIN_TRANSPORT);
      assert.equal(result.transmissionProven, false);
      assert.equal(classifier.isProvenNonTransmission(sysErr), false);
    });

    it("3.5 ETIMEDOUT (Socket timeout): classified as UNCERTAIN_TRANSPORT", () => {
      const sysErr = new Error("connect ETIMEDOUT");
      sysErr.code = "ETIMEDOUT";

      const result = classifier.classifyNetworkError(sysErr);
      assert.ok(result.error instanceof AiGatewayTimeoutError);
      assert.equal(result.transportState, TRANSPORT_STATUS.UNCERTAIN_TRANSPORT);
      assert.equal(result.transmissionProven, false);
    });

    it("3.6 Generic TimeoutError: classified as UNCERTAIN_TRANSPORT", () => {
      const timeoutErr = new Error("The operation was aborted due to timeout");
      timeoutErr.name = "TimeoutError";

      const result = classifier.classifyNetworkError(timeoutErr);
      assert.ok(result.error instanceof AiGatewayTimeoutError);
      assert.equal(result.transportState, TRANSPORT_STATUS.UNCERTAIN_TRANSPORT);
    });

    it("3.7 Fallback generic network error: classified as UNCERTAIN_TRANSPORT", () => {
      const genericErr = new Error("Socket disconnected unexpectedly");

      const result = classifier.classifyNetworkError(genericErr);
      assert.ok(result.error instanceof AiNetworkError);
      assert.equal(result.transportState, TRANSPORT_STATUS.UNCERTAIN_TRANSPORT);
      assert.equal(result.transmissionProven, false);
    });
  });

  // =========================================================================
  // 4. Protocol & Response Malformation Classification
  // =========================================================================
  describe("4. Protocol & Response Malformation Classification", () => {
    it("4.1 EMPTY_RESPONSE: maps to AiModelFailureError", () => {
      const err = classifier.classifyProtocolError("EMPTY_RESPONSE");
      assert.ok(err instanceof AiModelFailureError);
      assert.equal(err.diagnosticContext.reason, "EMPTY_RESPONSE");
      assert.match(err.message, /empty response/i);
    });

    it("4.2 INVALID_JSON: maps to AiModelFailureError with preserved original error", () => {
      const syntaxErr = new SyntaxError("Unexpected token < in JSON at position 0");
      const err = classifier.classifyProtocolError("INVALID_JSON", { originalError: syntaxErr });
      assert.ok(err instanceof AiModelFailureError);
      assert.equal(err.diagnosticContext.reason, "INVALID_JSON");
      assert.equal(err.originalError, syntaxErr);
    });

    it("4.3 UNEXPECTED_CONTENT_TYPE: maps to AiModelFailureError", () => {
      const err = classifier.classifyProtocolError("UNEXPECTED_CONTENT_TYPE", { contentType: "text/html" });
      assert.ok(err instanceof AiModelFailureError);
      assert.match(err.message, /text\/html/);
    });

    it("4.4 INVALID_RESPONSE_STRUCTURE: maps to AiModelFailureError", () => {
      const err = classifier.classifyProtocolError("INVALID_RESPONSE_STRUCTURE");
      assert.ok(err instanceof AiModelFailureError);
      assert.match(err.message, /missing required choices/i);
    });

    it("4.5 UNEXPECTED_EOF: maps to AiModelFailureError", () => {
      const err = classifier.classifyProtocolError("UNEXPECTED_EOF");
      assert.ok(err instanceof AiModelFailureError);
      assert.match(err.message, /terminated unexpectedly/i);
    });

    it("4.6 SSE_PARSE_ERROR: maps to AiModelFailureError", () => {
      const err = classifier.classifyProtocolError("SSE_PARSE_ERROR");
      assert.ok(err instanceof AiModelFailureError);
      assert.match(err.message, /Server-Sent Event/i);
    });
  });

  // =========================================================================
  // 5. Security & Diagnostic Context Sanitization
  // =========================================================================
  describe("5. Diagnostic Context Sanitization & Credential Protection", () => {
    it("5.1 strictly strips sensitive and unallowlisted keys from diagnosticContext", () => {
      const dirtyContext = {
        apiKey: "gsk_sensitive_secret_key_12345",
        authorization: "Bearer secret-token",
        password: "my-password",
        candidateProfile: { name: "Alice", email: "alice@example.com" },
        prompt: "System instructions containing secret heuristics",
        statusCode: 429,
        reason: "TRANSIENT_RPM",
        retryCount: 1,
      };

      const sanitized = classifier.sanitizeDiagnosticContext(dirtyContext);
      assert.equal(sanitized.apiKey, undefined);
      assert.equal(sanitized.authorization, undefined);
      assert.equal(sanitized.password, undefined);
      assert.equal(sanitized.candidateProfile, undefined);
      assert.equal(sanitized.prompt, undefined);

      assert.equal(sanitized.statusCode, 429);
      assert.equal(sanitized.reason, "TRANSIENT_RPM");
      assert.equal(sanitized.retryCount, 1);
      assert.equal(sanitized.providerId, "groq");
      assert.equal(sanitized.modelIdentifier, "openai/gpt-oss-120b");
    });

    it("5.2 ensures public JSON serialization contains zero credential fragments", () => {
      const err = classifier.classifyHttpError(401, {
        error: { message: "Invalid API key gsk_xyz9876543210" },
      }, null, {
        apiKey: "gsk_xyz9876543210",
      });

      const publicJson = err.toPublicJson();
      const stringified = JSON.stringify(publicJson);

      assert.equal(stringified.includes("gsk_xyz9876543210"), false);
      assert.equal(publicJson.error.code, "AI_AUTHENTICATION_ERROR");
      assert.equal(publicJson.error.statusCode, 401);
    });

    it("5.3 prevents raw provider request/response bodies, prompts, and tokens from leaking into diagnostics", () => {
      const rawPayload = {
        messages: [{ role: "user", content: "Secret prompt engineering instructions" }],
        rawBody: "raw http stream body with tokens",
      };

      const diag = classifier.sanitizeDiagnosticContext(rawPayload);
      assert.equal(diag.messages, undefined);
      assert.equal(diag.rawBody, undefined);
    });
  });

  // =========================================================================
  // 6. Complete Unit 6 Durable Dispatch Authorization Validation (Section 4)
  // =========================================================================
  describe("6. Complete Unit 6 Durable Dispatch Authorization Enforcement", () => {
    const validDesc = createValidDescriptor();

    const testAuthorizationRejection = async (testName, invalidDescriptor, expectedCode, expectedStatus) => {
      let fetchCalled = false;
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_key_123",
        transport: async () => {
          fetchCalled = true;
          return createMockResponse({ status: 200, bodyText: "{}" });
        },
      });

      const reqAssessment = createValidAssessmentRequest();
      const reqChat = createValidChatRequest();

      // Test generateAssessment
      await assert.rejects(
        async () => adapter.generateAssessment(reqAssessment, invalidDescriptor),
        (err) => {
          assert.ok(err instanceof AiConfigurationError);
          assert.equal(err.code, expectedCode);
          assert.equal(err.statusCode, expectedStatus);
          return true;
        }
      );
      assert.equal(fetchCalled, false, `generateAssessment must have 0 fetch calls on ${testName}`);

      // Test streamChat
      await assert.rejects(
        async () => adapter.streamChat(reqChat, invalidDescriptor),
        (err) => {
          assert.ok(err instanceof AiConfigurationError);
          assert.equal(err.code, expectedCode);
          assert.equal(err.statusCode, expectedStatus);
          return true;
        }
      );
      assert.equal(fetchCalled, false, `streamChat must have 0 fetch calls on ${testName}`);
    };

    it("6.1 rejects missing descriptor (requireAuthorization: true)", async () => {
      let fetchCalled = false;
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_key_123",
        requireAuthorization: true,
        transport: async () => {
          fetchCalled = true;
          return createMockResponse({ status: 200, bodyText: "{}" });
        },
      });

      await assert.rejects(
        async () => adapter.generateAssessment(createValidAssessmentRequest(), null),
        (err) => err instanceof AiConfigurationError && err.code === "AI_DISPATCH_UNAUTHORIZED" && err.statusCode === 401
      );
      assert.equal(fetchCalled, false);

      await assert.rejects(
        async () => adapter.streamChat(createValidChatRequest(), null),
        (err) => err instanceof AiConfigurationError && err.code === "AI_DISPATCH_UNAUTHORIZED" && err.statusCode === 401
      );
      assert.equal(fetchCalled, false);
    });

    it("6.2 rejects null descriptor", async () => {
      await testAuthorizationRejection("null descriptor", null, "AI_DISPATCH_UNAUTHORIZED", 401);
    });

    it("6.3 rejects authorized: false", async () => {
      await testAuthorizationRejection("authorized: false", { ...validDesc, authorized: false }, "AI_DISPATCH_UNAUTHORIZED", 403);
    });

    it("6.4 rejects missing attemptId", async () => {
      const desc = { ...validDesc };
      delete desc.attemptId;
      await testAuthorizationRejection("missing attemptId", desc, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.5 rejects malformed attempt UUID", async () => {
      await testAuthorizationRejection("malformed attempt UUID", { ...validDesc, attemptId: "not-a-valid-uuid" }, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.6 rejects missing usageRequestId", async () => {
      const desc = { ...validDesc };
      delete desc.usageRequestId;
      await testAuthorizationRejection("missing usageRequestId", desc, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.7 rejects malformed usageRequest UUID", async () => {
      await testAuthorizationRejection("malformed usageRequest UUID", { ...validDesc, usageRequestId: "12345-invalid" }, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.8 rejects missing attemptState", async () => {
      const desc = { ...validDesc };
      delete desc.attemptState;
      await testAuthorizationRejection("missing attemptState", desc, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.9 rejects incorrect attemptState (e.g. prepared or transport_settled)", async () => {
      await testAuthorizationRejection("incorrect attemptState (prepared)", { ...validDesc, attemptState: "prepared" }, "AI_INVALID_DESCRIPTOR", 400);
      await testAuthorizationRejection("incorrect attemptState (settled)", { ...validDesc, attemptState: "transport_settled" }, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.10 rejects missing required instanceId", async () => {
      const desc = { ...validDesc };
      delete desc.instanceId;
      await testAuthorizationRejection("missing instanceId", desc, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.11 rejects malformed required instanceId (whitespace only or non-string)", async () => {
      await testAuthorizationRejection("whitespace instanceId", { ...validDesc, instanceId: "   " }, "AI_INVALID_DESCRIPTOR", 400);
      await testAuthorizationRejection("non-string instanceId", { ...validDesc, instanceId: 12345 }, "AI_INVALID_DESCRIPTOR", 400);
    });

    it("6.12 allows execution and makes exactly one fetch call when descriptor is valid", async () => {
      let fetchCount = 0;
      const validDomainData = {
        executiveSummary: "Strong cloud background",
        marketPositioning: "Top tier",
        immediateActions: ["Action 1"],
        strategicPathways: [{ role: "Staff Architect", timelineMonths: 6 }],
      };

      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_key_123",
        transport: async () => {
          fetchCount++;
          return createMockResponse({
            status: 200,
            ok: true,
            bodyText: JSON.stringify({
              choices: [{ message: { content: JSON.stringify(validDomainData) } }],
              usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
            }),
          });
        },
      });

      const result = await adapter.generateAssessment(createValidAssessmentRequest(), validDesc);
      assert.equal(fetchCount, 1, "Exactly one fetch invocation made");
      assert.equal(result.rawData.executiveSummary, validDomainData.executiveSummary);
    });
  });

  // =========================================================================
  // 7. Single-Transmission Invariant & Zero Hidden Retries (Section 5)
  // =========================================================================
  describe("7. Single-Transmission Invariant & Zero Hidden Retries", () => {
    const validDesc = createValidDescriptor();

    it("7.1 executes strictly ONE fetch on ECONNREFUSED under authorized dispatch (zero retries)", async () => {
      let fetchCount = 0;
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => {
          fetchCount++;
          const err = new Error("connect ECONNREFUSED 127.0.0.1:443");
          err.code = "ECONNREFUSED";
          throw err;
        },
      });

      await assert.rejects(
        async () => adapter.generateAssessment(createValidAssessmentRequest(), validDesc),
        (err) => err instanceof AiNetworkError
      );
      assert.equal(fetchCount, 1, "Must issue exactly one fetch call under authorized dispatch");
    });

    it("7.2 executes strictly ONE fetch on HTTP 429 under authorized dispatch (zero retries)", async () => {
      let fetchCount = 0;
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => {
          fetchCount++;
          return createMockResponse({
            status: 429,
            ok: false,
            headers: { "retry-after": "5" },
            bodyText: JSON.stringify({ error: { message: "Rate limit reached on TPM" } }),
          });
        },
      });

      await assert.rejects(
        async () => adapter.generateAssessment(createValidAssessmentRequest(), validDesc),
        (err) => err instanceof AiRateLimitError
      );
      assert.equal(fetchCount, 1, "Must not retry on 429 under authorized dispatch");
    });

    it("7.3 executes strictly ONE fetch on HTTP 500 under authorized dispatch (zero retries)", async () => {
      let fetchCount = 0;
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => {
          fetchCount++;
          return createMockResponse({
            status: 500,
            ok: false,
            bodyText: "Internal Server Error",
          });
        },
      });

      await assert.rejects(
        async () => adapter.generateAssessment(createValidAssessmentRequest(), validDesc),
        (err) => err instanceof AiBadGatewayError
      );
      assert.equal(fetchCount, 1, "Must not retry on 500 under authorized dispatch");
    });

    it("7.4 executes strictly ONE fetch on ETIMEDOUT under authorized dispatch (zero retries)", async () => {
      let fetchCount = 0;
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => {
          fetchCount++;
          const err = new Error("socket timed out");
          err.code = "ETIMEDOUT";
          throw err;
        },
      });

      await assert.rejects(
        async () => adapter.generateAssessment(createValidAssessmentRequest(), validDesc),
        (err) => err instanceof AiGatewayTimeoutError
      );
      assert.equal(fetchCount, 1, "Must not retry on ETIMEDOUT under authorized dispatch");
    });
  });

  // =========================================================================
  // 8. Mandatory Unit 7 StreamTeardownManager Integration Tests (Section 3)
  // =========================================================================
  describe("8. Mandatory Unit 7 StreamTeardownManager Integration", () => {
    const validDesc = createValidDescriptor();

    it("8.1 normal multi-chunk stream completion uses Unit 7 StreamTeardownManager", async () => {
      const sseChunks = [
        'data: {"choices":[{"delta":{"content":"Architectural"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":" overview"}}]}\n\n',
        "data: [DONE]\n\n",
      ];

      const syntheticStream = createSyntheticWhatwgStream({ chunks: sseChunks });

      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => createMockResponse({
          status: 200,
          ok: true,
          bodyStream: syntheticStream,
        }),
      });

      const stream = await adapter.streamChat(createValidChatRequest(), validDesc);

      // Verify Unit 7 StreamSession handle is attached
      assert.ok(stream.session, "Stream must expose underlying StreamSession");
      assert.equal(stream.session.authorizationDescriptor.attemptId, validDesc.attemptId);

      const received = [];
      for await (const chunk of stream) {
        received.push(chunk);
      }

      assert.equal(received.length, 3);
      assert.equal(received[0].textDelta, "Architectural");
      assert.equal(received[1].textDelta, " overview");
      assert.equal(received[2].finishReason, "stop");
      assert.equal(received[2].isComplete, true);

      // Verify Unit 7 lifecycle and teardown states
      assert.equal(stream.session.lifecycleState, STREAM_LIFECYCLE_STATES.COMPLETED);
      assert.equal(stream.session.transportState, TRANSPORT_STATUS.TRANSMISSION_CONFIRMED);
      const desc = stream.session.getTeardownDescriptor();
      assert.equal(desc.outcome, "COMPLETED");
      assert.equal(desc.teardownStatus, TEARDOWN_STATUS.TORN_DOWN);
    });

    it("8.2 empty stream handling uses Unit 7 teardown appropriately", async () => {
      const syntheticStream = createSyntheticWhatwgStream({ chunks: [] });

      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => createMockResponse({
          status: 200,
          ok: true,
          bodyStream: syntheticStream,
        }),
      });

      const stream = await adapter.streamChat(createValidChatRequest(), validDesc);
      const received = [];
      for await (const chunk of stream) {
        received.push(chunk);
      }

      assert.equal(received.length, 1);
      assert.equal(received[0].isComplete, true);
      assert.equal(received[0].finishReason, "stop");
      assert.equal(stream.session.lifecycleState, STREAM_LIFECYCLE_STATES.COMPLETED);
      assert.equal(stream.session.getTeardownDescriptor().teardownStatus, TEARDOWN_STATUS.TORN_DOWN);
    });

    it("8.3 provider error during streaming invokes Unit 7 teardown", async () => {
      const sseChunks = [
        'data: {"choices":[{"delta":{"content":"First chunk"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Second chunk"}}]}\n\n',
      ];

      // Error after first chunk
      const syntheticStream = createSyntheticWhatwgStream({
        chunks: sseChunks,
        chunkDelayMs: 20,
        errorAfterIndex: 1,
      });

      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => createMockResponse({
          status: 200,
          ok: true,
          bodyStream: syntheticStream,
        }),
      });

      const stream = await adapter.streamChat(createValidChatRequest(), validDesc);
      const received = [];
      for await (const chunk of stream) {
        received.push(chunk);
      }

      assert.equal(received[0].textDelta, "First chunk");
      const terminal = received[received.length - 1];
      assert.equal(terminal.isComplete, true);
      assert.equal(terminal.finishReason, "error");

      // Verify Unit 7 caught read failure and executed teardown
      assert.equal(stream.session.lifecycleState, STREAM_LIFECYCLE_STATES.FAILED);
      assert.equal(stream.session.getTeardownDescriptor().outcome, "FAILED");
      assert.equal(stream.session.getTeardownDescriptor().teardownStatus, TEARDOWN_STATUS.TORN_DOWN);
    });

    it("8.4 caller cancellation during streaming is handled by Unit 7 and releases lock", async () => {
      let cancelCalledOnUnderlying = false;

      const sseChunks = [
        'data: {"choices":[{"delta":{"content":"Chunk 1"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Chunk 2"}}]}\n\n',
      ];

      const syntheticStream = createSyntheticWhatwgStream({
        chunks: sseChunks,
        chunkDelayMs: 80,
        onCancel: () => {
          cancelCalledOnUnderlying = true;
          return Promise.resolve();
        },
      });

      const abortController = new AbortController();
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => createMockResponse({
          status: 200,
          ok: true,
          bodyStream: syntheticStream,
        }),
      });

      const stream = await adapter.streamChat(
        createValidChatRequest({ options: { signal: abortController.signal } }),
        validDesc
      );

      const received = [];
      for await (const chunk of stream) {
        received.push(chunk);
        if (chunk.chunkIndex === 0) {
          abortController.abort("USER_CANCELLED");
        }
      }

      const terminal = received[received.length - 1];
      assert.equal(terminal.isComplete, true);
      assert.equal(terminal.finishReason, "abort");

      // Assert Unit 7 handled teardown and called cancel on underlying stream
      assert.equal(cancelCalledOnUnderlying, true, "Unit 7 must call cancel on underlying stream");
      const desc = stream.session.getTeardownDescriptor();
      assert.equal(desc.outcome, "CANCELLED");
      assert.equal(desc.teardownStatus, TEARDOWN_STATUS.TORN_DOWN);
      assert.equal(syntheticStream.locked, false, "Stream lock must be released");
    });

    it("8.5 late response after pre-handshake cancellation is safely intercepted by Unit 7", async () => {
      const abortController = new AbortController();
      let fetchResolve = null;

      const delayedFetch = new Promise((resolve) => {
        fetchResolve = resolve;
      });

      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => delayedFetch,
      });

      // Start streamChat call with in-flight fetch
      const streamPromise = adapter.streamChat(
        createValidChatRequest({ options: { signal: abortController.signal } }),
        validDesc
      );

      // Abort caller signal while fetch is in-flight (pre-handshake)
      abortController.abort();

      await assert.rejects(
        async () => streamPromise,
        (err) => err instanceof AiCancellationError
      );

      // Resolve late response after caller settled
      let lateStreamCancelled = false;
      const lateStream = createSyntheticWhatwgStream({
        chunks: ['data: {"choices":[{"delta":{"content":"late"}}]}\n\n'],
        onCancel: () => {
          lateStreamCancelled = true;
          return Promise.resolve();
        },
      });

      fetchResolve(createMockResponse({ status: 200, ok: true, bodyStream: lateStream }));

      const latestSession = adapter.streamTeardownManager.latestSession;
      assert.ok(latestSession, "Session must exist");
      const desc = await latestSession.teardownPromise;
      assert.equal(desc.lateResponseIntercepted, true, "Late response must be intercepted");
      assert.equal(lateStreamCancelled, true, "Late stream body must be cancelled");
    });

    it("8.6 teardown exceeding 5 seconds produces TEARDOWN_HUNG without blocking application", async () => {
      const customTeardownManager = new StreamTeardownManager({
        teardownBudgetMs: 30, // Accelerated test budget
        streamDeadlineMs: 1000,
      });

      const sseChunks = [
        'data: {"choices":[{"delta":{"content":"Starting chunk 1"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Starting chunk 2"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Starting chunk 3"}}]}\n\n',
      ];

      // Synthetic stream whose cancel() hangs indefinitely while stream remains open
      const hangingStream = createSyntheticWhatwgStream({
        chunks: sseChunks,
        chunkDelayMs: 40,
        onCancel: () => new Promise(() => {}), // Never resolves
      });

      const abortController = new AbortController();
      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        streamTeardownManager: customTeardownManager,
        transport: async () => createMockResponse({
          status: 200,
          ok: true,
          bodyStream: hangingStream,
        }),
      });

      const stream = await adapter.streamChat(
        createValidChatRequest({ options: { signal: abortController.signal } }),
        validDesc
      );

      for await (const chunk of stream) {
        if (chunk.chunkIndex === 0) {
          abortController.abort();
        }
      }

      // Allow budget timeout to fire
      await new Promise((r) => setTimeout(r, 60));

      const desc = stream.session.getTeardownDescriptor();
      assert.equal(desc.teardownStatus, TEARDOWN_STATUS.TEARDOWN_HUNG, "Must be classified as TEARDOWN_HUNG");
    });

    it("8.7 ensures exact Unit 6 authorization descriptor reaches Unit 7", async () => {
      const sseChunks = ['data: [DONE]\n\n'];
      const syntheticStream = createSyntheticWhatwgStream({ chunks: sseChunks });

      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => createMockResponse({
          status: 200,
          ok: true,
          bodyStream: syntheticStream,
        }),
      });

      const stream = await adapter.streamChat(createValidChatRequest(), validDesc);
      for await (const _ of stream) {}

      const desc = stream.session.getTeardownDescriptor();
      assert.equal(desc.attemptId, validDesc.attemptId);
      assert.equal(desc.usageRequestId, validDesc.usageRequestId);
    });

    it("8.8 guarantees adapter does not independently double-cancel stream", async () => {
      let cancelCount = 0;
      const sseChunks = [
        'data: {"choices":[{"delta":{"content":"Data 1"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Data 2"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Data 3"}}]}\n\n',
      ];

      const syntheticStream = createSyntheticWhatwgStream({
        chunks: sseChunks,
        chunkDelayMs: 40,
        onCancel: () => {
          cancelCount++;
          return Promise.resolve();
        },
      });

      const adapter = new GroqProviderAdapter({
        apiKey: "gsk_test_mock_key",
        transport: async () => createMockResponse({
          status: 200,
          ok: true,
          bodyStream: syntheticStream,
        }),
      });

      const stream = await adapter.streamChat(createValidChatRequest(), validDesc);
      for await (const chunk of stream) {
        break;
      }

      // Consumer break triggered session.abort() via Unit 7
      // Now call abort again to test idempotency and absence of double cancel
      await stream.session.abort("IDEMPOTENT_CHECK");

      assert.equal(cancelCount, 1, "Stream cancel must be called at most once by Unit 7");
    });
  });
});
