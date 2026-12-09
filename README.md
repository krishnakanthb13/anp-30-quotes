# anp-30-quotes

Amplenote plugin with three insert-at-cursor quote actions and one AI note generator.

> **Free quotes** (DummyJSON, Stoic Quotes) need no key. **AI quotes** need a Gemini API key and return structured fields rendered by the plugin, so the note layout is identical across every model.
>
> 🚀 **1-Click Install**: [Amplenote Plugin Directory](https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu) · 🎥 **Video Walkthrough**: [Watch on YouTube](https://youtu.be/9dArdpEwLwI)
>
> 📄 **Technical details**: [CODE_DOCUMENTATION.md](CODE_DOCUMENTATION.md) · **Design rationale**: [DESIGN_PHILOSOPHY.md](DESIGN_PHILOSOPHY.md) · **Security audit**: [SECURITY.md](SECURITY.md) · **Code audit**: [ds.md](ds.md)

| Command | Type | What it does |
| :--- | :--- | :--- |
| **DummyJSON Quote** | `insertText` | Fetches a random quote from [dummyjson.com](https://dummyjson.com/quotes/random) and inserts it at the cursor. |
| **Stoic Quote** | `insertText` | Fetches a random Stoic quote from [stoic-quotes.com](https://stoic-quotes.com) and inserts it at the cursor. |
| **AI Quote** | `insertText` | Generates one quote with Gemini and inserts it at the cursor. **Asks no questions** — no prompt, no dialog. |
| **AI Quote Note** | `appOption` | Asks for a model and genre, generates an extended quote (meaning / implementation / why), and writes it to a note tagged `-reports/-quotes`. |

All three `insertText` actions insert a plain blockquote with just the quote and its author:

```markdown
> “Stay hungry.”
>
> — **Steve Jobs**
```

## Settings

| Setting | Required | Description |
| :--- | :--- | :--- |
| `Gemini API Key` | Only for **AI Quote** and **AI Quote Note** | Google AI Studio key ([get one](https://aistudio.google.com/app/apikey)). The free providers need no key. |

## Install

### Option 1 — 1-Click Install (Recommended)

Install directly from the [Amplenote Plugin Directory](https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu), or watch the [YouTube walkthrough](https://youtu.be/9dArdpEwLwI) for a guided tour.

### Option 2 — Manual Install

1. Create a note named **Quotes Plugin**.
2. Add a metadata table at the top of the note:

   | Field | Value |
   | :--- | :--- |
   | `name` | Quotes |
   | `description` | Free random quotes and AI-generated quotes |
   | `icon` | format_quote |
   | `setting` | Gemini API Key |

3. Add a single JavaScript code block and paste [`build/quotes.compiled.js`](build/quotes.compiled.js) into it.
4. Enable the plugin under **Account Settings → Plugins**.
5. Type `{` in any note to reach the `insertText` actions; use Quick Search for **AI Quote Note**.

## Genre selection

Only **AI Quote Note** (`appOption`) prompts. It presents a **genre dropdown** (Love, Life, Inspirational, Humor, Philosophy, Wisdom, …) plus a **Custom Requirement** text field. Typing in the custom field overrides the dropdown, so you can ask for something like *"quotes about stoicism by Marcus Aurelius, short and punchy"*. The custom text is sanitized to a single line and capped at 120 characters before it reaches the prompt or the note title.

The **AI Quote** `insertText` action deliberately skips all prompting — it fires immediately on a randomly picked concrete genre, so you get a quote at the cursor in a single action.

Selecting **Random Topic** does not send the literal words "Random Topic" to the model. The plugin picks a real genre from its built-in list (Love, Courage, Peace, …) and sends that instead, so the note title and the subject are always concrete.

`AI Quote Note` also appends a timestamp to the note title (`<Topic> — YYMMDD_HHMMSS`) so repeated runs on the same genre never collide.

## Structured output

Both AI actions use Gemini's native structured output (`responseMimeType: "application/json"` plus a `responseSchema`), so the model returns fields rather than prose we would have to parse.

**`AI Quote`** returns:

```json
{ "quote": "…", "author": "…" }
```

**`AI Quote Note`** returns:

```json
{
  "quote": "…",
  "author": "…",
  "meaning": "…",
  "implementation": ["…", "…"],
  "why": "…"
}
```

`implementation` is an array, so it renders as genuine steps rather than one paragraph.

The note layout is then rendered by `renderQuoteNote()` rather than by the model, so the markdown is identical across every model and run. The quote stands alone as a blockquote; the analysis sections are bold bullets with their content nested underneath:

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
  - Ask what it is asking you to become.

- **Why**
  - Judgment, not events, creates suffering.
```

Narrative fields (`meaning`, `why`) are split into one sub-bullet per sentence, and the prompt forbids markdown inside any field — and the plugin *enforces* it: every model field is sanitized to a single line and length-capped before rendering, so model output cannot start a heading, list, or blockquote. The hierarchy always comes from the plugin, never from the model.

The `Keep It Simple` checkbox becomes a length instruction inside the prompt (`one short sentence` per field vs `two or three sentences`), instead of being bolted onto already-formatted markdown.

## Reliability: retry and model fallback

Models occasionally return **HTTP 503** ("high demand"). Both AI actions handle this instead of failing outright:

```
gemini-3.1-flash-lite  ──attempt 1──✗ 503──▶ wait 800ms
                       ──attempt 2──✗ 503──▶ fall through
gemini-3.5-flash-lite  ──attempt 1──✓  ──▶ success
```

- Retries only transient failures: `429`, `500`, `502`, `503`, `504`, and network errors.
- Hard failures (bad API key, safety block) abort immediately — no pointless retries.
- Both backups are **Flash Lite** models, which carry the highest free-tier quota (15 RPM / 500 RPD).
- If every model is exhausted the error names the models tried.
- A response cut off by the output token limit is reported as such, not as a generic failure.

For `AI Quote Note`, your dropdown choice is tried first, then the Flash Lite backups.

## Gemini models

Model IDs below are the real API values, with the free-tier limits from the original `models.md`. Models marked **Legacy** are retired or scheduled for shutdown — they stay documented here but are **hidden from the in-plugin picker**, since selecting one would only fail at request time.

| Model | API model ID | Free tier | Status |
| :--- | :--- | :--- | :--- |
| Gemini 3.1 Flash Lite | `gemini-3.1-flash-lite` | 15 RPM / 500 RPD | GA — default |
| Gemini 3.5 Flash Lite | `gemini-3.5-flash-lite` | 15 RPM / 500 RPD | GA |
| Gemini 4 Hydrogen | `gemini-4-hydrogen` | 5 RPM / 20 RPD | GA — newest |
| Gemini 3.8 Flash | `gemini-3.8-flash` | 5 RPM / 20 RPD | GA |
| Gemini 3 Flash | `gemini-3-flash-preview` | 5 RPM / 20 RPD | Preview |
| Gemini 3.6 Flash | `gemini-3.6-flash` | 5 RPM / 20 RPD | Legacy — shutdown Jan 28, 2027 |
| Gemini 2.5 Flash Lite | `gemini-2.5-flash-lite` | 10 RPM / 20 RPD | Legacy — retired |

## Structure

```
anp-30-quotes/
├── quotes.js                  # Entry: 3 insertText actions + 1 appOption
├── lib/
│   ├── constants.js           # Settings key, endpoints, genres, model catalog, prompts, JSON schema
│   ├── api/
│   │   ├── index.js           # Barrel
│   │   ├── amplenote.js       # app.* wrappers, requireApiKey guard, insertMarkdownOrFallback
│   │   ├── gemini.js          # Gemini REST client with structured-output support
│   │   └── quotes.js          # DummyJSON + Stoic Quotes clients
│   ├── utils/
│   │   ├── datetime.js        # Timestamp + note title
│   │   ├── markdown.js        # Quote blockquote, note rendering, footer
│   │   └── security.js        # sanitizeInline, trimText, assertSecureResponseUrl
│   └── features/
│       ├── randomQuote.js     # DummyJSON / Stoic insert actions
│       ├── inlineAiQuote.js   # Random topic → structured AI quote → insert
│       └── aiQuote.js         # Model + genre prompt → structured fields → new note
├── test/                      # 179 Jest tests (6 suites)
└── build/
    └── quotes.compiled.js     # Production IIFE bundle (~24 KB)
```

### Note on providers

The original plugin used `api.realinspire.live`, which is now a dead domain (`NXDOMAIN`, so `fetch` fails immediately). It was replaced with `www.stoic-quotes.com`.

Use the `www.` host specifically: the bare `stoic-quotes.com` returns a **307 redirect without CORS headers**, which browsers reject from the plugin sandbox (`Failed to fetch`) even though Node accepts it. The `www.` host answers `200` directly with `Access-Control-Allow-Origin: *`.

## Development

```bash
node esbuild.js 30                                                           # Rebuild the bundle
node --experimental-vm-modules node_modules/jest/bin/jest.js anp-30-quotes   # Run tests
```

179 tests across 6 suites, 100% pass rate. Reports are checked in alongside the tests:

| File | Contents |
| :--- | :--- |
| [`test/quotes.test.md`](test/quotes.test.md) | Rich report: metrics, suite breakdown, coverage, regressions |
| [`test/quotes.test.txt`](test/quotes.test.txt) | Plaintext equivalent |
| [`test/quotes.test.log`](test/quotes.test.log) | Raw Jest `--verbose` output |

Coverage: 99.04% statements, 93.67% branches, 100% lines. Use `--coverageReporters=text` — the default `lcov` reporter writes a `coverage/` folder relative to the repo root, not this plugin.

## License

GPL-3.0-or-later. Copyright (C) 2026 Krishna Kanth B
