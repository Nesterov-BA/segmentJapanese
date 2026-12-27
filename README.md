# Freegaku

[![CI and release](https://github.com/Nesterov-BA/segmentJapanese/actions/workflows/freegaku.yml/badge.svg?branch=main)](https://github.com/Nesterov-BA/segmentJapanese/actions/workflows/freegaku.yml)

Read Japanese in Firefox Desktop with your Anki progress visible on the page. Freegaku uses a local dictionary to color or underline new, learning, known and outside-deck words.

![A Japanese reading sample with words underlined by learning status](docs/reading.png)

## Try it in Firefox

1. Download the unsigned extension ZIP from [GitHub Releases](https://github.com/Nesterov-BA/segmentJapanese/releases) or clone this repository.
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select the extension ZIP or the repository's `manifest.json`. This temporary installation lasts until Firefox restarts.
3. Start Anki Desktop with AnkiConnect. In the Freegaku toolbar popup, choose your deck and the field containing Japanese words, then click **Import vocabulary**.

## Using Freegaku

Freegaku is a Firefox add-on that highlights Japanese words after you import vocabulary from Anki. Words outside the imported deck are gray. Words with only new Anki cards are red. Once a card has been started, the highest interval of the started cards determines the color: amber up to 30 days, green above 30 days. Reimport manually or enable auto-sync to update card states.

Page analysis runs in Firefox. **Import vocabulary** reads the selected deck and field from AnkiConnect on localhost. With **Auto-sync every 30 min** enabled, the extension imports immediately and every 30 minutes while Firefox runs, including when the popup is closed. This switch is off by default and independent of page highlighting. The popup shows the last successful sync and any automatic sync error. If Anki is offline or the deck is empty, the saved words stay available. A manual import of an empty deck offers to clear the vocabulary or cancel. Clearing also turns off auto-sync.

Under **Highlighting** in the toolbar popup, turn on **Text color** to color each whole word. **Underline** is on by default and works independently. Both use the same four customizable colors. Turn both off to restore the page text. The previews and open pages update as you change the settings. **Reset** restores underlines only, the default colors and a 3 px line thickness.

Choose a **Palette** to change all four colors together. Try Gruvbox Dark, Nord, Dracula or Catppuccin Mocha on dark pages, and Gruvbox Light, Catppuccin Latte or Solarized on light pages. Only the preview cards change their background. Edit any color to create your own palette. **Custom** recalls the last manual set after trying a preset. Choose **Freegaku** to restore the original colors while keeping your switches and line thickness.

Uncheck any category to remove its color, underline, tooltip and extra spacing. **Word spacing** sets the gap after highlighted words from 0 to 0.5 em. The default is 0.15 em. **Reset** also restores all categories and the default spacing.

The popup counts eligible word occurrences in the main document, including repeats and categories with highlighting unchecked. Each percentage uses the total for all four categories. Embedded frames are excluded. Stats require an imported vocabulary, enabled page processing and at least one active style.

## Release and privacy

Run `python3 scripts/package.py` from the repository root to build the unsigned Freegaku 1.0 ZIP at `dist/freegaku-1.0.zip`. It contains the runtime and license files. The older root archives are historical builds. The release uses a new permanent extension ID, so settings and vocabulary from the development ID do not transfer. Reimport your deck when you first use the release.

See the [privacy notice](PRIVACY.md), [submission text](AMO_LISTING.md), [reviewer notes](AMO_REVIEW_NOTES.md) and [verification guide](TESTING.md). The release is intended for Firefox Desktop.

GitHub Actions runs tests, verifies the packaged extension and checks an offline rebuild on pull requests and pushes to `main`. Pushing a matching version tag prepares a draft release with the extension, review sources and SHA-256 checksums. See [release instructions](TESTING.md#github-releases).

## Build Freegaku 1.0 from the AMO source archive

The only build step is packaging. The original JavaScript, HTML, CSS, SVG and manifest are included as shipped. The build performs no transpilation, concatenation, minification or dependency downloads.

### Environment and installation

Use Linux and CPython 3.12 or later with the standard library and zlib. A writable directory with 100 MB free is sufficient. The submission was built on CachyOS Linux x86-64 with CPython 3.13.15 and zlib 1.3.2. The packaging script is architecture independent. Node.js, npm, Firefox, Anki and AnkiConnect are unnecessary for packaging.

On Ubuntu 24.04 LTS, the system Python 3.12 is sufficient to recreate all extension files. If Python is missing, install it with the distribution package manager.

```sh
sudo apt-get update
sudo apt-get install -y python3
```

For the exact release ZIP, use the reference interpreter. If necessary, install [uv 0.14.0](https://docs.astral.sh/uv/getting-started/installation/) in a temporary environment and use it to obtain CPython 3.13.15. Skip this setup if that interpreter is already available.

```sh
sudo apt-get install -y python3-venv
python3 -m venv "$HOME/freegaku-build-tools"
"$HOME/freegaku-build-tools/bin/python" -m pip install uv==0.14.0
"$HOME/freegaku-build-tools/bin/uv" venv --managed-python --python 3.13.15 "$HOME/freegaku-python"
. "$HOME/freegaku-python/bin/activate"
```

### Rebuild and verify

1. Start in the directory containing `freegaku-1.0-source.zip`. Extract it to a new directory and enter the directory containing `manifest.json`.

   ```sh
   python3 -m zipfile -e freegaku-1.0-source.zip freegaku-review
   cd freegaku-review
   ```

2. Check the interpreter and run the complete offline build script.

   ```sh
   python3 -c 'import platform, zlib; print(platform.python_version(), zlib.ZLIB_RUNTIME_VERSION)'
   python3 scripts/package.py
   ```

3. The unsigned extension is `dist/freegaku-1.0.zip`. The script checks the archive entries against the source files and prints the ZIP SHA-256. The expected hash with the reference environment is `e6d4fdc839208d22a41e46ae5ad36eb169e7a61af838254575cedca7c0408a4c`. Alternative compressors such as zlib-ng may encode the ZIP differently. To compare all filenames and file contents directly, place the original unsigned `freegaku-1.0.zip` beside the source ZIP before running the following optional check from `freegaku-review`.

```sh
python3 - <<'PY'
from zipfile import ZipFile
with ZipFile("../freegaku-1.0.zip") as original, ZipFile("dist/freegaku-1.0.zip") as rebuilt:
    assert sorted(original.namelist()) == sorted(rebuilt.namelist())
    for name in original.namelist():
        assert original.read(name) == rebuilt.read(name), name
    print("All", len(original.namelist()), "files match")
PY
```

### Third-party code

The unmodified [kuromoji 0.1.2 npm release](https://registry.npmjs.org/kuromoji/-/kuromoji-0.1.2.tgz) supplies `package/build/kuromoji.js`, the dictionary files and the notices in `vendor/kuromoji/`. The source ZIP also provides the library's readable source tree and package metadata under `upstream/kuromoji-0.1.2/` for inspection. Leave that directory untouched. The build copies the official browser distribution directly. See [reviewer notes](AMO_REVIEW_NOTES.md) for the library checksum and functional testing instructions.

## Limitations

The add-on uses dictionary readings from MeCab-IPADIC through `kuromoji.js`. Unknown words or names without a dictionary reading are left unchanged.

## Licenses

- Add-on code: MIT.
- `kuromoji.js`: Apache-2.0.
- Bundled MeCab-IPADIC data: NAIST/ICOT permissive terms. The required notice is included at `vendor/kuromoji/NOTICE.md`.
