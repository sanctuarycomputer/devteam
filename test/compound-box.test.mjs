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

// The regions the rest of question-threads names (design: Regions for the rest of the feature), in the dashboard
// app (kit-1763): each is in the app file that holds it, between its markers where the app keeps them (at column 0, but
// click-actions, indented in data/boot.ts's boot function), else
// as the function or listener the page's case names there; each CSS region's file is one shell/regions.css imports
// (the page's "in the style"). The page's order (after threads-layer, its th-keys inside threads-layer) is the one
// page's and has no meaning across files.
test('compound box regions: index.html marks the parts later tickets name, kit-712 fills qt-tabs and qt-tabs-css, kit-713 qt-feed and qt-feed-css, kit-714 qt-bar, qt-bar-css and qt-stream, kit-715 qt-question, qt-question-css and qt-subject, kit-716 qt-asks and qt-asks-css, the other qt- regions are empty, and all are inside no other region', () => {
  const SRC = new URL('../apps/dashboard/src/', import.meta.url);
  const read = (f) => cliRead(fs.readFileSync, fs, new URL(f, SRC), 'utf8');
  // every region of a file by its markers (a line of its own, indented or not): name -> [start line, end line] (1-based)
  const regionsOf = (text) => {
    const r = new Map();
    text.split('\n').forEach((l, i) => { const m = /^ *\/\* ([A-Za-z0-9-]+) (start|end) \*\/$/.exec(l); if (!m) return; const x = r.get(m[1]) ?? []; x[m[2] === 'start' ? 0 : 1] = i + 1; r.set(m[1], x); });
    return r;
  };
  const body = (f, name) => { const lines = read(f).split('\n'), [s, e] = regionsOf(read(f)).get(name) ?? []; assert.ok(s && e && e > s, `${name} is a region of ${f}`); return lines.slice(s, e - 1).join('\n'); };
  // a region inside no other of its file
  const alone = (f, name) => { const r = regionsOf(read(f)), [s, e] = r.get(name); return [...r].filter(([n, [a, b]]) => n !== name && a < s && b > e).map(([n]) => n); };
  // the regions the app keeps by their markers, and the file each is in
  const MARKED = {
    'compound-box-css': 'views/attachments/attachments.css', 'th-keys': 'views/thread/thread.ts', 'answer-clicks': ['views/data/boot.ts', 'click-actions'],
    'qt-feed': 'views/threads-panel/feed.ts', 'qt-bar': 'views/thread/bar.ts', 'qt-stream': 'views/thread/bar.ts', 'qt-question': 'lib/words-plain.ts', 'qt-question (the panel)': ['views/threads-panel/question.ts', 'qt-question'], 'qt-subject': 'lib/words-plain.ts',
    'qt-tabs-css': 'views/threads-panel/qt.css', 'qt-feed-css': 'views/threads-panel/qt.css', 'qt-bar-css': 'views/threads-panel/qt.css', 'qt-question-css': 'views/threads-panel/qt.css',
    'qt-asks-css': 'views/thread-parts/question-turns.css', 'qt-subject-css': 'views/thread-parts/subject-card.css', 'qt-stream-css': 'views/thread-parts/session-line.css',
  };
  for (const [name, at] of Object.entries(MARKED)) { const [f, as] = Array.isArray(at) ? at : [at, name]; body(f, as); if (name.startsWith('qt-')) assert.deepEqual(alone(f, as), [], `${name} is inside no other region`); }
  // the rest, by what the page's case finds in them: the box, qt-tabs' panelTab, th-tab-wiring; qt-asks has no markers
  // in the app: its file is the region (thread-parts/question-turns.ts, its bar and turns, kit-1761's)
  assert.match(read('views/attachments/compound-box.ts'), /^export function compoundBox\(/m, 'compound-box holds compoundBox');
  assert.match(read('views/threads-panel/panel.ts'), /^export function panelTab\(th/m, 'qt-tabs holds panelTab');
  assert.match(read('views/thread-parts/question-turns.ts'), /^export function qaBar\(/m, 'qt-asks holds qaBar');
  // the CSS regions' files are in the app's one cascade
  const order = read('views/shell/regions.css');
  for (const f of new Set(Object.values(MARKED).flat().filter((f) => f.endsWith('.css')))) assert.match(order, new RegExp(`^@import "\\.\\./${f.replace(/^views\//, '').replace(/[.]/g, '\\.')}";$`, 'm'), `${f} is in shell/regions.css`);
  // th-keys holds the send key and the box's submit, which the thread's keydown listener calls
  assert.match(body('views/thread/thread.ts', 'th-keys'), /^export function submitOf\(/m, 'th-keys holds submitOf');
  assert.match(read('views/thread/boot.ts'), /document\.addEventListener\('keydown', [\s\S]*?const go = submitOf\(e\.target\);/, 'th-keys: the keydown listener');
  assert.match(body('views/data/boot.ts', 'click-actions'), /^ {2}document\.addEventListener\('click', async \(ev[^)]*\) => \{$[\s\S]*\[data-answer\][\s\S]*\[data-correct-send\][\s\S]*^ {2}\}\);$/m, 'answer-clicks holds the whole answer click listener');
  const wiring = read('views/threads-panel/boot.ts');
  // kit-712 (dashboard-shell@4): the panel's two tabs, Inbox and Terminal
  assert.equal((wiring.match(/^ {2}threadsTabs\.register\(/gm) || []).length, 2, "th-tab-wiring holds the panel's two register calls");
  assert.match(wiring, /^ {2}bindTabBar\(\(\$\('th-tabs'\)/m, 'and its bindTabBar call');
  assert.match(body('views/thread-parts/session-line.css', 'qt-stream-css'), /\[data-tl-partial\]/, 'qt-stream-css styles a reply\'s parts');
  assert.match(body('lib/words-plain.ts', 'qt-question'), /^export function qAnswer\(q[^,]*, heading/m, 'qt-question holds qAnswer');
  assert.match(body('views/threads-panel/qt.css', 'qt-question-css'), /\.qv-bar\b/, 'qt-question-css styles the answer bar');
  assert.match(body('lib/words-plain.ts', 'qt-subject'), /^export function qSubject\(q/m, 'qt-subject holds qSubject');
  // inboxFill: what render did for #questions and #answered-wrap, called from render
  const fnOf = (f, name) => { const t = read(f), a = t.search(new RegExp(`^(export )?function ${name}\\(`, 'm')); assert.ok(a >= 0, `${name} in ${f}`); return t.slice(a, t.indexOf('\n}\n', a)); };
  assert.match(fnOf('views/data/render.ts', 'inboxFill'), /\('questions'\)!?\.innerHTML/, 'inboxFill fills #questions');
  assert.match(fnOf('views/data/render.ts', 'inboxFill'), /\('answered'\)!?\.innerHTML/, 'and the answered list');
  assert.match(fnOf('views/data/render.ts', 'render'), /\binboxFill\(/, 'render calls it');
  assert.doesNotMatch(fnOf('views/data/render.ts', 'render'), /\('questions'\)!?\.innerHTML/, "render no longer fills #questions itself");
  assert.match(fnOf('views/thread/thread.ts', 'askDraw'), /ask-inbox/, 'askDraw keeps #ask-inbox');
});
