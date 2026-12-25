// compound-box's family (kit-1207): the fixture, the page helpers and the one setup per file that
// test/compound-box.test.mjs (T1, the regions), test/compound-box.files.test.mjs (T2),
// test/compound-box.grows.test.mjs and test/compound-box.grows-dark.test.mjs (T3) share, moved from
// the first unchanged; T2's own helpers (pills, posts, ownerTurns, attach); and T3's measure, cut by
// scheme and size (measureBoxes). State the setup sets is exported live (export let), so the tests read
// X, P, M, A, B and C by their bare names.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { dashboardOnFreePort, pastDeadline, threadsFixture } from './kit.mjs';
import { canDrive, cleanup, openChrome } from './chrome.mjs';
import { soonIn, POLL_FAST, FRAMES } from './dashboard-page.mjs';
import { DEFAULTS, measure } from './measure.mjs';
import { cliRead } from './cli-source.mjs';

const skip = canDrive ? false : 'needs Chrome and a Node with WebSocket';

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
  const log = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')).filter(Boolean).map((l) => JSON.parse(l));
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
    ['the goal-approval notes', (P) => inbox(P, `q:${X.Q.goal}`, `q-${X.Q.goal}`), `#th-inbox [id="q-${X.Q.goal}"] textarea[data-q]`, `[data-answer="${X.Q.goal}"]`, true],
    ["a review's notes (the card)", async (P) => { await inbox(P, `q:${X.Q.review}`, `q-${X.Q.review}`); await P.p.ev(`document.querySelector('[data-decline-form="${X.Q.review}"]').hidden && document.querySelector('[data-decline-open="${X.Q.review}"]').click()`); await P.soon(`!document.querySelector('[data-decline-form="${X.Q.review}"]').hidden`, 'the send-back form'); }, `[data-decline-form="${X.Q.review}"] textarea[data-q]`, `[data-decline="${X.Q.review}"]`, true],
    ["a review's notes (the review page)", async (P) => { await P.go(`#review/${encodeURIComponent(X.Q.review)}`, `!!document.querySelector('[data-rv-decline-open]')`, 'the review page'); await P.soon(`(() => { const f = document.getElementById('rv-decline-form'), b = document.querySelector('[data-rv-decline-open]'); if (f?.hidden && b?.offsetParent) b.click(); return !!f && !f.hidden && !!document.getElementById('rv-decline-note').offsetParent; })()`, 'its send-back form, shown (the panel is hidden while the review loads)'); }, '#rv-decline-note', '[data-rv-decline]', true],
    ["a lesson's note", (P) => inbox(P, `lesson:${X.K}`, `k-${X.K}`), `textarea[data-know-note="${X.K}"]`, null, true, `[data-know="${X.K}"][data-status="accepted"]`],
    ["the impact correction's reason", async (P) => {
      await P.go(`#goal/${X.F.goal}`, `!!document.querySelector('[data-correct="imp:${X.D}"]') && !document.querySelector('#drawer-body .loading') && getComputedStyle(document.getElementById('drawer')).transform === 'none'`, "the goal's peek");
      await P.p.ev(`document.querySelector('[data-correct="imp:${X.D}"]').click()`);
      await P.soon(`!document.querySelector('[data-correct-form="imp:${X.D}"]').hidden`, 'the correction form');
    }, `textarea[data-reason="imp:${X.D}"]`, `[data-correct-send="imp:${X.D}"]`, true],
    ["the secrets card's note", (P) => inbox(P, `q:${X.Q.secret}`, `q-${X.Q.secret}`), `#th-inbox [id="q-${X.Q.secret}"] textarea[data-q]`, null, false, `[data-reply="${X.Q.secret}"]`],
    ['the text secret', (P) => inbox(P, `q:${X.Q.secret}`, `q-${X.Q.secret}`), `textarea[data-secret="${X.Q.secret}:KEY"]`, null, 'secret', `[data-post-secrets="${X.Q.secret}"]`],
  ];
}

// T2's helpers (its first lines at the base), reading the file's live P and X
export const pills = (field) => P.p.ev(`[...(document.querySelector(${J(field)})?.closest('.cbox')?.querySelectorAll('.att-pill') ?? [])].map((x) => x.dataset.pillState + ' ' + x.querySelector('.pill-name').textContent)`);
export const posts = (url) => P.p.ev(`(window.__posts ?? []).filter((x) => x.url === ${J(url)}).map((x) => JSON.parse(x.body))`);
export const ownerTurns = (tid) => X.log().filter((l) => l.type === 'turn' && l.thread === tid && l.by === 'owner');
// the paperclip opens the box's own chooser, and the files chosen there and one dropped are pills
export const attach = async (field, key, box = `.cbox:has(${field})`) => {
  const before = await P.p.ev('window.__choosers.length');
  assert.equal(await P.p.ev(`!!document.querySelector(${J(`${box} > .cbar [data-cb-clip]`)})`), true, `${field}: the box's paperclip`);
  // at rest first: the threads panel slides in (its transform transition) when #talk/ first opens it, and a click
  // aimed while it moves lands beside the paperclip
  await P.p.ev(`new Promise((resolve) => { const end = performance.now() + 3000; let last = '', since = performance.now(); const f = () => { const r = document.querySelector(${J(`${box} > .cbar [data-cb-clip]`)})?.getBoundingClientRect(); const k = r ? r.left + ',' + r.top : ''; if (k !== last) { last = k; since = performance.now(); } if (performance.now() - since > 500 || performance.now() > end) resolve(true); else requestAnimationFrame(f); }; requestAnimationFrame(f); })`);
  await P.p.click(`${box} > .cbar [data-cb-clip]`);
  await P.soon(`window.__choosers.length === ${before + 1}`, 'the chooser opened');
  assert.equal(await P.p.ev('window.__choosers.at(-1)'), key, "the chooser is the box's");
};

// T3's measure (its measure subtest at the base), cut by scheme and size (kit-1207): one scheme, set first,
// then each of sizes, each box in each state measured as the base loop does; the failures, for the part to
// assert. Each part sets its own scheme and size, as the base's loop did (T3 left the page at 390 px dark).
export const IGNORE = DEFAULTS.ignore.replace(', .no-shell', '');
export async function measureBoxes(dark, sizes) {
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
  const BOX = /\b(cb-row|cbox|cbar|cb-hint|cb-count|cb-clip|dropbox|pills|att-pill|pill-[a-z]+)\b/;
  // an answer's box near its limit (long owner answers): its count on a line of its own, the hint still inside the bar
  const counted = (sel) => `!!document.querySelector(${J(sel)})?.closest('.cbox')?.querySelector('[data-q-count]')`;
  const nearLimit = (sel) => `(() => { const f = document.querySelector(${J(sel)}); f.value = 'word '.repeat(9000) + 'end'; f.dispatchEvent(new Event('input', { bubbles: true })); return document.querySelector('[data-q-count="' + CSS.escape(f.dataset.q) + '"]')?.textContent ?? ''; })()`;
  const two = (sel) => `(() => { const key = document.querySelector(${J(sel)}).closest('.cbox').dataset.drop; ATTACH.set(key, [{ id: 'm1', name: 'a-long-name-for-a-screenshot-of-the-page.png', sendName: 'a-long-name-for-a-screenshot-of-the-page.png', size: 48213, type: 'image/png', state: 'ok', why: '', path: 'docs/devteam/uploads/a.png', bytes: 48213 }, { id: 'm2', name: 'notes.txt', sendName: 'notes.txt', size: 120, type: 'text/plain', state: 'ok', why: '', path: 'docs/devteam/uploads/b.txt', bytes: 120 }]); drawPills(key); })()`;
  const grow = (sel) => `(() => { const f = document.querySelector(${J(sel)}); f.value = Array.from({ length: 14 }, (_, i) => 'line ' + i).join('\\n'); f.dispatchEvent(new Event('input', { bubbles: true })); })()`;
  const clear = (sel) => `(() => { const f = document.querySelector(${J(sel)}); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); const key = f.closest('.cbox')?.dataset.drop; if (key !== undefined) { ATTACH.delete(key); drawPills(key); } })()`;
  const bad = [];
  await P.p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
  for (const [width, height] of sizes) {
    await P.p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    for (const [name, open, field, , files] of boxes(X).filter(([n]) => !SAME_AS_REPLY.has(n))) {
      await open(P);
      for (const state of ['empty', files === true ? 'grown with two pills' : 'grown', 'near its limit']) {
        if (state === 'near its limit') {
          if (!(await P.p.ev(counted(field)))) continue;
          // a secrets card's count is its longest answer, Can't right now's "Can’t right now: <note>" (17 more)
          assert.match(await P.p.ev(nearLimit(field)), name === "the secrets card's note" ? /^45,020 \/ 50,000 characters$/ : /^45,003 \/ 50,000 characters$/, `${name}: the count near the limit`);
        } else if (state !== 'empty') { if (files === true) await P.p.ev(two(field)); await P.p.ev(grow(field)); }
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
  return bad;
}

// The file's setup (kit-1207): the first lines of T1, T2 and T3 at the base, run once per file in a
// file-level before, with the test's cleanup on the file's after (cleanup needs only an after,
// chrome.mjs:328), registered before anything starts. A before runs even when every test skips, so it
// returns at once when the file skips: nothing is set up on Node 18 or 20. mac: T1's macOS page M too;
// files: T2's three files A, B and C. Call it at the file's top (no work at import).
export let X, P, M, A, B, C;
// after waits for it: with every test filtered out (--test-name-pattern), node can run after while
// before is still starting the dashboard and Chrome.
let setup = Promise.resolve();
export function compoundBoxFile({ mac = false, files = false } = {}) {
  after(() => setup.catch(() => {}));
  const later = cleanup({ after });
  before(() => {
    if (skip) return;
    setup = (async () => {
      X = fixture(null, later);
      const { dash, port } = await dashboardOnFreePort(X.F.old, X.F.env({}));
      later(() => dash.stop());
      const chrome = await openChrome();
      later(() => chrome.close());
      P = await page(chrome, later, port, LINUX_UA);
      if (mac) M = await page(chrome, later, port, MAC_UA);
      if (files) [A, B, C] = [X.file('a.txt', 'alpha'), X.file('b.txt', 'bravo'), X.file('c.txt', 'charlie')];
    })();
    return setup;
  });
}

export { J, MAC_UA, LINUX_UA, ALT, CTRL, META, SHIFT, STEADY, shapeOf, BOX_FILES, BOX_HINT, CTRL_HINT, MAC_HINT, SAME_AS_REPLY, fixture, page, boxes };
