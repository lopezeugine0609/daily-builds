'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { check, langFor, main } = require('./bracket-check.js');

const types = (r) => r.errors.map((e) => e.type);

test('balanced code is ok', () => {
  const r = check('function f(a) { return [a, {b: (1)}]; }');
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
});

test('unexpected closer reports position', () => {
  const r = check('a)\nb');
  assert.deepEqual(r.errors, [{ type: 'unexpected-closer', line: 1, col: 2, char: ')' }]);
});

test('mismatch reports opener and expected', () => {
  const r = check('x = [1, 2)');
  assert.equal(r.errors[0].type, 'mismatch');
  assert.equal(r.errors[0].expected, ']');
  assert.deepEqual(r.errors[0].openedAt, { line: 1, col: 5, char: '[' });
});

test('unclosed opener on later line', () => {
  const r = check('if (x) {\n  y();\n');
  assert.deepEqual(r.errors, [{ type: 'unclosed', line: 1, col: 8, char: '{' }]);
});

test('brackets in strings and comments ignored (c)', () => {
  const src = 'a = "(("; b = \'[\'; // )))\n/* { [ */ c = (1);';
  assert.equal(check(src, 'c').ok, true);
});

test('escaped quote does not end string', () => {
  assert.equal(check('s = "\\")"; f()', 'c').ok, true);
});

test('template literal interpolation is checked', () => {
  assert.equal(check('t = `a ${f(x)} b ${ {k: 1}.k } (`;', 'c').ok, true);
  const bad = check('t = `${f(x}`;', 'c');
  assert.equal(bad.ok, false);
  assert.ok(types(bad).includes('mismatch'));
});

test('nested template literal', () => {
  assert.equal(check('`a ${`b ${[1]}`} c`', 'c').ok, true);
});

test('python comments and triple quotes', () => {
  const src = 'x = """ ( [\n {"""\n# )\ny = f(1)\n';
  assert.equal(check(src, 'py').ok, true);
  assert.equal(check('# (\nz = (1', 'py').errors[0].type, 'unclosed');
});

test('unterminated string and comment', () => {
  assert.deepEqual(types(check('a = "abc\nb()', 'c')), ['unterminated-string']);
  assert.deepEqual(types(check('a(); /* oops', 'c')), ['unterminated-comment']);
});

test('plain mode counts every bracket', () => {
  assert.equal(check('"(" ', 'plain').ok, false);
  assert.equal(check('"(" ', 'c').ok, true);
});

test('errors sorted by position', () => {
  const r = check('(\n]\n)');
  const pos = r.errors.map((e) => [e.line, e.col]);
  assert.deepEqual(pos, [...pos].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
});

test('langFor maps extensions', () => {
  assert.equal(langFor('a.py'), 'py');
  assert.equal(langFor('a.TS'), 'c');
  assert.equal(langFor('a.yml'), 'sh');
  assert.equal(langFor('README'), 'plain');
});

test('unknown lang throws', () => {
  assert.throws(() => check('', 'cobol'), /unknown lang/);
});

function run(argv, stdinText = '') {
  let out = '', err = '';
  const io = { stdout: { write: (s) => { out += s; } }, stderr: { write: (s) => { err += s; } }, stdin: () => stdinText };
  return { code: main(argv, io), out, err };
}

test('cli exit codes and text output', () => {
  assert.equal(run([], 'f(1)').code, 0);
  const bad = run([], 'f(1');
  assert.equal(bad.code, 1);
  assert.match(bad.out, /<stdin>:1:2: unclosed/);
  assert.equal(run(['--lang', 'nope']).code, 2);
  assert.equal(run(['--bogus']).code, 2);
  assert.equal(run(['does-not-exist.js']).code, 2);
});

test('cli json output', () => {
  const r = run(['--json', '--lang', 'py'], 'a = [1, 2)');
  const parsed = JSON.parse(r.out);
  assert.equal(parsed[0].lang, 'py');
  assert.equal(parsed[0].errors[0].type, 'mismatch');
});

test('cli quiet hides ok lines', () => {
  assert.equal(run(['-q'], '()').out, '');
});
