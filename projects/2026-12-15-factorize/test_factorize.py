import io
import json
import random
import unittest
from contextlib import redirect_stdout, redirect_stderr

import factorize as fz


def brute_factor(n):
    out, d = {}, 2
    while d * d <= n:
        while n % d == 0:
            out[d] = out.get(d, 0) + 1
            n //= d
        d += 1
    if n > 1:
        out[n] = out.get(n, 0) + 1
    return out


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = fz.main(list(args))
    return code, out.getvalue(), err.getvalue()


class TestPrimality(unittest.TestCase):
    def test_matches_sieve(self):
        limit = 20000
        sieve = [True] * limit
        sieve[0] = sieve[1] = False
        for i in range(2, int(limit ** 0.5) + 1):
            if sieve[i]:
                sieve[i * i::i] = [False] * len(sieve[i * i::i])
        for n in range(limit):
            self.assertEqual(fz.is_prime(n), sieve[n], n)

    def test_known_large(self):
        self.assertTrue(fz.is_prime(2 ** 61 - 1))
        self.assertTrue(fz.is_prime(1_000_000_007))
        self.assertFalse(fz.is_prime(2 ** 61 + 1))
        # Carmichael numbers and strong pseudoprimes to base 2
        for n in (561, 41041, 825265, 3215031751, 3825123056546413051):
            self.assertFalse(fz.is_prime(n), n)


class TestFactor(unittest.TestCase):
    def test_small_vs_brute(self):
        for n in range(1, 5000):
            self.assertEqual(fz.factor(n), brute_factor(n), n)

    def test_random_vs_brute(self):
        rng = random.Random(7)
        for _ in range(200):
            n = rng.randrange(1, 10 ** 9)
            self.assertEqual(fz.factor(n), brute_factor(n), n)

    def test_semiprimes_rho(self):
        p, q = 1_000_000_007, 998_244_353
        self.assertEqual(fz.factor(p * q), {q: 1, p: 1})
        self.assertEqual(fz.factor(p * p * q), {q: 1, p: 2})
        self.assertEqual(fz.factor(p ** 3), {p: 3})

    def test_project_euler_3(self):
        self.assertEqual(fz.factor(600851475143), {71: 1, 839: 1, 1471: 1, 6857: 1})

    def test_product_roundtrip(self):
        n = 2 ** 64 + 1  # 274177 * 67280421310721
        f = fz.factor(n)
        self.assertEqual(f, {274177: 1, 67280421310721: 1})
        prod = 1
        for p, e in f.items():
            prod *= p ** e
        self.assertEqual(prod, n)

    def test_bad_input(self):
        for bad in (0, -5, 2.5):
            with self.assertRaises(ValueError):
                fz.factor(bad)


class TestArithmetic(unittest.TestCase):
    def test_divisors(self):
        self.assertEqual(fz.divisors(1), [1])
        self.assertEqual(fz.divisors(28), [1, 2, 4, 7, 14, 28])
        for n in range(1, 300):
            self.assertEqual(fz.divisors(n), [d for d in range(1, n + 1) if n % d == 0])

    def test_totient_sigma(self):
        import math
        for n in range(1, 300):
            self.assertEqual(fz.totient(n), sum(1 for k in range(1, n + 1) if math.gcd(k, n) == 1))
            self.assertEqual(fz.sigma(n), sum(fz.divisors(n)))

    def test_next_prev(self):
        self.assertEqual(fz.next_prime(0), 2)
        self.assertEqual(fz.next_prime(2), 3)
        self.assertEqual(fz.next_prime(1000), 1009)
        self.assertEqual(fz.prev_prime(1000), 997)
        self.assertIsNone(fz.prev_prime(2))
        self.assertEqual(fz.prev_prime(3), 2)

    def test_info_flags(self):
        i = fz.info(28)
        self.assertTrue(i["perfect"])
        self.assertFalse(i["squarefree"])
        self.assertEqual(i["expr"], "2^2 * 7")
        self.assertEqual(fz.info(1)["expr"], "1")

    def test_parse_int(self):
        self.assertEqual(fz.parse_int("2^61-1"), 2 ** 61 - 1)
        self.assertEqual(fz.parse_int("2^64+1"), 2 ** 64 + 1)
        self.assertEqual(fz.parse_int("1_000_003"), 1000003)
        self.assertEqual(fz.parse_int("1,024"), 1024)


class TestCLI(unittest.TestCase):
    def test_basic(self):
        code, out, _ = run("360", "97")
        self.assertEqual(code, 0)
        self.assertEqual(out, "360 = 2^3 * 3^2 * 5\n97 = 97 (prime)\n")

    def test_json(self):
        code, out, _ = run("--json", "12", "--next", "12")
        data = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual(data["results"][0]["factors"], {"2": 2, "3": 1})
        self.assertEqual(data["next_prime"], 13)

    def test_composite_only(self):
        self.assertEqual(run("--composite-only", "10", "11")[0], 1)
        self.assertEqual(run("--composite-only", "10", "12")[0], 0)

    def test_errors(self):
        self.assertEqual(run("abc")[0], 2)
        self.assertEqual(run("0")[0], 2)
        self.assertEqual(run()[0], 2)


if __name__ == "__main__":
    unittest.main()
