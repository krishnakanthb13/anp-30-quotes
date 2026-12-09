import { jest } from "@jest/globals";
import plugin from "../quotes.js";
import { DEFAULT_GEMINI_MODEL } from "../lib/constants.js";

function createMockApp(overrides = {}) {
  return {
    settings: { "Gemini API Key": "test-key" },
    alert: jest.fn().mockResolvedValue(null),
    prompt: jest.fn(),
    createNote: jest.fn().mockResolvedValue("note-uuid"),
    insertNoteContent: jest.fn().mockResolvedValue(undefined),
    navigate: jest.fn().mockResolvedValue(true),
    context: { replaceSelection: jest.fn().mockResolvedValue(true) },
    ...overrides
  };
}

function mockGeminiJson(payload) {
  return jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] })
  });
}

const NOTE_FIELDS = {
  quote: "Stay hungry.",
  author: "Steve Jobs",
  meaning: "Keep wanting more.",
  implementation: ["Set a new goal weekly.", "Review it every Friday."],
  why: "Complacency kills progress."
};

describe("quotes.js plugin entry point", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test("registers the insertText actions and the note generator", () => {
    expect(Object.keys(plugin.insertText)).toEqual(["DummyJSON Quote", "Stoic Quote", "AI Quote"]);
    expect(Object.keys(plugin.appOption)).toEqual(["AI Quote Note"]);
  });

  describe("DummyJSON Quote (insertText)", () => {
    test("inserts the quote and author with no provider line", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ quote: "Stay hungry.", author: "Steve Jobs" })
      });
      const app = createMockApp();

      const result = await plugin.insertText["DummyJSON Quote"](app);

      expect(result).toBeNull();
      expect(app.context.replaceSelection).toHaveBeenCalledWith("> “Stay hungry.”\n>\n> — **Steve Jobs**");
      expect(app.prompt).not.toHaveBeenCalled();
    });

    test("returns the markdown when replaceSelection is unavailable", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ quote: "Stay hungry.", author: "Steve Jobs" })
      });
      const app = createMockApp({ context: {} });

      expect(await plugin.insertText["DummyJSON Quote"](app)).toContain("“Stay hungry.”");
    });

    test("treats replaceSelection resolving undefined as success", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ quote: "Stay hungry.", author: "Steve Jobs" })
      });
      const app = createMockApp();
      app.context.replaceSelection.mockResolvedValue(undefined);

      expect(await plugin.insertText["DummyJSON Quote"](app)).toBeNull();
    });

    test("alerts and inserts nothing when the provider fails", async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error("Failed to fetch"));
      const app = createMockApp();

      expect(await plugin.insertText["DummyJSON Quote"](app)).toBeNull();
      expect(app.alert.mock.calls[0][0]).toContain("Unable to fetch quote");
      expect(app.context.replaceSelection).not.toHaveBeenCalled();
    });
  });

  describe("Stoic Quote (insertText)", () => {
    test("inserts a Stoic quote", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ text: "Waste no more time.", author: "Marcus Aurelius" })
      });
      const app = createMockApp();

      await plugin.insertText["Stoic Quote"](app);

      expect(app.context.replaceSelection).toHaveBeenCalledWith("> “Waste no more time.”\n>\n> — **Marcus Aurelius**");
    });

    test("does not duplicate the provider name in the error preface", async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error("Failed to fetch"));
      const app = createMockApp();

      await plugin.insertText["Stoic Quote"](app);

      expect(app.alert.mock.calls[0][1].preface).toBe("Stoic Quotes");
    });
  });

  describe("AI Quote (insertText)", () => {
    test("never prompts - it inserts immediately", async () => {
      global.fetch = mockGeminiJson({ quote: "Stay hungry.", author: "Steve Jobs" });
      const app = createMockApp();

      const result = await plugin.insertText["AI Quote"](app);

      expect(app.prompt).not.toHaveBeenCalled();
      expect(result).toBeNull();
      expect(app.context.replaceSelection).toHaveBeenCalledWith("> “Stay hungry.”\n>\n> — **Steve Jobs**");
    });

    test("warns and inserts nothing without an API key", async () => {
      const app = createMockApp({ settings: {} });

      expect(await plugin.insertText["AI Quote"](app)).toBeNull();
      expect(app.prompt).not.toHaveBeenCalled();
      expect(app.alert.mock.calls[0][0]).toContain("No Gemini API key found");
    });

    test("requests structured JSON for a concrete topic, never the placeholder", async () => {
      global.fetch = mockGeminiJson({ quote: "Stay hungry.", author: "Steve Jobs" });
      const app = createMockApp();

      await plugin.insertText["AI Quote"](app);

      const promptText = JSON.parse(global.fetch.mock.calls[0][1].body).contents[0].parts[0].text;
      expect(promptText).not.toContain("Random Topic");
      expect(promptText).toMatch(/<topic>.+<\/topic>/);
    });

    test("alerts when Gemini fails", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ error: { message: "quota" } })
      });
      const app = createMockApp();

      expect(await plugin.insertText["AI Quote"](app)).toBeNull();
      expect(app.alert.mock.calls.at(-1)[0]).toContain("Quote generation failed");
    });
  });

  describe("AI Quote Note (appOption)", () => {
    test("warns and stops when no API key is configured", async () => {
      const app = createMockApp({ settings: {} });

      await plugin.appOption["AI Quote Note"](app);

      expect(app.prompt).not.toHaveBeenCalled();
      expect(app.createNote).not.toHaveBeenCalled();
      expect(app.alert.mock.calls[0][0]).toContain("No Gemini API key found");
    });

    test("stops cleanly when the prompt is cancelled", async () => {
      const app = createMockApp();
      app.prompt.mockResolvedValue(null);

      await plugin.appOption["AI Quote Note"](app);

      expect(app.createNote).not.toHaveBeenCalled();
      expect(app.alert).toHaveBeenLastCalledWith("Operation has been cancelled. Tata! Bye Bye! Cya!", {
        preface: "Quotes"
      });
    });

    test("reports a prompt that throws instead of rejecting the action", async () => {
      const app = createMockApp();
      app.prompt.mockRejectedValue(new Error("prompt failed"));

      await expect(plugin.appOption["AI Quote Note"](app)).resolves.toBeUndefined();

      expect(app.createNote).not.toHaveBeenCalled();
      expect(app.alert.mock.calls[0][0]).toContain("Could not read your quote options.");
      expect(app.alert.mock.calls[0][0]).toContain("prompt failed");
    });

    test("alerts exactly once when the API key is missing", async () => {
      const app = createMockApp({ settings: {} });

      await plugin.appOption["AI Quote Note"](app);
      await plugin.insertText["AI Quote"](app);

      expect(app.alert).toHaveBeenCalledTimes(2);
      expect(app.alert.mock.calls.every(([message]) => message.includes("No Gemini API key found"))).toBe(true);
    });

    test("offers the model dropdown, genre dropdown, and custom field", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);

      await plugin.appOption["AI Quote Note"](app);

      const [, options] = app.prompt.mock.calls[0];
      const types = options.inputs.map((i) => i.type);
      expect(types).toEqual(["select", "select", "text", "checkbox"]);

      const modelValues = options.inputs[0].options.map((o) => o.value);
      expect(modelValues).not.toContain("gemini-2.5-flash-lite");
      expect(modelValues).not.toContain("gemini-3.6-flash");
    });

    test("requests structured fields rather than formatted markdown", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);

      await plugin.appOption["AI Quote Note"](app);

      const body = JSON.parse(global.fetch.mock.calls[0][1].body);
      expect(body.generationConfig.responseMimeType).toBe("application/json");
      expect(body.generationConfig.responseSchema.required).toEqual([
        "quote",
        "author",
        "meaning",
        "implementation",
        "why"
      ]);
    });

    test("renders the quote as a blockquote and the analysis as nested bullets", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);

      await plugin.appOption["AI Quote Note"](app);

      const content = app.insertNoteContent.mock.calls[0][1];
      expect(content).toContain("### Love");
      expect(content).toContain("> “Stay hungry.”\n>\n> — **Steve Jobs**");
      expect(content).toContain("- **Meaning**\n  - Keep wanting more.");
      expect(content).toContain("- **Implementation**\n  - Set a new goal weekly.\n  - Review it every Friday.");
      expect(content).toContain("- **Why**\n  - Complacency kills progress.");
      expect(content).not.toContain("- **Quote**");
    });

    test("Random Topic sends a concrete genre, never the placeholder text", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Random Topic", "", false]);

      await plugin.appOption["AI Quote Note"](app);

      const promptText = JSON.parse(global.fetch.mock.calls[0][1].body).contents[0].parts[0].text;
      expect(promptText).not.toContain("Random Topic");

      const title = app.createNote.mock.calls[0][0];
      expect(title).not.toContain("Random Topic");
    });

    test("creates a timestamped tagged note, writes the quote, and navigates", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);

      await plugin.appOption["AI Quote Note"](app);

      const [name, tags] = app.createNote.mock.calls[0];
      expect(name).toMatch(/^Love — \d{6}_\d{6}$/);
      expect(tags).toEqual(["-reports/-quotes"]);

      expect(app.insertNoteContent).toHaveBeenCalledWith({ uuid: "note-uuid" }, expect.stringContaining("### Love"), {
        atEnd: true
      });
      expect(app.navigate).toHaveBeenCalledWith("https://www.amplenote.com/notes/note-uuid");
    });

    test("uses the custom requirement in the note title", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "custom", "quotes about rain", false]);

      await plugin.appOption["AI Quote Note"](app);

      expect(app.createNote.mock.calls[0][0]).toMatch(/^quotes about rain — \d{6}_\d{6}$/);
    });

    test("falls back to a backup model when the chosen one is overloaded", async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: { message: "high demand" } }) })
        .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: { message: "high demand" } }) })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(NOTE_FIELDS) }] } }] })
        });
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);

      await plugin.appOption["AI Quote Note"](app);

      expect(app.createNote).toHaveBeenCalled();
      expect(app.insertNoteContent).toHaveBeenCalledWith(
        { uuid: "note-uuid" },
        expect.stringContaining("Stay hungry."),
        { atEnd: true }
      );
    });

    test("reports a Gemini failure without creating a note", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ error: { message: "quota" } })
      });
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);

      await plugin.appOption["AI Quote Note"](app);

      expect(app.createNote).not.toHaveBeenCalled();
      expect(app.alert.mock.calls.at(-1)[0]).toContain("Quote generation failed");
    });

    test("reports a note-write failure without losing the quote", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);
      app.insertNoteContent.mockRejectedValue(new Error("note write failed\n# injected"));

      await plugin.appOption["AI Quote Note"](app);

      expect(app.createNote).toHaveBeenCalled();
      expect(app.navigate).not.toHaveBeenCalled();

      const [message, options] = app.alert.mock.calls.at(-1);
      expect(message).toContain("Could not write the quote into the new note (note-uuid).");
      expect(message).toContain("note write failed");
      expect(message).not.toContain("\n# injected");
      expect(options).toEqual({ preface: "Quotes" });
    });

    test("reports a note-creation failure distinctly", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);
      app.createNote.mockRejectedValue(new Error("quota exceeded"));

      await plugin.appOption["AI Quote Note"](app);

      expect(app.insertNoteContent).not.toHaveBeenCalled();
      expect(app.alert.mock.calls.at(-1)[0]).toContain("Could not create the quote note.");
    });

    test("reports a navigation failure as saved instead of losing the note", async () => {
      global.fetch = mockGeminiJson(NOTE_FIELDS);
      const app = createMockApp();
      app.prompt.mockResolvedValue([DEFAULT_GEMINI_MODEL, "Love", "", false]);
      app.navigate.mockRejectedValue(new Error("offline"));

      await plugin.appOption["AI Quote Note"](app);

      expect(app.insertNoteContent).toHaveBeenCalled();
      expect(app.alert.mock.calls.at(-1)[0]).toContain("Quote saved, but the note could not be opened.");
    });

    test("logs fallback model in footer and deletes empty note on insert failure", async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
          json: async () => ({ error: { message: "models/gemini-4-hydrogen is not found" } })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
          json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(NOTE_FIELDS) }] } }] })
        });
      const app = createMockApp();
      app.deleteNote = jest.fn().mockResolvedValue(true);
      app.prompt.mockResolvedValue(["gemini-4-hydrogen", "Love", "", "false"]);
      app.insertNoteContent.mockRejectedValue(new Error("write failed"));

      await plugin.appOption["AI Quote Note"](app);

      expect(app.deleteNote).toHaveBeenCalledWith({ uuid: "note-uuid" });
      expect(app.insertNoteContent.mock.calls[0][1]).toContain(
        "> Model: gemini-3.1-flash-lite \\(fallback from gemini-4-hydrogen\\)."
      );
      expect(app.alert.mock.calls.at(-1)[0]).toContain("The empty note was removed.");
    });
  });
});
