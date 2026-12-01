#!/usr/bin/env python
"""contfrac - continued fraction toolkit (standard library only).

Subcommands:
  expand  X            exact continued fraction of a rational (decimal, a/b, int)
  eval    a0 a1 ...    collapse terms [a0; a1, a2, ...] back into a fraction
  approx  X --max-den N  best rational approximation with denominator <= N
  sqrt    N            periodic continued fraction of sqrt(N)
  pell    N            fundamental solution of x^2 - N*y^2 = 1

Exit codes: 0 ok, 1 no result (e.g. sqrt of a perfect square has no period),
2 usage / parse error.
"""
import argparse
import json
import math
import sys
from fractions import Fraction


def parse_number(text):
    """Parse '3.14', '-22/7', '1e-3' or '42' into an exact Fraction."""
    text = text.strip()
    try:
        return Fraction(text)
    except (ValueError, ZeroDivisionError) as exc:
        raise ValueError(f"cannot parse number: {text!r}") from exc


def expand(x, limit=None):
    """Return continued fraction terms of a Fraction (finite, canonical)."""
    x = Fraction(x)
    terms = []
    num, den = x.numerator, x.denominator
    while den:
        q = num // den  # floor division gives the right a0 for negatives
        terms.append(q)
        num, den = den, num - q * den
        if limit is not None and len(terms) >= limit:
            break
    return terms


def evaluate(terms):
    """Collapse [a0; a1, ..., an] into a Fraction."""
    if not terms:
        raise ValueError("need at least one term")
    for t in terms[1:]:
        if t <= 0:
            raise ValueError("terms after a0 must be positive integers")
    value = Fraction(terms[-1])
    for t in reversed(terms[:-1]):
        value = t + 1 / value
    return value


def convergents(terms):
    """Yield successive convergents h_k/k_k as Fractions.

    Recurrence: h_k = a_k*h_{k-1} + h_{k-2}, with h_{-1}=1, h_{-2}=0
                k_k = a_k*k_{k-1} + k_{k-2}, with k_{-1}=0, k_{-2}=1
    """
    h_prev, h = 0, 1
    k_prev, k = 1, 0
    for a in terms:
        h_prev, h = h, a * h + h_prev
        k_prev, k = k, a * k + k_prev
        yield Fraction(h, k)


def best_approx(x, max_den):
    """Best rational approximation p/q of x with 1 <= q <= max_den.

    Walks convergents; when the next one overshoots max_den, also tries the
    largest admissible semiconvergent (h_{k-1}*m + h_{k-2}) and keeps the closer.
    """
    if max_den < 1:
        raise ValueError("max_den must be >= 1")
    x = Fraction(x)
    h_pp, h_p = 0, 1
    k_pp, k_p = 1, 0
    for a in expand(x):
        k = a * k_p + k_pp
        if k > max_den:
            m = (max_den - k_pp) // k_p
            semi = Fraction(m * h_p + h_pp, m * k_p + k_pp)
            conv = Fraction(h_p, k_p)
            return semi if abs(semi - x) < abs(conv - x) else conv
        h_pp, h_p = h_p, a * h_p + h_pp
        k_pp, k_p = k_p, k
    return x  # exact value fits


def sqrt_cf(n):
    """Return (a0, period) for sqrt(n); period is [] when n is a perfect square.

    Uses the integer recurrence m' = d*a - m, d' = (n - m'^2)/d,
    a' = (a0 + m') // d'. The period ends when a == 2*a0.
    """
    if n < 0:
        raise ValueError("n must be non-negative")
    a0 = math.isqrt(n)
    if a0 * a0 == n:
        return a0, []
    m, d, a = 0, 1, a0
    period = []
    while a != 2 * a0:
        m = d * a - m
        d = (n - m * m) // d
        a = (a0 + m) // d
        period.append(a)
    return a0, period


def pell(n):
    """Fundamental (x, y) of x^2 - n*y^2 = 1, or None if n is a square."""
    a0, period = sqrt_cf(n)
    if not period:
        return None
    r = len(period)
    count = r if r % 2 == 0 else 2 * r  # odd period: go round twice
    terms = [a0] + (period * 2)[: count - 1]
    last = None
    for last in convergents(terms):
        pass
    x, y = last.numerator, last.denominator
    assert x * x - n * y * y == 1
    return x, y


def fmt_terms(terms):
    if len(terms) == 1:
        return f"[{terms[0]}]"
    return f"[{terms[0]}; " + ", ".join(map(str, terms[1:])) + "]"


def fmt_frac(f):
    return str(f.numerator) if f.denominator == 1 else f"{f.numerator}/{f.denominator}"


def build_parser():
    p = argparse.ArgumentParser(prog="contfrac", description=__doc__.split("\n")[0])
    p.add_argument("--json", action="store_true", help="machine-readable output")
    sub = p.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("expand", help="continued fraction of a rational")
    e.add_argument("x")
    e.add_argument("--convergents", action="store_true", help="list convergents")
    v = sub.add_parser("eval", help="terms -> fraction")
    v.add_argument("terms", nargs="+", type=int)
    a = sub.add_parser("approx", help="best rational approximation")
    a.add_argument("x")
    a.add_argument("--max-den", type=int, required=True)
    s = sub.add_parser("sqrt", help="periodic CF of sqrt(N)")
    s.add_argument("n", type=int)
    q = sub.add_parser("pell", help="solve x^2 - N*y^2 = 1")
    q.add_argument("n", type=int)
    return p


def run(argv, out=sys.stdout):
    args = build_parser().parse_args(argv)
    try:
        if args.cmd == "expand":
            x = parse_number(args.x)
            terms = expand(x)
            res = {"value": fmt_frac(x), "terms": terms}
            lines = [f"{fmt_frac(x)} = {fmt_terms(terms)}"]
            if args.convergents:
                cs = [fmt_frac(c) for c in convergents(terms)]
                res["convergents"] = cs
                lines += [f"  c{i}: {c}" for i, c in enumerate(cs)]
        elif args.cmd == "eval":
            f = evaluate(args.terms)
            res = {"terms": args.terms, "value": fmt_frac(f), "float": float(f)}
            lines = [f"{fmt_terms(args.terms)} = {fmt_frac(f)} ~ {float(f)!r}"]
        elif args.cmd == "approx":
            x = parse_number(args.x)
            f = best_approx(x, args.max_den)
            err = abs(f - x)
            res = {"value": fmt_frac(f), "error": float(err)}
            lines = [f"{fmt_frac(f)}  (error {float(err):.3e})"]
        elif args.cmd == "sqrt":
            a0, period = sqrt_cf(args.n)
            res = {"n": args.n, "a0": a0, "period": period}
            if not period:
                lines = [f"sqrt({args.n}) = {a0} (perfect square, no period)"]
            else:
                lines = [f"sqrt({args.n}) = [{a0}; ({', '.join(map(str, period))})]",
                         f"period length {len(period)}"]
        else:
            sol = pell(args.n)
            if sol is None:
                res = {"n": args.n, "solution": None}
                lines = [f"{args.n} is a perfect square: only trivial solution"]
            else:
                x, y = sol
                res = {"n": args.n, "x": x, "y": y}
                lines = [f"x = {x}", f"y = {y}",
                         f"check: {x}^2 - {args.n}*{y}^2 = 1"]
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(res) if args.json else "\n".join(lines), file=out)
    if args.cmd in ("sqrt", "pell") and not (res.get("period") or res.get("x")):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:]))
