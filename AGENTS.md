# Working on Freegaku

Freegaku is a Firefox extension that tokenizes Japanese page text and underlines eligible words according to membership in a vocabulary imported from Anki. Read the source and manifest before changing behavior. Some names still refer to Libre Furigana, the earlier ruby-based implementation.

## Repository map

| Path | Responsibility |
| --- | --- |
| [manifest.json](manifest.json) | Firefox MV2 entry points, permissions, dictionary resources and Gecko metadata |
| [src/content.js](src/content.js), [src/content.css](src/content.css) | Per-frame runtime, DOM lifecycle, storage and messaging, legacy styles |
| [src/furigana.js](src/furigana.js) | Token filtering, text alignment, vocabulary matching and underline rendering |
| [popup/](popup/) | Settings, status and AnkiConnect import |
| [vendor/kuromoji/](vendor/kuromoji/) | Bundled analyzer, dictionary and third-party notices |
| [tests/](tests/) | Node assertions, dictionary smoke test and portable popup and content integration fixture |
| [freegaku.zip](freegaku.zip), [libre-furigana.xpi](libre-furigana.xpi) | Tracked archives from different stages of the project |

## Commands

- Build and install dependencies: the source directory is directly loadable. The repository has no package manifest, build script or configured dependency installation step.
- Run in Firefox: open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select [manifest.json](manifest.json). Reload the add-on and test tabs after changes.
- Run tests: `node --test tests/*.test.js`. For the standalone dictionary smoke test use `node tests/kuromoji.test.js`. See [TESTING.md](TESTING.md) for coverage and manual checks.
- Check syntax: `node --check src/content.js`, `node --check src/furigana.js`, `node --check popup/popup.js`. The repository defines no lint or formatting command.

## Change rules

- Follow the surrounding code style: two-space indentation, double quotes, semicolons and readable names. Keep formatting edits local. Runtime scripts are classic browser scripts using IIFEs and ordered globals. Tests use Node CommonJS.
- Preserve manifest load order and dictionary resource paths when working on initialization. Treat the shipped analyzer and dictionary as vendor assets, and verify provenance and notices before changing them.
- Keep page processing local and keep the AnkiConnect request path in the extension popup unless an approved architectural change moves it. Treat page text, storage and Anki payloads as untrusted input. Render them through text nodes or `textContent`.
- Check downstream callers when changing a storage key, message type, token field or annotation selector. Account for already-open tabs and independently running frames. Keep changes scoped and avoid regenerating tracked archives unless the task calls for a release artifact.
- **Update documentation whenever architecture or functionality changes.** Record verified implementation details in [ARCHITECTURE.md](ARCHITECTURE.md) and update requirements, test guidance and progress as applicable.

## Completion criteria

Use the relevant normal entry point to verify the change, add regression coverage when the current tests miss the behavior being fixed, and report checks that were blocked or still fail. Update [PROGRESS.md](PROGRESS.md) using evidence from source or tests. Confirm that the diff contains only task-related changes.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the runtime, [REQUIREMENTS.md](REQUIREMENTS.md) for behavior and pending decisions, [ROADMAP.md](ROADMAP.md) for priorities, [PROGRESS.md](PROGRESS.md) for status and [TESTING.md](TESTING.md) for verification.
