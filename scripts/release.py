"""Assemble GitHub release assets and verify an offline AMO source rebuild."""
import argparse
import base64
import hashlib
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path
from zipfile import ZipFile

from package import DIST, ROOT, build, read_manifest, sha256, write_zip

# npm dist.integrity for kuromoji@0.1.2
KUROMOJI_SHA512 = "V0dUf+C2LpcPEXhoHLMAop/bOht16Dyr+mDiIE39yX3vqau7p80De/koFqpiTcL1zzdZlc3xuHZ8u5gjYRfFaQ=="


def upstream_sources(tarball, work):
    with tarball.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha512").digest()
    if digest != base64.b64decode(KUROMOJI_SHA512):
        raise ValueError("Expected the official kuromoji@0.1.2 npm tarball")
    with tarfile.open(tarball) as archive:
        archive.extractall(work, filter="data")
    upstream = work / "package"
    vendor = ROOT / "vendor/kuromoji"
    for path in [*vendor.glob("dict/*.gz"), vendor / "kuromoji.js",
                 vendor / "LICENSE-2.0.txt", vendor / "NOTICE.md"]:
        original = "build/kuromoji.js" if path.name == "kuromoji.js" else path.relative_to(vendor)
        if path.read_bytes() != (upstream / original).read_bytes():
            raise ValueError(f"Vendor file differs from npm: {path.name}")
    names = ["package.json", "LICENSE-2.0.txt", "NOTICE.md"]
    names.extend(path.relative_to(upstream).as_posix() for path in (upstream / "src").rglob("*.js"))
    return {"upstream/kuromoji-0.1.2/" + name: upstream / name for name in names}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tarball", type=Path, help="Path to kuromoji-0.1.2.tgz")
    parser.add_argument("--tag", help="Require a Git tag matching the manifest")
    args = parser.parse_args()
    manifest = read_manifest()
    tag = "v" + manifest["version"]
    if args.tag is not None and args.tag != tag:
        parser.error(f"Tag {args.tag!r} does not match manifest version {tag}")
    if args.tag and not (ROOT / "releases" / f"{tag}.md").is_file():
        parser.error(f"Missing releases/{tag}.md")

    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        upstream = upstream_sources(args.tarball, work)
        package, files = build(manifest)
        source = DIST / f"{package.stem}-source.zip"
        files.update(upstream)
        for pattern in ["scripts/package.py", "scripts/release.py", "docs/reading.png",
                        "tests/*.test.js", "releases/*.md", "*.md"]:
            for path in ROOT.glob(pattern):
                if path.name != "AGENTS.md":
                    files[path.relative_to(ROOT).as_posix()] = path
        write_zip(source, files)

        review = work / "review"
        with ZipFile(source) as archive:
            archive.extractall(review)
        subprocess.run([sys.executable, "-I", "scripts/package.py"], cwd=review, check=True)
        if sha256(review / "dist" / package.name) != sha256(package):
            raise ValueError("Source rebuild differs from the extension ZIP")

    sums = "".join(f"{sha256(path)}  {path.name}\n" for path in [package, source])
    (DIST / "SHA256SUMS").write_text(sums, encoding="ascii")
    print(sums, end="")


if __name__ == "__main__":
    main()
