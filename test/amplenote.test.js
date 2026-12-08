import { jest } from "@jest/globals";
import {
  getApiKey,
  requireApiKey,
  alert,
  prompt,
  createNote,
  insertNoteContent,
  insertMarkdownOrFallback,
  openNote
} from "../lib/api/amplenote.js";
import { PLUGIN_NAME } from "../lib/constants.js";

describe("api/amplenote.js", () => {
  describe("getApiKey", () => {
    test("returns the trimmed key from settings", () => {
      expect(getApiKey({ settings: { "Gemini API Key": "  abc123  " } })).toBe("abc123");
    });

    test("returns an empty string when the setting is absent", () => {
      expect(getApiKey({ settings: {} })).toBe("");
    });

    test("returns an empty string when app or settings is missing", () => {
      expect(getApiKey({})).toBe("");
      expect(getApiKey(null)).toBe("");
    });

    test("returns an empty string for a non-string setting", () => {
      expect(getApiKey({ settings: { "Gemini API Key": 42 } })).toBe("");
      expect(getApiKey({ settings: { "Gemini API Key": { nested: true } } })).toBe("");
      expect(getApiKey({ settings: { "Gemini API Key": null } })).toBe("");
    });
  });

  describe("requireApiKey", () => {
    test("returns the key without alerting when present", async () => {
      const app = { settings: { "Gemini API Key": "abc123" }, alert: jest.fn() };

      await expect(requireApiKey(app)).resolves.toBe("abc123");
      expect(app.alert).not.toHaveBeenCalled();
    });

    test("alerts once with the plugin preface and returns null when missing", async () => {
      const app = { settings: {}, alert: jest.fn() };

      await expect(requireApiKey(app)).resolves.toBeNull();
      expect(app.alert).toHaveBeenCalledTimes(1);

      const [message, options] = app.alert.mock.calls[0];
      expect(message).toContain("No Gemini API key found");
      expect(options).toEqual({ preface: PLUGIN_NAME });
    });

    test("treats a non-string setting as missing instead of throwing", async () => {
      const app = { settings: { "Gemini API Key": 42 }, alert: jest.fn() };

      await expect(requireApiKey(app)).resolves.toBeNull();
      expect(app.alert).toHaveBeenCalledTimes(1);
    });
  });

  describe("alert", () => {
    test("forwards the message and options to app.alert", async () => {
      const app = { alert: jest.fn().mockResolvedValue("ok") };

      await expect(alert(app, "hi", { preface: "X" })).resolves.toBe("ok");
      expect(app.alert).toHaveBeenCalledWith("hi", { preface: "X" });
    });

    test("defaults options to an empty object when omitted", async () => {
      const app = { alert: jest.fn().mockResolvedValue(null) };

      await alert(app, "hi");
      expect(app.alert).toHaveBeenCalledWith("hi", {});
    });
  });

  describe("prompt", () => {
    test("forwards the options and returns the collected values", async () => {
      const app = { prompt: jest.fn().mockResolvedValue(["a"]) };

      await expect(prompt(app, "pick", { inputs: [] })).resolves.toEqual(["a"]);
      expect(app.prompt).toHaveBeenCalledWith("pick", { inputs: [] });
    });

    test("returns null when the user cancels", async () => {
      const app = { prompt: jest.fn().mockResolvedValue(null) };
      await expect(prompt(app, "pick", { inputs: [] })).resolves.toBeNull();
    });
  });

  describe("createNote", () => {
    test("forwards the name and tags and returns the uuid", async () => {
      const app = { createNote: jest.fn().mockResolvedValue("uuid-1") };

      await expect(createNote(app, "Title", ["-a"])).resolves.toBe("uuid-1");
      expect(app.createNote).toHaveBeenCalledWith("Title", ["-a"]);
    });
  });

  describe("insertNoteContent", () => {
    test("appends at the end of the note", async () => {
      const app = { insertNoteContent: jest.fn().mockResolvedValue(undefined) };

      await insertNoteContent(app, "uuid-1", "body");
      expect(app.insertNoteContent).toHaveBeenCalledWith({ uuid: "uuid-1" }, "body", { atEnd: true });
    });
  });

  describe("openNote", () => {
    test("navigates to the note URL", async () => {
      const app = { navigate: jest.fn().mockResolvedValue(undefined) };

      await openNote(app, "uuid-1");
      expect(app.navigate).toHaveBeenCalledWith("https://www.amplenote.com/notes/uuid-1");
    });
  });

  describe("insertMarkdownOrFallback", () => {
    test("prefers replaceSelection and returns null on success", async () => {
      const replaceSelection = jest.fn().mockResolvedValue(true);
      const app = { context: { replaceSelection } };

      await expect(insertMarkdownOrFallback(app, "**md**")).resolves.toBeNull();
      expect(replaceSelection).toHaveBeenCalledWith("**md**");
    });

    test("binds replaceSelection to the context object", async () => {
      let self = null;
      const app = {
        context: {
          marker: "ctx",
          replaceSelection: jest.fn(async function () {
            self = this;
            return true;
          })
        }
      };

      await insertMarkdownOrFallback(app, "md");
      expect(self).toBe(app.context);
    });

    test("returns the markdown when replaceSelection reports false", async () => {
      const app = { context: { replaceSelection: jest.fn().mockResolvedValue(false) } };

      await expect(insertMarkdownOrFallback(app, "**md**")).resolves.toBe("**md**");
    });

    test("treats a non-false resolution (undefined) as success", async () => {
      const app = { context: { replaceSelection: jest.fn().mockResolvedValue(undefined) } };

      await expect(insertMarkdownOrFallback(app, "md")).resolves.toBeNull();
    });

    test("falls back to the markdown when replaceSelection throws", async () => {
      const app = { context: { replaceSelection: jest.fn().mockRejectedValue(new Error("no editor")) } };

      await expect(insertMarkdownOrFallback(app, "**md**")).resolves.toBe("**md**");
    });

    test("falls back when the host exposes no context", async () => {
      await expect(insertMarkdownOrFallback({}, "**md**")).resolves.toBe("**md**");
      await expect(insertMarkdownOrFallback(null, "**md**")).resolves.toBe("**md**");
    });

    test("falls back when replaceSelection is not a function", async () => {
      const app = { context: { replaceSelection: "not-a-function" } };
      await expect(insertMarkdownOrFallback(app, "**md**")).resolves.toBe("**md**");
    });
  });
});
