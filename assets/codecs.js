/*! Decoder Lab - codec engine. PolyForm Noncommercial License 1.0.0 (see LICENSE). Works in the browser and in Node (>=18). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Codecs = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  /* ---------- byte / text helpers ---------- */
  const enc = new TextEncoder();
  const utf8Strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

  const toBytes = (s) => enc.encode(s);
  const latin1 = (b) => {
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return s;
  };
  /** Decode as UTF-8 when valid, otherwise fall back to Latin-1 (and say so). */
  function decodeLoose(b) {
    try { return { text: utf8Strict.decode(b), utf8: true }; }
    catch (e) { return { text: latin1(b), utf8: false }; }
  }
  const text = (b) => decodeLoose(b).text;
  const hex2 = (n) => n.toString(16).padStart(2, '0');
  const hex4 = (n) => n.toString(16).padStart(4, '0');
  const bytesToHex = (b) => Array.from(b, hex2).join('');
  const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const fail = (msg) => { throw new Error(msg); };
  /** Largest result any single step may produce. Keeps a hostile share link or zip bomb from freezing the tab. */
  const MAX_OUTPUT_MB = 64;
  const MAX_OUTPUT = MAX_OUTPUT_MB * 1024 * 1024;
  const isHexByte = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
  const hexPair = (a, c) => parseInt(String.fromCharCode(a, c), 16);
  function concat(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  /**
   * Binary-safe find/replace: the regex runs over the bytes (one char per byte), each match is
   * replaced by the bytes `cb` returns, and every other byte is passed through untouched.
   * Patterns must only match ASCII so that multi-byte UTF-8 sequences are never split.
   */
  function replaceBytes(b, re, cb) {
    const s = latin1(b);
    const parts = [];
    let last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(s))) {
      parts.push(b.subarray(last, m.index), cb(...m));
      last = m.index + m[0].length;
    }
    parts.push(b.subarray(last));
    return concat(parts);
  }
  /** Use a Unicode-aware text function on valid UTF-8, otherwise a byte-level fallback. */
  const textOrBytes = (textFn, byteFn) => (b) => {
    const { text: t, utf8 } = decodeLoose(b);
    return utf8 ? toBytes(textFn(t)) : byteFn(b);
  };
  const mapBytes = (f) => (b) => Uint8Array.from(b, f);

  /* ---------- URL ---------- */
  const UNRESERVED = /[A-Za-z0-9\-_.~]/;
  function urlEncode(b, all) {
    let o = '';
    for (const x of b) {
      const c = String.fromCharCode(x);
      o += !all && UNRESERVED.test(c) ? c : '%' + hex2(x).toUpperCase();
    }
    return toBytes(o);
  }
  function urlDecode(b, plusIsSpace) {
    const out = new Uint8Array(b.length);
    let o = 0;
    for (let i = 0; i < b.length; i++) {
      const x = b[i];
      if (x === 37 && i + 2 < b.length && isHexByte(b[i + 1]) && isHexByte(b[i + 2])) {
        out[o++] = hexPair(b[i + 1], b[i + 2]);
        i += 2;
      } else {
        out[o++] = plusIsSpace && x === 43 ? 32 : x;
      }
    }
    return out.slice(0, o);
  }

  /* ---------- Base64 / Base64URL / Base32 ---------- */
  const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  /** Uses the built-in btoa on chunks (a multiple of 3 bytes, so the pieces join cleanly): far faster on big data. */
  function b64encode(b, url) {
    const CHUNK = 3 * 32768;
    const parts = [];
    for (let i = 0; i < b.length; i += CHUNK) parts.push(btoa(latin1(b.subarray(i, i + CHUNK))));
    const o = parts.join('');
    return url ? o.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : o;
  }
  function b64decode(str) {
    let s = str.replace(/^\s*data:[^,]*;base64,/i, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    if (!/^[A-Za-z0-9+/]*$/.test(s)) fail('Not valid Base64: unexpected characters');
    if (s.length % 4 === 1) fail('Not valid Base64: bad length');
    const out = new Uint8Array(Math.floor((s.length * 3) / 4));
    let o = 0, buf = 0, bits = 0;
    for (const ch of s) {
      buf = (buf << 6) | A64.indexOf(ch);
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out[o++] = (buf >> bits) & 255;
        buf &= (1 << bits) - 1;
      }
    }
    return out.subarray(0, o);
  }

  const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function b32encode(b) {
    let o = '', buf = 0, bits = 0;
    for (const x of b) {
      buf = (buf << 8) | x;
      bits += 8;
      while (bits >= 5) { o += A32[(buf >> (bits - 5)) & 31]; bits -= 5; }
      buf &= (1 << bits) - 1;
    }
    if (bits > 0) o += A32[(buf << (5 - bits)) & 31];
    while (o.length % 8) o += '=';
    return o;
  }
  function b32decode(str) {
    const s = str.replace(/\s+/g, '').toUpperCase().replace(/=+$/, '');
    if (!/^[A-Z2-7]*$/.test(s)) fail('Not valid Base32: unexpected characters');
    const out = [];
    let buf = 0, bits = 0;
    for (const ch of s) {
      buf = (buf << 5) | A32.indexOf(ch);
      bits += 5;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); buf &= (1 << bits) - 1; }
    }
    return Uint8Array.from(out);
  }

  /* ---------- Hex / binary / octal / decimal ---------- */
  function hexEncode(b, sep, prefix) {
    return toBytes(Array.from(b, (x) => prefix + hex2(x)).join(sep));
  }
  function hexDecode(b) {
    const s = text(b).replace(/0x/gi, '').replace(/\\x/gi, '').replace(/[\s,:;%-]/g, '');
    if (!s) fail('Empty input');
    if (!/^[0-9a-fA-F]+$/.test(s)) fail('Not valid hex: unexpected characters');
    if (s.length % 2) fail('Not valid hex: odd number of digits');
    const out = new Uint8Array(s.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
  }
  function binDecode(b) {
    const s = text(b).replace(/[\s,]/g, '');
    if (!/^[01]+$/.test(s)) fail('Not valid binary: only 0 and 1 allowed');
    if (s.length % 8) fail('Not valid binary: length must be a multiple of 8');
    const out = new Uint8Array(s.length / 8);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 8, 8), 2);
    return out;
  }
  function tokensToBytes(b, radix, re, label) {
    // Separators: whitespace, commas, or backslashes (so C/bash style \101\102 works too).
    const toks = text(b).split(/[\s,\\]+/).filter(Boolean);
    if (!toks.length) fail('Empty input');
    return Uint8Array.from(toks, (t) => {
      const v = re.test(t) ? parseInt(t, radix) : NaN;
      if (!(v >= 0 && v <= 255)) fail(`Not valid ${label}: "${t}"`);
      return v;
    });
  }

  /* ---------- HTML entities ---------- */
  const NAMED = Object.assign(Object.create(null), {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®',
    trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’',
    ldquo: '“', rdquo: '”', euro: '€', pound: '£', yen: '¥', cent: '¢',
    sect: '§', deg: '°', plusmn: '±', times: '×', divide: '÷', laquo: '«',
    raquo: '»', bull: '•', middot: '·', para: '¶',
    // Uppercase legacy forms browsers accept
    AMP: '&', LT: '<', GT: '>', QUOT: '"',
    // Punctuation entities, common in XSS filter-evasion payloads (javascript&colon;alert&lpar;1&rpar;)
    colon: ':', sol: '/', bsol: String.fromCharCode(92), lpar: '(', rpar: ')', lsqb: '[', rsqb: ']', lbrack: '[', rbrack: ']',
    lcub: '{', rcub: '}', lbrace: '{', rbrace: '}', excl: '!', quest: '?', num: '#', dollar: '$', percnt: '%',
    plus: '+', comma: ',', period: '.', semi: ';', equals: '=', grave: '`', Hat: '^', lowbar: '_', verbar: '|',
    vert: '|', ast: '*', midast: '*', commat: '@', Tab: String.fromCharCode(9), NewLine: String.fromCharCode(10),
  });
  // Entities browsers decode even without the trailing ';' (e.g. "&lt" in "&ltscript>"). Longest first.
  const NO_SEMICOLON = ['quot', 'QUOT', 'amp', 'AMP', 'lt', 'LT', 'gt', 'GT'];
  function htmlDecode(b) {
    return replaceBytes(b, /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]*));?/g, (m, d, h, n) => {
      if (n !== undefined) {
        if (m.endsWith(';') && n in NAMED) return toBytes(NAMED[n]);
        const p = NO_SEMICOLON.find((x) => n.startsWith(x));
        return toBytes(p ? NAMED[p] + m.slice(1 + p.length) : m);
      }
      const cp = d !== undefined ? parseInt(d, 10) : parseInt(h, 16);
      // &#0; is kept as a real NUL byte (null-byte payloads); surrogates and out-of-range stay literal.
      return toBytes(cp >= 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : m);
    });
  }
  function htmlEncode(b, all) {
    let o = '';
    for (const ch of text(b)) {
      const cp = ch.codePointAt(0);
      if (all) o += '&#x' + cp.toString(16) + ';';
      else if (ch === '&') o += '&amp;';
      else if (ch === '<') o += '&lt;';
      else if (ch === '>') o += '&gt;';
      else if (ch === '"') o += '&quot;';
      else if (ch === "'") o += '&#39;';
      else if (cp > 127) o += '&#' + cp + ';';
      else o += ch;
    }
    return toBytes(o);
  }

  /* ---------- Unicode / escape sequences ---------- */
  function uEsc(cp) {
    if (cp > 0xffff) {
      const v = cp - 0x10000;
      return '\\u' + hex4(0xd800 + (v >> 10)) + '\\u' + hex4(0xdc00 + (v & 0x3ff));
    }
    return '\\u' + hex4(cp);
  }
  const BS = String.fromCharCode(92);
  function unicodeEncode(b, all) {
    let o = '';
    for (const ch of text(b)) {
      const cp = ch.codePointAt(0);
      o += all || cp > 127 ? uEsc(cp) : cp === 92 ? BS + BS : ch; // a literal backslash must be escaped too
    }
    return toBytes(o);
  }
  const SIMPLE_ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0', '\\': '\\', '"': '"', "'": "'", '/': '/' };
  /** \uXXXX / \u{...} become UTF-8 characters; \xNN becomes the raw byte NN (like C, Python bytes, shellcode). */
  function unicodeDecode(b) {
    return replaceBytes(
      b,
      /\\u([dD][89abAB][0-9a-fA-F]{2})\\u([dD][c-fC-F][0-9a-fA-F]{2})|\\u\{([0-9a-fA-F]{1,6})\}|\\U([0-9a-fA-F]{8})|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|\\([ntrbfv0\\"'/])/g,
      (m, hi, lo, a, big, u, x, c) => {
        if (hi !== undefined) return toBytes(String.fromCharCode(parseInt(hi, 16), parseInt(lo, 16)));
        if (a !== undefined || big !== undefined) { const cp = parseInt(a !== undefined ? a : big, 16); return toBytes(cp <= 0x10ffff ? String.fromCodePoint(cp) : m); }
        if (u !== undefined) return toBytes(String.fromCharCode(parseInt(u, 16)));
        if (x !== undefined) return Uint8Array.of(parseInt(x, 16));
        return toBytes(SIMPLE_ESC[c]);
      }
    );
  }

  /* ---------- Ciphers / text transforms ---------- */
  // ROT13/ROT47 only touch ASCII bytes, so they work directly on bytes (UTF-8 and binary pass through).
  const rot13 = mapBytes((x) => (x >= 65 && x <= 90 ? ((x - 52) % 26) + 65 : x >= 97 && x <= 122 ? ((x - 84) % 26) + 97 : x));
  const rot47 = mapBytes((x) => (x >= 33 && x <= 126 ? 33 + ((x + 14) % 94) : x));

  function qpEncode(b) {
    let o = '';
    for (const x of b) {
      if ((x >= 33 && x <= 126 && x !== 61) || x === 10 || x === 13) o += String.fromCharCode(x);
      else o += '=' + hex2(x).toUpperCase();
    }
    return toBytes(o);
  }
  function qpDecode(b) {
    const out = new Uint8Array(b.length);
    let o = 0;
    for (let i = 0; i < b.length; i++) {
      const x = b[i];
      if (x === 61) { // '='
        if (b[i + 1] === 10) { i += 1; continue; }                   // soft line break =\n
        if (b[i + 1] === 13 && b[i + 2] === 10) { i += 2; continue; } // soft line break =\r\n
        if (i + 2 < b.length && isHexByte(b[i + 1]) && isHexByte(b[i + 2])) { out[o++] = hexPair(b[i + 1], b[i + 2]); i += 2; continue; }
      }
      out[o++] = x;
    }
    return out.slice(0, o);
  }

  /* ---------- JSON that keeps numbers and key order exactly as written ---------- */
  // JSON.parse turns 1234567890123456789 into 1234567890123456800 and moves keys like "1" to the
  // front. For a security tool that silently changes user IDs (and what gets re-signed), so this
  // small parser keeps numbers as their original text and objects as ordered Maps.
  class RawNum { constructor(s) { this.s = s; } toString() { return this.s; } }
  const NUM_RE = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  function parseJson(src) {
    let i = 0;
    const bad = () => fail('Not valid JSON');
    const ws = () => { for (let c = src.charCodeAt(i); c === 32 || c === 9 || c === 10 || c === 13; c = src.charCodeAt(++i)); };
    const str = () => {
      const start = i++;
      while (i < src.length && src[i] !== '"') i += src.charCodeAt(i) === 92 ? 2 : 1; // skip escaped chars
      if (i >= src.length) bad();
      i++;
      try { return JSON.parse(src.slice(start, i)); } catch (e) { return bad(); }
    };
    const value = () => {
      ws();
      const c = src[i];
      if (c === '{') {
        i++; const o = new Map(); ws();
        if (src[i] === '}') { i++; return o; }
        for (;;) {
          ws(); if (src[i] !== '"') bad();
          const k = str(); ws(); if (src[i++] !== ':') bad();
          o.set(k, value()); ws();
          if (src[i] === ',') { i++; continue; }
          if (src[i] === '}') { i++; return o; }
          bad();
        }
      }
      if (c === '[') {
        i++; const a = []; ws();
        if (src[i] === ']') { i++; return a; }
        for (;;) {
          a.push(value()); ws();
          if (src[i] === ',') { i++; continue; }
          if (src[i] === ']') { i++; return a; }
          bad();
        }
      }
      if (c === '"') return str();
      for (const [w, v] of [['true', true], ['false', false], ['null', null]]) if (src.startsWith(w, i)) { i += w.length; return v; }
      NUM_RE.lastIndex = i;
      const m = NUM_RE.exec(src);
      if (!m) bad();
      i += m[0].length;
      return new RawNum(m[0]);
    };
    let v;
    try { v = value(); }
    catch (e) { if (e instanceof RangeError) fail('JSON is nested too deeply to process'); throw e; }
    ws();
    if (i !== src.length) bad();
    return v;
  }
  /** Same output format as JSON.stringify(v, null, indent), for values from parseJson. */
  function stringifyJson(v, indent, depth = 0) {
    if (v instanceof RawNum) return v.s;
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    const pad = indent ? '\n' + ' '.repeat(indent * (depth + 1)) : '';
    const end = indent ? '\n' + ' '.repeat(indent * depth) : '';
    const items = Array.isArray(v)
      ? v.map((x) => pad + stringifyJson(x, indent, depth + 1))
      : [...v].map(([k, x]) => pad + JSON.stringify(k) + (indent ? ': ' : ':') + stringifyJson(x, indent, depth + 1));
    const [open, close] = Array.isArray(v) ? ['[', ']'] : ['{', '}'];
    return items.length ? open + items.join(',') + end + close : open + close;
  }
  const isObj = (v) => v instanceof Map;

  /* ---------- JWT / JSON ---------- */
  function jwtDecode(b) {
    const parts = text(b).trim().replace(/^Bearer\s+/i, '').split('.');
    if (parts.length < 2 || parts.length > 3) fail('Not a JWT: expected 2 or 3 dot-separated parts');
    const part = (p, name) => {
      try { return parseJson(text(b64decode(p))); }
      catch (e) { return fail(`JWT ${name} is not valid Base64URL JSON`); }
    };
    const payload = part(parts[1], 'payload');
    const out = new Map([['header', part(parts[0], 'header')], ['payload', payload], ['signature', parts[2] || '']]);
    const times = jwtTimes(payload, Date.now());
    if (times.size) out.set('times', times);
    return toBytes(stringifyJson(out, 2));
  }

  /**
   * Readable versions of the payload's Unix timestamps (exp, iat, nbf, auth_time), shown in the
   * user's own time zone with how long ago / how long left. Kept as a separate "times" part so
   * the payload is untouched and re-signing (which reads only header + payload) is unaffected.
   */
  const TIME_CLAIMS = [['iat', 'issued at'], ['auth_time', 'login time'], ['nbf', 'not before'], ['exp', 'expires']];
  const DATE_FMT = typeof Intl === 'object' ? new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true, timeZoneName: 'short',
  }) : null;
  /** "2 hours 5 minutes", "3 days 4 hours", "45 seconds": the biggest unit plus the next one down. */
  const UNITS = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute'], [1, 'second']];
  function howLong(ms) {
    const sec = Math.floor(Math.abs(ms) / 1000);
    const say = (n, name) => n + ' ' + name + (n === 1 ? '' : 's');
    const i = Math.max(0, UNITS.findIndex(([u]) => sec >= u));
    const [size, name] = UNITS[i];
    const n = Math.floor(sec / size);
    const next = UNITS[i + 1];
    const rest = next ? Math.floor((sec - n * size) / next[0]) : 0;
    return say(n, name) + (rest ? ' ' + say(rest, next[1]) : '');
  }
  function jwtTimes(payload, now) {
    const times = new Map();
    if (!isObj(payload) || !DATE_FMT) return times;
    for (const [claim, meaning] of TIME_CLAIMS) {
      const v = payload.get(claim);
      if (!(v instanceof RawNum)) continue;
      const secs = Number(v.s);
      // NumericDate is seconds; skip negatives and values that look like milliseconds or are out of range.
      if (!Number.isFinite(secs) || secs < 0 || secs >= 1e11) continue;
      const when = secs * 1000;
      const diff = when - now;
      const ago = howLong(diff);
      let rel;
      if (claim === 'exp') rel = diff <= 0 ? `EXPIRED ${ago} ago` : `still valid, expires in ${ago}`;
      else if (claim === 'nbf') rel = diff > 0 ? `NOT VALID YET, starts in ${ago}` : `started ${ago} ago`;
      else rel = diff > 0 ? `in ${ago} (in the future)` : `${ago} ago`;
      const date = DATE_FMT.format(new Date(when)).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
      times.set(`${claim} (${meaning})`, `${date} (${rel})`);
    }
    return times;
  }
  const jsonBeautify = (b) => toBytes(stringifyJson(parseJson(text(b)), 2));
  const jsonMinify = (b) => toBytes(stringifyJson(parseJson(text(b)), 0));

  /* ---------- JWT encode / sign ---------- */
  /**
   * Accepts either the JWT decode output ({"header": {...}, "payload": ...}) or a bare payload object,
   * so "decode, edit the payload, re-encode" works without reshaping anything.
   */
  function jwtParts(b) {
    let obj;
    try { obj = parseJson(text(b)); }
    catch (e) { return fail('JWT encode needs JSON: the JWT decode output, or just the payload object'); }
    if (!isObj(obj)) fail('JWT encode needs a JSON object');
    const full = isObj(obj.get('header')) && obj.has('payload');
    return full
      ? { header: new Map(obj.get('header')), payload: obj.get('payload') }
      : { header: new Map([['alg', 'HS256'], ['typ', 'JWT']]), payload: obj };
  }
  const b64json = (v) => b64encode(toBytes(stringifyJson(v, 0)), true);
  /** Unsigned token. Keeps "None"/"NONE" spellings so alg:none filter bypasses can be tested. */
  function jwtEncodeNone(b) {
    const { header, payload } = jwtParts(b);
    if (String(header.get('alg')).toLowerCase() !== 'none') header.set('alg', 'none');
    return toBytes(b64json(header) + '.' + b64json(payload) + '.');
  }
  const jwtSign = (bits) => async (b, p) => {
    const key = (p && p.key) || '';
    if (!key) fail('Type the secret key in the "Secret key" box above to sign the token');
    const { header, payload } = jwtParts(b);
    header.set('alg', 'HS' + bits);
    const signingInput = b64json(header) + '.' + b64json(payload);
    const k = await subtle().importKey('raw', toBytes(key), { name: 'HMAC', hash: 'SHA-' + bits }, false, ['sign']);
    const sig = new Uint8Array(await subtle().sign('HMAC', k, toBytes(signingInput)));
    return toBytes(signingInput + '.' + b64encode(sig, true));
  };
  const KEY_PARAM = [{ name: 'key', label: 'Secret key', placeholder: 'HMAC secret, e.g. your-256-bit-secret' }];

  /* ---------- Compression (browser CompressionStream / Node 18+) ---------- */
  /** Streams through (de)compression and stops at MAX_OUTPUT, so a small "zip bomb" cannot eat all memory. */
  async function pipe(bytes, stream) {
    const chunks = [];
    let total = 0, tooBig = false;
    try {
      const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > MAX_OUTPUT) { tooBig = true; reader.cancel().catch(() => {}); break; }
        chunks.push(value);
      }
    } catch (e) {
      return fail('Compression error: input is not valid data for this format');
    }
    if (tooBig) fail(`Decompressed data is larger than ${MAX_OUTPUT_MB} MB, stopped (possible zip bomb)`);
    return concat(chunks);
  }
  const unzipWith = (fmt) => (b) => pipe(b, new DecompressionStream(fmt));
  const zipWith = (fmt) => (b) => pipe(b, new CompressionStream(fmt));

  /* ---------- Hashes ---------- */
  function md5(bytes) {
    const s = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const K = new Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    const len = bytes.length;
    const total = (((len + 8) >>> 6) + 1) * 64;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, (len << 3) >>> 0, true);
    dv.setUint32(total - 4, Math.floor(len / 0x20000000), true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < total; off += 64) {
      const M = new Array(16);
      for (let j = 0; j < 16; j++) M[j] = dv.getUint32(off + j * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) >>> 0;
        A = D; D = C; C = B;
        B = (B + (((F << s[i]) | (F >>> (32 - s[i]))) >>> 0)) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = new Uint8Array(16);
    const odv = new DataView(out.buffer);
    [a0, b0, c0, d0].forEach((v, i) => odv.setUint32(i * 4, v, true));
    return out;
  }
  function subtle() {
    if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) return globalThis.crypto.subtle;
    if (typeof require === 'function') return require('node:crypto').webcrypto.subtle;
    return fail('Web Crypto is unavailable (open the site over https or localhost)');
  }
  const shaWith = (algo) => async (b) => toBytes(bytesToHex(new Uint8Array(await subtle().digest(algo, b))));

  /* ---------- Registry ---------- */
  const REG = [
    // Decode
    { id: 'url-decode', group: 'Decode', label: 'URL', fn: (b) => urlDecode(b, false) },
    { id: 'url-decode-form', group: 'Decode', label: 'URL (form, + = space)', fn: (b) => urlDecode(b, true) },
    { id: 'base64-decode', group: 'Decode', label: 'Base64 / Base64URL', fn: (b) => b64decode(text(b)) },
    { id: 'base32-decode', group: 'Decode', label: 'Base32', fn: (b) => b32decode(text(b)) },
    { id: 'hex-decode', group: 'Decode', label: 'Hex (0x, \\x, spaces ok)', fn: hexDecode },
    { id: 'binary-decode', group: 'Decode', label: 'Binary', fn: binDecode },
    { id: 'octal-decode', group: 'Decode', label: 'Octal', fn: (b) => tokensToBytes(b, 8, /^[0-7]{1,3}$/, 'octal') },
    { id: 'decimal-decode', group: 'Decode', label: 'Decimal bytes', fn: (b) => tokensToBytes(b, 10, /^\d{1,3}$/, 'decimal') },
    { id: 'html-decode', group: 'Decode', label: 'HTML entities', fn: htmlDecode },
    { id: 'unicode-decode', group: 'Decode', label: 'Unicode / \\x escapes', fn: unicodeDecode },
    { id: 'qp-decode', group: 'Decode', label: 'Quoted-Printable', fn: qpDecode },
    { id: 'jwt-decode', group: 'Decode', label: 'JWT (header + payload)', fn: jwtDecode },
    { id: 'gunzip', group: 'Decode', label: 'Gzip decompress', fn: unzipWith('gzip') },
    { id: 'inflate', group: 'Decode', label: 'Zlib inflate', fn: unzipWith('deflate') },
    { id: 'inflate-raw', group: 'Decode', label: 'Raw deflate inflate', fn: unzipWith('deflate-raw') },
    // Encode
    { id: 'url-encode', group: 'Encode', label: 'URL (RFC 3986)', fn: (b) => urlEncode(b, false) },
    { id: 'url-encode-all', group: 'Encode', label: 'URL (every byte)', fn: (b) => urlEncode(b, true) },
    { id: 'base64-encode', group: 'Encode', label: 'Base64', fn: (b) => toBytes(b64encode(b, false)) },
    { id: 'base64url-encode', group: 'Encode', label: 'Base64URL (no padding)', fn: (b) => toBytes(b64encode(b, true)) },
    { id: 'base32-encode', group: 'Encode', label: 'Base32', fn: (b) => toBytes(b32encode(b)) },
    { id: 'hex-encode', group: 'Encode', label: 'Hex', fn: (b) => hexEncode(b, '', '') },
    { id: 'hex-encode-spaced', group: 'Encode', label: 'Hex (spaced)', fn: (b) => hexEncode(b, ' ', '') },
    { id: 'hex-encode-x', group: 'Encode', label: 'Hex (\\xNN)', fn: (b) => hexEncode(b, '', '\\x') },
    { id: 'binary-encode', group: 'Encode', label: 'Binary', fn: (b) => toBytes(Array.from(b, (x) => x.toString(2).padStart(8, '0')).join(' ')) },
    { id: 'octal-encode', group: 'Encode', label: 'Octal', fn: (b) => toBytes(Array.from(b, (x) => x.toString(8).padStart(3, '0')).join(' ')) },
    { id: 'decimal-encode', group: 'Encode', label: 'Decimal bytes', fn: (b) => toBytes(Array.from(b).join(' ')) },
    { id: 'html-encode', group: 'Encode', label: 'HTML entities', fn: (b) => htmlEncode(b, false) },
    { id: 'html-encode-all', group: 'Encode', label: 'HTML entities (every char)', fn: (b) => htmlEncode(b, true) },
    { id: 'unicode-encode', group: 'Encode', label: 'Unicode \\uXXXX (non-ASCII)', fn: (b) => unicodeEncode(b, false) },
    { id: 'unicode-encode-all', group: 'Encode', label: 'Unicode \\uXXXX (every char)', fn: (b) => unicodeEncode(b, true) },
    { id: 'qp-encode', group: 'Encode', label: 'Quoted-Printable', fn: qpEncode },
    { id: 'gzip', group: 'Encode', label: 'Gzip compress', fn: zipWith('gzip') },
    { id: 'deflate', group: 'Encode', label: 'Zlib deflate', fn: zipWith('deflate') },
    { id: 'jwt-sign-hs256', group: 'Encode', label: 'JWT signed HS256 (needs key)', fn: jwtSign(256), params: KEY_PARAM },
    { id: 'jwt-sign-hs384', group: 'Encode', label: 'JWT signed HS384 (needs key)', fn: jwtSign(384), params: KEY_PARAM },
    { id: 'jwt-sign-hs512', group: 'Encode', label: 'JWT signed HS512 (needs key)', fn: jwtSign(512), params: KEY_PARAM },
    { id: 'jwt-encode-none', group: 'Encode', label: 'JWT unsigned (alg: none)', fn: jwtEncodeNone },
    // Hash
    { id: 'md5', group: 'Hash', label: 'MD5', fn: (b) => toBytes(bytesToHex(md5(b))) },
    { id: 'sha1', group: 'Hash', label: 'SHA-1', fn: shaWith('SHA-1') },
    { id: 'sha256', group: 'Hash', label: 'SHA-256', fn: shaWith('SHA-256') },
    { id: 'sha384', group: 'Hash', label: 'SHA-384', fn: shaWith('SHA-384') },
    { id: 'sha512', group: 'Hash', label: 'SHA-512', fn: shaWith('SHA-512') },
    // Transform
    { id: 'rot13', group: 'Transform', label: 'ROT13', fn: rot13 },
    { id: 'rot47', group: 'Transform', label: 'ROT47', fn: rot47 },
    { id: 'reverse', group: 'Transform', label: 'Reverse text', fn: textOrBytes((t) => Array.from(t).reverse().join(''), (b) => b.slice().reverse()) },
    { id: 'lowercase', group: 'Transform', label: 'lowercase', fn: textOrBytes((t) => t.toLowerCase(), mapBytes((x) => (x >= 65 && x <= 90 ? x + 32 : x))) },
    { id: 'uppercase', group: 'Transform', label: 'UPPERCASE', fn: textOrBytes((t) => t.toUpperCase(), mapBytes((x) => (x >= 97 && x <= 122 ? x - 32 : x))) },
    { id: 'json-beautify', group: 'Transform', label: 'JSON beautify', fn: jsonBeautify },
    { id: 'json-minify', group: 'Transform', label: 'JSON minify', fn: jsonMinify },
  ];
  const BY_ID = new Map(REG.map((c) => [c.id, c]));
  const GROUPS = ['Decode', 'Encode', 'Hash', 'Transform'];

  /** Runs one operation. `params` holds the step's settings (e.g. { key }) for ops that declare `params`. */
  async function run(id, bytes, params) {
    const c = BY_ID.get(id);
    if (!c) fail('Unknown operation: ' + id);
    let out;
    try { out = await (c.params ? c.fn(bytes, params || {}) : c.fn(bytes)); }
    catch (e) {
      // e.g. "Invalid string length" when an encoder's result would exceed what the browser can hold
      if (e instanceof RangeError) fail(`Result is too large to process (limit ${MAX_OUTPUT_MB} MB)`);
      throw e;
    }
    out = out instanceof Uint8Array ? out : toBytes(String(out));
    // Repeated growing steps (e.g. 100 x Base64 encode) would otherwise freeze or crash the tab.
    if (out.length > MAX_OUTPUT) fail(`Result is ${Math.round(out.length / 1048576)} MB, over the ${MAX_OUTPUT_MB} MB limit: stopped here`);
    return out;
  }

  /* ---------- Smart detection (heuristic) ---------- */
  function looksPrintable(bytes) {
    if (!bytes.length) return false;
    const { text: t, utf8 } = decodeLoose(bytes);
    if (!utf8) return false;
    let good = 0, total = 0;
    for (const ch of t) {
      const cp = ch.codePointAt(0);
      total++;
      if (cp === 9 || cp === 10 || cp === 13 || (cp >= 32 && cp < 127) || (cp > 159 && cp !== 0xfffd)) good++;
    }
    return good / total >= 0.95;
  }
  const hasMagic = (b) => (b[0] === 0x1f && b[1] === 0x8b) || (b[0] === 0x78 && [0x01, 0x5e, 0x9c, 0xda].includes(b[1]));

  /** Returns [{id, bytes}] for every decoder that plausibly applies, best first. */
  async function suggest(bytes) {
    const out = [];
    const s = decodeLoose(bytes).text.trim();
    const attempt = async (id, needPrintable) => {
      try {
        const r = await run(id, bytes);
        if (!r.length || equal(r, bytes)) return;
        if (needPrintable && !looksPrintable(r) && !hasMagic(r)) return;
        out.push({ id, bytes: r });
      } catch (e) { /* not applicable */ }
    };
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) await attempt('gunzip', false);
    else if (hasMagic(bytes)) await attempt('inflate', false);
    if (/^data:[^,]*;base64,/i.test(s)) await attempt('base64-decode', false);
    if (/^(Bearer\s+)?[\w-]{5,}\.[\w-]{5,}(\.[\w-]*)?$/.test(s)) await attempt('jwt-decode', false);
    if (/%[0-9a-f]{2}/i.test(s)) await attempt('url-decode', false);
    if (/&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(s)) await attempt('html-decode', false);
    if (/\\u[0-9a-f]{4}|\\u\{|\\x[0-9a-f]{2}/i.test(s)) await attempt('unicode-decode', false);
    if (/^[01\s]{8,}$/.test(s)) await attempt('binary-decode', true);
    const hexish = s.replace(/0x|\\x|[\s,:;%-]/gi, '');
    if (/^[0-9a-f]{4,}$/i.test(hexish) && hexish.length % 2 === 0) await attempt('hex-decode', true);
    if (/^[A-Z2-7]{8,}=*$/.test(s)) await attempt('base32-decode', true);
    if (/^[A-Za-z0-9+/_-]{8,}={0,2}$/.test(s)) await attempt('base64-decode', true);
    return out;
  }

  /** Repeatedly applies the best-guess decoder. Returns {steps:[ids], bytes}. */
  async function autoDecode(bytes, max = 12) {
    const steps = [];
    let cur = bytes;
    for (let i = 0; i < max; i++) {
      const c = await suggest(cur);
      if (!c.length) break;
      steps.push(c[0].id);
      cur = c[0].bytes;
    }
    return { steps, bytes: cur };
  }

  return {
    list: REG, groups: GROUPS, get: (id) => BY_ID.get(id), run, suggest, autoDecode,
    util: { toBytes, decodeLoose, bytesToHex, b64encode, b64decode, text },
  };
});
