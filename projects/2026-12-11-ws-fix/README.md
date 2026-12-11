# ws-fix

Detect and fix whitespace hygiene problems in text files. Python 3, standard library only.

Checks:

- `eol`: mixed line endings, or endings other than the preferred one (`--eol LF|CRLF|CR`, default `LF`)
- `trailing`: trailing spaces/tabs at end of line
- `final`: missing newline at end of file, or extra blank lines at EOF
- `bom`: UTF-8 byte order mark
- `indent`: tabs in indentation when `--indent spaces` (default), or space runs of at least `--tab-width` when `--indent tabs`. Tabs inside a line are left alone.

Default mode only reports. `--fix` rewrites files in place. Binary files (NUL byte in the first 8 KiB) are skipped. Non-UTF-8 bytes pass through unchanged (surrogateescape). Fixing is idempotent.

## Usage

```
python ws_fix.py [--fix] [--eol LF|CRLF|CR] [--indent spaces|tabs|any] [--tab-width N]
                 [--only CHECKS] [--skip CHECKS] [--ext py,md] [--json] PATH...
```

Directories are walked recursively (skips dot-dirs, `node_modules`, `__pycache__`). `--ext` filters by extension when walking.

Exit codes: `0` clean (or everything fixed), `1` issues found in check mode, `2` usage/IO error.

## Example (real output)

Demo files: `app.py` = BOM + `def f():\r\n\treturn 1   \r\n\n\n`, `notes.md` = `title\nno newline`.

```
$ python ws_fix.py wsdemo
wsdemo\app.py:1: [bom] UTF-8 BOM present
wsdemo\app.py: [eol] mixed line endings (CRLF=2, LF=2)
wsdemo\app.py:2: [trailing] 3 trailing whitespace char(s)
wsdemo\app.py:2: [indent] tab in indentation
wsdemo\app.py:3: [final] 2 extra blank line(s) at end of file
wsdemo\notes.md:2: [final] no newline at end of file
6 issue(s) found in 2 file(s)
exit=1

$ python ws_fix.py --fix wsdemo
...
6 issue(s) fixed in 2 file(s)
exit=0

$ python ws_fix.py wsdemo
0 issue(s) found in 0 file(s)
exit=0

$ od -c wsdemo/app.py
0000000   d   e   f       f   (   )   :  \n                   r   e   t
0000020   u   r   n       1  \n
```

Useful in CI: `python ws_fix.py --ext py,js,md src/` fails the build on whitespace drift. `--json` gives machine-readable output.

## Tests

```
python -m unittest
```

23 tests: line splitting, each check and its fix, EOL conversion both ways, BOM keep/strip, tabs/spaces conversion, blank-only/empty/non-UTF-8 files, idempotence, CLI exit codes, dir walk with `--ext` and binary skip.
