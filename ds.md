# anp-30-quotes — Code Audit

Scope: `quotes.js`, `lib/**` (constants, api, features, utils), tests, build pipeline, docs. Date: 2026-12-08. **Status: all findings resolved** (see per-item notes below).

Final state: **178/178 tests passing** (was 156), ESLint and Prettier clean, bundle rebuilt (`build/quotes.compiled.js`, 24,506 bytes, verified in sync). Docs updated: `README.md`, `CODE_DOCUMENTATION.md`, `DESIGN_PHILOSOPHY.md`, `SECURITY.md` (Audit #3), `package.json`, and the checked-in reports `test/quotes.test.{md,txt,log}`.

Overall: the code was already defensively written — provider payloads sanitized, redirects HTTPS-verified, fetches timeout-bounded, API key in a header, injectable RNG, structured output with deterministic layout, fallback model chain. The audit found the gaps below; each is now fixed and guarded by a regression test.

---

## Bugs & integrity mismatches

### B1. Network failures (status 0) were NOT retried, while every doc claimed they were — **FIXED**
- `lib/api/gemini.js`: `RETRYABLE_STATUSES` now includes `0` ("transient overload, throttling, or a transport failure where the request never completed").
- Previously the `isRetryable()` JSDoc, `generateContentWithRetry()` JSDoc, and `CODE_DOCUMENTATION.md` all claimed network failures were retried; the set only had `429/500/502/503/504` and no test asserted status-0 retryability, so the mismatch survived CI.
- Fixed per the preferred option (code follows docs): transient `ECONNREFUSED`/offline blips now survive the retry/fallback chain instead of aborting it.
- Test: `retries a network failure on the same model and then succeeds` (also extended the `isRetryable` table test with status `0`).

### B2. Gemini model output was never sanitized before reaching note markdown — **FIXED**
- Provider quotes went through `sanitizeInline` (control chars stripped, single-line, capped); Gemini fields were only trimmed, then interpolated raw into `formatQuoteMarkdown` / `renderQuoteNote` — newlines or markdown in a model field could break out of the blockquote/bullet layout (heading/list/code-fence injection into the note).
- Fix: `normalizeField` and `generateStructuredQuote` now run every model field through `sanitizeInline` with per-field caps (`QUOTE_TEXT_MAX_LENGTH` 500 for `quote`, `QUOTE_AUTHOR_MAX_LENGTH` 80 for `author`, `QUOTE_PROSE_MAX_LENGTH` 800 for prose/steps).
- Tests: `sanitizes the quote and author so model output cannot inject markdown`, `caps oversized quote and author fields`, `sanitizes and caps every field before returning it`.

### B3. User-supplied `topic` was used raw in the prompt, note title, heading, and footer — **FIXED**
- `resolveTopic` returned the custom requirement with only `trimText` — no cap, no sanitize — which closed the loop with B2 (prompt-injected model text plus an uncapped topic could reshape a generated note, and a 500-char requirement became a 500-char note title).
- Fix: both `resolveTopic` inputs pass through `sanitizeInline(…, TOPIC_MAX_LENGTH)` (120). Prompt-injection into the model itself remains inherent to user-supplied prompt text and is accepted; the output is contained either way (B2).
- Test: `resolveTopic sanitizes and caps the custom requirement`.

---

## Edge cases

### E1. The Gemini timeout did not cover the response body read — **FIXED**
- `clearTimeout(timer)` ran right after `fetch` resolved (headers received); the subsequent `response.json()` was unbounded — a stalled body hung the action forever, and an aborted body read was misreported as "empty response".
- Fix: in `generateContent` the timer is cleared only after the body is parsed; both the request and the body read map `AbortError` to the 504 timeout error (`timeoutError` helper).
- Test: `reports a body read that stalls past the timeout as a 504`.

### E2. Empty/truncated model responses were undiagnosed — **FIXED**
- A response cut at `finishReason: MAX_TOKENS` (e.g. reasoning consuming the budget) or blocked mid-generation surfaced only as "Gemini returned an empty response".
- Fix: `describeEmptyResponse` inspects `candidates[0].finishReason` — `MAX_TOKENS` reports the output token limit, `SAFETY`/`RECITATION` report a blocked response. Inline token budget raised 256 → 512 (`GEMINI_INLINE_MAX_OUTPUT_TOKENS`) so reasoning models keep headroom for the visible answer. `thinkingConfig` was deliberately not added — it is model-family-specific and would make requests brittle across the catalog.
- Tests: `explains an empty response caused by the output token limit`, `explains an empty response blocked mid-generation` (budget pinned by `uses the inline token budget`).

### E3. `parseJsonObject` rejected code-fenced JSON — **FIXED**
- A ` ```json ` wrapper around structured output failed `JSON.parse` after the retry wrapper, so the run failed with no retry. Fix: the fence is stripped before parsing.
- Test: `parses a code-fenced JSON response`.

### E4. Empty `models` array produced a misleading error — **FIXED**
- The retry loop skipped and threw "Tried: . All attempts were overloaded or rate limited." Fix: `generateContentWithRetry` rejects up front with "No Gemini models configured."
- Test: `rejects an empty model list with a clear error`.

### E5. `sanitizeInline(value, 0)` returned `"…"` — **FIXED**
- Fix: `maxLength <= 0` returns `""`.
- Test: `returns an empty string when the cap is zero or negative`.

### E6. `pickRandomTopic` broke on out-of-range injected RNG — **FIXED**
- Only the top was clamped; a negative/`>1` source yielded `undefined`. Fix: clamp both ends.
- Test: `pickRandomTopic clamps out-of-range random sources`.

### E7. `runAiQuote` partial-failure states — **FIXED**
- Previously one `try/catch` wrapped save + navigation: a write failure hid the created note UUID and a navigation failure claimed "Could not save the generated quote." even though it saved.
- Fix: three distinct paths — create failure ("Could not create the quote note."), write failure (names the note UUID), navigation failure ("Quote saved, but the note could not be opened.").
- Tests: `reports a note-creation failure distinctly`, `reports a navigation failure as saved instead of losing the note`, `reports a note-write failure without losing the quote` (updated).

### E8. Non-JSON provider bodies leaked raw parser text — **FIXED**
- `fetchRandomQuote` mapped `response.json()` failures to a readable "<Provider> returned an unexpected response." (rethrowing `AbortError` so the timeout path still wins).
- Test: `throws a readable error when the body is not JSON`.

### E9. Security check ordering in `fetchRandomQuote` — **FIXED**
- `assertSecureResponseUrl` now runs before the `response.ok` check, so a downgrade redirect that also errors reports the security message, not "status 404".
- Test: `rejects a downgraded redirect even when the response is an error`.

---

## Consistency / metadata

### I1. `package.json` stale "RealInspire" references — **FIXED**
- Description and keywords now say Stoic Quotes / `stoic-quotes` (the `api.realinspire.live` provider is dead; README/CODE_DOCUMENTATION were already correct).

### I2. `describeError` reused `QUOTE_AUTHOR_MAX_LENGTH` for `blockReason` — **FIXED**
- Now capped with `ERROR_MESSAGE_MAX_LENGTH`, the error-string constant.

### I3. Safety settings covered only 2 of 4 harm categories — **FIXED**
- `SEXUALLY_EXPLICIT` and `DANGEROUS_CONTENT` added at `BLOCK_LOW_AND_ABOVE`; all four categories are now pinned (documented in CODE_DOCUMENTATION §2.4).
- Test: request body asserted to carry 4 safety settings.

### I4. Retired models were still selectable — **FIXED**
- New `buildModelOptions()` in `constants.js` filters `legacy: true` entries out of the picker (they stay in `GEMINI_MODELS` for documentation and the tests). Applied in `aiQuote.js`.
- Tests: `model options hide retired and shutting-down models` (unit), model picker assertions in `offers the model dropdown, genre dropdown, and custom field`.

### I5. `generateStructuredQuote` silently overrode `maxOutputTokens` — **FIXED**
- Now a destructured default (`maxOutputTokens = GEMINI_INLINE_MAX_OUTPUT_TOKENS`), so callers can override — consistent with `generateStructuredFields` respecting params.

### I6. Lookbehind regex was a load-time compatibility risk — **FIXED**
- `toSentences` used `(?<=[.!?])\s+`, which older Safari (< 16.4) rejects at *parse* time — with esbuild passing it through (no `target`), the whole bundle would fail to load. Replaced with a lookbehind-free match (`/[^.!?]*[.!?]+|[^.!?]+$/g`) with identical splitting behaviour (regression-tested by the existing sentence-splitting tests).
- Test: existing `splits prose fields into one sub-bullet per sentence` etc. cover the behaviour.

### I7. Sanitizer gaps — **FIXED**
- `U+00AD` (soft hyphen), `U+061C` (Arabic letter mark), `U+180E` (Mongolian vowel separator), `U+FEFF` (BOM) are now stripped *without leaving gaps* (`INVISIBLE_CHARS`); `U+200C`/`U+200D` (ZWNJ/ZWJ) are preserved so emoji sequences and script conjuncts aren't corrupted.
- Tests: `strips soft hyphens and BOMs without leaving gaps`, `strips the Arabic letter mark and Mongolian vowel separator`, `keeps zero-width joiner and non-joiner so emoji and scripts survive`.

---

## Quality improvements

1. **`collectOptions` positional coupling** — the `app.prompt` destructure is now annotated (`// `app.prompt` answers positionally, so this order must match the inputs above.`), and the model options moved to `buildModelOptions()` so the inputs array is assembled in one place. **Status: addressed** (Amplenote returns positional arrays; a length assertion would add noise without changing the failure mode).
2. **Placeholder bullets for prose sections** — `renderQuoteNote` now renders `NO_PROSE_FALLBACK` ("No details returned.") under Meaning/Why when the model returns empty prose, and a blank author renders `Unknown`. **Status: FIXED** — tests: `renders a placeholder when meaning or why is empty`, `falls back to Unknown when the author is blank`.
3. **`Accept: application/json`** added to provider fetches (pairs with E8). **Status: FIXED** — test: Accept header asserted in `returns a normalized quote tagged with its source`.
4. **Regression tests for the fixes** — added across `gemini.test.js` (+9), `utils.test.js` (+5), `security.test.js` (+4), `plugin.test.js` (+2), `quotes.test.js` (+2): 156 → 178 tests. **Status: FIXED**.
5. **`AbortSignal.timeout()` instead of manual `AbortController`** — **Status: declined**. It would raise the minimum runtime (Safari 16+) exactly while I6 is lowering the floor for older webviews; the shared `timeoutError` helper removes the duplication that made the boilerplate worth consolidating.

---

## Verified-good (no action needed)

- Provider payloads: control chars stripped, single-line, capped (500/80), author fallback "Unknown" — well tested, including markdown-injection attempts.
- HTTPS redirect verification (`assertSecureResponseUrl`) on both Gemini and provider calls.
- API key never in URLs; key read is type-safe against hand-edited settings tables.
- Retry/fallback chain ordering (user model → Flash Lite) and hard-fail-fast for auth/safety.
- Deterministic note layout: schema-driven fields assembled on our side, not trusting model prose.
- Tests (178) pass; `build/quotes.compiled.js` is in sync with `lib/**`.

---

## Appendix — fixing pass summary

- Source fixes: `lib/constants.js`, `lib/utils/security.js`, `lib/utils/markdown.js`, `lib/api/gemini.js`, `lib/api/quotes.js`, `lib/features/aiQuote.js`, `package.json`.
- Validation: `npm test` 178/178 (6 suites), coverage 99.04% stmts / 93.67% branch / 100% lines (`security.js` 100/100/100/100), `eslint` + `prettier --check` clean, bundle rebuilt and spot-checked for the new code paths.
- Docs/reports updated: `README.md`, `CODE_DOCUMENTATION.md`, `DESIGN_PHILOSOPHY.md`, `SECURITY.md` (Audit #3), `test/quotes.test.md`, `test/quotes.test.txt`, `test/quotes.test.log` (regenerated from `jest --verbose`).

---

## Cross-Plugin Sync Pass (2026-12-09 · `v0.0.14`–`v0.0.18`)

Hardened `anp-30-quotes` to full parity across Gemini transport, prompt/Markdown security, host coercion, and transactional note UX:

- **Critical Reliability Fixes (`v0.0.14`):**
  - Added `warrantsModelFallback(err)` (`404` and `400` matching `/not found|not supported/i`) in `lib/api/gemini.js` so retired/unknown models fall back through `GEMINI_FLASH_LITE_CHAIN` instead of throwing immediately.
  - Added `GEMINI_TOTAL_TIMEOUT_MS` (`90,000 ms`) overall deadline in `lib/constants.js` and `generateContentWithRetry()`, clamping per-attempt timeouts to `Math.min(timeoutMs, remaining)`.
  - Added `part?.thought !== true` filtering in `extractText()` so thinking summaries never leak into JSON parsing.
  - Added `onModelUsed` tracking in `generateContentWithRetry()` and updated `lib/features/aiQuote.js` so the note footer stamps `${modelUsed} (fallback from ${options.model})` when a backup model succeeds.
- **Transport, Coercion & Security Hardening (`v0.0.14`–`v0.0.15`):**
  - Added `assertHttpsUrl(url)` pre-fetch validation (`lib/utils/security.js` + `gemini.js`), `withTimeout(response.json(), remaining)` body-read guard, `parseRetryAfter()` (`429` `Retry-After` capped at `GEMINI_MAX_RETRY_DELAY_MS = 15,000 ms`), and `504` fast-failover.
  - Added `lib/utils/coerce.js` (`normalizePromptResult`, `toBoolean`) so `collectOptions()` handles array, label-keyed object, and string-boolean host responses.
  - Added `<topic>` tag prompt-injection isolation (`<>` stripped + subject-matter-only instruction) in `buildStructuredQuotePrompt` and `buildInlineQuotePrompt`, and escaped all rendered note fields via `escapeMarkdownInline()` in `lib/utils/markdown.js`.
- **UX & Verification (`v0.0.14`, `v0.0.16`–`v0.0.18`):**
  - Added `requireAppMethod`, non-blocking `setStatus()` (replacing the modal `"Operation has started..."` alert), `encodeURIComponent(uuid)` in `openNote`, and transactional `deleteNote()` rollback in `aiQuote.js` on `insertNoteContent` failure.
  - Verified **6 suites / 179 tests passing**, ESLint clean, `build/quotes.compiled.js` rebuilt, and `README.md`, `CODE_DOCUMENTATION.md`, `DESIGN_PHILOSOPHY.md`, `SECURITY.md`, and `test/quotes.test.{log,md,txt}` updated.

### Sync Checklist (Phases 1–3)

#### Phase 1: Critical Reliability & Bug Fixes (Completed)
- [x] **`anp-30`**: Add `warrantsModelFallback` (404 & 400 "not found/supported") to `lib/api/gemini.js`.
- [x] **`anp-30` & `anp-31`**: Add `GEMINI_TOTAL_TIMEOUT_MS` / `totalBudgetMs` (90s) deadline + `Math.min(perAttemptTimeoutMs, remaining)` to `generateContentWithRetry`.
- [x] **`anp-30` & `anp-33`**: Add `part?.thought !== true` filter to `extractText` in `lib/api/gemini.js`.
- [x] **`anp-30` & `anp-33`**: Log `${modelUsed} (fallback from ${options.model})` in the note footer when fallback occurs.
- [x] **`anp-32`**: Fix `buildInputNotices` to count `Array.from(sanitizeInline(custom, Number.MAX_SAFE_INTEGER)).length` instead of UTF-16 `.length`.

#### Phase 2: Transport, Security & Coercion Parity (Completed)
- [x] **`anp-30`, `anp-31`, `anp-33`**: Port `withTimeout(response.json(), remaining)` and `parseRetryAfter` (429 `Retry-After` header) from `anp-32`.
- [x] **`anp-30`, `anp-31`, `anp-32`**: Exclude `504` from same-model retry so timeouts advance immediately to the next model (from `anp-33`).
- [x] **`anp-30`, `anp-31`, `anp-33`**: Port `lib/utils/coerce.js` (`normalizePromptResult` + `toBoolean`) and `requireAppMethod` + `assertHttpsUrl` from `anp-32`.
- [x] **`anp-30` & `anp-33`**: Add `<topic>` tag wrapping + `<>` stripping + anti-injection instruction to prompt builders (from `anp-31`/`anp-32`).
- [x] **`anp-30`, `anp-31`, `anp-32`**: Standardize Markdown escaping (`escapeMarkdownInline` in `anp-30`/`anp-32`/`anp-33`, and `escapeMarkdown(safeModel)` in `anp-31`).

#### Phase 3: UX & Workspace Polish (Completed)
- [x] **`anp-30`, `anp-31`, `anp-32`**: Replace blocking modal `alert(STATUS_MESSAGES.started)` with non-blocking `setStatus(app, ...)` and add `deleteNote` rollback on failed `insertNoteContent` (from `anp-33`).
- [x] **`anp-30`, `anp-31`, `anp-32`**: Add `encodeURIComponent(safeUuid)` in `openNote` (from `anp-33`).
- [x] **`anp-33`**: Remove `console.error` from `amplenote.js` for zero-console parity.
- [x] **`anp-31`, `anp-32`, `anp-33`**: Add local `package.json` (matching `anp-30`) so `npm test` / `npm run build` work cleanly per folder.
- [x] **All 4**: Update docs (`CODE_DOCUMENTATION.md`, `SECURITY.md`, `README.md`, `DESIGN_PHILOSOPHY.md`), test logs/reports (`.test.{log,md,txt}`), and compiled bundles (`build/*.compiled.js`).
