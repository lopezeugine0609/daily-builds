# slide-puzzle

Sliding-tile puzzle solver for the 8-puzzle, 15-puzzle, or any `W x H` board (Python, standard library only).

- Parity-based **solvability check** (inversion count, plus blank row for even widths). Unsolvable boards are rejected at once, with no search.
- Three solvers:
  - `astar`: A* (default)
  - `ida`: IDA*, low memory, good for 15-puzzles
  - `bfs`: breadth-first, small boards only
- All three return **optimal** (shortest) solutions.
- Heuristic: **Manhattan distance + linear conflict**. It is admissible, and the tests check that against BFS.
- `--random N` builds a scramble of `N` random moves. Set `--size WxH` for the board and `--seed` to make it repeatable.
- `--show` prints the board after each move. `--json` gives machine-readable output. `--limit` caps how many nodes the search expands.
- Exit codes: `0` solved (or solvable with `--check`), `1` unsolvable or limit hit, `2` bad input.

## Board format

Separate rows with `/` or newlines, and tiles with spaces or commas. Write the blank as `0` or `_`. The goal is `1..N-1` in reading order with the blank in the bottom-right corner.

Moves name the direction the **blank** moves: `U` `D` `L` `R`.

## Usage

```
$ python slide.py "1 2 3/4 0 6/7 5 8" --show
1 2 3
4 _ 6
7 5 8
solved in 2 moves (astar, expanded 2): DR

1. D
1 2 3
4 5 6
7 _ 8

2. R
1 2 3
4 5 6
7 8 _
```

One of the two hardest 8-puzzle positions (31 moves). A* and BFS both find a 31-move solution:

```
$ python slide.py "8 6 7/2 5 4/3 0 1"
8 6 7
2 5 4
3 _ 1
solved in 31 moves (astar, expanded 12714): UURDLLDRRULLURRDLDLUURDDLUURRDD

$ python slide.py "8 6 7/2 5 4/3 0 1" -a bfs
8 6 7
2 5 4
3 _ 1
solved in 31 moves (bfs, expanded 181440): UULDDRRUULDLDRRUULDLDRRUULLDDRR
```

Sam Loyd's famous 14-15 puzzle has no solution:

```
$ python slide.py "1 2 3 4/5 6 7 8/9 10 11 12/13 15 14 0"
 1  2  3  4
 5  6  7  8
 9 10 11 12
13 15 14  _
solvable: no (inversions=1)
# exit 1
```

A random 15-puzzle solved with IDA*:

```
$ python slide.py --random 60 --size 4x4 --seed 3 -a ida
 6  5  9  3
13  2 11 10
 1  8 15  4
14 12  7  _
solved in 42 moves (ida, expanded 73299): LLULUURDDRUULDRRDDLLUURDDLLURULURRRDDLURDD
```

A rectangular board with JSON output:

```
$ python slide.py "2 3 0/1 4 5" --json
{"board": "2 3 0/1 4 5", "size": "3x2", "solvable": true, "inversions": 2, "heuristic": 5, "algo": "astar", "expanded": 5, "moves": "LLDRR", "length": 5}

$ python slide.py "1 2/3 3"
error: tiles must be 0..3 exactly once
# exit 2
```

## How it works

- **Solvability.** A move changes the inversion count of the tiles (read in order, blank skipped) in a fixed way.
  - On odd widths, every move keeps the parity of the inversion count. So the board is solvable only if that count is even.
  - On even widths, a vertical move also changes the inversion parity. So the rule becomes: the inversion count plus the blank's row (counted from the bottom, starting at 1) must be odd.
  - A test checks this rule against a full BFS of every 2x3 board (all 720 permutations).
- **Linear conflict.** Take two tiles that are both in their goal row (or goal column) but in reversed order. One of them must leave that line and come back, which costs at least 2 more moves than the Manhattan distance counts.
  - The solver removes the tile with the most conflicts, adds 2, and repeats until the line is in order.
  - This keeps the heuristic admissible, so A* and IDA* still find optimal solutions.
- **IDA\*** runs depth-first searches with a rising `f = g + h` bound, and it never undoes the move it just made. Its memory use grows only with the solution length, so it can solve 15-puzzles where A* would run out of memory.

## Tests

```
$ python -m unittest
................
----------------------------------------------------------------------
Ran 16 tests in 5.803s

OK
```
