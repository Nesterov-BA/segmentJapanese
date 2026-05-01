# Libre Furigana

Libre Furigana is a Firefox add-on that adds furigana to Japanese text on web pages.

It runs fully in the browser. It does not call a server or use an external API.

## Licenses

- Add-on code: MIT.
- `kuromoji.js`: Apache-2.0.
- Bundled MeCab-IPADIC data: NAIST/ICOT permissive terms. The required notice is included at `vendor/kuromoji/NOTICE.md`.

## Load in Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click `Load Temporary Add-on`.
3. Select `manifest.json` from this directory.

## Package

Run:

```sh
zip -r libre-furigana.xpi manifest.json src popup vendor LICENSE THIRD_PARTY_LICENSES.md README.md
```

## Limitations

The add-on uses dictionary readings from MeCab-IPADIC through `kuromoji.js`. Unknown words or names without a dictionary reading are left unchanged.
