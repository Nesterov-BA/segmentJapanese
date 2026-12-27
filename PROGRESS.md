# Progress

Checked items have evidence in the listed source or tests. Browser behavior beyond the recorded checks remains to be verified.

## Repository baseline

The seven-commit history through `2e5591d` starts with Libre Furigana, records a switch to underlines in `9b5ba8a`, a prototype import in `61f781f`, and Freegaku branding and popup settings in `2e5591d`. The root manifest now includes background sync and differs from the tracked [freegaku.zip](freegaku.zip). [libre-furigana.xpi](libre-furigana.xpi) contains the older Libre Furigana 0.1.6 manifest.

## Implemented

- [x] Manifest-based injection, popup entry point and local storage permission ([manifest](manifest.json)).
- [x] Offline dictionary loads in the Node dictionary smoke test ([test](tests/kuromoji.test.js)).
- [x] Token eligibility, base-form membership and color-coded spans implemented ([helpers](src/furigana.js)).
- [x] Manual and scheduled imports share a [background handler](src/background.js). The [popup](popup/popup.js) controls the source and optional 30-minute alarm. The [integration tests](tests/extension.test.js) check timer restoration, stale results, overlap, unchanged data and cache preservation.
- [x] Per-category visibility, adjustable spacing and main-document counts and percentages are covered by the same integration tests.
- [x] Initial scan and scheduling for added nodes and character-data changes implemented ([content runtime](src/content.js)).

- [x] Independent **Text color** and **Underline** switches share four category colors, a live preview and reset. The [integration fixture](tests/extension.test.js) covers all four combinations, including removal and restoration in open frames.

- [x] Added seven preset palettes and retained the last custom palette. The [popup tests](tests/extension.test.js) exercise each preset. In Firefox 162.0.1, the popup document updated an open HTTP page with Gruvbox Dark, Nord and Catppuccin Latte and restored manual colors after a popup reload.

- [x] Match kana spelling variants by unambiguous reading and part of speech, including in kana-only text nodes.

## P0 fixes verified in the portable suite

- [x] Popup import works without obsolete vocabulary display nodes. Empty and failed imports keep the cached words and show feedback.
- [x] Open frames react to local vocabulary changes. Current spans are counted and removed on disable, and delayed scans are invalidated.
- [x] Local Node fixtures replace the machine-specific remote-site test and assert current underline behavior.

## Partial

- [ ] Dynamic text handling. Newly inserted content is watched in the body, while edits inside ignored wrappers and other observation boundaries need explicit coverage.
- [ ] Import failure handling. The prior cache survives failed imports. Requests have timeouts and basic response validation. Live Anki integration remains unverified.

## Vocabulary and deferred work

- [x] Replace the vocabulary on successful import, suppress highlights until import, and offer clear or cancel for an empty deck.
- [ ] A portable browser suite that installs the actual extension in Firefox.
- [ ] A benchmark and resource budgets for large pages and multiple frames.
- [x] Classify tokens as unknown, new, learning or known using the maximum interval and strict greater-than-30-days threshold.
- [x] Tokenize multi-token Anki entries into separate vocabulary words.
- [ ] Decide matching policy for readings, homonyms and kana-only nodes.

## Technical debt

- [ ] Reconcile remaining legacy helper names and styles with current markup.
- [x] Verified the official npm kuromoji 0.1.2 browser build, dictionary files and notices. Updated the [review notes](AMO_REVIEW_NOTES.md) and [privacy notice](PRIVACY.md) for local import.
- [ ] Measure per-frame dictionary cost, overlapping DOM scans and vocabulary map cost.

## Current task and next steps

- [x] Document repository behavior, requirements, priorities and verification through the files linked from [AGENTS.md](AGENTS.md).
- [x] Apply P0 popup and content lifecycle repairs and run the portable regression suite.
- [x] Implement P1.1 vocabulary rules and multi-token matching, verified with local fixtures.
- [x] Temporarily installed the source in Firefox 162.0.1 and exercised the popup document in a tab with a seeded vocabulary. Verified all four style combinations on a loopback HTTP page, persistence after popup reload and reset. A separate local file URL had no content script receiver in this profile.
- [x] In Firefox 162.0.1 a temporary copy using a test loopback port imported from a simulated AnkiConnect server. Verified the 30-minute alarm setting, triggered an earlier alarm with the popup document closed and observed reclassification. Also checked hidden highlights, zero spacing and main-document statistics in the popup document.
- [x] Built the unsigned 1.0 release with the permanent ID and removed the redundant activeTab permission. The archive passed local checks with three documented web-ext warnings. Firefox 162.0.1 loaded the actual ZIP in a temporary profile. Runtime test instrumentation routed AnkiConnect requests to an isolated loopback fixture. The popup document, HTML field import, scheduled refresh, statistics and appearance controls passed. Screenshots in `dist/amo/` use a local demo page and sample vocabulary.
- [x] Added the AMO build environment, setup commands and offline rebuild instructions to the source README. The source archive reproduces the unsigned 1.0 ZIP byte-for-byte on CPython 3.13.15 with zlib 1.3.2. The packaging script checks all 26 extracted entries against their source bytes.
- [x] Added [GitHub CI and draft releases](TESTING.md#github-releases). The workflow passed actionlint. Local release packaging verified the official npm tarball, reproduced the existing 1.0 extension ZIP and checked the offline source rebuild.
- [ ] Verify the toolbar and live Anki workflow, then continue matching fixtures in [ROADMAP.md](ROADMAP.md).
