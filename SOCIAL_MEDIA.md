# Social Media Release Drafts

## Title
Released: Quotes v0.0.13

## LinkedIn
Just shipped Quotes v0.0.13 for Amplenote, an open-source plugin that brings both instant one-click quotes and structured AI reflection notes right into your workspace.

Most quote tools force you through a dialog just to insert a single line. Quotes separates the workflow into two clean speeds:

1. One-click cursor insertion (zero prompts):
- DummyJSON Quote and Stoic Quote fetch a random quote from public endpoints with no API key required and insert a clean blockquote directly at your cursor.
- AI Quote picks a concrete genre from 29 built-in topics behind the scenes and inserts an original Gemini-generated quote in one action.

2. Structured AI Quote Notes:
- When you want deeper reflection, AI Quote Note lets you choose a Gemini model, pick a genre (or enter a custom topic), and toggle Keep It Simple for concise or extensive output.
- Instead of letting the AI invent random markdown formatting, the plugin requests strict JSON fields (quote, author, meaning, implementation steps, and why) and renders the entire note deterministically under a dedicated -reports/-quotes tag.

Behind the scenes, v0.0.13 also completes a full security and reliability audit: status-aware retries across Flash Lite fallback models, response-body timeout coverage, HTTPS redirect enforcement, single-line sanitization for both provider and model outputs, and 178 passing unit and integration tests with 100% line coverage.

1-Click Install:
https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu

Watch the walkthrough video:
https://youtu.be/9dArdpEwLwI

Explore the source code, architecture docs, and compiled bundle on GitHub:
https://github.com/krishnakanthb13/anp-30-quotes

#OpenSource #Dev #Update #Amplenote #Productivity #PKM #JavaScript #GeminiAI

---

## Twitter/X
Quotes v0.0.13 for Amplenote 🚀

Free DummyJSON/Stoic & Gemini AI quotes + structured reflection notes.

Install: https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu
Video: https://youtu.be/9dArdpEwLwI
Code: https://github.com/krishnakanthb13/anp-30-quotes #OpenSource

---

## Bluesky
Quotes v0.0.13 for Amplenote is live! Insert free DummyJSON & Stoic quotes or structured Gemini AI Quote Notes.

Install: https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu
Video: https://youtu.be/9dArdpEwLwI
Code: https://github.com/krishnakanthb13/anp-30-quotes #OpenSource

---

## Mastodon
Just released Quotes v0.0.13 for Amplenote! ✨

- Free one-click DummyJSON Quote & Stoic Quote insertion (no API key needed)
- Prompt-free inline AI Quote via Gemini
- Structured AI Quote Note with genre selection, custom topics & Flash Lite fallback
- 178/178 passing Jest tests

Install: https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu
Video: https://youtu.be/9dArdpEwLwI
Code: https://github.com/krishnakanthb13/anp-30-quotes

#OpenSource #Amplenote #PKM #Productivity

---

## Reddit

**Suggested Subreddits**: `r/Amplenote`, `r/NoteTaking`, `r/PKM`, `r/Productivity`, `r/javascript`, `r/webdev`, `r/programming`, `r/SideProject`, `r/GeminiAI`

**Suggested Title**: `[Release] Quotes v0.0.13 for Amplenote — 1-click DummyJSON/Stoic/AI quotes + structured Gemini reflection notes`

Hey everyone,

I just released **Quotes v0.0.13** (`anp-30-quotes`), an open-source Amplenote plugin for inserting free or AI-generated quotes at your cursor and building structured quote-reflection notes powered by Gemini.

- **1-Click Install**: https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu
- **Video Walkthrough**: https://youtu.be/9dArdpEwLwI
- **GitHub**: https://github.com/krishnakanthb13/anp-30-quotes

### What it does
- **DummyJSON Quote & Stoic Quote (`insertText`)**: Fetch and insert a random quote blockquote at your cursor with a single click — no API key, no modal dialog.
- **AI Quote (`insertText`)**: Picks a concrete topic from 29 built-in genres and inserts an original Gemini quote immediately without prompting.
- **AI Quote Note (`appOption`)**: Prompts for your Gemini model, genre (or custom requirement), and a *Keep It Simple* toggle, then creates a timestamped note tagged `-reports/-quotes` with the quote, **Meaning**, **Implementation** steps, and **Why**, and navigates straight to it.

### Interesting technical problems solved
1. **The model doesn't own the markdown layout**: Asking LLMs to return formatted markdown breaks consistency as soon as you fall back across models. Instead, both AI commands use Gemini's native `responseSchema` (`application/json`) to return raw fields, and `renderQuoteNote()` builds every heading, blockquote, and nested bullet deterministically.
2. **Treating model output like untrusted provider bytes**: Every field returned by Gemini and every custom topic string goes through `sanitizeInline()` (stripping invisible formatting/control/bidi characters and collapsing newlines) with strict per-field caps so an answer can never inject headings, lists, or code fences into a note.
3. **Browser sandbox CORS trap**: `api.realinspire.live` is dead (`NXDOMAIN`), so we moved to `stoic-quotes.com` — and discovered the bare domain issues a `307` redirect without CORS headers, which passes in Node but fails in the browser sandbox. Pinning `https://www.stoic-quotes.com/api/quote` avoids the redirect completely.
4. **Status-aware retries & Safari webview safety**: Transient errors (`0`, `429`, `500`–`504`) retry and fall back across Flash Lite models (`gemini-3.1-flash-lite` → `gemini-3.5-flash-lite`), while auth/safety errors fail fast. Sentence splitting also avoids regex lookbehind so older Safari webviews don't reject the compiled bundle at parse time.

The codebase has zero runtime dependencies, compiles to a ~24 KB IIFE bundle via `esbuild`, and ships with **178 passing Jest tests** (`100%` line coverage) plus a full security audit.

Feedback, PRs, and ideas are welcome!
