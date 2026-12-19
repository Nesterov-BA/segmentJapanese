# Progress

Checked items have evidence in the listed source or tests. Browser behavior beyond the recorded checks remains to be verified.

## Repository baseline

The seven-commit history through `2e5591d` starts with Libre Furigana, records a switch to underlines in `9b5ba8a`, a prototype import in `61f781f`, and Freegaku branding and popup settings in `2e5591d`. The current root manifest matches the manifest in [freegaku.zip](freegaku.zip) by content. [libre-furigana.xpi](libre-furigana.xpi) contains the older Libre Furigana 0.1.6 manifest.

## Implemented

- [x] Manifest-based injection, popup entry point and local storage permission ([manifest](manifest.json)).
- [x] Offline dictionary loads in the Node dictionary smoke test ([test](tests/kuromoji.test.js)).
- [x] Token eligibility, base-form membership and color-coded spans implemented ([helpers](src/furigana.js)).
- [x] Local Anki import request chain, deck and field inputs, vocabulary replacement and persistence implemented ([popup](popup/popup.js)).
- [x] Initial scan and scheduling for added nodes and character-data changes implemented ([content runtime](src/content.js)).

- [x] Popup supports four underline colors, a thickness slider, live preview, reset and updates in open frames.

- [x] Match kana spelling variants by unambiguous reading and part of speech, including in kana-only text nodes.

## P0 fixes verified in the portable suite

- [x] Popup import works without obsolete vocabulary display nodes. Empty and failed imports keep the cached words and show feedback.
- [x] Open frames react to local vocabulary changes. Current spans are counted and removed on disable, and delayed scans are invalidated.
- [x] Local Node fixtures replace the machine-specific remote-site test and assert current underline behavior.

## Partial

- [ ] Dynamic text handling. Newly inserted content is watched in the body, while edits inside ignored wrappers and other observation boundaries need explicit coverage.
- [ ] Import failure handling. The prior cache survives failed imports. Requests have timeouts and basic response validation. Live Anki integration remains unverified.

## Vocabulary and deferred work

- [x] Replace the vocabulary on successful import, suppress underlines until import, and offer clear or cancel for an empty deck.
- [ ] A portable browser suite that installs the actual extension in Firefox.
- [ ] A benchmark and resource budgets for large pages and multiple frames.
- [x] Classify tokens as unknown, new, learning or known using the maximum interval and strict greater-than-30-days threshold.
- [x] Tokenize multi-token Anki entries into separate vocabulary words.
- [ ] Decide matching policy for readings, homonyms and kana-only nodes.

## Technical debt

- [ ] Reconcile remaining legacy helper names and styles with current markup.
- [ ] Verify bundle provenance and reconcile the [review notes](AMO_REVIEW_NOTES.md) and [README](README.md) with localhost import and the shipped vendor file.
- [ ] Measure per-frame dictionary cost, overlapping DOM scans and vocabulary map cost.

## Current task and next steps

- [x] Document repository behavior, requirements, priorities and verification through the files linked from [AGENTS.md](AGENTS.md).
- [x] Apply P0 popup and content lifecycle repairs and run the portable regression suite.
- [x] Implement P1.1 vocabulary rules and multi-token matching, verified with local fixtures.
- [ ] Verify the Firefox install and live Anki workflow, then continue matching fixtures in [ROADMAP.md](ROADMAP.md).
