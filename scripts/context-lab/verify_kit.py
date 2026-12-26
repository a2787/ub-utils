"""Verify the fixed OB-AI-033 STORE archive without extracting any files."""

import hashlib
import os
from pathlib import Path
import re
import stat
import struct
import sys
import zlib


NAMES = (
    "index.html", "blind.html", "context.html", "danmaku.html", "studio.html",
    "reading.html", "pragmatics.html", "timeline.html", "echo.html", "LICENSE", "SHA256SUMS",
)
FILE_LIMIT = 8 * 1024 * 1024
TOTAL_LIMIT = 24 * 1024 * 1024


class InvalidKit(Exception):
    """Only fixed diagnostic strings may reach the command line."""


def check_type(path, expected):
    info = path.lstat()
    if (not expected(info.st_mode)
            or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise InvalidKit("unexpected file type or link")
    return info.st_size


def verify_stream(archive, directory):
    digest = hashlib.sha256()

    def compare(expected, error):
        actual = archive.read(len(expected))
        if actual != expected:
            raise InvalidKit(error)
        digest.update(actual)

    # Derive every record from the build, never from untrusted ZIP lengths or paths.
    central = bytearray()
    manifest = bytearray()
    total = 0
    offset = 0
    for name in NAMES:
        path = directory / name
        size = check_type(path, stat.S_ISREG)
        total += size
        if not 0 < size <= FILE_LIMIT or total > TOTAL_LIMIT:
            raise InvalidKit("empty file or size limit exceeded")
        with path.open("rb") as source:
            data = source.read(size + 1)
        if len(data) != size:
            raise InvalidKit("build file size changed")
        if name == "SHA256SUMS":
            if data != manifest:
                raise InvalidKit("invalid SHA256SUMS")
        else:
            manifest.extend(f"{hashlib.sha256(data).hexdigest()}  {name}\n".encode("ascii"))

        # ZIP 2.0, STORE, midnight 1980-01-01, no flags or extra fields.
        raw_name = name.encode("ascii")
        fields = struct.pack("<5H3I2H", 20, 0, 0, 0, 0x21, zlib.crc32(data),
                             size, size, len(raw_name), 0)
        header = b"PK\x03\x04" + fields + raw_name
        compare(header, "invalid local header, CRC or filename")
        compare(data, "archive content differs from build")
        central.extend(b"PK\x01\x02" + struct.pack("<H", 20) + fields)
        central.extend(struct.pack("<3H2I", 0, 0, 0, 0, offset) + raw_name)
        offset += len(header) + size

    compare(central, "invalid central directory")
    count = len(NAMES)
    compare(struct.pack("<4s4H2IH", b"PK\x05\x06", 0, 0, count, count,
                        len(central), offset, 0), "invalid archive end")
    if archive.read(1):
        raise InvalidKit("unexpected trailing data")
    return digest.hexdigest()


def main(args):
    if len(args) not in (2, 3):
        print("usage: verify_kit.py ZIP BUILD_DIR [SHA256]", file=sys.stderr)
        return 2
    if len(args) == 3 and not re.fullmatch("[0-9a-f]{64}", args[2]):
        print("invalid expected SHA-256 format", file=sys.stderr)
        return 2
    try:
        archive, directory = map(Path, args[:2])
        check_type(archive, stat.S_ISREG)
        check_type(directory, stat.S_ISDIR)
        remaining = set(NAMES)
        with os.scandir(directory) as entries:
            for entry in entries:
                if entry.name not in remaining:
                    raise InvalidKit("unexpected build entry")
                remaining.remove(entry.name)
        if remaining:
            raise InvalidKit("missing build entry")
        with archive.open("rb") as stream:
            digest = verify_stream(stream, directory)
        if len(args) == 3 and digest != args[2]:
            raise InvalidKit("archive SHA-256 mismatch")
    except InvalidKit as error:
        print(error, file=sys.stderr)
        return 1
    except (OSError, ValueError):
        print("cannot read archive or build directory", file=sys.stderr)
        return 1
    print(f"OK {len(NAMES)} files SHA256 {digest}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
