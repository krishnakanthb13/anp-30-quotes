/**
 * @file security.js
 * @description Defensive helpers for untrusted input: single-line text sanitizing for
 * third-party payloads, and transport verification for followed redirects. No app.* calls.
 */

// C0/C1 control characters plus bidi overrides (Trojan Source) and line separators.
// Matching control characters is the point here, hence the lint suppression.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202F\u2066-\u2069]/g;

/**
 * Collapses untrusted text onto a single line and caps its length.
 *
 * Provider payloads are interpolated into markdown, where a newline would start a new
 * block (a heading, list, or code fence) and break out of the layout we own. Removing
 * every line break keeps the text inline, so it can only ever be content.
 *
 * @param {any} value - Candidate text from an untrusted source.
 * @param {number} [maxLength=500] - Maximum characters kept before truncating.
 * @returns {string} - Single-line text, or an empty string for non-strings.
 */
export function sanitizeInline(value, maxLength = 500) {
  if (typeof value !== "string") return "";

  const cleaned = value.replace(UNSAFE_CHARS, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;

  // Slice on code points, not UTF-16 units. A plain string slice could split an emoji
  // or other astral character in half and render as mojibake.
  const truncated = Array.from(cleaned).slice(0, Math.max(0, maxLength - 1)).join("");

  return `${truncated.trimEnd()}…`;
}

/**
 * Safely trims a value that is expected to be a string.
 *
 * User-editable settings and prompt selections are not guaranteed to be strings, so
 * `(value || "").trim()` would throw a TypeError deep inside a formatting helper. This
 * returns an empty string instead, letting the caller's existing fallback take over.
 *
 * @param {any} value - Candidate string.
 * @returns {string} - The trimmed string, or an empty string for non-strings.
 */
export function trimText(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Verifies that a followed redirect chain ended on `https:`.
 *
 * `fetch` follows cross-origin redirects by default, and a downgrade to `http:` would
 * expose the request. The final URL is authoritative, so it is checked after the request
 * rather than trusting the configured endpoint alone. Responses without a URL (test
 * doubles) are left alone; real responses always carry one.
 *
 * @param {object} response - A `fetch` response.
 * @returns {void}
 * @throws {Error} - When the final URL is unparsable or not `https:`.
 */
export function assertSecureResponseUrl(response) {
  const finalUrl = response?.url;
  if (typeof finalUrl !== "string" || !finalUrl) return;

  let protocol;
  try {
    protocol = new URL(finalUrl).protocol;
  } catch {
    throw new Error("The provider returned a response with a malformed URL.");
  }

  if (protocol !== "https:") {
    throw new Error("The provider redirected to an insecure (non-HTTPS) URL. Request blocked.");
  }
}
