import { sanitizeInline, assertSecureResponseUrl, trimText } from "../lib/utils/security.js";

describe("utils/security.js", () => {
  describe("trimText", () => {
    test("trims a string", () => {
      expect(trimText("  abc  ")).toBe("abc");
    });

    test("returns an empty string for non-strings instead of throwing", () => {
      for (const value of [null, undefined, 42, {}, [], true, NaN]) {
        expect(trimText(value)).toBe("");
      }
    });

    test("preserves an already-empty string", () => {
      expect(trimText("")).toBe("");
    });
  });

  describe("sanitizeInline", () => {
    test("collapses newlines so text cannot start a new markdown block", () => {
      expect(sanitizeInline("line one\n# heading\n- bullet")).toBe("line one # heading - bullet");
    });

    test("collapses carriage returns and tabs", () => {
      expect(sanitizeInline("a\r\nb\tc")).toBe("a b c");
    });

    test("strips control characters", () => {
      expect(sanitizeInline("a\u0000b\u0007c")).toBe("a b c");
    });

    test("strips soft hyphens and BOMs without leaving gaps", () => {
      expect(sanitizeInline("co\u00ADoperate")).toBe("cooperate");
      expect(sanitizeInline("\uFEFFquote")).toBe("quote");
    });

    test("strips the Arabic letter mark and Mongolian vowel separator", () => {
      expect(sanitizeInline("a\u061Cb\u180Ec")).toBe("abc");
    });

    test("keeps zero-width joiner and non-joiner so emoji and scripts survive", () => {
      expect(sanitizeInline("a\u200Db\u200Cc")).toBe("a\u200Db\u200Cc");
    });

    test("strips bidi override characters used for Trojan Source attacks", () => {
      expect(sanitizeInline("quote\u202Egnp.exe")).toBe("quote gnp.exe");
    });

    test("strips line and paragraph separators", () => {
      expect(sanitizeInline("a\u2028b\u2029c")).toBe("a b c");
    });

    test("trims surrounding whitespace", () => {
      expect(sanitizeInline("  spaced  ")).toBe("spaced");
    });

    test("truncates to the cap with an ellipsis", () => {
      const result = sanitizeInline("x".repeat(600), 50);
      expect(result).toHaveLength(50);
      expect(result.endsWith("…")).toBe(true);
    });

    test("leaves short text untouched", () => {
      expect(sanitizeInline("short", 50)).toBe("short");
    });

    test("returns an empty string when the cap is zero or negative", () => {
      expect(sanitizeInline("abc", 0)).toBe("");
      expect(sanitizeInline("abc", -5)).toBe("");
    });

    test("returns an empty string for non-strings", () => {
      for (const value of [null, undefined, 42, {}, [], true]) {
        expect(sanitizeInline(value)).toBe("");
      }
    });

    test("keeps multi-byte characters intact", () => {
      expect(sanitizeInline("“Bravo,” — naïve")).toBe("“Bravo,” — naïve");
    });

    test("never splits an emoji surrogate pair when truncating", () => {
      const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

      for (const maxLength of [2, 3, 4, 5, 6, 7, 8]) {
        const result = sanitizeInline("😀".repeat(6), maxLength);
        expect(lone.test(result)).toBe(false);
        expect(result.endsWith("…")).toBe(true);
      }
    });

    test("counts astral characters as one code point", () => {
      expect(sanitizeInline("😀😀😀😀😀", 3)).toBe("😀😀…");
    });
  });

  describe("assertSecureResponseUrl", () => {
    test("accepts an https final URL", () => {
      expect(() => assertSecureResponseUrl({ url: "https://www.stoic-quotes.com/api/quote" })).not.toThrow();
    });

    test("rejects a redirect that downgraded to http", () => {
      expect(() => assertSecureResponseUrl({ url: "http://www.stoic-quotes.com/api/quote" })).toThrow(/non-HTTPS/);
    });

    test("rejects an unparsable final URL", () => {
      expect(() => assertSecureResponseUrl({ url: "not-a-url" })).toThrow(/malformed URL/);
    });

    test("ignores a response without a url (test doubles)", () => {
      expect(() => assertSecureResponseUrl({})).not.toThrow();
      expect(() => assertSecureResponseUrl({ url: "" })).not.toThrow();
      expect(() => assertSecureResponseUrl(null)).not.toThrow();
    });
  });
});
