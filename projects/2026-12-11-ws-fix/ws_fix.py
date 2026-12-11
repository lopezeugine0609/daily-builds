#!/usr/bin/env python
"""ws-fix: detect and fix whitespace hygiene problems in text files.

Checks:
  eol       mixed or non-preferred line endings (LF / CRLF / CR)
  trailing  trailing spaces or tabs at end of line
  final     missing final newline (or extra blank lines at EOF)
  bom       UTF-8 byte order mark
  indent    lines indented with tabs when spaces are preferred (or vice versa)

Default mode is report-only (exit 1 if issues). --fix rewrites files in place.
Binary files (NUL byte in first 8 KiB) are skipped.
"""
import argparse
import json
import os
import re
import sys

BOM = b"\xef\xbb\xbf"
EOL_NAMES = {"\n": "LF", "\r\n": "CRLF", "\r": "CR"}
EOL_VALUES = {v: k for k, v in EOL_NAMES.items()}
ALL_CHECKS = ("eol", "trailing", "final", "bom", "indent")
_LINE_RE = re.compile(r"([^\r\n]*)(\r\n|\n|\r|$)")


def split_lines(text):
    """Split text into (content, eol) pairs; last eol may be ''."""
    out = []
    for m in _LINE_RE.finditer(text):
        content, eol = m.group(1), m.group(2)
        if not content and not eol:
            break
        out.append((content, eol))
    return out


def is_binary(data):
    return b"\x00" in data[:8192]


def analyze(data, eol="LF", indent="spaces", tab_width=4, checks=ALL_CHECKS):
    """Return (issues, fixed_bytes). issues: list of dicts {check, line, msg}."""
    issues = []
    has_bom = data.startswith(BOM)
    body = data[len(BOM):] if has_bom else data
    text = body.decode("utf-8", errors="surrogateescape")
    lines = split_lines(text)
    want_eol = EOL_VALUES[eol]

    if "bom" in checks and has_bom:
        issues.append({"check": "bom", "line": 1, "msg": "UTF-8 BOM present"})

    counts = {}
    for _, e in lines:
        if e:
            counts[EOL_NAMES[e]] = counts.get(EOL_NAMES[e], 0) + 1
    if "eol" in checks:
        if len(counts) > 1:
            summary = ", ".join(f"{k}={v}" for k, v in sorted(counts.items()))
            issues.append({"check": "eol", "line": 0, "msg": f"mixed line endings ({summary})"})
        elif counts and eol not in counts:
            only = next(iter(counts))
            issues.append({"check": "eol", "line": 0, "msg": f"line endings are {only}, expected {eol}"})

    new_lines = []
    for i, (content, e) in enumerate(lines, 1):
        new = content
        if "trailing" in checks:
            stripped = new.rstrip(" \t")
            if stripped != new:
                n = len(new) - len(stripped)
                issues.append({"check": "trailing", "line": i, "msg": f"{n} trailing whitespace char(s)"})
                new = stripped
        if "indent" in checks:
            lead = re.match(r"[ \t]*", new).group(0)
            rest = new[len(lead):]
            if indent == "spaces" and "\t" in lead:
                issues.append({"check": "indent", "line": i, "msg": "tab in indentation"})
                new = lead.expandtabs(tab_width) + rest
            elif indent == "tabs" and lead.startswith(" ") and rest:
                col = len(lead.expandtabs(tab_width))
                if col >= tab_width:
                    issues.append({"check": "indent", "line": i, "msg": "spaces in indentation"})
                    new = "\t" * (col // tab_width) + " " * (col % tab_width) + rest
        if "eol" in checks and e:
            e = want_eol
        new_lines.append((new, e))

    if "final" in checks and new_lines:
        # count blank lines at EOF (only meaningful when file ends in newline)
        last_content, last_eol = new_lines[-1]
        if last_content and not last_eol:
            issues.append({"check": "final", "line": len(new_lines), "msg": "no newline at end of file"})
            new_lines[-1] = (last_content, want_eol if "eol" in checks else _dominant(counts, want_eol))
        else:
            extra = 0
            while len(new_lines) > 1 and new_lines[-1][0] == "":
                new_lines.pop()
                extra += 1
            if extra:
                issues.append({"check": "final", "line": len(new_lines) + 1,
                               "msg": f"{extra} extra blank line(s) at end of file"})
            # whitespace-only file collapses to empty
            if len(new_lines) == 1 and new_lines[0][0] == "":
                if new_lines[0][1]:
                    issues.append({"check": "final", "line": 1, "msg": "file contains only blank lines"})
                new_lines = []

    out = "".join(c + e for c, e in new_lines).encode("utf-8", errors="surrogateescape")
    if has_bom and "bom" not in checks:
        out = BOM + out
    return issues, out


def _dominant(counts, default):
    if not counts:
        return default
    return EOL_VALUES[max(counts, key=counts.get)]


def iter_files(paths, exts):
    for p in paths:
        if os.path.isdir(p):
            for root, dirs, files in os.walk(p):
                dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d not in ("node_modules", "__pycache__"))
                for f in sorted(files):
                    if not exts or os.path.splitext(f)[1].lstrip(".") in exts:
                        yield os.path.join(root, f)
        else:
            yield p


def main(argv=None):
    ap = argparse.ArgumentParser(prog="ws-fix", description="Detect/fix whitespace problems in text files.")
    ap.add_argument("paths", nargs="+", help="files or directories")
    ap.add_argument("--fix", action="store_true", help="rewrite files in place")
    ap.add_argument("--eol", choices=["LF", "CRLF", "CR"], default="LF", help="preferred line ending (default LF)")
    ap.add_argument("--indent", choices=["spaces", "tabs", "any"], default="spaces")
    ap.add_argument("--tab-width", type=int, default=4)
    ap.add_argument("--only", help="comma list of checks: " + ",".join(ALL_CHECKS))
    ap.add_argument("--skip", help="comma list of checks to skip")
    ap.add_argument("--ext", help="when walking dirs, only these extensions (comma list, e.g. py,md)")
    ap.add_argument("--json", action="store_true", help="JSON output")
    a = ap.parse_args(argv)

    checks = set(ALL_CHECKS)
    if a.only:
        checks = {c.strip() for c in a.only.split(",")}
    if a.skip:
        checks -= {c.strip() for c in a.skip.split(",")}
    if a.indent == "any":
        checks.discard("indent")
    bad = checks - set(ALL_CHECKS)
    if bad:
        print(f"ws-fix: unknown check(s): {', '.join(sorted(bad))}", file=sys.stderr)
        return 2
    exts = {e.strip().lstrip(".") for e in a.ext.split(",")} if a.ext else None

    report, total, errors = [], 0, 0
    for path in iter_files(a.paths, exts):
        try:
            with open(path, "rb") as fh:
                data = fh.read()
        except OSError as e:
            print(f"ws-fix: {path}: {e.strerror}", file=sys.stderr)
            errors += 1
            continue
        if is_binary(data):
            continue
        issues, fixed = analyze(data, a.eol, a.indent, a.tab_width, checks)
        if not issues:
            continue
        total += len(issues)
        changed = fixed != data
        if a.fix and changed:
            with open(path, "wb") as fh:
                fh.write(fixed)
        report.append({"file": path, "issues": issues, "fixed": bool(a.fix and changed)})

    if a.json:
        print(json.dumps({"files": report, "total": total, "fixed": a.fix}, indent=2))
    else:
        for r in report:
            for it in r["issues"]:
                loc = f"{r['file']}:{it['line']}" if it["line"] else r["file"]
                print(f"{loc}: [{it['check']}] {it['msg']}")
        verb = "fixed" if a.fix else "found"
        print(f"{total} issue(s) {verb} in {len(report)} file(s)")
    if errors:
        return 2
    return 1 if total and not a.fix else 0


if __name__ == "__main__":
    sys.exit(main())
