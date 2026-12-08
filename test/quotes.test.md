# Test Report — Quotes (anp-30-quotes)

**Date**: 2026-12-08 **Runner**: Jest (ESM, `--experimental-vm-modules`) **Command**: `node --experimental-vm-modules node_modules/jest/bin/jest.js anp-30-quotes --verbose`

| Metric               | Result        |
| :------------------- | :------------ |
| Total test suites    | 6 ✅          |
| Total tests          | 156           |
| Passed               | 156 ✅        |
| Failed               | 0 ❌          |
| Skipped              | 0 ⚠️          |
| Statements covered   | 99.28%        |
| Branch covered       | 92.81%        |
| Lines covered        | 100%          |
| Confidence Score     | 9 / 10        |
| Regression Coverage  | Yes           |

## Suite breakdown

| Suite                     | Tests | Focus                                                            |
| :------------------------ | ----: | :--------------------------------------------------------------- |
| `gemini.test.js`          |    44 | REST client, retry/fallback, structured output, redirect+timeout  |
| `utils.test.js`           |    30 | Datetime stamp, note title, markdown render, genres, prompts        |
| `plugin.test.js`          |    24 | Plugin entry: all 3 `insertText` actions + `AI Quote Note`          |
| `amplenote.test.js`       |    21 | `app.*` wrappers, `requireApiKey`, `insertMarkdownOrFallback`      |
| `security.test.js`        |    19 | `sanitizeInline`, `trimText`, `assertSecureResponseUrl`            |
| `quotes.test.js`          |    18 | Provider parsers, `fetchRandomQuote`, sanitizing, timeouts          |

## Coverage

| File                    | % Stmts | % Branch | % Funcs | % Lines |
| :---------------------- | ------: | -------: | ------: | ------: |
| All files               |   99.28 |    92.81 |   96.55 |     100 |
| `quotes.js`             |     100 |      100 |     100 |     100 |
| `lib/constants.js`      |     100 |      100 |     100 |     100 |
| `lib/api/amplenote.js`  |     100 |      100 |     100 |     100 |
| `lib/api/gemini.js`     |   98.92 |    93.84 |   93.75 |     100 |
| `lib/api/quotes.js`     |   96.55 |    96.15 |      75 |     100 |
| `lib/api/index.js`      |       0 |        0 |       0 |       0 |
| `lib/features/aiQuote.js`      | 100 | 80  | 100 | 100 |
| `lib/features/inlineAiQuote.js` | 100 | 75 | 100 | 100 |
| `lib/features/randomQuote.js`  | 100 | 50 | 100 | 100 |
| `lib/utils/datetime.js` |     100 |    66.66 |     100 |     100 |
| `lib/utils/markdown.js` |     100 |    78.94 |     100 |     100 |
| `lib/utils/security.js` |     100 |      100 |     100 |     100 |

`lib/api/index.js` reports 0% because it is a pure re-export barrel — imported by the features, but it contributes no executable statements of its own.

## Regression coverage

The documented past bugs all have a guarding test:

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

## Gap-filling added in this pass

Coverage was 96.37% statements / 86.82% branches before. Added:

- **`test/amplenote.test.js` (new, 21 tests)** — the `app.*` wrapper layer had no test file at all. `insertMarkdownOrFallback` is the regression-prone seam (the `replaceSelection` vs. raw-string fallback that Amplenote backslash-escapes), so it now has 7 targeted tests including throw-fallback and `this`-binding.
- **Gemini timeout path** — the `AbortError` → 504 branch and the network-failure → status 0 branch were completely uncovered. Both now tested, including that a timeout is `isRetryable` so a fallback model is tried.
- **Unparsable response body** — `response.json()` throwing is swallowed to `data = null`; now asserted.
- **Empty `quote` in structured output** — the second guard in `generateStructuredFields`.
- **Provider timeout** — `fetchRandomQuote`'s `AbortError` branch, naming the provider.
- **Note-write failure** — `createNote` succeeding but `insertNoteContent` throwing, which must alert "Could not save the generated quote." without navigating.

## Bugs fixed in this pass

Three real defects were fixed. Each fix is guarded by a test, and each was verified load-bearing by reverting it and confirming the tests fail.

**1. `getApiKey()` threw on a non-string setting** — `lib/api/amplenote.js:22`. The setting comes from a hand-editable metadata table, so it is not guaranteed to be a string. `(42 || "").trim()` threw a `TypeError`, which surfaced as an unhandled error from every AI action instead of the "No Gemini API key found" alert. Now typeof-guarded via `trimText()`.

**2. `sanitizeInline()` split surrogate pairs** — `lib/utils/security.js:31`. Truncating with `.slice()` cut emoji and other astral characters in half, producing lone surrogates (mojibake). Now slices on code points with `Array.from(...)`.

**3. `.trim()` on user-editable strings across the formatting path** — `resolveTopic`, `buildNoteTitle`, `renderQuoteNote`, `buildQuoteNoteMarkdown`, `toSentences`. Same `(value || "").trim()` hazard as #1: a non-string genre, topic, or note body would throw inside a pure helper. All now use the shared `trimText()` from `lib/utils/security.js`, which returns `""` so each caller's existing fallback takes over.

Note on #3: the `genre`/`custom` values come from a `select`/`text` prompt and the note body from the model, so reaching this in practice needs a malformed payload rather than a normal user action. Fixed anyway because the failure mode is silent — the note simply never appears.

## Notes

- 156 tests, all passing. No `test.failing` remains; the defect it tracked is fixed and the assertion is now part of the normal suite.
- Remaining uncovered branches are `||` fallbacks for already-handled states (`aiQuote.js:45,75`, `gemini.js:162,235-236,278`), a defensive `randomQuote.js:26` branch, and `datetime.js:16`'s zero-padding path.
- `lib/utils/security.js` is 100% across statements, branches, functions, and lines.
- Commit `test/` — these files are the source of truth before bundling.
