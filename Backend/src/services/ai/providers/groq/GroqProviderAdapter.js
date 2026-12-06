/**
 * @file GroqProviderAdapter.js
 * @description Concrete AI provider adapter for GroqCloud (openai/gpt-oss-120b).
 *
 * Phase 1.9 — Unit 8: Provider Error Classifier & Groq Adapter Integration.
 *
 * Capabilities:
 * - Structured Assessment: Native JSON mode decoding for career strategy assessments.
 * - Streaming Chat: Server-Sent Events incremental token streaming.
 * - Rate Limit Telemetry: Comprehensive header extraction and 429 classification.
 * - Execution Boundary: Pre-dispatch abort, deterministic cancellation, safe timeout, leak-free listeners.
 * - Durable Authorization: Enforces Unit 6 durable dispatch authorization descriptor validation.
 * - Bounded Stream Teardown: Integrates Unit 7 StreamTeardownManager for WHATWG response streams.
 * - Zero Hidden Retries: Exactly one fetch invocation per authorized dispatch descriptor.
 * - Comprehensive Error Classification: Delegates to GroqErrorClassifier for structured HTTP, network, and protocol errors.
 */

const { BaseAiProviderAdapter } = require("../BaseAiProviderAdapter");
const { AI_ERROR_CODES } = require("../../contracts/errors/AiError");
const { AiAuthenticationError } = require("../../contracts/errors/AiAuthenticationError");
const { AiConfigurationError } = require("../../contracts/errors/AiConfigurationError");
const { AiContextWindowExceededError } = require("../../contracts/errors/AiContextWindowExceededError");
const { AiRateLimitError } = require("../../contracts/errors/AiRateLimitError");
const { AiQuotaExhaustedError } = require("../../contracts/errors/AiQuotaExhaustedError");
const { AiCapacityError } = require("../../contracts/errors/AiCapacityError");
const { AiBadGatewayError } = require("../../contracts/errors/AiBadGatewayError");
const { AiGatewayTimeoutError } = require("../../contracts/errors/AiGatewayTimeoutError");
const { AiModelFailureError } = require("../../contracts/errors/AiModelFailureError");
const { AiCancellationError } = require("../../contracts/errors/AiCancellationError");

const { validateCareerAssessmentRequest } = require("../../contracts/dtos/CareerAssessmentRequest.dto");
const { createRawProviderAssessmentOutput } = require("../../contracts/dtos/RawProviderAssessmentOutput.dto");
const { validateChatStreamRequest } = require("../../contracts/dtos/ChatStreamRequest.dto");
const { createChatStreamChunk } = require("../../contracts/dtos/ChatStreamChunk.dto");
const { isVerifiedMinimizedRequest } = require("../../contracts/minimizedRequestRegistry");

const {
  parseGroqRateLimitHeaders,
  classifyGroq429Error,
} = require("./groqRateLimitParser");

const {
  CANONICAL_PROMPT_CONTRACT,
  buildCareerAssessmentSystemPrompt,
  buildCareerAssessmentUserPrompt,
} = require("./groqPromptContract");

const { GroqErrorClassifier, TRANSPORT_STATUS } = require("./GroqErrorClassifier");
const { StreamTeardownManager } = require("../../StreamTeardownManager");

const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const DEFAULT_GROQ_ENDPOINT = "https://api.groq.com/openai/v1";

class GroqProviderAdapter extends BaseAiProviderAdapter {
  /**
   * @param {Object} [options]
   * @param {string} [options.apiKey] - Groq API key (defaults to process.env.GROQ_API_KEY).
   * @param {string} [options.modelIdentifier=DEFAULT_GROQ_MODEL] - Target model ID.
   * @param {string} [options.endpoint=DEFAULT_GROQ_ENDPOINT] - Target base API endpoint.
   * @param {number} [options.timeoutMs=15000] - Execution timeout boundary.
   * @param {Function|null} [options.transport=null] - Optional HTTP transport function for offline testing.
   * @param {boolean} [options.requireAuthorization=false] - Enforce Unit 6 authorization on all calls.
   * @param {GroqErrorClassifier|null} [options.errorClassifier=null] - Optional injected error classifier.
   * @param {StreamTeardownManager|null} [options.streamTeardownManager=null] - Optional injected teardown manager.
   */
  constructor({
    apiKey = null,
    modelIdentifier = DEFAULT_GROQ_MODEL,
    endpoint = DEFAULT_GROQ_ENDPOINT,
    timeoutMs = 15000,
    transport = null,
    requireAuthorization = false,
    errorClassifier = null,
    streamTeardownManager = null,
  } = {}) {
    const resolvedKey = apiKey || process.env.GROQ_API_KEY || null;

    super({
      providerId: "groq",
      modelIdentifier,
      apiKey: resolvedKey,
      timeoutMs,
      transport,
    });

    this._endpoint = endpoint.replace(/\/+$/, "");
    this._requireAuthorization = Boolean(requireAuthorization);

    this._errorClassifier = errorClassifier || new GroqErrorClassifier({
      providerId: this.providerId,
      modelIdentifier: this.modelIdentifier,
    });

    this._streamTeardownManager = streamTeardownManager || new StreamTeardownManager({
      teardownBudgetMs: 5000,
      streamDeadlineMs: 45000,
    });
  }

  get capabilities() {
    return {
      structuredAssessment: true,
      streamingChat: true,
      nativeThinking: false,
    };
  }

  get endpoint() {
    return this._endpoint;
  }

  get errorClassifier() {
    return this._errorClassifier;
  }

  get streamTeardownManager() {
    return this._streamTeardownManager;
  }

  get requireAuthorization() {
    return this._requireAuthorization;
  }

  /**
   * Returns the canonical prompt contract schema inventory.
   * @returns {typeof CANONICAL_PROMPT_CONTRACT}
   */
  static getPromptContract() {
    return CANONICAL_PROMPT_CONTRACT;
  }

  /**
   * Returns the formulated canonical system prompt.
   * @returns {string}
   */
  static buildAssessmentSystemPrompt() {
    return buildCareerAssessmentSystemPrompt();
  }

  /**
   * Returns the formulated user prompt payload.
   * @param {import('../../contracts/dtos/CareerAssessmentRequest.dto').CareerAssessmentRequestDTO} request
   * @returns {string}
   */
  static buildAssessmentUserPrompt(request) {
    return buildCareerAssessmentUserPrompt(request);
  }

  getPromptContract() {
    return GroqProviderAdapter.getPromptContract();
  }

  buildAssessmentSystemPrompt() {
    return GroqProviderAdapter.buildAssessmentSystemPrompt();
  }

  buildAssessmentUserPrompt(request) {
    return GroqProviderAdapter.buildAssessmentUserPrompt(request);
  }

  /**
   * Structurally validates a Unit 6 durable dispatch authorization descriptor.
   * Fails closed if missing, unauthorized, malformed, or invalid.
   * Note: Structural validation verifies schema compliance and mandatory field presence;
   * it does not provide cryptographic authenticity verification.
   *
   * @param {Object} descriptor
   * @throws {AiConfigurationError}
   */
  validateAuthorizationDescriptor(descriptor) {
    if (!descriptor || typeof descriptor !== "object" || Array.isArray(descriptor)) {
      throw new AiConfigurationError(
        "Cannot dispatch provider request: Unit 6 durable authorization descriptor is missing.",
        {
          providerId: this.providerId,
          code: "AI_DISPATCH_UNAUTHORIZED",
          statusCode: 401,
          diagnosticContext: this._buildDiagnosticContext({
            reason: "MISSING_DISPATCH_DESCRIPTOR",
          }),
        }
      );
    }

    if (descriptor.authorized !== true) {
      throw new AiConfigurationError(
        "Cannot dispatch provider request: dispatch attempt is not authorized for transmission.",
        {
          providerId: this.providerId,
          code: "AI_DISPATCH_UNAUTHORIZED",
          statusCode: 403,
          diagnosticContext: this._buildDiagnosticContext({
            reason: "UNAUTHORIZED_DISPATCH_DESCRIPTOR",
          }),
        }
      );
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!descriptor.attemptId || typeof descriptor.attemptId !== "string" || !uuidRegex.test(descriptor.attemptId.trim())) {
      throw new AiConfigurationError(
        "Cannot dispatch provider request: authorization descriptor is missing valid attemptId UUID.",
        {
          providerId: this.providerId,
          code: "AI_INVALID_DESCRIPTOR",
          statusCode: 400,
          diagnosticContext: this._buildDiagnosticContext({
            reason: "INVALID_ATTEMPT_ID",
          }),
        }
      );
    }

    if (!descriptor.usageRequestId || typeof descriptor.usageRequestId !== "string" || !uuidRegex.test(descriptor.usageRequestId.trim())) {
      throw new AiConfigurationError(
        "Cannot dispatch provider request: authorization descriptor is missing valid usageRequestId UUID.",
        {
          providerId: this.providerId,
          code: "AI_INVALID_DESCRIPTOR",
          statusCode: 400,
          diagnosticContext: this._buildDiagnosticContext({
            reason: "INVALID_USAGE_REQUEST_ID",
          }),
        }
      );
    }

    if (!descriptor.attemptState || descriptor.attemptState !== "dispatched_pending") {
      throw new AiConfigurationError(
        `Cannot dispatch provider request: attempt state must be 'dispatched_pending', got '${descriptor.attemptState || "missing"}'.`,
        {
          providerId: this.providerId,
          code: "AI_INVALID_DESCRIPTOR",
          statusCode: 400,
          diagnosticContext: this._buildDiagnosticContext({
            reason: "INVALID_ATTEMPT_STATE",
          }),
        }
      );
    }

    if (!descriptor.instanceId || typeof descriptor.instanceId !== "string" || descriptor.instanceId.trim().length === 0) {
      throw new AiConfigurationError(
        "Cannot dispatch provider request: authorization descriptor is missing valid instanceId.",
        {
          providerId: this.providerId,
          code: "AI_INVALID_DESCRIPTOR",
          statusCode: 400,
          diagnosticContext: this._buildDiagnosticContext({
            reason: "INVALID_INSTANCE_ID",
          }),
        }
      );
    }
  }

  /**
   * Non-generation accessibility check verifying credentials and Groq model catalog visibility.
   *
   * @returns {Promise<import('../../contracts/IAiBaseProvider').EndpointAccessibilityCheck>}
   */
  async verifyAccessibility() {
    const startTime = Date.now();
    try {
      if (!this._apiKey) {
        return {
          isAccessible: false,
          providerId: this.providerId,
          modelIdentifier: this.modelIdentifier,
          latencyMs: 0,
          error: "API credential not configured",
        };
      }

      const response = await this._withExecutionBoundary(
        async (signal) => {
          return this._fetch(`${this._endpoint}/models`, {
            method: "GET",
            headers: {
              Authorization: `Bearer ${this._apiKey}`,
              Accept: "application/json",
            },
            signal,
          });
        },
        { timeoutMs: 5000 }
      );

      const latencyMs = Date.now() - startTime;
      if (response.ok) {
        return {
          isAccessible: true,
          providerId: this.providerId,
          modelIdentifier: this.modelIdentifier,
          latencyMs,
          error: null,
        };
      }

      return {
        isAccessible: false,
        providerId: this.providerId,
        modelIdentifier: this.modelIdentifier,
        latencyMs,
        error: `HTTP ${response.status} from Groq endpoint`,
      };
    } catch (err) {
      return {
        isAccessible: false,
        providerId: this.providerId,
        modelIdentifier: this.modelIdentifier,
        latencyMs: Date.now() - startTime,
        error: err.message || "Failed to reach Groq endpoint",
      };
    }
  }

  /**
   * Generates a structured career assessment using Groq JSON mode.
   *
   * @param {import('../../contracts/dtos/CareerAssessmentRequest.dto').CareerAssessmentRequestDTO} request
   * @param {Object} [authorizationDescriptor=null] - Unit 6 durable dispatch authorization descriptor.
   * @returns {Promise<import('../../contracts/dtos/RawProviderAssessmentOutput.dto').RawProviderAssessmentOutput>}
   */
  async generateAssessment(request, authorizationDescriptor = null) {
    // 1. Resolve and validate Unit 6 durable authorization descriptor
    const descriptor = authorizationDescriptor || request?.authorizationDescriptor || request?.options?.authorizationDescriptor;
    const mustEnforceAuth = this._requireAuthorization || arguments.length >= 2 || request?.authorizationDescriptor !== undefined || request?.options?.authorizationDescriptor !== undefined;

    if (mustEnforceAuth) {
      this.validateAuthorizationDescriptor(descriptor);
    }

    // 2. Mandatory Telemetry Minimization Boundary Verification (Stage 2B.4A HIGH-02)
    if (!isVerifiedMinimizedRequest(request)) {
      throw new AiConfigurationError(
        "Provider boundary violation: request has not been processed through mandatory telemetry minimizer",
        {
          providerId: this.providerId,
          diagnosticContext: this._buildDiagnosticContext({
            providerId: this.providerId,
            modelIdentifier: this.modelIdentifier,
            reason: "UNMINIMIZED_REQUEST_REJECTED",
          }),
        }
      );
    }

    // 3. Validate DTO constraints
    const validation = validateCareerAssessmentRequest(request);
    if (!validation.isValid) {
      throw new AiConfigurationError(`Invalid CareerAssessmentRequest: ${validation.errors.join("; ")}`, {
        providerId: this.providerId,
        diagnosticContext: this._buildDiagnosticContext({
          providerId: this.providerId,
          modelIdentifier: this.modelIdentifier,
          reason: "REQUEST_VALIDATION_FAILED",
        }),
      });
    }

    if (!this._apiKey) {
      throw new AiAuthenticationError("Groq API key not configured", {
        providerId: this.providerId,
      });
    }

    const effectiveTimeoutMs = request.options?.timeoutMs || this.timeoutMs;
    const callerSignal = request.options?.signal || null;

    // 4. Formulate payload with strictly allowlisted minimized candidate properties and canonical prompt contract
    const systemPrompt = buildCareerAssessmentSystemPrompt();
    const userPrompt = buildCareerAssessmentUserPrompt(request);

    const bodyPayload = JSON.stringify({
      model: this.modelIdentifier,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      response_format: { type: "json_object" },
      temperature: 0.2,
    });

    const startTime = Date.now();

    // 5. Execution Boundary Dispatch
    // For authorized dispatches: exactly ONE fetch invocation (zero hidden retries)
    if (descriptor) {
      return this._withExecutionBoundary(
        async (boundarySignal) => {
          let response;
          try {
            response = await this._fetch(`${this._endpoint}/chat/completions`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${this._apiKey}`,
                Accept: "application/json",
                "X-Correlation-ID": request.correlationId || "",
              },
              body: bodyPayload,
              signal: boundarySignal,
            });
          } catch (fetchErr) {
            // Normalize transport/network error without hidden retries
            const networkClassification = this._errorClassifier.classifyNetworkError(fetchErr, {
              endpoint: "/chat/completions",
              attemptCount: 1,
            });
            throw networkClassification.error;
          }

          const latencyMs = Date.now() - startTime;
          const rateLimit = parseGroqRateLimitHeaders(response.headers);

          if (!response.ok) {
            const errorText = await response.text().catch(() => "");
            throw this._errorClassifier.classifyHttpError(response.status, errorText, response.headers, {
              endpoint: "/chat/completions",
              attemptCount: 1,
              timeoutMs: effectiveTimeoutMs,
            });
          }

          const rawText = await response.text();
          if (!rawText || rawText.trim().length === 0) {
            throw this._errorClassifier.classifyProtocolError("EMPTY_RESPONSE", {}, {
              endpoint: "/chat/completions",
            });
          }

          let responseData;
          try {
            responseData = JSON.parse(rawText);
          } catch (err) {
            throw this._errorClassifier.classifyProtocolError("INVALID_JSON", { originalError: err }, {
              endpoint: "/chat/completions",
            });
          }

          const contentText = responseData.choices?.[0]?.message?.content;
          if (!contentText || typeof contentText !== "string") {
            throw this._errorClassifier.classifyProtocolError("INVALID_RESPONSE_STRUCTURE", {}, {
              endpoint: "/chat/completions",
            });
          }

          let parsedDomainData;
          try {
            parsedDomainData = JSON.parse(contentText);
          } catch (err) {
            throw this._errorClassifier.classifyProtocolError("INVALID_JSON", { originalError: err }, {
              endpoint: "/chat/completions",
            });
          }

          if (!parsedDomainData || typeof parsedDomainData !== "object" || Array.isArray(parsedDomainData)) {
            throw this._errorClassifier.classifyProtocolError("INVALID_RESPONSE_STRUCTURE", {}, {
              endpoint: "/chat/completions",
            });
          }

          // Extract telemetry
          const usage = responseData.usage || {};
          const telemetry = {
            providerId: this.providerId,
            modelIdentifier: this.modelIdentifier,
            latencyMs,
            inputTokens: usage.prompt_tokens || null,
            outputTokens: usage.completion_tokens || null,
            totalTokens: usage.total_tokens || null,
            rateLimit,
          };

          return createRawProviderAssessmentOutput({
            rawData: parsedDomainData,
            telemetry,
          });
        },
        { timeoutMs: effectiveTimeoutMs, callerSignal }
      );
    }

    // Legacy un-annotated dispatch: preserves _executeWithRetry for Stage 2B regression tests
    return this._withExecutionBoundary(
      async (boundarySignal) => {
        return this._executeWithRetry(
          async () => {
            const response = await this._fetch(`${this._endpoint}/chat/completions`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${this._apiKey}`,
                Accept: "application/json",
                "X-Correlation-ID": request.correlationId || "",
              },
              body: bodyPayload,
              signal: boundarySignal,
            });

            const latencyMs = Date.now() - startTime;
            const rateLimit = parseGroqRateLimitHeaders(response.headers);

            if (!response.ok) {
              const errorText = await response.text().catch(() => "");
              throw this._normalizeGroqHttpError(response.status, errorText, response.headers, {
                attemptCount: 1,
                timeoutMs: effectiveTimeoutMs,
              });
            }

            const rawText = await response.text();
            if (!rawText || rawText.trim().length === 0) {
              throw this._errorClassifier.classifyProtocolError("EMPTY_RESPONSE", {}, {
                endpoint: "/chat/completions",
              });
            }

            let responseData;
            try {
              responseData = JSON.parse(rawText);
            } catch (err) {
              throw this._errorClassifier.classifyProtocolError("INVALID_JSON", { originalError: err }, {
                endpoint: "/chat/completions",
              });
            }

            const contentText = responseData.choices?.[0]?.message?.content;
            if (!contentText || typeof contentText !== "string") {
              throw this._errorClassifier.classifyProtocolError("INVALID_RESPONSE_STRUCTURE", {}, {
                endpoint: "/chat/completions",
              });
            }

            let parsedDomainData;
            try {
              parsedDomainData = JSON.parse(contentText);
            } catch (err) {
              throw this._errorClassifier.classifyProtocolError("INVALID_JSON", { originalError: err }, {
                endpoint: "/chat/completions",
              });
            }

            if (!parsedDomainData || typeof parsedDomainData !== "object" || Array.isArray(parsedDomainData)) {
              throw this._errorClassifier.classifyProtocolError("INVALID_RESPONSE_STRUCTURE", {}, {
                endpoint: "/chat/completions",
              });
            }

            const usage = responseData.usage || {};
            const telemetry = {
              providerId: this.providerId,
              modelIdentifier: this.modelIdentifier,
              latencyMs,
              inputTokens: usage.prompt_tokens || null,
              outputTokens: usage.completion_tokens || null,
              totalTokens: usage.total_tokens || null,
              rateLimit,
            };

            return createRawProviderAssessmentOutput({
              rawData: parsedDomainData,
              telemetry,
            });
          },
          { signal: boundarySignal }
        );
      },
      { timeoutMs: effectiveTimeoutMs, callerSignal }
    );
  }

  /**
   * Conversational token streaming via Server-Sent Events (SSE).
   * Integrates Unit 7 StreamTeardownManager for bounded lifecycle and lock release when authorized.
   *
   * @param {import('../../contracts/dtos/ChatStreamRequest.dto').ChatStreamRequestDTO} request
   * @param {Object} [authorizationDescriptor=null] - Unit 6 durable dispatch authorization descriptor.
   * @returns {Promise<AsyncIterable<import('../../contracts/dtos/ChatStreamChunk.dto').ChatStreamChunkDTO>>}
   */
  async streamChat(request, authorizationDescriptor = null) {
    // 1. Resolve and validate Unit 6 authorization descriptor
    const descriptor = authorizationDescriptor || request?.authorizationDescriptor || request?.options?.authorizationDescriptor;
    const mustEnforceAuth = this._requireAuthorization || arguments.length >= 2 || request?.authorizationDescriptor !== undefined || request?.options?.authorizationDescriptor !== undefined;

    if (mustEnforceAuth) {
      this.validateAuthorizationDescriptor(descriptor);
    }

    const effectiveDescriptor = descriptor || {
      authorized: true,
      attemptId: "00000000-0000-0000-0000-000000000000",
      usageRequestId: "00000000-0000-0000-0000-000000000000",
      attemptState: "dispatched_pending",
      instanceId: "legacy-instance",
    };

    const validation = validateChatStreamRequest(request);
    if (!validation.isValid) {
      throw new AiConfigurationError(`Invalid ChatStreamRequest: ${validation.errors.join("; ")}`, {
        providerId: this.providerId,
      });
    }

    if (!this._apiKey) {
      throw new AiAuthenticationError("Groq API key not configured", {
        providerId: this.providerId,
      });
    }

    const effectiveTimeoutMs = request.options?.timeoutMs || this.timeoutMs;
    const callerSignal = request.options?.signal || null;

    const bodyPayload = JSON.stringify({
      model: this.modelIdentifier,
      messages: request.messages,
      stream: true,
      max_tokens: request.options?.maxTokens,
    });

    const startTime = Date.now();
    let responseHeaders = null;
    let chunkIndex = 0;
    let terminalEmitted = false;
    let sseBuffer = "";
    let cleanupOrig = () => {};

    // Async queue bridging StreamTeardownManager onChunk callbacks to AsyncIterable
    const chunkQueue = [];
    let queueResolver = null;
    let queueClosed = false;
    let queueError = null;

    const notifyQueue = () => {
      if (queueResolver) {
        const resolve = queueResolver;
        queueResolver = null;
        resolve();
      }
    };

    const pushChunk = (chunk) => {
      chunkQueue.push(chunk);
      notifyQueue();
    };

    const closeQueue = () => {
      queueClosed = true;
      notifyQueue();
    };

    // Callback invoked by StreamTeardownManager on each WHATWG chunk read from activeReader
    const onRawChunk = (rawChunk) => {
      if (terminalEmitted) return;
      const chunkStr = typeof rawChunk === "string" ? rawChunk : rawChunk.toString("utf8");
      sseBuffer += chunkStr;

      const lines = sseBuffer.split("\n");
      sseBuffer = lines.pop();

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":")) continue;

        if (trimmed === "data: [DONE]") {
          if (!terminalEmitted) {
            terminalEmitted = true;
            const latencyMs = Date.now() - startTime;
            const rateLimit = responseHeaders ? parseGroqRateLimitHeaders(responseHeaders) : null;
            pushChunk(createChatStreamChunk({
              chunkIndex: chunkIndex++,
              textDelta: "",
              isComplete: true,
              finishReason: "stop",
              telemetry: {
                providerId: this.providerId,
                modelIdentifier: this.modelIdentifier,
                latencyMs,
                rateLimit,
              },
            }));
          }
          return;
        }

        if (trimmed.startsWith("data: ")) {
          const jsonStr = trimmed.slice(6);
          try {
            const parsed = JSON.parse(jsonStr);
            const deltaText = parsed.choices?.[0]?.delta?.content || "";
            const finishReason = parsed.choices?.[0]?.finish_reason || null;

            if (deltaText || finishReason) {
              const isFinal = Boolean(finishReason);
              if (isFinal) terminalEmitted = true;

              pushChunk(createChatStreamChunk({
                chunkIndex: chunkIndex++,
                textDelta: deltaText,
                isComplete: isFinal,
                finishReason,
              }));

              if (isFinal) return;
            }
          } catch {
            // Malformed SSE JSON line ignored safely without crashing stream
          }
        }
      }
    };

    // Handshake promise for pre-stream resolution
    let handshakeResolve = null;
    let handshakeReject = null;
    const handshakePromise = new Promise((resolve, reject) => {
      handshakeResolve = resolve;
      handshakeReject = reject;
    });

    const fetchPromiseOrFn = async (internalSignal) => {
      let response;
      try {
        response = await this._fetch(`${this._endpoint}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this._apiKey}`,
            Accept: "text/event-stream",
            "X-Correlation-ID": request.correlationId || "",
          },
          body: bodyPayload,
          signal: internalSignal,
        });
      } catch (fetchErr) {
        if (internalSignal?.aborted || callerSignal?.aborted) {
          const cancelErr = new AiCancellationError("Stream cancelled by caller prior to handshake", {
            providerId: this.providerId,
            originalError: fetchErr,
          });
          handshakeReject(cancelErr);
          throw cancelErr;
        }
        const networkClassification = this._errorClassifier.classifyNetworkError(fetchErr, {
          endpoint: "/chat/completions",
        });
        handshakeReject(networkClassification.error);
        throw networkClassification.error;
      }

      responseHeaders = response.headers;

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        const httpErr = this._errorClassifier.classifyHttpError(response.status, errorText, response.headers, {
          endpoint: "/chat/completions",
        });
        handshakeReject(httpErr);
        throw httpErr;
      }

      // Convert body if needed to ensure WHATWG ReadableStream with getReader()
      const origBody = response.body;
      if (origBody && typeof origBody.getReader !== "function") {
        let origBodyCleanedUp = false;
        cleanupOrig = (reason) => {
          if (origBodyCleanedUp) return;
          origBodyCleanedUp = true;
          try {
            if (typeof origBody.destroy === "function") {
              origBody.destroy();
            } else if (typeof origBody.cancel === "function") {
              const res = origBody.cancel(reason);
              if (res && typeof res.catch === "function") {
                res.catch(() => {});
              }
            }
          } catch (_) {}
        };

        const streamBody = new ReadableStream({
          async start(controller) {
            try {
              for await (const chunk of origBody) {
                controller.enqueue(chunk);
              }
              controller.close();
            } catch (err) {
              controller.error(err);
            } finally {
              cleanupOrig("STREAM_COMPLETED");
            }
          },
          cancel(reason) {
            cleanupOrig(reason);
            return Promise.resolve();
          }
        });
        response = new Proxy(response, {
          get(target, prop) {
            if (prop === "body") return streamBody;
            return target[prop];
          }
        });
      }

      handshakeResolve(response);
      return response;
    };

    // 2. Delegate stream lifecycle and teardown exclusively to Unit 7 StreamTeardownManager
    const session = this._streamTeardownManager.manageStream({
      authorizationDescriptor: effectiveDescriptor,
      fetchPromiseOrFn,
      callerSignal,
      onChunk: onRawChunk,
      options: {
        streamDeadlineMs: effectiveTimeoutMs,
        ...(request.options?.teardownBudgetMs ? { teardownBudgetMs: request.options.teardownBudgetMs } : {}),
      },
    });

    // Handle session result completion / error for the queue
    session.resultPromise
      .then(async () => {
        await session.teardownPromise.catch(() => {});
        if (!terminalEmitted) {
          terminalEmitted = true;
          pushChunk(createChatStreamChunk({
            chunkIndex: chunkIndex++,
            textDelta: "",
            isComplete: true,
            finishReason: "stop",
          }));
        }
        closeQueue();
      })
      .catch(async (err) => {
        await session.teardownPromise.catch(() => {});
        if (!terminalEmitted) {
          terminalEmitted = true;
          if (callerSignal?.aborted || err instanceof AiCancellationError) {
            pushChunk(createChatStreamChunk({
              chunkIndex: chunkIndex++,
              textDelta: "",
              isComplete: true,
              finishReason: "abort",
            }));
            closeQueue();
          } else {
            pushChunk(createChatStreamChunk({
              chunkIndex: chunkIndex++,
              textDelta: "",
              isComplete: true,
              finishReason: "error",
            }));
            closeQueue();
          }
        } else {
          closeQueue();
        }
      });

    // 3. Await pre-stream handshake resolution or immediate pre-dispatch failure
    await Promise.race([
      handshakePromise,
      session.resultPromise,
    ]);

    // 4. Return AsyncIterable stream exposing the active StreamSession
    const stream = {
      session,
      async *[Symbol.asyncIterator]() {
        try {
          while (true) {
            if (chunkQueue.length > 0) {
              yield chunkQueue.shift();
            } else if (queueClosed) {
              if (queueError) throw queueError;
              return;
            } else {
              await new Promise((resolve) => {
                queueResolver = resolve;
              });
            }
          }
        } finally {
          // If consumer stops early or throws, abort session via Unit 7 StreamTeardownManager
          if (!session.isSettled) {
            await session.abort("CONSUMER_STOPPED");
          }
          await session.teardownPromise.catch(() => {});
          cleanupOrig("CONSUMER_STOPPED");
        }
      },
    };

    return stream;
  }

  /**
   * Normalizes raw Groq HTTP error responses into the approved AiError taxonomy.
   * Delegates to GroqErrorClassifier for structured error parsing.
   *
   * @private
   * @param {number} status - HTTP status code.
   * @param {string} errorBody - Response body text.
   * @param {any} headers - Response headers.
   * @param {Object} [extraContext] - Safe diagnostic fields.
   * @returns {AiError}
   */
  _normalizeGroqHttpError(status, errorBody, headers, extraContext = {}) {
    return this._errorClassifier.classifyHttpError(status, errorBody, headers, {
      providerId: this.providerId,
      modelIdentifier: this.modelIdentifier,
      ...extraContext,
    });
  }
}

module.exports = {
  GroqProviderAdapter,
  DEFAULT_GROQ_MODEL,
  DEFAULT_GROQ_ENDPOINT,
  CANONICAL_PROMPT_CONTRACT,
  buildCareerAssessmentSystemPrompt,
  buildCareerAssessmentUserPrompt,
};
