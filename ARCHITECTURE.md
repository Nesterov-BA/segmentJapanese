# Architecture

## Runtime boundaries

The root [manifest](manifest.json) declares Freegaku 1.0, Firefox Manifest V2, Gecko ID `freegaku@example.local` and minimum version 109.0. It requests `<all_urls>`, `activeTab` and `storage`, and declares no required data collection. There is no background script. The browser action loads [popup.html](popup/popup.html) and its [script](popup/popup.js). The manifest injects the analyzer, helper and content script in that order at `document_idle` on matching pages, with `all_frames: true`, together with [content.css](src/content.css). Twelve dictionary assets are declared as web-accessible resources. Browser restrictions still govern injection.

```mermaid
flowchart LR
    Anki["AnkiConnect on 127.0.0.1:8765"]
    Popup["Browser action popup"]
    Local["browser.storage.local"]
    Frame["Content runtime in each matching frame"]
    Dict["Bundled kuromoji and IPADIC"]
    DOM["Page DOM"]
    Popup -->|"version, findCards, cardsInfo"| Anki
    Anki -->|"Card fields and intervals"| Popup
    Popup -->|"Settings and vocabulary"| Local
    Local -->|"Initial values and storage changes"| Frame
    Popup <-->|"Tab status request and response"| Frame
    Frame -->|"Dictionary initialization and tokenization"| Dict
    DOM -->|"Initial scan and mutation records"| Frame
    Frame -->|"Text and underline spans"| DOM
```

[History](PROGRESS.md#repository-baseline) explains the mixed naming. [AMO reviewer notes](AMO_REVIEW_NOTES.md) document the rationale for rewriting dictionary URLs outside the bundle. The notes describe a prior state of the integration and bundle. The exact upstream provenance of the current bundled build is unverified. The current import explicitly calls a local API.

## Frame lifecycle

1. [content.js](src/content.js) uses a versioned frame-global guard (currently `0.1.6`). It starts immediately when the DOM is ready or waits for `DOMContentLoaded`. It registers `runtime.onMessage`, checks helpers, analyzer and body, then reads settings and vocabulary.
2. It observes `document.body` for subtree additions and character-data changes. When enabled it queues the body for the first scan. Later mutations queue added elements or the parent of changed/added text. A `Set` removes identical roots and a 75 ms timer batches work. Nested roots can still overlap.
3. After a vocabulary exists, before processing the first queued batch, it creates and caches a tokenizer promise and tokenizer per frame. The temporary content-world `XMLHttpRequest` wrapper rewrites marker paths to `runtime.getURL("vendor/kuromoji/dict/" + filename)` and restores the original constructor when the promise settles. The [bundled loader](vendor/kuromoji/kuromoji.js) reads and decompresses gzipped dictionaries. Initialization happens even for a queued body without eligible text.
4. Each connected root is processed synchronously once the tokenizer resolves. A generation counter invalidates batches that predate a vocabulary change, toggle or refresh. Failures clear the tokenizer promise and set a status error. The catch also covers processing errors and labels them as tokenizer-loading failures. New pending work can schedule another attempt.
5. The popup uses `tabs.query` and `tabs.sendMessage` to request `libre-furigana-status`. The status reports the number of underline spans. The content script also accepts `libre-furigana-refresh`. When the toggle or vocabulary changes, it unwraps current annotation spans into text, normalizes affected parents and queues a fresh scan if enabled.

## Text processing and classification

- A `TreeWalker` collects eligible text nodes. The gate accepts text with kana or kanji in the helper's Japanese character ranges. The runtime skips existing ruby, script/style, controls, editable elements, preformatted/code elements, SVG/MathML, canvas, iframe elements and ancestors marked `data-libre-furigana-ignore`. The frame document itself can run its own content script. Each text node is analyzed independently, so segmentation cannot use context across inline elements.
- The [bundled analyzer](vendor/kuromoji/kuromoji.js) splits text at dictionary tokenizer punctuation, uses a trie and character-class fallback to build a lattice of dictionary and unknown candidates, then selects the minimum-cost Viterbi path using word and connection costs. IPADIC token fields include surface, position, part of speech and, for dictionary entries, base form and reading data.
- [furigana.js](src/furigana.js) accepts tokens with a Japanese surface character, a part of speech other than `記号`, and a reading or pronunciation other than `*`. `findTokenStart` tries the tokenizer's one-based position, then a forward surface search, then skips tokens with no verified surface match. The fragment builder copies gaps and the tail.
- The renderer looks up the lowercased `basic_form`, falling back to the token surface when no base form exists. After an exact miss, the renderer can use a unique imported key with the same part of speech and reading normalized to hiragana. At least one of the two spellings must consist entirely of kana. A reading shared by distinct imported keys is ambiguous and is skipped. A miss is unknown. A stored null interval means every matching card is new. When at least one card has been started, the largest interval above 30 days is known and other intervals are learning. A unique imported candidate can still be a homophone of the text. Contextual sense and lemma readings for differing inflected forms are outside this fallback. A token with no verified surface match is skipped so alignment cannot replace unrelated text.
- The renderer inserts `span.libre-furigana-highlight` with gray, red, amber or green underlines, and labels the category in the title. The ignore attribute prevents recursive annotation. Inline-block layout and margins can alter wrapping and spacing.

## Anki and storage

[popup.js](popup/popup.js) sends JSON POST requests to `http://127.0.0.1:8765` using version 6. It checks `version`, searches the selected deck with `findCards`, then calls `cardsInfo` in batches of 250. Each request has a 15-second timeout. The popup parses the configured field in an inert template, tokenizes its text with the packaged dictionary, and applies the same token keys as page rendering. For each key it records null if every matching card has Anki type 0. Otherwise it records the largest interval among started cards in days, with negative learning-step intervals represented as zero.

A successful non-empty import atomically replaces the stored entries. A search returning zero cards offers **Clear vocabulary** and **Cancel import**. Clearing removes the cache and unmarks open frames. A missing or unusable field on existing cards is reported as an error and preserves the previous cache. Old flat string arrays have no interval information. They remain in storage until a successful import or explicit clear, and page annotation waits for a new import.

| Local key | Default | Lifetime and consumers |
| --- | --- | --- |
| `enabled` | `true` | Popup checkbox writes it. Content reads it at startup and handles changes. |
| `underlineAppearance` | Default palette, 3 px | Popup stores four hex colors and a 1–8 px thickness. Content frames validate the settings and restyle existing spans in place on local storage changes. |
| `ankiDeck` | `Mining` | Popup writes on input and reads for import. |
| `ankiField` | `Word` | Popup writes on input and reads for import. |
| `userWords` | Absent | Popup writes `{ entries: [[word, interval, readingKeys], ...] }`. Frames build exact and reading indexes at startup and on local changes. Entries without reading keys support exact matching until reimported. Numeric entries from earlier imports retain their interval classification until reimport, because they did not store the card type. |

Each matching frame listens to `storage.onChanged` for `enabled` and `userWords`. This is the update path for already-open pages.

## Risks and debt

- Separate popup instances can issue overlapping imports. Each successful import writes a complete snapshot, with the last completed write taking effect. AnkiConnect access policy and unusual query/error payloads have no browser verification here.
- The bundled compressed dictionaries occupy about 17 MiB on disk. Parsed dictionaries and vocabulary are held per frame. The main thread walks text, tokenizes and writes DOM, including repeated subtree scans from overlapping roots or self-generated text mutations. Vocabulary lookup uses a per-frame map. There are no measured latency or heap budgets.
- Observation is limited to the body subtree and excludes attribute changes. Shadow roots, body replacement and Japanese words spanning text-node boundaries lack dedicated handling. No language identification distinguishes Japanese from other text containing Han characters.
- Broad host access, exposed dictionary assets and the temporary XHR wrapper merit review against the actual distribution and site scope. The source does not establish a rationale for the current host scope, color policy or accumulating imports. See [ROADMAP.md](ROADMAP.md) for follow-up.
