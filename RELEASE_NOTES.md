# Release Notes: Quotes Plugin

## v0.0.13 (2026-12-08)

**Initial Open-Source Release & Security Hardening**

This release brings the **Quotes** plugin (`anp-30-quotes`) to Amplenote with three instant insert-at-cursor quote actions and an AI-powered structured quote note generator.

- **1-Click Install**: [Amplenote Plugin Directory](https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu)
- **Video Walkthrough**: [Watch on YouTube](https://youtu.be/9dArdpEwLwI)

### 🚀 New Features

- **DummyJSON Quote (`insertText`)**: Fetches a random quote from `dummyjson.com` and inserts a clean blockquote with the quote and author directly at the cursor — no API key or prompt required.
- **Stoic Quote (`insertText`)**: Fetches a random Stoic quote from `www.stoic-quotes.com` and inserts it as a blockquote at the cursor — no API key or prompt required.
- **AI Quote (`insertText`)**: Picks a concrete genre from 29 built-in topics and generates a single structured quote via Gemini immediately at the cursor without interrupting your flow with a dialog.
- **AI Quote Note (`appOption`)**: Prompts for your Gemini model, genre dropdown or custom topic (up to 120 characters), and a **Keep It Simple** toggle, then generates an extended note tagged `-reports/-quotes` with `Meaning`, `Implementation` action steps, `Why`, and a provenance footer.

### ⚡ Improvements

- **Deterministic Note Layout**: Both AI actions use Gemini native structured JSON output (`responseSchema`), while `renderQuoteNote()` owns every character of the markdown layout so notes render consistently across models.
- **Status-Aware Retry & Flash Lite Fallback**: Transient failures (`429`, `500`, `502`, `503`, `504`, and network status `0`) retry with backoff and fall back through the Flash Lite chain (`gemini-3.1-flash-lite` → `gemini-3.5-flash-lite`), while auth and safety blocks abort immediately.
- **Legacy Model Filtering**: `buildModelOptions()` hides retired and shutting-down models (`legacy: true`) from the in-plugin model picker so selections never hard-fail with a 404.
- **Clear Failure & Truncation Diagnosis**: `generateContent` extends the `AbortController` timer across `response.json()`, `describeEmptyResponse` distinguishes `MAX_TOKENS` and mid-generation `SAFETY`/`RECITATION` blocks, and `runAiQuote` reports note-creation, note-write (with UUID), and navigation failures separately.
- **Token Budget & Fallbacks**: Raised `GEMINI_INLINE_MAX_OUTPUT_TOKENS` from `256` to `512` to give reasoning models headroom, and added clean `Unknown` / `No details returned.` / `No steps returned.` fallbacks for blank fields.

### 🐛 Bug Fixes

- **Sanitized Model & Topic Inputs**: Routed all Gemini structured fields and `resolveTopic` inputs through `sanitizeInline()` with per-field caps (`500` quote, `80` author, `800` prose/steps, `120` topic) to prevent markdown block injection.
- **Hardened Invisible-Character Filtering**: Updated `sanitizeInline()` to strip soft hyphens, BOMs, Arabic letter marks, and Mongolian vowel separators without leaving gaps, preserve `U+200C`/`U+200D`, and return `""` on non-positive caps.
- **CORS-Safe Stoic Endpoint & Redirect Ordering**: Pinned `https://www.stoic-quotes.com/api/quote` to avoid a CORS-blocking 307 redirect, verified HTTPS redirects before HTTP status checks, sent `Accept: application/json`, and mapped non-JSON bodies to readable errors.
- **Cross-Browser Compatibility**: Replaced regex lookbehind in `toSentences()` with a lookbehind-free matcher so older Safari webviews load the bundle cleanly.

### 📚 Documentation

- **Full Documentation Suite**: Added [README.md](README.md), [CODE_DOCUMENTATION.md](CODE_DOCUMENTATION.md), [DESIGN_PHILOSOPHY.md](DESIGN_PHILOSOPHY.md), [SECURITY.md](SECURITY.md) (Audits #1–#3), and [ds.md](ds.md) code audit log.
- **Release & Video Assets**: Added GPL v3 [LICENSE](LICENSE), [SOCIAL_MEDIA.md](SOCIAL_MEDIA.md), and [youtube/PREP.md](youtube/PREP.md).

### 🏗️ Infrastructure & Maintenance

- **Test Suite & Reports**: Verified **178/178 tests passing** across 6 Jest suites (`99.04%` statements, `93.67%` branches, `100%` lines, `100%` across all metrics for `lib/utils/security.js`), with reports checked in under `test/quotes.test.{md,txt,log}`.
- **Manifest & Bundle**: Replaced stale `RealInspire` metadata in `package.json` with Stoic Quotes and rebuilt `build/quotes.compiled.js` (`24,506` bytes, ESLint & Prettier clean).
