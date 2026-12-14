# Freegaku

Freegaku is a Firefox add-on that underlines Japanese text on webpages depending on whether a word is present in your anki deck or not.

It runs fully in the browser. It does not call a server or use an external API.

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
