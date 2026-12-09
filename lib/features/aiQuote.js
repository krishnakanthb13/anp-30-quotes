/**
 * @file aiQuote.js
 * @description AI quote note writer: prompts for a model and genre (dropdown or custom),
 * generates the extended quote with Gemini, then creates a note with it.
 */

import {
  PLUGIN_NAME,
  alert,
  createNote,
  deleteNote,
  generateStructuredFields,
  insertNoteContent,
  openNote,
  prompt,
  requireApiKey,
  setStatus
} from "../api/index.js";
import {
  AI_DISCLAIMER,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_TOPIC,
  ERROR_MESSAGE_MAX_LENGTH,
  EXTENDED_QUOTE_FIELDS,
  EXTENDED_QUOTE_SCHEMA,
  GEMINI_FLASH_LITE_CHAIN,
  TAG_QUOTES_REPORTS,
  buildGenreInputs,
  buildModelOptions,
  buildStructuredQuotePrompt,
  resolveTopic
} from "../constants.js";
import { normalizePromptResult, toBoolean } from "../utils/coerce.js";
import { buildNoteTitle } from "../utils/datetime.js";
import { buildQuoteNoteMarkdown, renderQuoteNote } from "../utils/markdown.js";
import { sanitizeInline } from "../utils/security.js";

/**
 * Alerts the user about a failure, sanitizing the upstream message first.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} summary - Fixed, trusted lead-in describing what failed.
 * @param {any} err - The caught error.
 * @returns {Promise<void>}
 */
async function alertFailure(app, summary, err) {
  const detail = sanitizeInline(err?.message, ERROR_MESSAGE_MAX_LENGTH);
  await alert(app, detail ? `${summary}\n\n${detail}` : summary, { preface: PLUGIN_NAME });
}

/**
 * Collects the model, genre, and brevity choice from the user.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<{ model: string, topic: string, keepSimple: boolean } | null>} - The choices, or null when cancelled.
 */
async function collectOptions(app) {
  const inputs = [
    {
      label: "Gemini Model variants",
      type: "select",
      options: buildModelOptions(),
      value: DEFAULT_GEMINI_MODEL
    },
    ...buildGenreInputs(),
    {
      label: "Keep It Simple (Default: Extensive!)",
      type: "checkbox"
    }
  ];
  const result = await prompt(app, AI_DISCLAIMER, { inputs });
  const values = normalizePromptResult(result, inputs);
  if (!values) return null;

  // Values are positional; `normalizePromptResult` also supports label-keyed object results.
  const [model, genre, custom, keepSimple] = values;
  return {
    model: model || DEFAULT_GEMINI_MODEL,
    topic: resolveTopic(genre, custom),
    keepSimple: toBoolean(keepSimple)
  };
}

/**
 * Generates a quote with Gemini and writes it into a new note under `-reports/-quotes`.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<void>}
 */
export async function runAiQuote(app) {
  const apiKey = await requireApiKey(app);
  if (!apiKey) return;

  let options;
  try {
    options = await collectOptions(app);
  } catch (err) {
    await alertFailure(app, "Could not read your quote options.", err);
    return;
  }

  if (!options) {
    await alert(app, "Operation has been cancelled. Tata! Bye Bye! Cya!", { preface: PLUGIN_NAME });
    return;
  }

  setStatus(app, "Generating your quote note…");

  let fields;
  let modelUsed = options.model;
  try {
    // The user's model choice goes first, then the Flash Lite backups.
    const models = [options.model, ...GEMINI_FLASH_LITE_CHAIN.filter((m) => m !== options.model)];

    fields = await generateStructuredFields({
      apiKey,
      models,
      fields: EXTENDED_QUOTE_FIELDS,
      responseSchema: EXTENDED_QUOTE_SCHEMA,
      prompt: buildStructuredQuotePrompt({ topic: options.topic, keepSimple: options.keepSimple }),
      onModelUsed: (used) => {
        modelUsed = used;
      }
    });
  } catch (err) {
    setStatus(app, "");
    await alertFailure(app, "Quote generation failed.", err);
    return;
  }

  const modelLabel = modelUsed !== options.model ? `${modelUsed} (fallback from ${options.model})` : modelUsed;
  const title = buildNoteTitle(options.topic, DEFAULT_TOPIC);
  const markdown = buildQuoteNoteMarkdown(
    renderQuoteNote({ ...fields, topic: options.topic }),
    {
      topic: options.topic,
      keepSimple: options.keepSimple,
      model: modelLabel
    }
  );

  setStatus(app, "Saving your quote note…");

  let uuid;
  try {
    uuid = await createNote(app, title, [TAG_QUOTES_REPORTS]);
    await insertNoteContent(app, uuid, markdown);
  } catch (err) {
    setStatus(app, "");
    let summary = "Could not create the quote note.";
    if (uuid) {
      summary = `Could not write the quote into the new note (${uuid}).`;
      try {
        const deleted = await deleteNote(app, uuid);
        summary +=
          deleted === false ? " An empty note may have been left behind." : " The empty note was removed.";
      } catch {
        summary += " An empty note may have been left behind.";
      }
    }
    await alertFailure(app, summary, err);
    return;
  }

  setStatus(app, "");

  try {
    await openNote(app, uuid);
  } catch (err) {
    await alertFailure(app, "Quote saved, but the note could not be opened.", err);
    return;
  }

  await alert(app, "Operation has been Completed. You can start with your Quote Exploration on the mentioned genre.", {
    preface: PLUGIN_NAME
  });
}
