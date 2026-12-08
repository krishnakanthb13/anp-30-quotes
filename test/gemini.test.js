import { jest } from "@jest/globals";
import {
  extractText,
  describeError,
  generateContent,
  generateContentWithRetry,
  generateStructuredQuote,
  generateStructuredFields,
  isRetryable,
  GeminiError
} from "../lib/api/gemini.js";
import {
  GEMINI_MODELS,
  INLINE_QUOTE_SCHEMA,
  EXTENDED_QUOTE_SCHEMA,
  EXTENDED_QUOTE_FIELDS,
  GEMINI_FLASH_LITE_CHAIN
} from "../lib/constants.js";

const NOTE_FIELDS = EXTENDED_QUOTE_FIELDS;

describe("api/gemini.js", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("model catalog", () => {
    test("uses real Gemini API model ids", () => {
      const ids = GEMINI_MODELS.map((m) => m.value);
      expect(ids).toEqual([
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-4-hydrogen",
        "gemini-3.8-flash",
        "gemini-3-flash-preview",
        "gemini-3.6-flash",
        "gemini-2.5-flash-lite"
      ]);
    });

    test("flags retired models as legacy", () => {
      const legacy = GEMINI_MODELS.filter((m) => m.legacy).map((m) => m.value);
      expect(legacy).toEqual(["gemini-3.6-flash", "gemini-2.5-flash-lite"]);
    });
  });

  describe("extractText", () => {
    test("returns the first text part", () => {
      const data = { candidates: [{ content: { parts: [{ text: "### Genre\n- Quote: hi" }] } }] };
      expect(extractText(data)).toBe("### Genre\n- Quote: hi");
    });

    test("returns an empty string when there is no candidate", () => {
      expect(extractText({})).toBe("");
      expect(extractText(null)).toBe("");
    });
  });

  describe("describeError", () => {
    test("explains auth failures", () => {
      expect(describeError(403, null)).toMatch(/rejected the API key/);
    });

    test("explains rate limits", () => {
      expect(describeError(429, null)).toMatch(/rate limit/);
    });

    test("surfaces the API message", () => {
      expect(describeError(400, { error: { message: "bad model" } })).toBe("Gemini error 400: bad model");
    });

    test("collapses and caps an upstream message before it reaches an alert", () => {
      const message = describeError(400, { error: { message: "line one\n# injected".concat("x".repeat(500)) } });

      expect(message).not.toContain("\n");
      expect(message.length).toBeLessThanOrEqual(320);
    });

    test("ignores a non-string upstream message", () => {
      expect(describeError(400, { error: { message: { nested: true } } })).toBe("Gemini request failed with status 400.");
    });

    test("sanitizes the block reason", () => {
      expect(describeError(200, { promptFeedback: { blockReason: "SAFETY\n# injected" } })).toBe(
        "Gemini blocked this request (SAFETY # injected). Try a different topic."
      );
    });
  });

  describe("generateContent", () => {
    test("throws without an API key", async () => {
      await expect(generateContent({ apiKey: "", model: "gemini-3.1-flash-lite", prompt: "hi" })).rejects.toThrow(
        "No Gemini API key configured"
      );
    });

    test("posts to the model endpoint with the key header and returns text", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: "  A quote.  " }] } }] })
      });

      const text = await generateContent({
        apiKey: "test-key",
        model: "gemini-3.1-flash-lite",
        prompt: "Give me a quote"
      });

      expect(text).toBe("A quote.");
      const [url, init] = global.fetch.mock.calls[0];
      expect(url).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent"
      );
      expect(init.headers["x-goog-api-key"]).toBe("test-key");

      const body = JSON.parse(init.body);
      expect(body.contents[0].parts[0].text).toBe("Give me a quote");
      expect(body.safetySettings).toHaveLength(4);
      expect(body.generationConfig.responseMimeType).toBeUndefined();
    });

    test("requests JSON output when a response schema is supplied", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"quote":"hi","author":"me"}' }] } }] })
      });

      await generateContent({
        apiKey: "k",
        model: "gemini-3.1-flash-lite",
        prompt: "hi",
        responseSchema: INLINE_QUOTE_SCHEMA
      });

      const body = JSON.parse(global.fetch.mock.calls[0][1].body);
      expect(body.generationConfig.responseMimeType).toBe("application/json");
      expect(body.generationConfig.responseSchema).toEqual(INLINE_QUOTE_SCHEMA);
    });

    test("throws a readable error on a rejected request", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ error: { message: "quota" } })
      });

      await expect(generateContent({ apiKey: "k", model: "gemini-3.1-flash-lite", prompt: "hi" })).rejects.toThrow(
        /rate limit/
      );
    });

    test("throws when a prompt is blocked by safety filters", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] })
      });

      await expect(generateContent({ apiKey: "k", model: "gemini-3.1-flash-lite", prompt: "hi" })).rejects.toThrow(
        /blocked this request \(SAFETY\)/
      );
    });

    test("throws when the response has no content", async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ candidates: [] }) });

      await expect(generateContent({ apiKey: "k", model: "gemini-3.1-flash-lite", prompt: "hi" })).rejects.toThrow(
        /empty response/
      );
    });

    test("explains an empty response caused by the output token limit", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }] })
      });

      await expect(generateContent({ apiKey: "k", model: "m", prompt: "hi" })).rejects.toThrow(/output token limit/);
    });

    test("explains an empty response blocked mid-generation", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] })
      });

      await expect(generateContent({ apiKey: "k", model: "m", prompt: "hi" })).rejects.toThrow(
        /blocked this response \(SAFETY\)/
      );
    });

    test("reports a body read that stalls past the timeout as a 504", async () => {
      const abort = Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw abort;
        }
      });

      const err = await generateContent({ apiKey: "k", model: "m", prompt: "hi", timeoutMs: 250 }).catch((e) => e);

      expect(err).toBeInstanceOf(GeminiError);
      expect(err.status).toBe(504);
      expect(err.message).toMatch(/did not respond within/);
    });

    test("does not leak the API key into the endpoint URL", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] })
      });

      await generateContent({ apiKey: "SECRET123", model: "gemini-3.1-flash-lite", prompt: "hi" });

      const [url, options] = global.fetch.mock.calls[0];
      expect(url).not.toContain("SECRET123");
      expect(options.headers["x-goog-api-key"]).toBe("SECRET123");
    });

    test("rejects a redirect that downgraded to http", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        url: "http://generativelanguage.googleapis.com/v1beta/x",
        json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] })
      });

      await expect(generateContent({ apiKey: "k", model: "m", prompt: "hi" })).rejects.toThrow(/non-HTTPS/);
    });

    test("accepts a response that stayed on https", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        url: "https://generativelanguage.googleapis.com/v1beta/x",
        json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] })
      });

      await expect(generateContent({ apiKey: "k", model: "m", prompt: "hi" })).resolves.toBe("ok");
    });

    test("reports an aborted request as a 504 timeout", async () => {
      const abort = Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
      global.fetch = jest.fn().mockRejectedValue(abort);

      const err = await generateContent({ apiKey: "k", model: "m", prompt: "hi", timeoutMs: 250 }).catch((e) => e);

      expect(err).toBeInstanceOf(GeminiError);
      expect(err.status).toBe(504);
      expect(err.message).toMatch(/did not respond within/);
      expect(err.message).toMatch(/0s|1s/);
    });

    test("isRetryable for a timeout so a fallback model is tried", async () => {
      const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
      global.fetch = jest.fn().mockRejectedValue(abort);

      const err = await generateContent({ apiKey: "k", model: "m", prompt: "hi" }).catch((e) => e);
      expect(isRetryable(err)).toBe(true);
    });

    test("reports a network failure as status 0 and stays sanitized", async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error("connect ECONNREFUSED\n# injected"));

      const err = await generateContent({ apiKey: "k", model: "m", prompt: "hi" }).catch((e) => e);

      expect(err).toBeInstanceOf(GeminiError);
      expect(err.status).toBe(0);
      expect(err.message).toContain("Could not reach Gemini");
      expect(err.message).not.toContain("\n");
    });

    test("treats an unparsable body as no body rather than throwing", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        url: "https://generativelanguage.googleapis.com/v1beta/x",
        json: async () => {
          throw new SyntaxError("Unexpected token < in JSON");
        }
      });

      await expect(generateContent({ apiKey: "k", model: "m", prompt: "hi" })).rejects.toThrow(/status 500/);
    });
  });

  describe("isRetryable", () => {
    test("retries overload, throttling, server errors, and network failures", () => {
      for (const status of [0, 429, 500, 502, 503, 504]) {
        expect(isRetryable(new GeminiError("x", status))).toBe(true);
      }
    });

    test("does not retry hard failures", () => {
      expect(isRetryable(new GeminiError("x", 400))).toBe(false);
      expect(isRetryable(new GeminiError("x", 401))).toBe(false);
      expect(isRetryable(new Error("plain"))).toBe(false);
    });
  });

  describe("generateContentWithRetry", () => {
    const busy = () => ({ ok: false, status: 503, json: async () => ({ error: { message: "high demand" } }) });
    const ok = (text = "ok") => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] })
    });

    test("retries a 503 on the same model and then succeeds", async () => {
      global.fetch = jest.fn().mockResolvedValueOnce(busy()).mockResolvedValueOnce(ok("recovered"));

      const text = await generateContentWithRetry({
        apiKey: "k",
        prompt: "hi",
        models: ["gemini-3.1-flash-lite"],
        attempts: 2,
        retryDelayMs: 0
      });

      expect(text).toBe("recovered");
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(global.fetch.mock.calls.every(([url]) => url.includes("gemini-3.1-flash-lite"))).toBe(true);
    });

    test("retries a network failure on the same model and then succeeds", async () => {
      global.fetch = jest
        .fn()
        .mockRejectedValueOnce(new Error("connect ECONNREFUSED"))
        .mockResolvedValueOnce(ok("recovered"));

      const text = await generateContentWithRetry({
        apiKey: "k",
        prompt: "hi",
        models: ["gemini-3.1-flash-lite"],
        attempts: 2,
        retryDelayMs: 0
      });

      expect(text).toBe("recovered");
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test("rejects an empty model list with a clear error", async () => {
      global.fetch = jest.fn();

      await expect(
        generateContentWithRetry({ apiKey: "k", prompt: "hi", models: [], attempts: 2, retryDelayMs: 0 })
      ).rejects.toThrow(/No Gemini models configured/);

      expect(global.fetch).not.toHaveBeenCalled();
    });

    test("falls back to the next Flash Lite model when the first stays overloaded", async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(busy())
        .mockResolvedValueOnce(busy())
        .mockResolvedValueOnce(ok("from backup"));

      const text = await generateContentWithRetry({
        apiKey: "k",
        prompt: "hi",
        attempts: 2,
        retryDelayMs: 0
      });

      expect(text).toBe("from backup");
      expect(global.fetch).toHaveBeenCalledTimes(3);
      expect(global.fetch.mock.calls[2][0]).toContain("gemini-3.5-flash-lite");
    });

    test("tries every model in the chain before giving up", async () => {
      global.fetch = jest.fn().mockResolvedValue(busy());

      await expect(
        generateContentWithRetry({ apiKey: "k", prompt: "hi", attempts: 2, retryDelayMs: 0 })
      ).rejects.toThrow(/All attempts were overloaded or rate limited/);

      expect(global.fetch).toHaveBeenCalledTimes(GEMINI_FLASH_LITE_CHAIN.length * 2);
    });

    test("names the attempted models in the final error", async () => {
      global.fetch = jest.fn().mockResolvedValue(busy());

      await expect(
        generateContentWithRetry({ apiKey: "k", prompt: "hi", attempts: 1, retryDelayMs: 0 })
      ).rejects.toThrow(/Tried: gemini-3.1-flash-lite, gemini-3.5-flash-lite/);
    });

    test("does not retry or fall back on an invalid API key", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ error: { message: "forbidden" } })
      });

      await expect(
        generateContentWithRetry({ apiKey: "k", prompt: "hi", attempts: 2, retryDelayMs: 0 })
      ).rejects.toThrow(/rejected the API key/);

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test("does not retry a safety block", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] })
      });

      await expect(
        generateContentWithRetry({ apiKey: "k", prompt: "hi", attempts: 2, retryDelayMs: 0 })
      ).rejects.toThrow(/blocked this request/);

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("generateStructuredQuote", () => {
    test("parses the JSON quote and author", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"quote":"Stay hungry.","author":"Steve Jobs"}' }] } }]
        })
      });

      const result = await generateStructuredQuote({
        apiKey: "k",
        model: "gemini-3.1-flash-lite",
        prompt: "hi",
        responseSchema: INLINE_QUOTE_SCHEMA
      });

      expect(result).toEqual({ quote: "Stay hungry.", author: "Steve Jobs" });
    });

    test("uses the inline token budget", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"quote":"a","author":"b"}' }] } }] })
      });

      await generateStructuredQuote({
        apiKey: "k",
        model: "gemini-3.1-flash-lite",
        prompt: "hi",
        responseSchema: INLINE_QUOTE_SCHEMA
      });

      const body = JSON.parse(global.fetch.mock.calls[0][1].body);
      expect(body.generationConfig.maxOutputTokens).toBe(512);
    });

    test("throws on non-JSON output", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: "not json" }] } }] })
      });

      await expect(
        generateStructuredQuote({
          apiKey: "k",
          model: "gemini-3.1-flash-lite",
          prompt: "hi",
          responseSchema: INLINE_QUOTE_SCHEMA
        })
      ).rejects.toThrow(/not valid JSON/);
    });

    test("throws when the quote field is empty", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"quote":"","author":"b"}' }] } }] })
      });

      await expect(
        generateStructuredQuote({
          apiKey: "k",
          model: "gemini-3.1-flash-lite",
          prompt: "hi",
          responseSchema: INLINE_QUOTE_SCHEMA
        })
      ).rejects.toThrow(/empty quote/);
    });

    test("defaults the author to Unknown when absent", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"quote":"stay hungry"}' }] } }] })
      });

      const result = await generateStructuredQuote({
        apiKey: "k",
        model: "gemini-3.1-flash-lite",
        prompt: "hi",
        responseSchema: INLINE_QUOTE_SCHEMA
      });

      expect(result.author).toBe("Unknown");
    });

    test("sanitizes the quote and author so model output cannot inject markdown", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: JSON.stringify({ quote: "Line one\n# Injected heading", author: "X\nY" }) }] } }
          ]
        })
      });

      const result = await generateStructuredQuote({
        apiKey: "k",
        model: "gemini-3.1-flash-lite",
        prompt: "hi",
        responseSchema: INLINE_QUOTE_SCHEMA
      });

      expect(result.quote).toBe("Line one # Injected heading");
      expect(result.author).toBe("X Y");
    });

    test("caps oversized quote and author fields", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: JSON.stringify({ quote: "q".repeat(900), author: "a".repeat(200) }) }] } }
          ]
        })
      });

      const result = await generateStructuredQuote({
        apiKey: "k",
        model: "gemini-3.1-flash-lite",
        prompt: "hi",
        responseSchema: INLINE_QUOTE_SCHEMA
      });

      expect(result.quote.length).toBeLessThanOrEqual(500);
      expect(result.author.length).toBeLessThanOrEqual(80);
    });

    test("parses a code-fenced JSON response", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '```json\n{"quote":"hi","author":"me"}\n```' }] } }]
        })
      });

      const result = await generateStructuredQuote({
        apiKey: "k",
        model: "gemini-3.1-flash-lite",
        prompt: "hi",
        responseSchema: INLINE_QUOTE_SCHEMA
      });

      expect(result).toEqual({ quote: "hi", author: "me" });
    });
  });

  describe("generateStructuredFields", () => {
    const payload = {
      quote: " Stay hungry. ",
      author: " Steve Jobs ",
      meaning: " Keep wanting more. ",
      implementation: [" Set a goal. ", " Review it. "],
      why: " Comfort kills. "
    };

    test("returns every requested field, trimmed", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] })
      });

      const result = await generateStructuredFields({
        apiKey: "k",
        fields: NOTE_FIELDS,
        responseSchema: EXTENDED_QUOTE_SCHEMA,
        prompt: "hi"
      });

      expect(result).toEqual({
        quote: "Stay hungry.",
        author: "Steve Jobs",
        meaning: "Keep wanting more.",
        implementation: ["Set a goal.", "Review it."],
        why: "Comfort kills."
      });
    });

    test("sends the extended schema and default token budget", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] })
      });

      await generateStructuredFields({
        apiKey: "k",
        fields: NOTE_FIELDS,
        responseSchema: EXTENDED_QUOTE_SCHEMA,
        prompt: "hi"
      });

      const body = JSON.parse(global.fetch.mock.calls[0][1].body);
      expect(body.generationConfig.responseSchema).toEqual(EXTENDED_QUOTE_SCHEMA);
      expect(body.generationConfig.maxOutputTokens).toBe(2048);
    });

    test("declares implementation as an array of strings in the schema", () => {
      expect(EXTENDED_QUOTE_SCHEMA.properties.implementation).toEqual({
        type: "array",
        items: { type: "string" }
      });
    });

    test("wraps a bare string implementation into a one-item array", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ ...payload, implementation: "Just start." }) }] } }]
        })
      });

      const result = await generateStructuredFields({
        apiKey: "k",
        fields: NOTE_FIELDS,
        responseSchema: EXTENDED_QUOTE_SCHEMA,
        prompt: "hi"
      });

      expect(result.implementation).toEqual(["Just start."]);
    });

    test("drops blank implementation steps", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: JSON.stringify({ ...payload, implementation: [" ", "Do it.", ""] }) }] } }
          ]
        })
      });

      const result = await generateStructuredFields({
        apiKey: "k",
        fields: NOTE_FIELDS,
        responseSchema: EXTENDED_QUOTE_SCHEMA,
        prompt: "hi"
      });

      expect(result.implementation).toEqual(["Do it."]);
    });

    test("sanitizes and caps every field before returning it", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      quote: "Line one\n# Injected",
                      author: "A\nB",
                      meaning: "One line.\n- Injected bullet",
                      implementation: ["Step\n# Injected", "x".repeat(900)],
                      why: "Because.\n> Injected quote"
                    })
                  }
                ]
              }
            }
          ]
        })
      });

      const result = await generateStructuredFields({
        apiKey: "k",
        fields: NOTE_FIELDS,
        responseSchema: EXTENDED_QUOTE_SCHEMA,
        prompt: "hi"
      });

      expect(result.quote).toBe("Line one # Injected");
      expect(result.author).toBe("A B");
      for (const value of [result.quote, result.author, result.meaning, result.why, ...result.implementation]) {
        expect(value).not.toContain("\n");
      }
      expect(result.implementation[1].length).toBeLessThanOrEqual(800);
    });

    test("yields an empty array when implementation is missing", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"quote":"hi"}' }] } }] })
      });

      const result = await generateStructuredFields({
        apiKey: "k",
        fields: NOTE_FIELDS,
        responseSchema: EXTENDED_QUOTE_SCHEMA,
        prompt: "hi"
      });

      expect(result.meaning).toBe("");
      expect(result.why).toBe("");
      expect(result.implementation).toEqual([]);
    });

    test("rejects a JSON array response", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: "[]" }] } }] })
      });

      await expect(
        generateStructuredFields({
          apiKey: "k",
          fields: NOTE_FIELDS,
          responseSchema: EXTENDED_QUOTE_SCHEMA,
          prompt: "hi"
        })
      ).rejects.toThrow(/unexpected response shape/);
    });

    test("rejects an object whose quote is missing or empty", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: '{"meaning":"only meaning"}' }] } }] })
      });

      await expect(
        generateStructuredFields({
          apiKey: "k",
          fields: NOTE_FIELDS,
          responseSchema: EXTENDED_QUOTE_SCHEMA,
          prompt: "hi"
        })
      ).rejects.toThrow(/empty quote/);
    });
  });
});
