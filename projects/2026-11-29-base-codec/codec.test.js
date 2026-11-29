'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');
const { encode, decode, detect, CODECS, CodecError } = require('./codec.js');

const b = (s) => Buffer.from(s, 'utf8');
const str = (u8) => Buffer.from(u8).toString('utf8');

// RFC 4648 section 10 test vectors
const RFC = ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'];
const V = {
  base16: ['', '66', '666f', '666f6f', '666f6f62', '666f6f6261', '666f6f626172'],
  base32: ['', 'MY======', 'MZXQ====', 'MZXW6===', 'MZXW6YQ=', 'MZXW6YTB', 'MZXW6YTBOI======'],
  base32hex: ['', 'CO======', 'CPNG====', 'CPNMU===', 'CPNMUOG=', 'CPNMUOJ1', 'CPNMUOJ1E8======'],
  base64: ['', 'Zg==', 'Zm8=', 'Zm9v', 'Zm9vYg==', 'Zm9vYmE=', 'Zm9vYmFy'],
};

for (const [name, vecs] of Object.entries(V)) {
  test(`${name} RFC 4648 vectors`, () => {
    RFC.forEach((input, i) => {
      assert.strictEqual(encode(name, b(input)), vecs[i]);
      assert.strictEqual(str(decode(name, vecs[i])), input);
    });
  });
}

test('base64 matches Buffer for random data, base64url unpadded', () => {
  for (let n = 0; n < 50; n++) {
    const data = Buffer.from(Array.from({ length: n }, (_, i) => (i * 97 + n * 31) & 255));
    assert.strictEqual(encode('base64', data), data.toString('base64'));
    assert.strictEqual(encode('base64url', data), data.toString('base64url'));
  }
});

test('base58 known vectors and leading zeros', () => {
  assert.strictEqual(encode('base58', b('Hello World!')), '2NEpo7TZRRrLZSi2U');
  assert.strictEqual(encode('base58', [0, 0, 1]), '112');
  assert.deepStrictEqual([...decode('base58', '112')], [0, 0, 1]);
  assert.strictEqual(encode('base58', []), '');
});

test('ascii85 known vector and z shortcut', () => {
  assert.strictEqual(encode('ascii85', b('Man ')), '9jqo^');
  assert.strictEqual(encode('ascii85', [0, 0, 0, 0]), 'z');
  assert.strictEqual(str(decode('ascii85', '<~87cURD]i,"Ebo80~>')), 'Hello World!');
  assert.strictEqual(encode('ascii85', b('Hello World!')), '87cURD]i,"Ebo80');
});

test('round-trip every codec on binary data', () => {
  const data = Uint8Array.from({ length: 257 }, (_, i) => (i * 131) & 255);
  for (const name of Object.keys(CODECS)) {
    for (const len of [0, 1, 2, 3, 4, 5, 7, 33, 257]) {
      const slice = data.slice(0, len);
      assert.deepStrictEqual([...decode(name, encode(name, slice))], [...slice], `${name} len ${len}`);
    }
  }
});

test('decode errors are CodecError with position', () => {
  assert.throws(() => decode('base64', 'Zm9v!'), (e) => e instanceof CodecError && /position 4/.test(e.message));
  assert.throws(() => decode('base58', '0OIl'), CodecError);
  assert.throws(() => decode('base64', 'Zh'), /trailing bits/);
  assert.throws(() => decode('base16', 'abc'), CodecError);
  assert.throws(() => decode('ascii85', 'ab~c'), CodecError);
  assert.throws(() => decode('nope', 'x'), /unknown codec/);
});

test('detect finds base64 for padded input', () => {
  const hits = detect('aGVsbG8gd29ybGQ=');
  const names = hits.map((h) => h.codec);
  assert.ok(names.includes('base64'));
  assert.ok(!names.includes('base16'));
  assert.ok(hits.find((h) => h.codec === 'base64').printable);
});

test('CLI encode/decode and exit codes', () => {
  const cli = path.join(__dirname, 'codec.js');
  assert.strictEqual(execFileSync('node', [cli, 'encode', 'base32', 'hi']).toString().trim(), 'NBUQ====');
  assert.strictEqual(execFileSync('node', [cli, 'decode', 'base64', 'aGk=']).toString(), 'hi');
  assert.strictEqual(execFileSync('node', [cli, 'decode', 'base64', 'aGk=', '--hex']).toString().trim(), '6869');
  assert.strictEqual(execFileSync('node', [cli, 'encode', 'base64'], { input: 'hi' }).toString().trim(), 'aGk=');
  assert.strictEqual(spawnSync('node', [cli, 'decode', 'base64', '@@']).status, 1);
  assert.strictEqual(spawnSync('node', [cli, 'encode', 'rot13', 'x']).status, 2);
  assert.strictEqual(spawnSync('node', [cli]).status, 2);
});
