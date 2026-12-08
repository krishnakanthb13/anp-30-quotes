/**
 * @file datetime.js
 * @description Pure date/time formatting helpers for quote note names. No app.* calls.
 */

import { trimText } from "./security.js";

const pad = (value) => String(value).padStart(2, "0");

/**
 * Builds a compact `YYMMDD_HHMMSS` stamp used in generated note titles.
 *
 * @param {Date} [date=new Date()] - The moment to stamp.
 * @returns {string} - The stamp, e.g. `261208_143012`.
 */
export function formatStamp(date = new Date()) {
  const yymmdd = `${pad(date.getFullYear() % 100)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const hhmmss = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${yymmdd}_${hhmmss}`;
}

/**
 * Builds the note title for an AI-generated quote: `<Topic> — <stamp>`.
 *
 * @param {string} topic - The genre/topic supplied by the user (may be empty).
 * @param {string} fallback - Title used when the topic is blank.
 * @param {Date} [date=new Date()] - The moment to stamp.
 * @returns {string} - The composed note title.
 */
export function buildNoteTitle(topic, fallback, date = new Date()) {
  const subject = trimText(topic) || fallback;
  return `${subject} — ${formatStamp(date)}`;
}
