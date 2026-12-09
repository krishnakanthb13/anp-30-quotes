# Design Philosophy: Quotes

## 1. Core Principles

### 1.1 One Click, Not One Dialog

The costliest thing a plugin can ask for is attention. A quote is a small, disposable thing — you want a line of inspiration at the cursor, not a configuration interview.

This is why the free providers and the inline **AI Quote** action ask nothing at all. Provider choice lives in the `{` menu as three sibling entries rather than one action behind a radio dialog: the menu *is* the dialog. **AI Quote Note** does prompt, and only because its output is a document — a model, a genre, and a length are genuinely needed to write one.

The rule we settled on: *prompt only when the answer changes the shape of the output, never when it merely picks a variant.*

### 1.2 The Placeholder Problem

An early version shipped a genre dropdown whose first entry was literally `Random Topic`. Selected, that string went to Gemini verbatim — "Write a quote about: Random Topic" — and appeared in the note title, where it meant nothing. The randomness the user asked for was absent; only a misleading label was present.

Resolving a placeholder into a real genre from the built-in list (29 of them) is a small fix with a large effect: the model gets a concrete subject, and every note is titled something you can actually recognise later. **A label shown to a user should never be a value passed to a machine.**

### 1.3 The Model Should Not Own the Layout

The first version asked Gemini to return formatted markdown and inserted whatever came back. It worked for one model, which is exactly the trap — the plugin falls back across a chain of Flash Lite models, so the layout would silently vary depending on which one answered. It also made `Keep It Simple` incoherent: appending "keep it short" to markdown the model had already committed to is an instruction, not a guarantee.

The current design inverts the responsibility. The model returns **fields** — quote, author, meaning, implementation, why — and the plugin renders every character of the note:

- Output is byte-identical no matter which model answered or how many retries fired.
- The prompt forbids markdown inside any field — and the plugin enforces it: every field is collapsed to a single line and capped before rendering, so the hierarchy can only come from us.
- `implementation` is a genuine array, so steps render as steps rather than one run-on paragraph.
- `Keep It Simple` becomes a length instruction in the prompt, where it can actually be honoured.

### 1.4 Retry What Is Worth Retrying

Gemini returns `503 — this model is currently experiencing high demand` often enough that treating it as fatal would make the plugin feel broken. But not every failure deserves a retry: an invalid API key will fail identically every time, and burning three attempts on it wastes the user's time and our quota.

So retries are **status-aware**. `429`, `5xx`, and transport failures retry and then advance to the next Flash Lite model, chosen because they carry the most generous free-tier quota. `404`, model-unsupported `400`, and `504` timeouts advance immediately to the next fallback model, while `401`, `403`, or a safety block aborts on the first response — those will not improve. `GEMINI_TOTAL_TIMEOUT_MS` (90 s) caps the overall operation across all models.

The final error names every model attempted, because "quote generation failed" with no detail is indistinguishable from a bug in our own code.

### 1.5 Failures Must Never Be Silent

Amplenote plugins run inside a note editor, so a thrown exception does not surface as a stack trace — it looks like *nothing happened*. We found three of these:

- The original pro code called `app.insertContent`, which **does not exist.** Quotes were generated and then discarded, forever, silently.
- `collectOptions` called `app.prompt` outside a `try/catch`, so a host rejection escaped as an unhandled promise rejection.
- `getApiKey` used `(value || "").trim()`, which throws when the setting is not a string.

None of these were visible without deliberately breaking something. Every one now has a test that fails if the guard is removed — because a guard that cannot fail is indistinguishable from a guard that does not work.

The same principle governs partial and truncated failures: creating a note, writing its body, and opening it report distinct errors so a saved note is never misreported as lost, and a response cut off at `MAX_TOKENS` or blocked mid-generation says so directly instead of pretending the model returned nothing.

### 1.6 Trust the Provider, but Not the Bytes

The quote providers are curated, public, and unauthenticated, and the plugin renders markdown rather than HTML — so this was never an XSS surface. It is still a *structure* surface: provider text is interpolated into a note we also use for headings and bullets, and a returned newline would let that text start a heading, a list, or a code fence.

Three small defenses, all in one pure module:

- **`sanitizeInline`** collapses untrusted text to a single line and caps its length. Line breaks are removed not because they are dangerous but because they are *structural*.
- **`assertSecureResponseUrl`** checks the final URL after redirects. Both endpoints are HTTPS today; this ensures a future redirect cannot quietly downgrade that.
- **`trimText`** exists because user-editable settings are not guaranteed to be strings, and a `TypeError` deep inside a formatting helper is the worst kind of bug — it appears to the user as nothing at all.

The same distrust applies one layer over: **model output is treated exactly like provider bytes**. A Gemini answer is not privileged because it is "ours" — the structured fields and the user's free-text requirement are sanitized through the same `sanitizeInline()` before they can reach a note, a title, or a prompt.

### 1.7 Non-Destructive by Construction

The plugin only ever *creates* — it calls `createNote`, `insertNoteContent`, `navigate`, and `context.replaceSelection` (and `deleteNote` solely to roll back a newly created empty note if `insertNoteContent` fails). It never deletes, moves, or overwrites an existing note. Notes are written under a dedicated `-reports/-quotes` tag, and titles carry a `YYMMDD_HHMMSS` stamp, so repeated runs on the same genre accumulate rather than collide.

### 1.8 Two Providers, Because One Was Dead

The original plugin queried `api.realinspire.live`, which no longer resolves (`NXDOMAIN`). Rather than remove the feature, it was replaced with `www.stoic-quotes.com` — and the `www.` is load-bearing. The bare domain 307-redirects without CORS headers, which browsers reject from the plugin sandbox even though Node accepts it.

That last detail is the philosophical point of section 1.5 restated: an early "live test passed" was a false positive because Node does not enforce CORS. **A test that does not reproduce the user's environment is not evidence.** The comment in `constants.js` explains the `www.` host so a future cleanup pass does not "simplify" it away.
