import io
import json
import unittest
from fractions import Fraction

from contfrac import (best_approx, convergents, evaluate, expand, parse_number,
                      pell, run, sqrt_cf)


def brute_best(x, max_den):
    best = None
    for q in range(1, max_den + 1):
        for p in (x * q).__floor__(), (x * q).__ceil__():
            f = Fraction(p, q)
            if best is None or abs(f - x) < abs(best - x):
                best = f
    return best


class TestCore(unittest.TestCase):
    def test_expand_basic(self):
        self.assertEqual(expand(Fraction(415, 93)), [4, 2, 6, 7])
        self.assertEqual(expand(Fraction(355, 113)), [3, 7, 16])
        self.assertEqual(expand(Fraction(5)), [5])

    def test_expand_negative(self):
        self.assertEqual(expand(Fraction(-7, 3)), [-3, 1, 2])
        self.assertEqual(evaluate([-3, 1, 2]), Fraction(-7, 3))

    def test_roundtrip(self):
        for f in [Fraction(1, 7), Fraction(1000003, 999), Fraction(-22, 7),
                  parse_number("3.14159265358979")]:
            self.assertEqual(evaluate(expand(f)), f)

    def test_evaluate_rejects_bad_terms(self):
        with self.assertRaises(ValueError):
            evaluate([1, 0])
        with self.assertRaises(ValueError):
            evaluate([])

    def test_convergents_pi(self):
        cs = list(convergents([3, 7, 15, 1, 292]))
        self.assertEqual(cs, [Fraction(3), Fraction(22, 7), Fraction(333, 106),
                              Fraction(355, 113), Fraction(103993, 33102)])

    def test_best_approx_pi(self):
        pi = parse_number("3.14159265358979")
        self.assertEqual(best_approx(pi, 1000), Fraction(355, 113))
        self.assertEqual(best_approx(pi, 10), Fraction(22, 7))
        self.assertEqual(best_approx(pi, 1), Fraction(3))

    def test_best_approx_matches_brute_force(self):
        for x in [Fraction(31415, 10000), Fraction(2718281, 1000000),
                  Fraction(-13, 37), Fraction(577, 408), Fraction(1, 3)]:
            for n in (1, 2, 5, 17, 60):
                got = best_approx(x, n)
                self.assertLessEqual(got.denominator, n)
                self.assertEqual(abs(got - x), abs(brute_best(x, n) - x), (x, n))

    def test_sqrt_cf(self):
        self.assertEqual(sqrt_cf(2), (1, [2]))
        self.assertEqual(sqrt_cf(23), (4, [1, 3, 1, 8]))
        self.assertEqual(sqrt_cf(13), (3, [1, 1, 1, 1, 6]))
        self.assertEqual(sqrt_cf(49), (7, []))
        with self.assertRaises(ValueError):
            sqrt_cf(-1)

    def test_pell(self):
        self.assertEqual(pell(2), (3, 2))
        self.assertEqual(pell(13), (649, 180))
        self.assertEqual(pell(61), (1766319049, 226153980))
        self.assertIsNone(pell(16))

    def test_pell_minimal_small_n(self):
        for n in range(2, 30):
            sol = pell(n)
            if sol is None:
                continue
            x, y = sol
            for yy in range(1, y):  # nothing smaller works
                xx2 = 1 + n * yy * yy
                self.assertNotEqual(int(xx2 ** 0.5 + 0.5) ** 2, xx2, (n, yy))


class TestCli(unittest.TestCase):
    def cli(self, *argv):
        buf = io.StringIO()
        code = run(list(argv), out=buf)
        return code, buf.getvalue()

    def test_expand_json(self):
        code, out = self.cli("--json", "expand", "0.75")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), {"value": "3/4", "terms": [0, 1, 3]})

    def test_sqrt_square_exit1(self):
        code, out = self.cli("sqrt", "36")
        self.assertEqual(code, 1)
        self.assertIn("perfect square", out)

    def test_pell_exit_codes(self):
        self.assertEqual(self.cli("pell", "7")[0], 0)
        self.assertEqual(self.cli("pell", "9")[0], 1)

    def test_bad_number_exit2(self):
        import contextlib
        with contextlib.redirect_stderr(io.StringIO()):
            code, _ = self.cli("expand", "abc")
        self.assertEqual(code, 2)


if __name__ == "__main__":
    unittest.main()
