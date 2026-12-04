# aho-corasick

Multi-pattern string search with the Aho-Corasick automaton. Finds every
occurrence of many patterns in one pass over the text, in
O(text length + total pattern length + number of matches). Standard library only.

## How it works

1. **Trie.** Insert every pattern into a trie. Each node is a prefix of some pattern.
2. **Failure links.** BFS from the root. For each node, the failure link points to
   the deepest node whose string is a proper suffix of this node's string.
   When the next character has no edge, follow failure links until one does
   (or you reach the root). It is KMP's prefix function generalised to many patterns.
3. **Output links.** Each node's output list is merged with its failure target's
   list, so reaching `hers` also reports `he` without rescanning.
4. **Scan.** Walk the text one character at a time. Each step is amortised O(1).

For `he, she, his, hers` the trie has 10 nodes. Scanning `ushers` reports
`she` at 1, `he` at 2 (via the output link of `she`), and `hers` at 2.

## Usage

```
python aho.py [options] PATTERN [PATTERN ...] [-f FILE]   # text from stdin if no -f
  -p FILE           patterns, one per line
  -i                ignore case
  -w                whole words only
  -l                leftmost-longest, non-overlapping matches
  -c | --json | --highlight | --stats   output mode
```

Exit codes: `0` matches found, `1` no matches, `2` usage/IO error.

## Examples (real output)

```
$ echo "ushers" | python aho.py he she his hers
1:2  'she'  (pattern 'she')
1:3  'hers'  (pattern 'hers')
1:3  'he'  (pattern 'he')

$ echo "new york city" | python aho.py -l "new" "new york" "york city" city
1:1  'new york'  (pattern 'new york')
1:10  'city'  (pattern 'city')

$ printf 'ERROR: disk full\nwarn: Error retry\nerror ok\n' | python aho.py -i -c error warn
     3  error
     1  warn

$ printf 'ERROR: disk full\n' | python aho.py --highlight -i error full
[[ERROR]]: disk [[full]]

$ python aho.py --stats he she his hers
patterns: 4
trie nodes: 10
alphabet: 5

$ echo "cat concat" | python aho.py -w --json cat
{
  "matches": [
    {
      "pattern": "cat",
      "start": 0,
      "end": 3,
      "line": 1,
      "col": 1,
      "text": "cat"
    }
  ],
  "total": 1
}

$ echo abc | python aho.py zzz; echo "exit=$?"
exit=1
```

## Library

```python
from aho import AhoCorasick
ac = AhoCorasick(["he", "she", "his", "hers"])
ac.find_all("ushers")   # [(1, 4, 'she'), (2, 6, 'hers'), (2, 4, 'he')]
ac.contains_any("xyz")  # False
```

Default results are sorted by start offset, longest first. Duplicate patterns are
merged. Empty patterns raise `ValueError`.

Limitation: `-i` uses `str.lower()`. A few Unicode characters (e.g. `İ`) change
length when lowered, which would shift offsets.

## Tests

```
python -m unittest
```

15 tests, including 300 random cases checked against a brute-force `str.find` search.
