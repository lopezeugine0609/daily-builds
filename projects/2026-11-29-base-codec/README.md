# base-codec

Encode/decode bytes in seven binary-to-text encodings, implemented from scratch in plain JavaScript (no `Buffer` base64 shortcuts, no npm deps):

- `base16` (hex), `base32`, `base32hex`, `base64`, `base64url`: RFC 4648 bit-packing (one generic routine, 4/5/6 bits per char, `=` padding where the RFC requires it)
- `base58`: Bitcoin alphabet, big-number base conversion, leading zero bytes become `1`
- `ascii85`: Adobe variant, `z` for all-zero groups, optional `<~ ~>` delimiters on decode

Decoding is strict: invalid characters are reported with their position, and non-zero trailing bits or bad lengths are rejected. `detect` tries every codec and lists the ones that decode the input cleanly.

## Usage

```
node codec.js <encode|decode|detect|list> [codec] [text]
```

Text omitted means read stdin. `decode` writes raw bytes; add `--hex` to print hex. `detect --json` prints JSON.
Exit codes: `0` ok, `1` decode error / nothing detected, `2` usage error or unknown codec.

```
$ node codec.js encode base32 'hello'
NBSWY3DP
$ node codec.js encode base58 'Hello World!'
2NEpo7TZRRrLZSi2U
$ node codec.js encode ascii85 'Man is'
9jqo^Bla
$ node codec.js decode base64 aGVsbG8gd29ybGQ=
hello world
$ node codec.js decode base58 2NEpo7TZRRrLZSi2U --hex
48656c6c6f20576f726c6421
$ node codec.js detect aGVsbG8gd29ybGQ=
base64        11 bytes  printable
base64url     11 bytes  printable
$ node codec.js decode base64 'Zm9v!'
error: base64: invalid character '!' at position 4
$ printf 'hi there' | node codec.js encode base64url
aGkgdGhlcmU
```

As a library:

```js
const { encode, decode, detect } = require('./codec.js');
encode('base32', Buffer.from('hi')); // 'NBUQ===='
```

## How it works

RFC 4648 encodings keep a bit buffer: push 8 bits per input byte, pop `k` bits per output character (k = 4, 5 or 6). Leftover bits are zero-filled into a final character. Decoding reverses it and requires leftover bits to be zero, so every valid string has exactly one byte sequence.

Base58 has no bit alignment (58 is not a power of 2). It treats the input as one big base-256 number and repeatedly carries into a base-58 digit array.

Ascii85 packs 4 bytes into a 32-bit value and writes 5 base-85 digits (chars `!`..`u`). A short final group of n bytes writes n+1 digits.

## Tests

```
node --test
```

11 tests: RFC 4648 section 10 vectors, base64/base64url checked against Node's `Buffer`, base58 and ascii85 known vectors, round trips for all codecs on binary data, error cases, detection, and CLI exit codes. All pass.
