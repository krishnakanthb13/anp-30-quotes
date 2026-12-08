# YouTube Video Preparation (PREP.md)

This document contains packaging metadata, a Gemini 3.8 Flash TTS Director Prompt, a user-focused walkthrough script, and an optional maintainer walkthrough for the **Quotes Plugin** (`v0.0.13`) in Amplenote.

---

## 1. Packaging Metadata

### Title Options
* **Option A (Clear & Direct):** How to Use the Quotes Plugin in Amplenote
* **Option B (Benefit-driven):** Instant Inspiration & AI Reflection Notes in Amplenote with the Quotes Plugin
* **Install URL:** https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu
* **Video URL:** https://youtu.be/9dArdpEwLwI

### Thumbnail Plan
- **Background:** Use Amplenote's dark mode color (`#1E1E1E`) as the solid background color.
- **Text Formatting:**
  - **"AMPLENOTE PLUGIN:"** must be uppercase, using vibrant Amplenote blue (`#007AFF`), aligned to the center.
  - **QUOTES** should be placed immediately below it in stark white, extra-large, bold typography.
- **Visual/Icon:** Place the official Amplenote logo/icon in the bottom right corner of the thumbnail.

### Description

💬 COMPLETE GUIDE TO THE QUOTES PLUGIN FOR AMPLENOTE

A straightforward, fact-based walkthrough of the Quotes plugin for Amplenote. In this video, we cover all four commands included in the plugin — from one-click free quotes via DummyJSON and Stoic Quotes to prompt-free inline AI quotes and full structured AI Quote Notes powered by Google Gemini.

Whether you want a quick daily quote at your cursor with zero setup or a structured reflection note with meaning, actionable implementation steps, and rationale, this plugin fits directly into your Amplenote workflow.

🔗 ESSENTIAL LINKS & RESOURCES
* Official 1-Click Install: https://www.amplenote.com/plugins/LK2Sj1fyK1kgLPccVR6uKdVu
* Watch Video: https://youtu.be/9dArdpEwLwI
* GitHub Repo: https://github.com/krishnakanthb13/anp-30-quotes
* Try Amplenote (Sign Up): https://www.amplenote.com/signup?ref=7JGSMI4H0
* Explore My Amplenote Plugins: https://krishnakanthb13.github.io/A/
* Alternative Plugins Page: https://public.amplenote.com/Y3dy91/krishna-plugins
* Browse Official Amplenote Plugins: https://www.amplenote.com/plugins
* Support My Work & Development: https://krishnakanthb13.github.io/S/

🕒 VIDEO TIMESTAMPS
0:00 - Introduction & Overview
0:24 - Settings & Configuration (Gemini API Key)
1:03 - Free Quotes: DummyJSON Quote & Stoic Quote
1:33 - Prompt-Free AI Quote (Inline Insertion)
2:13 - AI Quote Note (Model Picker, Genres & Keep It Simple)
3:39 - Reviewing the Generated Quote Note & Conclusion

📋 FEATURE BREAKDOWN

FREE RANDOM QUOTES
* DummyJSON Quote: Inserts a random quote and author blockquote directly at your cursor with one click and no API key required.
* Stoic Quote: Inserts a random Stoic quote and author blockquote directly at your cursor with no API key required.

AI QUOTE (INLINE)
* Prompt-Free Generation: Immediately generates an original Gemini quote on a randomly selected genre and inserts it at the cursor without interrupting you with a dialog.
* Automatic Fallback: Automatically retries transient errors and falls back across Gemini Flash Lite models if a model is busy.

AI QUOTE NOTE (FULL REFLECTION NOTE)
* Model Picker: Choose between Gemini 3.1 Flash Lite (Recommended), Gemini 3.5 Flash Lite, Gemini 4 Hydrogen, Gemini 3.8 Flash, and Gemini 3 Flash.
* Genre & Custom Topic: Pick from 29 built-in genres (or Random Topic) or enter a custom requirement that overrides the dropdown.
* Keep It Simple Toggle: Switch between detailed multi-sentence explanations with 3–4 steps (default) or concise one-sentence summaries with 2–3 short steps.
* Structured Note Output: Creates a timestamped note tagged `-reports/-quotes` with Meaning, Implementation steps, Why, and a provenance footer, then opens it automatically.

#Amplenote #PKM #ProductivityTools #NoteTaking #Quotes #GeminiAI #Journaling

---

## 2. Gemini 3.8 Flash TTS Director Prompt

Use this complete prompt block directly in **Google AI Studio** (Speech / Audio generation workspace) or via the **Gemini API** using `gemini-3.8-flash-tts` or `gemini-3.8-flash-lite-tts`:

```text
AUDIO PROFILE:
Voice: Professional, friendly software developer and educator.
Accent: Clear, neutral American accent.
Pacing: Calm, steady, articulate educational tempo with natural breathing room.

SCENE:
Setting: Quiet recording studio booth, close-mic screencast narration with clean room tone and zero echo.

DIRECTOR'S NOTES:
Keep delivery conversational and factual without hype or clickbait.
Pause deliberately at section transitions and after feature names.
Enunciate acronyms clearly as separate letters (A-P-I, A-I, R-P-M, R-P-D).
Do not read markdown punctuation or raw brackets aloud.

TRANSCRIPT:
[warmly] Hello everyone! In this video, we are walking through the Quotes plugin for Amplenote. Whether you like starting your daily jots with a quick line of wisdom or building deeper reflection notes, this plugin gives you four simple ways to bring quotes directly into your workflow. You get two completely free quote providers that work out of the box, plus two A-I powered options using Google Gemini. Let's take a look at the settings and each command.

<long pause>

First, let's check the configuration. After adding the Quotes plugin from the Amplenote Plugin Marketplace, open the plugin note's settings. There is only one setting to know about: Gemini A-P-I Key. If you only want the free DummyJSON Quote or Stoic Quote commands, you can leave this blank -- they require no key at all. If you want to use the A-I Quote or A-I Quote Note commands, paste your Google A-I Studio key into the Gemini A-P-I Key setting. If you forget to add one and trigger an A-I command, the plugin simply reminds you with a direct link to Google A-I Studio.

<long pause>

Moving on to our first two features, let's look at the free cursor-insertion commands. Inside any note, type open brace, DummyJSON Quote, close brace, or open brace, Stoic Quote, close brace, and select the command. Without opening any dialogs or prompts, the plugin fetches a fresh quote and inserts it right at your cursor as a clean blockquote with the quote text and the author's name. If a provider happens to be unreachable or times out, you get a clear alert notice instead of silent failure.

<long pause>

Next is the inline A-I Quote command. You trigger it by typing open brace, A-I Quote, close brace, in your note. Unlike a full note generator, this command asks zero questions. With a single click, it picks a concrete genre at random from twenty-nine built-in themes -- such as Courage, Wisdom, Philosophy, or Gratitude -- asks Gemini for an original quote, and drops the formatted blockquote right at your cursor. Under the hood, if your first Gemini model is busy or rate-limited, it automatically retries and falls back to Gemini Flash Lite backup models so you rarely hit a dead end.

<long pause>

Now let's look at the fourth and most comprehensive feature: A-I Quote Note. You launch this from Quick Search or the app options menu by running A-I Quote Note. Because this command creates a full document, it opens a prompt dialog with four options. First is the Gemini Model variants dropdown, where you can pick from Gemini three-point-one Flash Lite -- which is recommended for its generous fifteen R-P-M and five-hundred R-P-D free tier -- along with Gemini three-point-five Flash Lite, Gemini four Hydrogen, Gemini three-point-eight Flash, or Gemini three Flash. Second is the Quote Genre dropdown, offering Random Topic -- which automatically selects a real concrete genre for you -- plus twenty-nine specific themes and a Custom option. Third is the Custom Requirement text box, which overrides the dropdown whenever you type into it, letting you ask for something specific like short, punchy stoic quotes by Marcus Aurelius. Fourth is the Keep It Simple checkbox. Leaving it unchecked gives you detailed two-to-three-sentence explanations and three to four action steps; checking it keeps Meaning and Why to one short sentence with two or three brief steps.

<long pause>

[confident] Once you submit the dialog, the plugin notifies you that generation has started, builds a brand-new note tagged reports slash quotes with a topic-and-timestamp title so repeated runs never overwrite old notes, and opens it for you automatically. Inside the note, you get a clean heading for the topic, the quote blockquote, and three structured bullet sections: Meaning, Implementation steps you can actually act on, and Why the quote matters, followed by a compact footer recording the topic, simplicity setting, and model used.

<long pause>

[warmly] That covers every feature and setting in the Quotes plugin for Amplenote. You can grab it from the Amplenote Plugin Marketplace or inspect the source code and documentation in the GitHub repository linked in the description. Thanks for watching!
```

---

## 3. Walkthrough Script (Fact-Based & User-Focused)

### **Introduction**
> **Speaker**: "Hello everyone! In this video, we are walking through the **Quotes** plugin for Amplenote. Whether you like starting your daily jots with a quick line of wisdom or building deeper reflection notes, this plugin gives you four simple ways to bring quotes directly into your workflow. You get two completely free quote providers that work out of the box, plus two AI-powered options using Google Gemini. Let's take a look at the settings and each command."

---

### **Section 1: Settings & Configuration**
> **Speaker**: "After adding the Quotes plugin from the Amplenote Plugin Marketplace, open the plugin settings. There is only one setting to configure:
> - `Gemini API Key`
>
> **TL;DR Options:**
> - **Free providers (`DummyJSON Quote`, `Stoic Quote`)**: No API key needed — leave the setting blank and both commands work immediately.
> - **AI commands (`AI Quote`, `AI Quote Note`)**: Require a Google AI Studio key in `Gemini API Key`. If it is missing when you run an AI command, a single alert directs you to Google AI Studio."

---

### **Section 2: Free Quotes (`DummyJSON Quote` & `Stoic Quote`)**
> **Speaker**: "Let's look at the two free cursor-insertion commands. Inside any note, type `{ DummyJSON Quote }` or `{ Stoic Quote }` and press Enter. Without opening any prompts or dialogs, the plugin fetches a random quote and inserts it directly at your cursor as a clean blockquote with the quote and its author.
>
> **TL;DR Options:**
> - **Zero prompts**: One action inserts the formatted quote and author blockquote at your cursor.
> - **Clean errors**: If a provider times out or cannot be reached, an alert explains what happened without altering your note."

---

### **Section 3: Prompt-Free `AI Quote` (Inline Insertion)**
> **Speaker**: "Next is the inline **AI Quote** command, triggered by typing `{ AI Quote }` inside a note. Like the free providers, it never interrupts you with a dialog. With a single click, it picks a concrete theme at random from 29 built-in genres, asks Gemini for an original quote, and inserts the blockquote with its author right at your cursor.
>
> **TL;DR Options:**
> - **Instant inspiration**: Zero configuration prompts — fires immediately on a real genre (never a generic placeholder).
> - **Automatic resilience**: Retries transient overload errors and falls back across Gemini Flash Lite models automatically."

---

### **Section 4: `AI Quote Note` (Full Reflection Note)**
> **Speaker**: "Finally, let's launch **AI Quote Note** from Quick Search or the app options menu. Because it creates a dedicated reflection document, it presents a dialog with four options:
>
> **TL;DR Options:**
> - **Gemini Model variants**: Choose from `Gemini 3.1 Flash Lite` (Recommended, 15 RPM / 500 RPD), `Gemini 3.5 Flash Lite`, `Gemini 4 Hydrogen`, `Gemini 3.8 Flash`, or `Gemini 3 Flash`.
> - **Quote Genre**: Pick `Random Topic` (which resolves to a real concrete genre), any of the 29 listed genres, or `Custom…`.
> - **Custom Requirement**: Optional text field that overrides the dropdown — e.g., *"Quotes about stoicism by Marcus Aurelius, short and punchy"*.
> - **Keep It Simple**: Unchecked (default) writes 2–3 sentences for Meaning and Why plus 3–4 steps; checked writes one short sentence each plus 2–3 brief steps.
>
> Once submitted, the plugin creates a timestamped note tagged `-reports/-quotes`, fills in the topic heading, quote blockquote, **Meaning**, **Implementation** steps, **Why**, and a provenance footer, and navigates straight to the new note."

---

### **Conclusion**
> **Speaker**: "That covers every feature and setting in the Quotes plugin for Amplenote. You can find it on the Amplenote Plugin Marketplace and check out the source code and documentation in the GitHub repository linked in the description. Thanks for watching!"

---

## 4. Maintainer Code Walkthrough (Separate Developer Section)

Use this optional section when recording a dedicated **developer/maintainer** walkthrough of the `anp-30-quotes` codebase:

- **Entry Point ([`quotes.js`](../quotes.js))**: Declaratively maps three `insertText` commands (`DummyJSON Quote`, `Stoic Quote`, `AI Quote`) and one `appOption` (`AI Quote Note`) with zero business logic in the entry file.
- **Modular `lib/` Architecture**:
  - [`lib/constants.js`](../lib/constants.js): Single source of truth for endpoints, `GEMINI_MODELS` (including `legacy: true` flags filtered by `buildModelOptions()`), `GENRES`/`TOPIC_POOL`, JSON `responseSchema` definitions, and length caps (`500`/`80`/`800`/`120`).
  - [`lib/api/amplenote.js`](../lib/api/amplenote.js): The only module besides `quotes.js` that touches `app.*`. Uses `insertMarkdownOrFallback()` (`app.context.replaceSelection`) so markdown syntax is not backslash-escaped by the host.
  - [`lib/api/quotes.js`](../lib/api/quotes.js): Clients for DummyJSON and `https://www.stoic-quotes.com/api/quote` (pinned to `www.` to avoid a CORS-blocking `307` redirect), with 12 s `AbortController` timeouts and HTTPS redirect verification before HTTP status checks.
  - [`lib/api/gemini.js`](../lib/api/gemini.js): REST client with `x-goog-api-key` header auth, 4 harm categories pinned to `BLOCK_LOW_AND_ABOVE`, 45 s timeout covering `response.json()`, status-aware retry loop (`0`, `429`, `500`–`504`) across Flash Lite backups, `finishReason` empty-response diagnosis, code-fenced JSON unwrapping, and per-field `sanitizeInline()` normalization.
  - [`lib/utils/`](../lib/utils/): Pure helpers (`security.js` for single-line collapsing, code-point truncation, and HTTPS redirect checks; `markdown.js` for deterministic note rendering and Safari-safe sentence splitting without regex lookbehind; `datetime.js` for non-colliding `YYMMDD_HHMMSS` note titles).
- **Build & Verification**: `node esbuild.js 30` compiles ESM sources into an expression-ready IIFE bundle at `build/quotes.compiled.js` (`24,506` bytes), guarded by 178 Jest tests across 6 suites (`100%` line coverage, `100%` all metrics on `security.js`).
