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
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { dashboardOnFreePort, pastDeadline, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST, FRAMES } from './lib/dashboard-page.mjs';
import { DEFAULTS, SIZES, measure } from './lib/measure.mjs';

const J = JSON.stringify;
const RATE = ['--stake', '1', '--urgency', '1'];
const CHOICES = '[{"label":"Left"},{"label":"Right"}]';
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const LINUX_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
// CDP's modifier bits
const ALT = 1, CTRL = 2, META = 4, SHIFT = 8;

// What the page did, beside POLL_FAST's record of /api posts: each POST /upload, each file chooser a box opened
// (the input's box key; recorded only when its own click, dispatched first, was not stopped), and with window.__stop set, each click on a button matching it, stopped before the page's
// own listeners see it, so a key's press is seen without its post.
const INIT = `(() => {
  window.__ups = [];
  window.__choosers = [];
  window.__clicked = [];
  window.__stop = '';
  window.__thrown = [];
  addEventListener('error', (e) => window.__thrown.push(String(e.error?.stack || e.message)));
  const f0 = window.fetch;
  window.__refused = [];
  window.__failSay = false;
  window.fetch = (u, o) => {
    if (o?.method === 'POST' && String(u).startsWith('/upload')) window.__ups.push(String(u));
    if (o?.method === 'POST' && String(u) === '/api/thread-say' && window.__failSay) { window.__failSay = false; window.__refused.push(JSON.parse(o.body)); return Promise.resolve(new Response(JSON.stringify({ error: 'refused for the test' }), { status: 400, headers: { 'content-type': 'application/json' } })); }
    return f0(u, o);
  };
  const c0 = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { if (!this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))) return; const b = this.closest('.cbox'); window.__choosers.push(b ? (b.dataset.drop ?? b.querySelector('[data-secret]')?.dataset.secret ?? '') : null); return; } return c0.call(this); };
  addEventListener('click', (e) => {
    const b = window.__stop && e.target.closest?.(window.__stop);
    if (!b) return;
    window.__clicked.push(b);
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.__dt = (files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(new File([f.text], f.name, { type: 'text/plain' })); return dt; };
  window.__drop = (el, files) => { const dt = window.__dt(files); for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt })); };
  // a synthetic drag's dropEffect can't be set (it reads 'none'): the page sets 'copy' with the drop-over look, so the look is judged
  window.__over = (el) => { const dt = window.__dt([{ name: 'o.txt', text: 'o' }]); const e = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }); el.dispatchEvent(e); const r = { prevented: e.defaultPrevented, over: el.classList.contains('drop-over') }; el.dispatchEvent(new DragEvent('dragleave', { bubbles: true, dataTransfer: dt })); el.classList.remove('drop-over'); return r; };
  window.__paste = (el, files) => el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: window.__dt(files) }));
})();`;

// The fixture: one of each box's questions, a lesson, a thread, a thread about a question, a goal with an impact.
function fixture(t, later) {
  const F = threadsFixture('compound-box');
  later(() => F.done());
  fs.mkdirSync(path.join(F.old, 'review'), { recursive: true });
  fs.writeFileSync(path.join(F.old, 'review/page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head>\n<body>\n<p>Look.</p>\n</body></html>\n');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: F.old, stdio: 'pipe' });
  git('add', 'review/page.html');
  git('commit', '-qm', 'a review page');
  const ask = (...a) => F.sup(['ask', '--question', ...a, '--goal', F.goal, ...RATE]).split('\n')[0];
  const Q = {
    card: ask('Which way for the card?', '--choices', CHOICES),
    keys: ask('Which way for the keys?', '--choices', CHOICES),
    over: ask('Which name for the release?', '--default', 'Left', '--choices', CHOICES),
    secret: F.sup(['ask', '--kind', 'owner-action', '--question', 'Post the key and the cert', '--secrets', J([{ name: 'KEY', sink: 'file:secrets/key.txt' }, { name: 'CERT', sink: 'file:secrets/cert.pem', kind: 'file' }]), '--goal', F.goal, ...RATE]).split('\n')[0],
    review: F.sup(['ask', '--kind', 'review', '--question', 'Does it look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]).split('\n')[0],
  };
  pastDeadline(F.old, Q.over);
  F.sup(['answer', Q.over, '--defaulted']);
  Q.goal = F.approval().question;
  const K = F.sup(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']).match(/k-\S+/)[0];
  F.sup(['goal', 'impact', F.goal, '3', '--rationale', 'It moves revenue.']);
  const D = JSON.parse(F.sup(['goal', 'show', F.goal])).impact.decision;
  const T = F.owner(['thread', 'new', 'Where do we start?', '--title', 'Where do we start?']).split('\n')[0];
  const TR = F.owner(['thread', 'new', 'Can this one close?', '--title', 'Can this one close?']).split('\n')[0];
  const TR2 = F.owner(['thread', 'new', 'Can this one close too?', '--title', 'Can this one close too?']).split('\n')[0];
  const TR3 = F.owner(['thread', 'new', 'And this one?', '--title', 'And this one?']).split('\n')[0];
  const TQ = F.owner(['thread', 'new', 'About the card question', '--title', 'About the card', '--subject', J({ kind: 'item', ref: `question:${Q.card}` })]).split('\n')[0];
  const files = path.join(F.base, 'files');
  fs.mkdirSync(files, { recursive: true });
  const file = (name, text) => { const f = path.join(files, name); fs.writeFileSync(f, text); return f; };
  const log = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n')).filter(Boolean).map((l) => JSON.parse(l));
  return { F, Q, K, D, T, TR, TR2, TR3, TQ, file, log };
}

async function page(chrome, later, port, ua) {
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.setInterceptFileChooserDialog', { enabled: true });
  await p.send('Emulation.setUserAgentOverride', { userAgent: ua, platform: ua === MAC_UA ? 'MacIntel' : 'Linux x86_64' });
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `${POLL_FAST};${INIT}` });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=inbox` });
  const soon = soonIn(p);
  await soon(`document.readyState === 'complete' && !!document.querySelector('#th-inbox [data-qcard]') && document.body.classList.contains('threads-open')`, 'the Inbox drawn');
  const go = async (hash, ready, what) => { await p.send('Page.bringToFront'); await p.ev(`void (location.hash = ${J(hash)})`); await soon(ready, what); await p.ev(FRAMES); };
  // kit-713: a card of the feed is hidden until its row is pressed. Opens the card: Back from any card open, the
  // filter's feed, the row once it is at rest, then the card shown. A card already shown is left as it is.
  const shown = (el) => `(() => { const c = document.getElementById(${J(el)}); return !!c && !c.hidden && c.getClientRects().length > 0; })()`;
  const card = async (key, el, th = 'inbox') => {
    await p.send('Page.bringToFront');
    if (await p.ev(shown(el))) return;
    const row = `#tl-list [data-feed="${key}"]`, FEED_UP = "!document.getElementById('tl-list').hidden";
    // the panel open on the filter, at rest (a press needs it on screen: a closed panel keeps its boxes, off to the right)
    // (a second tab of the file's, the macOS one, can be given no frames, its slide in stuck at the start: the panel's own
    // transform transition is finished, as the slide is not what this file is about)
    const AT_REST = "(document.getElementById('threads').getAnimations().forEach((a) => a.transitionProperty === 'transform' && a.finish()), document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none')";
    await p.ev(`void (window.__hashes ||= (addEventListener('hashchange', () => window.__hashes.push(location.hash)), []))`);
    try { await go(`#overview?th=${th}`, `${AT_REST} && TH.th === ${J(th)} && !document.getElementById('th-inbox').hidden`, `the panel on ${th}, at rest`); } catch (e) { e.message += `; state: ${await p.ev("JSON.stringify({ open: document.body.classList.contains('threads-open'), tf: getComputedStyle(document.getElementById('threads')).transform, th: TH.th, inboxHidden: document.getElementById('th-inbox').hidden, vis: document.visibilityState, w: innerWidth, anims: document.getAnimations().map((a) => a.playState + ':' + (a.transitionProperty || a.animationName)) })")}`; throw e; }
    // Back out of any card open, to the filter's feed (a card opened under another filter closes on the filter's draw,
    // its Back going with it: a Back that went is not pressed)
    await p.ev(FRAMES);
    for (let i = 0; i < 6 && await p.ev('!!document.querySelector("#th-pane [data-tl-back]")'); i++) {
      try { await soon(STEADY('#th-pane [data-tl-back]'), 'Back at rest'); await p.click('#th-pane [data-tl-back]'); } catch (e) { if (await p.ev('!!document.querySelector("#th-pane [data-tl-back]")')) throw e; }
      await p.ev(FRAMES);
    }
    // a Back that went back in history can land on another filter (CI: #overview?th=resolved, then Back to th=inbox):
    // the filter is gone to again
    if (await p.ev(`TH.th !== ${J(th)}`)) await go(`#overview?th=${th}`, `${AT_REST} && TH.th === ${J(th)} && !document.getElementById('th-inbox').hidden && !document.querySelector('#th-pane [data-tl-back]')`, `the panel on ${th} again, at rest`);
    try { await soon(`${FEED_UP} && !!document.querySelector(${J(row)})`, `the row ${key}`); } catch (e) { e.message += `; hashes: ${await p.ev('JSON.stringify(window.__hashes.slice(-6))')}; TH.th ${await p.ev('TH.th')}; FEED.open ${await p.ev('FEED.open')}; rows ${await p.ev("JSON.stringify([...document.querySelectorAll('#tl-list [data-feed]')].map((r) => r.dataset.feed))")}`; throw e; }
    await p.ev(`document.querySelector(${J(row)}).scrollIntoView({ block: 'center' }); void 0`);
    await soon(STEADY(row), `${key}: its row at rest`);
    // what is under the press, said if the card doesn't show
    const under = await p.ev(`(() => { const r = document.querySelector(${J(row)}).getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, e = document.elementFromPoint(x, y); return JSON.stringify({ at: [x, y], under: e ? e.tagName + '#' + e.id + '.' + [...e.classList].join('.') + ' ' + (e.textContent || '').slice(0, 40) : null, inRow: !!e?.closest(${J(row)}), w: innerWidth }); })()`);
    await p.click(row);
    await soon(shown(el), `${key}: its card shown (the press: ${under})`);
  };
  // the Enter key as a keyboard sends it (a new line where nothing takes it), with modifiers
  const enter = async (mods = 0, { repeat = false } = {}) => {
    const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: mods, autoRepeat: repeat };
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: '\r', unmodifiedText: '\r' });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  };
  // a poll's redraw between finding the input and setting its files replaces the node: found again, at most three times
  const setFiles = async (sel, paths) => {
    for (let i = 0; ; i++) {
      const { root } = await p.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      assert.ok(nodeId, `no ${sel}`);
      try { return void await p.send('DOM.setFileInputFiles', { nodeId, files: paths }); } catch (e) { if (i >= 2 || !/Could not find node/.test(e.message)) throw e; }
    }
  };
  return { p, soon, go, card, enter, setFiles };
}

// a box steady between two reads (no slide or scroll moving it)
const STEADY = (sel) => `(() => { const e = document.querySelector(${J(sel)}); if (!e) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${J(sel)}]; window.__steady[${J(sel)}] = k; return was === k; })()`;

// A box's shape, as drawn: the field inside one .cbox, its pills, its bottom row, and the main button beside it.
const shapeOf = (field, button) => `(() => {
  const f = document.querySelector(${J(field)});
  if (!f) return { missing: ${J(field)} };
  const b = f.closest('.cbox');
  if (!b) return { field: true, box: false };
  const r = b.getBoundingClientRect(), row = b.parentElement;
  const btn = ${button ? `row?.classList.contains('cb-row') ? row.querySelector(':scope > ' + ${J(button)}) : null` : 'null'};
  const br = btn?.getBoundingClientRect();
  return {
    field: true, box: true,
    bordered: getComputedStyle(b).borderTopStyle !== 'none' && getComputedStyle(f).borderTopStyle === 'none',
    pills: !!b.querySelector(':scope > .pills'),
    clip: !!b.querySelector(':scope > .cbar [data-cb-clip]'),
    hint: b.querySelector(':scope > .cbar .cb-hint')?.textContent ?? null,
    button: ${button ? `btn ? (br.left >= r.right - 0.5 && Math.abs(br.bottom - r.bottom) <= 2 ? 'right, bottom-aligned' : 'misplaced ' + J({ box: [r.right, r.bottom], btn: [br.left, br.bottom] })) : 'not beside the box'` : 'null'},
  };
})()`;
const BOX_FILES = (hint, button = true) => ({ field: true, box: true, bordered: true, pills: true, clip: true, hint, button: button ? 'right, bottom-aligned' : null });
const BOX_HINT = (hint, button = true) => ({ field: true, box: true, bordered: true, pills: false, clip: false, hint, button: button ? 'right, bottom-aligned' : null });
const CTRL_HINT = 'Ctrl+↵ to send', MAC_HINT = '⌘↵ to send';

// The boxes that draw the same composer as the reply box, in the same card: measured once, as the reply box
const SAME_AS_REPLY = new Set(["a question's chat box", "a new thread's box (the dock)", "a new thread's box (Shift-click)"]);

// The places each box is opened, as one list the shape and key tests walk: [name, open(P), field, button, files]
function boxes(X) {
  const inbox = async (P, key, el) => { if (key) return P.card(key, el); await P.go('#overview?th=inbox', `!!document.querySelector('#th-inbox [data-qcard]') && !document.getElementById('th-inbox').hidden`, 'the Inbox'); };
  const thread = (id) => async (P) => { await P.go(`#talk/${id}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(id)} && !document.getElementById('tl-card').hidden`, `${id}'s card`); };
  return [
    ['the Inbox answer note', (P) => inbox(P, `q:${X.Q.card}`, `q-${X.Q.card}`), `#th-inbox [id="q-${X.Q.card}"] textarea[data-q]`, `[data-answer="${X.Q.card}"]`, true],
    ["a question's side peek note", (P) => P.go(`#q/${X.Q.card}`, `!!document.querySelector('#drawer-body [id="p-q-${X.Q.card}"] textarea[data-q]') && getComputedStyle(document.getElementById('drawer')).transform === 'none'`, 'the peek'), `#drawer-body [id="p-q-${X.Q.card}"] textarea[data-q]`, `[data-answer="${X.Q.card}"]`, true],
    ['the thread reply box', thread(X.T), '#tl-c-text', '[data-tl-send]', true],
    ["a question's chat box", thread(X.TQ), '#tl-c-text', '[data-tl-send]', true],
    ['the resolve outcome box', async (P) => { await thread(X.TR)(P); await P.p.ev(`document.querySelector('[data-tl-resolve]').click()`); await P.soon(`!!document.getElementById('tl-outcome')`, 'the resolve form'); }, '#tl-outcome', '[data-tl-resolve-go]', true],
    ["a new thread's box (the dock)", async (P) => { await P.go('#overview?th=open', `!!document.querySelector('[data-tl-new]')`, 'Threads'); await P.p.ev(`document.querySelector('[data-tl-new]').click()`); await P.soon(`!!TL.draft && !!document.getElementById('tl-c-text') && !document.getElementById('tl-card').hidden`, 'a new draft'); }, '#tl-c-text', '[data-tl-send]', true],
    ["a new thread's box (Shift-click)", async (P) => {
      const goal = `#goals [data-subject="goal:${X.F.goal}"] h4`;
      await P.go('#goals', `!!document.querySelector(${J(goal)})`, 'the goal on Goals');
      // the pin waits while a field has the focus (the last box's), so nothing is focused
      await P.p.ev('document.activeElement?.blur()');
      const at = await P.p.at(goal);
      // as a person does it: Shift held, the pointer over the thing (the pin shows), then the click
      await P.p.hold('Shift', true);
      await P.p.move(at.x, at.y, SHIFT);
      await P.soon(`!document.getElementById('tl-cursor').hidden`, 'the pin');
      await P.p.clickAt(at.x, at.y, SHIFT);
      await P.p.hold('Shift', false);
      await P.soon(`!!TL.draft?.subject && !!document.getElementById('tl-c-text') && !document.getElementById('tl-card').hidden`, 'a draft about the goal');
    }, '#tl-c-text', '[data-tl-send]', true],
    ['the Overrule field', async (P) => { await P.card(`answered:${X.Q.over}`, `a-${X.Q.over}`, 'resolved'); await P.soon(`!!document.querySelector('[id="a-${X.Q.over}"] [data-overrule]')`, 'the defaulted card'); }, `[id="a-${X.Q.over}"] textarea[data-overrule="${X.Q.over}"]`, `[data-overrule-send="${X.Q.over}"]`, true],
    ['the goal-approval notes', (P) => inbox(P, `q:${X.Q.goal}`, `q-${X.Q.goal}`), `#th-inbox [id="q-${X.Q.goal}"] textarea[data-q]`, `[data-answer="${X.Q.goal}"]`, false],
    ["a review's notes (the card)", async (P) => { await inbox(P, `q:${X.Q.review}`, `q-${X.Q.review}`); await P.p.ev(`document.querySelector('[data-decline-form="${X.Q.review}"]').hidden && document.querySelector('[data-decline-open="${X.Q.review}"]').click()`); await P.soon(`!document.querySelector('[data-decline-form="${X.Q.review}"]').hidden`, 'the send-back form'); }, `[data-decline-form="${X.Q.review}"] textarea[data-q]`, `[data-decline="${X.Q.review}"]`, false],
    ["a review's notes (the review page)", async (P) => { await P.go(`#review/${encodeURIComponent(X.Q.review)}`, `!!document.querySelector('[data-rv-decline-open]')`, 'the review page'); await P.soon(`(() => { const f = document.getElementById('rv-decline-form'), b = document.querySelector('[data-rv-decline-open]'); if (f?.hidden && b?.offsetParent) b.click(); return !!f && !f.hidden && !!document.getElementById('rv-decline-note').offsetParent; })()`, 'its send-back form, shown (the panel is hidden while the review loads)'); }, '#rv-decline-note', '[data-rv-decline]', false],
    ["a lesson's note", (P) => inbox(P, `lesson:${X.K}`, `k-${X.K}`), `textarea[data-know-note="${X.K}"]`, null, false, `[data-know="${X.K}"][data-status="accepted"]`],
    ["the impact correction's reason", async (P) => {
      await P.go(`#goal/${X.F.goal}`, `!!document.querySelector('[data-correct="imp:${X.D}"]') && !document.querySelector('#drawer-body .loading') && getComputedStyle(document.getElementById('drawer')).transform === 'none'`, "the goal's peek");
      await P.p.ev(`document.querySelector('[data-correct="imp:${X.D}"]').click()`);
      await P.soon(`!document.querySelector('[data-correct-form="imp:${X.D}"]').hidden`, 'the correction form');
    }, `textarea[data-reason="imp:${X.D}"]`, `[data-correct-send="imp:${X.D}"]`, false],
    ["the secrets card's note", (P) => inbox(P, `q:${X.Q.secret}`, `q-${X.Q.secret}`), `#th-inbox [id="q-${X.Q.secret}"] textarea[data-q]`, null, false, `[data-reply="${X.Q.secret}"]`],
    ['the text secret', (P) => inbox(P, `q:${X.Q.secret}`, `q-${X.Q.secret}`), `textarea[data-secret="${X.Q.secret}:KEY"]`, null, 'secret', `[data-post-secrets="${X.Q.secret}"]`],
  ];
}

test('compound box: every owner text field is one bordered box with its pills, paperclip and hint, the main button to its right', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const later = cleanup(t);
  const X = fixture(t, later);
  const { dash, port } = await dashboardOnFreePort(X.F.old, X.F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, port, LINUX_UA);
  const M = await page(chrome, later, port, MAC_UA);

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

test('compound box files: the paperclip and a drop add pills through upload; × removes one; the reply, the overrule and the resolve post the rest; a secret never uploads', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const later = cleanup(t);
  const X = fixture(t, later);
  const { dash, port } = await dashboardOnFreePort(X.F.old, X.F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, port, LINUX_UA);
  const [A, B, C] = [X.file('a.txt', 'alpha'), X.file('b.txt', 'bravo'), X.file('c.txt', 'charlie')];
  const pills = (field) => P.p.ev(`[...(document.querySelector(${J(field)})?.closest('.cbox')?.querySelectorAll('.att-pill') ?? [])].map((x) => x.dataset.pillState + ' ' + x.querySelector('.pill-name').textContent)`);
  const posts = (url) => P.p.ev(`(window.__posts ?? []).filter((x) => x.url === ${J(url)}).map((x) => JSON.parse(x.body))`);
  const ownerTurns = (tid) => X.log().filter((l) => l.type === 'turn' && l.thread === tid && l.by === 'owner');
  // the paperclip opens the box's own chooser, and the files chosen there and one dropped are pills
  const attach = async (field, key, box = `.cbox:has(${field})`) => {
    const before = await P.p.ev('window.__choosers.length');
    assert.equal(await P.p.ev(`!!document.querySelector(${J(`${box} > .cbar [data-cb-clip]`)})`), true, `${field}: the box's paperclip`);
    // at rest first: the threads panel slides in (its transform transition) when #talk/ first opens it, and a click
    // aimed while it moves lands beside the paperclip
    await P.p.ev(`new Promise((resolve) => { const end = performance.now() + 3000; let last = '', since = performance.now(); const f = () => { const r = document.querySelector(${J(`${box} > .cbar [data-cb-clip]`)})?.getBoundingClientRect(); const k = r ? r.left + ',' + r.top : ''; if (k !== last) { last = k; since = performance.now(); } if (performance.now() - since > 500 || performance.now() > end) resolve(true); else requestAnimationFrame(f); }; requestAnimationFrame(f); })`);
    await P.p.click(`${box} > .cbar [data-cb-clip]`);
    await P.soon(`window.__choosers.length === ${before + 1}`, 'the chooser opened');
    assert.equal(await P.p.ev('window.__choosers.at(-1)'), key, "the chooser is the box's");
  };

  await t.test('compound box files: two chosen and one dropped are three pills; × removes one; the reply posts the other two', async () => {
    await P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)}`, "T's card");
    await attach('#tl-c-text', `tl:${X.T}`);
    await P.setFiles(`.cbox:has(#tl-c-text) input[type=file][data-cb-file]`, [A, B]);
    await P.p.ev(`window.__drop(document.querySelector('#tl-c-text').closest('.cbox'), [{ name: 'c.txt', text: 'charlie' }])`);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-c-text) .att-pill[data-pill-state="ok"]').length === 3`, 'three pills taken');
    assert.deepEqual((await pills('#tl-c-text')).sort(), ['ok a.txt', 'ok b.txt', 'ok c.txt']);
    assert.equal(await P.p.ev('window.__ups.length'), 3, 'each file uploaded once');
    await P.p.ev(`[...document.querySelectorAll('.cbox:has(#tl-c-text) .att-pill')].find((x) => x.textContent.includes('b.txt')).querySelector('[data-pill-remove]').click()`);
    assert.deepEqual((await pills('#tl-c-text')).sort(), ['ok a.txt', 'ok c.txt'], '× removes one');
    await P.p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.focus(); f.value = 'with two files'; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await P.enter(CTRL);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-say')`, 'the reply posted');
    assert.deepEqual((await posts('/api/thread-say')).map((b) => [b.text, b.files.map((f) => f.name).sort()]), [['with two files', ['a.txt', 'c.txt']]]);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-c-text) .att-pill').length === 0`, 'the box empty again');
    const end = Date.now() + 20000;
    while (!ownerTurns(X.T).some((u) => u.text === 'with two files') && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(ownerTurns(X.T).find((u) => u.text === 'with two files')?.files?.map((f) => f.name).sort(), ['a.txt', 'c.txt'], "the server's turn has both");
  });

  await t.test("compound box files: the Overrule field's files go with the owner's answer", async () => {
    await P.card(`answered:${X.Q.over}`, `a-${X.Q.over}`, 'resolved');
    const field = `[id="a-${X.Q.over}"] textarea[data-overrule="${X.Q.over}"]`, box = `[id="a-${X.Q.over}"] .cbox:has(textarea[data-overrule="${X.Q.over}"])`;
    await P.soon(`!!document.querySelector(${J(field)})`, 'the overrule box');
    await attach(field, `ov:${X.Q.over}`, box);
    await P.setFiles(`${box} input[type=file][data-cb-file]`, [A]);
    await P.soon(`document.querySelectorAll(${J(`${box} .att-pill[data-pill-state="ok"]`)}).length === 1`, 'the pill taken');
    await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.focus(); f.value = 'Neither'; })()`);
    await P.enter(CTRL);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/answer' && JSON.parse(x.body).id === ${J(X.Q.over)})`, 'the overrule posted');
    const body = (await posts('/api/answer')).find((b) => b.id === X.Q.over);
    assert.deepEqual([body.answer, body.choice, body.files?.map((f) => f.name)], ['Neither', null, ['a.txt']], 'the answer posts the file');
    const end = Date.now() + 20000;
    const line = () => X.log().filter((l) => l.id === X.Q.over && l.answer === 'Neither').pop();
    while (!line() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(line()?.files?.map((f) => f.name), ['a.txt'], "the answer line keeps the file");
  });

  await t.test('compound box files: the resolve box posts its files as a turn, then resolves (ruling m-20261130-011910780)', async () => {
    await P.go(`#talk/${X.TR}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.TR)}`, "TR's card");
    await P.p.ev(`document.querySelector('[data-tl-resolve]').click()`);
    await P.soon(`!!document.getElementById('tl-outcome')`, 'the resolve form');
    await attach('#tl-outcome', `res:${X.TR}`);
    await P.setFiles(`.cbox:has(#tl-outcome) input[type=file][data-cb-file]`, [C]);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-outcome) .att-pill[data-pill-state="ok"]').length === 1`, 'the pill taken');
    await P.p.ev(`(() => { const f = document.getElementById('tl-outcome'); f.focus(); f.value = 'Closed with the log'; })()`);
    await P.enter(CTRL);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-resolve')`, 'the resolve posted');
    const order = await P.p.ev(`window.__posts.filter((x) => ['/api/thread-say', '/api/thread-resolve'].includes(x.url) && JSON.parse(x.body).id === ${J(X.TR)}).map((x) => [x.url, JSON.parse(x.body)])`);
    assert.deepEqual(order.map(([u, b]) => [u, b.files?.map((f) => f.name) ?? null, b.outcome ?? b.text]), [['/api/thread-say', ['c.txt'], 'Closed with the log'], ['/api/thread-resolve', null, 'Closed with the log']]);
  });

  await t.test('compound box files: a refused turn resolves nothing, and the form keeps the outcome and the pill', async () => {
    await P.go(`#talk/${X.TR2}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.TR2)}`, "TR2's card");
    await P.p.ev(`document.querySelector('[data-tl-resolve]').click()`);
    await P.soon(`!!document.getElementById('tl-outcome')`, 'the resolve form');
    await attach('#tl-outcome', `res:${X.TR2}`);
    await P.setFiles(`.cbox:has(#tl-outcome) input[type=file][data-cb-file]`, [C]);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-outcome) .att-pill[data-pill-state="ok"]').length === 1`, 'the pill taken');
    await P.p.ev(`(() => { window.__failSay = true; const f = document.getElementById('tl-outcome'); f.focus(); f.value = 'Closed, but refused'; })()`);
    await P.enter(CTRL);
    await P.soon(`window.__refused.some((b) => b.id === ${J(X.TR2)})`, 'the turn refused');
    await P.soon(`document.getElementById('tl-outcome')?.value === 'Closed, but refused' && document.querySelectorAll('.cbox:has(#tl-outcome) .att-pill[data-pill-state="ok"]').length === 1`, 'the form open again with the outcome and the pill');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(await posts('/api/thread-resolve').then((l) => l.filter((b) => b.id === X.TR2)), [], 'no thread-resolve after a refused turn');
    assert.equal(await P.p.ev(`TL.threads.find((x) => x.id === ${J(X.TR2)})?.status`), 'open', 'the thread still open');
  });

  await t.test('compound box files: past 300 bytes nothing is posted and #e-tl says why', async () => {
    await P.go(`#talk/${X.TR3}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.TR3)}`, "TR3's card");
    await P.p.ev(`document.querySelector('[data-tl-resolve]').click()`);
    await P.soon(`!!document.getElementById('tl-outcome')`, 'the resolve form');
    // 200 two-byte letters: 400 bytes, and the box has no maxlength to stop them
    await P.p.ev(`(() => { const f = document.getElementById('tl-outcome'); f.focus(); f.value = '\u00e9'.repeat(200); f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    // the button is off past 300 bytes; the press itself refuses too, so it is turned on by hand
    await P.p.ev(`(() => { const b = document.querySelector('[data-tl-resolve-go]'); b.disabled = false; b.click(); })()`);
    await P.soon(`document.getElementById('e-tl')?.textContent === 'An outcome is at most 300 bytes: shorten it.'`, 'the error says why');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(await posts('/api/thread-resolve').then((l) => l.filter((b) => b.id === X.TR3)), [], 'no thread-resolve past 300 bytes');
    assert.equal(await P.p.ev(`TL.threads.find((x) => x.id === ${J(X.TR3)})?.status`), 'open', 'the thread still open');
    assert.equal(await P.p.ev(`document.getElementById('tl-outcome')?.value`), '\u00e9'.repeat(200), 'the words stay in the box');
  });

  await t.test('compound box files: at View, a paperclip in a box that takes files opens nothing', async () => {
    const KEY = `textarea[data-secret="${X.Q.secret}:KEY"]`;
    const toast = `(() => { const e = document.getElementById('view-only-toast'); return !!e && !e.hidden; })()`;
    await P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)}`, "T's card");
    // View only, held across the polls (each read sets it from the server's answer)
    await P.p.ev(`(window.__vo = viewOnly, viewOnly = () => window.__vo('view'), viewOnly(), true)`);
    try {
      const before = await P.p.ev('window.__choosers.length');
      assert.equal(await P.p.ev(toast), false, 'no toast yet');
      await P.p.click('.cbox:has(#tl-c-text) > .cbar [data-cb-clip]');
      await P.soon(toast, 'the View only toast');
      assert.equal(await P.p.ev('window.__choosers.length'), before, "the reply box's paperclip opens no chooser at View");
      // a secret's box reads its file in, like typing in the field
      await P.card(`q:${X.Q.secret}`, `q-${X.Q.secret}`);
      await attach(KEY, `${X.Q.secret}:KEY`);
    } finally {
      await P.p.ev(`(viewOnly = () => window.__vo(null), viewOnly(), viewOnly = window.__vo, true)`);
    }
    await P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)} && !document.body.classList.contains('view-only')`, "T's card, not View only");
    await attach('#tl-c-text', `tl:${X.T}`);
  });

  await t.test("compound box files: a text paste into a secret is the browser's", async () => {
    await P.card(`q:${X.Q.secret}`, `q-${X.Q.secret}`);
    const KEY = `textarea[data-secret="${X.Q.secret}:KEY"]`;
    const ups = await P.p.ev('window.__ups.length');
    const r = await P.p.ev(`(() => { const f = document.querySelector(${J(KEY)}); f.focus(); f.value = 'typed'; const dt = new DataTransfer(); dt.setData('text/plain', 'typed'); return { kinds: [...dt.types], files: dt.files.length, free: f.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt })) }; })()`);
    assert.deepEqual(r, { kinds: ['text/plain'], files: 0, free: true }, 'a paste of only text is not prevented');
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(await P.p.ev(`document.querySelector(${J(KEY)}).value`), 'typed', 'the field as pasted, no file read in');
    assert.equal(await P.p.ev('window.__ups.length'), ups, 'nothing uploaded');
  });

  await t.test('compound box files: a secret box reads the file into the field and never uploads (paperclip, drop, paste)', async () => {
    await P.card(`q:${X.Q.secret}`, `q-${X.Q.secret}`);
    const ups = await P.p.ev('window.__ups.length');
    const KEY = `textarea[data-secret="${X.Q.secret}:KEY"]`, CERT = `input[type=file][data-secret="${X.Q.secret}:CERT"]`;
    const SECRET = X.file('key.txt', 's3cret-from-a-file');
    // a drag over a box that takes files is taken today (the control); a secret's box takes it the same way
    assert.deepEqual(await P.p.ev(`window.__over(document.querySelector(${J(`#th-inbox [id="q-${X.Q.card}"] textarea[data-q]`)}).closest('.dropbox'))`), { prevented: true, over: true }, 'a drag over the Inbox note is taken');
    // the text secret: the paperclip's file, then a drop, then a paste, each read in as text
    await attach(KEY, `${X.Q.secret}:KEY`);
    await P.setFiles(`.cbox:has(${KEY}) input[type=file][data-cb-file]`, [SECRET]);
    await P.soon(`document.querySelector(${J(KEY)}).value === 's3cret-from-a-file'`, "the paperclip's file read into the field");
    await P.p.ev(`(() => { const f = document.querySelector(${J(KEY)}); f.value = ''; window.__drop(f.closest('.cbox'), [{ name: 'd.txt', text: 'dropped-secret' }]); })()`);
    await P.soon(`document.querySelector(${J(KEY)}).value === 'dropped-secret'`, 'a dropped file read in');
    assert.deepEqual(await P.p.ev(`window.__over(document.querySelector(${J(KEY)}).closest('.cbox'))`), { prevented: true, over: true }, "a drag over the text secret's box is taken");
    await P.p.ev(`(() => { const f = document.querySelector(${J(KEY)}); f.value = ''; f.focus(); window.__paste(f, [{ name: 'p.txt', text: 'pasted-secret' }]); })()`);
    await P.soon(`document.querySelector(${J(KEY)}).value === 'pasted-secret'`, 'a pasted file read in');
    // the file secret: each way sets its field's file
    await attach(CERT, `${X.Q.secret}:CERT`);
    await P.setFiles(CERT, [A]);
    await P.soon(`document.querySelector(${J(CERT)}).files[0]?.name === 'a.txt'`, "the paperclip's file is the field's");
    await P.p.ev(`window.__drop(document.querySelector(${J(CERT)}).closest('.cbox'), [{ name: 'cert.pem', text: 'CERTBYTES' }])`);
    await P.soon(`document.querySelector(${J(CERT)}).files[0]?.name === 'cert.pem'`, "a dropped file is the field's");
    assert.deepEqual(await P.p.ev(`window.__over(document.querySelector(${J(CERT)}).closest('.cbox'))`), { prevented: true, over: true }, "a drag over the file secret's box is taken");
    await P.p.ev(`(() => { const b = document.querySelector(${J(CERT)}).closest('.cbox'); b.querySelector('[data-cb-clip]').focus(); window.__paste(b.querySelector('[data-cb-clip]'), [{ name: 'pasted.pem', text: 'PASTEDCERT' }]); })()`);
    await P.soon(`document.querySelector(${J(CERT)}).files[0]?.name === 'pasted.pem'`, "a pasted file is the field's");
    assert.equal(await P.p.ev('window.__ups.length'), ups, 'no POST /upload for a secret');
    assert.equal(await P.p.ev(`document.querySelectorAll(${J(`[id="q-${X.Q.secret}"] .att-pill`)}).length`), 0, 'no pill');
    // posted as today: the text as typed, the file's bytes as base64
    await P.p.ev(`document.querySelector('[data-post-secrets="${X.Q.secret}"]').click()`);
    await P.soon(`(window.__posts ?? []).some((x) => JSON.parse(x.body)?.values)`, 'the secrets posted');
    const sent = (await P.p.ev('window.__posts.map((x) => JSON.parse(x.body)).filter((b) => b.values)'))[0];
    assert.deepEqual(sent.values, { KEY: 'pasted-secret', CERT: { b64: Buffer.from('PASTEDCERT').toString('base64') } });
  });
});

test('compound box grows: one line when empty, to 160 px as lines are typed, then it scrolls inside; and the measure check passes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const later = cleanup(t);
  const X = fixture(t, later);
  const { dash, port } = await dashboardOnFreePort(X.F.old, X.F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, port, LINUX_UA);
  const NOTE = `#th-inbox [id="q-${X.Q.card}"] textarea[data-q]`;
  const size = (sel) => P.p.ev(`(() => { const f = document.querySelector(${J(sel)}); return { h: f.getBoundingClientRect().height, scrolls: f.scrollHeight > f.clientHeight + 1, overflow: getComputedStyle(f).overflowY }; })()`);

  await t.test('compound box grows: 34 px empty, 160 px at most, then scrolling', async () => {
    for (const [field, open] of [[NOTE, () => P.card(`q:${X.Q.card}`, `q-${X.Q.card}`)], ['#tl-c-text', () => P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)}`, "T's card")]]) {
      await open();
      const empty = await size(field);
      assert.ok(Math.abs(empty.h - 34) <= 2, `${field} empty: ${empty.h} px, not 34`);
      await P.p.ev(`document.querySelector(${J(field)}).focus()`);
      const heights = [];
      for (let i = 0; i < 14; i++) { await P.p.key('x'); await P.enter(0); heights.push((await size(field)).h); }
      assert.ok(heights[1] > empty.h + 10, `${field} grows with its lines: ${heights.join(', ')}`);
      const full = await size(field);
      assert.ok(Math.abs(full.h - 160) <= 8, `${field} at most 160 px: ${full.h}`);
      assert.equal(full.scrolls, true, `${field}: the rest scrolls inside`);
      assert.equal(full.overflow, 'auto');
      for (let i = 0; i < 4; i++) { await P.p.key('y'); await P.enter(0); }
      assert.ok(Math.abs((await size(field)).h - full.h) <= 0.5, `${field} stops growing`);
      await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      assert.ok(Math.abs((await size(field)).h - 34) <= 2, `${field}: emptied, one line again`);
    }
  });

  await t.test('compound box: the measure check passes at 1440, 720 and 390 px, empty and grown with two pills, light and dark', async () => {
    // measure.mjs skips what a scrolling or clipping container holds, and .no-shell regions (the card slot, #tl):
    // as dashboard-measure does for #th-body and #tl-c-turns, each such ancestor of the box is fixed at its own
    // width and overflows visible for the measure, and .no-shell is judged; then put back
    const expose = (field) => `(() => {
      const b = document.querySelector(${J(field)})?.closest('.cbox');
      if (!b) return false;
      window.__exposed = [];
      for (let x = b.parentElement; x && x !== document.body; x = x.parentElement) {
        if (!/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX)) continue;
        window.__exposed.push([x, x.style.width, x.style.overflow]);
        x.style.width = getComputedStyle(x).width; x.style.overflow = 'visible';
      }
      return true;
    })()`;
    const unexpose = `(() => { for (const [x, w, o] of window.__exposed ?? []) { x.style.width = w; x.style.overflow = o; } window.__exposed = []; })()`;
    const IGNORE = DEFAULTS.ignore.replace(', .no-shell', '');
    assert.notEqual(IGNORE, DEFAULTS.ignore, '.no-shell taken out of the ignore list');
    const BOX = /\b(cb-row|cbox|cbar|cb-hint|cb-clip|dropbox|pills|att-pill|pill-[a-z]+)\b/;
    const two = (sel) => `(() => { const key = document.querySelector(${J(sel)}).closest('.cbox').dataset.drop; ATTACH.set(key, [{ id: 'm1', name: 'a-long-name-for-a-screenshot-of-the-page.png', sendName: 'a-long-name-for-a-screenshot-of-the-page.png', size: 48213, type: 'image/png', state: 'ok', why: '', path: 'docs/devteam/uploads/a.png', bytes: 48213 }, { id: 'm2', name: 'notes.txt', sendName: 'notes.txt', size: 120, type: 'text/plain', state: 'ok', why: '', path: 'docs/devteam/uploads/b.txt', bytes: 120 }]); drawPills(key); })()`;
    const grow = (sel) => `(() => { const f = document.querySelector(${J(sel)}); f.value = Array.from({ length: 14 }, (_, i) => 'line ' + i).join('\\n'); f.dispatchEvent(new Event('input', { bubbles: true })); })()`;
    const clear = (sel) => `(() => { const f = document.querySelector(${J(sel)}); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); const key = f.closest('.cbox')?.dataset.drop; if (key !== undefined) { ATTACH.delete(key); drawPills(key); } })()`;
    const bad = [];
    for (const dark of [false, true]) {
      await P.p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
      for (const [width, height] of SIZES) {
        await P.p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        for (const [name, open, field, , files] of boxes(X).filter(([n]) => !SAME_AS_REPLY.has(n))) {
          await open(P);
          for (const state of ['empty', files === true ? 'grown with two pills' : 'grown']) {
            if (state !== 'empty') { if (files === true) await P.p.ev(two(field)); await P.p.ev(grow(field)); }
            await P.p.ev(FRAMES);
            assert.equal(await P.p.ev(expose(field)), true, `${name}: a compound box to measure`);
            // the file secret's box sits in the text secret's card, so it is measured with it (spec-2 F2-6)
            if (name === 'the text secret') assert.deepEqual(await P.p.ev(`(() => { const b = document.querySelector('input[type=file][data-secret$=":CERT"]')?.closest('.cbox'), c = b?.closest('.card'); if (!b || !c) return null; const r = b.getBoundingClientRect(), k = c.getBoundingClientRect(); return { shown: r.width > 0, inside: r.left >= k.left - 0.5 && r.right <= k.right + 0.5 && r.top >= k.top - 0.5 && r.bottom <= k.bottom + 0.5 }; })()`), { shown: true, inside: true }, `${dark ? 'dark' : 'light'} ${width}x${height} the file secret's box, shown inside its card`);
            for (const f of (await measure(P.p, { ignore: IGNORE })).filter((x) => BOX.test(x))) bad.push(`${dark ? 'dark' : 'light'} ${width}x${height} ${name} ${state}: ${f}`);
            await P.p.ev(unexpose);
          }
          await P.p.ev(clear(field));
        }
      }
    }
    assert.deepEqual(bad, []);
  });
});

// The regions the rest of question-threads names (design: Regions for the rest of the feature), read with the
// kit's own parts reader, as validate reads them.
test('compound box regions: index.html marks the parts later tickets name, kit-712 fills qt-tabs and qt-tabs-css, kit-713 qt-feed and qt-feed-css, kit-714 qt-bar, qt-bar-css and qt-stream, kit-715 qt-question, qt-question-css and qt-subject, kit-716 qt-asks and qt-asks-css, the other qt- regions are empty, and all are inside no other region', () => {
  const src = fs.readFileSync(new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8');
  const a = src.indexOf('/* parts start */'), b = src.indexOf('/* parts end */');
  const fileParts = vm.runInContext(`${src.slice(a, b)}\n;({ fileParts })`, vm.createContext({})).fileParts;
  const text = fs.readFileSync(new URL('../docs/devteam/dashboard/index.html', import.meta.url), 'utf8');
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
    // qt-tabs and qt-tabs-css: kit-712 fills its own two regions (a-20261130-152039886-supervisor); kit-714 fills qt-bar, qt-bar-css and qt-stream (m-20261201-011122700); qt-stream-css and the rest stay empty
    // kit-713 fills qt-feed and qt-feed-css (the Inbox feed)
    // kit-715 fills qt-question and qt-question-css (a question's view and its one answer, qAnswer) and qt-subject (qSubject); qt-subject-css stays empty
    // kit-716 fills qt-asks and qt-asks-css (a thread's questions one at a time in its pinned bottom, d-20261202-084748041)
    if (!['qt-tabs', 'qt-feed', 'qt-bar', 'qt-stream', 'qt-question', 'qt-subject', 'qt-asks'].includes(q)) {
      assert.equal(regions.get(q)[1] - regions.get(q)[0], 1, `${q} is empty`);
      assert.equal(regions.get(`${q}-css`)[1] - regions.get(`${q}-css`)[0], 1, `${q}-css is empty`);
    }
    if (q === 'qt-stream') assert.equal(regions.get('qt-stream-css')[1] - regions.get('qt-stream-css')[0], 1, 'qt-stream-css is empty');
    if (q === 'qt-subject') assert.equal(regions.get('qt-subject-css')[1] - regions.get('qt-subject-css')[0], 1, 'qt-subject-css is empty');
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
