/**
 * @file quotes.js
 * @description Clients for the free random-quote providers (DummyJSON, Stoic Quotes),
 * normalized into a single `{ text, author, source }` shape.
 */

import {
  QUOTE_AUTHOR_MAX_LENGTH,
  QUOTE_ENDPOINTS,
  QUOTE_PROVIDER_LABELS,
  QUOTE_PROVIDERS,
  QUOTE_TEXT_MAX_LENGTH,
  QUOTE_TIMEOUT_MS
} from "../constants.js";
import { assertSecureResponseUrl, sanitizeInline } from "../utils/security.js";

const UNKNOWN_AUTHOR = "Unknown";

/**
 * Parses a DummyJSON payload (`{ quote, author }`) into the normalized quote shape.
 *
 * @param {object} data - Parsed DummyJSON response.
 * @returns {{ text: string, author: string } | null} - The quote, or null when malformed.
 */
export function parseDummyJson(data) {
  if (!data || typeof data.quote !== "string" || !data.quote.trim()) return null;
  return {
    text: sanitizeInline(data.quote, QUOTE_TEXT_MAX_LENGTH),
    author: sanitizeInline(data.author, QUOTE_AUTHOR_MAX_LENGTH) || UNKNOWN_AUTHOR
  };
}

/**
 * Parses a Stoic Quotes payload (`{ text, author }`) into the normalized quote shape.
 *
 * @param {object} data - Parsed Stoic Quotes response.
 * @returns {{ text: string, author: string } | null} - The quote, or null when malformed.
 */
export function parseStoic(data) {
  if (!data || typeof data.text !== "string" || !data.text.trim()) return null;
  return {
    text: sanitizeInline(data.text, QUOTE_TEXT_MAX_LENGTH),
    author: sanitizeInline(data.author, QUOTE_AUTHOR_MAX_LENGTH) || UNKNOWN_AUTHOR
  };
}

const PARSERS = {
  [QUOTE_PROVIDERS.DUMMY]: parseDummyJson,
  [QUOTE_PROVIDERS.STOIC]: parseStoic
};

/**
 * Fetches a random quote from the selected provider.
 *
 * @param {string} provider - One of `QUOTE_PROVIDERS`.
 * @param {object} [options] - Fetch options.
 * @param {number} [options.timeoutMs] - Abort timeout in milliseconds.
 * @returns {Promise<{ text: string, author: string, source: string }>} - The normalized quote.
 * @throws {Error} - When the provider is unknown, the request fails, or the payload is unrecognized.
 */
export async function fetchRandomQuote(provider, { timeoutMs = QUOTE_TIMEOUT_MS } = {}) {
  const endpoint = QUOTE_ENDPOINTS[provider];
  const parse = PARSERS[provider];

  if (!endpoint || !parse) {
    throw new Error(`Unknown quote provider: ${provider}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });

    // Rejects a redirect chain that downgraded off HTTPS, before anything else
    // consumes the response.
    assertSecureResponseUrl(response);

    if (!response.ok) {
      throw new Error(`${QUOTE_PROVIDER_LABELS[provider]} responded with status ${response.status}.`);
    }

    let data;
    try {
      data = await response.json();
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      throw new Error(`${QUOTE_PROVIDER_LABELS[provider]} returned an unexpected response.`);
    }

    const quote = parse(data);
    if (!quote) {
      throw new Error(`${QUOTE_PROVIDER_LABELS[provider]} returned an unexpected payload.`);
    }

    return { ...quote, source: QUOTE_PROVIDER_LABELS[provider] };
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error(`${QUOTE_PROVIDER_LABELS[provider]} timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
