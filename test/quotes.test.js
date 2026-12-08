import { jest } from "@jest/globals";
import { parseDummyJson, parseStoic, fetchRandomQuote } from "../lib/api/quotes.js";
import { QUOTE_PROVIDERS } from "../lib/constants.js";

describe("api/quotes.js", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("parseDummyJson", () => {
    test("normalizes a valid payload", () => {
      expect(parseDummyJson({ quote: " Stay hungry. ", author: " Steve Jobs " })).toEqual({
        text: "Stay hungry.",
        author: "Steve Jobs"
      });
    });

    test("falls back to Unknown when the author is missing", () => {
      expect(parseDummyJson({ quote: "Stay hungry." })).toEqual({
        text: "Stay hungry.",
        author: "Unknown"
      });
    });

    test("returns null for malformed payloads", () => {
      expect(parseDummyJson(null)).toBeNull();
      expect(parseDummyJson({ author: "Someone" })).toBeNull();
      expect(parseDummyJson({ quote: "  ", author: "Someone" })).toBeNull();
    });

    test("collapses newlines so provider text cannot inject markdown blocks", () => {
      const parsed = parseDummyJson({ quote: "Real quote\n# Injected heading", author: "X" });

      expect(parsed.text).toBe("Real quote # Injected heading");
      expect(parsed.text).not.toContain("\n");
    });

    test("caps an oversized quote and author", () => {
      const parsed = parseDummyJson({ quote: "q".repeat(900), author: "a".repeat(200) });

      expect(parsed.text.length).toBeLessThanOrEqual(500);
      expect(parsed.author.length).toBeLessThanOrEqual(80);
    });

    test("falls back to Unknown when the author is only control characters", () => {
      expect(parseDummyJson({ quote: "Stay hungry.", author: "\u0000\u200B" })).toEqual({
        text: "Stay hungry.",
        author: "Unknown"
      });
    });
  });

  describe("parseStoic", () => {
    test("normalizes the { text, author } payload", () => {
      expect(parseStoic({ text: " It can ruin your life. ", author: " Marcus Aurelius " })).toEqual({
        text: "It can ruin your life.",
        author: "Marcus Aurelius"
      });
    });

    test("returns null when the text is missing", () => {
      expect(parseStoic({})).toBeNull();
      expect(parseStoic({ author: "Seneca" })).toBeNull();
    });
  });

  describe("fetchRandomQuote", () => {
    test("returns a normalized quote tagged with its source", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ quote: "Talk is cheap.", author: "Linus Torvalds" })
      });

      const quote = await fetchRandomQuote(QUOTE_PROVIDERS.DUMMY);
      expect(quote).toEqual({ text: "Talk is cheap.", author: "Linus Torvalds", source: "DummyJSON" });
      expect(global.fetch.mock.calls[0][1].headers.Accept).toBe("application/json");
    });

    test("calls the www Stoic host directly (no CORS-blocking redirect)", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ text: "Waste no more time.", author: "Marcus Aurelius" })
      });

      const quote = await fetchRandomQuote(QUOTE_PROVIDERS.STOIC);
      expect(global.fetch).toHaveBeenCalledWith("https://www.stoic-quotes.com/api/quote", expect.any(Object));
      expect(quote.source).toBe("Stoic Quotes");
    });

    test("throws on an unknown provider", async () => {
      await expect(fetchRandomQuote("nope")).rejects.toThrow("Unknown quote provider");
    });

    test("throws a readable error on a non-OK response", async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.STOIC)).rejects.toThrow("Stoic Quotes responded with status 503");
    });

    test("throws when the payload cannot be parsed", async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ unexpected: true }) });

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.DUMMY)).rejects.toThrow("unexpected payload");
    });

    test("throws a readable error when the body is not JSON", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError("Unexpected token < in JSON");
        }
      });

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.DUMMY)).rejects.toThrow("unexpected response");
    });

    test("rejects a downgraded redirect even when the response is an error", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 404,
        url: "http://www.stoic-quotes.com/api/quote",
        json: async () => ({})
      });

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.STOIC)).rejects.toThrow(/non-HTTPS/);
    });

    test("wraps a network failure into a readable error", async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error("Failed to fetch"));

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.DUMMY)).rejects.toThrow("Failed to fetch");
    });

    test("rejects a redirect that downgraded to http", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        url: "http://www.stoic-quotes.com/api/quote",
        json: async () => ({ text: "Waste no more time.", author: "Marcus Aurelius" })
      });

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.STOIC)).rejects.toThrow(/non-HTTPS/);
    });

    test("accepts a response that stayed on https", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        url: "https://www.stoic-quotes.com/api/quote",
        json: async () => ({ text: "Waste no more time.", author: "Marcus Aurelius" })
      });

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.STOIC)).resolves.toMatchObject({ source: "Stoic Quotes" });
    });

    test("sanitizes provider text on the way through", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        url: "https://dummyjson.com/quotes/random",
        json: async () => ({ quote: "Real\n# Injected", author: "X" })
      });

      const quote = await fetchRandomQuote(QUOTE_PROVIDERS.DUMMY);
      expect(quote.text).toBe("Real # Injected");
    });

    test("reports an aborted request as a timeout naming the provider", async () => {
      const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
      global.fetch = jest.fn().mockRejectedValue(abort);

      await expect(fetchRandomQuote(QUOTE_PROVIDERS.DUMMY, { timeoutMs: 1500 })).rejects.toThrow(
        "DummyJSON timed out after 2s."
      );
    });
  });
});
