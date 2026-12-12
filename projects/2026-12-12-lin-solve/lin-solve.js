#!/usr/bin/env node
'use strict';
// lin-solve: exact linear-system solver. Parses equations like "2x + 3y = 7",
// runs Gauss-Jordan elimination over BigInt rationals and classifies the system
// as unique / infinite (parametric) / inconsistent. Standard library only.

// ---------- exact rationals ----------
const babs = (a) => (a < 0n ? -a : a);
function gcd(a, b) { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; }

class Q {
  constructor(n, d = 1n) {
    n = BigInt(n); d = BigInt(d);
    if (d === 0n) throw new Error('division by zero');
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n, d) || 1n;
    this.n = n / g; this.d = d / g;
  }
  static parse(s) {
    const frac = /^(\d+)\/(\d+)$/.exec(s);
    if (frac) return new Q(frac[1], frac[2]);
    const dec = /^(\d*)(?:\.(\d*))?$/.exec(s);
    if (!dec || s === '' || s === '.') throw new Error(`bad number "${s}"`);
    const frac2 = dec[2] || '';
    return new Q(BigInt((dec[1] || '0') + frac2), 10n ** BigInt(frac2.length));
  }
  add(o) { return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Q(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Q(this.n * o.n, this.d * o.d); }
  div(o) { return new Q(this.n * o.d, this.d * o.n); }
  neg() { return new Q(-this.n, this.d); }
  isZero() { return this.n === 0n; }
  eq(o) { return this.n === o.n && this.d === o.d; }
  toString() { return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`; }
  toDecimal(places = 6) {
    const neg = this.n < 0n, n = babs(this.n), scale = 10n ** BigInt(places);
    let q = (n * scale * 2n + this.d) / (this.d * 2n); // round half up
    const ip = q / scale, fp = (q % scale).toString().padStart(places, '0').replace(/0+$/, '');
    const s = fp ? `${ip}.${fp}` : `${ip}`;
    return neg && s !== '0' ? `-${s}` : s;
  }
}
const ZERO = new Q(0), ONE = new Q(1);

// ---------- parser ----------
// Returns Map(var -> Q) with key '' for the constant, representing (lhs - rhs) = 0.
function parseSide(src, sign, acc, eqText) {
  const gap = /[A-Za-z_]\w*\s+[\w.]|[\d.]\s+[\d.]/.exec(src);
  if (gap) throw new Error(`cannot parse near "${gap[0]}" (missing operator?) in "${eqText}"`);
  const s = src.replace(/\s+/g, '');
  if (!s) throw new Error(`empty side in "${eqText}"`);
  const re = /([+-]?)(\d+\/\d+|\d*\.?\d*)(\*?)([A-Za-z_]\w*)?/y;
  let i = 0, first = true;
  while (i < s.length) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m || m[0] === '' || (!first && !m[1])) throw new Error(`cannot parse near "${s.slice(i)}" in "${eqText}"`);
    const [, sg, num, star, v] = m;
    if (!num && !v) throw new Error(`dangling sign near "${s.slice(i)}" in "${eqText}"`);
    if (star && (!num || !v)) throw new Error(`misplaced "*" near "${s.slice(i)}" in "${eqText}"`);
    let c = num ? Q.parse(num) : ONE;
    if (sg === '-') c = c.neg();
    if (sign < 0) c = c.neg();
    const key = v || '';
    acc.set(key, (acc.get(key) || ZERO).add(c));
    i += m[0].length; first = false;
  }
}

function parseEquation(text) {
  const parts = text.split('=');
  if (parts.length !== 2) throw new Error(`expected exactly one "=" in "${text.trim()}"`);
  const acc = new Map();
  parseSide(parts[0], 1, acc, text.trim());
  parseSide(parts[1], -1, acc, text.trim());
  return acc;
}

function splitEquations(input) {
  return input.split(/[;\n]/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);
}

// ---------- solver ----------
function solve(equations, { vars: order } = {}) {
  const parsed = equations.map(parseEquation);
  const seen = new Set();
  for (const p of parsed) for (const k of p.keys()) if (k) seen.add(k);
  const vars = order ? [...order, ...[...seen].filter((v) => !order.includes(v)).sort()] : [...seen].sort();
  const n = vars.length;
  // augmented matrix: coeffs | rhs  (sum c_i x_i + k = 0  ->  rhs = -k)
  const M = parsed.map((p) => [...vars.map((v) => p.get(v) || ZERO), (p.get('') || ZERO).neg()]);
  const pivots = [];
  let r = 0;
  for (let c = 0; c < n && r < M.length; c++) {
    let p = r;
    while (p < M.length && M[p][c].isZero()) p++;
    if (p === M.length) continue;
    [M[r], M[p]] = [M[p], M[r]];
    const inv = M[r][c];
    M[r] = M[r].map((x) => x.div(inv));
    for (let i = 0; i < M.length; i++) {
      if (i === r || M[i][c].isZero()) continue;
      const f = M[i][c];
      M[i] = M[i].map((x, j) => x.sub(f.mul(M[r][j])));
    }
    pivots.push(c); r++;
  }
  const rank = r;
  const conflict = M.findIndex((row) => row.slice(0, n).every((x) => x.isZero()) && !row[n].isZero());
  if (conflict >= 0) return { status: 'inconsistent', vars, rank, conflictRow: conflict };
  const free = vars.filter((_, c) => !pivots.includes(c));
  // each pivot var = rhs - sum(coeff * free)
  const solution = {};
  pivots.forEach((c, i) => {
    const terms = {};
    vars.forEach((v, j) => { if (!pivots.includes(j) && !M[i][j].isZero()) terms[v] = M[i][j].neg(); });
    solution[vars[c]] = { constant: M[i][n], terms };
  });
  for (const v of free) solution[v] = { constant: ZERO, terms: { [v]: ONE } };
  return { status: free.length ? 'infinite' : 'unique', vars, rank, free, solution };
}

function formatExpr({ constant, terms }, fmt = (q) => q.toString()) {
  const parts = [];
  if (!constant.isZero() || !Object.keys(terms).length) parts.push(fmt(constant));
  for (const [v, c] of Object.entries(terms)) {
    const mag = c.n < 0n ? c.neg() : c;
    const coef = mag.eq(ONE) ? '' : `${fmt(mag)}*`;
    if (!parts.length) parts.push(`${c.n < 0n ? '-' : ''}${coef}${v}`);
    else parts.push(`${c.n < 0n ? '-' : '+'} ${coef}${v}`);
  }
  return parts.join(' ');
}

// ---------- CLI ----------
const USAGE = `usage: lin-solve [options] "<eq>; <eq>; ..."
  -f, --file <path>    read equations from file (one per line or ';'-separated, # comments)
  -                    read from stdin
  --decimal [N]        also show decimal values (N places, default 6)
  --vars a,b,c         variable order (default: alphabetical)
  --json               JSON output
exit: 0 unique, 2 infinitely many, 3 inconsistent, 4 parse/usage error`;

function main(argv, io = { out: (s) => process.stdout.write(s + '\n'), err: (s) => process.stderr.write(s + '\n'), readFile: (p) => require('fs').readFileSync(p, 'utf8') }) {
  let json = false, places = null, order = null; const srcs = [];
  try {
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '-h' || a === '--help') { io.out(USAGE); return 0; }
      else if (a === '--json') json = true;
      else if (a === '--decimal') { places = /^\d+$/.test(argv[i + 1] || '') ? +argv[++i] : 6; }
      else if (a === '--vars') order = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
      else if (a === '-f' || a === '--file') srcs.push(io.readFile(argv[++i]));
      else if (a === '-') srcs.push(io.readFile(0));
      else srcs.push(a);
    }
    const eqs = splitEquations(srcs.join('\n'));
    if (!eqs.length) { io.err(USAGE); return 4; }
    const res = solve(eqs, { vars: order });
    const code = { unique: 0, infinite: 2, inconsistent: 3 }[res.status];
    if (json) {
      const o = { status: res.status, equations: eqs.length, vars: res.vars, rank: res.rank };
      if (res.solution) {
        o.free = res.free;
        o.solution = Object.fromEntries(res.vars.map((v) => [v, formatExpr(res.solution[v])]));
        if (places !== null && res.status === 'unique') o.decimal = Object.fromEntries(res.vars.map((v) => [v, Number(res.solution[v].constant.toDecimal(places))]));
      }
      io.out(JSON.stringify(o, null, 2));
      return code;
    }
    io.out(`${eqs.length} equation(s), ${res.vars.length} unknown(s), rank ${res.rank}: ${res.status}`);
    if (res.status === 'inconsistent') { io.out('  equations contradict each other (reduces to 0 = nonzero)'); return code; }
    if (res.free.length) io.out(`  free: ${res.free.join(', ')}`);
    const w = Math.max(...res.vars.map((v) => v.length));
    for (const v of res.vars) {
      if (res.free.includes(v)) continue;
      const s = res.solution[v];
      let line = `  ${v.padEnd(w)} = ${formatExpr(s)}`;
      if (places !== null && !Object.keys(s.terms).length && s.constant.d !== 1n) line += `  (~${s.constant.toDecimal(places)})`;
      io.out(line);
    }
    return code;
  } catch (e) {
    io.err(`lin-solve: ${e.message}`);
    return 4;
  }
}

module.exports = { Q, parseEquation, splitEquations, solve, formatExpr, main };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
