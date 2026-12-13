#!/usr/bin/env python
"""Lazy segment tree: range add, range assign, range sum/min/max queries.

Each node stores (sum, min, max) of its segment plus two pending tags:
`assign` (overwrite every element, or None) and `add` (delta). An assign
tag clears any pending add below it; an add on top of an assign just shifts
the assigned value. Tags are pushed to children only when a query or update
needs to descend, so every operation is O(log n).

CLI reads one command per line from a file or stdin:
    add L R V      add V to a[L..R]       (inclusive, 0-based)
    set L R V      assign V to a[L..R]
    sum L R | min L R | max L R           print the aggregate
    get I                                 print a[I]
    show                                  print whole array
Blank lines and lines starting with # are ignored.
"""
import argparse
import json
import sys


class SegTree:
    def __init__(self, values):
        if not values:
            raise ValueError("segment tree needs at least one value")
        self.n = len(values)
        size = 4 * self.n
        self.sum = [0] * size
        self.mn = [0] * size
        self.mx = [0] * size
        self.add_tag = [0] * size
        self.set_tag = [None] * size
        self._build(1, 0, self.n - 1, list(values))

    def _build(self, node, lo, hi, vals):
        if lo == hi:
            v = vals[lo]
            self.sum[node] = self.mn[node] = self.mx[node] = v
            return
        mid = (lo + hi) // 2
        self._build(2 * node, lo, mid, vals)
        self._build(2 * node + 1, mid + 1, hi, vals)
        self._pull(node)

    def _pull(self, node):
        l, r = 2 * node, 2 * node + 1
        self.sum[node] = self.sum[l] + self.sum[r]
        self.mn[node] = min(self.mn[l], self.mn[r])
        self.mx[node] = max(self.mx[l], self.mx[r])

    def _apply_set(self, node, lo, hi, v):
        self.sum[node] = v * (hi - lo + 1)
        self.mn[node] = self.mx[node] = v
        self.set_tag[node] = v
        self.add_tag[node] = 0

    def _apply_add(self, node, lo, hi, v):
        self.sum[node] += v * (hi - lo + 1)
        self.mn[node] += v
        self.mx[node] += v
        if self.set_tag[node] is not None:
            self.set_tag[node] += v
        else:
            self.add_tag[node] += v

    def _push(self, node, lo, hi):
        mid = (lo + hi) // 2
        for child, clo, chi in ((2 * node, lo, mid), (2 * node + 1, mid + 1, hi)):
            if self.set_tag[node] is not None:
                self._apply_set(child, clo, chi, self.set_tag[node])
            if self.add_tag[node]:
                self._apply_add(child, clo, chi, self.add_tag[node])
        self.set_tag[node] = None
        self.add_tag[node] = 0

    def _check(self, l, r):
        if not (0 <= l <= r < self.n):
            raise IndexError(f"range [{l}, {r}] outside [0, {self.n - 1}]")

    def _update(self, node, lo, hi, l, r, v, is_set):
        if r < lo or hi < l:
            return
        if l <= lo and hi <= r:
            (self._apply_set if is_set else self._apply_add)(node, lo, hi, v)
            return
        self._push(node, lo, hi)
        mid = (lo + hi) // 2
        self._update(2 * node, lo, mid, l, r, v, is_set)
        self._update(2 * node + 1, mid + 1, hi, l, r, v, is_set)
        self._pull(node)

    def _query(self, node, lo, hi, l, r):
        if l <= lo and hi <= r:
            return self.sum[node], self.mn[node], self.mx[node]
        self._push(node, lo, hi)
        mid = (lo + hi) // 2
        if r <= mid:
            return self._query(2 * node, lo, mid, l, r)
        if l > mid:
            return self._query(2 * node + 1, mid + 1, hi, l, r)
        a = self._query(2 * node, lo, mid, l, r)
        b = self._query(2 * node + 1, mid + 1, hi, l, r)
        return a[0] + b[0], min(a[1], b[1]), max(a[2], b[2])

    # public API
    def range_add(self, l, r, v):
        self._check(l, r)
        self._update(1, 0, self.n - 1, l, r, v, False)

    def range_set(self, l, r, v):
        self._check(l, r)
        self._update(1, 0, self.n - 1, l, r, v, True)

    def query(self, l, r):
        """Return (sum, min, max) over a[l..r]."""
        self._check(l, r)
        return self._query(1, 0, self.n - 1, l, r)

    def range_sum(self, l, r):
        return self.query(l, r)[0]

    def range_min(self, l, r):
        return self.query(l, r)[1]

    def range_max(self, l, r):
        return self.query(l, r)[2]

    def get(self, i):
        return self.query(i, i)[0]

    def to_list(self):
        return [self.get(i) for i in range(self.n)]


def parse_number(tok):
    try:
        return int(tok)
    except ValueError:
        return float(tok)


ARITY = {"add": 3, "set": 3, "sum": 2, "min": 2, "max": 2, "get": 1, "show": 0}


def run_commands(tree, lines):
    """Execute command lines; yield result dicts. Raises ValueError on bad input."""
    for lineno, raw in enumerate(lines, 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        op, args = parts[0].lower(), parts[1:]
        if op not in ARITY:
            raise ValueError(f"line {lineno}: unknown command {op!r}")
        if len(args) != ARITY[op]:
            raise ValueError(f"line {lineno}: {op} takes {ARITY[op]} argument(s), got {len(args)}")
        try:
            nums = [parse_number(a) for a in args]
        except ValueError:
            raise ValueError(f"line {lineno}: non-numeric argument in {line!r}") from None
        idx = nums[:2] if op in ("add", "set", "sum", "min", "max") else nums[:1]
        if any(not isinstance(i, int) for i in idx):
            raise ValueError(f"line {lineno}: indices must be integers")
        try:
            if op == "add":
                tree.range_add(*nums)
                continue
            if op == "set":
                tree.range_set(*nums)
                continue
            if op == "show":
                result = tree.to_list()
            elif op == "get":
                result = tree.get(nums[0])
            else:
                result = getattr(tree, "range_" + op)(*nums)
        except IndexError as e:
            raise ValueError(f"line {lineno}: {e}") from None
        yield {"line": lineno, "cmd": line, "result": result}


def main(argv=None):
    p = argparse.ArgumentParser(description="Lazy segment tree: range add/set, range sum/min/max.")
    p.add_argument("values", help="initial array, comma-separated (e.g. 1,2,3) or N zeros as 'zeros:N'")
    p.add_argument("script", nargs="?", default="-", help="command file (default: stdin)")
    p.add_argument("--json", action="store_true", help="emit results as JSON array")
    a = p.parse_args(argv)
    try:
        if a.values.startswith("zeros:"):
            values = [0] * int(a.values[6:])
        else:
            values = [parse_number(t) for t in a.values.split(",") if t.strip()]
        tree = SegTree(values)
        if a.script == "-":
            lines = sys.stdin.read().splitlines()
        else:
            with open(a.script, encoding="utf-8") as f:
                lines = f.read().splitlines()
        results = list(run_commands(tree, lines))
    except (ValueError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.json:
        print(json.dumps(results))
    else:
        for r in results:
            print(f"{r['cmd']:<16} -> {r['result']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
