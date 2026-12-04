#!/usr/bin/env python
"""Aho-Corasick multi-pattern string search.

Builds a trie of all patterns, adds failure links (longest proper suffix that
is also a trie prefix) via BFS, then scans the text once in O(n + matches).

Usage:
  python aho.py [options] PATTERN [PATTERN ...] [-f FILE]
  python aho.py -p patterns.txt -f text.txt
Exit codes: 0 = matches found, 1 = no matches, 2 = usage/IO error.
"""
import argparse
import json
import sys
from collections import deque


class AhoCorasick:
    def __init__(self, patterns, ignore_case=False):
        self.ignore_case = ignore_case
        self.patterns = []
        # Node arrays: goto edges, failure link, output (pattern ids ending here)
        self.goto = [{}]
        self.fail = [0]
        self.out = [[]]
        seen = set()
        for p in patterns:
            if p == "":
                raise ValueError("empty pattern not allowed")
            if p in seen:
                continue
            seen.add(p)
            self._insert(p)
        self._build()

    def _norm(self, s):
        return s.lower() if self.ignore_case else s

    def _insert(self, pattern):
        pid = len(self.patterns)
        self.patterns.append(pattern)
        node = 0
        for ch in self._norm(pattern):
            nxt = self.goto[node].get(ch)
            if nxt is None:
                nxt = len(self.goto)
                self.goto.append({})
                self.fail.append(0)
                self.out.append([])
                self.goto[node][ch] = nxt
            node = nxt
        self.out[node].append(pid)

    def _build(self):
        """BFS from root; each node's fail = deepest proper suffix in trie.
        Output lists are merged along fail links so every match is reported."""
        q = deque()
        for child in self.goto[0].values():
            self.fail[child] = 0
            q.append(child)
        while q:
            node = q.popleft()
            for ch, child in self.goto[node].items():
                q.append(child)
                f = self.fail[node]
                while f and ch not in self.goto[f]:
                    f = self.fail[f]
                cand = self.goto[f].get(ch, 0)
                self.fail[child] = cand if cand != child else 0
                self.out[child] = self.out[child] + self.out[self.fail[child]]

    @property
    def node_count(self):
        return len(self.goto)

    def _step(self, node, ch):
        while node and ch not in self.goto[node]:
            node = self.fail[node]
        return self.goto[node].get(ch, 0)

    def iter_matches(self, text):
        """Yield (start, end, pattern) for every occurrence, overlaps included,
        in scan order (by end position)."""
        node = 0
        for i, ch in enumerate(self._norm(text)):
            node = self._step(node, ch)
            for pid in self.out[node]:
                p = self.patterns[pid]
                yield (i - len(p) + 1, i + 1, p)

    def find_all(self, text, whole_word=False, longest=False):
        matches = list(self.iter_matches(text))
        if whole_word:
            matches = [m for m in matches if _is_word_bounded(text, m[0], m[1])]
        if longest:
            matches = _leftmost_longest(matches)
        else:
            matches.sort(key=lambda m: (m[0], -(m[1] - m[0])))
        return matches

    def contains_any(self, text):
        return next(self.iter_matches(text), None) is not None


def _is_word_char(c):
    return c.isalnum() or c == "_"


def _is_word_bounded(text, start, end):
    left_ok = start == 0 or not _is_word_char(text[start - 1])
    right_ok = end == len(text) or not _is_word_char(text[end])
    return left_ok and right_ok


def _leftmost_longest(matches):
    """Non-overlapping selection: earliest start wins, ties go to longest."""
    matches = sorted(matches, key=lambda m: (m[0], -(m[1] - m[0])))
    chosen, pos = [], 0
    for m in matches:
        if m[0] >= pos:
            chosen.append(m)
            pos = m[1]
    return chosen


def line_col(text, offset):
    line = text.count("\n", 0, offset) + 1
    col = offset - (text.rfind("\n", 0, offset) + 1) + 1
    return line, col


def highlight(text, matches):
    """Wrap non-overlapping matches in [[ ]]."""
    parts, pos = [], 0
    for s, e, _ in _leftmost_longest(matches):
        parts.append(text[pos:s])
        parts.append("[[" + text[s:e] + "]]")
        pos = e
    parts.append(text[pos:])
    return "".join(parts)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Aho-Corasick multi-pattern search")
    ap.add_argument("patterns", nargs="*", help="patterns to search for")
    ap.add_argument("-p", "--pattern-file", help="file with one pattern per line")
    ap.add_argument("-f", "--file", help="text file to search (default: stdin)")
    ap.add_argument("-i", "--ignore-case", action="store_true")
    ap.add_argument("-w", "--whole-word", action="store_true")
    ap.add_argument("-l", "--longest", action="store_true",
                    help="leftmost-longest, non-overlapping matches")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("-c", "--count", action="store_true", help="counts per pattern")
    mode.add_argument("--json", action="store_true")
    mode.add_argument("--highlight", action="store_true", help="print text with [[matches]]")
    mode.add_argument("--stats", action="store_true", help="automaton size info")
    a = ap.parse_args(argv)

    pats = list(a.patterns)
    try:
        if a.pattern_file:
            with open(a.pattern_file, encoding="utf-8") as fh:
                pats += [ln.rstrip("\r\n") for ln in fh if ln.strip()]
        if not pats:
            print("error: no patterns given", file=sys.stderr)
            return 2
        ac = AhoCorasick(pats, ignore_case=a.ignore_case)
        if a.stats:
            print(f"patterns: {len(ac.patterns)}")
            print(f"trie nodes: {ac.node_count}")
            print(f"alphabet: {len({c for g in ac.goto for c in g})}")
            return 0
        if a.file:
            with open(a.file, encoding="utf-8") as fh:
                text = fh.read()
        else:
            text = sys.stdin.read()
    except (OSError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2

    matches = ac.find_all(text, whole_word=a.whole_word, longest=a.longest)
    if a.count:
        counts = {p: 0 for p in ac.patterns}
        for _, _, p in matches:
            counts[p] += 1
        for p, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
            print(f"{n:6d}  {p}")
    elif a.json:
        rows = []
        for s, e, p in matches:
            ln, col = line_col(text, s)
            rows.append({"pattern": p, "start": s, "end": e, "line": ln,
                         "col": col, "text": text[s:e]})
        print(json.dumps({"matches": rows, "total": len(rows)}, indent=2))
    elif a.highlight:
        sys.stdout.write(highlight(text, matches))
    else:
        for s, e, p in matches:
            ln, col = line_col(text, s)
            print(f"{ln}:{col}  {text[s:e]!r}  (pattern {p!r})")
    return 0 if matches else 1


if __name__ == "__main__":
    sys.exit(main())
