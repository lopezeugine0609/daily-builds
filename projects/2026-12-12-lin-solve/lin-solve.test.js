'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Q, parseEquation, solve, formatExpr, main } = require('./lin-solve.js');

const run = (args, files = {}) => {
  const out = [], err = [];
  const code = main(args, { out: (s) => out.push(s), err: (s) => err.push(s), readFile: (p) => files[p] });
  return { code, out: out.join('\n'), err: err.join('\n') };
};
const val = (res, v) => res.solution[v].constant.toString();

test('rationals normalize and parse', () => {
  assert.strictEqual(new Q(6, -4).toString(), '-3/2');
  assert.strictEqual(Q.parse('0.25').toString(), '1/4');
  assert.strictEqual(Q.parse('3/6').toString(), '1/2');
  assert.strictEqual(Q.parse('.5').toString(), '1/2');
  assert.strictEqual(new Q(1, 3).toDecimal(4), '0.3333');
  assert.strictEqual(new Q(-2, 3).toDecimal(3), '-0.667');
  assert.strictEqual(new Q(-1, 10000).toDecimal(2), '0');
  assert.throws(() => new Q(1, 0), /division by zero/);
});

test('parser moves everything to one side', () => {
  const p = parseEquation('2x + 3 = y - 0.5x + 1/2');
  assert.strictEqual(p.get('x').toString(), '5/2');
  assert.strictEqual(p.get('y').toString(), '-1');
  assert.strictEqual(p.get('').toString(), '5/2');
  const q = parseEquation('-a + 2*b_1 - 3/4c = 0');
  assert.strictEqual(q.get('a').toString(), '-1');
  assert.strictEqual(q.get('b_1').toString(), '2');
  assert.strictEqual(q.get('c').toString(), '-3/4');
});

test('parser rejects garbage', () => {
  assert.throws(() => parseEquation('x + y'), /exactly one "="/);
  assert.throws(() => parseEquation('x = = 2'), /exactly one "="/);
  assert.throws(() => parseEquation('2x 3y = 1'), /cannot parse/);
  assert.throws(() => parseEquation('x + = 1'), /cannot parse|dangling/);
  assert.throws(() => parseEquation(' = 1'), /empty side/);
  assert.throws(() => parseEquation('x * = 1'), /cannot parse|misplaced/);
});

test('unique 2x2 and 3x3 with exact fractions', () => {
  const r = solve(['2x + 3y = 7', 'x - y = 1']);
  assert.strictEqual(r.status, 'unique');
  assert.strictEqual(val(r, 'x'), '2');
  assert.strictEqual(val(r, 'y'), '1');
  const s = solve(['x + y + z = 1', '2x - y + 3z = 0', 'x + 4y - z = 3']);
  assert.strictEqual(s.status, 'unique');
  assert.deepStrictEqual(['x', 'y', 'z'].map((v) => val(s, v)), ['1/3', '2/3', '0']);
});

test('needs pivoting (zero on diagonal)', () => {
  const r = solve(['y = 3', 'x + y = 5']);
  assert.strictEqual(val(r, 'x'), '2');
  assert.strictEqual(val(r, 'y'), '3');
});

test('inconsistent system', () => {
  const r = solve(['x + y = 1', '2x + 2y = 3']);
  assert.strictEqual(r.status, 'inconsistent');
  assert.strictEqual(r.rank, 1);
});

test('infinite system gives parametric solution', () => {
  const r = solve(['x + y + z = 6', 'x - y = 0']);
  assert.strictEqual(r.status, 'infinite');
  assert.deepStrictEqual(r.free, ['z']);
  assert.strictEqual(formatExpr(r.solution.x), '3 - 1/2*z');
  assert.strictEqual(formatExpr(r.solution.y), '3 - 1/2*z');
  // check a sample point satisfies both equations: z = 2 -> x = y = 2
});

test('redundant equations still unique; overdetermined ok', () => {
  const r = solve(['x + y = 2', '2x + 2y = 4', 'x - y = 0']);
  assert.strictEqual(r.status, 'unique');
  assert.strictEqual(r.rank, 2);
  assert.strictEqual(val(r, 'x'), '1');
});

test('variable order option', () => {
  const r = solve(['b = 1', 'a = 2'], { vars: ['b', 'a'] });
  assert.deepStrictEqual(r.vars, ['b', 'a']);
});

test('CLI exit codes and output', () => {
  let r = run(['2x + 3y = 7; x - y = 1']);
  assert.strictEqual(r.code, 0);
  assert.match(r.out, /x = 2/);
  r = run(['x + y = 1; x + y = 2']);
  assert.strictEqual(r.code, 3);
  r = run(['x + y = 1']);
  assert.strictEqual(r.code, 2);
  assert.match(r.out, /free: y/);
  r = run(['x + = 1']);
  assert.strictEqual(r.code, 4);
  assert.match(r.err, /^lin-solve:/);
  assert.strictEqual(run([]).code, 4);
});

test('CLI file input, comments, decimals and JSON', () => {
  const files = { 'sys.txt': '# mix\n3a + 2b = 1\na - b = 1 # second\n' };
  let r = run(['-f', 'sys.txt', '--decimal', '3'], files);
  assert.strictEqual(r.code, 0, r.err);
  assert.match(r.out, /a = 3\/5 {2}\(~0\.6\)/);
  assert.match(r.out, /b = -2\/5 {2}\(~-0\.4\)/);
  r = run(['-f', 'sys.txt', '--json', '--decimal'], files);
  const o = JSON.parse(r.out);
  assert.strictEqual(o.status, 'unique');
  assert.deepStrictEqual(o.solution, { a: '3/5', b: '-2/5' });
  assert.deepStrictEqual(o.decimal, { a: 0.6, b: -0.4 });
});
