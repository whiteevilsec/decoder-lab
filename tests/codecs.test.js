'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const C = require('../assets/codecs.js');

const b = (s) => new TextEncoder().encode(s);
const s = (u) => new TextDecoder().decode(u);
const run = async (id, input) => s(await C.run(id, typeof input === 'string' ? b(input) : input));

test('base64 known vectors and round trip', async () => {
  assert.equal(await run('base64-encode', 'foobar'), 'Zm9vYmFy');
  assert.equal(await run('base64-encode', 'fo'), 'Zm8=');
  assert.equal(await run('base64-encode', 'f'), 'Zg==');
  assert.equal(await run('base64-decode', 'Zm9vYmE='), 'fooba');
  assert.equal(await run('base64-decode', 'Zm9v\nYmFy'), 'foobar');
  const rnd = crypto.randomBytes(1000);
  const back = await C.run('base64-decode', await C.run('base64-encode', rnd));
  assert.deepEqual(Buffer.from(back), rnd);
  assert.equal(Buffer.from(await C.run('base64-encode', rnd)).toString(), rnd.toString('base64'));
});

test('base64url has no padding and uses -_', async () => {
  const bytes = Uint8Array.from([0xfb, 0xff, 0xfe]);
  assert.equal(s(await C.run('base64url-encode', bytes)), '-__-');
  assert.deepEqual(Buffer.from(await C.run('base64-decode', b('-__-'))), Buffer.from(bytes));
  assert.equal(await run('base64url-encode', 'f'), 'Zg');
});

test('invalid base64 throws', async () => {
  await assert.rejects(() => run('base64-decode', 'not base64!'));
  await assert.rejects(() => run('base64-decode', 'A'));
});

test('base32', async () => {
  assert.equal(await run('base32-encode', 'foobar'), 'MZXW6YTBOI======');
  assert.equal(await run('base32-decode', 'MZXW6YTBOI======'), 'foobar');
});

test('url encode/decode', async () => {
  assert.equal(await run('url-encode', 'a b&c=d/é'), 'a%20b%26c%3Dd%2F%C3%A9');
  assert.equal(await run('url-encode-all', 'ab'), '%61%62');
  assert.equal(await run('url-decode', 'a%20b%26c%3Dd%2F%C3%A9'), 'a b&c=d/é');
  assert.equal(await run('url-decode', 'a+b%2'), 'a+b%2');
  assert.equal(await run('url-decode-form', 'a+b'), 'a b');
});

test('hex', async () => {
  assert.equal(await run('hex-encode', 'Hello'), '48656c6c6f');
  assert.equal(await run('hex-encode-spaced', 'Hi'), '48 69');
  assert.equal(await run('hex-encode-x', 'Hi'), '\\x48\\x69');
  assert.equal(await run('hex-decode', '48 65 6c 6c 6f'), 'Hello');
  assert.equal(await run('hex-decode', '\\x41\\x42'), 'AB');
  assert.equal(await run('hex-decode', '0x41,0x42'), 'AB');
  await assert.rejects(() => run('hex-decode', 'abc'));
  await assert.rejects(() => run('hex-decode', 'zz'));
});

test('binary / octal / decimal', async () => {
  assert.equal(await run('binary-encode', 'A'), '01000001');
  assert.equal(await run('binary-decode', '01000001 01000010'), 'AB');
  assert.equal(await run('octal-encode', 'A'), '101');
  assert.equal(await run('octal-decode', '101 102'), 'AB');
  assert.equal(await run('decimal-encode', 'AB'), '65 66');
  assert.equal(await run('decimal-decode', '65 66'), 'AB');
  await assert.rejects(() => run('decimal-decode', '300'));
});

test('html entities', async () => {
  assert.equal(await run('html-encode', '<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(await run('html-decode', '&lt;b&gt; &amp; &#65;&#x42; &copy;'), '<b> & AB ©');
  assert.equal(await run('html-decode', '&constructor; &toString;'), '&constructor; &toString;');
  assert.equal(await run('html-encode-all', 'A'), '&#x41;');
});

test('unicode escapes', async () => {
  assert.equal(await run('unicode-encode', 'é😀'), '\\u00e9\\ud83d\\ude00');
  assert.equal(await run('unicode-decode', '\\u00e9\\ud83d\\ude00'), 'é😀');
  assert.equal(await run('unicode-decode', '\\u{1F600}\\x41\\n'), '😀A\n');
  assert.equal(await run('unicode-encode-all', 'A'), '\\u0041');
});

test('rot13 / rot47 / transforms', async () => {
  assert.equal(await run('rot13', 'Hello, World!'), 'Uryyb, Jbeyq!');
  assert.equal(await run('rot47', await run('rot47', 'Hello, World!')), 'Hello, World!');
  assert.equal(await run('reverse', 'abc'), 'cba');
  assert.equal(await run('json-minify', '{ "a": [1, 2] }'), '{"a":[1,2]}');
  assert.match(await run('json-beautify', '{"a":1}'), /\n  "a": 1\n/);
});

test('quoted-printable', async () => {
  assert.equal(await run('qp-encode', 'a=b é'), 'a=3Db=20=C3=A9');
  assert.equal(await run('qp-decode', 'a=3Db=20=C3=A9'), 'a=b é');
  assert.equal(await run('qp-decode', 'soft=\r\nbreak'), 'softbreak');
});

test('hashes match Node crypto (incl. multi-block inputs)', async () => {
  assert.equal(await run('md5', ''), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(await run('md5', 'abc'), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(await run('sha1', 'abc'), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(await run('sha256', 'abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (const len of [1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const data = crypto.randomBytes(len);
    assert.equal(s(await C.run('md5', data)), crypto.createHash('md5').update(data).digest('hex'), 'md5 len ' + len);
    assert.equal(s(await C.run('sha512', data)), crypto.createHash('sha512').update(data).digest('hex'), 'sha512 len ' + len);
  }
});

test('gzip / deflate round trip', async () => {
  const data = b('hello hello hello hello');
  const gz = await C.run('gzip', data);
  assert.equal(gz[0], 0x1f);
  assert.equal(s(await C.run('gunzip', gz)), 'hello hello hello hello');
  assert.equal(s(await C.run('inflate', await C.run('deflate', data))), 'hello hello hello hello');
  await assert.rejects(() => run('gunzip', 'definitely not gzip'));
});

test('jwt decode', async () => {
  const tok = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  const out = JSON.parse(await run('jwt-decode', 'Bearer ' + tok));
  assert.equal(out.header.alg, 'HS256');
  assert.equal(out.payload.name, 'John Doe');
  await assert.rejects(() => run('jwt-decode', 'a.b.c.d'));
});

test('jwt decode: readable times for exp / iat / nbf / auth_time, payload untouched', async () => {
  const now = Math.floor(Date.now() / 1000);
  const tokenWith = (payload) => 'eyJhbGciOiJub25lIn0.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.';
  const payload = { sub: 'x', iat: now - 3 * 3600, auth_time: now - 90, nbf: now + 2 * 3600 + 300, exp: 1765142400 };
  const tok = tokenWith(payload);
  const out = JSON.parse(await run('jwt-decode', tok));
  assert.deepEqual(out.payload, payload); // original numbers stay as they are
  assert.deepEqual(Object.keys(out.times), ['iat (issued at)', 'auth_time (login time)', 'nbf (not before)', 'exp (expires)']);
  assert.match(out.times['iat (issued at)'], /\(3 hours ago\)$/);
  assert.match(out.times['auth_time (login time)'], /\(1 minute 30 seconds ago\)$/);
  assert.match(out.times['nbf (not before)'], /NOT VALID YET, starts in 2 hours (4|5) minutes/);
  // 1765142400 = 7 Dec 2025 21:20:00 UTC; shown in local time, so check the date via Date
  const expected = new Date(1765142400000);
  assert.match(out.times['exp (expires)'], /EXPIRED .* ago\)$/);
  assert.ok(out.times['exp (expires)'].includes(String(expected.getFullYear())));
  assert.match(out.times['exp (expires)'], /^\d{1,2} [A-Z][a-z]{2,3} \d{4}, \d{1,2}:\d{2}:\d{2} (AM|PM) /);

  // still valid / already started
  const live = JSON.parse(await run('jwt-decode', tokenWith({ nbf: now - 60, exp: now + 2700 })));
  assert.match(live.times['exp (expires)'], /still valid, expires in 4[45] minutes/);
  assert.match(live.times['nbf (not before)'], /started 1 minute( \d+ seconds?)? ago/);
  assert.match(JSON.parse(await run('jwt-decode', tokenWith({ exp: now - 1 }))).times['exp (expires)'], /EXPIRED/);

  // no time claims, non-object payload, or bad values: no "times" part, and nothing crashes
  for (const p of [{ a: 1 }, 'str', [1], { exp: 'tomorrow', iat: -5, nbf: 1765142400000, auth_time: null }]) {
    const d = JSON.parse(await run('jwt-decode', tokenWith(p)));
    assert.equal('times' in d, false, JSON.stringify(p));
  }

  // re-signing the decode output ignores "times": same token comes back
  const decoded = await run('jwt-decode', tok);
  assert.match(decoded, /"times"/);
  assert.equal(s(await C.run('jwt-encode-none', b(decoded))), tok);
  const signed = s(await C.run('jwt-sign-hs256', b(decoded), { key: 'k' }));
  assert.equal(Buffer.from(signed.split('.')[1], 'base64url').toString(), JSON.stringify(payload));
});

test('smart decode peels layers', async () => {
  let r = await C.autoDecode(b('%253Cscript%253Ealert(1)%253C%252Fscript%253E'));
  assert.deepEqual(r.steps, ['url-decode', 'url-decode']);
  assert.equal(s(r.bytes), '<script>alert(1)</script>');

  const gzB64 = Buffer.from(await C.run('gzip', b('top secret top secret top secret'))).toString('base64');
  r = await C.autoDecode(b(gzB64));
  assert.deepEqual(r.steps, ['base64-decode', 'gunzip']);
  assert.equal(s(r.bytes), 'top secret top secret top secret');

  r = await C.autoDecode(b(Buffer.from(Buffer.from('admin:hunter2').toString('base64')).toString('hex')));
  assert.deepEqual(r.steps, ['hex-decode', 'base64-decode']);
  assert.equal(s(r.bytes), 'admin:hunter2');
});

test('smart decode leaves plain text and hashes alone', async () => {
  assert.deepEqual((await C.autoDecode(b('hello world'))).steps, []);
  assert.deepEqual((await C.autoDecode(b('Password123'))).steps, []);
  assert.deepEqual((await C.autoDecode(b('d41d8cd98f00b204e9800998ecf8427e'))).steps, []);
});

test('every registered op has a unique id and runs on sample text without crashing the engine', async () => {
  const ids = C.list.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    try { await C.run(id, b('Hello 123')); } catch (e) { assert.ok(e instanceof Error); }
  }
});

test('backslash-x escapes decode to raw bytes', async () => {
  assert.equal(await run('unicode-decode', String.raw`\xc3\xa9`), 'é');
  assert.deepEqual(Array.from(await C.run('unicode-decode', b(String.raw`\xff\x00A`))), [0xff, 0x00, 0x41]);
  assert.equal(await run('unicode-decode', String.raw`a\u00e9\xc3\xa9\ud83d\ude00`), 'aéé' + String.fromCodePoint(0x1f600));
});

test('decoders are binary-safe: bytes that are not escapes pass through unchanged', async () => {
  const bin = Uint8Array.from([0xff, 0x00, 0x80, 0xfe]);
  for (const id of ['url-decode', 'url-decode-form', 'html-decode', 'unicode-decode', 'qp-decode', 'rot13', 'rot47']) {
    assert.deepEqual(Array.from(await C.run(id, bin)), Array.from(bin), id);
  }
  assert.deepEqual(Array.from(await C.run('url-decode', Uint8Array.from([0xff, 0x25, 0x34, 0x31]))), [0xff, 0x41]);
  assert.deepEqual(Array.from(await C.run('html-decode', Uint8Array.from([0xff, ...b('&lt;')]))), [0xff, 0x3c]);
  assert.deepEqual(Array.from(await C.run('qp-decode', Uint8Array.from([0xff, ...b('=41')]))), [0xff, 0x41]);
  assert.deepEqual(Array.from(await C.run('reverse', Uint8Array.from([0xff, 0x41]))), [0x41, 0xff]);
  assert.deepEqual(Array.from(await C.run('uppercase', Uint8Array.from([0xff, 0x61]))), [0xff, 0x41]);
  assert.equal(await run('rot13', 'é Hello'), 'é Uryyb');
});

test('every example in the page dropdown is decoded by smart decode', async () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  const select = /<select id="examples">([\s\S]*?)<\/select>/.exec(html)[1];
  const unescape = (v) => v.replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const values = [...select.matchAll(/<option value="([^"]+)">([^<]+)</g)].map((m) => [unescape(m[1]), m[2]]);
  assert.ok(values.length >= 5);
  for (const [value, label] of values) {
    const r = await C.autoDecode(b(value));
    assert.ok(r.steps.length > 0, `example "${label}" is not decoded`);
  }
});

test('jwt sign: decode then re-sign with the right key reproduces the original token', async () => {
  const tok = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  const decoded = await C.run('jwt-decode', b(tok));
  assert.equal(s(await C.run('jwt-sign-hs256', decoded, { key: 'your-256-bit-secret' })), tok);
});

test('jwt sign: HS256/384/512 match Node crypto HMAC and set alg', async () => {
  const payload = b('{"user":"admin","role":"superuser"}');
  for (const bits of [256, 384, 512]) {
    const tok = s(await C.run('jwt-sign-hs' + bits, payload, { key: 'k3y' }));
    const [h, p, sig] = tok.split('.');
    assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'HS' + bits, typ: 'JWT' });
    assert.deepEqual(JSON.parse(Buffer.from(p, 'base64url')), { user: 'admin', role: 'superuser' });
    assert.equal(sig, crypto.createHmac('sha' + bits, 'k3y').update(h + '.' + p).digest('base64url'), 'HS' + bits);
  }
});

test('jwt sign: edited payload is signed, missing key and bad JSON give clear errors', async () => {
  const edited = b(JSON.stringify({ header: { alg: 'HS256', typ: 'JWT' }, payload: { role: 'admin' }, signature: 'old' }));
  const tok = s(await C.run('jwt-sign-hs256', edited, { key: 'secret' }));
  assert.deepEqual(JSON.parse(await run('jwt-decode', tok)).payload, { role: 'admin' });
  await assert.rejects(() => C.run('jwt-sign-hs256', edited, {}), /secret key/);
  await assert.rejects(() => C.run('jwt-sign-hs256', edited), /secret key/);
  await assert.rejects(() => C.run('jwt-sign-hs256', b('not json'), { key: 'x' }), /JSON/);
  await assert.rejects(() => C.run('jwt-sign-hs256', b('[1,2]'), { key: 'x' }), /JSON object/);
});

test('jwt unsigned: alg none, empty signature, keeps None/NONE variants', async () => {
  const tok = s(await C.run('jwt-encode-none', b('{"header":{"alg":"HS256","typ":"JWT"},"payload":{"a":1}}')));
  assert.match(tok, /\.$/);
  const out = JSON.parse(await run('jwt-decode', tok));
  assert.deepEqual(out.header, { alg: 'none', typ: 'JWT' });
  assert.deepEqual(out.payload, { a: 1 });
  assert.equal(out.signature, '');
  const variant = JSON.parse(await run('jwt-decode', s(await C.run('jwt-encode-none', b('{"header":{"alg":"NONE"},"payload":{}}')))));
  assert.equal(variant.header.alg, 'NONE');
});

test('unicode encode escapes backslashes, so encode then decode is lossless', async () => {
  const src = String.raw`path C:\new and \x41 and \u0041`;
  const encoded = await run('unicode-encode', src);
  assert.equal(encoded, String.raw`path C:\\new and \\x41 and \\u0041`);
  assert.equal(await run('unicode-decode', encoded), src);
});

test('unicode decode: Python \UXXXXXXXX and JSON \/ escapes', async () => {
  assert.equal(await run('unicode-decode', String.raw`\U00000041\U0001F600`), 'A' + String.fromCodePoint(0x1f600));
  assert.equal(await run('unicode-decode', String.raw`a\/b`), 'a/b');
  assert.equal(await run('unicode-decode', String.raw`\U0041`), String.raw`\U0041`); // needs 8 digits
});

test('html decode: NUL, uppercase, no-semicolon legacy forms and XSS punctuation entities', async () => {
  assert.deepEqual(Array.from(await C.run('html-decode', b('a&#0;b&#x00;'))), [0x61, 0, 0x62, 0]);
  assert.equal(await run('html-decode', '&LT;b&GT; &ltscript&gt &AMP;'), '<b> <script> &');
  assert.equal(await run('html-decode', 'javascript&colon;alert&lpar;1&rpar;'), 'javascript:alert(1)');
  assert.equal(await run('html-decode', '&unknown; &amp'), '&unknown; &');
});

test('octal decode accepts C-style backslash escapes', async () => {
  const bsl = String.fromCharCode(92);
  assert.equal(await run('octal-decode', bsl + '101' + bsl + '102'), 'AB');
  assert.equal(await run('octal-decode', '101,102'), 'AB');
});

test('base64 accepts data: URLs and smart decode detects them', async () => {
  assert.equal(await run('base64-decode', 'data:text/plain;charset=utf-8;base64,aGVsbG8='), 'hello');
  const r = await C.autoDecode(b('data:text/plain;base64,aGVsbG8gd29ybGQ='));
  assert.deepEqual(r.steps, ['base64-decode']);
  assert.equal(s(r.bytes), 'hello world');
});

test('JSON and JWT keep big numbers and key order exactly', async () => {
  assert.equal(await run('json-minify', '{ "b": 1, "1": 12345678901234567890, "a": 1.10, "e": 1E5 }'), '{"b":1,"1":12345678901234567890,"a":1.10,"e":1E5}');
  assert.equal(await run('json-beautify', '{"id":9007199254740993}'), ['{', '  "id": 9007199254740993', '}'].join(String.fromCharCode(10)));
  const tok = 'eyJhbGciOiJub25lIn0.' + Buffer.from('{"id":1234567890123456789,"b":1,"1":2}').toString('base64url') + '.';
  const decoded = await run('jwt-decode', tok);
  assert.match(decoded, /"id": 1234567890123456789,/);
  // re-encoding gives back the exact same token
  assert.equal(s(await C.run('jwt-encode-none', b(decoded))), tok);
  const signed = s(await C.run('jwt-sign-hs256', b('{"id":1234567890123456789}'), { key: 'k' }));
  assert.equal(Buffer.from(signed.split('.')[1], 'base64url').toString(), '{"id":1234567890123456789}');
});

test('JSON errors are clear, including very deep nesting', async () => {
  for (const bad of ['', '{', '[1,]', '{a:1}', '01', 'NaN', '{"a":1}x']) {
    await assert.rejects(() => run('json-minify', bad), /Not valid JSON/, JSON.stringify(bad));
  }
  await assert.rejects(() => run('json-minify', '['.repeat(50000) + ']'.repeat(50000)), /nested too deeply/);
});

test('size limit: a zip bomb is stopped instead of filling memory', async () => {
  const bomb = require('node:zlib').gzipSync(Buffer.alloc(100 * 1024 * 1024)); // 100 MB of zeros, ~100 KB gzipped
  assert.ok(bomb.length < 200 * 1024);
  await assert.rejects(() => C.run('gunzip', bomb), /larger than 64 MB/);
  // smart decode tries gunzip on gzip data: it must give up cleanly too
  const r = await C.autoDecode(new Uint8Array(bomb));
  assert.deepEqual(r.steps, []);
});

test('size limit: repeated growing steps stop with a clear error', async () => {
  let cur = new Uint8Array(1024 * 1024);
  let steps = 0, err = null;
  try { for (; steps < 100; steps++) cur = await C.run('base64-encode', cur); } catch (e) { err = e; }
  assert.ok(err, 'expected the chain to stop');
  assert.match(err.message, /64 MB/);
  assert.ok(steps > 3 && steps < 20, 'stopped after ' + steps + ' steps');
});
