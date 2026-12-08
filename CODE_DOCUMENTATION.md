# Technical Architecture & Code Documentation: Quotes

**Plugin Identifier**: `anp-30-quotes` **API References**: [dummyjson.com](https://dummyjson.com/quotes/random), [stoic-quotes.com](https://www.stoic-quotes.com/api/quote), [Gemini API](https://ai.google.dev/api/generate-content) **Bundle Target**: `build/quotes.compiled.js` (IIFE format, ~21.8 KB)

---

## 1. System Overview

Quotes integrates three independent subsystems behind four user-facing actions:

1. **Free Quote Retrieval** (`lib/api/quotes.js`) — unauthenticated GET clients for two public providers, normalized into a single `{ text, author, source }` shape.
2. **Gemini Generation** (`lib/api/gemini.js`) — a direct REST client for `generativelanguage.googleapis.com` with structured (JSON-schema) output, a status-aware retry loop, and Flash Lite model fallback.
3. **Note Assembly** (`lib/utils/markdown.js`) — deterministic markdown rendering. The model returns fields; this layer owns every character of the layout.

```
                    Amplenote Editor
                           │
          ┌────────────────┴─────────────────┐
          ▼                                  ▼
   {insertText} menu                  {appOption} command
          │                                  │
   ┌──────┴───────┬──────────────┐           ▼
   ▼              ▼              ▼      prompt (model, genre,
DummyJSON      Stoic        AI Quote    custom, keepSimple)
   │              │              │           │
   ▼              ▼              ▼           ▼
lib/api/quotes.js  ◀────────────┘     lib/api/gemini.js
(12 s abort)                                (45 s abort)
   │              │              │           │
   └──────────────┴──────────────┴───────────┘
                           │
                           ▼
              lib/utils/markdown.js  +  datetime.js
                 (pure, no app.* calls)
                           │
          ┌────────────────┴─────────────────┐
          ▼                                  ▼
  insertMarkdownOrFallback           createNote + insertNoteContent
  (cursor insertion)                 (tagged -reports/-quotes)
```

**Design invariant**: `lib/api/amplenote.js` is the only module that touches `app` besides the entry point. Everything in `lib/utils/` is pure and therefore unit-testable without mocks.

---

## 2. Component Specifications

### 2.1 `quotes.js` (entry point)

A declarative mapping with no logic of its own:

```javascript
insertText: {
  "DummyJSON Quote": runDummyJsonQuote,
  "Stoic Quote":     runStoicQuote,
  "AI Quote":        runInlineAiQuote
},
appOption: {
  "AI Quote Note":   runAiQuote
}
```

Each provider is its own `insertText` entry rather than one action with a radio dialog. This removes a click from the common path — the user picks the provider from the `{` menu directly.

### 2.2 `lib/api/amplenote.js`

Thin, honest wrappers over the host interface:

| Export | Contract |
| :--- | :--- |
| `getApiKey(app)` | Reads `app.settings["Gemini API Key"]`. Typeof-guarded — returns `""` for a non-string setting rather than throwing. |
| `requireApiKey(app)` | `getApiKey` + a single alert when absent. Returns `null` so callers can `if (!apiKey) return;`. |
| `alert` / `prompt` / `createNote` / `insertNoteContent` / `openNote` | Pass-throughs. |
| `insertMarkdownOrFallback(app, markdown)` | See 2.2.1. |

#### 2.2.1 The `insertMarkdownOrFallback` contract

Amplenote's `insertText` return value is treated as **plain text** — markdown syntax comes out backslash-escaped (`\>`, `\*\*`). Rich insertion therefore must go through the editor:

```javascript
const replaceSelection = app?.context?.replaceSelection;
if (typeof replaceSelection === "function") {
  try {
    const replaced = await replaceSelection.call(app.context, markdown);
    if (replaced !== false) return null;   // success
  } catch { /* fall through */ }
}
return markdown;                            // host inserts it as plain text
```

Three deliberate details:

- **Success is `!== false`**, not `=== true`. A host that resolves `undefined` after replacing the selection must not also insert a duplicate.
- **`.call(app.context, …)`** keeps `this` bound to the context object.
- **Returning `null`** rather than `""` distinguishes "already inserted" from "here is something to insert".

### 2.3 `lib/api/quotes.js`

Two providers, one normalized shape. Both are unauthenticated.

| Provider | Endpoint | Notes |
| :--- | :--- | :--- |
| DummyJSON | `https://dummyjson.com/quotes/random` | Payload `{ quote, author }`. |
| Stoic Quotes | `https://www.stoic-quotes.com/api/quote` | Payload `{ text, author }`. |

**The `www.` host is mandatory.** The bare domain 307-redirects without CORS headers, which browsers reject from the plugin sandbox (`Failed to fetch`) even though Node follows it happily. See `constants.js:31`.

Both parsers route untrusted text through `sanitizeInline()` (see 2.6.1) and cap it at `QUOTE_TEXT_MAX_LENGTH` (500) / `QUOTE_AUTHOR_MAX_LENGTH` (80). A missing or fully-sanitized-away author falls back to `"Unknown"`.

`fetchRandomQuote(provider, { timeoutMs })` applies a 12 s `AbortController` timeout, clears it in `finally`, verifies the post-redirect URL is still HTTPS (2.6.2), and maps `AbortError` to a readable "timed out after Ns" message.

### 2.4 `lib/api/gemini.js`

#### Request construction

```javascript
POST {GEMINI_BASE_URL}/models/{encodeURIComponent(model)}:generateContent
headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }
body:    { contents, safetySettings, generationConfig }
```

The key travels as a **header, never a query parameter** — a key in `?key=` would leak into logs and referrers. `model` is the only interpolated URL segment and is `encodeURIComponent`-escaped.

When `responseSchema` is supplied, `generationConfig` additionally carries `responseMimeType: "application/json"` and the schema, which is what makes the structured-output paths possible without prompt-engineering JSON.

#### `GeminiError`

Carries `.status` so callers can reason about failure class without string matching:

```javascript
class GeminiError extends Error { constructor(message, status) { …; this.status = status; } }
```

Status `0` means the request never completed (network/transport). Status `504` covers both a real gateway timeout and our own `AbortController` expiry.

#### `generateContentWithRetry` — 2.4.1

```javascript
generateContentWithRetry({ models = GEMINI_FLASH_LITE_CHAIN, attempts = 2,
                           retryDelayMs = 800, ...params })
```

For each model, attempt up to `attempts` times with `retryDelayMs × attempt` backoff, then move to the next model. Only `isRetryable(err)` advances the loop — `429`, `500`, `502`, `503`, `504`, and status `0` — so an invalid key or a safety block aborts immediately instead of burning quota. The final error names every model tried.

#### Structured output paths

| Function | Schema | Token budget | Returns |
| :--- | :--- | :--- | :--- |
| `generateStructuredQuote` | `INLINE_QUOTE_SCHEMA` | 256 | `{ quote, author }` |
| `generateStructuredFields` | `EXTENDED_QUOTE_SCHEMA` | 2048 | all requested fields |

`parseJsonObject` rejects non-objects and arrays with distinct messages. `normalizeField` handles the `string[]` type and **accepts a bare string too**, because models occasionally collapse a single-item array; it drops blanks and non-strings. `generateStructuredFields` blanks missing fields rather than failing, but an empty `quote` is treated as a hard failure since a note without a quote is worthless.

### 2.5 `lib/constants.js`

Single source of truth for configuration. Notable entries:

| Constant | Purpose |
| :--- | :--- |
| `PLUGIN_NAME` | `"Quotes"` — the `preface` on every alert. |
| `SETTING_API_KEY` | `"Gemini API Key"` — matches the metadata table row. |
| `TAG_QUOTES_REPORTS` | `"-reports/-quotes"` — tag on every generated note. |
| `GENRES` / `TOPIC_POOL` / `pickRandomTopic` | 30 dropdown entries; the pool excludes the placeholder, leaving 29 concrete genres. |
| `GEMINI_MODELS` | 7 models with real API ids and free-tier notes; `legacy: true` marks retired/shutdown. |
| `GEMINI_FLASH_LITE_CHAIN` | `["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]` — fallback order. |
| `EXTENDED_QUOTE_FIELDS` | Maps each field name to its type, driving `normalizeField`. |
| `*_MAX_LENGTH` | Caps for untrusted text (see 2.6). |

`resolveTopic(genre, custom, random)` implements the dropdown/custom precedence: custom text wins outright; `Random Topic`, an empty value, or a bare `Custom` all resolve to a randomly picked concrete genre so the literal words "Random Topic" are never sent to a model.

### 2.6 `lib/utils/security.js`

Three pure defenses against untrusted input. This module is 100% covered by tests.

#### 2.6.1 `sanitizeInline(value, maxLength)` — 2.6.1

1. Non-strings → `""`.
2. Strip C0/C1 control characters, bidi overrides (`U+200B–200F`, `U+2066–2069`), and line/paragraph separators (`U+2028`/`U+2029`), replacing each with a space.
3. Collapse all whitespace runs to single spaces.

**Every line break is removed deliberately.** Provider text is interpolated into note markdown, where a newline starts a new block — a heading, list, or code fence. Collapsing it means the text can only ever be content, never structure.

4. If over the cap, slice on **code points** via `Array.from(...)`, not UTF-16 units. A plain `.slice()` splits emoji surrogate pairs in half and renders as mojibake (verified: `maxLength` 2, 4 and 6 produced lone surrogates before the fix).

#### 2.6.2 `assertSecureResponseUrl(response)`

`fetch` follows cross-origin redirects by default, so the configured endpoint is not authoritative — the **final** `response.url` is. This throws unless its protocol is `https:`, catching a downgrade to `http:`. Responses with no `url` (test doubles) are skipped.

#### 2.6.3 `trimText(value)`

Typeof-guarded `.trim()`. The `(value || "").trim()` idiom throws a `TypeError` when a user-editable settings value or prompt selection is not a string; this returns `""` so the caller's existing fallback takes over. Shared by `resolveTopic`, `buildNoteTitle`, `renderQuoteNote`, `buildQuoteNoteMarkdown`, and `toSentences`.

### 2.7 `lib/utils/markdown.js`

| Export | Output |
| :--- | :--- |
| `formatQuoteMarkdown(text, author)` | Blockquote card, quote and author only — no provider/source line. |
| `renderQuoteNote(fields)` | The full analysis body (see below). |
| `buildQuoteNoteMarkdown(body, meta)` | Body + provenance footer. |

`renderQuoteNote` owns the layout, which is why output is identical across every model:

```markdown
### Courage

> “The impediment to action advances action.”
>
> — **Marcus Aurelius**

- **Meaning**
  - Obstacles are not detours around the work.
  - They are the work.

- **Implementation**
  - Name the obstacle out loud today.

- **Why**
  - Judgment, not events, creates suffering.
```

- The quote is a **blockquote**; the analysis sections are **bold bullets** with content nested as two-space sub-bullets.
- `implementation` is a genuine array, so each entry is one step. Empty entries are dropped; an empty list renders `NO_STEPS_FALLBACK`.
- Prose fields (`meaning`, `why`) are split into one sub-bullet per sentence by `toSentences`, keeping granularity consistent without asking the model for list structure.

### 2.8 `lib/utils/datetime.js`

`formatStamp(date)` → `YYMMDD_HHMMSS`; `buildNoteTitle(topic, fallback)` → `<Topic> — <stamp>`. The timestamp makes repeated runs on the same genre non-colliding.

### 2.9 `lib/features/`

| Module | Flow |
| :--- | :--- |
| `randomQuote.js` | One exported action per provider. Fetch → format → insert. Failure alerts `FALLBACK_QUOTE` plus the sanitized detail, with the **provider** as the preface. |
| `inlineAiQuote.js` | Prompt-free. `pickRandomTopic()` → structured quote → insert. Deliberately asks nothing so it stays a single click. |
| `aiQuote.js` | `requireApiKey` → `collectOptions` (model select, genre select, custom text, `Keep It Simple`) → `generateStructuredFields` → `renderQuoteNote` → `createNote` + `insertNoteContent` + `openNote`. |

`aiQuote.js` wraps `collectOptions` in `try/catch`. That call is `app.prompt`; an unguarded rejection would escape as an unhandled promise rejection and the action would silently do nothing. All error alerts route through one `alertFailure(app, summary, err)` helper that sanitizes the upstream message before display.

---

## 3. Error Handling & Failure Modes

| Failure | Behaviour |
| :--- | :--- |
| No API key | Single alert, action returns. Free providers unaffected. |
| Prompt cancelled | "Operation has been cancelled", no note created. |
| Prompt rejects | Caught, alerted as "Could not read your quote options." |
| Gemini 429/5xx | Retried, then next Flash Lite model; final error names models tried. |
| Gemini 400/401/403/safety block | Aborts immediately — no wasted retries. |
| Provider timeout | `AbortError` → "timed out after Ns". |
| Provider HTTP error / bad payload | Named provider in the message. |
| Non-HTTPS redirect | Request blocked. |
| Model returns invalid/empty JSON | Distinct messages; empty `quote` is a hard failure. |
| `createNote` ok but write fails | "Could not save the generated quote.", no navigation. |

---

## 4. Test Suite & Verification

Six suites, **156 tests, 100% pass rate.** Coverage: 99.28% statements, 92.81% branches, 100% lines; `lib/utils/security.js` is 100% across all four metrics.

| Suite | Tests | Focus |
| :--- | ----: | :--- |
| `gemini.test.js` | 44 | REST client, retry/fallback, structured output, redirect, timeout |
| `utils.test.js` | 30 | Datetime, markdown rendering, genres, prompts |
| `plugin.test.js` | 24 | Entry actions and both AI flows end-to-end |
| `amplenote.test.js` | 21 | `app.*` wrappers, `requireApiKey`, `insertMarkdownOrFallback` |
| `security.test.js` | 19 | `sanitizeInline`, `trimText`, `assertSecureResponseUrl` |
| `quotes.test.js` | 18 | Provider parsers, sanitizing, timeouts, redirect |

```bash
node --experimental-vm-modules node_modules/jest/bin/jest.js anp-30-quotes
```

Reports are checked in as `test/quotes.test.{log,md,txt}`.

Bugs found and fixed by this suite, each now guarded by a regression test:

- `app.insertContent` (non-existent API) meant generated quotes were never written.
- Doubled provider label `"Stoic Quotes Quotes"`.
- Stoic `Failed to fetch` from the CORS-breaking 307 redirect.
- Unhandled rejection when `app.prompt` threw.
- `getApiKey()` throwing on a non-string setting.
- `sanitizeInline()` splitting surrogate pairs.
