# Test Report — Quotes (`anp-30-quotes`)

| Metric              | Result |
| :------------------ | :----- |
| Total test suites   | 6 ✅   |
| Total tests         | 179    |
| Passed              | 179 ✅ |
| Failed              | 0 ✅   |
| Skipped             | 0 ✅   |
| Execution time      | 7.993 s |
| Confidence Score    | 9.5/10 |
| Regression Coverage | Yes    |

## Suite Breakdown

| Suite | Status | Focus |
| :--- | :---: | :--- |
| `test/security.test.js` | PASS | `sanitizeInline`, `trimText`, `assertSecureResponseUrl`, Trojan Source / emoji surrogate safety |
| `test/quotes.test.js` | PASS | DummyJSON & Stoic Quotes parsers, sanitization, timeouts, HTTPS redirect checks |
| `test/utils.test.js` | PASS | Datetime stamps, `escapeMarkdownInline` rendering, genres, `<topic>` prompt builders |
| `test/gemini.test.js` | PASS | REST client, retry/fallback, `warrantsModelFallback`, `parseRetryAfter`, `withTimeout`, structured JSON |
| `test/amplenote.test.js` | PASS | `app.*` wrappers, `requireApiKey`, `insertMarkdownOrFallback` |
| `test/plugin.test.js` | PASS | End-to-end `insertText` & `appOption` flows, `modelUsed` fallback footer, `deleteNote` rollback |

## Notes
- Raw Jest verbose log: [`quotes.test.log`](quotes.test.log)
- Plaintext summary: [`quotes.test.txt`](quotes.test.txt)
