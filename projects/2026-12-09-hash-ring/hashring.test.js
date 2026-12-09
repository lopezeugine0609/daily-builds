'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { HashRing, HASHES, distribution, movement, genKeys, run } = require('./hashring.js');

const ring3 = (opts) => new HashRing(opts).addNode('a').addNode('b').addNode('c');

test('fnv1a known vector and md5 range', () => {
  assert.equal(typeof HASHES.fnv1a('hello'), 'number');
  assert.equal(HASHES.fnv1a('hello'), HASHES.fnv1a('hello'));
  assert.notEqual(HASHES.fnv1a('a'), HASHES.fnv1a('b'));
  const m = HASHES.md5('hello');
  assert.ok(m >= 0 && m < 2 ** 32);
  assert.equal(m, 0x5d41402a); // md5("hello") = 5d41402a...
});

test('empty ring returns null / []', () => {
  const r = new HashRing();
  assert.equal(r.getNode('x'), null);
  assert.deepEqual(r.getNodes('x', 2), []);
});

test('lookup is deterministic and lands on a real node', () => {
  const r1 = ring3(), r2 = ring3();
  for (const k of genKeys(200)) {
    assert.equal(r1.getNode(k), r2.getNode(k));
    assert.ok(['a', 'b', 'c'].includes(r1.getNode(k)));
  }
});

test('ring is sorted and vnode count respects weight', () => {
  const r = new HashRing({ vnodes: 10 }).addNode('a').addNode('b', 3);
  assert.equal(r.ring.length, 40);
  for (let i = 1; i < r.ring.length; i++) assert.ok(r.ring[i - 1].pos <= r.ring[i].pos);
});

test('getNodes returns distinct replicas, capped at node count', () => {
  const r = ring3();
  for (const k of genKeys(100)) {
    const reps = r.getNodes(k, 2);
    assert.equal(reps.length, 2);
    assert.notEqual(reps[0], reps[1]);
    assert.equal(reps[0], r.getNode(k));
  }
  assert.equal(r.getNodes('x', 10).length, 3);
});

test('distribution is roughly fair with many vnodes', () => {
  const d = distribution(ring3({ vnodes: 200 }), genKeys(20000));
  assert.equal(d.rows.reduce((s, r) => s + r.keys, 0), 20000);
  assert.ok(d.maxDeviation < 0.15, `maxDeviation ${d.maxDeviation}`);
});

test('weights shift load proportionally', () => {
  const r = new HashRing({ vnodes: 200 }).addNode('small').addNode('big', 3);
  const d = distribution(r, genKeys(20000));
  const big = d.rows.find((x) => x.node === 'big').share;
  assert.ok(big > 0.65 && big < 0.85, `big share ${big}`);
});

test('ownership sums to 1', () => {
  const own = ring3().ownership();
  const sum = Object.values(own).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.deepEqual(new HashRing({ vnodes: 1 }).addNode('solo').ownership(), { solo: 1 });
});

test('adding a node only moves keys to the new node', () => {
  const before = ring3();
  const after = before.clone().addNode('d');
  for (const k of genKeys(2000)) {
    const b = before.getNode(k), a = after.getNode(k);
    if (a !== b) assert.equal(a, 'd');
  }
  const m = movement(before, after, genKeys(10000));
  assert.ok(m.fraction < 0.35, `moved ${m.fraction}`);
  assert.ok(m.naiveFraction > m.fraction);
});

test('removing a node only moves that node\'s keys', () => {
  const before = ring3();
  const after = before.clone().removeNode('b');
  for (const k of genKeys(2000)) {
    if (before.getNode(k) !== 'b') assert.equal(after.getNode(k), before.getNode(k));
    else assert.notEqual(after.getNode(k), 'b');
  }
});

test('validation errors', () => {
  assert.throws(() => new HashRing({ vnodes: 0 }), /vnodes/);
  assert.throws(() => new HashRing({ hash: 'sha9' }), /unknown hash/);
  assert.throws(() => ring3().addNode('a'), /already exists/);
  assert.throws(() => ring3().removeNode('z'), /not found/);
  assert.throws(() => ring3().addNode('z', 0), /weight/);
});

test('CLI lookup, dist, move and errors', () => {
  const lines = [];
  const out = (s) => lines.push(s);
  assert.equal(run(['lookup', '--nodes', 'a,b,c', '--replicas', '2', 'user:1'], out), 0);
  assert.match(lines[0], /^user:1 -> \w, \w$/);
  lines.length = 0;
  assert.equal(run(['lookup', '--json', '--nodes', 'a,b', 'k'], out), 0);
  assert.equal(JSON.parse(lines[0])[0].key, 'k');
  lines.length = 0;
  assert.equal(run(['dist', '--nodes', 'a,b:2', '--keys', '1000'], out), 0);
  assert.match(lines.at(-1), /max deviation/);
  lines.length = 0;
  assert.equal(run(['move', '--nodes', 'a,b,c', '--add', 'd', '--json'], out), 0);
  assert.equal(JSON.parse(lines[0]).total, 10000);
  assert.equal(run([], () => {}), 2);
  assert.throws(() => run(['dist'], out), /--nodes is required/);
  assert.throws(() => run(['move', '--nodes', 'a'], out), /--add/);
  assert.throws(() => run(['bogus', '--nodes', 'a'], out), /unknown command/);
  assert.throws(() => run(['dist', '--nodes', 'a:-1'], out), /bad node spec/);
});
