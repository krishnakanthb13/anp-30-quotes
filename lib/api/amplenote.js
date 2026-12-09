/**
 * @file amplenote.js
 * @description Thin wrappers around the Amplenote `app.*` interface. This is the
 * only module besides the entry point that may touch `app`.
 */

import { PLUGIN_NAME, SETTING_API_KEY } from "../constants.js";

const MISSING_API_KEY_MESSAGE =
  'No Gemini API key found. Add a "Gemini API Key" setting to this plugin note (get one at https://aistudio.google.com/app/apikey), then try again.';

/**
 * Reads the Gemini API key from the plugin settings.
 *
 * The setting comes from a hand-editable metadata table, so it is not guaranteed to be
 * a string. Coercing through `.trim()` directly would throw a TypeError and surface as
 * an unhandled error from every AI action instead of the "no API key" alert.
 *
 * @param {object} app - Amplenote API object.
 * @returns {string} - The trimmed key, or an empty string when unset or not a string.
 */
export function getApiKey(app) {
  const value = app?.settings?.[SETTING_API_KEY];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Reads the API key, alerting the user once when it is missing.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<string|null>} - The key, or null after alerting when unset.
 */
export async function requireApiKey(app) {
  const apiKey = getApiKey(app);
  if (apiKey) return apiKey;

  await alert(app, MISSING_API_KEY_MESSAGE, { preface: PLUGIN_NAME });
  return null;
}

/**
 * Shows a message to the user.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} message - Message body.
 * @param {object} [options] - Extra `app.alert` options (e.g. `preface`, `actions`).
 * @returns {Promise<any>} - The selected action value, or null when dismissed.
 */
function requireAppMethod(app, method) {
  if (typeof app?.[method] !== "function") {
    throw new Error(`Amplenote API method "app.${method}" is unavailable.`);
  }
  return app[method].bind(app);
}

export async function alert(app, message, options = {}) {
  return requireAppMethod(app, "alert")(message, options);
}

export function setStatus(app, message) {
  const setStatusFn = app?.context?.setStatus;
  if (typeof setStatusFn !== "function") return;
  try {
    setStatusFn.call(app.context, message);
  } catch {
    // Status is purely cosmetic; ignore failures.
  }
}

/**
 * Prompts the user with input fields.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} message - Prompt message.
 * @param {object} options - `app.prompt` options including `inputs`.
 * @returns {Promise<any>} - The collected values, or null when cancelled.
 */
export async function prompt(app, message, options) {
  return requireAppMethod(app, "prompt")(message, options);
}

/**
 * Creates a note with the given name and tags.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} name - Note title.
 * @param {string[]} tags - Tags to apply.
 * @returns {Promise<string>} - UUID of the new note.
 */
export async function createNote(app, name, tags) {
  return requireAppMethod(app, "createNote")(name, tags);
}

/**
 * Appends markdown content to an existing note.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} uuid - Target note UUID.
 * @param {string} content - Markdown to insert.
 * @returns {Promise<void>}
 */
export async function insertNoteContent(app, uuid, content) {
  return requireAppMethod(app, "insertNoteContent")({ uuid }, content, { atEnd: true });
}

export async function deleteNote(app, uuid) {
  if (typeof uuid !== "string" || !uuid.trim()) {
    throw new Error("Cannot delete note: missing target note UUID.");
  }
  return requireAppMethod(app, "deleteNote")({ uuid });
}

/**
 * Inserts markdown at the cursor, preferring the editor's `replaceSelection` so the
 * host does not backslash-escape markdown syntax. Returns `null` once the content has
 * been inserted directly, or the markdown for the host to insert as a fallback.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} markdown - Markdown to insert.
 * @returns {Promise<string|null>} - null when inserted, otherwise the markdown to insert.
 */
export async function insertMarkdownOrFallback(app, markdown) {
  const replaceSelection = app?.context?.replaceSelection;

  if (typeof replaceSelection === "function") {
    try {
      const replaced = await replaceSelection.call(app.context, markdown);
      if (replaced !== false) return null;
    } catch {
      // Fall through and let the host insert the markdown instead.
    }
  }

  return markdown;
}

/**
 * Navigates the client to the given note.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} uuid - Target note UUID.
 * @returns {Promise<void>}
 */
export async function openNote(app, uuid) {
  await requireAppMethod(app, "navigate")(`https://www.amplenote.com/notes/${encodeURIComponent(uuid)}`);
}
