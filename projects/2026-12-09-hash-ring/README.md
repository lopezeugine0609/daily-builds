# hash-ring

Consistent hash ring in plain Node.js (no dependencies), plus a CLI to explore it.

Consistent hashing maps keys to nodes (cache servers, shards) so that adding or
removing a node moves only about `1/N` of the keys, instead of nearly all of
them as with `hash(key) % N`.

## How it works

1. Every node is hashed onto a 32-bit circle many times ("virtual nodes",
   `name#0`, `name#1`, ...). More vnodes give a smoother spread. A node with
   weight `w` gets `round(vnodes * w)` points.
2. The vnode positions are kept in a sorted array.
3. To look up a key, hash it and binary-search for the first vnode at or after
   that position (wrapping to the start). That vnode's node owns the key:
   `O(log V)` per lookup.
4. Replicas: keep walking clockwise and collect the next distinct physical
   nodes.
5. Adding node X only steals the arcs just before X's vnodes, so moved keys all
   go *to* X. Removing X only moves X's keys. Nothing else changes.

Hashes: `fnv1a` (FNV-1a 32-bit + murmur3 finalizer, default) or `md5` (first
4 bytes, ketama-style).

## Usage

```
node hashring.js <command> --nodes a,b:2,c [options] [keys...]
  lookup <key...>   node(s) owning each key (--replicas N for replica set)
  dist              distribution over --keys N synthetic keys (default 10000)
  move              keys moved by --add X / --remove Y vs naive mod-N
options: --vnodes N (100)  --hash fnv1a|md5  --replicas N  --keys N  --json
```

Node syntax: `name` or `name:weight`. Exit codes: `0` ok, `2` usage/input error.

### Examples (real output)

```
$ node hashring.js lookup --nodes cache-a,cache-b,cache-c --replicas 2 user:42 session:9f3 img/logo.png
user:42 -> cache-c, cache-b
session:9f3 -> cache-c, cache-a
img/logo.png -> cache-c, cache-b
```

```
$ node hashring.js dist --nodes a,b,c,d:2 --vnodes 160
4 nodes, 800 vnodes, 10000 keys, hash=fnv1a
  a          w=1   keys=   2095  share= 20.95%  ring= 21.00%  dev=+4.75%
  b          w=1   keys=   1936  share= 19.36%  ring= 19.02%  dev=-3.20%
  c          w=1   keys=   2098  share= 20.98%  ring= 21.33%  dev=+4.90%
  d          w=2   keys=   3871  share= 38.71%  ring= 38.64%  dev=-3.23%
max deviation from fair share: 4.90%
```

`share` = observed share of keys, `ring` = exact fraction of the hash space
owned, `dev` = deviation from the weight-fair share.

```
$ node hashring.js move --nodes a,b,c,d --add e
a,b,c,d -> a,b,c,d,e (10000 keys)
  consistent hash: 2046 moved (20.46%)
  naive mod-N    : 7976 moved (79.76%)
  ideal minimum  : ~20.00%

$ node hashring.js move --nodes a,b,c,d --remove b --keys 50000
a,b,c,d -> a,c,d (50000 keys)
  consistent hash: 12977 moved (25.95%)
  naive mod-N    : 37518 moved (75.04%)
  ideal minimum  : ~25.00%
```

```
$ node hashring.js dist
error: --nodes is required
$ echo $?
2
```

### As a library

```js
const { HashRing } = require('./hashring.js');
const ring = new HashRing({ vnodes: 150 }).addNode('a').addNode('b', 2);
ring.getNode('user:42');      // 'a' or 'b'
ring.getNodes('user:42', 2);  // distinct replica set
ring.removeNode('a');
ring.ownership();             // { b: 1 }
```

## Tests

```
node --test
```

12 tests: hash vectors, empty ring, determinism, sorted ring and weighted vnode
counts, distinct replicas, fair and weighted distribution, ownership sums to 1,
add moves keys only to the new node, remove moves only the removed node's
keys, validation errors, CLI commands and exit codes.
