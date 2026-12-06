# Decoder Lab

[![CI](https://github.com/[your-github-username]/decoder-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/[your-github-username]/decoder-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A free, Burp Suite Decoder-style encoder / decoder / hash tool that runs **100% in your browser**.
No backend, no tracking, no uploads: paste a token, cookie or payload and peel it apart layer by layer.

**Live demo:** https://[your-github-username].github.io/decoder-lab/

## Features

- **Chained steps** like Burp's Decoder: every step feeds the next one.
- **Smart decode**: heuristically detects the encoding at each layer and keeps decoding
  (double URL-encoding, Base64 inside hex, Base64 + gzip, JWTs, Unicode escapes, ...).
- **Decode / Encode / Hash / Transform** operations:
  URL, Base64, Base64URL, Base32, Hex, Binary, Octal, Decimal, HTML entities, Unicode and `\x` escapes,
  Quoted-Printable, JWT, Gzip / Zlib / raw Deflate, MD5, SHA-1/256/384/512, ROT13/ROT47, JSON beautify/minify, ...
- **Binary-safe**: work on raw bytes; switch any output to a **hex dump** view.
- **Hex input mode**, copy buttons, "use as input", light/dark theme.
- **Share links**: the state is stored in the URL fragment (never sent to a server).
- Zero dependencies, no build step. Plain HTML, CSS and JS.

## Privacy

All processing happens locally in your browser tab. Share links embed your input in the URL
fragment, so only share them when the data is not sensitive.

## Run locally

```bash
git clone https://github.com/[your-github-username]/decoder-lab.git
cd decoder-lab
npm start          # serves http://localhost:8080  (python3 -m http.server)
npm test           # runs the codec unit tests (Node >= 18)
```

## Deploy on GitHub Pages (free)

1. Push this repo to GitHub (public).
2. **Settings > Pages > Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder = `/ (root)`.
3. Wait about a minute. The site is live at `https://[your-github-username].github.io/decoder-lab/`.

## Project layout

```
index.html          page
assets/codecs.js    encode / decode / hash engine (works in browser and Node)
assets/app.js       UI logic
assets/style.css    styles
tests/              node:test unit tests
```

## Adding a new codec

Add an entry to the `REG` array in `assets/codecs.js`:

```js
{ id: 'my-op', group: 'Decode', label: 'My format', fn: (bytes) => /* return Uint8Array */ },
```

Then add a test in `tests/codecs.test.js`. Pull requests are welcome.

## Roadmap

- [ ] Custom XOR / key-based operations
- [ ] Base58, Punycode, Morse
- [ ] File drop (load a file as input bytes)
- [ ] Companion Burp Suite extension

## License

[MIT](LICENSE) (c) 2026 [Your Name]
