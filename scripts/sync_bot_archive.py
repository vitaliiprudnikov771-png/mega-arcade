#!/usr/bin/env python3
"""Keep the Render bot runtime embedded in the V4 archive in sync with bot/bot.py."""
from __future__ import annotations

import os
import pathlib
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "mega-arcade-v4.zip"
SOURCE = ROOT / "bot" / "bot.py"
TARGET = "mega-arcade/bot/bot.py"


def main() -> None:
    if not ARCHIVE.is_file() or not SOURCE.is_file():
        raise SystemExit("Expected mega-arcade-v4.zip and bot/bot.py to exist")

    source_bytes = SOURCE.read_bytes()
    with zipfile.ZipFile(ARCHIVE, "r") as original:
        infos = original.infolist()
        if TARGET not in original.namelist():
            raise SystemExit(f"Archive is missing {TARGET}")
        entries = [(info, original.read(info.filename)) for info in infos]
        archive_comment = original.comment

    current = next(content for info, content in entries if info.filename == TARGET)
    if current == source_bytes:
        print("V4 archive bot runtime is already synchronized.")
        return

    fd, temporary_name = tempfile.mkstemp(prefix="mega-arcade-v4-", suffix=".zip", dir=str(ROOT))
    os.close(fd)
    temporary = pathlib.Path(temporary_name)
    try:
        with zipfile.ZipFile(temporary, "w") as updated:
            updated.comment = archive_comment
            for info, content in entries:
                updated.writestr(info, source_bytes if info.filename == TARGET else content)
        with zipfile.ZipFile(temporary, "r") as check:
            bad = check.testzip()
            if bad:
                raise SystemExit(f"Updated archive failed CRC validation at {bad}")
            if check.read(TARGET) != source_bytes:
                raise SystemExit("Updated archive bot runtime does not match bot/bot.py")
        os.replace(temporary, ARCHIVE)
    finally:
        if temporary.exists():
            temporary.unlink()
    print("Synchronized mega-arcade/bot/bot.py into mega-arcade-v4.zip.")


if __name__ == "__main__":
    main()
