'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCommit, parseOneline, parseGitRecords, bumpLevel, nextVersion, render, main } = require('./changelog.js');

function sink() { let s = ''; return { write: (x) => { s += x; }, get text() { return s; } }; }
function run(argv, input = '') {
  const out = sink(); const err = sink();
  const code = main(argv, { stdin: () => input, out, err, cwd: process.cwd() });
  return { code, out: out.text, err: err.text };
}

test('parseCommit handles type, scope, bang', () => {
  assert.deepEqual(parseCommit('abc1234', 'feat(api)!: drop v1 routes'), {
    hash: 'abc1234', type: 'feat', scope: 'api', description: 'drop v1 routes', breaking: true, breakingNote: 'drop v1 routes',
  });
  const c = parseCommit('', 'Fix: lower-cased type');
  assert.equal(c.type, 'fix');
  assert.equal(c.scope, null);
  assert.equal(parseCommit('', 'Merge branch main'), null);
  assert.equal(parseCommit('', 'feat:no space'), null);
});

test('BREAKING CHANGE footer in body marks breaking', () => {
  const c = parseCommit('h', 'refactor(db): rename table', 'details\n\nBREAKING CHANGE: users table is now accounts');
  assert.equal(c.breaking, true);
  assert.equal(c.breakingNote, 'users table is now accounts');
  assert.equal(parseCommit('h', 'fix: x', 'BREAKING-CHANGE: hyphen form').breaking, true);
});

test('parseOneline splits conventional and skipped', () => {
  const r = parseOneline('a1b2c3d feat: one\n\ne4f5a6b WIP stuff\nfix(ui): two\r\n');
  assert.equal(r.commits.length, 2);
  assert.equal(r.commits[0].hash, 'a1b2c3d');
  assert.equal(r.commits[1].hash, '');
  assert.deepEqual(r.skipped, ['WIP stuff']);
});

test('parseGitRecords reads unit/record separators', () => {
  const text = '1234567890abcdef\x1ffeat: a\x1f\x1e\n' + 'fedcba9876543210\x1ffix: b\x1fBREAKING CHANGE: boom\n\x1e\n';
  const r = parseGitRecords(text);
  assert.equal(r.commits.length, 2);
  assert.equal(r.commits[0].hash, '1234567');
  assert.equal(r.commits[1].breaking, true);
});

test('bumpLevel precedence', () => {
  const p = (s) => parseOneline(s).commits;
  assert.equal(bumpLevel(p('docs: x\nchore: y')), 'none');
  assert.equal(bumpLevel(p('perf: x')), 'patch');
  assert.equal(bumpLevel(p('fix: x\nfeat: y')), 'minor');
  assert.equal(bumpLevel(p('fix: x\nchore!: y')), 'major');
});

test('nextVersion incl. pre-1.0 and v prefix', () => {
  assert.equal(nextVersion('1.4.2', 'major'), '2.0.0');
  assert.equal(nextVersion('v1.4.2', 'minor'), 'v1.5.0');
  assert.equal(nextVersion('1.4.2', 'patch'), '1.4.3');
  assert.equal(nextVersion('1.4.2', 'none'), '1.4.2');
  assert.equal(nextVersion('0.3.1', 'major'), '0.4.0');
  assert.equal(nextVersion('0.3.1', 'minor'), '0.3.2');
  assert.equal(nextVersion('2.0.0-rc.1', 'patch'), '2.0.1');
  assert.throws(() => nextVersion('1.2', 'patch'), /invalid version/);
});

test('render groups, hides minor types unless --all', () => {
  const commits = parseOneline('aaaaaaa feat(z): zed\nbbbbbbb feat(a): ay\nccccccc docs: readme\nddddddd fix!: crash').commits;
  const md = render(commits, { title: '1.0.0', hashes: true });
  assert.match(md, /^## 1\.0\.0\n/);
  assert.match(md, /### BREAKING CHANGES\n\n- crash\n/);
  assert.ok(md.indexOf('**a:** ay') < md.indexOf('**z:** zed'));
  assert.match(md, /- crash \(ddddddd\)/);
  assert.doesNotMatch(md, /Documentation/);
  assert.match(render(commits, { all: true }), /### Documentation\n\n- readme/);
  assert.match(render(parseOneline('wip: x').commits, { all: true }), /### Other \(wip\)/);
  assert.match(render([], { title: 'X' }), /_No notable changes._/);
});

test('CLI: stdin, --from, exit codes', () => {
  const r = run(['--from', 'v2.1.0'], 'abc1234 feat: new\nnot conventional\n');
  assert.equal(r.code, 0);
  assert.match(r.out, /^## v2\.2\.0/);
  assert.match(r.err, /1 non-conventional/);
  assert.match(r.err, /bump: minor \(v2\.1\.0 -> v2\.2\.0\)/);
  assert.equal(run(['--strict'], 'feat: a\nbad\n').code, 1);
  assert.equal(run([], 'nothing here\n').code, 1);
  assert.equal(run(['--bogus']).code, 2);
  assert.equal(run(['--from', 'x.y'], 'feat: a').code, 2);
});

test('CLI: --json output', () => {
  const r = run(['--json', '--from', '1.0.0'], 'fix: a\n');
  const j = JSON.parse(r.out);
  assert.equal(j.bump, 'patch');
  assert.equal(j.next, '1.0.1');
  assert.equal(j.commits[0].type, 'fix');
});

test('CLI: --git reads this repository', () => {
  const r = run(['--git', 'HEAD~3..HEAD', '--json']);
  assert.equal(r.code === 0 || r.code === 1, true);
  const j = JSON.parse(r.out);
  assert.equal(j.commits.length + j.skipped.length, 3);
});
