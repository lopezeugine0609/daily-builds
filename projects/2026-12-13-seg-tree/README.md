# seg-tree

Lazy-propagation segment tree in pure Python (stdlib only), with a small command-script CLI.

Supports, all in O(log n):

- `range_add(l, r, v)`: add `v` to every element of `a[l..r]`
- `range_set(l, r, v)`: assign `v` to every element of `a[l..r]`
- `query(l, r)`: returns `(sum, min, max)`; also `range_sum`, `range_min`, `range_max`, `get(i)`

Indices are 0-based and inclusive.

## How it works

Each node covers a segment and stores its `sum`, `min` and `max`, plus two pending tags:

- **assign tag** (`None` or a value): every element in the segment becomes that value.
- **add tag**: a delta still owed to the children.

Updates that fully cover a node only update that node and its tags. Tags are pushed to the children only when a later operation must descend into them. Tag composition rules:

- assign after anything: the assign wins and clears the pending add.
- add after an assign: shift the assigned value (still one assign tag).
- add after an add: sum the deltas.

So each update or query touches O(log n) nodes. The tests check this against a brute-force list on 2,000 random operations.

## Usage

```
python segtree.py VALUES [SCRIPT] [--json]
```

- `VALUES`: comma-separated initial array (`5,3,8`), or `zeros:N`.
- `SCRIPT`: command file. Default is stdin.

Commands, one per line (`#` comments and blank lines ignored):

```
add L R V   set L R V   sum L R   min L R   max L R   get I   show
```

### Example

`example.txt`:

```
sum 0 4
add 1 3 10
min 0 4
set 2 4 7
show
max 0 2
get 3
```

```
$ python segtree.py 5,3,8,1,4 example.txt
sum 0 4          -> 21
min 0 4          -> 4
show             -> [5, 13, 7, 7, 7]
max 0 2          -> 13
get 3            -> 7
```

JSON from stdin:

```
$ printf 'add 0 3 2\nsum 1 2\n' | python segtree.py zeros:4 --json
[{"line": 2, "cmd": "sum 1 2", "result": 4}]
```

Errors go to stderr with exit code 2:

```
$ echo 'sum 0 9' | python segtree.py 1,2,3
error: line 1: range [0, 9] outside [0, 2]
```

### As a library

```python
from segtree import SegTree
t = SegTree([1, 2, 3, 4])
t.range_add(0, 3, 10)
t.range_set(1, 2, 0)
t.query(0, 3)   # (25, 0, 14)
```

## Tests

```
python -m unittest
```

```
Ran 10 tests in 0.068s

OK
```
