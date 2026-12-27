# Freegaku 1.0 — reviewer notes

Freegaku runs on Firefox Desktop. The extension requires Anki Desktop and AnkiConnect on the same computer to populate its vocabulary. No website account is required.

## Functional check

1. Start Anki with AnkiConnect listening on `http://127.0.0.1:8765`. Create a test deck with a new card whose front field contains 日本語.
2. Open an ordinary HTTP or HTTPS page containing 日本語. In the Freegaku toolbar panel, enter the deck name and the exact field name (for example, Front) and click **Import vocabulary**.
3. The new word should have a red underline. Eligible words absent from the deck have gray underlines. Try **Text color**, **Nord** and the checkbox beside **New**. Unchecking the category removes its styling while keeping its count.
4. **Enabled** removes or restores annotations. **Auto-sync every 30 min** is a separate opt-in control. It imports immediately when enabled. If Anki is closed, a failed import keeps the saved vocabulary.

## Access and data flow

- `<all_urls>` allows local annotation on arbitrary matching pages and in their frames. Tokenization uses only the packaged dictionary. Page scripts can inspect the resulting markup. Freegaku does not send page text or browsing history to AnkiConnect.
- `storage` saves settings, a derived vocabulary and sync status. `alarms` schedules optional background imports while the panel is closed.
- The background page contacts only local AnkiConnect using the version, findCards and cardsInfo actions. It sends a deck filter and card IDs, never edits cards and rejects redirects. There is no analytics or developer endpoint. The manifest declares no collection of personal or telemetry data. The local protocol is disclosed in the popup and privacy notice.

## Code and dependencies

Extract `freegaku-1.0-source.zip` and run `python3 scripts/package.py` in the directory containing `manifest.json`. The output is `dist/freegaku-1.0.zip`. The root README includes setup commands and verification steps. The build uses only Python's standard library and runs offline. The reference environment is Linux x86-64, CPython 3.13.15 and zlib 1.3.2. The extension's own code is included verbatim.

The exact [npm release for kuromoji 0.1.2](https://registry.npmjs.org/kuromoji/-/kuromoji-0.1.2.tgz) includes the original browser file at `package/build/kuromoji.js` and readable source under `package/src/`. The browser file is identical to `vendor/kuromoji/kuromoji.js` (SHA-256 `ab0ac10f1c4a9b5e246e63e57b04ba14d3a6148cd7e8d62cb97a960d4f85a3e6`). The twelve dictionary files, Apache license and IPADIC notice match the same release. The content script redirects dictionary requests to extension resources without modifying the library.

## Local validator warnings

- `DANGEROUS_EVAL` points to line 262 of the official library, a global-object fallback after checks for global and self. The fallback takes a constant string. The extension adds no dynamic code and does not relax the default script policy. The dictionary test runs with string code generation disabled.
- The two minimum-version warnings concern the data declaration key added in Firefox Desktop 140 and Android 142. This is a desktop submission. The minimum remains Firefox 109. The extension uses no runtime data permission API. Local imports require user action or explicit activation of the sync switch.
