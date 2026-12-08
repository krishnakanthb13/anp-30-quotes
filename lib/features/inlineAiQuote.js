/**
 * @file inlineAiQuote.js
 * @description AI quote inserted at the cursor. Unlike the note generator it asks no
 * questions - it requests a single random-topic quote from Gemini using structured JSON
 * and inserts it with its author. All prompting lives in the `appOption` flow.
 */

import { PLUGIN_NAME, alert, generateStructuredQuote, insertMarkdownOrFallback, requireApiKey } from "../api/index.js";
import { ERROR_MESSAGE_MAX_LENGTH, INLINE_QUOTE_SCHEMA, buildInlineQuotePrompt, pickRandomTopic } from "../constants.js";
import { formatQuoteMarkdown } from "../utils/markdown.js";
import { sanitizeInline } from "../utils/security.js";

/**
 * Generates a single quote with Gemini and inserts it at the cursor. Never prompts;
 * each invocation picks a concrete random topic so the model never receives the
 * "Random Topic" placeholder.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<string|null>} - null when inserted, otherwise the markdown fallback.
 */
export async function runInlineAiQuote(app) {
  const apiKey = await requireApiKey(app);
  if (!apiKey) return null;

  try {
    const { quote, author } = await generateStructuredQuote({
      apiKey,
      prompt: buildInlineQuotePrompt({ topic: pickRandomTopic() }),
      responseSchema: INLINE_QUOTE_SCHEMA
    });

    return await insertMarkdownOrFallback(app, formatQuoteMarkdown(quote, author));
  } catch (err) {
    const detail = sanitizeInline(err?.message, ERROR_MESSAGE_MAX_LENGTH);
    await alert(app, detail ? `Quote generation failed.\n\n${detail}` : "Quote generation failed.", {
      preface: PLUGIN_NAME
    });
    return null;
  }
}
