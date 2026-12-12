// A new flash never moves the control the owner is about to press (kit-1479, flash@2, test/contracts/flash.md
// § "The zone keeps its place"): C1-C4, C9 and an open thread's Send (C8), each in headless Chrome with motion on.
// Each check presses a control whose press is refused, and samples the control's top on every animation frame
// from the frame the refusal's message is first in the store. It presses again 120 ms after that frame, at the
// control's centre as it was then, and the press must land on the control, its top never having moved. Under
// flash@1 a new bar grew from 0 to 49 px over --dur and pushed the control down from under the pointer.
// The page checks run on flash-not-saved's scratch dashboard (its RF fetch hook, copied); the round card's on
// kit-145's notes harness (fixtures/artifact-notes-viewer/kit.mjs) and kit-1468's V11 setup.
// Ports: +23/+24 (pinned, as flash-not-saved's)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';
import { ROW, notes } from './fixtures/artifact-notes-viewer/kit.mjs';

const J = JSON.stringify;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// the page's POSTs through a hook that refuses an action with a reason, holds every POST, or answers a fleet
// check itself (flash-not-saved's RF); the page's own 10 s poll is never started
const RF = `(() => {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { return f && f.name === 'load' && ms === 10000 ? 0 : si.call(this, f, ms, ...a); };
  const f0 = window.fetch;
  const S = window.__rf = { refuse: {}, check: null, hold: null, posts: [] };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    const m = /^\\/api\\/([a-z-]+)/.exec(url);
    if (method === 'POST' && m) {
      S.posts.push(m[1]);
      if (S.hold) await S.hold;
      if (Object.hasOwn(S.refuse, m[1])) return json(400, { error: S.refuse[m[1]] });
      if (m[1] === 'fleet-check' && S.check) return json(S.check.status, S.check.body);
    }
    return f0(u, o);
  };
})();`;

// What a check samples, as page code: every animation frame for ms, the top (and height) of each selector, and the
// frame `shown` (an expression) is first true: the message in the store, or the bar in its zone (the reference). Each click's landing on window.__hsSel is kept.
const SAMPLE = (sels, shown = 'true', ms = 900) => `(() => {
  const sels = ${J(sels)};
  window.__ref = null; window.__frames = [];
  const t0 = performance.now();
  const f = () => {
    const at = sels.map((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; });
    const shown = (${shown});
    if (shown && !window.__ref) { const e = document.querySelector(sels[0]); const r = e && e.getBoundingClientRect(); window.__ref = { t: Math.round(performance.now() - t0), x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, at }; }
    if (window.__ref) window.__frames.push({ t: Math.round(performance.now() - t0), at });
    // ms after the reference, and at least 6 frames after it however slow the frames come (a loaded box), within 15 s
    const dt = performance.now() - t0;
    if (dt < ${ms} + (window.__ref ? window.__ref.t : 2000) || (window.__ref && window.__frames.length < 6 && dt < 15000)) requestAnimationFrame(f);
    else window.__sampled = true;
  };
  window.__sampled = false;
  requestAnimationFrame(f);
  return true;
})()`;
const CLICKS = (sel) => `(() => { window.__hsSel = ${J(sel)}; window.__hsClicks = []; if (!window.__hsClk) { window.__hsClk = true; addEventListener('click', (e) => window.__hsClicks.push(!!(e.target.closest && window.__hsSel && e.target.closest(window.__hsSel))), true); } return true; })()`;
// every sampled frame's tops and heights equal the reference frame's: the frames that differ, each named
const moved = (out, sels) => out.frames.flatMap((fr) => fr.at.map((v, i) => (J(v) === J(out.ref.at[i]) ? null : `${sels[i]} at ${fr.t} ms: ${J(v)} (was ${J(out.ref.at[i])})`)).filter(Boolean));

test('flash holds still: a press during a new bar lands on the control under the pointer, on the page (C2, C3, C4, C9, C8)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-holds-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 23), DEVTEAM_PORT_BASE: String(PORTS + 24), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash-holds');
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const O = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']);
  const A = dt(['goal', 'add', '--title', 'Admins pay alone', '--outcome', 'Admins pay alone holds', '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', '--priority', '1', '--from', O]);
  dt(['goal', 'decide', A, 'approve', '--force', '--notes', 'go'], null);
  const T = /\bt-[A-Za-z0-9_-]+/.exec(dt(['thread', 'new', 'Hello there', '--title', 'A talk'], null))?.[0] ?? '';
  dt(['thread', 'reply', T, 'Hello back.']);
  for (const id of [A, T]) assert.match(id, /^[A-Za-z0-9_-]+$/, 'an id fits in a selector as is');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1280, 800);
  // motion on: the slide is what moved the control (no prefers-reduced-motion here)
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: RF });
  const soon = soonIn(p, 20000, () => dash.out());
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#settings` });
  await soon(`document.readyState === 'complete' && !!DATA`, 'the page');

  // a control pressed once it is what a click at its centre hits and has held still over two polls
  const press = async (sel) => {
    await p.ev('window.__at = null; true');
    await soon(`(() => { const b = document.querySelector(${J(sel)}); if (!b || b.disabled) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const at = [r.left, r.top].join(); const still = window.__at === at; window.__at = at; return still && !!e && b.contains(e); })()`, `${sel} ready to press`);
    await p.click(sel);
  };
  const reset = async () => {
    await p.ev("Object.assign(window.__rf, { refuse: {}, check: null, hold: null }); unflash('*'); true");
    await soon('window.__rf.hold === null && SAVING === 0 && !FLEET.busy', 'every press ended');
  };
  // the check: sel pressed and refused (its POST held until sampling starts), then pressed again 120 ms after the
  // refusal's message is in the store; also: selectors whose tops and heights must hold too
  const holds = async (sel, { key, refuse, also = [], ready = 'true' }) => {
    const sels = [sel, ...also];
    await soon(ready, `${sel}: ready`);
    await p.ev(CLICKS(sel));
    await p.ev(`(() => { window.__rf.posts = []; window.__rf.hold = new Promise((r) => { window.__rel = r; }); ${refuse}; return true; })()`);
    await press(sel);
    await soon(`window.__rf.posts.length > 0`, `${sel}: its POST`);
    await p.ev(`(${SAMPLE(sels, `flashState().list().some((e) => e.key === ${J(key)})`)}, window.__rel(), window.__rf.hold = null, true)`);
    const ref = await soon('window.__ref', `${sel}: the refusal's message`);
    // the first press's record cleared, so only the press 120 ms in is judged
    await p.ev('window.__hsClicks = []; true');
    await wait(120);
    await p.clickAt(ref.x, ref.y);
    await soon('window.__sampled', `${sel}: sampled`);
    const out = await p.ev('({ ref: window.__ref, frames: window.__frames, clicks: window.__hsClicks })');
    assert.ok(out.frames.length >= 3, `${sel}: frames sampled: ${J(out.frames)}`);
    assert.deepEqual(moved(out, sels), [], `${sel}: nothing moved after the bar came`);
    assert.deepEqual(out.clicks, [true], `${sel}: the press 120 ms in lands on it: ${J(out.clicks)}`);
    return out;
  };
  const checkNow = '#settings [data-checknow]';
  const settings = async () => {
    await p.ev("location.hash = '#settings'; true");
    await soon(`location.hash === '#settings' && !!document.querySelector(${J(checkNow)})`, 'Settings');
  };

  await t.test('C2: Check now at 1280x800, refused: the bar moves it nowhere and the press lands on it', async () => {
    await reset();
    await settings();
    await holds(checkNow, { key: 'fleet-check', refuse: `window.__rf.check = { status: 502, body: { error: 'home: could not fetch origin' } }`, ready: '!FLEET.busy' });
  });

  await t.test('C3: Check now at 720x800, where the zone has its own row and the nav strip is under it: neither moves', async () => {
    await reset();
    await size(720, 800);
    try {
      await settings();
      await holds(checkNow, { key: 'fleet-check', refuse: `window.__rf.check = { status: 502, body: { error: 'home: could not fetch origin' } }`, ready: '!FLEET.busy', also: ['.side .nav a'] });
    } finally { await size(1280, 800); }
  });

  await t.test("C4: a goal's hold control in its peek, refused: the peek's bar moves it nowhere and the press lands on it", async () => {
    await reset();
    const drain = `#drawer-body [data-hold-id="${A}"][data-mode="drain"]`;
    await p.ev(`location.hash = ${J(`#goal/${A}`)}; true`);
    await soon(`document.body.classList.contains('peek-open') && !!document.querySelector(${J(drain)})`, "the goal's peek");
    await holds(drain, { key: `press:g:${A}`, refuse: `window.__rf.refuse['goal-hold'] = 'nope, held'` });
    assert.equal(await p.ev(`!!document.querySelector('#peek-flashes [data-key="press:g:${A}"]')`), true, "the bar is in the peek's zone");
    await p.ev("location.hash = '#settings'; true");
    await soon("!document.body.classList.contains('peek-open')", 'the peek closed');
  });

  // C9: the summary's list and a bar's Details drop over the page; a bar arriving or leaving with either open
  // moves nothing (d-20261211-213214191)
  const still = async (what, step) => {
    const sels = [checkNow, '#flashes'];
    await p.ev(`(${SAMPLE(sels, 'true', 1200)}, true)`);
    await soon('window.__ref', `${what}: sampling`);
    await step();
    await soon('window.__sampled', `${what}: sampled`);
    const out = await p.ev('({ ref: window.__ref, frames: window.__frames })');
    assert.deepEqual(moved(out, sels), [], `${what}: Check now and the zone held`);
  };

  await t.test('C9a: with the summary list open, a third bar arriving and one leaving move nothing below the zone', async () => {
    await reset();
    await settings();
    await p.ev("flash({ key: 'h-1', tone: 'error', clears: 'sticky', text: 'One refused.' }); flash({ key: 'h-2', tone: 'warning', clears: 'sticky', text: 'Two held.' }); true");
    await soon("!!document.querySelector('#flashes .flash.sum')", 'the summary bar');
    await press('#flashes .flash.sum');
    await soon("!!document.querySelector('#flashes .fl-list')", 'the list open');
    await still('the list open', async () => {
      await p.ev("flash({ key: 'h-3', tone: 'error', clears: 'sticky', text: 'Three refused.' }); true");
      await soon("!!document.querySelector('#flashes .fl-list [data-key=\"h-3\"]')", 'the third in the list');
      await wait(350);
      await p.ev("unflash('h-1'); true");
      await soon("!document.querySelector('#flashes [data-key=\"h-1\"]')", 'the first gone');
    });
  });

  await t.test("C9b: with a bar's Details open, a second bar arriving moves nothing below the zone", async () => {
    await reset();
    await settings();
    await p.ev(`flash({ key: 'h-d', tone: 'error', clears: 'sticky', text: 'Not saved.', more: ${J(Array.from({ length: 6 }, (_, i) => `line ${i + 1}`).join('\n'))} }); true`);
    await press('#flashes [data-key="h-d"] [data-fl="more"]');
    await soon("!!document.querySelector('#flashes .fl-more')", 'Details open');
    await still('Details open', async () => {
      await p.ev("flash({ key: 'h-e', tone: 'warning', clears: 'sticky', text: 'Another.' }); true");
      await soon("!!document.querySelector('#flashes .flash.sum')", 'the summary bar');
    });
  });

  // C9c: what drops down is on top: each bar of the open list, and Details' text, is what a point on it hits, at
  // 1280 and at 720 (the nav strip under the zone) and with the Library viewer open (as flash-surfaces A4 opens it)
  const onTop = (sel) => `[...document.querySelectorAll(${J(sel)})].map((e) => { const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.left + 60, r.top + r.height / 2); return !!x && e.contains(x) ? 'ok' : (x ? (x.id || x.className || x.tagName) : 'none'); })`;
  // the peek a viewer is opened over (the router leaves the drawer open), and a review under the viewer (its class on the page)
  const peek = async (on) => {
    await p.ev(on ? "(location.hash = '#file?path=docs/devteam/project/settings.md', true)" : "(location.hash = '#settings', true)");
    await soon(on ? "document.body.classList.contains('peek-open') && !document.getElementById('drawer').hidden" : "!document.body.classList.contains('peek-open')", on ? 'the peek' : 'the peek closed');
  };
  const review = (on) => p.ev(`(document.querySelector('main.page').classList.toggle('reviewing', ${on}), true)`);
  const viewer = (on) => p.ev(on
    ? "(document.getElementById('scrim').hidden = false, document.body.classList.add('overlay-open', 'av-open'), document.getElementById('artifact-view').hidden = false, true)"
    : "(document.getElementById('artifact-view').hidden = true, document.body.classList.remove('overlay-open', 'av-open'), document.getElementById('scrim').hidden = true, true)");
  await t.test('C9c: the open list and Details are on top, over the page, the nav strip and the viewer', async () => {
    for (const [what, w, h, av, over] of [['1280x800', 1280, 800, false], ['720x800', 720, 800, false], ['the viewer open', 1280, 800, true], ['the viewer over a peek', 1280, 800, true, 'peek'], ['the viewer in a review', 1280, 800, true, 'review']]) {
      await reset();
      await size(w, h);
      try {
        await settings();
        if (over === 'peek') await peek(true);
        if (over === 'review') await review(true);
        if (av) await viewer(true);
        await p.ev("flash({ key: 'h-1', tone: 'error', clears: 'sticky', text: 'One refused.', more: 'line 1\\nline 2\\nline 3' }); flash({ key: 'h-2', tone: 'warning', clears: 'sticky', text: 'Two held.' }); true");
        await soon("!!document.querySelector('#flashes .flash.sum')", `${what}: the summary bar`);
        await p.ev("(document.querySelector('#flashes .flash.sum').click(), true)");
        await soon("document.querySelectorAll('#flashes .fl-list .flash').length === 2", `${what}: the list open`);
        assert.deepEqual(await p.ev(onTop('#flashes .fl-list .flash')), ['ok', 'ok'], `${what}: each bar of the list is on top`);
        await p.ev("(document.querySelector('#flashes .flash.sum').click(), unflash('h-2'), true)");
        await soon("!document.querySelector('#flashes .flash.sum') && !!document.querySelector('#flashes [data-key=\"h-1\"] [data-fl=\"more\"]')", `${what}: one bar`);
        await p.ev("(document.querySelector('#flashes [data-key=\"h-1\"] [data-fl=\"more\"]').click(), true)");
        await soon("!!document.querySelector('#flashes .fl-more')", `${what}: Details open`);
        assert.deepEqual(await p.ev(onTop('#flashes .fl-more')), ['ok'], `${what}: Details' text is on top`);
      } finally {
        if (av) await viewer(false);
        if (over === 'review') await review(false);
        if (over === 'peek') await peek(false);
        await size(1280, 800);
      }
    }
  });

  await t.test("C8: an open thread's Send at 1280x800 still holds when its refusal's bar comes", async () => {
    await reset();
    await p.ev(`void (location.hash = ${J(`#overview?th=threads&t=${T}`)})`);
    await soon(`TL.open === ${J(T)} && !document.getElementById('tl-card').hidden && !!document.querySelector('#tl-card [data-tl-send]')`, 'the thread open');
    await p.ev("(() => { const f = document.getElementById('tl-c-text'); f.value = 'One more thing'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
    await holds('#tl-card [data-tl-send]', { key: `press:tl:${T}`, refuse: `window.__rf.refuse['thread-say'] = 'the log is busy'` });
    await p.ev("unflash('*'); thGo({ th: null, t: null }); true");
    await soon("!document.body.classList.contains('threads-open')", 'Threads closed');
  });
});

// kit-938's fake, r01, as test/artifact-note-rounds-viewer.test.mjs:12-27 has it
const M = 'm-20261126-101001000-owner';
const inM = (pin, row) => ({ ...row, round: M, pin });
const inOpen = (pin, row) => ({ ...row, round: 'open', pin });
const KEY_M = `m:${M}`;

test("flash holds still: the round card's Send in the viewer, pressed again during its refusal's bar, lands on Send (C1)", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { sub, N, has, tabOf } = await notes(t, 'flash-holds-still');
  const R01 = (o = {}) => ({ [N.trial]: inM(1, ROW.C1()), [N.plans]: inM(2, ROW.C1()), [N.annual]: inM(3, ROW.C1()), [N.monthly]: inOpen(1, ROW.C20()), [N.cancel]: inOpen(2, ROW.C20()), ...o });
  const card = '#nr-card';
  await sub("C1: the round card's Send, refused as the network failing, keeps its place under the pointer", async () => {
    const V = await tabOf(R01(), '#library?th=threads');
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, 'setup: the round\'s row');
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await has(V, card, 'setup: the round\'s card');
    const box = `${card} textarea[data-nr-text="${N.plans}"]`, send = `${card} [data-nr-send="${N.plans}"]`;
    // every thread-say fails as the network failing, after a hold let go once sampling starts (kit-1468's V11)
    await V.p.ev(`(() => { const f = window.fetch; window.__hold = new Promise((r) => { window.__rel = r; }); window.fetch = async (u, o) => { if (String(u).endsWith('/api/thread-say')) { await window.__hold; throw new TypeError('Failed to fetch'); } return f(u, o); }; return true; })()`);
    await V.p.ev(`(document.querySelector(${J(box)}).value = 'The heading, once', true)`);
    await V.p.ev(CLICKS(send));
    await V.p.click(send);
    await V.soon('SAVING > 0', 'setup: the Send out');
    // the reference is the frame the refusal's bar is first in the page zone (probe V, spec S10)
    await V.p.ev(`(${SAMPLE([send], "!!document.querySelector('#flashes .flash')")}, window.__rel(), true)`);
    const ref = await V.soon('window.__ref', "the refusal's message");
    await V.p.ev('window.__hsClicks = []; true');
    await wait(120);
    await V.p.clickAt(ref.x, ref.y);
    await V.soon('window.__sampled', 'sampled');
    const out = await V.p.ev('({ ref: window.__ref, frames: window.__frames, clicks: window.__hsClicks })');
    assert.ok(out.frames.length >= 3, `frames sampled: ${J(out.frames)}`);
    assert.deepEqual(moved(out, [send]), [], "the round card's Send held still after the bar came");
    assert.deepEqual(out.clicks, [true], `the press 120 ms in lands on Send: ${J(out.clicks)}`);
  });
});
