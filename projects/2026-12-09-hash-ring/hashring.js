#!/usr/bin/env node
'use strict';
// Consistent hash ring with virtual nodes, weights and replica lookup.
// Standard library only.
const crypto = require('node:crypto');

const HASHES = {
  // FNV-1a 32-bit with a murmur3 finalizer (fmix32) for better avalanche.
  fnv1a(str) {
    let h = 0x811c9dc5;
    for (const b of Buffer.from(String(str), 'utf8')) {
      h ^= b;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  },
  // First 4 bytes of MD5, as used by ketama-style rings.
  md5(str) {
    return crypto.createHash('md5').update(String(str)).digest().readUInt32BE(0);
  },
};

class HashRing {
  constructor({ vnodes = 100, hash = 'fnv1a' } = {}) {
    if (!Number.isInteger(vnodes) || vnodes < 1) throw new Error('vnodes must be a positive integer');
    if (!HASHES[hash]) throw new Error(`unknown hash "${hash}" (use ${Object.keys(HASHES).join(', ')})`);
    this.vnodes = vnodes;
    this.hashName = hash;
    this.hash = HASHES[hash];
    this.nodes = new Map(); // name -> weight
    this.ring = []; // sorted [{pos, node}]
  }

  addNode(name, weight = 1) {
    if (typeof name !== 'string' || !name) throw new Error('node name must be a non-empty string');
    if (!(weight > 0)) throw new Error('weight must be > 0');
    if (this.nodes.has(name)) throw new Error(`node "${name}" already exists`);
    this.nodes.set(name, weight);
    const count = Math.max(1, Math.round(this.vnodes * weight));
    for (let i = 0; i < count; i++) this.ring.push({ pos: this.hash(`${name}#${i}`), node: name });
    // Tie-break on node name so ordering is deterministic on hash collisions.
    this.ring.sort((a, b) => a.pos - b.pos || (a.node < b.node ? -1 : a.node > b.node ? 1 : 0));
    return this;
  }

  removeNode(name) {
    if (!this.nodes.delete(name)) throw new Error(`node "${name}" not found`);
    this.ring = this.ring.filter((v) => v.node !== name);
    return this;
  }

  // Index of first vnode with pos >= h, wrapping to 0.
  _find(h) {
    let lo = 0, hi = this.ring.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.ring[mid].pos < h) lo = mid + 1; else hi = mid;
    }
    return lo === this.ring.length ? 0 : lo;
  }

  getNode(key) {
    if (!this.ring.length) return null;
    return this.ring[this._find(this.hash(key))].node;
  }

  // Walk clockwise collecting up to n distinct physical nodes (replica set).
  getNodes(key, n = 1) {
    if (!this.ring.length) return [];
    const want = Math.min(n, this.nodes.size);
    const out = [];
    let i = this._find(this.hash(key));
    for (let step = 0; out.length < want && step < this.ring.length; step++) {
      const node = this.ring[(i + step) % this.ring.length].node;
      if (!out.includes(node)) out.push(node);
    }
    return out;
  }

  // Fraction of the 2^32 keyspace owned by each node.
  ownership() {
    const own = Object.fromEntries([...this.nodes.keys()].map((n) => [n, 0]));
    const R = this.ring;
    for (let i = 0; i < R.length; i++) {
      const prev = i === 0 ? R[R.length - 1].pos - 2 ** 32 : R[i - 1].pos;
      own[R[i].node] += (R[i].pos - prev) / 2 ** 32;
    }
    if (R.length === 1) own[R[0].node] = 1;
    return own;
  }

  clone() {
    const r = new HashRing({ vnodes: this.vnodes, hash: this.hashName });
    for (const [n, w] of this.nodes) r.addNode(n, w);
    return r;
  }
}

function distribution(ring, keys) {
  const counts = Object.fromEntries([...ring.nodes.keys()].map((n) => [n, 0]));
  for (const k of keys) counts[ring.getNode(k)]++;
  const totalW = [...ring.nodes.values()].reduce((a, b) => a + b, 0);
  const rows = [...ring.nodes].map(([node, w]) => {
    const expected = (keys.length * w) / totalW;
    return { node, weight: w, keys: counts[node], share: counts[node] / keys.length, deviation: (counts[node] - expected) / expected };
  });
  const maxDev = Math.max(...rows.map((r) => Math.abs(r.deviation)));
  return { total: keys.length, rows, maxDeviation: maxDev };
}

// Compare key movement when the ring changes vs naive hash(key) % N.
function movement(before, after, keys) {
  let moved = 0;
  const hb = before.hash;
  const nb = [...before.nodes.keys()].sort(), na = [...after.nodes.keys()].sort();
  let naiveMoved = 0;
  for (const k of keys) {
    if (before.getNode(k) !== after.getNode(k)) moved++;
    const h = hb(k);
    if (nb[h % nb.length] !== na[h % na.length]) naiveMoved++;
  }
  const ideal = Math.abs(after.nodes.size - before.nodes.size) / Math.max(after.nodes.size, before.nodes.size);
  return { total: keys.length, moved, fraction: moved / keys.length, naiveMoved, naiveFraction: naiveMoved / keys.length, idealFraction: ideal };
}

function genKeys(n, prefix = 'key') {
  return Array.from({ length: n }, (_, i) => `${prefix}:${i}`);
}

// ---------------- CLI ----------------
const USAGE = `usage: hashring.js <command> --nodes a,b:2,c [options] [keys...]
commands:
  lookup <key...>     node(s) owning each key (--replicas N for replica set)
  dist                key distribution over --keys N synthetic keys (default 10000)
  move                keys moved by --add X and/or --remove Y vs naive mod-N
options: --vnodes N (100)  --hash fnv1a|md5  --replicas N  --keys N  --json
node syntax: name or name:weight`;

function parseArgs(argv) {
  const o = { _: [], vnodes: 100, hash: 'fnv1a', replicas: 1, keys: 10000, json: false, add: [], remove: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === '--json') o.json = true;
    else if (a === '--nodes') o.nodes = val();
    else if (a === '--vnodes') o.vnodes = Number(val());
    else if (a === '--hash') o.hash = val();
    else if (a === '--replicas') o.replicas = Number(val());
    else if (a === '--keys') o.keys = Number(val());
    else if (a === '--add') o.add.push(val());
    else if (a === '--remove') o.remove.push(val());
    else if (a === '-h' || a === '--help') o.help = true;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else o._.push(a);
  }
  return o;
}

function parseNode(spec) {
  const [name, w] = spec.split(':');
  const weight = w === undefined ? 1 : Number(w);
  if (!name || !(weight > 0)) throw new Error(`bad node spec "${spec}"`);
  return [name.trim(), weight];
}

const pct = (x) => `${(x * 100).toFixed(2)}%`;

function run(argv, out = console.log) {
  const o = parseArgs(argv);
  const cmd = o._.shift();
  if (o.help || !cmd) { out(USAGE); return o.help ? 0 : 2; }
  if (!o.nodes) throw new Error('--nodes is required');
  const ring = new HashRing({ vnodes: o.vnodes, hash: o.hash });
  for (const s of o.nodes.split(',').filter(Boolean)) ring.addNode(...parseNode(s));

  if (cmd === 'lookup') {
    if (!o._.length) throw new Error('lookup needs at least one key');
    const res = o._.map((key) => ({ key, nodes: ring.getNodes(key, o.replicas) }));
    if (o.json) out(JSON.stringify(res, null, 2));
    else for (const r of res) out(`${r.key} -> ${r.nodes.join(', ')}`);
    return 0;
  }
  if (cmd === 'dist') {
    const d = distribution(ring, genKeys(o.keys));
    const own = ring.ownership();
    if (o.json) { out(JSON.stringify({ ...d, ownership: own }, null, 2)); return 0; }
    out(`${ring.nodes.size} nodes, ${ring.ring.length} vnodes, ${d.total} keys, hash=${o.hash}`);
    for (const r of d.rows) {
      const sign = r.deviation >= 0 ? '+' : '';
      out(`  ${r.node.padEnd(10)} w=${String(r.weight).padEnd(3)} keys=${String(r.keys).padStart(7)}  share=${pct(r.share).padStart(7)}  ring=${pct(own[r.node]).padStart(7)}  dev=${sign}${pct(r.deviation)}`);
    }
    out(`max deviation from fair share: ${pct(d.maxDeviation)}`);
    return 0;
  }
  if (cmd === 'move') {
    if (!o.add.length && !o.remove.length) throw new Error('move needs --add and/or --remove');
    const after = ring.clone();
    for (const s of o.remove) after.removeNode(s);
    for (const s of o.add) after.addNode(...parseNode(s));
    const m = movement(ring, after, genKeys(o.keys));
    if (o.json) { out(JSON.stringify(m, null, 2)); return 0; }
    out(`${[...ring.nodes.keys()].join(',')} -> ${[...after.nodes.keys()].join(',')} (${m.total} keys)`);
    out(`  consistent hash: ${m.moved} moved (${pct(m.fraction)})`);
    out(`  naive mod-N    : ${m.naiveMoved} moved (${pct(m.naiveFraction)})`);
    out(`  ideal minimum  : ~${pct(m.idealFraction)}`);
    return 0;
  }
  throw new Error(`unknown command "${cmd}"`);
}

module.exports = { HashRing, HASHES, distribution, movement, genKeys, run, parseArgs };

if (require.main === module) {
  try {
    process.exitCode = run(process.argv.slice(2));
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exitCode = 2;
  }
}
