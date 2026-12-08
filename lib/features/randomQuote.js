/**
 * @file randomQuote.js
 * @description Free random-quote feature: each provider is its own insertText entry,
 * so the quote is fetched and inserted at the cursor with a single click.
 */

import { alert, fetchRandomQuote, insertMarkdownOrFallback } from "../api/index.js";
import { ERROR_MESSAGE_MAX_LENGTH, FALLBACK_QUOTE, QUOTE_PROVIDER_LABELS, QUOTE_PROVIDERS } from "../constants.js";
import { formatQuoteMarkdown } from "../utils/markdown.js";
import { sanitizeInline } from "../utils/security.js";

/**
 * Fetches a quote from the given provider and inserts it at the cursor.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} provider - One of `QUOTE_PROVIDERS`.
 * @returns {Promise<string|null>} - null when inserted, otherwise the markdown fallback.
 */
async function insertQuoteFrom(app, provider) {
  try {
    const quote = await fetchRandomQuote(provider);
    return await insertMarkdownOrFallback(app, formatQuoteMarkdown(quote.text, quote.author));
  } catch (err) {
    // Upstream text is collapsed to one line and capped before reaching an alert.
    const detail = sanitizeInline(err?.message, ERROR_MESSAGE_MAX_LENGTH);
    await alert(app, detail ? `${FALLBACK_QUOTE}\n\n(${detail})` : FALLBACK_QUOTE, {
      preface: QUOTE_PROVIDER_LABELS[provider]
    });
    return null;
  }
}

/**
 * Inserts a random quote from DummyJSON at the cursor.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<string|null>} - null when inserted, otherwise the markdown fallback.
 */
export function runDummyJsonQuote(app) {
  return insertQuoteFrom(app, QUOTE_PROVIDERS.DUMMY);
}

/**
 * Inserts a random quote from Stoic Quotes at the cursor.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<string|null>} - null when inserted, otherwise the markdown fallback.
 */
export function runStoicQuote(app) {
  return insertQuoteFrom(app, QUOTE_PROVIDERS.STOIC);
}
