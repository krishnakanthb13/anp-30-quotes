# Test Report — Quotes (anp-30-quotes)

**Date**: 2026-12-08 **Runner**: Jest (ESM, `--experimental-vm-modules`) **Command**: `node --experimental-vm-modules node_modules/jest/bin/jest.js anp-30-quotes --verbose`

| Metric               | Result        |
| :------------------- | :------------ |
| Total test suites    | 6 ✅          |
| Total tests          | 178           |
| Passed               | 178 ✅        |
| Failed               | 0 ❌          |
| Skipped              | 0 ⚠️          |
| Statements covered   | 99.04%        |
| Branch covered       | 93.67%        |
| Lines covered        | 100%          |
| Confidence Score     | 9 / 10        |
| Regression Coverage  | Yes           |

## Suite breakdown

| Suite                     | Tests | Focus                                                            |
| :------------------------ | ----: | :--------------------------------------------------------------- |
| `gemini.test.js`          |    53 | REST client, retry/fallback, structured output, redirect+timeout  |
| `utils.test.js`           |    35 | Datetime stamp, note title, markdown render, genres, prompts        |
| `plugin.test.js`          |    26 | Plugin entry: all 3 `insertText` actions + `AI Quote Note`          |
| `security.test.js`        |    23 | `sanitizeInline`, `trimText`, `assertSecureResponseUrl`            |
| `quotes.test.js`          |    20 | Provider parsers, `fetchRandomQuote`, sanitizing, timeouts          |
| `amplenote.test.js`       |    21 | `app.*` wrappers, `requireApiKey`, `insertMarkdownOrFallback`      |

## Coverage

| File                    | % Stmts | % Branch | % Funcs | % Lines |
| :---------------------- | ------: | -------: | ------: | ------: |
| All files               |   99.04 |    93.67 |   96.77 |     100 |
| `quotes.js`             |     100 |      100 |     100 |     100 |
| `lib/constants.js`      |     100 |      100 |     100 |     100 |
| `lib/api/amplenote.js`  |     100 |      100 |     100 |     100 |
| `lib/api/gemini.js`     |   99.06 |    95.83 |   94.44 |     100 |
| `lib/api/quotes.js`     |   93.93 |    92.85 |      75 |     100 |
| `lib/api/index.js`      |       0 |        0 |       0 |       0 |
| `lib/features/aiQuote.js`      | 100 | 83.33 | 100 | 100 |
| `lib/features/inlineAiQuote.js` | 100 | 75 | 100 | 100 |
| `lib/features/randomQuote.js`  | 100 | 50 | 100 | 100 |
| `lib/utils/datetime.js` |     100 |       75 |     100 |     100 |
| `lib/utils/markdown.js` |     100 |    94.11 |     100 |     100 |
| `lib/utils/security.js` |     100 |      100 |     100 |     100 |

`lib/api/index.js` reports 0% because it is a pure re-export barrel — imported by the features, but it contributes no executable statements of its own.

## Regression coverage

The documented past defects all have a guarding test:

| Past defect                                         | Guarding test                                              |
| :-------------------------------------------------- | :--------------------------------------------------------- |
| `app.insertContent` (non-existent API) never wrote    | `creates a timestamped tagged note, writes the quote…`      |
| Doubled label `"Stoic Quotes Quotes"`                | `does not duplicate the provider name in the error preface`  |
| Stoic `Failed to fetch` (307 redirect / CORS)        | `calls the www Stoic host directly (no CORS-blocking redirect)` |
| Gemini 503 high demand                               | `falls back to a backup model when the chosen one is overloaded` |
| Prompt called for the prompt-free inline action      | `never prompts - it inserts immediately`                    |
| `Random Topic` literal sent to the model             | `Random Topic sends a concrete genre, never the placeholder text` |
| Surface markdown instead of structured JSON           | `requests structured fields rather than formatted markdown`  |
| Unhandled rejection from `app.prompt`                | `reports a prompt that throws instead of rejecting the action` |
| Redirect downgrade to `http:`                        | `rejects a redirect that downgraded to http` (both clients)  |
| Provider text injecting markdown blocks             | `collapses newlines so provider text cannot inject markdown blocks` |
| Network failures (status 0) not retried despite docs | `retries a network failure on the same model and then succeeds` |
| Gemini output injecting markdown into the note       | `sanitizes the quote and author so model output cannot inject markdown` |
| Custom requirement reaching prompt/title uncapped    | `resolveTopic sanitizes and caps the custom requirement`      |
| Body read escaping the request timeout               | `reports a body read that stalls past the timeout as a 504`   |
| MAX_TOKENS truncation reported as "empty response"   | `explains an empty response caused by the output token limit` |
| Retired models selectable in the picker              | `model options hide retired and shutting-down models`         |
| Raw `SyntaxError` surfacing on a non-JSON body       | `throws a readable error when the body is not JSON`           |
| Downgrade check losing to the HTTP status check      | `rejects a downgraded redirect even when the response is an error` |
| Misleading "could not save" on create/navigate fail  | `reports a note-creation failure distinctly` / `reports a navigation failure as saved…` |

## Audit #3 pass (2026-12-08) — full-code audit fixes

A full code audit (`ds.md`) found 3 bugs, 9 edge cases, and 7 consistency issues. All were fixed in this pass and every fix is guarded by a regression test. Highlights:

- **Network failures retried again** — `RETRYABLE_STATUSES` now includes status `0`, matching the long-documented behaviour and letting transient `ECONNREFUSED`/offline blips survive the fallback chain instead of aborting it.
- **Model output is sanitized like provider output** — every structured field goes through `sanitizeInline()` with per-field caps (`QUOTE_TEXT_MAX_LENGTH`, `QUOTE_AUTHOR_MAX_LENGTH`, `QUOTE_PROSE_MAX_LENGTH`), so a model answer can no longer inject headings, lists, or blockquotes into the note. The resolved topic is sanitized and capped (`TOPIC_MAX_LENGTH`, 120) before it reaches the prompt, note title, heading, or footer.
- **Timeout now covers the body read** — the abort timer is cleared only after the response has been parsed; a stalled body aborts as a 504 instead of hanging the action forever.
- **Diagnosed empty responses** — `finishReason: MAX_TOKENS` and mid-generation safety blocks get their own messages instead of a generic "empty response". The inline token budget was raised 256 → 512 so reasoning models keep headroom for the visible answer.
- **Fenced-JSON tolerance** — a ` ```json ` wrapper around structured output no longer fails the run as "not valid JSON".
- **Partial-failure states corrected** — note-create, note-write, and navigation failures report distinctly; a write failure names the created note UUID instead of claiming nothing was saved, and a navigation failure says "Quote saved" instead of "could not save".
- **Retired models hidden** from the picker (`legacy: true`), so a retired or shutting-down model cannot be selected and hard-fail at request time.
- **All four harm categories** (`HARASSMENT`, `HATE_SPEECH`, `SEXUALLY_EXPLICIT`, `DANGEROUS_CONTENT`) are now set to `BLOCK_LOW_AND_ABOVE`.
- **Sanitizer hardening** — soft hyphen, BOM, Arabic letter mark, and Mongolian vowel separator are stripped without leaving gaps; zero-width joiner/non-joiner are preserved so emoji sequences and script conjuncts survive; `maxLength <= 0` returns `""` instead of `"…"`.
- **Sentence splitting no longer uses regex lookbehind**, which older Safari builds reject at parse time — a failure mode that would take the whole bundle down, not just the helper.
- **Empty model list** rejects with a clear error instead of "Tried: . All attempts were…".
- `package.json` metadata updated: the dead `RealInspire` provider references are gone.

## Previous passes

The earlier gap-filling pass added `test/amplenote.test.js` (21 tests) and covered the Gemini timeout/network branches, unparsable bodies, empty-quote guards, and the note-write failure path. It fixed three defects: `getApiKey()` throwing on non-string settings, `sanitizeInline()` splitting surrogate pairs, and raw `.trim()` on user-editable strings across the formatting path — each now guarded by a test.

## Notes

- 178 tests, all passing. No `test.failing` remains.
- Remaining uncovered branches are `||`/`??` fallbacks for already-handled states, the defensive alert branches in `randomQuote.js`/`inlineAiQuote.js`, and `datetime.js:16`'s zero-padding path.
- `lib/utils/security.js` is 100% across statements, branches, functions, and lines.
- Commit `test/` — these files are the source of truth before bundling.
