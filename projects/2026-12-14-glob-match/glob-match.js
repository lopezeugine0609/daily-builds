#!/usr/bin/env node
'use strict';
// glob-match: compile shell/gitignore-style globs to regular expressions and
// match paths against them. Standard library only.
//
// Syntax supported:
//   *        any run of chars except '/'
//   ?        exactly one char except '/'
//   **       any number of path segments (only as a whole segment: a/**/b, **/x, x/**)
//   [abc]    character class; ranges [a-z]; negation [!a-z] or [^a-z]
//   {a,b}    alternation, nestable: {src,lib/{x,y}}; {1..3} numeric ranges
//   \x       escape: match x literally
// Leading-dot files are not matched by * ? [..] unless --dot is given.

const fs = require('node:fs');
const path = require('node:path');

class GlobError extends Error {}

const REGEX_SPECIAL = new Set('\\^$.|?*+()[]{}/'.split(''));
const esc = (c) => (REGEX_SPECIAL.has(c) ? '\\' + c : c);

// Find matching '}' for '{' at index i, honoring escapes and nesting.
function findBrace(p, i) {
  let depth = 0;
  for (let j = i; j < p.length; j++) {
    const c = p[j];
    if (c === '\\') { j++; continue; }
    if (c === '[') { const end = findClassEnd(p, j); if (end > 0) { j = end; continue; } }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j;
  }
  return -1;
}

// Split brace body on top-level commas.
function splitAlternatives(body) {
  const out = [];
  let depth = 0, cur = '';
  for (let j = 0; j < body.length; j++) {
    const c = body[j];
    if (c === '\\') { cur += c + (body[j + 1] ?? ''); j++; continue; }
    if (c === '{') depth++;
    if (c === '}') depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

// Expand {a,b} and {1..3} into a list of brace-free patterns.
function expandBraces(p, limit = 10000) {
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '\\') { i++; continue; }
    if (c === '[') { const end = findClassEnd(p, i); if (end > 0) { i = end; continue; } }
    if (c !== '{') continue;
    const close = findBrace(p, i);
    if (close < 0) throw new GlobError(`unclosed '{' at position ${i}`);
    const body = p.slice(i + 1, close);
    const pre = p.slice(0, i), post = p.slice(close + 1);
    let alts;
    const range = /^(-?\d+)\.\.(-?\d+)$/.exec(body);
    if (range) {
      const a = Number(range[1]), b = Number(range[2]);
      const width = /^-?0\d/.test(range[1]) || /^-?0\d/.test(range[2])
        ? Math.max(range[1].length, range[2].length) : 0;
      const step = a <= b ? 1 : -1;
      if (Math.abs(b - a) + 1 > limit) throw new GlobError('brace range too large');
      alts = [];
      for (let n = a; step > 0 ? n <= b : n >= b; n += step) alts.push(String(n).padStart(width, '0'));
    } else {
      alts = splitAlternatives(body);
      // '{abc}' with no comma is literal, like bash.
      if (alts.length === 1) alts = ['\\{' + body + '\\}'];
    }
    const result = [];
    for (const alt of alts) {
      for (const tail of expandBraces(alt + post, limit)) {
        result.push(pre + tail);
        if (result.length > limit) throw new GlobError('brace expansion too large');
      }
    }
    return result;
  }
  return [p];
}

// Return index of closing ']' for a class starting at i, or -1 if not a class.
function findClassEnd(p, i) {
  let j = i + 1;
  if (p[j] === '!' || p[j] === '^') j++;
  if (p[j] === ']') j++; // literal ']' as first member
  for (; j < p.length; j++) {
    if (p[j] === '\\') { j++; continue; }
    if (p[j] === '/') return -1;
    if (p[j] === ']') return j;
  }
  return -1;
}

function classToRegex(body) {
  let neg = false, k = 0, out = '';
  if (body[0] === '!' || body[0] === '^') { neg = true; k = 1; }
  for (; k < body.length; k++) {
    let c = body[k];
    if (c === '\\') { k++; c = body[k]; out += '\\' + c; continue; }
    if (c === '-' && out && k + 1 < body.length) { out += '-'; continue; }
    out += /[\]\\^-]/.test(c) ? '\\' + c : c;
  }
  return neg ? `(?!/)[^${out}]` : `[${out}]`;
}

// Compile one brace-free segment (no '/') to a regex fragment.
function segmentToRegex(seg, dot) {
  let out = '';
  // Guard against leading dot when the segment starts with a wildcard.
  if (!dot && seg.length && '*?['.includes(seg[0])) out += '(?!\\.)';
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (c === '\\') {
      if (i + 1 >= seg.length) throw new GlobError('trailing backslash');
      out += esc(seg[++i]);
    } else if (c === '*') {
      while (seg[i + 1] === '*') i++;
      out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '[') {
      const end = findClassEnd(seg, i);
      if (end < 0) { out += '\\['; continue; }
      out += classToRegex(seg.slice(i + 1, end));
      i = end;
    } else out += esc(c);
  }
  return out;
}

function splitSegments(p) {
  const segs = [];
  let cur = '';
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '\\') { cur += p[i] + (p[i + 1] ?? ''); i++; continue; }
    if (p[i] === '[') { const end = findClassEnd(p, i); if (end > 0) { cur += p.slice(i, end + 1); i = end; continue; } }
    if (p[i] === '/') { segs.push(cur); cur = ''; continue; }
    cur += p[i];
  }
  segs.push(cur);
  return segs;
}

// Compile a brace-free glob to a regex source string (no anchors).
function globToSource(p, dot) {
  const segs = splitSegments(p);
  const one = dot ? '[^/]*' : '(?!\\.)[^/]*'; // one whole segment
  let out = '';
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], last = i === segs.length - 1;
    if (s === '**') {
      // Middle/leading '**': zero or more whole segments, each with its slash.
      // Trailing '**': everything below (any depth, possibly empty).
      out += last ? `(?:${one}(?:/${one})*)?` : `(?:${one}/)*`;
    } else {
      out += segmentToRegex(s, dot) + (last ? '' : '/');
    }
  }
  return out;
}

function compile(pattern, opts = {}) {
  if (typeof pattern !== 'string' || pattern === '') throw new GlobError('empty pattern');
  let p = pattern, negate = false;
  if (opts.negation !== false && p.startsWith('!') && p.length > 1) { negate = true; p = p.slice(1); }
  if (opts.basename && !p.includes('/')) p = '**/' + p;
  if (p.startsWith('./')) p = p.slice(2);
  const sources = expandBraces(p).map((x) => globToSource(x, !!opts.dot));
  const unique = [...new Set(sources)];
  const body = unique.length === 1 ? unique[0] : `(?:${unique.join('|')})`;
  const regex = new RegExp(`^${body}$`, opts.nocase ? 'i' : '');
  const test = (str) => {
    const s = String(str).replace(/\\/g, '/').replace(/^\.\//, '');
    return regex.test(s) !== negate;
  };
  return { pattern, regex, negate, test, expanded: expandBraces(p) };
}

const isMatch = (str, pattern, opts) => compile(pattern, opts).test(str);

// Apply an ordered pattern list gitignore-style: last matching pattern wins,
// '!pat' re-includes. Returns true if path is selected.
function matchList(str, patterns, opts = {}) {
  let selected = false;
  for (const pat of patterns) {
    const neg = pat.startsWith('!') && pat.length > 1;
    const target = compile(neg ? pat.slice(1) : pat, { ...opts, negation: false });
    if (target.test(str)) selected = !neg;
  }
  return selected;
}

function walk(root, out = [], rel = '') {
  for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (ent.name === '.git' || ent.name === 'node_modules') continue;
    const r = rel ? rel + '/' + ent.name : ent.name;
    if (ent.isDirectory()) walk(root, out, r);
    else out.push(r);
  }
  return out;
}

const USAGE = `usage: glob-match.js [options] <pattern>... [-- path...]
  paths come after '--', or from stdin (one per line), or from --walk DIR
options:
  --regex        print compiled regex for each pattern and exit
  --expand       print brace expansion for each pattern and exit
  --walk DIR     match files under DIR (skips .git, node_modules)
  --dot          let wildcards match leading-dot names
  --nocase       case-insensitive
  --basename     patterns without '/' match at any depth (gitignore style)
  --invert       print paths that do NOT match
  --json         JSON output
exit: 0 some path selected, 1 none selected, 2 usage/pattern error`;

function main(argv, io = { stdout: process.stdout, stderr: process.stderr, stdin: null }) {
  const opts = {}; const patterns = []; let paths = null; let mode = 'match'; let json = false; let invert = false; let walkDir = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { paths = argv.slice(i + 1); break; }
    else if (a === '--regex') mode = 'regex';
    else if (a === '--expand') mode = 'expand';
    else if (a === '--dot') opts.dot = true;
    else if (a === '--nocase') opts.nocase = true;
    else if (a === '--basename') opts.basename = true;
    else if (a === '--invert') invert = true;
    else if (a === '--json') json = true;
    else if (a === '--walk') { walkDir = argv[++i]; if (!walkDir) { io.stderr.write('--walk needs DIR\n'); return 2; } }
    else if (a === '-h' || a === '--help') { io.stdout.write(USAGE + '\n'); return 0; }
    else if (a.startsWith('--')) { io.stderr.write(`unknown option ${a}\n${USAGE}\n`); return 2; }
    else patterns.push(a);
  }
  if (!patterns.length) { io.stderr.write(USAGE + '\n'); return 2; }
  try {
    if (mode !== 'match') {
      const rows = patterns.map((p) => {
        const c = compile(p, opts);
        return mode === 'regex' ? { pattern: p, regex: c.regex.toString(), negate: c.negate } : { pattern: p, expanded: c.expanded };
      });
      if (json) io.stdout.write(JSON.stringify(rows, null, 2) + '\n');
      else for (const r of rows) io.stdout.write(mode === 'regex' ? `${r.pattern}\t${r.negate ? '!' : ''}${r.regex}\n` : `${r.pattern}\t${r.expanded.join(' ')}\n`);
      return 0;
    }
    patterns.forEach((p) => compile(p.replace(/^!(?=.)/, ''), opts)); // validate early
    if (walkDir) paths = walk(walkDir).sort();
    else if (paths === null) paths = (io.stdin ?? '').split(/\r?\n/).filter(Boolean);
    const selected = paths.filter((p) => matchList(p, patterns, opts) !== invert);
    if (json) io.stdout.write(JSON.stringify({ patterns, total: paths.length, selected: selected.length, paths: selected }, null, 2) + '\n');
    else for (const p of selected) io.stdout.write(p + '\n');
    return selected.length ? 0 : 1;
  } catch (e) {
    if (e instanceof GlobError) { io.stderr.write(`glob-match: ${e.message}\n`); return 2; }
    throw e;
  }
}

module.exports = { compile, isMatch, matchList, expandBraces, GlobError, main };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const needStdin = !argv.includes('--') && !argv.includes('--walk') && !argv.includes('--regex') && !argv.includes('--expand') && !process.stdin.isTTY;
  const stdin = needStdin ? fs.readFileSync(0, 'utf8') : '';
  process.exitCode = main(argv, { stdout: process.stdout, stderr: process.stderr, stdin });
}
