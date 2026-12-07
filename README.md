# Decoder Lab

[![CI](https://github.com/whiteevilsec/decoder-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/whiteevilsec/decoder-lab/actions/workflows/ci.yml)
[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/License-PolyForm%20Noncommercial%201.0.0-blue.svg)](LICENSE)

A free, Burp Suite Decoder-style encoder / decoder / hash tool that runs **100% in your browser**.
No backend, no tracking, no uploads: paste a token, cookie or payload and peel it apart layer by layer.

**Live demo:** https://whiteevilsec.github.io/decoder-lab/

## Features

- **Chained steps** like Burp's Decoder: every step feeds the next one.
- **Smart decode**: heuristically detects the encoding at each layer and keeps decoding
  (double URL-encoding, Base64 inside hex, Base64 + gzip, JWTs, Unicode escapes, ...).
- **Decode / Encode / Hash / Transform** operations:
  URL, Base64, Base64URL, Base32, Hex, Binary, Octal, Decimal, HTML entities, Unicode and `\x` escapes,
  Quoted-Printable, JWT, Gzip / Zlib / raw Deflate, MD5, SHA-1/256/384/512, ROT13/ROT47, JSON beautify/minify, ...
- **Readable JWT times**: JWT decode adds a `times` part that turns `exp`, `iat`, `nbf` and `auth_time` into your
  local date and time, with "EXPIRED 3 hours ago" / "still valid, expires in 45 minutes". The payload itself is not changed.
- **JWT encode / sign**: decode a token, edit its payload, then re-sign it with HS256 / HS384 / HS512 and your key,
  or build an unsigned `alg: none` token for testing. Keys are never put in share links.
- **Binary-safe**: work on raw bytes; switch any output to a **hex dump** view.
- **Hex input mode**, copy buttons, "use as input", light/dark theme.
- **Share links**: the state is stored in the URL fragment (never sent to a server).
- Zero dependencies, no build step. Plain HTML, CSS and JS.
- **Locked down**: a Content Security Policy stops the page from loading outside code or sending data anywhere.
- **Safe with hostile input**: each step is limited to 64 MB, zip bombs are stopped, and share links load at most 100 steps.

## Privacy

All processing happens locally in your browser tab. Share links embed your input in the URL
fragment, so only share them when the data is not sensitive.

## Run locally

```bash
git clone https://github.com/whiteevilsec/decoder-lab.git
cd decoder-lab
npm start          # serves http://localhost:8080  (python3 -m http.server)
npm test           # runs the codec unit tests (Node >= 18)
```

## Deploy on GitHub Pages (free)

1. Push this repo to GitHub (public).
2. **Settings > Pages > Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder = `/ (root)`.
3. Wait about a minute. The site is live at `https://whiteevilsec.github.io/decoder-lab/`.

## Project layout

```
index.html          page
assets/codecs.js    encode / decode / hash engine (works in browser and Node)
assets/app.js       UI logic
assets/theme.js     applies the light/dark theme before the page is drawn
assets/style.css    styles
tests/              node:test unit tests
```

## Adding a new codec

Add an entry to the `REG` array in `assets/codecs.js`:

```js
{ id: 'my-op', group: 'Decode', label: 'My format', fn: (bytes) => /* return Uint8Array */ },
```

If the operation needs a setting (like a key), declare it and a text box appears on the step:

```js
{ id: 'my-op', group: 'Encode', label: 'My op', params: [{ name: 'key', label: 'Key' }], fn: (bytes, { key }) => /* ... */ },
```

Then add a test in `tests/codecs.test.js`. Pull requests are welcome.

## Roadmap

- [ ] Custom XOR / key-based operations
- [ ] Base58, Punycode, Morse
- [ ] File drop (load a file as input bytes)
- [ ] Companion Burp Suite extension

## License

Copyright (c) 2026 Rajnish Anand. Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).

- **Free** for personal use, study, research, hobby projects, CTFs, and for charities, schools,
  public research and government organizations.
- **Commercial use is not allowed** under this license (for example inside a company's paid work,
  or built into a product or service that is sold). For a commercial license, contact the author
  via [GitHub](https://github.com/whiteevilsec).
- If you share or modify it, include the [LICENSE](LICENSE) file (with its `Required Notice:` line).
