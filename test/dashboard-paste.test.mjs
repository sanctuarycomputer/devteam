// kit-691: paste an image into a dashboard text box (design paste-images-from-the-clipboard-into-ter.md, The paste
// rules and Text boxes). Every box that takes a dropped file (.dropbox[data-drop], kit-171's pills) takes a pasted
// image the same way: the page's paste listener applies the paste rules (P1 to P4: real text pastes as text, an
// image with no text or only its name or address is a file, other files are refused with a note), names a clipboard
// image pasted-<YYYYMMDD>-<HHMMSS>.<ext>, redraws a type Claude Code can't take as PNG, and hands the files to
// kit-171's addFiles, the drop's own function. A secret's box and a View page upload nothing.
// Real headless Chrome over a real dashboard (kit-1207's compound-box fixture: a threads fixture, DEVTEAM_BOX=off,
// so POST /upload is the laptop's route). Each paste is a synthetic ClipboardEvent carrying what that browser puts
// on the clipboard; the text cases are pasted for real too (the browser's own clipboard, Ctrl+V), to see the text
// land at the caret.
// Run: /usr/local/bin/node --test --test-concurrency=2 test/dashboard-paste.test.mjs (Node 22: on 18 the Chrome
// tests skip), with a throwaway HOME and every DEVTEAM_* unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive } from './lib/chrome.mjs';
import { J, CTRL, X, P, compoundBoxFile, boxes, ownerTurns } from './lib/kit-1207-compound-box.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ON = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 };
const RATE = ['--stake', '1', '--urgency', '1'];

compoundBoxFile();

// The page's side: what each upload sent (its name and first bytes), a paste built from a case, the clipboard
// read calls (none may happen), and a box's state after a paste (its pills, the field, the note).
const HELPERS = `(() => {
  if (window.__pasteHelpers) return;
  window.__pasteHelpers = true;
  window.__upBodies = [];
  const f0 = window.fetch;
  window.fetch = (u, o) => {
    if (o?.method === 'POST' && String(u).startsWith('/upload') && o.body instanceof Blob) { const rec = { name: new URL(String(u), location.href).searchParams.get('name'), type: o.body.type, head: null }; window.__upBodies.push(rec); o.body.slice(0, 8).arrayBuffer().then((b) => { rec.head = [...new Uint8Array(b)]; }); }
    return f0(u, o);
  };
  window.__clipReads = [];
  if (navigator.clipboard) for (const m of ['read', 'readText']) { const was = navigator.clipboard[m]?.bind(navigator.clipboard); navigator.clipboard[m] = (...a) => { window.__clipReads.push(m); return was ? was(...a) : Promise.reject(new Error('none')); }; }
  // a 2x2 PNG, drawn here; a 1x1 24-bit BMP, by its bytes; bytes no browser decodes
  window.__png = async (name, type = 'image/png') => { const c = document.createElement('canvas'); c.width = 2; c.height = 2; c.getContext('2d').fillRect(0, 0, 1, 1); const b = await new Promise((r) => c.toBlob(r, 'image/png')); return new File([b], name, { type }); };
  const BMP = [66, 77, 58, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 24, 0, 0, 0, 0, 0, 4, 0, 0, 0, 19, 11, 0, 0, 19, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0];
  window.__file = async (f) => f.kind === 'png' ? window.__png(f.name, f.type) : f.kind === 'bmp' ? new File([new Uint8Array(BMP)], f.name, { type: 'image/bmp' }) : f.kind === 'junk' ? new File(['not an image at all'], f.name, { type: f.type }) : new File(['%PDF-1.4 a page'], f.name, { type: 'application/pdf' });
  window.__dtOf = async (c) => { const dt = new DataTransfer(); for (const f of c.files ?? []) dt.items.add(await window.__file(f)); if (c.text !== undefined) dt.setData('text/plain', c.text); if (c.html !== undefined) dt.setData('text/html', c.html); return dt; };
  // a paste as that browser gives it, at the field: whether the page took it from the browser (prevented)
  window.__pasteAt = async (sel, c) => { const el = document.querySelector(sel); el.focus(); const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: await window.__dtOf(c) }); el.dispatchEvent(e); return e.defaultPrevented; };
  window.__dropAt = async (sel, c) => { const el = document.querySelector(sel); const dt = await window.__dtOf(c); for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt })); };
  window.__boxState = (sel) => { const b = document.querySelector(sel)?.closest('.cbox'); return { pills: [...(b?.querySelectorAll('.att-pill') ?? [])].map((x) => x.dataset.pillState + ' ' + x.querySelector('.pill-name').textContent), note: b?.querySelector('[data-paste-note]:not([hidden])')?.textContent ?? '', value: document.querySelector(sel)?.value ?? null }; };
  window.__clear = (sel) => { const f = document.querySelector(sel); const key = f.closest('.cbox')?.dataset.drop; if (key !== undefined) { ATTACH.delete(key); drawPills(key); } f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); const n = f.closest('.cbox')?.querySelector('[data-paste-note]'); if (n) { n.hidden = true; n.textContent = ''; } };
})()`;
const helpers = () => P.p.ev(HELPERS);
const ups = () => P.p.ev('window.__ups.length');
// every upload answered and drawn: no pill still uploading in the box
const settled = (field) => P.soon(`![...(document.querySelector(${J(field)})?.closest('.cbox')?.querySelectorAll('.att-pill') ?? [])].some((x) => x.dataset.pillState === 'up')`, `${field}: every upload answered`);
// the box's own button (beside it in its row), else the one named: pressed as a click
const PRESS = (field, sel) => `(() => { const b = document.querySelector(${J(field)}).closest('.cb-row')?.querySelector(':scope > button') ?? document.querySelector(${J(sel)}); b.click(); return true; })()`;
// A case that expects nothing (text, empty, a secret, View): nothing may happen in a short while after it.
const quiet = () => P.p.ev('new Promise((r) => setTimeout(r, 400))');
// A case that expects something waits for that, bounded (a BMP's redraw is async), and never throws: the asserts
// that follow say what was wrong.
const until = async (expr, ms = 15000) => { const end = Date.now() + ms; for (;;) { if (await P.p.ev(expr)) return true; if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, 100)); } };
// the box's taken pills number n and its note reads note
const shows = (field, n, note = '') => `(() => { const s = __boxState(${J(field)}); return s.pills.filter((x) => x.startsWith('ok ')).length === ${n} && s.note === ${J(note)}; })()`;

// The cases (design, The paste rules, rows P1 to P4; the ticket's list and its notes): what the clipboard carries,
// and what the box must do. image: the pills it adds; text: the browser keeps the paste (not prevented, no pill).
const IMG = { kind: 'png', name: 'image.png', type: 'image/png' };
const CHROME_HTML = '<meta charset=\'utf-8\'><img src="https://x.test/a.png"/>';
// Firefox's image address has no image extension here, so only the address rule (a) names it
const FIREFOX_HTML = '<meta charset=\'utf-8\'><html><body><!--StartFragment--><img src="https://x.test/image?id=7"><!--EndFragment--></body></html>';
const TABLE_HTML = '<meta charset=\'utf-8\'><google-sheets-html-origin><table><tbody><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></tbody></table>';
const CELL_HTML = '<meta charset=\'utf-8\'><table><tbody><tr><td>https://x.test/a</td></tr></tbody></table>';
const IMAGES_ONLY = 'Only images paste here. Drop other files instead.';
const UNREADABLE = "That image can't be read here. Save it and drop the file.";
const CASES = [
  // P2: an image, with no text or text that only names it
  { name: 'a screenshot (one PNG, no text)', c: { files: [IMG] }, pills: 1 },
  { name: "Chrome's Copy Image (a PNG and HTML of a lone <img>)", c: { files: [IMG], html: CHROME_HTML }, pills: 1 },
  { name: "Firefox's Copy Image (the image, its URL as text, one <img> in Chrome's wrappers)", c: { files: [IMG], text: 'https://x.test/image?id=7', html: FIREFOX_HTML }, pills: 1 },
  { name: "an image with its source file's name as text ('cat.png', the image named image.png)", c: { files: [IMG], text: 'cat.png' }, pills: 1 },
  { name: "a camera's name in capitals as text ('IMG_0001.JPG', the image named image.png)", c: { files: [IMG], text: 'IMG_0001.JPG' }, pills: 1 },
  { name: "a Finder copy of shot.jpg (the file plus 'shot.jpg' as text)", c: { files: [{ kind: 'png', name: 'shot.jpg', type: 'image/jpeg' }], text: 'shot.jpg' }, pills: 1 },
  { name: 'an <img> with a <meta> inside its body (an editor\'s copy)', c: { files: [IMG], html: '<html><body><!--StartFragment--><meta charset="utf-8"><img src="https://x.test/b.png"><!--EndFragment--></body></html>' }, pills: 1 },
  { name: 'a copied file named by its path (/Users/me/Desktop/logo.png)', c: { files: [{ kind: 'png', name: 'logo.png', type: 'image/png' }], text: '/Users/me/Desktop/logo.png' }, pills: 1 },
  { name: 'a copied file named by a Windows path with spaces (C:\\Users\\me\\Screen Shot.png)', c: { files: [{ kind: 'png', name: 'Screen Shot.png', type: 'image/png' }], text: 'C:\\Users\\me\\Screen Shot.png' }, pills: 1 },
  // P1: real text with an image: the text pastes, the image is ignored
  { name: "a spreadsheet's cells (an image, tab-separated text, HTML with a table)", c: { files: [IMG], text: 'a\tb\n1\t2', html: TABLE_HTML }, text: true },
  { name: 'a single cell holding a URL (an image, the URL with a trailing \\r\\n, HTML with a table)', c: { files: [IMG], text: 'https://x.test/a\r\n', html: CELL_HTML }, text: true },
  { name: 'a one-word text with an image', c: { files: [IMG], text: 'hello' }, text: true },
  { name: "an address followed by words ('https://x.test/a is down') with an image", c: { files: [IMG], text: 'https://x.test/a is down' }, text: true },
  { name: 'an address with a line separator (U+2028) in it, with an image', c: { files: [IMG], text: 'https://x.test/a\u2028more' }, text: true },
  { name: "words, then a line separator (U+2028) and the image's path", c: { files: [IMG], text: 'look here\u2028/x/image.png' }, text: true },
  { name: "words ending in the image's name ('see the logo', an image named logo)", c: { files: [{ kind: 'png', name: 'logo', type: 'image/png' }], text: 'see the logo' }, text: true },
  { name: "words ending in an image extension ('look at chart.png') with an image", c: { files: [IMG], text: 'look at chart.png' }, text: true },
  // P2b, P3, P4
  { name: 'a PNG with a PDF', c: { files: [IMG, { kind: 'pdf', name: 'doc.pdf' }] }, pills: 1, note: IMAGES_ONLY },
  { name: 'a PDF alone', c: { files: [{ kind: 'pdf', name: 'doc.pdf' }] }, pills: 0, note: IMAGES_ONLY, prevented: true },
  { name: 'an empty paste', c: {}, pills: 0, prevented: false },
];

// The three boxes the rules run in: an Inbox answer's note, a thread reply, a new thread (the dock).
function ruleBoxes() {
  const all = boxes(X);
  return ['the Inbox answer note', 'the thread reply box', "a new thread's box (the dock)"].map((n) => all.find((b) => b[0] === n));
}

async function runCase(field, k) {
  await P.p.ev(`__clear(${J(field)})`);
  const before = await ups();
  const prevented = await P.p.ev(`__pasteAt(${J(field)}, ${J(k.c)})`);
  if (k.text || (!k.pills && !k.note)) await quiet();
  else await until(shows(field, k.pills, k.note ?? ''));
  await settled(field);
  const s = await P.p.ev(`__boxState(${J(field)})`);
  const uploads = (await ups()) - before;
  return { prevented, s, uploads };
}

// The text cases pasted for real, through the browser's own clipboard (Ctrl+V), in an open box: the text lands at
// the caret with no pill; and a real screenshot is one pill with the field untouched.
async function realPastes(bname, field, cases) {
  const origin = await P.p.ev('location.origin');
  await P.p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await P.p.send('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  try {
    const REAL = cases ?? [
      ...CASES.filter((k) => k.text && k.c.files?.every((f) => f.name === 'image.png') && !/\u2028/.test(k.c.text)),
      CASES[0],
    ];
    for (const k of REAL) {
      await P.p.ev(`__clear(${J(field)})`);
      // the clipboard: what the case carries, as the async clipboard takes it (image/png, text/plain, text/html)
      const put = await P.p.ev(`(async () => { const parts = { 'image/png': await __png('x.png') }; ${k.c.text !== undefined ? `parts['text/plain'] = new Blob([${J(k.c.text)}], { type: 'text/plain' });` : ''} ${k.c.html !== undefined ? `parts['text/html'] = new Blob([${J(k.c.html)}], { type: 'text/html' });` : ''} try { await navigator.clipboard.write([new ClipboardItem(parts)]); return 'ok'; } catch (e) { return e.message; } })()`);
      assert.equal(put, 'ok', `${k.name}: the clipboard written`);
      await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.focus(); f.value = 'ab'; f.setSelectionRange(1, 1); })()`);
      const before = await ups();
      await P.p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: CTRL, commands: ['paste'] });
      await P.p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: CTRL });
      if (k.text) await quiet();
      else await until(shows(field, 1));
      await settled(field);
      const s = await P.p.ev(`__boxState(${J(field)})`);
      if (k.text) assert.deepEqual([s.value, s.pills, (await ups()) - before], [`a${k.c.text.replace(/\r\n/g, '\n')}b`, [], 0], `${bname}, ${k.name}, pasted for real: the text at the caret, no pill`);
      else assert.deepEqual([s.value, s.pills.length, (await ups()) - before], ['ab', 1, 1], `${bname}, ${k.name}, pasted for real: one pill, the field as it was`);
    }
  } finally {
    await P.p.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    await P.p.ev(`__clear(${J(field)})`);
  }
}

// --- kit-1583: an image whose HTML wraps its <img>, or whose text is only its file's path ----------------------------
// What Slack, Notion and Google Docs put beside a copied image, and a screenshot tool's path with spaces: before
// kit-1583 each was left to the browser, which typed the path or, with no text, nothing at all. Each case is its own
// subtest, so each goes red on its own; the last ones must stay text.
const WRAP_IMG = '<img src="https://x.test/a.png" width="2" height="2">';
const WRAPPED = [
  { name: "Slack's or Notion's copy (a PNG, HTML of <span><img></span>, no text)", c: { files: [IMG], html: `<meta charset="utf-8"><span>${WRAP_IMG}</span>` }, pills: 1, real: true },
  { name: "Google Docs' copy (a PNG, HTML of <b id=docs-internal-guid-…><img></b>, empty text)", c: { files: [IMG], text: '', html: `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b3c4d-7fff-0e1f-2a3b-4c5d6e7f8a9b">${WRAP_IMG}</b>` }, pills: 1, real: true },
  { name: 'HTML with no visible text: a comment, a <style>, a <script>, an empty paragraph and two <img>', c: { files: [IMG], html: `<div><!--x--><style>p { color: red }</style><script>go()</script><p><br></p>${WRAP_IMG}<img src="https://x.test/b.png"></div>` }, pills: 1 },
  { name: "blank text beside wrapped HTML (a PNG, <span><img></span>, text ' \\n')", c: { files: [IMG], text: ' \n', html: `<span>${WRAP_IMG}</span>` }, pills: 1 },
  { name: "an attachment's U+FFFC as the only text, no HTML (a rich text copy)", c: { files: [IMG], text: '\uFFFC' }, pills: 1 },
  { name: 'a linked image (HTML of <a href><img></a>, the link as text): the image, not the link', c: { files: [IMG], text: 'https://x.test/p', html: `<a href="https://x.test/p">${WRAP_IMG}</a>` }, pills: 1 },
  { name: "a screenshot tool's path with spaces as text (/Users/o/Desktop/CleanShot … .png, the image named image.png)", c: { files: [IMG], text: '/Users/o/Desktop/CleanShot 2026-12-11 at 14.20.00@2x.png' }, pills: 1, real: true },
  { name: 'a home path with spaces as text (~/Desktop/Screen Shot 1.png)', c: { files: [IMG], text: '~/Desktop/Screen Shot 1.png' }, pills: 1 },
  { name: 'a Windows path with spaces as text, not the image\'s name (C:\\Users\\o\\Pictures\\Screen Shot 2.jpg)', c: { files: [IMG], text: 'C:\\Users\\o\\Pictures\\Screen Shot 2.jpg' }, pills: 1 },
  { name: "an <img>'s alt words as text (HTML of a lone <img alt>)", c: { files: [IMG], text: 'a cat on a mat', html: '<img alt="a cat on a mat" src="https://x.test/a.png">' }, text: true, real: true },
  { name: "a slash word and words ending in an image extension ('/giphy party.gif')", c: { files: [IMG], text: '/giphy party.gif' }, text: true },
  { name: "a path to a PDF with spaces ('/Users/o/Desktop/notes and chart.pdf')", c: { files: [IMG], text: '/Users/o/Desktop/notes and chart.pdf' }, text: true },
  { name: "a link's words beside an <img>, the address as text (a chat message: its HTML has visible text)", c: { files: [IMG], text: 'https://x.test/p', html: `<p><a href="https://x.test/p">https://x.test/p</a></p><span>${WRAP_IMG}</span>` }, text: true },
  { name: "an <img> alone in a table's cell, its address as text (a spreadsheet's picture, P1)", c: { files: [IMG], text: 'https://x.test/a.png', html: `<table><tr><td>${WRAP_IMG}</td></tr></table>` }, text: true },
  { name: "an <img> alone in a table's cell, no text: left to the browser (P1, as on the Terminal page)", c: { files: [IMG], html: `<table><tr><td>${WRAP_IMG}</td></tr></table>` }, text: true },
];
test('text box paste, wrapped images (kit-1583): in an Inbox answer\'s note, an image whose HTML has no visible text, or whose text is only an absolute path to an image, is one pill and one upload, pasted or by a real Ctrl+V; an alt text, a slash word and a path to a PDF stay text', ON, async (t) => {
  const [bname, open, field] = ruleBoxes()[0];
  await open(P);
  await helpers();
  for (const k of WRAPPED) {
    await t.test(`text box paste, wrapped images: ${k.name}`, async () => {
      const { prevented, s, uploads } = await runCase(field, k);
      const at = `${bname}, ${k.name}`;
      if (k.text) {
        assert.equal(prevented, false, `${at}: the paste is left to the browser (its text)`);
        assert.deepEqual([s.pills, uploads, s.note], [[], 0, ''], `${at}: no pill, no upload, no note`);
        return;
      }
      assert.deepEqual([prevented, s.pills.length, uploads, s.value], [true, 1, 1, ''], `${at}: taken from the browser, one pill, one POST /upload, no text typed (${J(s.pills)})`);
      assert.ok(s.pills[0].startsWith('ok '), `${at}: the pill uploaded (${J(s.pills)})`);
    });
  }
  for (const k of WRAPPED.filter((x) => x.real)) {
    await t.test(`text box paste, wrapped images: a real Ctrl+V of ${k.name}`, () => realPastes(bname, field, [k]));
  }
  await P.p.ev(`__clear(${J(field)})`);
});

// --- done-when 1: the rules -----------------------------------------------------------------------------------------
test('text box paste rules: in an Inbox answer\'s note, a thread reply and a new thread, each case of the design\'s paste rules (P1 to P4) gives its outcome; an image is one kit-171 pill uploaded by POST /upload, text stays the browser\'s and lands at the caret, a PDF adds no pill and says so', ON, async (t) => {
  for (const [bname, open, field] of ruleBoxes()) {
    await t.test(`text box paste rules: ${bname}`, async () => {
      await open(P);
      await helpers();
      for (const k of CASES) {
        const { prevented, s, uploads } = await runCase(field, k);
        const at = `${bname}, ${k.name}`;
        if (k.text) {
          assert.equal(prevented, false, `${at}: the paste is left to the browser (its text)`);
          assert.deepEqual([s.pills, uploads, s.note], [[], 0, ''], `${at}: no pill, no upload, no note`);
          continue;
        }
        assert.equal(prevented, k.prevented ?? true, `${at}: taken from the browser`);
        assert.equal(s.pills.length, k.pills, `${at}: ${k.pills} pill(s), got ${J(s.pills)}`);
        assert.ok(s.pills.every((x) => x.startsWith('ok ')), `${at}: each pill uploaded (${J(s.pills)})`);
        assert.equal(uploads, k.pills, `${at}: one POST /upload per pill`);
        assert.equal(s.note, k.note ?? '', `${at}: the note`);
        assert.equal(s.value, '', `${at}: no text typed into the field`);
      }
      await P.p.ev(`__clear(${J(field)})`);
    });
    await t.test(`text box paste rules: a real Ctrl+V in ${bname} puts real text at the caret and a screenshot in a pill`, () => realPastes(bname, field));
  }

});

// --- done-when 2: the names and types -------------------------------------------------------------------------------
test('text box paste names: a clipboard image.png uploads as pasted-<YYYYMMDD>-<HHMMSS>.png; shot.jpg keeps its name; a BMP is redrawn and uploaded as PNG; an image the browser can\'t decode says so and uploads nothing', ON, async (t) => {
  const [, open, field] = ruleBoxes()[1];
  await open(P);
  await helpers();
  const last = () => P.p.ev('window.__upBodies.at(-1) ?? null');
  const stampOf = (d) => `${d.y}${d.mo}${d.d}-${d.h}${d.mi}${d.s}`;
  const now = () => P.p.ev(`(() => { const d = new Date(), two = (n) => String(n).padStart(2, '0'); return { y: d.getFullYear(), mo: two(d.getMonth() + 1), d: two(d.getDate()), h: two(d.getHours()), mi: two(d.getMinutes()), s: two(d.getSeconds()) }; })()`);
  await P.p.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kathmandu' });
  t.after(() => P.p.send('Emulation.setTimezoneOverride', { timezoneId: '' }).catch(() => {}));
  const named = async (c, want = 1) => {
    await P.p.ev(`__clear(${J(field)})`);
    const n0 = await P.p.ev('window.__upBodies.length');
    const t0 = stampOf(await now());
    await P.p.ev(`__pasteAt(${J(field)}, ${J(c)})`);
    if (want) await until(`window.__upBodies.length === ${n0 + want} && window.__upBodies.at(-1).head !== null && ${shows(field, want)}`);
    else await until(`__boxState(${J(field)}).note !== ''`);
    await settled(field);
    const t1 = stampOf(await now());
    return { n: (await P.p.ev('window.__upBodies.length')) - n0, up: await last(), s: await P.p.ev(`__boxState(${J(field)})`), t0, t1 };
  };
  const PNG_HEAD = [137, 80, 78, 71, 13, 10, 26, 10];

  const a = await named({ files: [IMG] });
  assert.equal(a.n, 1, 'image.png: one upload');
  const m = /^pasted-(\d{8}-\d{6})\.png$/.exec(a.up.name);
  assert.ok(m, `image.png is uploaded as pasted-<YYYYMMDD>-<HHMMSS>.png, got ${a.up.name}`);
  assert.ok(m[1] >= a.t0 && m[1] <= a.t1, `the stamp is the local time of the paste (${a.t0} .. ${a.t1}), got ${m[1]}`);
  assert.deepEqual(a.s.pills, [`ok ${a.up.name}`], 'its pill is named so');

  const b = await named({ files: [{ kind: 'png', name: 'shot.jpg', type: 'image/jpeg' }], text: 'shot.jpg' });
  assert.deepEqual([b.n, b.up.name, b.up.type], [1, 'shot.jpg', 'image/jpeg'], 'a copied file named shot.jpg keeps its name and type');

  const c = await named({ files: [{ kind: 'bmp', name: 'image.bmp' }] });
  assert.equal(c.n, 1, 'a BMP: one upload');
  assert.match(c.up.name, /^pasted-\d{8}-\d{6}\.png$/, 'a clipboard BMP is uploaded as pasted-<stamp>.png');
  assert.deepEqual([c.up.type, c.up.head], ['image/png', PNG_HEAD], 'its bytes are a PNG, redrawn');
  const c2 = await named({ files: [{ kind: 'bmp', name: 'diagram.bmp' }], text: 'diagram.bmp' });
  assert.deepEqual([c2.up.name, c2.up.type, c2.up.head], ['diagram.png', 'image/png', PNG_HEAD], 'a copied diagram.bmp is redrawn as diagram.png');

  const d = await named({ files: [{ kind: 'junk', name: 'image.tiff', type: 'image/tiff' }] }, 0);
  assert.deepEqual([d.n, d.s.pills, d.s.note], [0, [], UNREADABLE], "an image the browser can't decode: no upload, no pill, the note says so");
  await P.p.ev(`__clear(${J(field)})`);
});

// --- done-when 4: a paste is a drop ---------------------------------------------------------------------------------
test('text box paste is a drop: a dropped and a pasted PNG give identical pills through addFiles; the rules are one function (pasteRules) the listener calls; no clipboard read; a secret\'s box and a View page upload nothing', ON, async (t) => {
  const [, open, field] = ruleBoxes()[1];
  await t.test('text box paste is a drop: the same PNG dropped and pasted', async () => {
    await open(P);
    await helpers();
    await P.p.ev(`(() => { if (window.__addsWrapped) return; window.__addsWrapped = true; window.__adds = []; const a0 = window.addFiles; window.addFiles = (k, fs) => { window.__adds.push({ key: k, files: [...fs].map((f) => [f.name, f.type, f.size]) }); return a0(k, fs); }; })()`);
    const pillsHtml = () => P.p.ev(`(document.querySelector(${J(field)}).closest('.cbox').querySelector(':scope > .pills')?.innerHTML ?? '').replace(/data-pill-id="\\d+"/g, '')`);
    const SHOT = { files: [{ kind: 'png', name: 'shot.png', type: 'image/png' }] };
    await P.p.ev(`__clear(${J(field)}); window.__adds.length = 0`);
    await P.p.ev(`__dropAt(${J(field)}, ${J(SHOT)})`);
    await settled(field);
    const dropped = await pillsHtml();
    await P.p.ev(`__clear(${J(field)})`);
    await P.p.ev(`__pasteAt(${J(field)}, ${J({ ...SHOT, text: 'shot.png' })})`);
    await until(shows(field, 1));
    await settled(field);
    const pasted = await pillsHtml();
    assert.ok(dropped.includes('shot.png'), 'the drop is a pill');
    assert.equal(pasted, dropped, 'the pasted pill is the dropped one');
    const adds = await P.p.ev('window.__adds');
    assert.equal(adds.length, 2, `addFiles took both, the drop and the paste (${J(adds)})`);
    assert.deepEqual(adds[1], adds[0], 'with the same key and the same file');
    await P.p.ev(`__clear(${J(field)})`);
  });

  await t.test('text box paste is a drop: the rules are pasteRules, one function in the page, and the listener calls it', async () => {
    assert.equal(await P.p.ev('typeof pasteRules'), 'function', 'pasteRules is a function of the page');
    // what it says for a case, called as kit-692 would call it
    const rule = (c) => P.p.ev(`(async () => { const r = pasteRules(await __dtOf(${J(c)})); return { take: r.take, images: r.images.map((f) => f.name), note: r.note }; })()`);
    assert.deepEqual(await rule({ files: [IMG] }), { take: 'images', images: ['image.png'], note: '' }, 'a screenshot: images');
    assert.deepEqual(await rule({ files: [IMG], text: 'a\tb\n1\t2', html: TABLE_HTML }), { take: 'text', images: [], note: '' }, 'cells: text');
    assert.deepEqual(await rule({ files: [IMG, { kind: 'pdf', name: 'doc.pdf' }] }), { take: 'images', images: ['image.png'], note: IMAGES_ONLY }, 'a PNG and a PDF: the image, and the note');
    assert.deepEqual(await rule({ files: [{ kind: 'pdf', name: 'doc.pdf' }] }), { take: 'none', images: [], note: IMAGES_ONLY }, 'a PDF: nothing, and the note');
    assert.deepEqual(await rule({}), { take: 'none', images: [], note: '' }, 'empty: nothing');
    // pasteFiles, as kit-692 would call it: a file that isn't an image goes through as it is
    assert.deepEqual(await P.p.ev(`(async () => { const r = await pasteFiles([await __file({ kind: 'pdf', name: 'doc.pdf' })], new Date()); return { files: r.files.map((f) => [f.name, f.type]), note: r.note }; })()`), { files: [['doc.pdf', 'application/pdf']], note: '' }, 'pasteFiles passes a file that is not an image through');
    // the listener's own call: pasteRules wrapped, a paste made
    await P.p.ev(`(() => { if (window.__rulesWrapped) return; window.__rulesWrapped = true; window.__ruled = 0; const r0 = window.pasteRules; window.pasteRules = (d) => { window.__ruled++; return r0(d); }; })()`);
    await P.p.ev(`__clear(${J(field)}); window.__ruled = 0`);
    await P.p.ev(`__pasteAt(${J(field)}, ${J({ files: [IMG] })})`);
    await until(shows(field, 1));
    await settled(field);
    assert.equal(await P.p.ev('window.__ruled'), 1, 'the paste went through pasteRules once');
    await P.p.ev(`__clear(${J(field)})`);
  });

  await t.test('text box paste is a drop: the page never reads the clipboard by itself', async () => {
    // kit-1766: the page's script is the built app's: every file of its build that a page may load
    const chunks = path.join(here, '..', 'docs/devteam/apps/dashboard/_next/static/chunks');
    const src = [path.join(here, '..', 'docs/devteam/apps/dashboard/index.html'), ...fs.readdirSync(chunks).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(chunks, f))].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    assert.ok(src.includes(IMAGES_ONLY), "the paste rules' own words are in the script read");
    assert.deepEqual(src.match(/clipboard\s*(\?\.|\.|(\?\.)?\[\s*['"`])\s*read(Text)?\b/g) ?? [], [], "the app's script names no navigator.clipboard.read or readText");
    assert.deepEqual(await P.p.ev('window.__clipReads'), [], 'no clipboard read was made during the pastes');
  });

  await t.test("text box paste is a drop: a secret's box (data-secret) and a View page upload nothing", async () => {
    const KEY = `textarea[data-secret="${X.Q.secret}:KEY"]`;
    await P.card(`q:${X.Q.secret}`, `q-${X.Q.secret}`);
    await P.soon(`!!document.querySelector(${J(KEY)})`, 'the text secret');
    await helpers();
    const before = await ups();
    const prevented = await P.p.ev(`__pasteAt(${J(KEY)}, ${J({ files: [IMG] })})`);
    await quiet();
    assert.equal(await ups(), before, "a PNG pasted into a secret's box is never uploaded");
    assert.equal(prevented, true, "the secret's box keeps its own paste (it reads the file into the field)");
    assert.equal(await P.p.ev(`document.querySelector(${J(KEY)}).closest('.cbox').querySelectorAll('.att-pill').length`), 0, 'and has no pill');
    await P.p.ev(`(() => { const f = document.querySelector(${J(KEY)}); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);

    // View only, held across the polls (each read sets it from the server's answer)
    await open(P);
    await helpers();
    await P.p.ev(`(window.__vo = viewOnly, viewOnly = () => window.__vo('view'), viewOnly(), true)`);
    try {
      await P.p.ev(`__clear(${J(field)})`);
      const b2 = await ups();
      await P.p.ev(`__pasteAt(${J(field)}, ${J({ files: [IMG] })})`);
      await quiet();
      assert.deepEqual([(await ups()) - b2, (await P.p.ev(`__boxState(${J(field)})`)).pills], [0, []], 'at View a pasted image is not uploaded and adds no pill');
    } finally {
      await P.p.ev(`(viewOnly = window.__vo, viewOnly(null), true)`);
    }
  });
});

// --- done-when 3: what is sent ---------------------------------------------------------------------------------------
test('text box paste sends: in every box with a paperclip a pasted image goes with the press as files [{name, path, bytes}] holding the upload\'s path; the reply\'s turn shows its chip; a pasted image removed with its × is not sent', ON, async (t) => {
  // a second review, for the review page's send-back (the card's takes the first)
  const R2 = X.F.sup(['ask', '--kind', 'review', '--question', 'Does the second look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]).split('\n')[0];
  const all = boxes(X), byName = (list, n) => list.find((b) => b[0] === n);
  const peek = byName(boxes({ ...X, Q: { ...X.Q, card: X.Q.keys } }), "a question's side peek note");
  const page = byName(boxes({ ...X, Q: { ...X.Q, review: R2 } }), "a review's notes (the review page)");
  const filed = all.filter((b) => b[4] === true).map((b) => (b[0] === "a question's side peek note" ? peek : b[0] === "a review's notes (the review page)" ? page : b));
  const WORDS = 'with a pasted image';
  // the press, per box: what must be set or picked first, and what is pressed
  const prep = {
    'the goal-approval notes': `[...document.querySelectorAll('#th-inbox [id="q-${X.Q.goal}"] input[data-pick]')].find((r) => r.value === 'Refine')?.click()`,
  };
  const posted = (name, p) => `(window.__posts ?? []).some((x) => { const b = JSON.parse(x.body); return (b.files ?? []).some((f) => f.name === ${J(name)} && f.path === ${J(p.path)} && f.bytes === ${p.bytes}); })`;

  // What an earlier press changed reaches the page seconds after its post. A row that lands above the one a test has
  // aimed at moves it, and the press opens its neighbour (kit-1979). So before these two rows are pressed, the page has
  // the server's word of the earlier presses whose rows can land above them.
  const answered = (id) => `(DATA?.ooda?.answered ?? []).some((q) => q.id === ${J(id)})`;
  const landed = {
    'the Overrule field': [answered(X.Q.keys), `TL.raw.some((x) => x.id === ${J(X.TR)} && x.status === 'resolved')`],
    "a lesson's note": [answered(R2)],
  };

  for (const [bname, open, field, button, , press] of filed) {
    if (bname === 'the Inbox answer note') continue;
    await t.test(`text box paste sends: ${bname}`, async () => {
      for (const word of landed[bname] ?? []) assert.ok(await until(word, 60000), `${bname}: the page has what an earlier press changed (${word})`);
      await open(P);
      await helpers();
      const key = await P.p.ev(`document.querySelector(${J(field)}).closest('.cbox').dataset.drop`);
      assert.equal(typeof key, 'string', `${bname}: a box that takes files`);
      await P.p.ev(`__pasteAt(${J(field)}, ${J({ files: [IMG] })})`);
      await until(shows(field, 1));
      await settled(field);
      const p = await P.p.ev(`(() => { const k = document.querySelector(${J(field)}).closest('.cbox').dataset.drop; const x = (ATTACH.get(k) ?? []).at(-1); return x ? { name: x.sendName, path: x.path, bytes: x.bytes, state: x.state } : null; })()`);
      assert.equal(p?.state, 'ok', `${bname}: the pasted image is a pill, uploaded (${J(p)})`);
      if (prep[bname]) await P.p.ev(prep[bname]);
      await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.focus(); f.value = ${J(WORDS)}; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await P.p.ev(PRESS(field, button ?? press));
      await P.soon(posted(p.name, p), `${bname}: the press posted the pasted image as files [{name, path, bytes}]`);
      if (bname === 'the thread reply box') {
        await P.soon(`[...document.querySelectorAll('#tl-card .file-chip .chip-name')].some((e) => e.textContent === ${J(p.name)})`, "the posted turn shows the image's chip");
        const end = Date.now() + 20000;
        while (!ownerTurns(X.T).some((u) => u.text === WORDS) && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
        assert.deepEqual(ownerTurns(X.T).find((u) => u.text === WORDS)?.files, [{ name: p.name, path: p.path, bytes: p.bytes }], "the server's turn has it");
      }
    });
  }
  // the Inbox answer's note last (answering its question resolves the question's chat thread): two pasted, the
  // second removed by its ×, only the first is sent
  await t.test('text box paste sends: the Inbox answer, with one of two pasted images removed by its ×', async () => {
    const [, open, field, button] = byName(all, 'the Inbox answer note');
    await open(P);
    await helpers();
    await P.p.ev(`__pasteAt(${J(field)}, ${J({ files: [IMG] })})`);
    await P.p.ev(`__pasteAt(${J(field)}, ${J({ files: [{ kind: 'png', name: 'second.png', type: 'image/png' }], text: 'second.png' })})`);
    await until(shows(field, 2));
    await settled(field);
    const key = `q:${X.Q.card}`;
    const list = await P.p.ev(`(ATTACH.get(${J(key)}) ?? []).map((p) => ({ name: p.sendName, path: p.path, bytes: p.bytes, state: p.state }))`);
    assert.equal(list.length, 2, `two pills (${J(list)})`);
    await P.p.ev(`[...document.querySelector(${J(field)}).closest('.cbox').querySelectorAll('.att-pill')].find((x) => x.textContent.includes('second.png')).querySelector('[data-pill-remove]').click()`);
    await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.value = ${J(WORDS)}; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await P.p.ev(PRESS(field, button));
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/answer' && JSON.parse(x.body).id === ${J(X.Q.card)})`, 'the answer posted');
    const body = (await P.p.ev(`window.__posts.filter((x) => x.url === '/api/answer').map((x) => JSON.parse(x.body))`)).find((b) => b.id === X.Q.card);
    assert.deepEqual(body.files, [{ name: list[0].name, path: list[0].path, bytes: list[0].bytes }], 'the answer carries the first pasted image only, with the path its upload returned');
    assert.match(list[0].name, /^pasted-\d{8}-\d{6}\.png$/);
  });

});
