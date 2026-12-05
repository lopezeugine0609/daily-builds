#!/usr/bin/env node
'use strict';
// changelog-gen: build a Markdown changelog from Conventional Commits and
// suggest the next semantic version. Standard library only.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const SECTIONS = [
  ['feat', 'Features'],
  ['fix', 'Bug Fixes'],
  ['perf', 'Performance'],
  ['revert', 'Reverts'],
  ['refactor', 'Refactoring'],
  ['docs', 'Documentation'],
  ['build', 'Build System'],
  ['ci', 'CI'],
  ['test', 'Tests'],
  ['style', 'Style'],
  ['chore', 'Chores'],
];
const DEFAULT_TYPES = new Set(['feat', 'fix', 'perf', 'revert']);
const HEADER_RE = /^(\w+)(?:\(([^()]*)\))?(!)?:\s+(.+)$/;
const BREAKING_FOOTER_RE = /^BREAKING[ -]CHANGE:\s*(.+)$/m;

/** Parse one commit (subject + optional body) into a structured record or null. */
function parseCommit(hash, subject, body = '') {
  const m = HEADER_RE.exec(subject.trim());
  if (!m) return null;
  const [, rawType, scope, bang, description] = m;
  const footer = BREAKING_FOOTER_RE.exec(body);
  const breaking = Boolean(bang) || Boolean(footer);
  return {
    hash: hash || '',
    type: rawType.toLowerCase(),
    scope: scope ? scope.trim() : null,
    description: description.trim(),
    breaking,
    breakingNote: footer ? footer[1].trim() : (bang ? description.trim() : null),
  };
}

/** Parse `git log --oneline` style text: "<hash> <subject>" or bare subjects. */
function parseOneline(text) {
  const out = { commits: [], skipped: [] };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const hm = /^([0-9a-f]{7,40})\s+(.*)$/.exec(line);
    const hash = hm ? hm[1] : '';
    const subject = hm ? hm[2] : line;
    const c = parseCommit(hash, subject);
    if (c) out.commits.push(c); else out.skipped.push(subject);
  }
  return out;
}

/** Parse records produced by our git format: hash \x1f subject \x1f body \x1e. */
function parseGitRecords(text) {
  const out = { commits: [], skipped: [] };
  for (const rec of text.split('\x1e')) {
    if (!rec.trim()) continue;
    const [hash, subject = '', body = ''] = rec.replace(/^\s+/, '').split('\x1f');
    const c = parseCommit(hash.slice(0, 7), subject, body);
    if (c) out.commits.push(c); else out.skipped.push(subject.trim());
  }
  return out;
}

function readGit(range, cwd) {
  const args = ['log', '--no-merges', '--format=%H%x1f%s%x1f%b%x1e'];
  if (range) args.push(range);
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 });
}

/** Determine bump level: major > minor > patch > none. */
function bumpLevel(commits) {
  if (commits.some((c) => c.breaking)) return 'major';
  if (commits.some((c) => c.type === 'feat')) return 'minor';
  if (commits.some((c) => c.type === 'fix' || c.type === 'perf')) return 'patch';
  return 'none';
}

/** Apply a bump. Pre-1.0 versions shift down one level (major->minor, minor->patch). */
function nextVersion(version, level) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version);
  if (!m) throw new Error(`invalid version: ${version}`);
  let [maj, min, pat] = m.slice(1).map(Number);
  let lvl = level;
  if (maj === 0 && lvl === 'major') lvl = 'minor';
  else if (maj === 0 && lvl === 'minor') lvl = 'patch';
  if (lvl === 'major') { maj += 1; min = 0; pat = 0; }
  else if (lvl === 'minor') { min += 1; pat = 0; }
  else if (lvl === 'patch') { pat += 1; }
  const prefix = version.startsWith('v') ? 'v' : '';
  return `${prefix}${maj}.${min}.${pat}`;
}

function formatEntry(c, showHash) {
  const scope = c.scope ? `**${c.scope}:** ` : '';
  const hash = showHash && c.hash ? ` (${c.hash})` : '';
  return `- ${scope}${c.description}${hash}`;
}

/** Render Markdown. opts: { title, all, hashes } */
function render(commits, opts = {}) {
  const lines = [];
  if (opts.title) lines.push(`## ${opts.title}`, '');
  const breaking = commits.filter((c) => c.breaking);
  if (breaking.length) {
    lines.push('### BREAKING CHANGES', '');
    for (const c of breaking) {
      const scope = c.scope ? `**${c.scope}:** ` : '';
      lines.push(`- ${scope}${c.breakingNote}`);
    }
    lines.push('');
  }
  const known = new Set(SECTIONS.map(([t]) => t));
  const sections = SECTIONS.slice();
  if (opts.all) {
    const extra = [...new Set(commits.map((c) => c.type).filter((t) => !known.has(t)))].sort();
    for (const t of extra) sections.push([t, `Other (${t})`]);
  }
  for (const [type, heading] of sections) {
    if (!opts.all && !DEFAULT_TYPES.has(type)) continue;
    const group = commits.filter((c) => c.type === type);
    if (!group.length) continue;
    group.sort((a, b) => (a.scope || '').localeCompare(b.scope || ''));
    lines.push(`### ${heading}`, '');
    for (const c of group) lines.push(formatEntry(c, opts.hashes));
    lines.push('');
  }
  if (lines.length === 0 || (opts.title && lines.length === 2)) lines.push('_No notable changes._', '');
  return lines.join('\n').replace(/\n+$/, '\n');
}

const USAGE = `usage: changelog.js [options]
  (no input flag)       read "git log --oneline" text from stdin
  --git [RANGE]         read commits from git (e.g. v1.2.0..HEAD); includes bodies
  --file PATH           read oneline text from a file
  --from VERSION        current version; prints next version and uses it as title
  --title TEXT          section title (default: next version, else "Unreleased")
  --all                 include docs/chore/ci/test/style/refactor/build/other types
  --hashes              append short hashes
  --json                emit JSON instead of Markdown
  --strict              exit 1 if any non-conventional commits were found
exit codes: 0 ok, 1 strict violation or no conventional commits, 2 usage/input error`;

function parseArgs(argv) {
  const o = { all: false, hashes: false, json: false, strict: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const need = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--git') {
      o.git = true;
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) o.range = argv[++i];
    } else if (a === '--file') o.file = need();
    else if (a === '--from') o.from = need();
    else if (a === '--title') o.title = need();
    else if (a === '--all') o.all = true;
    else if (a === '--hashes') o.hashes = true;
    else if (a === '--json') o.json = true;
    else if (a === '--strict') o.strict = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else throw new Error(`unknown option: ${a}`);
  }
  return o;
}

function main(argv, io = { stdin: () => fs.readFileSync(0, 'utf8'), out: process.stdout, err: process.stderr, cwd: process.cwd() }) {
  let o;
  try { o = parseArgs(argv); } catch (e) { io.err.write(`error: ${e.message}\n${USAGE}\n`); return 2; }
  if (o.help) { io.out.write(USAGE + '\n'); return 0; }
  let parsed;
  try {
    if (o.git) parsed = parseGitRecords(readGit(o.range, io.cwd));
    else if (o.file) parsed = parseOneline(fs.readFileSync(o.file, 'utf8'));
    else parsed = parseOneline(io.stdin());
  } catch (e) {
    io.err.write(`error: ${e.message.split('\n')[0]}\n`);
    return 2;
  }
  const level = bumpLevel(parsed.commits);
  let next = null;
  if (o.from) {
    try { next = nextVersion(o.from, level); } catch (e) { io.err.write(`error: ${e.message}\n`); return 2; }
  }
  const title = o.title || next || 'Unreleased';
  if (o.json) {
    io.out.write(JSON.stringify({ bump: level, from: o.from || null, next, commits: parsed.commits, skipped: parsed.skipped }, null, 2) + '\n');
  } else {
    io.out.write(render(parsed.commits, { title, all: o.all, hashes: o.hashes }));
    if (parsed.skipped.length) io.err.write(`note: ${parsed.skipped.length} non-conventional commit(s) skipped\n`);
    if (o.from) io.err.write(`bump: ${level} (${o.from} -> ${next})\n`);
  }
  if (parsed.commits.length === 0) return 1;
  if (o.strict && parsed.skipped.length) return 1;
  return 0;
}

module.exports = { parseCommit, parseOneline, parseGitRecords, bumpLevel, nextVersion, render, parseArgs, main };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
