#!/usr/bin/env node
'use strict';
// base-codec: encode/decode base16, base32, base32hex, base58, base64, base64url, ascii85.
// Pure JS implementations (no Buffer base64 shortcuts) so the algorithms are visible.

const ALPHA = {
  base16: '0123456789abcdef',
  base32: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
  base32hex: '0123456789ABCDEFGHIJKLMNOPQRSTUV',
  base58: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
  base64: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
  base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
};

class CodecError extends Error {}

// Generic RFC 4648 bit-packing: `bits` bits per output char, pad to block of `block` chars.
function packEncode(bytes, alpha, bits, block, pad) {
  let out = '', buf = 0, n = 0;
  for (const b of bytes) {
    buf = (buf << 8) | b; n += 8;
    while (n >= bits) { n -= bits; out += alpha[(buf >> n) & ((1 << bits) - 1)]; }
    buf &= (1 << n) - 1;
  }
  if (n > 0) out += alpha[(buf << (bits - n)) & ((1 << bits) - 1)];
  if (pad) while (out.length % block) out += '=';
  return out;
}

function packDecode(text, alpha, bits, name, caseFold) {
  let s = text.replace(/\s+/g, '').replace(/=+$/, '');
  if (caseFold) s = s.toUpperCase();
  const map = new Map([...alpha].map((c, i) => [c, i]));
  const out = []; let buf = 0, n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = map.get(s[i]);
    if (v === undefined) throw new CodecError(`${name}: invalid character '${s[i]}' at position ${i}`);
    buf = (buf << bits) | v; n += bits;
    if (n >= 8) { n -= 8; out.push((buf >> n) & 0xff); }
    buf &= (1 << n) - 1;
  }
  if (n >= bits || buf !== 0) throw new CodecError(`${name}: invalid length or non-zero trailing bits`);
  return Uint8Array.from(out);
}

// Base58 (Bitcoin alphabet): big-number base conversion; leading zero bytes map to '1'.
function b58encode(bytes) {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits = []; // little-endian base58 digits
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58; carry = (carry / 58) | 0;
    }
    while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
  }
  return '1'.repeat(zeros) + digits.reverse().map((d) => ALPHA.base58[d]).join('');
}

function b58decode(text) {
  const s = text.trim();
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  const bytes = []; // little-endian
  for (let i = zeros; i < s.length; i++) {
    let carry = ALPHA.base58.indexOf(s[i]);
    if (carry < 0) throw new CodecError(`base58: invalid character '${s[i]}' at position ${i}`);
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff; carry >>= 8;
    }
    while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  return Uint8Array.from([...new Array(zeros).fill(0), ...bytes.reverse()]);
}

// Ascii85 (Adobe variant without <~ ~> delimiters by default; 'z' for all-zero groups).
function a85encode(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4) {
    const chunk = bytes.slice(i, i + 4);
    const len = chunk.length;
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (k < len ? chunk[k] : 0);
    if (v === 0 && len === 4) { out += 'z'; continue; }
    const enc = [];
    for (let k = 0; k < 5; k++) { enc.unshift(String.fromCharCode(33 + (v % 85))); v = Math.floor(v / 85); }
    out += enc.slice(0, len + 1).join('');
  }
  return out;
}

function a85decode(text) {
  let s = text.replace(/\s+/g, '');
  if (s.startsWith('<~')) s = s.slice(2);
  if (s.endsWith('~>')) s = s.slice(0, -2);
  const out = []; let group = [];
  const flush = (g) => {
    const len = g.length;
    if (len === 1) throw new CodecError('ascii85: dangling single character in final group');
    while (g.length < 5) g.push(84);
    let v = 0;
    for (const d of g) v = v * 85 + d;
    if (v > 0xffffffff) throw new CodecError('ascii85: group value overflows 32 bits');
    const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    out.push(...b.slice(0, len - 1));
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === 'z') {
      if (group.length) throw new CodecError(`ascii85: 'z' inside a group at position ${i}`);
      out.push(0, 0, 0, 0); continue;
    }
    const d = c.charCodeAt(0) - 33;
    if (d < 0 || d > 84) throw new CodecError(`ascii85: invalid character '${c}' at position ${i}`);
    group.push(d);
    if (group.length === 5) { flush(group); group = []; }
  }
  if (group.length) flush(group);
  return Uint8Array.from(out);
}

const CODECS = {
  base16: {
    encode: (b) => packEncode(b, ALPHA.base16, 4, 1, false),
    decode: (t) => packDecode(t.toLowerCase(), ALPHA.base16, 4, 'base16', false),
  },
  base32: {
    encode: (b) => packEncode(b, ALPHA.base32, 5, 8, true),
    decode: (t) => packDecode(t, ALPHA.base32, 5, 'base32', true),
  },
  base32hex: {
    encode: (b) => packEncode(b, ALPHA.base32hex, 5, 8, true),
    decode: (t) => packDecode(t, ALPHA.base32hex, 5, 'base32hex', true),
  },
  base58: { encode: b58encode, decode: b58decode },
  base64: {
    encode: (b) => packEncode(b, ALPHA.base64, 6, 4, true),
    decode: (t) => packDecode(t, ALPHA.base64, 6, 'base64', false),
  },
  base64url: {
    encode: (b) => packEncode(b, ALPHA.base64url, 6, 4, false),
    decode: (t) => packDecode(t, ALPHA.base64url, 6, 'base64url', false),
  },
  ascii85: { encode: a85encode, decode: a85decode },
};

function encode(name, bytes) { return codec(name).encode(Uint8Array.from(bytes)); }
function decode(name, text) { return codec(name).decode(text); }
function codec(name) {
  const c = CODECS[name];
  if (!c) throw new CodecError(`unknown codec '${name}' (choose: ${Object.keys(CODECS).join(', ')})`);
  return c;
}

// Detect which codecs can decode the input cleanly (round-trip exact).
function detect(text) {
  const t = text.trim();
  const hits = [];
  for (const name of Object.keys(CODECS)) {
    try {
      const bytes = decode(name, t);
      if (!bytes.length) continue;
      const printable = bytes.every((b) => (b >= 32 && b < 127) || b === 9 || b === 10 || b === 13);
      hits.push({ codec: name, bytes: bytes.length, printable });
    } catch (_) { /* not this codec */ }
  }
  return hits;
}

const USAGE = `usage: node codec.js <encode|decode|detect|list> [codec] [text]
  text omitted -> read stdin. decode output is raw bytes (use --hex to show hex).
  options: --hex  (decode: print bytes as hex)   --json  (detect: JSON output)
exit codes: 0 ok, 1 decode error, 2 usage error`;

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks);
}

async function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const args = argv.filter((a) => !a.startsWith('--'));
  const [cmd, ...rest] = args;
  try {
    if (cmd === 'list') { console.log(Object.keys(CODECS).join('\n')); return 0; }
    if (cmd === 'detect') {
      const text = rest.length ? rest.join(' ') : (await readStdin()).toString('utf8');
      const hits = detect(text);
      if (flags.has('--json')) console.log(JSON.stringify(hits));
      else if (!hits.length) console.log('no codec decodes this input');
      else for (const h of hits) console.log(`${h.codec.padEnd(10)} ${String(h.bytes).padStart(5)} bytes${h.printable ? '  printable' : ''}`);
      return hits.length ? 0 : 1;
    }
    if (cmd !== 'encode' && cmd !== 'decode') { console.error(USAGE); return 2; }
    const [name, ...textParts] = rest;
    if (!name) { console.error(USAGE); return 2; }
    codec(name);
    if (cmd === 'encode') {
      const bytes = textParts.length ? Buffer.from(textParts.join(' '), 'utf8') : await readStdin();
      console.log(encode(name, bytes));
    } else {
      const text = textParts.length ? textParts.join(' ') : (await readStdin()).toString('utf8');
      const bytes = decode(name, text);
      if (flags.has('--hex')) console.log(encode('base16', bytes));
      else process.stdout.write(Buffer.from(bytes));
    }
    return 0;
  } catch (e) {
    if (e instanceof CodecError) {
      console.error(`error: ${e.message}`);
      return e.message.startsWith('unknown codec') ? 2 : 1;
    }
    throw e;
  }
}

module.exports = { encode, decode, detect, CODECS, CodecError };

if (require.main === module) main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
