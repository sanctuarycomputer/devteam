// kit-711: one compound text box everywhere on the dashboard (design question-threads.md, The text box; owner D5,
// E1). Each owner text field is one bordered box (.cbox) holding its textarea, kit-171's file pills and a bottom
// row (.cbar) with the paperclip and the hint "⌘↵ to send" ("Ctrl+↵ to send" off macOS), the main button outside
// it to its right, bottom-aligned (.cb-row). Cmd+Enter (macOS) or Ctrl+Enter (elsewhere) presses that button;
// Enter and Shift+Enter are new lines. A box starts one line tall (34 px) and grows to 160 px, then scrolls. A
// secret's box reads a file into the field in the browser and never uploads it.
// Real headless Chrome over a real dashboard (a threads fixture, DEVTEAM_BOX=off, so POST /upload is the
// laptop's route). The page's fetch is wrapped only to record what it posts.
// Run: /usr/local/bin/node --test --test-concurrency=2 test/compound-box.test.mjs (Node 22: on 18 the Chrome
// tests skip)
// This file (kit-1207): T1 in three parts and the regions test, on one setup in a file-level before
// (test/lib/kit-1207-compound-box.mjs); T2 is in compound-box.files, T3 in compound-box.grows and
// compound-box.grows-dark, each on its own setup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { canDrive } from './lib/chrome.mjs';
import { FRAMES } from './lib/dashboard-page.mjs';
import { J, ALT, CTRL, META, SHIFT, shapeOf, BOX_FILES, BOX_HINT, CTRL_HINT, MAC_HINT, boxes, X, P, M, compoundBoxFile } from './lib/kit-1207-compound-box.mjs';
import { cliRead } from './lib/cli-source.mjs';

compoundBoxFile({ mac: true });

test('compound box: every owner text field is one bordered box with its pills, paperclip and hint, the main button to its right (part 1 of 3: as drawn, hint)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  await t.test('compound box: each box, as drawn (Ctrl+↵ off macOS)', async () => {
    // every box's difference at once, so one run names each box that isn't one yet
    const off = [];
    for (const [name, open, field, button, files] of boxes(X)) {
      await open(P);
      const want = files === 'secret' ? BOX_FILES(CTRL_HINT, false) : (files ? BOX_FILES : BOX_HINT)(CTRL_HINT, !!button);
      if (files === 'secret') want.pills = false;
      const got = await P.p.ev(shapeOf(field, button));
      const diff = Object.keys(want).filter((k) => got[k] !== want[k]).map((k) => `${k} ${J(got[k])}`);
      if (diff.length) off.push(`${name}: ${diff.join(', ')}`);
    }
    assert.deepEqual(off, [], 'boxes not drawn as the one compound box');
    // the file secret: its field is the box's file input, so the box holds it, with the paperclip and the hint
    await boxes(X)[0][1](P);
    assert.deepEqual(await P.p.ev(`(() => { const f = document.querySelector('input[type=file][data-secret="${X.Q.secret}:CERT"]'); const b = f?.closest('.cbox'); return { box: !!b, secret: b?.dataset.cbSecret ?? null, boxUnmarked: !b?.hasAttribute('data-secret'), first: document.querySelector('[id="q-${X.Q.secret}"] [data-secret]')?.tagName ?? null, clip: !!b?.querySelector(':scope > .cbar [data-cb-clip]'), hint: b?.querySelector('.cb-hint')?.textContent ?? null }; })()`), { box: true, secret: 'file', boxUnmarked: true, first: 'TEXTAREA', clip: true, hint: CTRL_HINT }, 'the file secret');
    assert.equal(await P.p.ev(`!!document.querySelector('textarea[data-secret="${X.Q.secret}:KEY"]').closest('.cbox[data-cb-secret="text"]')`), true, "the text secret's box is marked data-cb-secret");
    assert.deepEqual(await P.p.ev('window.__thrown'), [], 'no error on the page');
  });

  await t.test('compound box: the hint reads ⌘↵ on macOS', async () => {
    for (const [name, open, field] of boxes(X).slice(0, 3)) {
      await open(M);
      assert.equal(await M.p.ev(`document.querySelector(${J(field)})?.closest('.cbox')?.querySelector('.cb-hint')?.textContent ?? null`), MAC_HINT, name);
    }
  });
});

test('compound box: every owner text field is one bordered box with its pills, paperclip and hint, the main button to its right (part 2 of 3: keys)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  await t.test('compound box keys: Ctrl+Enter (Cmd+Enter on macOS) presses the main button; Enter and Shift+Enter are new lines', async () => {
    // the buttons a key may press, stopped before they post
    const STOP = '[data-answer], [data-tl-send], [data-tl-resolve-go], [data-overrule-send], [data-decline], [data-rv-decline], [data-know], [data-correct-send], [data-post-secrets], [data-reply]';
    for (const [P2, send, other] of [[P, CTRL, META], [M, META, CTRL]]) {
      for (const [name, open, field, button, , sendBtn] of boxes(X)) {
        const sends = sendBtn ?? button;
        await open(P2);
        await P2.p.ev(`(() => { window.__stop = ${J(STOP)}; window.__clicked = []; const f = document.querySelector(${J(field)}); f.focus(); f.value = 'words'; f.setSelectionRange(5, 5); })()`);
        const val = () => P2.p.ev(`document.querySelector(${J(field)}).value`);
        const clicked = () => P2.p.ev('window.__clicked.length');
        await P2.enter(0);
        assert.equal(await val(), 'words\n', `${name}: Enter is a new line`);
        await P2.enter(SHIFT);
        assert.equal(await val(), 'words\n\n', `${name}: Shift+Enter is a new line`);
        assert.equal(await clicked(), 0, `${name}: Enter and Shift+Enter press nothing`);
        await P2.enter(other);
        await P2.enter(send | SHIFT);
        await P2.enter(send | ALT);
        assert.equal(await clicked(), 0, `${name}: the other platform's key, or the key with Shift or Alt, presses nothing`);
        assert.equal(await val(), 'words\n\n', `${name}: and adds no line`);
        // a chord the box does not send on is prevented (spec-2 F2-1), as Enter and Shift+Enter are not
        const fire = (c, s, a, m) => P2.p.ev(`document.querySelector(${J(field)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: ${c}, metaKey: ${m}, shiftKey: ${s}, altKey: ${a}, bubbles: true, cancelable: true }))`);
        const sendIsCtrl = send === CTRL;
        assert.equal(await fire(!sendIsCtrl, false, false, sendIsCtrl), false, `${name}: the other platform's chord is prevented`);
        assert.equal(await fire(sendIsCtrl, true, false, !sendIsCtrl), false, `${name}: the send chord with Shift is prevented`);
        assert.equal(await fire(sendIsCtrl, false, true, !sendIsCtrl), false, `${name}: the send chord with Alt is prevented`);
        assert.equal(await fire(false, false, false, false), true, `${name}: Enter is not prevented`);
        assert.equal(await fire(false, true, false, false), true, `${name}: Shift+Enter is not prevented`);
        assert.equal(await clicked(), 0, `${name}: and none of them pressed a button`);
        await P2.enter(send);
        assert.equal(await clicked(), 1, `${name}: ${send === CTRL ? 'Ctrl' : 'Cmd'}+Enter presses the main button once`);
        assert.equal(await P2.p.ev(`window.__clicked[0].matches(${J(sends)})`), true, `${name}: the box's own button`);
        await P2.enter(send, { repeat: true });
        assert.equal(await clicked(), 1, `${name}: a held key presses once`);
        assert.equal(await val(), 'words\n\n', `${name}: the send key adds no line`);
        await P2.p.ev(`(() => { window.__stop = ''; document.querySelector(${J(field)}).value = ''; })()`);
      }
    }
  });
});

test('compound box: every owner text field is one bordered box with its pills, paperclip and hint, the main button to its right (part 3 of 3: polls, hidden draft, draw cost)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  // the boxes by name, from the one list
  const byName = (name) => boxes(X).find(([n]) => n === name);

  // Review focus 1: the three ex-inputs keep a draft, the focus and the caret across the page's redraws
  await t.test('compound box: a typed Overrule, reason and outcome survive three polls, focused', async () => {
    for (const name of ['the Overrule field', "the impact correction's reason", 'the resolve outcome box']) {
      const [, open, field] = byName(name);
      await P.p.ev(`window.__stop = ''`);
      await open(P);
      assert.equal(await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); if (!f) return null; f.focus(); f.value = 'kept'; f.setSelectionRange(2, 2); return f.tagName; })()`), 'TEXTAREA', `${name}: a textarea`);
      const n = await P.p.ev('window.__polls');
      await P.soon(`window.__polls >= ${n + 3}`, `${name}: three polls`);
      await P.p.ev(FRAMES);
      assert.deepEqual(await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); return { value: f?.value ?? null, focused: !!f && document.activeElement === f, caret: f?.selectionStart ?? null }; })()`), { value: 'kept', focused: true, caret: 2 }, `${name}: the draft, the focus and the caret kept`);
      await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); if (f) { f.value = ''; f.blur(); } })()`);
    }
  });

  // Review focus 2: render's keep list refills the Overrule box while the Answered list is closed; once it is
  // opened the box shows at its draft's height, not one line. Chrome lays out a closed <details>'s content (a box
  // in it has a scrollHeight), so the list is also hidden (display: none, scrollHeight 0), as a box in a hidden
  // form is: only the observer's hidden/open records can grow it when it shows
  await t.test('compound box: a draft put back while hidden grows when shown', async () => {
    const [, open, field] = byName('the Overrule field');
    await open(P);
    const FOUR = 'one\ntwo\nthree\nfour';
    assert.equal(await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); if (!f) return false; f.focus(); f.value = ${J(FOUR)}; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); window.__ovWas = f; document.getElementById('answered').hidden = true; return true; })()`), true, 'the Overrule box typed in');
    // a poll's redraw: a new box, with the draft put back, while the list is closed
    await P.soon(`(() => { const f = document.querySelector(${J(field)}); return !!f && f !== window.__ovWas && f.value === ${J(FOUR)} && document.getElementById('answered').hidden && f.scrollHeight === 0; })()`, 'the draft put back by a redraw, hidden');
    await P.p.ev(`(() => { document.getElementById('answered').hidden = false; })()`);
    await P.p.ev(FRAMES);
    const got = await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); return { h: f.getBoundingClientRect().height, scrolls: f.scrollHeight > f.clientHeight + 1 }; })()`);
    assert.ok(got.h > 34 + 30 && !got.scrolls, `the Overrule box shown at its four lines: ${J(got)}`);
    await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  });

  // the cost (spec-2 F2-4): the observer grows boxes only for a draw that touches one. cbGrow is a top-level
  // function the observer calls by name, so a wrapper on window sees every call
  await t.test('compound box: a draw that holds no box grows nothing; one that holds a box grows it', async () => {
    await byName('the Inbox answer note')[1](P);
    // the page's reads held, so no redraw of the Inbox lands meanwhile
    await P.p.ev(`(() => { window.__grows = 0; window.__cbGrow0 = cbGrow; window.cbGrow = function (t) { window.__grows++; return window.__cbGrow0(t); }; window.__gate = new Promise((r) => { window.__gateGo = r; }); })()`);
    try {
      await new Promise((r) => setTimeout(r, 600));
      await P.p.ev(FRAMES);
      const before = await P.p.ev('window.__grows');
      await P.p.ev(`(() => { const d = document.createElement('div'); d.id = 'cb-cost'; document.body.appendChild(d); for (let i = 0; i < 200; i++) { const r = document.createElement('div'); r.textContent = 'row ' + i; d.appendChild(r); } })()`);
      await P.p.ev(FRAMES);
      assert.equal(await P.p.ev('window.__grows'), before, '200 rows that hold no box grow nothing');
      // the control: a box added is grown
      await P.p.ev(`(() => { const d = document.createElement('div'); d.id = 'cb-cost-box'; d.innerHTML = '<div class="cbox"><textarea>a</textarea></div>'; document.body.appendChild(d); })()`);
      await P.p.ev(FRAMES);
      assert.ok(await P.p.ev('window.__grows') > before, 'a box added is grown (the control)');
    } finally {
      await P.p.ev(`(() => { document.getElementById('cb-cost')?.remove(); document.getElementById('cb-cost-box')?.remove(); if (window.__cbGrow0) window.cbGrow = window.__cbGrow0; const go = window.__gateGo; window.__gate = null; go?.(); })()`);
    }
  });
});

// The regions the rest of question-threads names (design: Regions for the rest of the feature), read with the
// kit's own parts reader, as validate reads them.
test('compound box regions: index.html marks the parts later tickets name, kit-712 fills qt-tabs and qt-tabs-css, kit-713 qt-feed and qt-feed-css, kit-714 qt-bar, qt-bar-css and qt-stream, kit-715 qt-question, qt-question-css and qt-subject, kit-716 qt-asks and qt-asks-css, the other qt- regions are empty, and all are inside no other region', () => {
  const src = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8');
  const a = src.indexOf('/* parts start */'), b = src.indexOf('/* parts end */');
  const fileParts = vm.runInContext(`${src.slice(a, b)}\n;({ fileParts })`, vm.createContext({})).fileParts;
  const text = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/dashboard/index.html', import.meta.url), 'utf8');
  const P = fileParts(text, 'index.html');
  const lines = text.split('\n');
  // every region by its column-0 markers: name -> [start line, end line] (1-based)
  const regions = new Map();
  lines.forEach((l, i) => { const m = /^\/\* ([A-Za-z0-9-]+) (start|end) \*\/$/.exec(l); if (!m) return; const r = regions.get(m[1]) ?? []; r[m[2] === 'start' ? 0 : 1] = i + 1; regions.set(m[1], r); });
  const QT = ['qt-tabs', 'qt-feed', 'qt-bar', 'qt-question', 'qt-asks', 'qt-subject', 'qt-stream'];
  for (const name of ['compound-box', 'compound-box-css', 'th-keys', 'answer-clicks', 'th-tab-wiring', 'inboxFill', ...QT, ...QT.map((q) => `${q}-css`)]) assert.ok(P.places.get(name)?.length, `${name} is a part`);
  for (const name of ['compound-box', 'compound-box-css', 'th-keys', 'answer-clicks', 'th-tab-wiring', ...QT, ...QT.map((q) => `${q}-css`)]) assert.ok(regions.get(name)?.[0] && regions.get(name)?.[1], `${name} is a column-0 region`);
  const inside = (name) => [...regions].filter(([n, [s, e]]) => n !== name && s < regions.get(name)[0] && e > regions.get(name)[1]).map(([n]) => n);
  assert.deepEqual(inside('th-keys'), ['threads-layer'], 'th-keys is inside threads-layer');
  assert.match(lines.slice(regions.get('th-keys')[0], regions.get('th-keys')[1] - 1).join('\n'), /addEventListener\('keydown'/, 'th-keys holds the key listener');
  assert.match(lines.slice(regions.get('answer-clicks')[0], regions.get('answer-clicks')[1] - 1).join('\n'), /^document\.addEventListener\('click', async \(ev\) => \{$[\s\S]*\[data-answer\][\s\S]*\[data-correct-send\][\s\S]*^\}\);$/m, 'answer-clicks holds the whole answer click listener');
  const wiring = lines.slice(regions.get('th-tab-wiring')[0], regions.get('th-tab-wiring')[1] - 1).join('\n');
  // kit-712 (dashboard-shell@4): the panel's two tabs, Inbox and Terminal
  assert.equal((wiring.match(/^threadsTabs\.register\(/gm) || []).length, 2, "th-tab-wiring holds the panel's two register calls");
  assert.match(wiring, /^bindTabBar\(\$\('th-tabs'\)/m, 'and its bindTabBar call');
  const styleAt = lines.findIndex((l) => /^<style>/.test(l)) + 1, styleEnd = lines.findIndex((l) => /^<\/style>/.test(l)) + 1;
  for (const q of QT) {
    assert.deepEqual(inside(q), [], `${q} is inside no other region`);
    assert.deepEqual(inside(`${q}-css`), [], `${q}-css is inside no other region`);
    // qt-tabs and qt-tabs-css: kit-712 fills its own two regions (a-20261130-152039886-supervisor); kit-714 fills qt-bar, qt-bar-css and qt-stream (m-20261201-011122700); kit-718 fills qt-stream-css (a reply's parts, [data-tl-partial]); the rest stay empty
    // kit-713 fills qt-feed and qt-feed-css (the Inbox feed)
    // kit-715 fills qt-question and qt-question-css (a question's view and its one answer, qAnswer) and qt-subject (qSubject)
    // kit-716 fills qt-asks and qt-asks-css (a thread's questions one at a time in its pinned bottom, d-20261202-084748041)
    if (!['qt-tabs', 'qt-feed', 'qt-bar', 'qt-stream', 'qt-question', 'qt-subject', 'qt-asks'].includes(q)) {
      assert.equal(regions.get(q)[1] - regions.get(q)[0], 1, `${q} is empty`);
      assert.equal(regions.get(`${q}-css`)[1] - regions.get(`${q}-css`)[0], 1, `${q}-css is empty`);
    }
    if (q === 'qt-stream') assert.match(lines.slice(regions.get('qt-stream-css')[0], regions.get('qt-stream-css')[1] - 1).join('\n'), /\[data-tl-partial\]/, 'qt-stream-css styles a reply\'s parts');
    assert.ok(regions.get(q)[0] > regions.get('threads-layer')[1], `${q} is after threads-layer's end`);
    assert.ok(regions.get(`${q}-css`)[0] > styleAt && regions.get(`${q}-css`)[1] < styleEnd, `${q}-css is in the style`);
  }
  const body = (name) => lines.slice(regions.get(name)[0], regions.get(name)[1] - 1).join('\n');
  assert.match(body('qt-question'), /^function qAnswer\(q, heading, /m, 'qt-question holds qAnswer');
  assert.match(body('qt-question-css'), /\.qv-bar\b/, 'qt-question-css styles the answer bar');
  assert.match(body('qt-subject'), /^function qSubject\(q\)/m, 'qt-subject holds qSubject');
  // inboxFill: what render did for #questions and #answered-wrap, called from render
  const fn = (name) => { const [pl] = P.places.get(name) ?? []; return pl ? lines.slice(pl.from - 1, pl.to).join('\n') : ''; };
  assert.match(fn('inboxFill'), /\$\('questions'\)\.innerHTML/, 'inboxFill fills #questions');
  assert.match(fn('inboxFill'), /\$\('answered'\)\.innerHTML/, 'and the answered list');
  assert.match(fn('render'), /\binboxFill\(/, 'render calls it');
  assert.doesNotMatch(fn('render'), /\$\('questions'\)\.innerHTML/, "render no longer fills #questions itself");
  assert.match(fn('askDraw'), /ask-inbox/, 'askDraw keeps #ask-inbox');
});
