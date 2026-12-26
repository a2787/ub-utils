"""OB-AI-033 / OB-REL-005: synthetic, in-memory STORE archive regression tests."""

from contextlib import nullcontext, redirect_stderr, redirect_stdout
from hashlib import sha256
from io import BytesIO, StringIO
import stat
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch
from zipfile import ZipFile, ZipInfo

import verify_kit as kit


# Public contract, independent of the verifier and the JS packer.
NAMES = (
    "index.html", "blind.html", "context.html", "danmaku.html", "studio.html",
    "reading.html", "pragmatics.html", "timeline.html", "echo.html", "LICENSE", "SHA256SUMS",
)


def synthetic_files():
    files = {name: f"合成样本 {name}\n".encode() for name in NAMES[:-1]}
    files["SHA256SUMS"] = "".join(
        f"{sha256(data).hexdigest()}  {name}\n" for name, data in files.items()
    ).encode("ascii")
    return files


def pack(files):
    buf = BytesIO()
    with ZipFile(buf, "w") as archive:
        for name, data in files.items():
            info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 0  # DOS
            archive.writestr(info, data)
            # zipfile supplies Unix permissions on write. Clear before central directory emission.
            info.external_attr = 0
    return buf.getvalue()


def virtual_file(data):
    return SimpleNamespace(
        lstat=lambda: SimpleNamespace(st_mode=stat.S_IFREG, st_size=len(data)),
        open=lambda mode: BytesIO(data),
    )


class VerifyKitTest(unittest.TestCase):
    def setUp(self):
        self.files = synthetic_files()
        self.raw = pack(self.files)
        self.directory = MagicMock()
        self.directory.lstat.return_value = SimpleNamespace(st_mode=stat.S_IFDIR, st_size=0)
        self.members = {name: virtual_file(data) for name, data in self.files.items()}
        self.directory.__truediv__.side_effect = self.members.__getitem__

    def verify(self, raw):
        return kit.verify_stream(BytesIO(raw), self.directory)

    def cli(self, *args, entries=None, archive=None):
        paths = {"kit.zip": archive or virtual_file(self.raw), "build": self.directory}
        names = reversed(NAMES) if entries is None else entries
        listing = [SimpleNamespace(name=name) for name in names]
        stdout, stderr = StringIO(), StringIO()
        with (patch.object(kit, "Path", side_effect=paths.__getitem__),
              patch.object(kit, "os") as os_mock,
              redirect_stdout(stdout), redirect_stderr(stderr)):
            os_mock.scandir.return_value = nullcontext(listing)
            result = kit.main(list(args))
            if os_mock.scandir.called:
                os_mock.scandir.assert_called_once_with(self.directory)
        return result, stdout.getvalue(), stderr.getvalue()

    def test_fixed_archive_and_optional_digest(self):
        digest = sha256(self.raw).hexdigest()
        self.assertEqual(self.verify(self.raw), digest)
        for suffix in [(), (digest,)]:
            self.assertEqual(self.cli("kit.zip", "build", *suffix),
                             (0, f"OK 11 files SHA256 {digest}\n", ""))

    def test_cli_digest_and_usage_errors(self):
        self.assertEqual(self.cli("kit.zip")[0], 2)
        for value in ("f" * 63, "f" * 65, "A" * 64, "g" * 64, "a" * 64 + "\n"):
            with self.subTest(value=value):
                self.assertEqual(self.cli("kit.zip", "build", value),
                                 (2, "", "invalid expected SHA-256 format\n"))
        self.assertEqual(self.cli("kit.zip", "build", "0" * 64),
                         (1, "", "archive SHA-256 mismatch\n"))

    def test_invalid_manifest_even_when_archive_matches_directory(self):
        original = self.files["SHA256SUMS"]
        lines = original.splitlines(keepends=True)
        for bad in (b"Z" + original[1:], original.replace(b"  ", b" ", 1),
                    original.replace(b"\n", b"\r\n"), original[:-1],
                    b"".join(reversed(lines)), b"".join(lines[:-1])):
            with self.subTest(length=len(bad)), self.assertRaisesRegex(kit.InvalidKit, "invalid SHA256SUMS"):
                self.members["SHA256SUMS"] = virtual_file(bad)
                self.verify(pack(dict(self.files, SHA256SUMS=bad)))

    def test_stale_manifest_with_new_page_and_correct_crc(self):
        self.files["echo.html"] = b"new content"
        self.members["echo.html"] = virtual_file(self.files["echo.html"])
        with self.assertRaisesRegex(kit.InvalidKit, "invalid SHA256SUMS"):
            self.verify(pack(self.files))

    def test_names_in_both_headers(self):
        for name in (b"../xx.html", b"..\\xx.html", b"/ndex.html", b"Index.html",
                     b"index\x00html", b"blind.html"):  # duplicate the second entry
            with self.subTest(name=name):
                self.assertEqual(len(name), len(b"index.html"))
                # Only change the local and central names, never the payload or manifest.
                bad = bytearray(self.raw)
                for start in (30, self.raw.index(b"PK\x01\x02") + 46):
                    bad[start:start + len(name)] = name
                with self.assertRaisesRegex(kit.InvalidKit, "local header"):
                    self.verify(bad)

    def test_record_fields_and_payload(self):
        central = self.raw.index(b"PK\x01\x02")
        end = len(self.raw) - 22
        # Single-field mutations, including untrusted lengths, with all other bytes intact.
        for base, message, offsets in (
            (0, "local header", (0, 4, 6, 8, 10, 12, 14, 18, 22, 26, 28)),
            (40, "archive content", (0,)),
            (central, "central directory", (0, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28,
                                             30, 32, 34, 36, 38, 42, 46)),
            (end, "archive end", (0, 4, 6, 8, 10, 12, 16, 20)),
        ):
            for offset in offsets:
                with self.subTest(record=message, offset=offset):
                    bad = bytearray(self.raw)
                    bad[base + offset] ^= 1
                    with self.assertRaisesRegex(kit.InvalidKit, message):
                        self.verify(bad)

    def test_untrusted_sizes_do_not_drive_reads(self):
        for offset in (18, 22):
            bad = bytearray(self.raw)
            bad[offset:offset + 4] = b"\xff" * 4
            stream = BytesIO(bad)
            with patch.object(stream, "read", wraps=stream.read) as read:
                with self.assertRaisesRegex(kit.InvalidKit, "local header"):
                    kit.verify_stream(stream, self.directory)
                read.assert_called_once_with(30 + len(NAMES[0]))

    def test_order_missing_extra_truncation_and_trailing_bytes(self):
        reordered = dict(reversed(list(self.files.items())))
        missing = dict(list(self.files.items())[:-1])
        for bad in (pack(reordered), pack(missing), pack(dict(self.files, extra=b"x")),
                    b"", self.raw[:41], self.raw[:-23], self.raw[:-1], self.raw + b"\x00"):
            with self.subTest(length=len(bad)), self.assertRaises(kit.InvalidKit):
                self.verify(bad)

    def test_build_listing(self):
        for entries, error in ((NAMES[:-1], "missing"), (NAMES + ("extra",), "unexpected"),
                               (NAMES + (NAMES[0],), "unexpected"),
                               (("Index.html",) + NAMES[1:], "unexpected")):
            with self.subTest(entries=entries):
                self.assertEqual(self.cli("kit.zip", "build", entries=entries),
                                 (1, "", f"{error} build entry\n"))

    def test_types_and_reparse_points(self):
        archive = virtual_file(self.raw)
        for node, expected, wrong in ((archive, stat.S_IFREG, stat.S_IFDIR),
                                      (self.directory, stat.S_IFDIR, stat.S_IFREG),
                                      (self.members["LICENSE"], stat.S_IFREG, stat.S_IFIFO)):
            for mode, flags in ((wrong, 0), (stat.S_IFLNK, 0),
                                (expected, stat.FILE_ATTRIBUTE_REPARSE_POINT)):
                info = SimpleNamespace(st_mode=mode, st_size=node.lstat().st_size,
                                       st_file_attributes=flags)
                with self.subTest(mode=mode, flags=flags), patch.object(node, "lstat", return_value=info):
                    self.assertEqual(self.cli("kit.zip", "build", archive=archive),
                                     (1, "", "unexpected file type or link\n"))

    def test_reported_size_and_changed_build(self):
        node = self.members[NAMES[0]]
        actual = node.lstat().st_size
        for size, message in ((0, "empty file"), (8 * 1024 * 1024 + 1, "size limit"),
                              (actual - 1, "size changed"), (actual + 1, "size changed")):
            info = SimpleNamespace(st_mode=stat.S_IFREG, st_size=size)
            with self.subTest(size=size), patch.object(node, "lstat", return_value=info):
                with self.assertRaisesRegex(kit.InvalidKit, message):
                    self.verify(self.raw)

    def test_inclusive_limits_with_small_buffers(self):
        self.assertEqual((kit.FILE_LIMIT, kit.TOTAL_LIMIT), (8 << 20, 24 << 20))
        sizes = list(map(len, self.files.values()))
        with patch.multiple(kit, FILE_LIMIT=max(sizes), TOTAL_LIMIT=sum(sizes)):
            self.assertEqual(self.verify(self.raw), sha256(self.raw).hexdigest())
            for key, limit in (("FILE_LIMIT", max(sizes)), ("TOTAL_LIMIT", sum(sizes))):
                with patch.object(kit, key, limit - 1), self.assertRaisesRegex(kit.InvalidKit, "size limit"):
                    self.verify(self.raw)

    def test_read_error_does_not_echo_path(self):
        with patch.object(self.members["echo.html"], "open", side_effect=OSError("synthetic-path")):
            self.assertEqual(self.cli("kit.zip", "build"),
                             (1, "", "cannot read archive or build directory\n"))


if __name__ == "__main__":
    unittest.main()
