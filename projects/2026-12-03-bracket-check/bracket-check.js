#!/usr/bin/env node
'use strict';
// bracket-check: find unbalanced (), [], {} in source files.
// Skips brackets inside strings and comments, using a small per-language lexer.

const fs = require('node:fs');
const path = require('node:path');

const PAIRS = { '(': ')', '[': ']', '{': '}' };
const CLOSERS = { ')': '(', ']': '[', '}': '{' };

// Lexer rules per language family.
const LANGS = {
  c: { line: ['//'], block: [['/*', '*/']], quotes: ['"', "'"], template: '`' },
  py: { line: ['#'], block: [], quotes: ['"""', "'''", '"', "'"], template: null },
  sh: { line: ['#'], block: [], quotes: ['"', "'"], template: null },
  plain: { line: [], block: [], quotes: [], template: null },
};

const EXT_LANG = {
  '.js': 'c', '.mjs': 'c', '.cjs': 'c', '.ts': 'c', '.tsx': 'c', '.jsx': 'c',
  '.c': 'c', '.h': 'c', '.cpp': 'c', '.hpp': 'c', '.java': 'c', '.go': 'c',
  '.rs': 'c', '.cs': 'c', '.kt': 'c', '.swift': 'c', '.php': 'c', '.json': 'c',
  '.py': 'py', '.rb': 'sh', '.sh': 'sh', '.bash': 'sh', '.yml': 'sh', '.yaml': 'sh',
  '.toml': 'sh', '.r': 'sh', '.pl': 'sh',
};

function langFor(file) {
  return EXT_LANG[path.extname(file).toLowerCase()] || 'plain';
}

function check(text, lang = 'c') {
  const rules = LANGS[lang];
  if (!rules) throw new Error(`unknown lang: ${lang}`);
  const errors = [];
  const stack = []; // { ch, line, col } ; ch '${' marks a template interpolation
  let i = 0, line = 1, col = 1;

  const at = (s) => text.startsWith(s, i);
  const advance = (n) => {
    for (let k = 0; k < n && i < text.length; k++) {
      if (text[i] === '\n') { line++; col = 1; } else col++;
      i++;
    }
  };

  // Scan a quoted string starting at i (i points at the opening quote).
  // Returns 'interp' if a template hit `${`, 'done' if closed, 'eof' otherwise.
  function scanString(q, multi, isTemplate, sLine, sCol) {
    while (i < text.length) {
      const c = text[i];
      if (c === '\\') { advance(2); continue; }
      if (at(q)) { advance(q.length); return 'done'; }
      if (isTemplate && at('${')) { advance(2); return 'interp'; }
      if (c === '\n' && !multi) {
        errors.push({ type: 'unterminated-string', line: sLine, col: sCol, char: q });
        return 'done';
      }
      advance(1);
    }
    errors.push({ type: 'unterminated-string', line: sLine, col: sCol, char: q });
    return 'eof';
  }

  function enterTemplate(sLine, sCol) {
    const r = scanString(rules.template, true, true, sLine, sCol);
    if (r === 'interp') stack.push({ ch: '${', line: sLine, col: sCol, tLine: sLine, tCol: sCol });
  }

  outer: while (i < text.length) {
    for (const lc of rules.line) {
      if (at(lc)) { while (i < text.length && text[i] !== '\n') advance(1); continue outer; }
    }
    for (const [open, close] of rules.block) {
      if (at(open)) {
        const sLine = line, sCol = col;
        advance(open.length);
        while (i < text.length && !at(close)) advance(1);
        if (i >= text.length) errors.push({ type: 'unterminated-comment', line: sLine, col: sCol, char: open });
        else advance(close.length);
        continue outer;
      }
    }
    if (rules.template && at(rules.template)) {
      const sLine = line, sCol = col;
      advance(1);
      enterTemplate(sLine, sCol);
      continue;
    }
    for (const q of rules.quotes) {
      if (at(q)) {
        const sLine = line, sCol = col;
        advance(q.length);
        scanString(q, q.length === 3, false, sLine, sCol);
        continue outer;
      }
    }
    const c = text[i];
    if (PAIRS[c]) {
      stack.push({ ch: c, line, col });
    } else if (CLOSERS[c]) {
      const top = stack[stack.length - 1];
      if (c === '}' && top && top.ch === '${') {
        stack.pop();
        advance(1);
        enterTemplate(top.tLine, top.tCol);
        continue;
      }
      if (!top) {
        errors.push({ type: 'unexpected-closer', line, col, char: c });
      } else if (top.ch !== CLOSERS[c]) {
        const expected = top.ch === '${' ? '}' : PAIRS[top.ch];
        errors.push({ type: 'mismatch', line, col, char: c, expected,
          openedAt: { line: top.line, col: top.col, char: top.ch } });
        stack.pop();
      } else {
        stack.pop();
      }
    }
    advance(1);
  }
  for (const f of stack) {
    errors.push({ type: 'unclosed', line: f.line, col: f.col, char: f.ch });
  }
  errors.sort((a, b) => a.line - b.line || a.col - b.col);
  return { ok: errors.length === 0, errors, maxDepthUnclosed: stack.length };
}

function describe(e) {
  switch (e.type) {
    case 'unexpected-closer': return `unexpected '${e.char}' with nothing open`;
    case 'mismatch': return `'${e.char}' closes '${e.openedAt.char}' from ${e.openedAt.line}:${e.openedAt.col}, expected '${e.expected}'`;
    case 'unclosed': return `'${e.char}' never closed`;
    case 'unterminated-string': return `string starting with ${e.char} not terminated`;
    case 'unterminated-comment': return `comment starting with ${e.char} not terminated`;
    default: return e.type;
  }
}

const USAGE = `usage: bracket-check [--lang c|py|sh|plain] [--json] [-q] [file ...]
  Reads stdin when no files given. Language auto-detected from extension.
  Exit: 0 balanced, 1 problems found, 2 usage/IO error.`;

function main(argv, io = { stdout: process.stdout, stderr: process.stderr, stdin: () => fs.readFileSync(0, 'utf8') }) {
  let lang = null, json = false, quiet = false;
  const files = [];
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === '--lang') { lang = argv[++k]; if (!LANGS[lang]) { io.stderr.write(`unknown lang: ${lang}\n${USAGE}\n`); return 2; } }
    else if (a === '--json') json = true;
    else if (a === '-q' || a === '--quiet') quiet = true;
    else if (a === '-h' || a === '--help') { io.stdout.write(USAGE + '\n'); return 0; }
    else if (a.startsWith('-') && a !== '-') { io.stderr.write(`unknown option: ${a}\n${USAGE}\n`); return 2; }
    else files.push(a);
  }
  if (files.length === 0) files.push('-');
  const results = [];
  for (const f of files) {
    let text;
    try { text = f === '-' ? io.stdin() : fs.readFileSync(f, 'utf8'); }
    catch (err) { io.stderr.write(`bracket-check: ${f}: ${err.code || err.message}\n`); return 2; }
    const l = lang || (f === '-' ? 'c' : langFor(f));
    const r = check(text, l);
    results.push({ file: f === '-' ? '<stdin>' : f, lang: l, ok: r.ok, errors: r.errors });
  }
  if (json) io.stdout.write(JSON.stringify(results, null, 2) + '\n');
  else {
    for (const r of results) {
      if (r.ok) { if (!quiet) io.stdout.write(`${r.file}: ok\n`); continue; }
      for (const e of r.errors) io.stdout.write(`${r.file}:${e.line}:${e.col}: ${e.type}: ${describe(e)}\n`);
    }
  }
  return results.every((r) => r.ok) ? 0 : 1;
}

module.exports = { check, langFor, describe, main };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
