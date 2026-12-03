#!/usr/bin/env node
'use strict';
// loc-count: cloc-style counter of blank, comment and code lines per language.
// Standard library only. Handles line comments, block comments (optionally
// nested) and string literals so "//" inside a string is not a comment.

const fs = require('node:fs');
const path = require('node:path');

const C_LIKE = { line: ['//'], block: [['/*', '*/']], strings: ['"', "'"] };
const LANGS = {
  JavaScript: { ext: ['.js', '.mjs', '.cjs', '.jsx'], ...C_LIKE, strings: ['"', "'", '`'] },
  TypeScript: { ext: ['.ts', '.tsx'], ...C_LIKE, strings: ['"', "'", '`'] },
  C: { ext: ['.c', '.h'], ...C_LIKE },
  'C++': { ext: ['.cpp', '.cc', '.hpp', '.cxx'], ...C_LIKE },
  Java: { ext: ['.java'], ...C_LIKE },
  Go: { ext: ['.go'], ...C_LIKE, strings: ['"', '`'] },
  Rust: { ext: ['.rs'], ...C_LIKE, strings: ['"'], nested: true },
  CSS: { ext: ['.css'], line: [], block: [['/*', '*/']], strings: ['"', "'"] },
  Python: { ext: ['.py'], line: ['#'], block: [['"""', '"""'], ["'''", "'''"]], strings: ['"', "'"] },
  Shell: { ext: ['.sh', '.bash'], line: ['#'], block: [], strings: ['"', "'"] },
  Ruby: { ext: ['.rb'], line: ['#'], block: [['=begin', '=end']], strings: ['"', "'"] },
  SQL: { ext: ['.sql'], line: ['--'], block: [['/*', '*/']], strings: ["'"] },
  HTML: { ext: ['.html', '.htm', '.xml', '.svg'], line: [], block: [['<!--', '-->']], strings: [] },
  YAML: { ext: ['.yml', '.yaml'], line: ['#'], block: [], strings: ['"', "'"] },
  Markdown: { ext: ['.md'], line: [], block: [['<!--', '-->']], strings: [] },
  JSON: { ext: ['.json'], line: [], block: [], strings: ['"'] },
};
const EXT_MAP = new Map();
for (const [name, def] of Object.entries(LANGS)) for (const e of def.ext) EXT_MAP.set(e, name);
const DEFAULT_SKIP = new Set(['.git', 'node_modules', '.hg', '.svn', 'dist', 'build', '__pycache__', '.venv', 'venv']);

function langFor(file) {
  return EXT_MAP.get(path.extname(file).toLowerCase()) || null;
}

/** Count lines of `text` using language definition `def`. Returns {blank, comment, code}. */
function countText(text, def) {
  const res = { blank: 0, comment: 0, code: 0 };
  if (text === '') return res;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  let depth = 0; // block comment depth
  let close = null; // active block closer
  let open = null; // active block opener (for nesting)
  let str = null; // active multi-line string quote (only backtick-style survive lines)
  for (const line of lines) {
    let hasCode = false, hasComment = false;
    let i = 0;
    if (line.trim() === '' && depth === 0 && str === null) { res.blank++; continue; }
    while (i < line.length) {
      if (depth > 0) {
        hasComment = true;
        if (def.nested && line.startsWith(open, i)) { depth++; i += open.length; continue; }
        if (line.startsWith(close, i)) { depth--; i += close.length; if (depth === 0) close = open = null; continue; }
        i++; continue;
      }
      if (str !== null) {
        hasCode = true;
        if (line[i] === '\\') { i += 2; continue; }
        if (line[i] === str) str = null;
        i++; continue;
      }
      const ch = line[i];
      if (ch === ' ' || ch === '\t') { i++; continue; }
      const lc = def.line.find((t) => line.startsWith(t, i));
      if (lc) { hasComment = true; break; }
      const bc = def.block.find(([o]) => line.startsWith(o, i));
      if (bc) {
        // Python docstrings count as comments only when they start the statement.
        if (def.line[0] === '#' && bc[0].length === 3 && hasCode) { hasCode = true; str = null; }
        else { depth = 1; open = bc[0]; close = bc[1]; hasComment = true; i += bc[0].length; continue; }
      }
      if (def.strings.includes(ch)) { str = ch; hasCode = true; i++; continue; }
      hasCode = true; i++;
    }
    // Ordinary quotes do not span lines (except backtick templates).
    if (str !== null && str !== '`') str = null;
    if (hasCode) res.code++;
    else if (hasComment) res.comment++;
    else res.blank++;
  }
  return res;
}

function walk(target, skip, out) {
  let st;
  try { st = fs.statSync(target); } catch (e) { throw new Error(`cannot read ${target}: ${e.code}`); }
  if (st.isFile()) { out.push(target); return out; }
  for (const ent of fs.readdirSync(target, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (ent.isDirectory()) { if (!skip.has(ent.name)) walk(path.join(target, ent.name), skip, out); }
    else if (ent.isFile()) out.push(path.join(target, ent.name));
  }
  return out;
}

/** Count all recognised files under `targets`. Returns {files:[...], langs:{...}, total}. */
function countPaths(targets, opts = {}) {
  const skip = new Set([...DEFAULT_SKIP, ...(opts.exclude || [])]);
  const files = [];
  const langs = {};
  const total = { files: 0, blank: 0, comment: 0, code: 0 };
  for (const t of targets) {
    for (const f of walk(t, skip, [])) {
      const lang = langFor(f);
      if (!lang || (opts.only && !opts.only.includes(lang))) continue;
      const buf = fs.readFileSync(f);
      if (buf.includes(0)) continue; // binary
      const c = countText(buf.toString('utf8'), LANGS[lang]);
      files.push({ file: f, lang, ...c });
      const l = (langs[lang] ||= { files: 0, blank: 0, comment: 0, code: 0 });
      for (const o of [l, total]) { o.files++; o.blank += c.blank; o.comment += c.comment; o.code += c.code; }
    }
  }
  return { files, langs, total };
}

function table(rows, head) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const fmt = (r) => r.map((c, i) => (i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i]))).join('  ');
  const sep = '-'.repeat(w.reduce((a, b) => a + b + 2, -2));
  return [fmt(head), sep, ...rows.slice(0, -1).map(fmt), sep, fmt(rows[rows.length - 1])].join('\n');
}

function render(result, opts = {}) {
  const key = opts.sort || 'code';
  const sorter = key === 'name' ? (a, b) => a[0].localeCompare(b[0]) : (a, b) => b[1][key] - a[1][key] || a[0].localeCompare(b[0]);
  const t = result.total;
  if (opts.byFile) {
    const rows = result.files.map((f) => [f.file, f]).sort(sorter)
      .map(([n, f]) => [n.split(path.sep).join('/'), f.lang, f.blank, f.comment, f.code]);
    rows.push(['TOTAL', `${t.files} files`, t.blank, t.comment, t.code]);
    return table(rows, ['File', 'Language', 'Blank', 'Comment', 'Code']);
  }
  const rows = Object.entries(result.langs).sort(sorter).map(([n, l]) => [n, l.files, l.blank, l.comment, l.code]);
  rows.push(['TOTAL', t.files, t.blank, t.comment, t.code]);
  return table(rows, ['Language', 'Files', 'Blank', 'Comment', 'Code']);
}

const USAGE = `usage: loc.js [options] [path ...]
  --by-file          one row per file instead of per language
  --json             machine-readable output
  --sort KEY         code|comment|blank|files|name (default code)
  --exclude DIR      skip directory name (repeatable; .git, node_modules... skipped by default)
  --only LANG        count only this language (repeatable)
  --langs            list supported languages and extensions
exit codes: 0 ok, 1 no recognised files, 2 usage/IO error`;

function main(argv, out = process.stdout, err = process.stderr) {
  const opts = { exclude: [], only: null };
  const targets = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const need = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    try {
      if (a === '-h' || a === '--help') { out.write(USAGE + '\n'); return 0; }
      else if (a === '--json') opts.json = true;
      else if (a === '--by-file') opts.byFile = true;
      else if (a === '--langs') {
        for (const [n, d] of Object.entries(LANGS)) out.write(`${n.padEnd(11)} ${d.ext.join(' ')}\n`);
        return 0;
      } else if (a === '--sort') {
        opts.sort = need();
        if (!['code', 'comment', 'blank', 'files', 'name'].includes(opts.sort)) throw new Error(`bad --sort ${opts.sort}`);
      } else if (a === '--exclude') opts.exclude.push(need());
      else if (a === '--only') {
        const l = need();
        const real = Object.keys(LANGS).find((k) => k.toLowerCase() === l.toLowerCase());
        if (!real) throw new Error(`unknown language ${l}`);
        (opts.only ||= []).push(real);
      } else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
      else targets.push(a);
    } catch (e) { err.write(`loc: ${e.message}\n${USAGE}\n`); return 2; }
  }
  if (opts.sort === 'files' && opts.byFile) opts.sort = 'code';
  let result;
  try { result = countPaths(targets.length ? targets : ['.'], opts); }
  catch (e) { err.write(`loc: ${e.message}\n`); return 2; }
  if (opts.json) out.write(JSON.stringify(result, null, 2) + '\n');
  else if (result.total.files) out.write(render(result, opts) + '\n');
  else err.write('loc: no recognised source files\n');
  return result.total.files ? 0 : 1;
}

module.exports = { countText, countPaths, render, main, LANGS, langFor };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
