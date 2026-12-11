import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout

from ws_fix import analyze, main, split_lines


def checks_of(issues):
    return sorted({i["check"] for i in issues})


class TestSplit(unittest.TestCase):
    def test_mixed(self):
        self.assertEqual(split_lines("a\r\nb\nc\rd"),
                         [("a", "\r\n"), ("b", "\n"), ("c", "\r"), ("d", "")])

    def test_empty(self):
        self.assertEqual(split_lines(""), [])


class TestAnalyze(unittest.TestCase):
    def test_clean(self):
        issues, out = analyze(b"x = 1\ny = 2\n")
        self.assertEqual(issues, [])
        self.assertEqual(out, b"x = 1\ny = 2\n")

    def test_trailing(self):
        issues, out = analyze(b"a  \nb\t\nc\n")
        self.assertEqual([i["line"] for i in issues], [1, 2])
        self.assertEqual(out, b"a\nb\nc\n")

    def test_crlf_to_lf(self):
        issues, out = analyze(b"a\r\nb\r\n")
        self.assertEqual(checks_of(issues), ["eol"])
        self.assertIn("CRLF, expected LF", issues[0]["msg"])
        self.assertEqual(out, b"a\nb\n")

    def test_mixed_eol_to_crlf(self):
        issues, out = analyze(b"a\nb\r\nc\n", eol="CRLF")
        self.assertIn("mixed", issues[0]["msg"])
        self.assertEqual(out, b"a\r\nb\r\nc\r\n")

    def test_missing_final_newline(self):
        issues, out = analyze(b"a\nb")
        self.assertEqual(checks_of(issues), ["final"])
        self.assertEqual(out, b"a\nb\n")

    def test_extra_blank_lines(self):
        issues, out = analyze(b"a\n\n  \n\n")
        self.assertIn("3 extra blank", [i for i in issues if i["check"] == "final"][0]["msg"])
        self.assertEqual(out, b"a\n")

    def test_bom(self):
        issues, out = analyze(b"\xef\xbb\xbfhi\n")
        self.assertEqual(checks_of(issues), ["bom"])
        self.assertEqual(out, b"hi\n")

    def test_bom_kept_when_skipped(self):
        issues, out = analyze(b"\xef\xbb\xbfhi \n", checks=("trailing",))
        self.assertEqual(out, b"\xef\xbb\xbfhi\n")

    def test_tabs_to_spaces(self):
        issues, out = analyze(b"\tx\n\t\ty\n", tab_width=4)
        self.assertEqual(len(issues), 2)
        self.assertEqual(out, b"    x\n        y\n")

    def test_spaces_to_tabs(self):
        issues, out = analyze(b"    x\n      y\n  z\n", indent="tabs", tab_width=4)
        self.assertEqual(len(issues), 2)  # 2-space line below tab width is left alone
        self.assertEqual(out, b"\tx\n\t  y\n  z\n")

    def test_tab_inside_line_untouched(self):
        issues, out = analyze(b"a\tb\n")
        self.assertEqual(issues, [])

    def test_blank_only_file(self):
        issues, out = analyze(b"\n\n\n")
        self.assertEqual(out, b"")

    def test_empty_file(self):
        self.assertEqual(analyze(b""), ([], b""))

    def test_non_utf8_preserved(self):
        issues, out = analyze(b"caf\xe9 \n")
        self.assertEqual(out, b"caf\xe9\n")

    def test_idempotent(self):
        _, once = analyze(b"\xef\xbb\xbf\ta  \r\nb\r\n\n\n")
        issues, twice = analyze(once)
        self.assertEqual(issues, [])
        self.assertEqual(once, twice)


class TestCLI(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.d = self.dir.name

    def tearDown(self):
        self.dir.cleanup()

    def write(self, name, data):
        p = os.path.join(self.d, name)
        with open(p, "wb") as f:
            f.write(data)
        return p

    def read(self, p):
        with open(p, "rb") as f:
            return f.read()

    def run_cli(self, *args):
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = main(list(args))
        return code, buf.getvalue()

    def test_check_exit_1_and_no_write(self):
        p = self.write("a.txt", b"x \n")
        code, out = self.run_cli(p)
        self.assertEqual(code, 1)
        self.assertIn("[trailing]", out)
        self.assertEqual(self.read(p), b"x \n")

    def test_fix_writes(self):
        p = self.write("a.txt", b"x \r\n")
        code, out = self.run_cli("--fix", p)
        self.assertEqual(code, 0)
        self.assertEqual(self.read(p), b"x\n")
        self.assertEqual(self.run_cli(p)[0], 0)

    def test_dir_walk_ext_and_binary_skip(self):
        self.write("a.py", b"x \n")
        self.write("b.md", b"y \n")
        self.write("c.py", b"\x00\x01 \n")
        code, out = self.run_cli("--ext", "py", "--json", self.d)
        data = json.loads(out)
        self.assertEqual([os.path.basename(f["file"]) for f in data["files"]], ["a.py"])

    def test_only_and_skip(self):
        p = self.write("a.txt", b"x \r\n")
        _, out = self.run_cli("--json", "--only", "eol", p)
        self.assertEqual({i["check"] for i in json.loads(out)["files"][0]["issues"]}, {"eol"})
        code, _ = self.run_cli("--skip", "eol,trailing", p)
        self.assertEqual(code, 0)

    def test_unknown_check(self):
        self.assertEqual(self.run_cli("--only", "nope", self.d)[0], 2)

    def test_missing_file(self):
        self.assertEqual(self.run_cli(os.path.join(self.d, "nope.txt"))[0], 2)


if __name__ == "__main__":
    unittest.main()
