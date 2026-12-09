/**
 * @file index.js
 * @description Barrel for the API layer: Amplenote app wrappers and the free
 * quote providers. Gemini internals are imported from `./gemini.js` directly.
 */

export {
  getApiKey,
  requireApiKey,
  alert,
  prompt,
  createNote,
  deleteNote,
  insertNoteContent,
  insertMarkdownOrFallback,
  openNote,
  setStatus
} from "./amplenote.js";

export { PLUGIN_NAME } from "../constants.js";

export {
  generateContent,
  generateContentWithRetry,
  generateStructuredQuote,
  generateStructuredFields
} from "./gemini.js";

export { fetchRandomQuote } from "./quotes.js";
