# Security Audit — Quotes (anp-30-quotes)

**Date**: 2026-12-08 **Auditor**: Agent **Scope**: `quotes.js`, `lib/**/*.js`, `build/quotes.compiled.js`

## Summary

| Severity    | Audit #1 | Audit #2 | Audit #3 (current) |
| ----------- | --------- | -------- | ------------------ |
| 🔴 Critical | 0         | 0        | 0                  |
| 🟡 Warning  | 4         | 0        | 2 (resolved)       |
| 🟢 Passed   | 12        | 16       | 16                 |

No Critical findings in any pass. All four Warnings from Audit #1 were resolved in Audit #2; Audit #3 (a full code audit, recorded in `ds.md`) found and resolved two hardening items plus several robustness gaps — see below.

## Audit #3 (2026-12-08) — Full code audit hardening

Both findings are **resolved** in this pass, along with the robustness items listed under "Additional hardening".

### Resolved

1. **Model output reached note markdown unsanitized** — the provider parsers ran `sanitizeInline()` but the Gemini structured fields did not: `generateStructuredQuote` / `generateStructuredFields` only trimmed, so a model answer containing newlines or markdown could break out of the blockquote/bullet layout (heading, list, or code-fence injection into the note). Defence-in-depth only — Amplenote renders markdown, and no HTML is produced — but the same class of issue as Audit #1 #3, one trust boundary further in. Now every model field is single-line collapsed and capped (`QUOTE_TEXT_MAX_LENGTH` / `QUOTE_AUTHOR_MAX_LENGTH` / `QUOTE_PROSE_MAX_LENGTH`) before rendering.

2. **Free-text custom requirement flowed raw into prompt, note title, heading, and footer** — the topic is user input, so this closed the loop with #1: prompt-injected model text plus an uncapped topic could reshape a generated note. `resolveTopic` now sanitizes both inputs through `sanitizeInline(…, TOPIC_MAX_LENGTH)` (120). Prompt-injection into the *model* remains inherent to any user-supplied prompt text and is accepted — the model's output is now contained either way.

### Additional hardening (robustness, from the same audit)

- The Gemini `AbortController` timeout now covers the **response body read**, not just the request headers; a stalled body aborts as a 504 instead of hanging the action indefinitely.
- The HTTPS-redirect guard in `fetchRandomQuote` runs **before** the status check, so a downgrade is reported as such even when the response also carries an error status.
- `sanitizeInline` strips more invisible characters (soft hyphen `U+00AD`, Arabic letter mark `U+061C`, Mongolian vowel separator `U+180E`, BOM `U+FEFF`) without leaving gaps, preserves zero-width joiner/non-joiner (`U+200C`/`U+200D`) so emoji sequences and script conjuncts are not corrupted, and returns `""` instead of `"…"` for a zero cap.
- All four Gemini harm categories (`HARASSMENT`, `HATE_SPEECH`, `SEXUALLY_EXPLICIT`, `DANGEROUS_CONTENT`) are pinned to `BLOCK_LOW_AND_ABOVE`; previously two fell back to defaults.

### Verification (Audit #3)

- 178/178 tests pass (was 156). New guarding tests: model-field sanitization and caps, topic sanitization/capping, body-read timeout, downgrade-on-error ordering, sanitizer charset.
- ESLint and Prettier clean. Bundle rebuilt (24,506 bytes).

## Audit #2 (2026-12-08) — Hardening pass

All four Warnings from Audit #1 are **resolved**. Changes are confined to input handling; no application logic, model behaviour, or user-facing success path changed.

### Resolved

1. **Upstream error text is sanitized and capped** — resolved. Added `sanitizeInline()` in `lib/utils/security.js`. Every upstream message is collapsed to a single line and truncated to `ERROR_MESSAGE_MAX_LENGTH` (300) before reaching an alert: `lib/api/gemini.js:73` (`describeError`), and the alert paths in `lib/features/*.js` (consolidated into `alertFailure()` at `lib/features/aiQuote.js:43`). A non-string message is discarded rather than coerced.

2. **Redirects are verified to stay on HTTPS** — resolved. Added `assertSecureResponseUrl()`, which inspects the *final* `response.url` after `fetch` has followed redirects and throws unless the scheme is `https:`. Wired into both clients: `lib/api/quotes.js:79` and `lib/api/gemini.js:167`. Responses without a `url` (test doubles) are skipped.

3. **Provider text can no longer inject markdown structure** — resolved. Both parsers (`parseDummyJson`, `parseStoic`) pass quote text through `sanitizeInline()` with `QUOTE_TEXT_MAX_LENGTH` (500). Every line break is removed, so provider text is always a single inline run and cannot start a heading, list, or code fence. Defence-in-depth only: the plugin produces no HTML, so this was never XSS.

4. **`author` is validated and length-capped** — resolved. Sanitized with `QUOTE_AUTHOR_MAX_LENGTH` (80); a value that sanitizes to empty falls back to `"Unknown"` as before.

### Verification

- `test/security.test.js` (new) — 14 tests: newline collapsing, control and bidi character stripping, truncation, non-string input, and both accept/reject paths of the redirect guard.
- `test/quotes.test.js` — provider text sanitized end-to-end; an `http:` redirect rejects; an `https:` redirect passes.
- `test/gemini.test.js` — an `http:` redirect rejects, `https:` passes; the API key is asserted absent from the URL and present only in the `x-goog-api-key` header; upstream error and block-reason text are collapsed and capped.
- **Mutation check**: disabling the HTTPS guard makes exactly the two redirect tests fail, confirming they exercise the guard rather than passing incidentally.
- 120/120 tests pass (was 94). ESLint and Prettier clean. Bundle 20,531 → 22,075 bytes (+1,544, +7.5%) for the new module and helpers.

### Still deliberately unfixed

Not exploitable in this plugin, so left alone rather than adding dead weight:

- **CSP / Trusted Types** — the plugin cannot set page-level headers or produce HTML.
- **Request signing** — all three endpoints are public and unauthenticated except Gemini, which uses its documented header auth.

## Audit #1 (2026-12-08) — Initial sweep

| Severity    | Count |
| ----------- | ----- |
| 🔴 Critical | 0     |
| 🟡 Warning  | 4     |
| 🟢 Passed   | 12    |

### 🔴 Critical

None.

### 🟡 Warning — all four resolved in Audit #2

These were flagged rather than auto-fixed, per the skill's rule for warnings. None involved credentials, injection, or data loss.

1. **Raw `errors.message` surfaced verbatim from upstream responses** — `lib/api/quotes.js:83`, `lib/api/gemini.js:83`, and the `err?.message` interpolations in `lib/features/randomQuote.js:23`, `aiQuote.js:80,106,128`, `inlineAiQuote.js:33`. A third-party provider's error body is shown in an `app.alert`. The content is a provider-authored diagnostic string, not user data, so the impact is limited to confusing text. Worth capping length or mapping to a fixed message if a provider is ever untrusted.

2. **Non-HTTPS redirect tolerance** — `lib/api/quotes.js:81` follows whatever the provider returns without asserting the final URL scheme. Both current endpoints are `https://` and pinned to a single host, but `fetch` will follow a cross-origin redirect to an `http://` origin if one were ever introduced. No user input reaches the URL, so this is a hardening note, not a live exposure. (The `www.stoic-quotes.com` host is pinned deliberately to avoid a CORS-breaking redirect — see `constants.js:29`.)

3. **Untrusted provider text is interpolated into note markdown** — `lib/utils/markdown.js:17,28,84,101`. Provider-supplied quote text and author flow directly into the markdown that is written to a note. This is **not** an XSS vector: Amplenote renders note markdown, and no HTML is produced or injected. The realistic concern is markdown injection — a hostile provider returning `# Heading` or `> quote` could alter the structure of the generated note. Acceptable for curated providers; single-provider swap-in points are `parseDummyJson` / `parseStoic`.

4. **`author` may be an arbitrary provider string** — `lib/api/quotes.js:37,51`. Coerced through `toText()` and defaulted to `"Unknown"`, so it always yields a string, but its content is unvalidated beyond being non-empty. Same trust boundary as item 3.

### 🟢 Passed

- **No hardcoded secrets.** Scanned all sources and the compiled bundle for `AIza`-style keys, `Bearer` tokens, and long literal credential strings — none found. Every `key` occurrence is either a settings-key name or a user-facing message.
- **API key is settings-driven.** Read via `app.settings[SETTING_API_KEY]` in `lib/api/amplenote.js:19`; never embedded in source.
- **API key sent as a header, not a query param.** `lib/api/gemini.js:142` uses `x-goog-api-key`. A key in `?key=` would leak into logs, history, and referrers.
- **API key is never logged.** No `console.*` calls exist anywhere in the plugin, and no alert message interpolates `apiKey`.
- **No `eval()` / `new Function()`.** Neither appears in source or bundle.
- **No DOM sinks.** No `innerHTML`, `document.write`, `outerHTML`, or `insertAdjacentHTML`. The plugin produces markdown and plain text only; it never builds HTML.
- **No dynamic code loading.** No `require()` of a computed path, no `import()` of variable specifiers. Whole module graph is static and bundled by esbuild.
- **Path/URL injection contained.** The only interpolated URL segment is `model` in `lib/api/gemini.js:125`, passed through `encodeURIComponent`, and its value comes from a fixed `GEMINI_MODELS` catalog rather than free text.
- **Prompt text cannot reach a URL** — user topic/genre text goes into the request *body* (`contents[].parts[].text`), never into the endpoint.
- **No `process.env` or `.env` access.** No secrets file is read at runtime.
- **Zero third-party runtime dependencies.** `package.json` declares no `dependencies`/`devDependencies`; the plugin relies solely on the host `app` API and `fetch`.
- **Dependency advisories are dev-only and non-blocking.** Root `npm audit`: 19 moderate, 0 high, 0 critical — all in the root Jest toolchain, none reachable from this plugin's runtime.
- **Pre-fetch & post-redirect HTTPS enforcement.** `assertHttpsUrl()` validates the request URL before `fetch` is called, and `assertSecureResponseUrl()` verifies the final redirected URL is `https:`.
- **Prompt & Markdown injection containment.** Topics are stripped of `<>` and wrapped in `<topic>` tags; all rendered values pass through `escapeMarkdownInline()` in `lib/utils/markdown.js`.
- **Bounded network calls & rate limits.** `generateContent()` bounds `response.json()` via `withTimeout()`, honors `429` `Retry-After` headers (capped at `15,000 ms`), and `generateContentWithRetry()` enforces a `90,000 ms` total deadline (`GEMINI_TOTAL_TIMEOUT_MS`).
- **Transactional orphan cleanup.** `aiQuote.js` best-effort deletes a newly created note via `deleteNote()` if `insertNoteContent()` fails; it never deletes or modifies existing notes.
