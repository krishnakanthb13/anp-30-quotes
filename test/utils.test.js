import { formatStamp, buildNoteTitle } from "../lib/utils/datetime.js";
import { formatQuoteMarkdown, buildQuoteNoteMarkdown, renderQuoteNote } from "../lib/utils/markdown.js";
import {
  buildStructuredQuotePrompt,
  buildInlineQuotePrompt,
  buildGenreInputs,
  buildModelOptions,
  resolveTopic,
  pickRandomTopic,
  CUSTOM_GENRE,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_TOPIC,
  GEMINI_MODELS,
  GENRES,
  NO_PROSE_FALLBACK,
  TOPIC_POOL
} from "../lib/constants.js";

describe("utils/datetime.js", () => {
  test("formats a compact YYMMDD_HHMMSS stamp", () => {
    expect(formatStamp(new Date(2026, 11, 8, 14, 30, 12))).toBe("261208_143012");
  });

  test("zero-pads single-digit months, days, and times", () => {
    expect(formatStamp(new Date(2026, 0, 5, 3, 4, 9))).toBe("260105_030409");
  });

  test("builds a topic + stamp note title", () => {
    const title = buildNoteTitle("Love", DEFAULT_TOPIC, new Date(2026, 11, 8, 14, 30, 12));
    expect(title).toBe("Love — 261208_143012");
  });

  test("falls back to the default topic when the topic is blank", () => {
    const title = buildNoteTitle("   ", DEFAULT_TOPIC, new Date(2026, 11, 8, 14, 30, 12));
    expect(title).toBe(`${DEFAULT_TOPIC} — 261208_143012`);
  });

  test("falls back instead of throwing when the topic is not a string", () => {
    expect(buildNoteTitle(42, DEFAULT_TOPIC, new Date(2026, 11, 8, 14, 30, 12))).toBe(
      `${DEFAULT_TOPIC} — 261208_143012`
    );
  });
});

describe("utils/markdown.js", () => {
  test("builds a blockquote card with just quote and author", () => {
    expect(formatQuoteMarkdown("Be here now.", "Ram Dass")).toBe("> “Be here now.”\n>\n> — **Ram Dass**");
  });

  test("does not include a provider or source line", () => {
    expect(formatQuoteMarkdown("Be here now.", "Ram Dass")).not.toContain("via");
  });

  test("appends topic, mode, and model to the generated note", () => {
    const md = buildQuoteNoteMarkdown("### Genre\n- Quote: hi", {
      topic: "Love",
      keepSimple: true,
      model: "gemini-3.1-flash-lite"
    });

    expect(md).toBe(
      "### Genre\n- Quote: hi\n\n> Topic: Love.\n> Keep It Simple: true.\n> Model: gemini-3.1-flash-lite."
    );
  });

  test("defaults the footer topic when none is given", () => {
    const md = buildQuoteNoteMarkdown("body", { topic: "", keepSimple: false, model: "m" });
    expect(md).toContain(`> Topic: ${DEFAULT_TOPIC}.`);
  });
});

describe("constants prompts and genre inputs", () => {
  test("structured prompt names the concrete topic and requests every field", () => {
    const prompt = buildStructuredQuotePrompt({ topic: "Courage" });
    expect(prompt).toContain("Courage");
    for (const field of ["quote", "author", "meaning", "implementation", "why"]) {
      expect(prompt).toContain(field);
    }
  });

  test("structured prompt asks for brevity when keepSimple is set", () => {
    expect(buildStructuredQuotePrompt({ topic: "Hope", keepSimple: true })).toContain("one short sentence");
    expect(buildStructuredQuotePrompt({ topic: "Hope", keepSimple: false })).toContain("two or three sentences");
  });

  test("inline prompt asks only for a quote and its attribution", () => {
    const prompt = buildInlineQuotePrompt({ topic: "Stoicism" });
    expect(prompt).toContain("Stoicism");
    expect(prompt).toContain("Return only the quote text and the person");
    expect(prompt).not.toContain("Meaning");
  });

  test("genre inputs expose a dropdown and a custom text field", () => {
    const [genreInput, customInput] = buildGenreInputs();
    expect(genreInput.type).toBe("select");
    expect(genreInput.value).toBe(DEFAULT_TOPIC);
    expect(genreInput.options.map((o) => o.value)).toContain(CUSTOM_GENRE);
    expect(genreInput.options).toHaveLength(GENRES.length + 1);
    expect(customInput.type).toBe("text");
  });

  test("topic pool excludes the Random Topic placeholder", () => {
    expect(TOPIC_POOL).not.toContain(DEFAULT_TOPIC);
    expect(TOPIC_POOL).toHaveLength(GENRES.length - 1);
  });

  test("pickRandomTopic always returns a concrete genre", () => {
    for (const r of [0, 0.25, 0.5, 0.999, 1]) {
      const topic = pickRandomTopic(() => r);
      expect(TOPIC_POOL).toContain(topic);
    }
  });

  test("pickRandomTopic clamps out-of-range random sources", () => {
    expect(pickRandomTopic(() => 1.5)).toBe(TOPIC_POOL[TOPIC_POOL.length - 1]);
    expect(pickRandomTopic(() => -1)).toBe(TOPIC_POOL[0]);
  });

  test("model options hide retired and shutting-down models", () => {
    const options = buildModelOptions();
    const values = options.map((option) => option.value);

    expect(values).not.toContain("gemini-2.5-flash-lite");
    expect(values).not.toContain("gemini-3.6-flash");
    expect(values).toContain(DEFAULT_GEMINI_MODEL);
    expect(options).toHaveLength(GEMINI_MODELS.filter((model) => !model.legacy).length);
  });

  test("resolveTopic prefers the custom requirement", () => {
    expect(resolveTopic(CUSTOM_GENRE, "quotes about rain")).toBe("quotes about rain");
    expect(resolveTopic("Love", "quotes about rain")).toBe("quotes about rain");
  });

  test("resolveTopic uses the dropdown when no custom text is given", () => {
    expect(resolveTopic("Love", "")).toBe("Love");
    expect(resolveTopic("Love", "   ")).toBe("Love");
  });

  test("Random Topic resolves to a real genre instead of the placeholder", () => {
    const topic = resolveTopic(DEFAULT_TOPIC, "", () => 0);
    expect(topic).not.toBe(DEFAULT_TOPIC);
    expect(TOPIC_POOL).toContain(topic);
  });

  test("an empty or custom-only selection also picks a real genre", () => {
    expect(TOPIC_POOL).toContain(resolveTopic("", "", () => 0));
    expect(TOPIC_POOL).toContain(resolveTopic(CUSTOM_GENRE, "", () => 0));
  });

  test("resolveTopic tolerates non-string selections instead of throwing", () => {
    expect(TOPIC_POOL).toContain(resolveTopic(42, null, () => 0));
    expect(resolveTopic("Love", 42)).toBe("Love");
  });

  test("resolveTopic sanitizes and caps the custom requirement", () => {
    expect(resolveTopic("Love", "multi\nline # heading")).toBe("multi line # heading");
    expect(resolveTopic("Love", "x".repeat(500)).length).toBeLessThanOrEqual(120);
  });
});

describe("renderQuoteNote", () => {
  const fields = {
    quote: "Stay hungry.",
    author: "Steve Jobs",
    meaning: "Keep wanting more. Settle for nothing less.",
    implementation: ["Set a new goal weekly.", "Review it every Friday."],
    why: "Complacency kills progress.",
    topic: "Motivation"
  };

  test("renders the quote and author as a blockquote", () => {
    const md = renderQuoteNote(fields);
    const lines = md.split("\n");

    expect(lines).toContain("> “Stay hungry.”");
    expect(lines).toContain("> — **Steve Jobs**");
  });

  test("renders only the analysis sections as bold parent bullets", () => {
    const md = renderQuoteNote(fields);

    for (const label of ["Meaning", "Implementation", "Why"]) {
      expect(md).toContain(`- **${label}**`);
    }
    expect(md).not.toContain("- **Quote**");
  });

  test("nests content as sub-bullets under its parent", () => {
    const md = renderQuoteNote(fields);
    const lines = md.split("\n");

    expect(lines).toContain("  - Set a new goal weekly.");
    expect(lines).toContain("  - Review it every Friday.");
  });

  test("splits prose fields into one sub-bullet per sentence", () => {
    const md = renderQuoteNote(fields);

    expect(md).toContain("  - Keep wanting more.");
    expect(md).toContain("  - Settle for nothing less.");
    expect(md).toContain("  - Complacency kills progress.");
  });

  test("keeps a single-sentence field as one sub-bullet", () => {
    const md = renderQuoteNote({ ...fields, why: "One thought." });
    expect(md.match(/ {2}- One thought\./g)).toHaveLength(1);
  });

  test("accepts a flat string for implementation", () => {
    const md = renderQuoteNote({ ...fields, implementation: "Just start." });
    expect(md).toContain("  - Just start.");
  });

  test("drops empty implementation steps", () => {
    const md = renderQuoteNote({ ...fields, implementation: ["", "  ", "Do the work."] });
    expect(md).toContain("  - Do the work.");
    expect(md).not.toContain("  - \n");
  });

  test("never inherits a model-formatted list or heading", () => {
    const md = renderQuoteNote(fields);
    expect(md).not.toContain("- Quote:");
    expect(md.match(/###/g)).toHaveLength(1);
  });

  test("falls back to the default topic for a blank heading", () => {
    expect(renderQuoteNote({ ...fields, topic: "  " })).toContain(`### ${DEFAULT_TOPIC}`);
  });

  test("falls back to Unknown when the author is blank", () => {
    expect(renderQuoteNote({ ...fields, author: "  " })).toContain("> — **Unknown**");
  });

  test("renders a placeholder when meaning or why is empty", () => {
    const md = renderQuoteNote({ ...fields, meaning: "", why: "   " });

    expect(md).toContain(`- **Meaning**\n  - ${NO_PROSE_FALLBACK}`);
    expect(md).toContain(`- **Why**\n  - ${NO_PROSE_FALLBACK}`);
  });

  test("tolerates a non-string topic and non-string steps instead of throwing", () => {
    const md = renderQuoteNote({ ...fields, topic: 42, implementation: [1, "Do it.", null] });

    expect(md).toContain(`### ${DEFAULT_TOPIC}`);
    expect(md).toContain("  - Do it.");
  });
});
