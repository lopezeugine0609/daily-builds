# bracket-check

Finds unbalanced `()`, `[]`, `{}` in source files and reports exact `line:col`.
A small per-language lexer skips brackets inside strings and comments, so `"(("` or `// )` do not cause false alarms.

Node.js, standard library only.

## Features

- Error kinds: `unexpected-closer`, `mismatch` (with opener position and expected closer), `unclosed`, `unterminated-string`, `unterminated-comment`.
- Language families, auto-detected from file extension:
  - `c`: `//`, `/* */`, `"`, `'`, and JS template literals with `${ ... }` interpolation (nested templates too). Used for .js/.ts/.c/.java/.go/.rs/.json etc.
  - `py`: `#` comments, `'''`/`"""` triple-quoted strings, `'`, `"`.
  - `sh`: `#` comments, `'`, `"` (.sh/.rb/.yml/.toml...).
  - `plain`: count every bracket (unknown extensions).
- `--lang` overrides detection; stdin defaults to `c`.
- `--json` output, `-q` hides `ok` lines.
- Exit codes: `0` balanced, `1` problems found, `2` usage or IO error.

## Usage

```
node bracket-check.js [--lang c|py|sh|plain] [--json] [-q] [file ...]
```

Real output (example files in `examples/`):

```
$ node bracket-check.js examples/bad.js examples/good.py
examples/bad.js:3:23: mismatch: ')' closes '[' from 3:10, expected ']'
examples/bad.js:5:4: unclosed: '(' never closed
examples/bad.js:5:7: unclosed: '{' never closed
examples/good.py: ok
[exit 1]

$ node bracket-check.js bracket-check.js
bracket-check.js: ok
[exit 0]

$ echo "f(a[1)]" | node bracket-check.js
<stdin>:1:6: mismatch: ')' closes '[' from 1:4, expected ']'
<stdin>:1:7: mismatch: ']' closes '(' from 1:2, expected ')'
[exit 1]

$ node bracket-check.js --json examples/good.py
[
  {
    "file": "examples/good.py",
    "lang": "py",
    "ok": true,
    "errors": []
  }
]
```

Library use:

```js
const { check } = require('./bracket-check.js');
check('x = [1, 2)', 'py');
// { ok: false, errors: [{ type: 'mismatch', line: 1, col: 10, char: ')', expected: ']', openedAt: {...} }], ... }
```

## Limits

Lexer is heuristic: regex literals in JS (`/[(]/`), Rust lifetimes (`'a`), shell heredocs and Python f-string nested braces are not modelled specially. Use `--lang plain` or a different family if one misfires.

## Tests

```
node --test
```

17 tests, all passing.
