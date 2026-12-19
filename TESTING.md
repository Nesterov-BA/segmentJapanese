# Testing

## Existing checks

Run from the repository root with Node.js. The first two files use built-in Node modules. The repository has no configured linter, CI workflow or package-based test runner.

```sh
node --test tests/*.test.js
node tests/kuromoji.test.js
node tests/furigana.test.js
node tests/extension.test.js
node --check src/content.js
node --check src/furigana.js
node --check popup/popup.js
```

| Test | What it exercises |
| --- | --- |
| [furigana.test.js](tests/furigana.test.js) | Loads the helper in a VM and checks character detection, base-form extraction, reading eligibility and the current whole-token plan. |
| [kuromoji.test.js](tests/kuromoji.test.js) | Builds the shipped browser analyzer with an XHR shim reading the real gzipped dictionary from disk. Checks `日本語` and `食べる` readings, shared reading signatures for `すべて` and `全て` and for `りんご` and `林檎`. |
| [extension.test.js](tests/extension.test.js) | Runs the content and popup entry points in Node with a small DOM fixture and stubbed WebExtensions APIs. Covers import success, empty results, endpoint refusal, live vocabulary changes, style persistence and reset, in-place restyling, kana matching and homophone guards, added text, refresh, toggles, status and disable during dictionary loading. |

### Observed baseline

The P0 aggregate run passed all three files under Node.js `v26.14.0`. The old remote-site fixture with macOS-specific paths was replaced by the portable integration fixture. That fixture exercises only the DOM and extension APIs it stubs. Real Firefox installation, browser DOM behavior and live AnkiConnect still require verification.

## Proposed unit and integration coverage

| Layer | Fixtures and assertions |
| --- | --- |
| Tokenizer | Run the bundled dictionary on Japanese fixture sentences and record selected tokens, positions, POS, readings and base forms. Include `食べました`, `書かなかった`, homonyms such as readings of `生`, ambiguous boundaries such as `ここではきものをぬぐ`, mixed scripts, proper names and unknown entries. Keep tokenizer observations distinct from product-policy assertions. |
| Eligibility and matching | Test base-form matches and misses, kana-only nodes versus kana within mixed nodes, hiragana/katakana and half-width input, kanji outside the BMP, missing readings, pronunciation fallback, missing base form and punctuation. Add explicit assertions for orthographic normalization and homonym behavior once approved. |
| DOM fragment | Compare original and rendered `textContent` exactly. Verify repeated surfaces, emoji adjacent to Kanji, punctuation, whitespace, invalid or ambiguous offsets, full-word spans, title, known/unknown colors and ignore markers. Existing `ruby`, `rt`, `rp`, editable and code regions should remain intact. |
| Content lifecycle | Use controlled timers, a deferred tokenizer and stubbed storage plus messaging. Cover initialization failure/recovery, rapid updates, added nodes, edits to plain and already annotated nodes, disconnected subtrees, overlapping roots, attribute-driven eligibility as applicable, and idempotent refresh. Check an in-flight disable and an import while the page is already open. |
| Anki popup | Stub `fetch` and storage. Check protocol payloads and ordering, correct field extraction, trims/deduplication, persistence across popup lifetimes and cache preservation on failure. Include duplicate notes, nested/quoted deck names, missing fields, HTML, empty results, endpoint refusal, API errors, malformed JSON, non-2xx responses and concurrent import attempts. Test timeouts once implemented. |

## Vocabulary regression coverage

- In a fresh profile, verify that eligible text has no underlines before any successful import. After import, cover an absent token (gray), a token whose cards are all new (red), a started token at exactly 30 days (amber), and one above 30 days (green). The popup fixture also normalizes a negative learning-step interval.
- Reimport a different list and verify that old entries are replaced and new entries update the open frame. Verify that a failed request preserves the prior vocabulary and its classifications.
- Import a field that tokenizes into several words and check that each word matches independently in a different page context. The popup fixture uses two cards for the same word and verifies that the largest interval wins and a new card does not override an already-started card.

## Firefox end-to-end testing

Use a local deterministic fixture page and, for automation, a fake loopback AnkiConnect endpoint that records requests and returns predefined notes. Exercise the actual manifest install, toolbar popup, toggle, saved settings, green/red annotations, frame isolation, storage-driven refresh, dynamic edits and markup cleanup. Cover a matching iframe, a restricted page where injection is unavailable, and a dictionary-loading failure. Run a small separate check with real AnkiConnect and a disposable deck to validate access and search semantics.

For manual verification load [manifest.json](manifest.json) as a temporary add-on from `about:debugging#/runtime/this-firefox`. Open a page containing `日本語を食べる`, import a fixture containing `日本語` with an interval above 30 days, and check green `日本語` and gray `食べる` on a newly loaded eligible page. Repeat without page reload, then toggle off and verify the highlights disappear and the original text remains. Reopen the popup to verify persistence and try a failed import to check cache retention.

For repeatable automation, evaluate starting a fresh disposable Firefox profile per suite and loading the source temporarily via a WebExtension development runner or supported Firefox automation install command. Pin and document the chosen runner and Firefox versions when adopting it. A fast DOM harness with injected scripts can complement that suite but cannot verify manifest permissions, isolated worlds, extension-origin dictionary requests or toolbar UI. No automation dependency is configured today.

In Firefox, move the thickness slider and choose four distinct colors in the popup. Check the preview and verify that applying a color or thickness updates existing underlines in an open tab. Reopen the popup to check persistence, then use **Reset** to verify the default palette and 3 px thickness. Check both Firefox color schemes and keyboard focus on the controls.

## Performance and regression

Use generated fixtures with varying Japanese text volume, deeply nested DOM, non-Japanese frames, multiple matching frames, large vocabulary lists and burst mutations. Measure cold dictionary load separately from steady-state tokenization. Record time to first annotation, mutation-to-annotation latency, longest main-thread tasks, peak and steady heap, scan counts and DOM node growth. Repeat on the same Firefox version and machine and record input sizes. Compare output and original text alongside timing. Set budgets after collecting a baseline.

Keep offline fixtures reproducible and add specific regressions for popup startup, stale vocabulary, leaked spans on disable and invalid token alignment. Retain the real-dictionary smoke test alongside faster stubs.
