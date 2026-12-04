import io
import random
import unittest
from contextlib import redirect_stdout, redirect_stderr
from unittest import mock

from aho import AhoCorasick, highlight, line_col, main


def brute(patterns, text):
    out = set()
    for p in set(patterns):
        start = text.find(p)
        while start != -1:
            out.add((start, start + len(p), p))
            start = text.find(p, start + 1)
    return out


class TestAutomaton(unittest.TestCase):
    def test_classic_example(self):
        ac = AhoCorasick(["he", "she", "his", "hers"])
        got = ac.find_all("ushers")
        self.assertEqual(got, [(1, 4, "she"), (2, 6, "hers"), (2, 4, "he")])

    def test_overlapping_and_nested(self):
        ac = AhoCorasick(["a", "aa", "aaa"])
        self.assertEqual(len(ac.find_all("aaaa")), 4 + 3 + 2)

    def test_random_against_brute_force(self):
        rng = random.Random(42)
        for _ in range(300):
            pats = ["".join(rng.choice("abc") for _ in range(rng.randint(1, 4)))
                    for _ in range(rng.randint(1, 6))]
            text = "".join(rng.choice("abc") for _ in range(rng.randint(0, 40)))
            ac = AhoCorasick(pats)
            self.assertEqual(set(ac.find_all(text)), brute(pats, text), (pats, text))

    def test_ignore_case_preserves_original_text(self):
        ac = AhoCorasick(["error"], ignore_case=True)
        text = "ERROR and Error"
        self.assertEqual([text[s:e] for s, e, _ in ac.find_all(text)], ["ERROR", "Error"])

    def test_whole_word(self):
        ac = AhoCorasick(["cat"])
        self.assertEqual(ac.find_all("cat concat cat_x cat.", whole_word=True),
                         [(0, 3, "cat"), (17, 20, "cat")])

    def test_leftmost_longest(self):
        ac = AhoCorasick(["new", "new york", "york city", "city"])
        got = ac.find_all("new york city", longest=True)
        self.assertEqual([p for _, _, p in got], ["new york", "city"])

    def test_duplicates_and_empty(self):
        ac = AhoCorasick(["ab", "ab"])
        self.assertEqual(len(ac.patterns), 1)
        with self.assertRaises(ValueError):
            AhoCorasick(["ok", ""])

    def test_contains_any_and_nodes(self):
        ac = AhoCorasick(["he", "she", "his", "hers"])
        self.assertEqual(ac.node_count, 10)
        self.assertTrue(ac.contains_any("ahis"))
        self.assertFalse(ac.contains_any("xyz"))

    def test_unicode(self):
        ac = AhoCorasick(["café", "☕"])
        self.assertEqual(ac.find_all("un café ☕"), [(3, 7, "café"), (8, 9, "☕")])

    def test_helpers(self):
        self.assertEqual(line_col("ab\ncd", 4), (2, 2))
        ac = AhoCorasick(["he", "hers"])
        self.assertEqual(highlight("ushers", ac.find_all("ushers")), "us[[hers]]")


class TestCli(unittest.TestCase):
    def run_cli(self, argv, stdin=""):
        out, err = io.StringIO(), io.StringIO()
        with mock.patch("sys.stdin", io.StringIO(stdin)), redirect_stdout(out), redirect_stderr(err):
            code = main(argv)
        return code, out.getvalue(), err.getvalue()

    def test_default_output_and_exit(self):
        code, out, _ = self.run_cli(["foo"], "x\n foo\n")
        self.assertEqual(code, 0)
        self.assertIn("2:2  'foo'", out)

    def test_no_match_exit_1(self):
        self.assertEqual(self.run_cli(["zzz"], "abc")[0], 1)

    def test_no_patterns_exit_2(self):
        code, _, err = self.run_cli([], "abc")
        self.assertEqual(code, 2)
        self.assertIn("no patterns", err)

    def test_count_and_json(self):
        _, out, _ = self.run_cli(["-c", "a", "b"], "aab")
        self.assertEqual(out.split("\n")[0].split(), ["2", "a"])
        _, out, _ = self.run_cli(["--json", "b"], "aab")
        self.assertIn('"total": 1', out)

    def test_missing_file_exit_2(self):
        self.assertEqual(self.run_cli(["-f", "no_such_file.txt", "a"])[0], 2)


if __name__ == "__main__":
    unittest.main()
