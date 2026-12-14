# glob-match

Glob-to-regex compiler and path matcher, written from scratch in Node.js (standard library only).
Use it to check which files a `.gitignore`, CI `paths:` filter, or build include list will select — or import it as a library.

## Syntax

| Pattern | Meaning |
|---|---|
| `*` | any run of characters except `/` |
| `?` | exactly one character except `/` |
| `**` | zero or more whole path segments (`a/**/b`, `**/x`, `build/**`); inside a segment it acts like `*` |
| `[abc]`, `[a-z]` | character class / range |
| `[!a-z]`, `[^a-z]` | negated class (never matches `/`) |
| `{a,b}` | alternation, nestable: `{src,lib/{x,y}}` |
| `{1..3}`, `{08..10}` | numeric range, zero-padding kept |
| `\x` | literal `x` |
| `!pat` | negation; in a list, re-includes / excludes gitignore-style (last match wins) |

Rules: wildcards do not match a leading `.` unless `--dot`. `{abc}` with no comma is literal (like bash). An unclosed `[` is literal. Backslash paths (`src\a.js`) and a leading `./` are normalized.

## How it works

1. **Brace expansion** first turns `*.{js,ts}` into `*.js` and `*.ts` (recursively, so nesting and multiple groups multiply out; capped at 10,000 results).
2. Each expanded pattern is split on `/` into segments (ignoring `/` inside escapes and classes).
3. Each segment compiles to a regex fragment: `*` to `[^/]*`, `?` to `[^/]`, classes to `[...]`, everything else escaped. A `(?!\.)` guard is added in front of segments that start with a wildcard, so `*` skips dotfiles.
4. A whole `**` segment becomes `(?:seg/)*` in the middle or at the start, or `(?:seg(?:/seg)*)?` at the end.
5. The alternatives are joined with `|` and anchored: `^(?:...)$`.

## Usage

```
node glob-match.js [options] <pattern>... [-- path...]
```

Paths come after `--`, or from stdin (one per line), or from `--walk DIR`.
Options: `--regex`, `--expand`, `--walk DIR` (skips `.git`, `node_modules`), `--dot`, `--nocase`, `--basename` (patterns without `/` match at any depth), `--invert`, `--json`.
Exit codes: `0` at least one path selected, `1` none selected, `2` usage or pattern error.

### Examples (real output)

Patterns are applied in order; later `!` patterns exclude:

```
$ node glob-match.js 'src/**/*.{js,ts}' '!**/*.test.*' -- src/app.ts src/app.test.ts src/util/str.js lib/x.js .cache/src/a.js
src/app.ts
src/util/str.js
```

Show the compiled regex:

```
$ node glob-match.js --regex 'src/**/*.js' 'file[!0-9].txt'
src/**/*.js	/^src\/(?:(?!\.)[^/]*\/)*(?!\.)[^/]*\.js$/
file[!0-9].txt	/^file(?!\/)[^0-9]\.txt$/
```

Brace expansion:

```
$ node glob-match.js --expand 'log-{2024..2026}-{a,b}.txt'
log-{2024..2026}-{a,b}.txt	log-2024-a.txt log-2024-b.txt log-2025-a.txt log-2025-b.txt log-2026-a.txt log-2026-b.txt
```

Paths from stdin, case-insensitive, gitignore-style basename matching:

```
$ printf 'README.md\ndocs/guide.MD\nsrc/a.js\n' | node glob-match.js --nocase --basename '*.md'
README.md
docs/guide.MD
```

Walk a directory:

```
$ node glob-match.js --walk . '*.js' '!*.test.js'
glob-match.js
```

JSON output and errors:

```
$ node glob-match.js --json '*.py' -- a.py b.js
{
  "patterns": [
    "*.py"
  ],
  "total": 2,
  "selected": 1,
  "paths": [
    "a.py"
  ]
}
$ node glob-match.js 'a{b,c' -- x
glob-match: unclosed '{' at position 1
$ echo $?
2
```

### Library

```js
const { isMatch, compile, matchList, expandBraces } = require('./glob-match.js');
isMatch('src/x/a.js', 'src/**/*.js');                 // true
compile('*.{c,h}').regex;                              // /^(?:(?!\.)[^/]*\.c|(?!\.)[^/]*\.h)$/
matchList('a.test.js', ['**/*.js', '!**/*.test.js']); // false
expandBraces('v{1..3}');                               // ['v1', 'v2', 'v3']
```

## Tests

```
node --test
```

13 tests (single-segment wildcards, globstar, dotfiles, classes, braces, escapes, negation lists, errors, CLI with stdin/JSON/`--walk` on a temp directory tree). All pass.
