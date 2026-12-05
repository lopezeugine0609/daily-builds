# changelog-gen

Build a Markdown changelog from [Conventional Commits](https://www.conventionalcommits.org/) and suggest the next semantic version. Node.js, standard library only.

- Parses `type(scope)!: description` headers (case-insensitive type).
- Detects breaking changes from `!` and from `BREAKING CHANGE:` / `BREAKING-CHANGE:` footers in commit bodies (`--git` mode).
- Groups entries into Features, Bug Fixes, Performance and Reverts; `--all` adds Docs, Chores, CI, Tests, etc., plus unknown types as "Other (type)".
- Sorts entries by scope and renders scopes in bold.
- Computes the bump (major > minor > patch > none). Pre-1.0 versions shift down one level, so a breaking change on `0.3.1` gives `0.4.0`.
- Keeps a `v` prefix if present.
- Reads stdin (`git log --oneline` text), a file, or git directly.

## Usage

```
node changelog.js [--git [RANGE] | --file PATH] [--from VERSION] [--title TEXT]
                  [--all] [--hashes] [--json] [--strict]
```

Exit codes: `0` OK. `1` means no conventional commits were found, or `--strict` found non-conventional commits. `2` means a usage or input error.

Notes and the bump summary go to stderr, so stdout stays pure Markdown/JSON.

### Example: from a file (`example-commits.txt`)

```
$ node changelog.js --file example-commits.txt --from 1.4.2 --hashes
## 2.0.0

### BREAKING CHANGES

- **api:** remove legacy /v1 endpoints

### Features

- **api:** remove legacy /v1 endpoints (d4e5f6a)
- **cli:** add --json flag (a1b2c3d)

### Bug Fixes

- **parser:** handle CRLF input (b2c3d4e)

### Performance

- cache compiled regexes (f6a7b8c)
note: 1 non-conventional commit(s) skipped
bump: major (1.4.2 -> 2.0.0)
```

### Example: straight from git (this repo), with all types

```
$ node changelog.js --git HEAD~4..HEAD --from v0.9.0 --all
## v0.9.1

### Features

- **aho-corasick:** multi-pattern string search automaton with CLI
- **bracket-check:** string/comment-aware bracket balance checker
- **contfrac:** continued fraction toolkit with best approximations and Pell solver

### Chores

- untrack incomplete loc-count leftover
bump: minor (v0.9.0 -> v0.9.1)
```

On `0.x`, `feat` bumps the patch version (pre-1.0 rule).

### Example: JSON (truncated)

```
$ node changelog.js --file example-commits.txt --json --from 1.4.2
{
  "bump": "major",
  "from": "1.4.2",
  "next": "2.0.0",
  "commits": [
    {
      "hash": "a1b2c3d",
      "type": "feat",
      "scope": "cli",
      "description": "add --json flag",
      "breaking": false,
      "breakingNote": null
    },
    ...
```

### Example: CI gate

```
$ printf 'feat: a\nwip\n' | node changelog.js --strict >/dev/null; echo "exit=$?"
note: 1 non-conventional commit(s) skipped
exit=1
```

Pipe from git: `git log --oneline v1.2.0..HEAD | node changelog.js --from v1.2.0`. Use `--git` instead to also read commit bodies for `BREAKING CHANGE:` footers.

## Tests

```
node --test
```

The suite runs 10 tests covering header parsing, footers, both input formats, bump rules, pre-1.0 versioning, rendering, the CLI exit codes, JSON output and a live `--git` read. All 10 pass.
