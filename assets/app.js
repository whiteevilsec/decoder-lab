/*! Decoder Lab - UI. PolyForm Noncommercial License 1.0.0 (see LICENSE). */
(() => {
  'use strict';
  const C = window.Codecs;
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  };

  const inputEl = $('#input');
  const modeEl = $('#input-mode');
  const stepsEl = $('#steps');
  const statusEl = $('#status');
  const inputMeta = $('#input-meta');

  const state = { steps: [] }; // each: { id, view: 'text' | 'hex' }
  let refs = [];               // DOM refs per step
  let lastResults = [];        // { bytes } | { error } | { skipped }
  let runId = 0;

  function setStatus(msg, isErr) {
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('err', !!isErr);
  }

  /* ---------- input ---------- */
  async function parseInput() {
    const v = inputEl.value;
    if (modeEl.value === 'hex') {
      if (!v.trim()) return new Uint8Array(0);
      return C.run('hex-decode', C.util.toBytes(v));
    }
    return C.util.toBytes(v);
  }

  /* ---------- display helpers ---------- */
  function hexdump(b) {
    const max = Math.min(b.length, 65536);
    const lines = [];
    for (let o = 0; o < max; o += 16) {
      const row = b.subarray(o, Math.min(o + 16, max));
      const hex = Array.from(row, (x) => x.toString(16).padStart(2, '0')).join(' ').padEnd(47, ' ');
      const asc = Array.from(row, (x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('');
      lines.push(o.toString(16).padStart(8, '0') + '  ' + hex + '  ' + asc);
    }
    if (b.length > max) lines.push(`... ${b.length - max} more bytes not shown`);
    return lines.join('\n');
  }
  const MAX_CHARS = 500000;
  function render(bytes, view) {
    if (view === 'hex') return { shown: hexdump(bytes), note: `${bytes.length} bytes` };
    const { text, utf8 } = C.util.decodeLoose(bytes);
    const cut = text.length > MAX_CHARS;
    return {
      shown: cut ? text.slice(0, MAX_CHARS) : text,
      note: `${bytes.length} bytes` + (utf8 ? ' - UTF-8 text' : ' - binary data (shown as Latin-1; use Hex view)') + (cut ? ` - display truncated to ${MAX_CHARS} chars` : ''),
    };
  }

  /**
   * Make a box tall enough for its content. CSS min-height / max-height (110px .. 60% of the screen)
   * keep it from getting tiny or taking over the page; past the max it scrolls inside. Dragging the
   * corner still works until the content next changes.
   */
  function fitBox(ta) {
    if (!ta.isConnected) return;
    const y = window.scrollY; // collapsing to 'auto' for a moment can shorten the page; don't let it jump
    ta.style.height = 'auto';
    const cs = getComputedStyle(ta);
    ta.style.height = ta.scrollHeight + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) + 'px';
    if (window.scrollY !== y) window.scrollTo(window.scrollX, y);
  }
  const fitted = new WeakMap(); // box -> value it was last sized for, so unchanged boxes are skipped
  function fitIfChanged(ta) {
    if (!ta.isConnected || fitted.get(ta) === ta.value) return;
    fitted.set(ta, ta.value);
    fitBox(ta);
  }
  function fitAll() {
    fitBox(inputEl);
    refs.forEach((r) => fitBox(r.out));
  }

  /* ---------- compute + paint ---------- */
  async function recompute() {
    const token = ++runId;
    let cur = null;
    let inputErr = null;
    fitIfChanged(inputEl);
    try { cur = await parseInput(); } catch (e) { inputErr = e.message || String(e); }
    if (token !== runId) return;
    inputMeta.classList.toggle('err', !!inputErr);
    inputMeta.textContent = inputErr ? inputErr : `${inputEl.value.length} chars - ${cur.length} bytes`;

    const results = [];
    for (const step of state.steps) {
      if (cur === null) { results.push({ skipped: true }); continue; }
      try { cur = await C.run(step.id, cur, step.params); results.push({ bytes: cur }); }
      catch (e) { results.push({ error: e.message || String(e) }); cur = null; }
      if (token !== runId) return;
    }
    lastResults = results;
    paint();
  }

  function paint() {
    refs.forEach((r, i) => {
      const res = lastResults[i];
      r.card.classList.toggle('has-error', !!(res && res.error));
      if (!res || res.skipped) { r.out.value = ''; r.meta.textContent = 'Waiting for a valid previous step.'; }
      else if (res.error) { r.out.value = ''; r.meta.textContent = res.error; }
      else {
        const { shown, note } = render(res.bytes, state.steps[i].view);
        r.out.value = shown;
        r.meta.textContent = note;
      }
      fitIfChanged(r.out);
    });
  }

  /* ---------- steps UI ---------- */
  function buildSelect(current, onChange, label) {
    const sel = el('select', { 'aria-label': label });
    for (const g of C.groups) {
      const og = el('optgroup', { label: g === 'Decode' || g === 'Encode' ? g + ' as' : g });
      for (const c of C.list.filter((x) => x.group === g)) og.append(el('option', { value: c.id, text: c.label }));
      sel.append(og);
    }
    sel.value = current;
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }

  /** Copies text; returns true on success so callers only report success when it really happened. */
  async function copyText(t, okMsg = 'Copied to clipboard.') {
    try { await navigator.clipboard.writeText(t); setStatus(okMsg); return true; }
    catch (e) { setStatus('Copy blocked by the browser. Select the text and copy manually.', true); return false; }
  }

  /**
   * Copies a step's real result, not the text box: the box is cut at MAX_CHARS and cannot hold
   * a carriage return. Hex view copies the bytes as plain hex (paste it back with "Input as: Hex bytes").
   */
  function copyStep(i) {
    const res = lastResults[i];
    if (!res || !res.bytes) { setStatus('Nothing to copy: this step has no output.', true); return; }
    if (state.steps[i].view === 'hex') { copyText(C.util.bytesToHex(res.bytes), `Copied ${res.bytes.length} bytes as hex.`); return; }
    const { text, utf8 } = C.util.decodeLoose(res.bytes);
    copyText(text, utf8 ? 'Copied to clipboard.' : 'Copied as text, but this is binary data: use the Hex view to copy the exact bytes.');
  }

  function renderSteps() {
    stepsEl.replaceChildren();
    refs = state.steps.map((step, i) => {
      const out = el('textarea', { readonly: '', spellcheck: 'false', 'aria-label': `Output of step ${i + 1}` });
      const meta = el('div', { class: 'meta' });
      const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Output view' });
      const bText = el('button', { type: 'button', text: 'Text' });
      const bHex = el('button', { type: 'button', text: 'Hex' });
      const syncSeg = () => {
        bText.setAttribute('aria-pressed', String(step.view === 'text'));
        bHex.setAttribute('aria-pressed', String(step.view === 'hex'));
      };
      bText.onclick = () => { step.view = 'text'; syncSeg(); paint(); };
      bHex.onclick = () => { step.view = 'hex'; syncSeg(); paint(); };
      seg.append(bText, bHex);
      syncSeg();

      // Settings box (e.g. the secret key for JWT signing). Values live in step.params, so switching
      // between HS256 / HS384 / HS512 keeps the key that was typed.
      const paramsBox = el('div', { class: 'params' });
      const fillParams = () => {
        const defs = (C.get(step.id) || {}).params || [];
        paramsBox.hidden = !defs.length;
        paramsBox.replaceChildren(...defs.map((d) => {
          const input = el('input', {
            type: 'text', class: 'param', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
            placeholder: d.placeholder || '', 'aria-label': `${d.label} for step ${i + 1}`,
          });
          input.value = step.params[d.name] || '';
          input.addEventListener('input', () => { step.params[d.name] = input.value; recompute(); });
          return el('label', { class: 'param-row' }, el('span', { text: d.label }), input);
        }));
      };
      fillParams();

      const select = buildSelect(step.id, (v) => { step.id = v; setStatus(''); fillParams(); recompute(); }, `Operation for step ${i + 1}`);

      const copy = el('button', { class: 'btn small', type: 'button', text: 'Copy', title: 'Copy the full output (Hex view copies plain hex)', onclick: () => copyStep(i) });
      const reuse = el('button', {
        class: 'btn small', type: 'button', text: 'Use as input',
        title: 'Make this output the new input and drop the steps above it',
        onclick: () => useAsInput(i),
      });
      const remove = el('button', {
        class: 'btn small', type: 'button', text: 'Remove', 'aria-label': `Remove step ${i + 1}`,
        onclick: () => { state.steps.splice(i, 1); renderSteps(); recompute(); },
      });

      const head = el('div', { class: 'card-head' },
        el('div', { class: 'lead' }, el('span', { class: 'badge', text: String(i + 1) }), select),
        el('div', { class: 'controls' }, seg, copy, reuse, remove));
      const card = el('section', { class: 'card step' }, head, paramsBox, out, meta);
      stepsEl.append(card);
      return { card, out, meta };
    });
  }

  function useAsInput(i) {
    const res = lastResults[i];
    if (!res || !res.bytes) return;
    const { text, utf8 } = C.util.decodeLoose(res.bytes);
    // A text box turns "\r\n" into "\n", so text containing a carriage return goes in as hex to keep every byte.
    if (utf8 && !text.includes(String.fromCharCode(13))) { modeEl.value = 'text'; inputEl.value = text; }
    else { modeEl.value = 'hex'; inputEl.value = C.util.bytesToHex(res.bytes); }
    state.steps.splice(0, i + 1);
    renderSteps();
    recompute();
  }

  async function endBytes() {
    for (let i = lastResults.length - 1; i >= 0; i--) if (lastResults[i].bytes) return lastResults[i].bytes;
    try { return await parseInput(); } catch (e) { return null; }
  }

  const newStep = (id) => ({ id, view: 'text', params: {} });

  /** After a JWT decode step, the natural next step is re-encoding it with the same algorithm. */
  function jwtReencodeFor(bytes) {
    try {
      const o = JSON.parse(C.util.text(bytes));
      if (!o || !o.header || typeof o.header !== 'object' || !('payload' in o)) return null;
      const alg = String(o.header.alg || '');
      if (alg.toLowerCase() === 'none') return 'jwt-encode-none';
      return /^HS(256|384|512)$/.test(alg) ? 'jwt-sign-' + alg.toLowerCase() : 'jwt-sign-hs256';
    } catch (e) { return null; }
  }

  async function addStep() {
    let id = 'base64-decode';
    const end = await endBytes();
    if (end) {
      const s = await C.suggest(end);
      if (s.length) id = s[0].id;
      else id = jwtReencodeFor(end) || id;
    }
    state.steps.push(newStep(id));
    renderSteps();
    recompute();
  }

  async function smartDecode() {
    let start;
    try { start = await parseInput(); } catch (e) { setStatus(e.message, true); return; }
    const { steps } = await C.autoDecode(start);
    if (!steps.length) { setStatus('Nothing recognisable to decode. Add a step manually.', true); return; }
    state.steps = steps.map(newStep);
    renderSteps();
    await recompute();
    setStatus(`Applied ${steps.length} step${steps.length > 1 ? 's' : ''}: ` + steps.map((id) => C.get(id).label).join(' > '));
  }

  /* ---------- share link ---------- */
  function shareLink() {
    const payload = JSON.stringify({ m: modeEl.value, i: inputEl.value, s: state.steps.map((s) => s.id) });
    const frag = C.util.b64encode(C.util.toBytes(payload), true);
    const url = location.href.split('#')[0] + '#s=' + frag;
    // Step settings such as signing keys are deliberately left out of share links.
    const hadKeys = state.steps.some((s) => Object.values(s.params).some(Boolean));
    copyText(url, 'Share link copied. It contains your input; do not share secrets.'
      + (hadKeys ? ' Keys are not included in the link.' : '')
      + (url.length > 8000 ? ` The link is long (${url.length} characters) and some apps may cut it off.` : ''));
  }
  const MAX_SHARED_STEPS = 100; // a link with thousands of steps would make the page crawl
  function loadFromHash() {
    const m = /^#s=([\w-]+)$/.exec(location.hash);
    if (!m) return false;
    try {
      const d = JSON.parse(C.util.text(C.util.b64decode(m[1])));
      if (typeof d.i !== 'string' || !Array.isArray(d.s)) return false;
      modeEl.value = d.m === 'hex' ? 'hex' : 'text';
      inputEl.value = d.i;
      setStatus('');
      const ids = d.s.filter((id) => typeof id === 'string' && C.get(id));
      state.steps = ids.slice(0, MAX_SHARED_STEPS).map(newStep);
      if (ids.length > MAX_SHARED_STEPS) setStatus(`This link had ${ids.length} steps; only the first ${MAX_SHARED_STEPS} were loaded.`, true);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- theme ---------- */
  function applyTheme(t) { document.documentElement.setAttribute('data-theme', t); }
  (function initTheme() {
    // The saved theme is applied by assets/theme.js in <head>, before the page is drawn (no flash).
    $('#theme').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem('decoder-lab-theme', next); } catch (e) { /* ignore */ }
    });
  })();

  /* ---------- wiring ---------- */
  // Small inputs update instantly; big pastes wait until typing pauses so the page stays responsive.
  const DEBOUNCE_FROM = 20000;
  let inputTimer = 0;
  inputEl.addEventListener('input', () => {
    setStatus('');
    clearTimeout(inputTimer);
    if (inputEl.value.length < DEBOUNCE_FROM) recompute();
    else inputTimer = setTimeout(recompute, 200);
  });
  modeEl.addEventListener('change', () => { setStatus(''); recompute(); });
  $('#add-step').addEventListener('click', addStep);
  $('#smart').addEventListener('click', smartDecode);
  $('#share').addEventListener('click', shareLink);
  // Ctrl+Enter (Cmd+Enter on Mac) in the input runs Smart decode.
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); smartDecode(); }
  });
  $('#clear').addEventListener('click', () => {
    // Drop a loaded share link from the address bar, otherwise a refresh brings the old data back.
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    inputEl.value = ''; modeEl.value = 'text'; state.steps = []; setStatus('');
    renderSteps(); recompute(); inputEl.focus();
  });
  $('#examples').addEventListener('change', (e) => {
    if (!e.target.value) return;
    modeEl.value = 'text';
    inputEl.value = e.target.value;
    e.target.value = '';
    state.steps = [];
    renderSteps();
    smartDecode();
  });

  // A wider or taller window changes how much text fits per line and the 60% limit: resize the boxes again.
  let resizeTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(fitAll, 150); });

  // Opening another share link in an already-open tab only changes the hash: reload the state then.
  window.addEventListener('hashchange', () => {
    if (!loadFromHash()) return;
    if (!statusEl.textContent) setStatus('Loaded from share link.'); // keep a warning set while loading
    renderSteps();
    recompute();
  });

  if (loadFromHash()) renderSteps();
  recompute();
})();
