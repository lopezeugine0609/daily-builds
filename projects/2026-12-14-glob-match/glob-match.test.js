'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { compile, isMatch, matchList, expandBraces, GlobError, main } = require('./glob-match.js');

const yes = (p, ...paths) => paths.forEach((s) => assert.ok(isMatch(s, p), `${p} should match ${s}`));
const no = (p, ...paths) => paths.forEach((s) => assert.ok(!isMatch(s, p), `${p} should NOT match ${s}`));

function run(argv, stdin = '') {
  let out = '', err = '';
  const code = main(argv, { stdout: { write: (s) => { out += s; } }, stderr: { write: (s) => { err += s; } }, stdin });
  return { code, out, err };
}

test('star and question stay inside one segment', () => {
  yes('*.js', 'a.js', '.js.js'.slice(1), 'x.y.js');
  no('*.js', 'src/a.js', 'a.ts', 'a.jsx');
  yes('src/?.c', 'src/a.c');
  no('src/?.c', 'src/ab.c', 'src//.c');
  yes('a*b*c', 'abc', 'aXXbYYc');
  no('a*b*c', 'a/b/c');
});

test('globstar matches zero or more segments', () => {
  yes('src/**/*.js', 'src/a.js', 'src/x/a.js', 'src/x/y/z/a.js');
  no('src/**/*.js', 'lib/a.js', 'src/a.ts', 'srca.js');
  yes('**/test_*.py', 'test_a.py', 'pkg/test_a.py', 'a/b/test_c.py');
  yes('build/**', 'build/', 'build/a', 'build/a/b/c.o');
  no('build/**', 'build', 'rebuild/a');
  yes('**', 'a', 'a/b/c');
  yes('a/**/b', 'a/b', 'a/x/b', 'a/x/y/b');
  no('a/**/b', 'a/xb', 'ab');
});

test('a ** not alone in its segment acts like *', () => {
  yes('a**b', 'ab', 'aXXb');
  no('a**b', 'a/b');
});

test('dotfiles hidden from wildcards unless dot option', () => {
  no('*', '.env');
  no('**/*.js', '.cache/a.js', 'src/.hidden.js');
  yes('.*', '.env');
  yes('.env*', '.env.local');
  assert.ok(isMatch('.env', '*', { dot: true }));
  assert.ok(isMatch('.cache/a.js', '**/*.js', { dot: true }));
});

test('character classes, ranges and negation', () => {
  yes('file[0-9].txt', 'file0.txt', 'file9.txt');
  no('file[0-9].txt', 'filea.txt', 'file10.txt');
  yes('[!a-c]x', 'dx', 'Zx');
  no('[!a-c]x', 'ax', 'bx');
  yes('[^a]x', 'bx');
  no('a[!b]c', 'a/c');
  yes('[]]', ']');
  yes('[a-]', '-', 'a');
  yes('x[', 'x['); // unclosed class is literal
});

test('braces: alternation, nesting, numeric ranges', () => {
  assert.deepEqual(expandBraces('a{b,c}d'), ['abd', 'acd']);
  assert.deepEqual(expandBraces('{a,b{1,2}}'), ['a', 'b1', 'b2']);
  assert.deepEqual(expandBraces('v{1..3}'), ['v1', 'v2', 'v3']);
  assert.deepEqual(expandBraces('{3..1}'), ['3', '2', '1']);
  assert.deepEqual(expandBraces('f{08..10}'), ['f08', 'f09', 'f10']);
  assert.deepEqual(expandBraces('{a,b}{x,y}'), ['ax', 'ay', 'bx', 'by']);
  yes('*.{js,ts}', 'a.js', 'b.ts');
  no('*.{js,ts}', 'c.py');
  yes('{src,lib/{x,y}}/*.c', 'src/a.c', 'lib/x/a.c', 'lib/y/a.c');
  no('{src,lib/{x,y}}/*.c', 'lib/z/a.c');
  yes('{abc}', '{abc}'); // no comma: literal
  yes('a{,b}', 'a', 'ab');
});

test('escapes and regex metachars are literal', () => {
  yes('a\\*b', 'a*b');
  no('a\\*b', 'aXb');
  yes('a+b(1).$x^', 'a+b(1).$x^');
  no('a.b', 'aXb');
  yes('\\{a,b\\}', '{a,b}');
});

test('negated pattern, nocase, basename, path normalization', () => {
  const c = compile('!*.log');
  assert.equal(c.negate, true);
  assert.ok(c.test('a.txt'));
  assert.ok(!c.test('a.log'));
  assert.ok(isMatch('README.MD', '*.md', { nocase: true }));
  assert.ok(isMatch('deep/dir/x.pyc', '*.pyc', { basename: true }));
  assert.ok(!isMatch('deep/dir/x.pyc', '*.pyc'));
  assert.ok(isMatch('src\\win\\a.js', 'src/**/*.js'));
  assert.ok(isMatch('./a.js', '*.js'));
  assert.ok(isMatch('a.js', './*.js'));
});

test('matchList: last match wins, ! re-includes', () => {
  const pats = ['**/*.js', '!**/*.test.js', 'keep.test.js'];
  assert.equal(matchList('src/a.js', pats), true);
  assert.equal(matchList('src/a.test.js', pats), false);
  assert.equal(matchList('keep.test.js', pats), true);
  assert.equal(matchList('a.py', pats), false);
});

test('errors', () => {
  assert.throws(() => compile(''), GlobError);
  assert.throws(() => compile('a{b,c'), /unclosed '\{'/);
  assert.throws(() => compile('ab\\'), /trailing backslash/);
  assert.throws(() => expandBraces('{1..999999}'), /too large/);
});

test('CLI: paths after --, exit codes, invert, json', () => {
  let r = run(['*.js', '--', 'a.js', 'b.py', 'c.js']);
  assert.equal(r.code, 0);
  assert.equal(r.out, 'a.js\nc.js\n');
  r = run(['*.rs', '--', 'a.js']);
  assert.equal(r.code, 1);
  assert.equal(r.out, '');
  r = run(['--invert', '*.js', '--', 'a.js', 'b.py']);
  assert.equal(r.out, 'b.py\n');
  r = run(['--json', '*.js', '!b*', '--', 'a.js', 'b.js', 'c.txt']);
  assert.deepEqual(JSON.parse(r.out), { patterns: ['*.js', '!b*'], total: 3, selected: 1, paths: ['a.js'] });
});

test('CLI: stdin, regex, expand, errors', () => {
  let r = run(['src/**'], 'src/a\nlib/b\r\nsrc/x/y\n');
  assert.equal(r.out, 'src/a\nsrc/x/y\n');
  r = run(['--regex', '*.c']);
  assert.equal(r.out, '*.c\t/^(?!\\.)[^/]*\\.c$/\n');
  r = run(['--expand', 'x{1..2}{a,b}']);
  assert.equal(r.out, 'x{1..2}{a,b}\tx1a x1b x2a x2b\n');
  r = run(['a{b']);
  assert.equal(r.code, 2);
  assert.match(r.err, /unclosed/);
  assert.equal(run([]).code, 2);
  assert.equal(run(['--bogus', 'x']).code, 2);
});

test('CLI: --walk real directory tree', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glob-match-'));
  try {
    for (const f of ['src/a.js', 'src/a.test.js', 'src/lib/b.js', '.git/HEAD', 'node_modules/x/i.js', 'README.md', '.env']) {
      fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), '');
    }
    let r = run(['--walk', dir, '**/*.js', '!**/*.test.js']);
    assert.equal(r.out, 'src/a.js\nsrc/lib/b.js\n');
    r = run(['--walk', dir, '--dot', '.*']);
    assert.equal(r.out, '.env\n');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
