# Security Audit — Quotes (anp-30-quotes)

**Date**: 2026-12-08 **Auditor**: Agent **Scope**: `quotes.js`, `lib/**/*.js`, `build/quotes.compiled.js`

## Summary

| Severity    | Audit #1 | Audit #2 (current) |
| ----------- | --------- | ------------------ |
| 🔴 Critical | 0         | 0                  |
| 🟡 Warning  | 4         | 0                  |
| 🟢 Passed   | 12        | 16                 |

No Critical findings in either pass. All four Warnings from Audit #1 were resolved in Audit #2 — see below.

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
- **Network calls are bounded.** Both clients apply an `AbortController` timeout (12 s quotes, 45 s Gemini) and `clearTimeout` in `finally`, preventing hung requests.
- **No destructive host operations.** The plugin only calls `alert`, `prompt`, `createNote`, `insertNoteContent`, `navigate`, and `context.replaceSelection`. It never deletes, moves, or overwrites existing notes.
