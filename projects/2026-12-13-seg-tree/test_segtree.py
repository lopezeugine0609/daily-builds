import io
import json
import random
import unittest
from contextlib import redirect_stdout, redirect_stderr

from segtree import SegTree, run_commands, main


class TestSegTree(unittest.TestCase):
    def test_build_and_query(self):
        t = SegTree([5, 3, 8, 1, 4])
        self.assertEqual(t.query(0, 4), (21, 1, 8))
        self.assertEqual(t.query(1, 2), (11, 3, 8))
        self.assertEqual(t.get(3), 1)

    def test_single_element(self):
        t = SegTree([7])
        t.range_add(0, 0, 3)
        self.assertEqual(t.to_list(), [10])

    def test_add_then_set_then_add(self):
        t = SegTree([1, 2, 3, 4])
        t.range_add(0, 3, 10)
        t.range_set(1, 2, 0)
        t.range_add(0, 1, 5)
        self.assertEqual(t.to_list(), [16, 5, 0, 14])
        self.assertEqual(t.query(0, 3), (35, 0, 16))

    def test_readme_library_example(self):
        t = SegTree([1, 2, 3, 4])
        t.range_add(0, 3, 10)
        t.range_set(1, 2, 0)
        self.assertEqual(t.query(0, 3), (25, 0, 14))

    def test_set_overrides_pending_add(self):
        t = SegTree([0] * 8)
        t.range_add(0, 7, 3)
        t.range_set(0, 7, 1)
        self.assertEqual(t.to_list(), [1] * 8)

    def test_bounds(self):
        t = SegTree([1, 2])
        with self.assertRaises(IndexError):
            t.range_sum(0, 2)
        with self.assertRaises(IndexError):
            t.range_add(1, 0, 1)
        with self.assertRaises(ValueError):
            SegTree([])

    def test_random_against_brute_force(self):
        rng = random.Random(42)
        for n in (1, 2, 7, 33, 100):
            arr = [rng.randint(-50, 50) for _ in range(n)]
            t = SegTree(arr)
            for _ in range(400):
                l = rng.randrange(n)
                r = rng.randrange(l, n)
                op = rng.choice("ASQ")
                v = rng.randint(-20, 20)
                if op == "A":
                    t.range_add(l, r, v)
                    for i in range(l, r + 1):
                        arr[i] += v
                elif op == "S":
                    t.range_set(l, r, v)
                    for i in range(l, r + 1):
                        arr[i] = v
                else:
                    seg = arr[l:r + 1]
                    self.assertEqual(t.query(l, r), (sum(seg), min(seg), max(seg)))
            self.assertEqual(t.to_list(), arr)


class TestCommands(unittest.TestCase):
    def test_script(self):
        t = SegTree([1, 2, 3])
        out = list(run_commands(t, ["# c", "", "add 0 2 1", "sum 0 2", "max 1 2", "show"]))
        self.assertEqual([r["result"] for r in out], [9, 4, [2, 3, 4]])
        self.assertEqual(out[0]["line"], 4)

    def test_errors(self):
        t = SegTree([1, 2, 3])
        for bad, msg in [("foo 1", "unknown command"), ("sum 0", "takes 2"),
                         ("sum a b", "non-numeric"), ("sum 0 9", "outside"),
                         ("get 1.5", "integers")]:
            with self.assertRaisesRegex(ValueError, msg):
                list(run_commands(t, [bad]))

    def test_main_json(self):
        import tempfile, os
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as f:
            f.write("set 0 1 2.5\nsum 0 2\n")
        try:
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = main(["1,2,3", f.name, "--json"])
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(buf.getvalue())[0]["result"], 8.0)
            err = io.StringIO()
            with redirect_stderr(err):
                self.assertEqual(main(["", f.name]), 2)
            self.assertIn("at least one", err.getvalue())
        finally:
            os.unlink(f.name)


if __name__ == "__main__":
    unittest.main()
