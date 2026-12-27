# Architecture

## Runtime boundaries

The root [manifest](manifest.json) declares Freegaku 1.0, Firefox Manifest V2, Gecko ID `{d0c28c98-0bbe-416d-b499-0426a7d203b4}` and minimum version 109.0. It requests `<all_urls>`, `storage` and `alarms`, and declares no required data collection. The persistent MV2 background page loads the analyzer, helper and [background script](src/background.js) in order. The browser action loads [popup.html](popup/popup.html) and its [script](popup/popup.js). The manifest injects the analyzer, helper and content script in that order at `document_idle` on matching pages, with `all_frames: true`, together with [content.css](src/content.css). Twelve dictionary assets are declared as web-accessible resources. Browser restrictions still govern injection.

```mermaid
flowchart LR
    Anki["AnkiConnect on 127.0.0.1:8765"]
    Popup["Browser action popup"]
    Local["browser.storage.local"]
    Frame["Content runtime in each matching frame"]
    Dict["Bundled kuromoji and IPADIC"]
    DOM["Page DOM"]
    Popup -->|"Import or clear"| Background
    Alarms -->|"Scheduled sync"| Background
    Background -->|"version, findCards, cardsInfo"| Anki
    Anki -->|"Card fields and intervals"| Background
    Background -->|"Tokenize Anki fields"| Dict
    Background -->|"Vocabulary and sync status"| Local
    Popup -->|"Settings"| Local
    Local -->|"Initial values and storage changes"| Frame
    Popup <-->|"Tab status request and response"| Frame
    Frame -->|"Dictionary initialization and tokenization"| Dict
    DOM -->|"Initial scan and mutation records"| Frame
    Frame -->|"Text and highlight spans"| DOM
```

[History](PROGRESS.md#repository-baseline) explains the mixed naming. [AMO reviewer notes](AMO_REVIEW_NOTES.md) document the rationale for rewriting dictionary URLs outside the bundle. The released browser bundle, dictionaries and notices were compared byte-for-byte with kuromoji 0.1.2 from npm. The [packaging script](scripts/package.py) takes the runtime files from the manifest and the explicit popup and license paths. It writes the ZIP with sorted names and fixed metadata.

## Frame lifecycle

1. [content.js](src/content.js) uses a versioned frame-global guard (currently `1.0`). It starts immediately when the DOM is ready or waits for `DOMContentLoaded`. It registers `runtime.onMessage`, checks helpers, analyzer and body, then reads settings and vocabulary.
2. It observes `document.body` for subtree additions and character-data changes. It queues scans only when the extension is enabled, a vocabulary is present and at least one highlight style is on. Later mutations queue added elements or the parent of changed/added text. A `Set` removes identical roots and a 75 ms timer batches work. Nested roots can still overlap.
3. After a vocabulary exists, before processing the first queued batch, it creates and caches a tokenizer promise and tokenizer per frame. The temporary content-world `XMLHttpRequest` wrapper rewrites marker paths to `runtime.getURL("vendor/kuromoji/dict/" + filename)` and restores the original constructor when the promise settles. The [bundled loader](vendor/kuromoji/kuromoji.js) reads and decompresses gzipped dictionaries. Initialization happens even for a queued body without eligible text.
4. Each connected root is processed synchronously once the tokenizer resolves. A generation counter invalidates batches that predate a vocabulary change, toggle or refresh. Failures clear the tokenizer promise and set a status error. The catch also covers processing errors and labels them as tokenizer-loading failures. New pending work can schedule another attempt.
5. The popup uses `tabs.query` and `tabs.sendMessage` to request `libre-furigana-status`. The popup targets frame 0 and retries while scanning. The frame counts the current occurrences of each recognized annotation category, including repeat words and hidden categories. It reports the visible subset in `annotationCount`. The popup computes percentages from the sum of all four counts. Statistics stay in memory. The content script also accepts `libre-furigana-refresh`. When the vocabulary changes or the scan conditions switch between active and inactive, it unwraps current annotation spans into text, normalizes affected parents and queues a fresh scan if active.

## Text processing and classification

- A `TreeWalker` collects eligible text nodes. The gate accepts text with kana or kanji in the helper's Japanese character ranges. The runtime skips existing ruby, script/style, controls, editable elements, preformatted/code elements, SVG/MathML, canvas, iframe elements and ancestors marked `data-libre-furigana-ignore`. The frame document itself can run its own content script. Each text node is analyzed independently, so segmentation cannot use context across inline elements.
- The [bundled analyzer](vendor/kuromoji/kuromoji.js) splits text at dictionary tokenizer punctuation, uses a trie and character-class fallback to build a lattice of dictionary and unknown candidates, then selects the minimum-cost Viterbi path using word and connection costs. IPADIC token fields include surface, position, part of speech and, for dictionary entries, base form and reading data.
- [furigana.js](src/furigana.js) accepts tokens with a Japanese surface character, a part of speech other than `記号`, and a reading or pronunciation other than `*`. `findTokenStart` tries the tokenizer's one-based position, then a forward surface search, then skips tokens with no verified surface match. The fragment builder copies gaps and the tail.
- The renderer looks up the lowercased `basic_form`, falling back to the token surface when no base form exists. After an exact miss, the renderer can use a unique imported key with the same part of speech and reading normalized to hiragana. At least one of the two spellings must consist entirely of kana. A reading shared by distinct imported keys is ambiguous and is skipped. A miss is unknown. A stored null interval means every matching card is new. When at least one card has been started, the largest interval above 30 days is known and other intervals are learning. A unique imported candidate can still be a homophone of the text. Contextual sense and lemma readings for differing inflected forms are outside this fallback. A token with no verified surface match is skipped so alignment cannot replace unrelated text.
- The renderer inserts `span.libre-furigana-highlight` and labels the category in the title. The shared `styleHighlight` helper applies the category color to the entire word, the underline or both in the popup preview and the page. Turning off text color clears the inline color. The ignore attribute prevents recursive annotation. The page helper stores the word key and category on each span. Visible words use inline-block layout with a configurable trailing margin. Hidden categories keep an inline span for counting and restyling, with no tooltip, extra margin, color or underline.

## Anki and storage

The background page accepts `freegaku-import` and `freegaku-clear` messages from the popup URL. It runs one import or clear operation at a time. Enabling auto-sync starts an immediate import and creates the repeating `freegaku-sync` alarm. Background startup restores the 30-minute alarm and runs a catch-up import if the last success is at least 30 minutes old. Turning auto-sync off clears the alarm. Imports recheck the selected deck and field before committing. Automatic imports also recheck the switch.

[background.js](src/background.js) sends JSON POST requests to `http://127.0.0.1:8765` using version 6. It checks `version`, searches the selected deck with `findCards`, then calls `cardsInfo` in batches of 250. Each request has a 15-second timeout. The background page parses the configured field with `DOMParser` in a detached HTML document and reads only the body text, tokenizes its text with the packaged dictionary, and applies the same token keys as page rendering. For each key it records null if every matching card has Anki type 0. Otherwise it records the largest interval among started cards in days, with negative learning-step intervals represented as zero.

Successful imports write the new status and replace the vocabulary only if entries changed. A manual search returning zero cards offers **Clear vocabulary** and **Cancel**. Clearing turns off sync, removes the cache and sync metadata and unmarks open frames. A scheduled empty result preserves the cache and records an error. A missing or unusable field on existing cards is reported as an error and preserves the previous cache. Old flat string arrays have no interval information. They remain in storage until a successful import or explicit clear, and page annotation waits for a new import.

| Local key | Default | Lifetime and consumers |
| --- | --- | --- |
| `enabled` | `true` | Popup checkbox writes it. Content reads it at startup and handles changes. |
| `underlineAppearance` | Underlines only, all categories visible, default palette, 3 px, 0.15 em | Popup stores `colorText` and `underline` booleans, four hex colors, a 1–8 px thickness, per-category `visible` flags and numeric `spacing` from 0 to 0.5 em. Missing or invalid flags default to `false` and `true` respectively, preserving older palettes. |
| `ankiDeck` | `Mining` | Popup writes on input. Background reads for import. |
| `ankiField` | `Word` | Popup writes on input. Background reads for import. |
| `autoSync` | `false` | The popup controls the background alarm independently of `enabled`. |
| `lastSync`, `syncError` | Absent | The background stores the last successful import time in milliseconds and the latest automatic failure message. Success clears the error. |
| `userWords` | Absent | Background writes `{ entries: [[word, interval, readingKeys], ...] }`. Frames build exact and reading indexes at startup and on local changes. Entries without reading keys support exact matching until reimported. Numeric entries from earlier imports retain their interval classification until reimport, because they did not store the card type. |

The popup defines seven themed palettes and derives the Freegaku palette from the shared defaults. It identifies the active palette by matching all four colors case-insensitively. Any other combination is **Custom**. While a preset is active, the optional `underlineAppearance.customColors` field keeps the last manual palette for the popup to restore. The popup validates both sets through `readAppearance`. The light or dark preview background stays in the popup.

Each matching frame listens to `storage.onChanged` for `enabled`, `userWords` and `underlineAppearance`. Frames restyle existing spans in place when switching between active styles or editing the palette, category visibility, spacing or line thickness.

## Release automation

The [release script](scripts/release.py) checks the pinned npm tarball's SHA-512 before extracting it. It compares the shipped vendor files with upstream and includes readable library sources in the review ZIP. It runs the offline packager in a temporary extraction of that ZIP and compares the SHA-256 of both extension builds. Only the two verified ZIPs are listed in `SHA256SUMS`.

GitHub Actions separates read-only builds from the tag-only draft release job. The latter uses the build artifact without checking out or running repository scripts. See [release checks](TESTING.md#github-releases).

## Risks and debt

- AnkiConnect access policy and unusual query/error payloads have no browser verification here.
- The bundled compressed dictionaries occupy about 17 MiB on disk. Parsed dictionaries and vocabulary are held per frame. The main thread walks text, tokenizes and writes DOM, including repeated subtree scans from overlapping roots or self-generated text mutations. Vocabulary lookup uses a per-frame map. There are no measured latency or heap budgets.
- Observation is limited to the body subtree and excludes attribute changes. Shadow roots, body replacement and Japanese words spanning text-node boundaries lack dedicated handling. No language identification distinguishes Japanese from other text containing Han characters.
- Broad host access, exposed dictionary assets and the temporary XHR wrapper merit review against the actual distribution and site scope. As the [privacy notice](PRIVACY.md) explains, sites can inspect annotation markup on their own pages. See [ROADMAP.md](ROADMAP.md) for follow-up.
