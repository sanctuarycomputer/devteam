// A new thread's first Send refused while a second Send waits behind it (kit-1614): the first's own
// "Not saved" reason stays until the owner dismisses it, and the second's message shows beside it (E1);
// a Send still on its way says how long it has been sending (E2).
// One scratch dashboard in headless Chrome. The page's POSTs go through a hook (RF below) that holds them
// until the test lets them go, or refuses an action with a 400 and a reason, as the server does.
// Ported to the apps (kit-1804): only the page hook (RF) changes. The poll is stopped by its function (f === window.load)
// and the Send's ticker is known by its words, since the build renames functions. Every assert is main's, word for word.
// Ports: +27/+28 (pinned)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';

const J = JSON.stringify;
const RF = `(() => {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) {
    if (f && f === window.load && ms === 10000) return 0;
    const id = si.call(this, f, ms, ...a);
    // the Send's "Still sending" ticker (tlSend's tick): its live intervals, counted (final-1 F2)
    if (f && ms === 1000 && String(f).includes("The server hasn't answered yet.")) window.__ticks.add(id);
    return id;
  };
  const ci = window.clearInterval;
  window.__ticks = new Set();
  window.clearInterval = function (id) { window.__ticks.delete(id); return ci.call(this, id); };
  const f0 = window.fetch;
  const S = window.__rf = { refuse: {}, hold: null, go: null, posts: [] };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    const m = /^\\/api\\/([a-z-]+)/.exec(url);
    if (method === 'POST' && m) {
      S.posts.push(m[1]);
      if (S.hold) await S.hold;
      if (Object.hasOwn(S.refuse, m[1])) return json(400, { error: S.refuse[m[1]] });
    }
    return f0(u, o);
  };
})();`;
const SHOWN = 'flashState().list().map((e) => ({ key: e.key, tone: e.tone, text: e.text }))';
const HOLD = "(() => { window.__rf.hold = new Promise((r) => { window.__rf.go = r; }); return true; })()";
const LET_GO = "(() => { const g = window.__rf.go; window.__rf.hold = null; window.__rf.go = null; g?.(); return true; })()";
const REASON = 'the signed request expired before the gateway read it';
const NOTE = "(() => { const m = /^Still sending: (\\d+) s so far/.exec(document.getElementById('e-tl')?.textContent ?? ''); return m ? Number(m[1]) : false; })()";

test('send error: a refused first Send in a new thread, and a Send on its way', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-send-error-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 27), DEVTEAM_PORT_BASE: String(PORTS + 28), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'send-error');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: RF });
  const soon = soonIn(p, 30000, () => dash.out());
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=threads` });
  await soon(`document.readyState === 'complete' && !!DATA && !!document.querySelector('#threads [data-tl-new]')`, 'the page, Threads open');
  const settled = () => soon('window.__rf.hold === null && SAVING === 0', 'every press ended');
  // a new thread's card, its composer empty
  const fresh = async () => {
    await p.ev(`document.querySelector('#threads [data-tl-new]').click(); void 0`);
    await soon(`!document.getElementById('tl-card').hidden && !!document.getElementById('tl-c-text') && TL.open === null`, 'a new thread\'s card');
  };
  // a subtest starts clean whatever the one before left: no POST held, no refusal set, no flash, every press ended
  const clean = async () => {
    await p.ev(LET_GO);
    await p.ev("(() => { window.__rf.refuse = {}; unflash('press:*'); return true; })()");
    await settled();
    // a Send that started a thread puts it in the URL once a read shows it (thAdopt), and the route opens it: wait
    // for that, then leave it, so New isn't pressed under a route still on its way
    await soon("TH.adopt === null && (TH.t ?? null) === new URLSearchParams(location.hash.split('?')[1] ?? '').get('t')", 'the last thread in the URL, and its route drawn');
    await p.ev("thGo({ th: 'threads', t: null }); true");
    await soon("!TH.t && TL.open === null && !/[?&]t=/.test(location.hash)", 'no thread open');
  };
  const send = (words) => p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.value = ${J(words)}; f.dispatchEvent(new Event('input', { bubbles: true })); tlSend(); return true; })()`);

  await t.test("send error E1: a refused first Send's reason stays until dismissed; the second Send's message shows beside it", async () => {
    await p.ev(`(() => { window.__rf.refuse['thread-new'] = ${J(REASON)}; return true; })()`);
    await fresh();
    await p.ev(HOLD);
    await send('first words');
    await soon(`TL.pend.length === 1 && String(TL.open).startsWith('pending-')`, 'the first Send pending, its thread open');
    await send('second words');
    await soon('TL.pend.length === 2', 'the second Send queued behind it');
    await p.ev(LET_GO);
    await settled();
    // a read after both, as the page's own poll would make: neither message is a read's to clear
    await p.ev('load({ force: true }).then(() => true)');
    const shown = await p.ev(SHOWN);
    const first = shown.find((e) => e.text === `Not saved: ${REASON}`);
    assert.ok(first, `the first Send's own reason is shown; shown: ${J(shown)}`);
    assert.equal(first.tone, 'error');
    const second = shown.find((e) => e !== first && /the thread wasn't started/.test(e.text));
    assert.ok(second, `the second Send's message is shown beside it; shown: ${J(shown)}`);
    assert.notEqual(second.key, first.key, 'each under a key of its own');
    // the owner dismisses the first: it goes, and the second stays
    await p.ev(`flashState().dismiss(${J(first.key)}); true`);
    const after = await p.ev(SHOWN);
    assert.equal(after.some((e) => e.key === first.key), false, 'the first gone once dismissed');
    assert.equal(after.some((e) => e.key === second.key), true, 'the second still shown');
    await p.ev("(() => { window.__rf.refuse = {}; unflash('press:*'); return true; })()");
  });

  await t.test('send error E2: a first Send still in flight shows how long it has been sending', async () => {
    await clean();
    await fresh();
    const base = await p.ev('window.__ticks.size');
    await p.ev(HOLD);
    await send('slow words');
    await soon(`TL.pend.length >= 1 && String(TL.open).startsWith('pending-')`, 'the Send pending');
    // held on the wire: the note under the composer counts its seconds, bounded by the wait, not a stopwatch
    const n = await soon(NOTE, 'the note says how long it has been sending');
    assert.ok(n >= 5, `from 5 s on: ${n}`);
    // and it counts on while the Send is on its way (final-1 F2): a later read shows more seconds
    await soon(`(${NOTE}) > ${n}`, 'the count grows');
    assert.equal(await p.ev('window.__ticks.size'), base + 1, 'one ticker more, the Send\'s');
    await p.ev(LET_GO);
    await settled();
    await soon(`!/Still sending/.test(document.getElementById('e-tl')?.textContent ?? '')`, 'the note gone once the server answered');
    assert.equal(await p.ev('window.__ticks.size'), base, 'the ticker stopped once the server answered');
  });

  await t.test('send error E2: a refused Send on its way stops its ticker and clears its note (final-1 F2)', async () => {
    await clean();
    await fresh();
    const base = await p.ev('window.__ticks.size');
    await p.ev(HOLD);
    await send('refused words');
    await soon(`TL.pend.length >= 1 && String(TL.open).startsWith('pending-')`, 'the Send pending');
    await soon(NOTE, 'the note says how long it has been sending');
    await p.ev(`(() => { window.__rf.refuse['thread-new'] = ${J(REASON)}; return true; })()`);
    await p.ev(LET_GO);
    await settled();
    assert.equal(await p.ev('window.__ticks.size'), base, 'no ticker left after the refusal');
    assert.equal(/Still sending/.test(await p.ev("document.getElementById('e-tl')?.textContent ?? ''")), false, 'no "Still sending" note after the refusal');
    await p.ev("(() => { window.__rf.refuse = {}; unflash('press:*'); return true; })()");
  });
});
