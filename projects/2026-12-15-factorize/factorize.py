#!/usr/bin/env python
"""factorize: integer factorization and number-theory toolkit (stdlib only).

- is_prime(n): Miller-Rabin with the first 13 prime bases; deterministic for
  n < 3.3e24, probabilistic (very strong) above that.
- factor(n): trial division by small primes, then Pollard's rho (Brent variant)
  for the large cofactor. Returns {prime: exponent}.
- divisors, totient (phi), sigma (sum of divisors), next_prime, prev_prime.

CLI:
  python factorize.py 360 1000000007 600851475143
  python factorize.py --info 360
  python factorize.py --next 1000 --prev 1000
  python factorize.py --json 84
Exit codes: 0 ok, 1 at least one input is prime when --composite-only is set, 2 bad input.
"""
import argparse
import json
import math
import random
import sys

SMALL_PRIMES = [p for p in range(2, 1000) if all(p % d for d in range(2, int(p ** 0.5) + 1))]

# Bases that make Miller-Rabin deterministic for n < 3,317,044,064,679,887,385,961,981.
MR_BASES = (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41)


def is_prime(n):
    """Return True if n is prime (deterministic below ~3.3e24)."""
    if n < 2:
        return False
    for p in SMALL_PRIMES:
        if n % p == 0:
            return n == p
    d, s = n - 1, 0
    while d % 2 == 0:
        d //= 2
        s += 1
    for a in MR_BASES:
        x = pow(a, d, n)
        if x == 1 or x == n - 1:
            continue
        for _ in range(s - 1):
            x = x * x % n
            if x == n - 1:
                break
        else:
            return False
    return True


def _brent(n, rng):
    """Find a non-trivial factor of odd composite n with Pollard-Brent rho."""
    while True:
        y, c, m = rng.randrange(1, n), rng.randrange(1, n), 128
        g = r = q = 1
        x = ys = y
        while g == 1:
            x = y
            for _ in range(r):
                y = (y * y + c) % n
            k = 0
            while k < r and g == 1:
                ys = y
                for _ in range(min(m, r - k)):
                    y = (y * y + c) % n
                    q = q * abs(x - y) % n
                g = math.gcd(q, n)
                k += m
            r *= 2
        if g == n:  # batch overshot: step back one at a time
            g = 1
            while g == 1:
                ys = (ys * ys + c) % n
                g = math.gcd(abs(x - ys), n)
        if g != n:
            return g
        # failure with this (y, c): retry with new random parameters


def factor(n, seed=None):
    """Return prime factorization of n >= 1 as an ordered dict {prime: exp}."""
    if not isinstance(n, int) or n < 1:
        raise ValueError("n must be a positive integer")
    rng = random.Random(seed)
    out = {}
    for p in SMALL_PRIMES:
        if p * p > n:
            break
        while n % p == 0:
            out[p] = out.get(p, 0) + 1
            n //= p
    stack = [n] if n > 1 else []
    while stack:
        m = stack.pop()
        if m == 1:
            continue
        if is_prime(m):
            out[m] = out.get(m, 0) + 1
            continue
        r = math.isqrt(m)
        if r * r == m:  # perfect squares can trap rho; split directly
            stack += [r, r]
            continue
        d = _brent(m, rng)
        stack += [d, m // d]
    return dict(sorted(out.items()))


def divisors(n):
    divs = [1]
    for p, e in factor(n).items():
        divs = [d * p ** k for d in divs for k in range(e + 1)]
    return sorted(divs)


def totient(n):
    result = n
    for p in factor(n):
        result = result // p * (p - 1)
    return result


def sigma(n):
    total = 1
    for p, e in factor(n).items():
        total *= (p ** (e + 1) - 1) // (p - 1)
    return total


def next_prime(n):
    if n < 2:
        return 2
    c = n + 1
    while not is_prime(c):
        c += 1
    return c


def prev_prime(n):
    c = n - 1
    while c >= 2:
        if is_prime(c):
            return c
        c -= 1
    return None


def format_factors(f):
    if not f:
        return "1"
    return " * ".join(str(p) if e == 1 else f"{p}^{e}" for p, e in f.items())


def info(n):
    f = factor(n)
    nd = 1
    for e in f.values():
        nd *= e + 1
    return {
        "n": n,
        "prime": is_prime(n),
        "factors": {str(p): e for p, e in f.items()},
        "expr": format_factors(f),
        "num_divisors": nd,
        "sigma": sigma(n),
        "totient": totient(n),
        "perfect": n > 1 and sigma(n) == 2 * n,
        "squarefree": all(e == 1 for e in f.values()),
    }


def parse_int(s):
    s = s.replace("_", "").replace(",", "")
    if "^" in s:  # allow 2^61-1 style
        base, rest = s.split("^", 1)
        off = 0
        for op in ("-", "+"):
            if op in rest:
                rest, o = rest.split(op, 1)
                off = int(o) * (-1 if op == "-" else 1)
                break
        return int(base) ** int(rest) + off
    return int(s)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Factor integers (Miller-Rabin + Pollard-Brent rho).")
    ap.add_argument("numbers", nargs="*", help="integers; forms like 2^61-1 and 1_000_003 allowed")
    ap.add_argument("--info", action="store_true", help="also show divisor count, sigma, totient, flags")
    ap.add_argument("--divisors", action="store_true", help="list all divisors")
    ap.add_argument("--next", type=str, help="print the smallest prime > N")
    ap.add_argument("--prev", type=str, help="print the largest prime < N")
    ap.add_argument("--json", action="store_true", help="JSON output")
    ap.add_argument("--composite-only", action="store_true", help="exit 1 if any input is prime")
    a = ap.parse_args(argv)
    try:
        nums = [parse_int(x) for x in a.numbers]
        nxt = parse_int(a.next) if a.next else None
        prv = parse_int(a.prev) if a.prev else None
    except ValueError as e:
        print(f"error: bad integer ({e})", file=sys.stderr)
        return 2
    if any(n < 1 for n in nums):
        print("error: numbers must be >= 1", file=sys.stderr)
        return 2
    if not nums and nxt is None and prv is None:
        ap.print_usage(sys.stderr)
        return 2
    results, any_prime = [], False
    for n in nums:
        r = info(n)
        if a.divisors:
            r["divisors"] = divisors(n)
        any_prime |= r["prime"]
        results.append(r)
    extra = {}
    if nxt is not None:
        extra["next_prime"] = next_prime(nxt)
    if prv is not None:
        extra["prev_prime"] = prev_prime(prv)
    if a.json:
        print(json.dumps({"results": results, **extra}, indent=2))
    else:
        for r in results:
            tag = " (prime)" if r["prime"] else ""
            print(f"{r['n']} = {r['expr']}{tag}")
            if a.info:
                flags = [k for k in ("perfect", "squarefree") if r[k]]
                print(f"  divisors={r['num_divisors']} sigma={r['sigma']} phi={r['totient']}"
                      + (f" [{', '.join(flags)}]" if flags else ""))
            if a.divisors:
                print("  " + " ".join(map(str, r["divisors"])))
        if nxt is not None:
            print(f"next prime > {nxt}: {extra['next_prime']}")
        if prv is not None:
            print(f"prev prime < {prv}: {extra['prev_prime']}")
    return 1 if a.composite_only and any_prime else 0


if __name__ == "__main__":
    sys.exit(main())
