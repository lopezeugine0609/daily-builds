# lin-solve

Exact solver for systems of linear equations. You type the equations the way you would write them. It runs Gauss-Jordan elimination over BigInt rationals, so the results have no floating-point error. The solver then reports one of three outcomes:

- **unique**: one exact solution, e.g. `x = 1/3`
- **infinite**: a parametric solution in terms of the free variables
- **inconsistent**: the equations contradict each other

Uses only Node's standard library. Needs Node 18+.

## Equation syntax

- Terms may appear on both sides: `2x + 3 = y - 0.5x + 1/2`
- Coefficients can be integers, decimals (`0.5`, `.25`) or fractions (`3/4`). A `*` is optional: `2x`, `2*x`, `3/4c`, `1/3*b`.
- Variable names are identifiers: `x`, `b_1`, `price`.
- Separate equations with `;` or newlines. `#` starts a comment.
- Missing operators are rejected rather than guessed. For example, `2x 3y` fails because it is not read as `2*x3y`.

## Usage

```
node lin-solve.js [options] "<eq>; <eq>; ..."
  -f, --file <path>    read equations from file
  -                    read from stdin
  --decimal [N]        also show decimal values (N places, default 6)
  --vars a,b,c         variable order (default: alphabetical)
  --json               JSON output
```

Exit codes: `0` unique, `2` infinitely many, `3` inconsistent, `4` parse/usage error.

## Examples (real output)

```
$ node lin-solve.js "2x + 3y = 7; x - y = 1"
2 equation(s), 2 unknown(s), rank 2: unique
  x = 2
  y = 1

$ node lin-solve.js "x + y + z = 1; 2x - y + 3z = 0; x + 4y - z = 3" --decimal 4
3 equation(s), 3 unknown(s), rank 3: unique
  x = 1/3  (~0.3333)
  y = 2/3  (~0.6667)
  z = 0

$ node lin-solve.js "0.5a + 1/3*b = 1; a - b = 2"
2 equation(s), 2 unknown(s), rank 2: unique
  a = 2
  b = 0

$ node lin-solve.js "x + y + z = 6; x - y = 0"        # exit 2
2 equation(s), 3 unknown(s), rank 2: infinite
  free: z
  x = 3 - 1/2*z
  y = 3 - 1/2*z

$ node lin-solve.js "x + y = 1; 2x + 2y = 3"          # exit 3
2 equation(s), 2 unknown(s), rank 1: inconsistent
  equations contradict each other (reduces to 0 = nonzero)

$ node lin-solve.js "2x 3y = 1"                       # exit 4
lin-solve: cannot parse near "x 3" (missing operator?) in "2x 3y = 1"

$ node lin-solve.js -f system.txt --decimal 3
2 equation(s), 2 unknown(s), rank 2: unique
  a = 3/5  (~0.6)
  b = -2/5  (~-0.4)
```

JSON:

```
$ node lin-solve.js "x + y + z = 6; x - y = 0" --json
{
  "status": "infinite",
  "equations": 2,
  "vars": [
    "x",
    "y",
    "z"
  ],
  "rank": 2,
  "free": [
    "z"
  ],
  "solution": {
    "x": "3 - 1/2*z",
    "y": "3 - 1/2*z",
    "z": "z"
  }
}
```

## How it works

1. **Parse.** Each equation becomes a map `variable -> coefficient`, where the empty key holds the constant. All right-hand-side terms move to the left with their sign flipped. The result has the form `sum(c_i * x_i) + k = 0`.
2. **Build the augmented matrix** `[A | -k]` from these maps.
3. **Gauss-Jordan elimination.** Work through the columns from left to right. For each column, find the first row at or below the current row with a non-zero entry and swap it up. Divide that row by its pivot, then eliminate the column from every other row. With exact rationals, any non-zero pivot is safe, so partial pivoting for numeric stability is not needed.
4. **Classify.** A row of the form `0 ... 0 | c` with `c != 0` means the system is inconsistent. Otherwise, the columns without a pivot are the free variables. If there are none, the solution is unique. If there are some, each pivot variable equals `rhs - sum(coeff * free)`.

The `Q` rational class keeps fractions reduced, using a gcd, and keeps the denominator positive. Decimal output rounds half away from zero.

## Tests

```
node --test
```

11 tests cover rational arithmetic, parsing and parse errors, unique 2x2 and 3x3 systems, pivoting, inconsistent, infinite, redundant and overdetermined systems, variable ordering, and CLI exit codes, file input, decimals and JSON.
