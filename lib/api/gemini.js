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
  GEMINI_RETRY_ATTEMPTS,
  GEMINI_RETRY_DELAY_MS,
  GEMINI_SAFETY_SETTINGS,
  GEMINI_TEMPERATURE,
  GEMINI_TIMEOUT_MS,
  QUOTE_AUTHOR_MAX_LENGTH
} from "../constants.js";
import { assertSecureResponseUrl, sanitizeInline } from "../utils/security.js";

// Statuses worth retrying: transient overload or throttling.
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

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
 * Whether a failed attempt should be retried.
 *
 * @param {unknown} err - The thrown error.
 * @returns {boolean} - True for overload, throttling, or network failures.
 */
export function isRetryable(err) {
  return err instanceof GeminiError && RETRYABLE_STATUSES.has(err.status);
}

/**
 * Extracts the first non-empty text part from a `generateContent` response.
 *
 * @param {object} data - Parsed API response.
 * @returns {string} - The text content, or an empty string when absent.
 */
export function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const textPart = parts.find((part) => typeof part?.text === "string");

  return textPart ? textPart.text.trim() : "";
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
  const blocked = sanitizeInline(data?.promptFeedback?.blockReason, QUOTE_AUTHOR_MAX_LENGTH);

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
  const generationConfig = { temperature, maxOutputTokens };

  if (responseSchema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseSchema = responseSchema;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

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
    if (err?.name === "AbortError") {
      throw new GeminiError(
        `Gemini did not respond within ${Math.round(timeoutMs / 1000)}s. Try again or pick a faster model.`,
        504
      );
    }
    const detail = sanitizeInline(err?.message, ERROR_MESSAGE_MAX_LENGTH);
    throw new GeminiError(detail ? `Could not reach Gemini: ${detail}` : "Could not reach Gemini.", 0);
  } finally {
    clearTimeout(timer);
  }

  // Rejects a redirect chain that downgraded off HTTPS.
  assertSecureResponseUrl(response);

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new GeminiError(describeError(response.status, data), response.status);
  }

  if (data?.promptFeedback?.blockReason) {
    throw new GeminiError(describeError(response.status, data), response.status);
  }

  const text = extractText(data);
  if (!text) {
    throw new GeminiError("Gemini returned an empty response. Try a different topic or model.", response.status);
  }

  return text;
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
  ...params
}) {
  let lastError = null;

  for (const model of models) {
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        return await generateContent({ ...params, model });
      } catch (err) {
        lastError = err;

        if (!isRetryable(err)) throw err;

        const hasAnotherAttempt = attempt < attempts;
        if (hasAnotherAttempt) {
          await delay(retryDelayMs * attempt);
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
  let parsed;
  try {
    parsed = JSON.parse(raw);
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
 * @returns {Promise<{ quote: string, author: string }>} - The parsed quote.
 * @throws {Error} - When the model returns unparseable or incomplete JSON.
 */
export async function generateStructuredQuote({ responseSchema, ...params }) {
  const raw = await generateContentWithRetry({
    ...params,
    responseSchema,
    maxOutputTokens: GEMINI_INLINE_MAX_OUTPUT_TOKENS
  });

  const parsed = parseJsonObject(raw);
  const quote = typeof parsed.quote === "string" ? parsed.quote.trim() : "";
  const author = typeof parsed.author === "string" ? parsed.author.trim() : "";

  if (!quote) {
    throw new Error("Gemini returned an empty quote. Try a different topic.");
  }

  return { quote, author: author || "Unknown" };
}

/**
 * Normalizes one structured field according to its declared type. List fields accept
 * a bare string too, since models occasionally collapse a single-item array.
 *
 * @param {string|string[]} value - Raw field value from the model.
 * @param {string} type - `string` or `string[]`.
 * @returns {string|string[]} - The normalized value.
 */
function normalizeField(value, type) {
  if (type === "string[]") {
    const items = Array.isArray(value) ? value : [value];
    return items.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean);
  }

  return typeof value === "string" ? value.trim() : "";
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
    result[field] = normalizeField(parsed[field], type);
  }

  if (!result.quote) {
    throw new Error("Gemini returned an empty quote. Try a different topic.");
  }

  return result;
}
