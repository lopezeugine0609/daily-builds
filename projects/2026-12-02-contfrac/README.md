# contfrac

Continued fraction toolkit in pure Python (standard library only, exact `Fraction` math).

- `expand X` - exact continued fraction of a rational (`3.14`, `-22/7`, `1e-3`, `42`), optional convergents
- `eval a0 a1 ...` - collapse `[a0; a1, a2, ...]` back into a fraction
- `approx X --max-den N` - best rational approximation with denominator <= N (convergents + semiconvergents)
- `sqrt N` - periodic continued fraction of sqrt(N)
- `pell N` - fundamental solution of the Pell equation x^2 - N*y^2 = 1
- `--json` for machine-readable output (put it before the subcommand)

Exit codes: `0` ok, `1` no result (perfect square for `sqrt`/`pell`), `2` parse/usage error.

## How it works

A rational x = a0 + 1/(a1 + 1/(a2 + ...)) is expanded with the Euclidean algorithm: `a = floor(num/den)`, then recurse on the reciprocal of the remainder.
Convergents follow `h_k = a_k*h_(k-1) + h_(k-2)` and `k_k = a_k*k_(k-1) + k_(k-2)`.
They are the best approximations "of the second kind". For a denominator cap, the best approximation is either the last convergent that fits or the largest fitting semiconvergent `(m*h_(k-1) + h_(k-2)) / (m*k_(k-1) + k_(k-2))`; `approx` compares both. Tests check this against brute force.

For sqrt(N) the integer recurrence `m' = d*a - m`, `d' = (N - m'^2)/d`, `a' = floor((a0 + m')/d')` produces the period, which ends at `2*a0`.
The convergent just before the end of the period (or of two periods, if the period is odd) solves Pell's equation.

## Usage (real output)

```
$ python contfrac.py expand 415/93 --convergents
415/93 = [4; 2, 6, 7]
  c0: 4
  c1: 9/2
  c2: 58/13
  c3: 415/93

$ python contfrac.py eval 3 7 15 1
[3; 7, 15, 1] = 355/113 ~ 3.1415929203539825

$ python contfrac.py approx 3.14159265358979 --max-den 1000
355/113  (error 2.668e-07)

$ python contfrac.py approx 2.718281828 --max-den 100
193/71  (error 2.803e-05)

$ python contfrac.py sqrt 23
sqrt(23) = [4; (1, 3, 1, 8)]
period length 4

$ python contfrac.py pell 61
x = 1766319049
y = 226153980
check: 1766319049^2 - 61*226153980^2 = 1

$ python contfrac.py --json pell 13
{"n": 13, "x": 649, "y": 180}

$ python contfrac.py sqrt 49
sqrt(49) = 7 (perfect square, no period)
(exit 1)
```

## Tests

```
python -m unittest -v
```

14 tests: expansion/evaluation round-trips (incl. negatives), pi convergents, best approximation vs brute force, sqrt periods, Pell solutions (incl. minimality for N < 30), CLI JSON and exit codes.
