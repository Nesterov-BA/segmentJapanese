# AMO Reviewer Notes

This add-on runs fully in the browser. It does not call an external API.

Third-party files:

- `vendor/kuromoji/kuromoji.js`: unchanged `kuromoji` 0.1.2 browser build, Apache-2.0.
- `vendor/kuromoji/dict/*.dat.gz`: MeCab-IPADIC dictionary data included by `kuromoji`, under the NAIST/ICOT permissive terms.

License files:

- `vendor/kuromoji/LICENSE-2.0.txt`
- `vendor/kuromoji/NOTICE.md`
- `THIRD_PARTY_LICENSES.md`

Firefox-specific code is in `src/content.js`. It rewrites only this add-on's dictionary requests before calling `kuromoji.builder`, so the third-party `kuromoji.js` file remains unchanged.
