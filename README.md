# Freegaku

Freegaku is a Firefox add-on that underlines Japanese words after you import vocabulary from Anki. Words outside the imported deck are gray. Words with only new Anki cards are red. Once a card has been started, the highest interval of the started cards determines the color: amber up to 30 days, green above 30 days. Reimport to update card states.

Page analysis runs in Firefox. Import uses AnkiConnect on localhost. An empty deck offers to clear the vocabulary or cancel the import.

Use **Underlines** in the toolbar popup to customize the four colors and the line thickness. The previews show changes as you edit, and saved settings update already-open pages.

## Licenses

- Add-on code: MIT.
- `kuromoji.js`: Apache-2.0.
- Bundled MeCab-IPADIC data: NAIST/ICOT permissive terms. The required notice is included at `vendor/kuromoji/NOTICE.md`.

## Load in Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click `Load Temporary Add-on`.
3. Select `manifest.json` from this directory.

## Limitations

The add-on uses dictionary readings from MeCab-IPADIC through `kuromoji.js`. Unknown words or names without a dictionary reading are left unchanged.
The add-on requires anki with ankiconnect addon to be running for loading the words database.
