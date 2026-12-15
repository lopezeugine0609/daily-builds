# factorize

Integer factorization and number-theory CLI in pure Python (stdlib only).

- **Primality:** Miller-Rabin with the first 13 prime bases. Deterministic for n < 3.3e24, probabilistic above that.
- **Factoring:** trial division by primes < 1000, then Pollard's rho (Brent's variant, batched gcd) on the remaining cofactor. Prime cofactors are detected by Miller-Rabin; perfect squares are split by `isqrt`.
- **Extras:** divisors, divisor count, sigma (sum of divisors), Euler's totient, perfect/squarefree flags, next/previous prime.
- Input forms: `360`, `1_000_003`, `1,024`, `2^61-1`, `2^64+1`.

## How Pollard's rho works

Iterate `x -> x^2 + c (mod n)`. Modulo an unknown prime factor `p`, the sequence repeats after about sqrt(p) steps (birthday paradox). When two values collide mod `p`, `gcd(|x - y|, n)` reveals `p`. Brent's variant compares against saved checkpoints at powers of two, and multiplies 128 differences together before taking one gcd. If a batch overshoots to `gcd = n`, it replays that batch one step at a time. Cost is about O(n^(1/4)) per factor split.

## Usage

```
$ python factorize.py 360 1000000007 600851475143 "2^64+1" "2^61-1"
360 = 2^3 * 3^2 * 5
1000000007 = 1000000007 (prime)
600851475143 = 71 * 839 * 1471 * 6857
18446744073709551617 = 274177 * 67280421310721
2305843009213693951 = 2305843009213693951 (prime)

$ python factorize.py 1000000016000000063 "2^67-1"
1000000016000000063 = 1000000007 * 1000000009
147573952589676412927 = 193707721 * 761838257287

$ python factorize.py --info --divisors 28
28 = 2^2 * 7
  divisors=6 sigma=56 phi=12 [perfect]
  1 2 4 7 14 28

$ python factorize.py --next 1000 --prev 1000
next prime > 1000: 1009
prev prime < 1000: 997

$ python factorize.py --json 84
{
  "results": [
    {
      "n": 84,
      "prime": false,
      "factors": {
        "2": 2,
        "3": 1,
        "7": 1
      },
      "expr": "2^2 * 3 * 7",
      "num_divisors": 12,
      "sigma": 224,
      "totient": 24,
      "perfect": false,
      "squarefree": false
    }
  ]
}

$ python factorize.py --composite-only 91 97; echo "exit=$?"
91 = 7 * 13
97 = 97 (prime)
exit=1
```

Exit codes: `0` ok, `1` an input was prime and `--composite-only` was set, `2` bad input.

Library use:

```python
from factorize import factor, is_prime, divisors, totient, sigma
factor(600851475143)  # {71: 1, 839: 1, 1471: 1, 6857: 1}
```

## Tests

```
python -m unittest -v
```

17 tests. They check primality against a sieve up to 20,000 and against Carmichael numbers and strong pseudoprimes. They check factorization against brute force for 1..5000 and 200 random values below 1e9. They also cover rho on large semiprimes and prime powers, plus divisors/totient/sigma against brute force, and the CLI.
