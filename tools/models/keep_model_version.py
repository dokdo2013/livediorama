"""
Keep a copy of every baked landmark model that is about to be replaced.

The goal contract asks for a "before" and an "after" 3D model, and for the old one to survive. The
`.ldm` files under public/models are build outputs, so re-baking one silently destroys the previous
version - and with it any way to compare what a scene looked like before a change.

Usage:
    python3 tools/models/keep_model_version.py <model-name> [...]

For each name it finds public/models/<name>.ldm and copies it to
public/models/history/<name>__v<N>.ldm, where N is one more than the highest version already kept.
It also appends a line to public/models/history/INDEX.md with the size, hash and the git commit the
file was taken from, so a later reader can tell which build a kept copy came from.

Run it *before* re-running a builder. It is idempotent: if the current bytes are already the highest
kept version, nothing is copied and it says so.
"""
from __future__ import annotations

import hashlib
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "public" / "models"
HISTORY = MODELS / "history"
INDEX = HISTORY / "INDEX.md"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def head_commit() -> str:
    try:
        out = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=ROOT, capture_output=True, text=True, check=True,
        )
        return out.stdout.strip()
    except Exception:
        return "unknown"


def kept_versions(name: str) -> list[Path]:
    return sorted(HISTORY.glob(f"{name}__v*.ldm"))


def keep(name: str) -> str:
    src = MODELS / f"{name}.ldm"
    if not src.exists():
        return f"{name}: no such model ({src})"
    digest = sha256(src)
    existing = kept_versions(name)
    for old in existing:
        if sha256(old) == digest:
            return f"{name}: already kept as {old.name} (no change)"
    version = 1
    if existing:
        version = max(int(p.stem.rsplit("__v", 1)[1]) for p in existing) + 1
    HISTORY.mkdir(parents=True, exist_ok=True)
    dest = HISTORY / f"{name}__v{version}.ldm"
    shutil.copy2(src, dest)
    stamp = head_commit()
    line = (
        f"| {name} | v{version} | {src.stat().st_size} B | {digest} | {stamp} |\n"
    )
    if not INDEX.exists():
        INDEX.write_text(
            "# Kept landmark model versions\n\n"
            "Every row is a copy taken by tools/models/keep_model_version.py before a re-bake.\n"
            "`commit` is the HEAD the copy was taken from, so the builder source that made it is\n"
            "recoverable with `git show <commit>:tools/models/...`.\n\n"
            "| model | version | size | sha256[:16] | commit |\n"
            "|---|---|---|---|---|\n",
            encoding="utf-8",
        )
    with INDEX.open("a", encoding="utf-8") as fh:
        fh.write(line)
    return f"{name}: kept {dest.relative_to(ROOT)} ({src.stat().st_size} B, {digest})"


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__.strip())
        return 2
    for name in argv:
        print(keep(name))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
