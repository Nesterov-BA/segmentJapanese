# Requirements

## Current product scope

These requirements follow from the [README](README.md), [manifest](manifest.json) and runtime entry points. See [PROGRESS.md](PROGRESS.md) for gaps between the supported workflow and the implementation.

| Area | Confirmed scope |
| --- | --- |
| Enable and read | Load the add-on in Firefox, use the toolbar toggle, and receive automatic annotation on eligible page text with no per-page action. Enabled defaults to true. |
| Customize highlighting | Switch whole-word text color and underlining independently. Default to underlines only. Restore plain text when both are off. Choose one shared color per category and a line thickness from 1 to 8 px. Preview the changes, save them across popup sessions, apply them to open pages, and reset to the defaults. |
| Category controls | Show all categories by default. Allow independent visibility and a trailing gap of 0–0.5 em after highlighted words, defaulting to 0.15 em. Preserve visibility and spacing when changing palettes. |
| Page statistics | Show the total and per-category counts and percentages for eligible occurrences in the main document, including hidden categories. |
| Automatic sync | Provide a separate opt-in switch. Import immediately on enable and every 30 minutes with the popup closed. Preserve the vocabulary on failure or empty results, report the last successful sync and display automatic sync errors. |
| Highlight palettes | Apply a named palette to all four categories while preserving both switches and the line thickness. Keep the last manual palette available across popup sessions. |
| Import vocabulary | Enter an Anki deck and word field, then request a card import from local AnkiConnect. Preserve the settings and vocabulary across page loads in extension-local storage. |
| Classify | For an eligible token, use the vocabulary and card state to determine unknown (gray), new (red), learning (amber) or known (green). |
| Japanese processing | Use the bundled Japanese morphology data. Preserve visible source text around annotations and leave ineligible tokens unchanged. Kana-only text is eligible, with a dictionary reading or pronunciation still required at token level. If exact matching fails, allow spelling variants involving kana when the reading and part of speech identify one imported spelling. |
| Dynamic pages | Check initially loaded content and eligible text inserted or changed inside the observed body. Existing ruby, editable regions and explicit opt-outs are excluded. |
| Firefox | The declared target is Firefox Manifest V2 with Gecko minimum 109.0. Matching frames are eligible for separate processing. Browser compatibility at the declared minimum still needs verification. |
| Release | Package Firefox Desktop runtime files and notices with a stable extension ID. Keep the historical archives separate. Disclose the local AnkiConnect requests and on-page annotation visibility. |
| Privacy and offline reading | Analyze page text locally and retain the vocabulary in `storage.local`. Import contacts only the configured-in-code loopback endpoint. Cached words support page processing while Anki is unavailable. |
| Import errors | Show feedback when AnkiConnect fails, notes are absent or the configured field yields no words. Preserve cached vocabulary when import fails or yields no words. |

The [architecture](ARCHITECTURE.md) describes the exact current filters, storage data and API boundaries. No numeric performance targets or explicit language coverage policy are recorded.

## Vocabulary rules

- After the first successful import, classify each eligible token as **unknown** if it is absent from the imported vocabulary, **new** if all its matching cards are new, **learning** if at least one card has been started and the largest started-card interval is at most 30 days, or **known** if that interval is greater than 30 days. An interval of exactly 30 days does not qualify as known.
- Each successful import replaces the previous vocabulary, including when switching decks. Before the first successful import, render no highlights. A failed import preserves the last successful vocabulary.
- Tokenize multi-token Anki entries and treat their words as individual vocabulary entries. Match those entries independently against page tokens.
- Use the largest interval among started cards when multiple cards contribute a word. When a manual import returns no cards, warn and explicitly offer to clear the saved vocabulary or cancel the import. Clearing disables automatic sync and returns the extension to its unimported state. An existing deck with no eligible field values produces an error and preserves the cache.

## Proposed acceptance requirements

These are candidates for the owner to approve, with milestones in the [roadmap](ROADMAP.md).

- Applying an import updates existing eligible frames without a reload. Disabling restores text and cancels in-flight annotation. Re-enabling produces one layer of highlights. Dynamic edits to previously annotated content are handled without ignoring the new text or repeatedly processing the same region.
- Define normalization and supported orthographic variants, whether readings distinguish homonyms, and handling for kana-only words, supplementary kanji, unknown names and existing furigana. Preserve the original characters even when token offsets are ambiguous.
- Decide whether a direct clear action is useful in addition to the empty-deck workflow.
- Provide actionable, consistent status for unavailable Anki, denied access, timeouts, malformed responses, missing fields and stale vocabulary. Preserve the last successful import on failure. Keep imported field contents inert, and decide whether to reduce site access or make it user-configurable.
- Establish reproducible startup, incremental-update and memory budgets on representative Japanese pages with large vocabularies and multiple frames. Decide coverage for shadow DOM and attributes before expanding the observer.
- Verify temporary installation and the user workflow on the supported Firefox versions. Define the minimum version and distribution target together with the permissions and data handling policy.
