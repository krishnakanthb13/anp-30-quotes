/**
 * @file quotes.js
 * @description Amplenote Plugin: Quotes (anp-30-quotes)
 * Inserts free random quotes (DummyJSON, Stoic Quotes) or an AI-generated quote at the
 * cursor, and writes an extended AI quote note powered by Gemini.
 *
 * @author Krishna Kanth B
 */

import { runAiQuote } from "./lib/features/aiQuote.js";
import { runInlineAiQuote } from "./lib/features/inlineAiQuote.js";
import { runDummyJsonQuote, runStoicQuote } from "./lib/features/randomQuote.js";

const plugin = {
  insertText: {
    "DummyJSON Quote": runDummyJsonQuote,
    "Stoic Quote": runStoicQuote,
    "AI Quote": runInlineAiQuote
  },

  appOption: {
    "AI Quote Note": runAiQuote
  }
};

export default plugin;
