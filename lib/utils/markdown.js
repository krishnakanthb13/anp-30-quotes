/**
 * @file markdown.js
 * @description Pure markdown builders for quote alerts and generated quote notes. No app.* calls.
 */

import { DEFAULT_TOPIC, NO_PROSE_FALLBACK, NO_STEPS_FALLBACK } from "../constants.js";
import { escapeMarkdownInline, trimText } from "./security.js";

/**
 * Builds the markdown inserted into the note for a fetched quote: a blockquote with
 * the quote body and its author. Intentionally omits the provider/source line.
 *
 * @param {string} text - The quote body.
 * @param {string} author - The attributed author.
 * @returns {string} - Blockquote markdown.
 */
export function formatQuoteMarkdown(text, author) {
  return `> “${escapeMarkdownInline(text)}”\n>\n> — **${escapeMarkdownInline(author)}**`;
}

/**
 * Wraps a sentence into a bullet point.
 *
 * @param {string} text - The bullet text.
 * @param {number} [depth=0] - Nesting level; each level adds two spaces.
 * @returns {string} - A markdown bullet line.
 */
function bullet(text, depth = 0) {
  return `${"  ".repeat(depth)}- ${text}`;
}

/**
 * Builds a bulleted section: a bold label followed by its bullet points.
 *
 * @param {string} label - Section label, used as the parent bullet.
 * @param {string[]} items - Child bullet points.
 * @returns {string} - The rendered section.
 */
function bulletSection(label, items) {
  const lines = [bullet(`**${label}**`)];
  for (const item of items) lines.push(bullet(item, 1));
  return lines.join("\n");
}

/**
 * Splits a prose answer into sub-bullets on sentence boundaries, so narrative
 * fields still render as a hierarchy instead of one long line. The pattern avoids
 * regex lookbehind, which older Safari builds reject at parse time and would take
 * the whole bundle down with it.
 *
 * @param {string} text - The prose to split.
 * @returns {string[]} - One entry per sentence.
 */
function toSentences(text) {
  return (trimText(text).match(/[^.!?]*[.!?]+|[^.!?]+$/g) || [])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

/**
 * Builds the note body from the structured quote fields. The layout is owned by us,
 * not by the model, so it stays consistent across models and runs. The quote itself
 * is a blockquote; the analysis sections are bullets with their content nested.
 *
 * @param {object} fields - Structured fields returned by the model.
 * @param {string} fields.quote - The quote text.
 * @param {string} fields.author - The attributed author.
 * @param {string} fields.meaning - What the quote means.
 * @param {string[]} fields.implementation - Concrete steps to apply it.
 * @param {string} fields.why - Why the quote exists.
 * @param {string} fields.topic - Topic used for the heading.
 * @returns {string} - The rendered note body.
 */
export function renderQuoteNote({ quote, author, meaning, implementation, why, topic }) {
  const heading = escapeMarkdownInline(trimText(topic) || DEFAULT_TOPIC);
  const attributed = escapeMarkdownInline(trimText(author) || "Unknown");
  const safeQuote = escapeMarkdownInline(quote);
  const steps = (Array.isArray(implementation) ? implementation : [implementation])
    .map((step) => escapeMarkdownInline(trimText(step)))
    .filter(Boolean);
  const meanings = toSentences(meaning).map((s) => escapeMarkdownInline(s)).filter(Boolean);
  const reasons = toSentences(why).map((s) => escapeMarkdownInline(s)).filter(Boolean);

  const sections = [
    bulletSection("Meaning", meanings.length ? meanings : [NO_PROSE_FALLBACK]),
    bulletSection("Implementation", steps.length ? steps : [NO_STEPS_FALLBACK]),
    bulletSection("Why", reasons.length ? reasons : [NO_PROSE_FALLBACK])
  ];

  return [`### ${heading}`, "", `> “${safeQuote}”`, ">", `> — **${attributed}**`, "", sections.join("\n\n")].join("\n");
}

/**
 * Appends the provenance footer to a rendered note body.
 *
 * @param {string} body - The rendered markdown body.
 * @param {object} params - Footer metadata.
 * @param {string} [params.topic] - Topic requested by the user.
 * @param {boolean} [params.keepSimple] - Whether brevity mode was enabled.
 * @param {string} params.model - The Gemini model id used.
 * @returns {string} - The full note markdown.
 */
export function buildQuoteNoteMarkdown(body, { topic, keepSimple, model }) {
  const subject = escapeMarkdownInline(trimText(topic) || DEFAULT_TOPIC);
  const safeModel = escapeMarkdownInline(trimText(model) || "");
  const footer = [
    "",
    `> Topic: ${subject}.`,
    `> Keep It Simple: ${keepSimple}.`,
    `> Model: ${safeModel}.`
  ].join("\n");

  return `${trimText(body)}\n${footer}`;
}
