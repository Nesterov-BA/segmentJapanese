# Testing

## Existing checks

Run from the repository root with Node.js. The tests use built-in modules. GitHub Actions uses Node.js 24 and lints the packaged extension with web-ext.

```sh
node --test tests/*.test.js
node tests/kuromoji.test.js
node tests/furigana.test.js
node tests/extension.test.js
node --check src/background.js
node --check src/content.js
node --check src/furigana.js
node --check popup/popup.js
```

| Test | What it exercises |
| --- | --- |
| [furigana.test.js](tests/furigana.test.js) | Loads the helper in a VM and checks character detection, base-form extraction, reading eligibility and the current whole-token plan. |
| [kuromoji.test.js](tests/kuromoji.test.js) | Builds the shipped browser analyzer with an XHR shim reading the real gzipped dictionary from disk. Checks `日本語` and `食べる` readings, shared reading signatures for `すべて` and `全て` and for `りんご` and `林檎`. |
| [extension.test.js](tests/extension.test.js) | Runs the content, background and popup entry points in Node with a small DOM fixture and stubbed WebExtensions APIs. Covers alarm scheduling, stale and overlapping imports, page counts, category visibility, spacing, import success, empty results, endpoint refusal, live vocabulary changes, all four combinations of text color and underline, style persistence and reset, in-place restyling, kana matching and homophone guards, added text, refresh, toggles, status and disable during dictionary loading. |

### Observed baseline

All three test files passed under Node.js `v26.15.0`. The portable integration fixture exercises only the DOM and extension APIs it stubs. A separate [Firefox check](PROGRESS.md#current-task-and-next-steps) covered highlighting with a seeded vocabulary. The toolbar and live AnkiConnect still require verification.

## GitHub releases

[Freegaku CI and release](https://github.com/Nesterov-BA/segmentJapanese/actions/workflows/freegaku.yml) checks pull requests, pushes to `main`, tags beginning with `v` and manual runs. The read-only job runs the tests, verifies kuromoji, rebuilds the extension from the source ZIP and runs web-ext. Its `freegaku` artifact is available for 14 days.

To reproduce the release checks locally after running the tests, use Linux, Node.js 24 with npm, Info-ZIP and the [reference Python environment](README.md#environment-and-installation). npm needs network access to fetch the upstream sources and validator. The offline AMO build needs only Python.

```sh
work=$(mktemp -d)
version=$(node -p "require('./manifest.json').version")
npm pack kuromoji@0.1.2 --ignore-scripts --silent --pack-destination "$work"
python3 scripts/release.py "$work/kuromoji-0.1.2.tgz" --tag "v$version"
(cd dist && sha256sum --check SHA256SUMS)
unzip -q "dist/freegaku-$version.zip" -d "$work/extension"
npm exec --yes --ignore-scripts --package=web-ext@10.10.0 -- web-ext lint --source-dir "$work/extension"
```

1. Update the manifest version, release documentation, reference ZIP hash and `releases/v<version>.md`. Merge into `main` and wait for CI to pass.
2. From the tested commit, set `version` as above, run `git tag -a "v$version" -m "Freegaku $version"` and then `git push origin "refs/tags/v$version"`. A mismatch with the manifest or missing release notes fails the tag build.
3. Only a tag push starts the write-enabled job. It checks the hashes again and creates a draft using GitHub's built-in token. Review the notes, both ZIPs and `SHA256SUMS` before publishing. Mozilla signing and AMO submission are separate.

## Release verification

Run the tests and syntax checks above, then build with Python 3 and lint the extracted release. The following commands assume Info-ZIP and Mozilla web-ext are available. The release check used web-ext 10.10.0.

```sh
python3 scripts/package.py
unzip -t dist/freegaku-1.0.zip
stage=$(mktemp -d)
unzip -q dist/freegaku-1.0.zip -d "$stage"
web-ext lint --source-dir "$stage"
sha256sum dist/freegaku-1.0.zip
```

Check that the ZIP has a top-level manifest, all runtime scripts including the background page, twelve dictionaries and the license files. Exclude old archives, tests, screenshots and developer files. Compare the library with `package/build/kuromoji.js` from the [release tarball](https://registry.npmjs.org/kuromoji/-/kuromoji-0.1.2.tgz). The dictionary smoke test supplies a browser-like `self` and disables string code generation. See [reviewer notes](AMO_REVIEW_NOTES.md) for the expected warnings. Test temporary installation using the packaged ZIP.

## Proposed unit and integration coverage

| Layer | Fixtures and assertions |
| --- | --- |
| Tokenizer | Run the bundled dictionary on Japanese fixture sentences and record selected tokens, positions, POS, readings and base forms. Include `食べました`, `書かなかった`, homonyms such as readings of `生`, ambiguous boundaries such as `ここではきものをぬぐ`, mixed scripts, proper names and unknown entries. Keep tokenizer observations distinct from product-policy assertions. |
| Eligibility and matching | Test base-form matches and misses, kana-only nodes versus kana within mixed nodes, hiragana/katakana and half-width input, kanji outside the BMP, missing readings, pronunciation fallback, missing base form and punctuation. Add explicit assertions for orthographic normalization and homonym behavior once approved. |
| DOM fragment | Compare original and rendered `textContent` exactly. Verify repeated surfaces, emoji adjacent to Kanji, punctuation, whitespace, invalid or ambiguous offsets, full-word spans, title, known/unknown colors and ignore markers. Existing `ruby`, `rt`, `rp`, editable and code regions should remain intact. |
| Content lifecycle | Use controlled timers, a deferred tokenizer and stubbed storage plus messaging. Cover initialization failure/recovery, rapid updates, added nodes, edits to plain and already annotated nodes, disconnected subtrees, overlapping roots, attribute-driven eligibility as applicable, and idempotent refresh. Check an in-flight disable and an import while the page is already open. |
| Anki popup | Stub `fetch` and storage. Check protocol payloads and ordering, correct field extraction, trims/deduplication, persistence across popup lifetimes and cache preservation on failure. Include duplicate notes, nested/quoted deck names, missing fields, HTML, empty results, endpoint refusal, API errors, malformed JSON, non-2xx responses and concurrent import attempts. Test timeouts once implemented. |

## Vocabulary regression coverage

- In a fresh profile, verify that eligible text has no highlights before any successful import. After import, cover an absent token (gray), a token whose cards are all new (red), a started token at exactly 30 days (amber), and one above 30 days (green). The popup fixture also normalizes a negative learning-step interval.
- Reimport a different list and verify that old entries are replaced and new entries update the open frame. Verify that a failed request preserves the prior vocabulary and its classifications.
- Import a field that tokenizes into several words and check that each word matches independently in a different page context. The popup fixture uses two cards for the same word and verifies that the largest interval wins and a new card does not override an already-started card.

## Firefox end-to-end testing

Use a local deterministic fixture page and, for automation, a fake loopback AnkiConnect endpoint that records requests and returns predefined notes. Exercise the actual manifest install, toolbar popup, toggle, saved settings, green/red annotations, frame isolation, storage-driven refresh, dynamic edits and markup cleanup. Cover a matching iframe, a restricted page where injection is unavailable, and a dictionary-loading failure. Run a small separate check with real AnkiConnect and a disposable deck to validate access and search semantics.

For manual verification load [manifest.json](manifest.json) as a temporary add-on from `about:debugging#/runtime/this-firefox`. Open a page containing `日本語を食べる`, import a fixture containing `日本語` with an interval above 30 days, and check green `日本語` and gray `食べる` on a newly loaded eligible page. Repeat without page reload, then toggle off and verify the highlights disappear and the original text remains. Reopen the popup to verify persistence and try a failed import to check cache retention.

For repeatable automation, evaluate starting a fresh disposable Firefox profile per suite and loading the source temporarily via a WebExtension development runner or supported Firefox automation install command. Pin and document the chosen runner and Firefox versions when adopting it. A fast DOM harness with injected scripts can complement that suite but cannot verify manifest permissions, isolated worlds, extension-origin dictionary requests or toolbar UI. No automation dependency is configured today.

In Firefox, choose four distinct colors and move the thickness slider under **Highlighting**. Compare the preview with an open tab. Enable **Text color** and verify that each whole word matches its underline. Turn off **Underline** and check that the text stays colored and the slider is disabled. Reopen the popup to check persistence. Turn both styles off and check that the original text has no highlight spans. Use **Reset** to verify that only underlines return with the default palette and 3 px thickness. Check both Firefox color schemes and keyboard focus on the controls.

Select **Gruvbox Dark** and **Gruvbox Light** and check the preview backgrounds. Confirm that page backgrounds, switches and line thickness stay unchanged. Edit a swatch, select **Nord** and reopen the popup. Check that **Nord** remains selected and **Custom** restores the edited colors. Selecting **Freegaku** should restore only the original palette.

On the three-token fixture above, verify that **Known** shows 1 (33.3%) and **Outside deck** shows 2 (66.7%). Uncheck **Known**. Verify that only two words are highlighted and the percentages stay the same. Set **Word spacing** to zero and inspect the margins. Reopen the popup, then reset and verify all categories and 0.15 em spacing.

With a disposable source, turn on **Auto-sync every 30 min**, verify the first import and close the popup. Change the interval in the source and verify the next alarm updates the open page. Try an empty response and an offline endpoint. Check that the prior vocabulary survives, the last success time stays the same and an error appears. Turn off auto-sync and confirm the alarm is gone.

## Performance and regression

Use generated fixtures with varying Japanese text volume, deeply nested DOM, non-Japanese frames, multiple matching frames, large vocabulary lists and burst mutations. Measure cold dictionary load separately from steady-state tokenization. Record time to first annotation, mutation-to-annotation latency, longest main-thread tasks, peak and steady heap, scan counts and DOM node growth. Repeat on the same Firefox version and machine and record input sizes. Compare output and original text alongside timing. Set budgets after collecting a baseline.

Keep offline fixtures reproducible and add specific regressions for popup startup, stale vocabulary, leaked spans on disable and invalid token alignment. Retain the real-dictionary smoke test alongside faster stubs.
