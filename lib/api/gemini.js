/**
 * @file gemini.js
 * @description Google Gemini REST client (generativelanguage.googleapis.com).
 * Builds the request, applies a timeout, and normalizes candidate/error shapes.
 * Supports structured (JSON schema) output and retries overloaded models against a
 * Flash Lite fallback chain before surfacing an error.
 */

import {
  ERROR_MESSAGE_MAX_LENGTH,
  GEMINI_BASE_URL,
  GEMINI_FLASH_LITE_CHAIN,
  GEMINI_INLINE_MAX_OUTPUT_TOKENS,
  GEMINI_MAX_OUTPUT_TOKENS,
  GEMINI_MAX_RETRY_DELAY_MS,
  GEMINI_RETRY_ATTEMPTS,
  GEMINI_RETRY_DELAY_MS,
  GEMINI_SAFETY_SETTINGS,
  GEMINI_TEMPERATURE,
  GEMINI_TIMEOUT_MS,
  GEMINI_TOTAL_TIMEOUT_MS,
  QUOTE_AUTHOR_MAX_LENGTH,
  QUOTE_PROSE_MAX_LENGTH,
  QUOTE_TEXT_MAX_LENGTH
} from "../constants.js";
import { assertHttpsUrl, assertSecureResponseUrl, sanitizeInline } from "../utils/security.js";

// Statuses worth retrying: transient overload, throttling, or a transport
// failure where the request never completed (status 0).
const RETRYABLE_STATUSES = new Set([0, 429, 500, 502, 503, 504]);

/**
 * Error carrying the HTTP status so callers can decide whether a retry is worthwhile.
 */
export class GeminiError extends Error {
  /**
   * @param {string} message - User-facing message.
   * @param {number} status - HTTP status code (0 for network/timeout failures).
   */
  constructor(message, status) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
  }
}

/**
 * Parses a `Retry-After` header (seconds or HTTP date) into a bounded delay in ms.
 *
 * @param {any} value - Raw `Retry-After` header value.
 * @returns {number|undefined} - Delay in milliseconds, or undefined when absent/invalid.
 */
export function parseRetryAfter(value) {
  if (typeof value !== "string" || !value.trim()) return undefined;

  const trimmed = value.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) {
    if (seconds <= 0) return 0;
    return Math.min(seconds * 1000, GEMINI_MAX_RETRY_DELAY_MS);
  }

  const dateMs = Date.parse(trimmed);
  if (Number.isNaN(dateMs)) return undefined;
  return Math.min(Math.max(0, dateMs - Date.now()), GEMINI_MAX_RETRY_DELAY_MS);
}

/**
 * Whether a failed attempt should be retried.
 *
 * @param {unknown} err - The thrown error.
 * @returns {boolean} - True for overload, throttling, or network failures.
 */
export function isRetryable(err) {
  return err instanceof GeminiError && RETRYABLE_STATUSES.has(err.status);
}

/**
 * Whether an error means the requested model is unavailable or unsupported for
 * this endpoint/method, so retrying the same model is pointless and the loop
 * should advance directly to the next fallback model.
 *
 * @param {unknown} err - The thrown error.
 * @returns {boolean} - True for 404 or model-not-found/unsupported 400s.
 */
export function warrantsModelFallback(err) {
  if (!(err instanceof GeminiError)) return false;
  if (err.status === 404) return true;
  return err.status === 400 && /not found|not supported/i.test(err.message);
}

/**
 * Extracts all non-thought text parts from a `generateContent` response.
 *
 * @param {object} data - Parsed API response.
 * @returns {string} - The text content, or an empty string when absent.
 */
export function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts
    .filter((part) => typeof part?.text === "string" && part?.thought !== true)
    .map((part) => part.text)
    .join("")
    .trim();
}

/**
 * Turns a failed Gemini response into a readable error message.
 *
 * @param {number} status - HTTP status code.
 * @param {object|null} data - Parsed response body, when available.
 * @returns {string} - A user-facing error message.
 */
export function describeError(status, data) {
  const apiMessage = sanitizeInline(data?.error?.message, ERROR_MESSAGE_MAX_LENGTH);
  const blocked = sanitizeInline(data?.promptFeedback?.blockReason, ERROR_MESSAGE_MAX_LENGTH);

  if (status === 401 || status === 403) {
    return 'Gemini rejected the API key. Check the "Gemini API Key" setting in the plugin note.';
  }
  if (status === 429) {
    return "Gemini rate limit reached. Wait a moment or switch to a model with a higher free-tier limit.";
  }
  if (blocked) {
    return `Gemini blocked this request (${blocked}). Try a different topic.`;
  }
  if (apiMessage) {
    return `Gemini error ${status}: ${apiMessage}`;
  }
  return `Gemini request failed with status ${status}.`;
}

/**
 * Waits before the next attempt.
 *
 * @param {number} ms - Delay in milliseconds.
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Builds the timeout error for an aborted request or body read.
 *
 * @param {number} timeoutMs - The configured abort timeout.
 * @returns {GeminiError} - The timeout error (status 504).
 */
function timeoutError(timeoutMs) {
  return new GeminiError(
    `Gemini did not respond within ${Math.round(timeoutMs / 1000)}s. Try again or pick a faster model.`,
    504
  );
}

function withTimeout(promise, timeoutMs, onTimeout) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Builds the error message for a 200 response that carried no text, using the
 * candidate's `finishReason` to tell truncation and blocking apart from a
 * genuinely empty answer.
 *
 * @param {object|null} data - Parsed API response.
 * @returns {string} - A user-facing error message.
 */
function describeEmptyResponse(data) {
  const reason = sanitizeInline(data?.candidates?.[0]?.finishReason, ERROR_MESSAGE_MAX_LENGTH);

  if (reason === "MAX_TOKENS") {
    return "Gemini hit the output token limit before finishing. Try again or pick a model with a larger budget.";
  }
  if (reason === "SAFETY" || reason === "RECITATION") {
    return `Gemini blocked this response (${reason}). Try a different topic.`;
  }
  return "Gemini returned an empty response. Try a different topic or model.";
}

/**
 * Posts a prompt to Gemini once, for a single model.
 *
 * @param {object} params - Request parameters.
 * @param {string} params.apiKey - Google Generative Language API key.
 * @param {string} params.model - Model id, e.g. `gemini-3.1-flash-lite`.
 * @param {string} params.prompt - The prompt text.
 * @param {object} [params.responseSchema] - Optional JSON schema enabling structured output.
 * @param {number} [params.maxOutputTokens] - Output token ceiling.
 * @param {number} [params.temperature] - Sampling temperature.
 * @param {number} [params.timeoutMs] - Abort timeout in milliseconds.
 * @returns {Promise<string>} - The generated text.
 * @throws {GeminiError} - On missing key, network failure, timeout, or API rejection.
 */
export async function generateContent({
  apiKey,
  model,
  prompt,
  responseSchema,
  maxOutputTokens = GEMINI_MAX_OUTPUT_TOKENS,
  temperature = GEMINI_TEMPERATURE,
  timeoutMs = GEMINI_TIMEOUT_MS
}) {
  if (!apiKey) {
    throw new GeminiError('No Gemini API key configured. Add a "Gemini API Key" setting to the plugin note.', 401);
  }

  const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;
  assertHttpsUrl(url);
  const generationConfig = { temperature, maxOutputTokens };
  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : GEMINI_TIMEOUT_MS;
  const startedAt = Date.now();

  if (responseSchema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseSchema = responseSchema;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // The timeout covers the body read too: the timer is only cleared after the
  // response has been parsed, so a stalled body aborts instead of hanging forever.
  try {
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          safetySettings: GEMINI_SAFETY_SETTINGS,
          generationConfig
        }),
        signal: controller.signal
      });
    } catch (err) {
      if (err?.name === "AbortError") throw timeoutError(timeoutMs);
      const detail = sanitizeInline(err?.message, ERROR_MESSAGE_MAX_LENGTH);
      throw new GeminiError(detail ? `Could not reach Gemini: ${detail}` : "Could not reach Gemini.", 0);
    }

    // Rejects a redirect chain that downgraded off HTTPS.
    assertSecureResponseUrl(response);

    let data = null;
    try {
      const remaining = Math.max(1, safeTimeoutMs - (Date.now() - startedAt));
      data = await withTimeout(response.json(), remaining, () => timeoutError(safeTimeoutMs));
    } catch (err) {
      if (err?.name === "AbortError") throw timeoutError(safeTimeoutMs);
      if (err instanceof GeminiError) throw err;
      data = null;
    }

    if (!response.ok) {
      const error = new GeminiError(describeError(response.status, data), response.status);
      if (response.status === 429) {
        const retryAfterMs = parseRetryAfter(response.headers?.get?.("retry-after"));
        if (retryAfterMs !== undefined) error.retryAfterMs = retryAfterMs;
      }
      throw error;
    }

    if (data?.promptFeedback?.blockReason) {
      throw new GeminiError(describeError(response.status, data), response.status);
    }

    const text = extractText(data);
    if (!text) {
      throw new GeminiError(describeEmptyResponse(data), response.status);
    }

    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates content, retrying transient failures and falling back through the
 * Flash Lite model chain before giving up.
 *
 * Each model is attempted `GEMINI_RETRY_ATTEMPTS` times with a growing delay; only
 * retryable failures (429/5xx/network) advance the loop. Hard failures such as an
 * invalid key or a safety block abort immediately.
 *
 * @param {object} params - Request parameters, plus chain overrides.
 * @param {string[]} [params.models] - Ordered model ids to try.
 * @param {number} [params.attempts] - Attempts per model.
 * @param {number} [params.retryDelayMs] - Base delay between attempts.
 * @returns {Promise<string>} - The generated text from the first successful model.
 * @throws {GeminiError} - The last error, annotated with the models attempted.
 */
export async function generateContentWithRetry({
  models = GEMINI_FLASH_LITE_CHAIN,
  attempts = GEMINI_RETRY_ATTEMPTS,
  retryDelayMs = GEMINI_RETRY_DELAY_MS,
  totalTimeoutMs = GEMINI_TOTAL_TIMEOUT_MS,
  timeoutMs = GEMINI_TIMEOUT_MS,
  onModelUsed,
  ...params
}) {
  if (!models.length) {
    throw new GeminiError("No Gemini models configured.", 0);
  }

  const deadline = Date.now() + totalTimeoutMs;
  let lastError = null;

  for (const model of models) {
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        lastError = lastError ?? timeoutError(totalTimeoutMs);
        break;
      }

      try {
        const text = await generateContent({
          ...params,
          model,
          timeoutMs: Math.min(timeoutMs, remaining)
        });
        onModelUsed?.(model);
        return text;
      } catch (err) {
        lastError = err;

        if (warrantsModelFallback(err) || err.status === 504) break;
        if (!isRetryable(err)) throw err;

        const hasAnotherAttempt = attempt < attempts;
        if (hasAnotherAttempt) {
          const retryAfterMs = Number.isFinite(err?.retryAfterMs) ? err.retryAfterMs : 0;
          const wait = Math.min(
            Math.max(retryDelayMs * attempt, retryAfterMs),
            GEMINI_MAX_RETRY_DELAY_MS,
            Math.max(0, deadline - Date.now())
          );
          await delay(wait);
        }
      }
    }
  }

  const tried = models.join(", ");
  throw new GeminiError(
    `${lastError?.message || "Gemini request failed."} (Tried: ${tried}. All attempts were overloaded or rate limited.)`,
    lastError?.status ?? 503
  );
}

/**
 * Parses a JSON object response, mapping parse failures onto a readable error.
 *
 * @param {string} raw - Raw text returned by the model.
 * @returns {object} - The parsed object.
 * @throws {Error} - When the text is not a JSON object.
 */
function parseJsonObject(raw) {
  // Models occasionally wrap structured output in a ```json fence even though the
  // response schema asked for bare JSON. Strip the fence before parsing.
  const text = raw.trim().replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```$/, "");

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Gemini returned a response that was not valid JSON. Try again.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Gemini returned an unexpected response shape. Try again.");
  }

  return parsed;
}

/**
 * Generates a single quote and author as structured JSON, with retry and fallback.
 *
 * @param {object} params - Request parameters, forwarded to the retry wrapper.
 * @param {object} params.responseSchema - JSON schema describing `{ quote, author }`.
 * @param {number} [params.maxOutputTokens=GEMINI_INLINE_MAX_OUTPUT_TOKENS] - Output token ceiling.
 * @returns {Promise<{ quote: string, author: string }>} - The parsed quote.
 * @throws {Error} - When the model returns unparseable or incomplete JSON.
 */
export async function generateStructuredQuote({
  responseSchema,
  maxOutputTokens = GEMINI_INLINE_MAX_OUTPUT_TOKENS,
  ...params
}) {
  const raw = await generateContentWithRetry({ ...params, responseSchema, maxOutputTokens });

  const parsed = parseJsonObject(raw);
  const quote = sanitizeInline(parsed.quote, QUOTE_TEXT_MAX_LENGTH);
  const author = sanitizeInline(parsed.author, QUOTE_AUTHOR_MAX_LENGTH);

  if (!quote) {
    throw new Error("Gemini returned an empty quote. Try a different topic.");
  }

  return { quote, author: author || "Unknown" };
}

// Per-field caps applied to model output before it reaches note markdown. Fields
// outside the map fall back to `QUOTE_PROSE_MAX_LENGTH`.
const FIELD_MAX_LENGTHS = {
  quote: QUOTE_TEXT_MAX_LENGTH,
  author: QUOTE_AUTHOR_MAX_LENGTH
};

/**
 * Normalizes one structured field according to its declared type, collapsing it
 * to a single line and capping its length so model output cannot inject markdown
 * structure into the note. List fields accept a bare string too, since models
 * occasionally collapse a single-item array.
 *
 * @param {string|string[]} value - Raw field value from the model.
 * @param {string} type - `string` or `string[]`.
 * @param {number} maxLength - Maximum characters kept per value.
 * @returns {string|string[]} - The normalized value.
 */
function normalizeField(value, type, maxLength) {
  if (type === "string[]") {
    const items = Array.isArray(value) ? value : [value];
    return items
      .filter((item) => typeof item === "string")
      .map((item) => sanitizeInline(item, maxLength))
      .filter(Boolean);
  }

  return sanitizeInline(value, maxLength);
}

/**
 * Generates the extended quote note as structured JSON, with retry and fallback.
 *
 * @param {object} params - Request parameters, forwarded to the retry wrapper.
 * @param {object} params.responseSchema - JSON schema describing the note fields.
 * @param {Object<string, string>} params.fields - Field names mapped to their types.
 * @returns {Promise<object>} - The normalized fields.
 * @throws {Error} - When the model returns unparseable or incomplete JSON.
 */
export async function generateStructuredFields({ responseSchema, fields, ...params }) {
  const raw = await generateContentWithRetry({ ...params, responseSchema });
  const parsed = parseJsonObject(raw);

  const result = {};
  for (const [field, type] of Object.entries(fields)) {
    result[field] = normalizeField(parsed[field], type, FIELD_MAX_LENGTHS[field] ?? QUOTE_PROSE_MAX_LENGTH);
  }

  if (!result.quote) {
    throw new Error("Gemini returned an empty quote. Try a different topic.");
  }

  return result;
}
