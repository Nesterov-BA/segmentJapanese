"""Build the unsigned AMO ZIP from the working tree with stable metadata."""
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write_zip(target, files):
    target.parent.mkdir(exist_ok=True)
    temporary = target.with_suffix(".zip.tmp")
    with ZipFile(temporary, "w") as archive:
        for name in sorted(files):
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, files[name].read_bytes(), compress_type=ZIP_DEFLATED)
    with ZipFile(temporary) as archive:
        if archive.namelist() != sorted(files):
            raise ValueError("Invalid archive")
        for name, path in files.items():
            if archive.read(name) != path.read_bytes():
                raise ValueError(f"Archive differs from source: {name}")
    temporary.replace(target)


def read_manifest():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+){1,3}", manifest["version"]):
        raise ValueError("Expected a numeric release version, for example 1.0 or 1.0.1")
    return manifest


def build(manifest):
    names = {
        "manifest.json", "LICENSE", "THIRD_PARTY_LICENSES.md",
        "vendor/kuromoji/LICENSE-2.0.txt", "vendor/kuromoji/NOTICE.md",
        manifest["browser_action"]["default_popup"], "popup/popup.css", "popup/popup.js",
        *manifest["icons"].values(), *manifest["browser_action"]["default_icon"].values(),
        *manifest["background"]["scripts"], *manifest["web_accessible_resources"],
    }
    for group in manifest["content_scripts"]:
        names.update(group["js"], group.get("css", []))
    files = {name: ROOT / name for name in names}
    target = DIST / f"freegaku-{manifest['version']}.zip"
    write_zip(target, files)
    return target, files


if __name__ == "__main__":
    package, _ = build(read_manifest())
    print(f"{sha256(package)}  {package}")
