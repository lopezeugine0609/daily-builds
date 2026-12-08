#!/usr/bin/env python
"""Sliding-tile puzzle solver (8-puzzle, 15-puzzle, any W x H).

Board text: rows separated by '/' or newlines, tiles by spaces or commas,
blank as 0 or '_'. Goal is 1..N-1 in reading order with the blank last.

Moves name the direction the BLANK moves: U, D, L, R.
Exit codes: 0 solved, 1 unsolvable / search limit hit, 2 bad input.
"""
import argparse
import heapq
import json
import random
import sys
from collections import deque

MOVES = {"U": (-1, 0), "D": (1, 0), "L": (0, -1), "R": (0, 1)}
OPPOSITE = {"U": "D", "D": "U", "L": "R", "R": "L"}


class BoardError(ValueError):
    pass


def parse_board(text):
    rows = [r for r in text.replace("/", "\n").splitlines() if r.strip()]
    grid = [[t for t in r.replace(",", " ").split()] for r in rows]
    if not grid:
        raise BoardError("empty board")
    width = len(grid[0])
    if any(len(r) != width for r in grid):
        raise BoardError("rows have different lengths")
    height = len(grid)
    if width * height < 4 or width < 2 or height < 2:
        raise BoardError("board must be at least 2x2")
    tiles = []
    for t in (t for r in grid for t in r):
        if t == "_":
            t = "0"
        if not t.isdigit():
            raise BoardError(f"bad tile {t!r}")
        tiles.append(int(t))
    if sorted(tiles) != list(range(width * height)):
        raise BoardError(f"tiles must be 0..{width * height - 1} exactly once")
    return tuple(tiles), width, height


def goal_of(width, height):
    n = width * height
    return tuple(list(range(1, n)) + [0])


def inversions(tiles):
    seq = [t for t in tiles if t]
    return sum(1 for i in range(len(seq)) for j in range(i + 1, len(seq)) if seq[i] > seq[j])


def is_solvable(tiles, width, height):
    inv = inversions(tiles)
    if width % 2 == 1:
        return inv % 2 == 0
    row_from_bottom = height - tiles.index(0) // width
    return (inv + row_from_bottom) % 2 == 1


def neighbors(tiles, width, height):
    z = tiles.index(0)
    r, c = divmod(z, width)
    for m, (dr, dc) in MOVES.items():
        nr, nc = r + dr, c + dc
        if 0 <= nr < height and 0 <= nc < width:
            k = nr * width + nc
            lst = list(tiles)
            lst[z], lst[k] = lst[k], lst[z]
            yield m, tuple(lst)


def apply_moves(tiles, width, height, moves):
    for m in moves:
        nxt = dict(neighbors(tiles, width, height))
        if m not in nxt:
            raise BoardError(f"illegal move {m!r}")
        tiles = nxt[m]
    return tiles


def heuristic(tiles, width, height):
    """Manhattan distance + linear conflict (admissible)."""
    total = 0
    pos = {}
    for i, t in enumerate(tiles):
        if t:
            gr, gc = divmod(t - 1, width)
            r, c = divmod(i, width)
            total += abs(gr - r) + abs(gc - c)
            pos[t] = (r, c, gr, gc)

    def conflicts(lines):
        extra = 0
        # line = goal coordinates of tiles sitting in their goal row/col, in board order.
        # Each tile that must leave the line to resolve a conflict costs 2 extra moves;
        # remove the most-conflicting tile greedily until the line is ordered.
        for line in lines:
            line = list(line)
            while True:
                counts = [sum(1 for j in range(len(line))
                              if (j > i and line[j] < line[i]) or (j < i and line[j] > line[i]))
                          for i in range(len(line))]
                if not counts or max(counts) == 0:
                    break
                line.pop(counts.index(max(counts)))
                extra += 2
        return extra

    rows = [[] for _ in range(height)]
    cols = [[] for _ in range(width)]
    for i, t in enumerate(tiles):
        if not t:
            continue
        r, c, gr, gc = pos[t]
        if r == gr:
            rows[r].append(gc)
        if c == gc:
            cols[c].append(gr)
    return total + conflicts(rows) + conflicts(cols)


def solve_bfs(tiles, width, height, limit=2_000_000):
    goal = goal_of(width, height)
    prev = {tiles: None}
    q = deque([tiles])
    while q:
        s = q.popleft()
        if s == goal:
            path = []
            while prev[s]:
                s, m = prev[s]
                path.append(m)
            return path[::-1], len(prev)
        for m, nxt in neighbors(s, width, height):
            if nxt not in prev:
                prev[nxt] = (s, m)
                if len(prev) > limit:
                    return None, len(prev)
                q.append(nxt)
    return None, len(prev)


def solve_astar(tiles, width, height, limit=2_000_000):
    goal = goal_of(width, height)
    g = {tiles: 0}
    prev = {tiles: None}
    heap = [(heuristic(tiles, width, height), 0, tiles)]
    expanded = 0
    while heap:
        f, cost, s = heapq.heappop(heap)
        if cost > g[s]:
            continue
        if s == goal:
            path = []
            while prev[s]:
                s, m = prev[s]
                path.append(m)
            return path[::-1], expanded
        expanded += 1
        if expanded > limit:
            return None, expanded
        for m, nxt in neighbors(s, width, height):
            nc = cost + 1
            if nc < g.get(nxt, 1 << 30):
                g[nxt] = nc
                prev[nxt] = (s, m)
                heapq.heappush(heap, (nc + heuristic(nxt, width, height), nc, nxt))
    return None, expanded


def solve_ida(tiles, width, height, limit=20_000_000):
    goal = goal_of(width, height)
    path = []
    stats = {"n": 0}
    FOUND = -1

    def search(s, cost, bound, last):
        f = cost + heuristic(s, width, height)
        if f > bound:
            return f
        if s == goal:
            return FOUND
        stats["n"] += 1
        if stats["n"] > limit:
            raise TimeoutError
        best = 1 << 30
        for m, nxt in neighbors(s, width, height):
            if last and m == OPPOSITE[last]:
                continue
            path.append(m)
            t = search(nxt, cost + 1, bound, m)
            if t == FOUND:
                return FOUND
            path.pop()
            best = min(best, t)
        return best

    bound = heuristic(tiles, width, height)
    sys.setrecursionlimit(max(10000, sys.getrecursionlimit()))
    try:
        while True:
            t = search(tiles, 0, bound, None)
            if t == FOUND:
                return list(path), stats["n"]
            if t >= 1 << 30:
                return None, stats["n"]
            bound = t
    except TimeoutError:
        return None, stats["n"]


SOLVERS = {"astar": solve_astar, "ida": solve_ida, "bfs": solve_bfs}


def scramble(width, height, steps, seed=None):
    rng = random.Random(seed)
    s, last = goal_of(width, height), None
    for _ in range(steps):
        opts = [(m, n) for m, n in neighbors(s, width, height) if not last or m != OPPOSITE[last]]
        last, s = rng.choice(opts)
    return s


def render(tiles, width):
    cell = len(str(len(tiles) - 1))
    rows = []
    for r in range(0, len(tiles), width):
        rows.append(" ".join((str(t) if t else "_").rjust(cell) for t in tiles[r:r + width]))
    return "\n".join(rows)


def to_text(tiles, width):
    return "/".join(" ".join(str(t) for t in tiles[r:r + width]) for r in range(0, len(tiles), width))


def main(argv=None):
    ap = argparse.ArgumentParser(description="Sliding-tile puzzle solver")
    ap.add_argument("board", nargs="?", help="e.g. '1 2 3/4 0 6/7 5 8' ('-' = stdin)")
    ap.add_argument("-a", "--algo", choices=SOLVERS, default="astar")
    ap.add_argument("--check", action="store_true", help="only report solvability")
    ap.add_argument("--show", action="store_true", help="print the board after each move")
    ap.add_argument("--random", type=int, metavar="STEPS", help="scramble goal by STEPS random moves")
    ap.add_argument("--size", default="3x3", help="WxH for --random (default 3x3)")
    ap.add_argument("--seed", type=int)
    ap.add_argument("--limit", type=int, default=None, help="max expanded nodes")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)

    try:
        if a.random is not None:
            w, h = (int(x) for x in a.size.lower().split("x"))
            if w < 2 or h < 2:
                raise BoardError("size must be at least 2x2")
            tiles = scramble(w, h, a.random, a.seed)
        else:
            if a.board is None:
                raise BoardError("board required (or --random N)")
            tiles, w, h = parse_board(sys.stdin.read() if a.board == "-" else a.board)
    except (BoardError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2

    solvable = is_solvable(tiles, w, h)
    out = {"board": to_text(tiles, w), "size": f"{w}x{h}", "solvable": solvable,
           "inversions": inversions(tiles), "heuristic": heuristic(tiles, w, h)}
    if a.check or not solvable:
        if a.json:
            print(json.dumps(out))
        else:
            print(render(tiles, w))
            print(f"solvable: {'yes' if solvable else 'no'} (inversions={out['inversions']})")
        return 0 if solvable else 1

    kwargs = {"limit": a.limit} if a.limit else {}
    moves, expanded = SOLVERS[a.algo](tiles, w, h, **kwargs)
    out.update(algo=a.algo, expanded=expanded,
               moves=None if moves is None else "".join(moves),
               length=None if moves is None else len(moves))
    if a.json:
        print(json.dumps(out))
        return 0 if moves is not None else 1
    print(render(tiles, w))
    if moves is None:
        print(f"no solution within limit ({a.algo}, expanded {expanded})")
        return 1
    print(f"solved in {len(moves)} moves ({a.algo}, expanded {expanded}): {''.join(moves) or '(already solved)'}")
    if a.show:
        s = tiles
        for i, m in enumerate(moves, 1):
            s = apply_moves(s, w, h, m)
            print(f"\n{i}. {m}\n{render(s, w)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
