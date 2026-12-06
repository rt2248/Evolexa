/**
 * @file GroqErrorClassifier.js
 * @description Dedicated structured error classifier for GroqCloud API responses.
 *
 * Phase 1.9 — Unit 8: Provider Error Classifier & Groq Adapter Integration.
 *
 * Responsibilities:
 * 1. Parse structured Groq/OpenAI-compatible error envelopes (`error.type`, `error.code`, `error.message`, `error.param`).
 * 2. Classify all HTTP status failures (400, 401, 403, 404, 408, 413, 422, 429, 500, 502, 503, 504, unknown).
 * 3. Classify network and transport failures, determining deterministic transport certainty (`PRE_DISPATCH`, `UNCERTAIN_TRANSPORT`, `TRANSMISSION_CONFIRMED`).
 * 4. Classify malformed response bodies and streaming protocol failures.
 * 5. Reuse `groqRateLimitParser.js` for precise 429 RPM/TPM vs daily quota discrimination.
 * 6. Enforce safe diagnostic context allowlisting, preventing credential and sensitive payload leakage.
 * 7. Return existing compatible `AiError` subclasses from the frozen repository error taxonomy.
 */

const { AiError, AI_ERROR_CODES, ALLOWED_DIAGNOSTIC_KEYS } = require("../../contracts/errors/AiError");
const { AiAuthenticationError } = require("../../contracts/errors/AiAuthenticationError");
const { AiConfigurationError } = require("../../contracts/errors/AiConfigurationError");
const { AiContextWindowExceededError } = require("../../contracts/errors/AiContextWindowExceededError");
const { AiRateLimitError } = require("../../contracts/errors/AiRateLimitError");
const { AiQuotaExhaustedError } = require("../../contracts/errors/AiQuotaExhaustedError");
const { AiCapacityError } = require("../../contracts/errors/AiCapacityError");
const { AiBadGatewayError } = require("../../contracts/errors/AiBadGatewayError");
const { AiGatewayTimeoutError } = require("../../contracts/errors/AiGatewayTimeoutError");
const { AiModelFailureError } = require("../../contracts/errors/AiModelFailureError");
const { AiNetworkError } = require("../../contracts/errors/AiNetworkError");
const { AiSchemaValidationError } = require("../../contracts/errors/AiSchemaValidationError");
const { AiTimeoutError } = require("../../contracts/errors/AiTimeoutError");
const { AiCancellationError } = require("../../contracts/errors/AiCancellationError");

const {
    parseGroqRateLimitHeaders,
    classifyGroq429Error
} = require("./groqRateLimitParser");

/**
 * Strips URLs from error text to prevent URL fragments from triggering false-positive keyword matches.
 *
 * @param {string} text
 * @returns {string}
 */
function stripUrls(text) {
    if (!text || typeof text !== "string") return "";
    return text.replace(/https?:\/\/[^\s"'<>]+/gi, " ");
}

/**
 * Transport certainty states matching Unit 3 and Unit 7 lifecycle taxonomy.
 */
const TRANSPORT_STATUS = Object.freeze({
    PRE_DISPATCH: "PRE_DISPATCH",              // Failure before fetch invocation or pre-write refusal (proven non-transmission)
    UNCERTAIN_TRANSPORT: "UNCERTAIN_TRANSPORT", // In-flight drop/reset/timeout (potential transmission, quarantine hold required)
    TRANSMISSION_CONFIRMED: "TRANSMISSION_CONFIRMED" // Response headers received or chunks read (proven transmission)
});

class GroqErrorClassifier {
    /**
     * @param {Object} [options]
     * @param {string} [options.providerId="groq"]
     * @param {string} [options.modelIdentifier="openai/gpt-oss-120b"]
     */
    constructor({ providerId = "groq", modelIdentifier = "openai/gpt-oss-120b" } = {}) {
        this._providerId = providerId;
        this._modelIdentifier = modelIdentifier;
    }

    get providerId() {
        return this._providerId;
    }

    get modelIdentifier() {
        return this._modelIdentifier;
    }

    /**
     * Safely sanitizes diagnostic context using the explicit ALLOWED_DIAGNOSTIC_KEYS allowlist.
     * Prevents credential, raw payload, PII, and circular-reference leakage.
     *
     * @param {Object} [rawContext={}]
     * @returns {Object}
     */
    sanitizeDiagnosticContext(rawContext = {}) {
        if (!rawContext || typeof rawContext !== "object") {
            return {
                providerId: this._providerId,
                modelIdentifier: this._modelIdentifier
            };
        }

        const sanitized = {};
        for (const [key, value] of Object.entries(rawContext)) {
            if (ALLOWED_DIAGNOSTIC_KEYS.has(key)) {
                if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
                    sanitized[key] = value;
                }
            }
        }

        if (!sanitized.providerId) sanitized.providerId = this._providerId;
        if (!sanitized.modelIdentifier) sanitized.modelIdentifier = this._modelIdentifier;

        return sanitized;
    }

    /**
     * Parses structured Groq/OpenAI error envelope safely.
     *
     * @param {string|Object|null} errorBody
     * @returns {{ message: string, type: string|null, code: string|null, param: string|null, raw: string }}
     */
    parseErrorEnvelope(errorBody) {
        if (!errorBody) {
            return { message: "", type: null, code: null, param: null, raw: "" };
        }

        if (typeof errorBody === "object") {
            const errObj = errorBody.error || errorBody;
            return {
                message: errObj.message || errorBody.message || "",
                type: errObj.type || null,
                code: errObj.code || null,
                param: errObj.param || null,
                raw: typeof errorBody === "string" ? errorBody : JSON.stringify(errorBody)
            };
        }

        if (typeof errorBody === "string") {
            const trimmed = errorBody.trim();
            if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
                try {
                    const parsed = JSON.parse(trimmed);
                    const errObj = parsed.error || parsed;
                    return {
                        message: errObj.message || parsed.message || "",
                        type: errObj.type || null,
                        code: errObj.code || null,
                        param: errObj.param || null,
                        raw: trimmed
                    };
                } catch (_) {
                    // fall back to plain text
                }
            }
            return { message: trimmed, type: null, code: null, param: null, raw: trimmed };
        }

        return { message: String(errorBody), type: null, code: null, param: null, raw: String(errorBody) };
    }

    /**
     * Classifies raw HTTP response status codes and error payloads into the normalized AiError taxonomy.
     *
     * @param {number} status - HTTP status code.
     * @param {string|Object} errorBody - Response body text or parsed JSON.
     * @param {any} [headers=null] - Response headers instance or map.
     * @param {Object} [extraContext={}] - Safe diagnostic context overrides.
     * @returns {AiError}
     */
    classifyHttpError(status, errorBody, headers = null, extraContext = {}) {
        const envelope = this.parseErrorEnvelope(errorBody);
        const msgCleaned = stripUrls(envelope.message || envelope.raw || "").toLowerCase();
        const codeLower = (envelope.code || "").toLowerCase();
        const typeLower = (envelope.type || "").toLowerCase();

        const diag = this.sanitizeDiagnosticContext({
            statusCode: status,
            errorType: envelope.type || envelope.code || undefined,
            ...extraContext
        });

        // --------------------------------------------------------------------
        // HTTP 400: Bad Request / Context Length / Invalid Parameters
        // --------------------------------------------------------------------
        if (status === 400) {
            const isContextExceeded =
                codeLower === "context_length_exceeded" ||
                typeLower === "context_length_exceeded" ||
                msgCleaned.includes("context_length_exceeded") ||
                msgCleaned.includes("context window") ||
                msgCleaned.includes("maximum context length");

            if (isContextExceeded) {
                return new AiContextWindowExceededError("Prompt token length exceeds Groq model context window", {
                    providerId: this._providerId,
                    statusCode: 400,
                    diagnosticContext: this.sanitizeDiagnosticContext({
                        ...diag,
                        reason: "CONTEXT_LENGTH_EXCEEDED"
                    })
                });
            }

            return new AiConfigurationError("Groq API rejected request parameters", {
                providerId: this._providerId,
                statusCode: 400,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "INVALID_PARAMETERS"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 401: Unauthorized (Authentication failure)
        // --------------------------------------------------------------------
        if (status === 401) {
            return new AiAuthenticationError("Groq authentication failed: invalid or expired API key", {
                providerId: this._providerId,
                statusCode: 401,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "AUTHENTICATION_FAILED"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 403: Forbidden (Account restriction / authorization failure)
        // --------------------------------------------------------------------
        if (status === 403) {
            return new AiAuthenticationError("Groq authorization failed: account restricted or permission denied", {
                providerId: this._providerId,
                statusCode: 403,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "ACCOUNT_RESTRICTED"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 404: Not Found (Model identifier decommissioned or wrong endpoint)
        // --------------------------------------------------------------------
        if (status === 404) {
            return new AiConfigurationError("Groq model identifier or endpoint not found", {
                providerId: this._providerId,
                statusCode: 404,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "MODEL_OR_ENDPOINT_NOT_FOUND"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 408: Request Timeout (Upstream HTTP client/gateway timeout)
        // --------------------------------------------------------------------
        if (status === 408) {
            return new AiGatewayTimeoutError("Groq upstream request timed out (HTTP 408)", {
                providerId: this._providerId,
                statusCode: 408,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "UPSTREAM_REQUEST_TIMEOUT"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 413: Payload Too Large / Context Capacity
        // --------------------------------------------------------------------
        if (status === 413) {
            const hasContextEvidence =
                codeLower === "context_length_exceeded" ||
                typeLower === "context_length_exceeded" ||
                msgCleaned.includes("context_length_exceeded") ||
                msgCleaned.includes("context window") ||
                msgCleaned.includes("maximum context length") ||
                msgCleaned.includes("prompt token") ||
                msgCleaned.includes("token limit") ||
                msgCleaned.includes("tokens exceed");

            if (hasContextEvidence) {
                return new AiContextWindowExceededError("Request payload exceeds Groq model context capacity", {
                    providerId: this._providerId,
                    statusCode: 413,
                    diagnosticContext: this.sanitizeDiagnosticContext({
                        ...diag,
                        reason: "CONTEXT_CAPACITY_EXCEEDED"
                    })
                });
            }

            const isGenericPayload =
                msgCleaned.includes("payload too large") ||
                msgCleaned.includes("request entity too large") ||
                msgCleaned.includes("byte limit") ||
                msgCleaned.includes("content length") ||
                msgCleaned.includes("maximum allowed size") ||
                msgCleaned.includes("too large");

            if (isGenericPayload) {
                return new AiConfigurationError("Request payload size exceeds Groq maximum allowed byte limit", {
                    providerId: this._providerId,
                    statusCode: 413,
                    diagnosticContext: this.sanitizeDiagnosticContext({
                        ...diag,
                        reason: "PAYLOAD_TOO_LARGE"
                    })
                });
            }

            // Unknown or insufficient diagnostic evidence (missing or malformed body)
            return new AiConfigurationError("Groq endpoint rejected payload with HTTP 413 without diagnostic context details", {
                providerId: this._providerId,
                statusCode: 413,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "INSUFFICIENT_EVIDENCE"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 422: Unprocessable Entity (Semantic validation failure)
        // --------------------------------------------------------------------
        if (status === 422) {
            return new AiSchemaValidationError("Groq rejected request payload due to semantic validation failure", {
                providerId: this._providerId,
                statusCode: 422,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "UNPROCESSABLE_ENTITY"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 429: Rate Limited (Transient TPM/RPM) vs Quota Exhausted
        // --------------------------------------------------------------------
        if (status === 429) {
            const classification = classifyGroq429Error(status, errorBody, headers);

            if (classification.code === AI_ERROR_CODES.QUOTA_EXHAUSTED) {
                const err = new AiQuotaExhaustedError("Groq daily or credit quota has been exhausted", {
                    providerId: this._providerId,
                    diagnosticContext: this.sanitizeDiagnosticContext({
                        ...diag,
                        reason: classification.reason
                    })
                });
                if (classification.retryAfterMs != null) {
                    err.retryAfterMs = classification.retryAfterMs;
                }
                return err;
            }

            const err = new AiRateLimitError("Groq rate limit exceeded (transient TPM/RPM)", {
                providerId: this._providerId,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: classification.reason
                })
            });
            if (classification.retryAfterMs != null) {
                err.retryAfterMs = classification.retryAfterMs;
            }
            return err;
        }

        // --------------------------------------------------------------------
        // HTTP 500: Internal Server Error (Provider internal failure)
        // --------------------------------------------------------------------
        if (status === 500) {
            return new AiBadGatewayError("Groq internal server error (HTTP 500)", {
                providerId: this._providerId,
                statusCode: 500,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "PROVIDER_INTERNAL_ERROR",
                    isOperational: true
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 502: Bad Gateway
        // --------------------------------------------------------------------
        if (status === 502) {
            return new AiBadGatewayError("Groq gateway returned HTTP 502 Bad Gateway", {
                providerId: this._providerId,
                statusCode: 502,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "BAD_GATEWAY"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 503: Service Unavailable (Capacity temporarily unavailable)
        // --------------------------------------------------------------------
        if (status === 503) {
            return new AiCapacityError("Groq model capacity temporarily unavailable (HTTP 503)", {
                providerId: this._providerId,
                statusCode: 503,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "CAPACITY_UNAVAILABLE"
                })
            });
        }

        // --------------------------------------------------------------------
        // HTTP 504: Gateway Timeout
        // --------------------------------------------------------------------
        if (status === 504) {
            return new AiGatewayTimeoutError("Groq upstream gateway timed out (HTTP 504)", {
                providerId: this._providerId,
                statusCode: 504,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "GATEWAY_TIMEOUT"
                })
            });
        }

        // --------------------------------------------------------------------
        // Default / Unknown HTTP Status Fallback
        // --------------------------------------------------------------------
        return new AiBadGatewayError(`Groq returned unexpected HTTP status ${status}`, {
            providerId: this._providerId,
            statusCode: status,
            diagnosticContext: this.sanitizeDiagnosticContext({
                ...diag,
                reason: "UNEXPECTED_HTTP_STATUS"
            })
        });
    }

    /**
     * Evaluates a caught network or transport failure, returning a normalized AiError
     * and deterministically classifying transport certainty.
     *
     * @param {any} err - Caught network error or system exception.
     * @param {Object} [extraContext={}] - Safe diagnostic context overrides.
     * @returns {{ error: AiError, transportState: string, transmissionProven: boolean }}
     */
    classifyNetworkError(err, extraContext = {}) {
        const code = err?.code || err?.cause?.code || "";
        const diag = this.sanitizeDiagnosticContext({
            networkErrorCode: code || "NETWORK_FAIL",
            ...extraContext
        });

        // 1. Proven non-transmission errors (pre-write connection drops)
        if (code === "ECONNREFUSED") {
            const error = new AiNetworkError("Connection refused by Groq endpoint", {
                providerId: this._providerId,
                originalError: err,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "CONNECTION_REFUSED"
                })
            });
            return {
                error,
                transportState: TRANSPORT_STATUS.PRE_DISPATCH,
                transmissionProven: false
            };
        }

        if (code === "ENOTFOUND") {
            const error = new AiNetworkError("DNS resolution failed for Groq endpoint", {
                providerId: this._providerId,
                originalError: err,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "DNS_LOOKUP_FAILED"
                })
            });
            return {
                error,
                transportState: TRANSPORT_STATUS.PRE_DISPATCH,
                transmissionProven: false
            };
        }

        if (code.startsWith("ERR_TLS_") || code === "CERT_HAS_EXPIRED") {
            const error = new AiNetworkError("TLS handshake failure connecting to Groq endpoint", {
                providerId: this._providerId,
                originalError: err,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "TLS_ERROR"
                })
            });
            return {
                error,
                transportState: TRANSPORT_STATUS.PRE_DISPATCH,
                transmissionProven: false
            };
        }

        // 2. Ambiguous transport errors (socket dropped mid-stream or timeout)
        if (code === "ECONNRESET") {
            const error = new AiNetworkError("Connection reset by peer during Groq transport", {
                providerId: this._providerId,
                originalError: err,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "CONNECTION_RESET"
                })
            });
            return {
                error,
                transportState: TRANSPORT_STATUS.UNCERTAIN_TRANSPORT,
                transmissionProven: false
            };
        }

        if (code === "ETIMEDOUT" || err?.name === "TimeoutError") {
            const error = new AiGatewayTimeoutError("Network socket timed out during Groq communication", {
                providerId: this._providerId,
                originalError: err,
                diagnosticContext: this.sanitizeDiagnosticContext({
                    ...diag,
                    reason: "SOCKET_TIMEOUT"
                })
            });
            return {
                error,
                transportState: TRANSPORT_STATUS.UNCERTAIN_TRANSPORT,
                transmissionProven: false
            };
        }

        // 3. Fallback generic network error
        const error = (err instanceof AiError)
            ? err
            : new AiNetworkError(err?.message || "Network communication error with Groq provider", {
                providerId: this._providerId,
                originalError: err,
                diagnosticContext: diag
            });

        return {
            error,
            transportState: TRANSPORT_STATUS.UNCERTAIN_TRANSPORT,
            transmissionProven: false
        };
    }

    /**
     * Classifies response parsing, content-type, and streaming protocol errors.
     *
     * @param {string} reason - Protocol failure identifier (EMPTY_RESPONSE, INVALID_JSON, etc.).
     * @param {Object} [details={}] - Specific protocol failure details.
     * @param {Object} [extraContext={}] - Safe diagnostic context.
     * @returns {AiModelFailureError}
     */
    classifyProtocolError(reason, details = {}, extraContext = {}) {
        const diag = this.sanitizeDiagnosticContext({
            reason,
            ...extraContext
        });

        switch (reason) {
            case "EMPTY_RESPONSE":
                return new AiModelFailureError("Groq returned empty response body", {
                    providerId: this._providerId,
                    diagnosticContext: diag
                });

            case "INVALID_JSON":
                return new AiModelFailureError("Failed to parse Groq completion response as JSON", {
                    providerId: this._providerId,
                    originalError: details.originalError,
                    diagnosticContext: diag
                });

            case "UNEXPECTED_CONTENT_TYPE":
                return new AiModelFailureError(`Unexpected content type from Groq endpoint: ${details.contentType || "unknown"}`, {
                    providerId: this._providerId,
                    diagnosticContext: diag
                });

            case "INVALID_RESPONSE_STRUCTURE":
                return new AiModelFailureError("Groq response missing required choices or content fields", {
                    providerId: this._providerId,
                    diagnosticContext: diag
                });

            case "UNEXPECTED_EOF":
                return new AiModelFailureError("Groq stream terminated unexpectedly before [DONE] token", {
                    providerId: this._providerId,
                    diagnosticContext: diag
                });

            case "SSE_PARSE_ERROR":
                return new AiModelFailureError("Malformed Server-Sent Event encountered in Groq stream", {
                    providerId: this._providerId,
                    diagnosticContext: diag
                });

            default:
                return new AiModelFailureError(`Groq protocol error: ${reason}`, {
                    providerId: this._providerId,
                    diagnosticContext: diag
                });
        }
    }

    /**
     * Determines whether a given network error provenly represents non-transmission.
     *
     * @param {any} err
     * @returns {boolean}
     */
    isProvenNonTransmission(err) {
        if (!err) return false;
        const code = err.code || err.cause?.code || "";
        return code === "ECONNREFUSED" || code === "ENOTFOUND" || code.startsWith("ERR_TLS_") || code === "CERT_HAS_EXPIRED";
    }
}

module.exports = {
    GroqErrorClassifier,
    TRANSPORT_STATUS
};
