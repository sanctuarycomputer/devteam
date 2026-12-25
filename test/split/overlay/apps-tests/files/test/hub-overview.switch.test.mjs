// The hub's Overview in Chrome: the machine switch, a card's switch, a machine op, and Park by keyboard through each dashboard (split from test/hub-overview.test.mjs, kit-226).
//
// Ported to the apps (kit-1450, d-20261210-191126329): the Chrome case (Park by keyboard through each dashboard) takes
// kit-1012's four additions from hub-overview's tree copy: beta's viewer waited on by its sign (VIEWER_UP, not
// index.html's module-private VIEWER), beta's frame-ancestors refusal taken and seen, and the hub's tab brought back to
// the front. Nothing else changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { PORTS, bareProject, json, startDashboard, until } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { defer, hello } from './lib/hub-overview-fixture.mjs';
import { fixtureHub, freePorts, hubPage, cardOf, kBtn, focusK, textK } from './lib/hub-overview-chrome-fixture.mjs';
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
// in the page: the text of the flash under a key (the hub's refusals are flashes, not .err paragraphs)
const FT = (key) => `flashState().list().find((x) => x.key === ${JSON.stringify(key)})?.text`;
const focusedK = `(document.activeElement?.dataset.k ?? null)`;
// The space bar on the button that has the keyboard, until the page hears its click. A press reaches Chrome as keyDown then
// keyUp, and a button acts only when both land on it: a redraw between them (the Overview is rebuilt whole, the keyboard put
// on the new button) loses the press, and a wait for what it does would run its full 120 s (kit-1453). A lost press did
// nothing, so the next one is still the first; a press the page heard is never sent again. between(n) runs inside press n,
// after its keyDown (the test of this helper forces a redraw there).
const CLICKS = `(window.__clicks ?? (document.addEventListener('click', () => { window.__clicks++; }, true), window.__clicks = 0))`;
const SPACE = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 };
async function pressK(p, k, { between = null, tries = 3 } = {}) {
  for (let n = 1; n <= tries; n++) {
    assert.equal(await p.ev(focusedK), k, `the keyboard on ${k} for press ${n}`);
    const heard = await p.ev(CLICKS);
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...SPACE, text: ' ' });
    if (between) await between(n);
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...SPACE });
    if (await p.ev(CLICKS) > heard) return n;
  }
  assert.fail(`the space bar on ${k} never reached the page (${tries} presses)`);
}

test('the machine switch: shared mode, Mixed, Park confirms with the count, Run resumes all, Escape cancels', CHROME, async (t) => {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A), hello('beta', B)]);
  const p = await hubPage(t, F.url('/'));
  await p.until('the machine switch', `!!document.querySelector('#ov-body > .ov-head .fleet-switch[data-scope=machine]')`);
  const m = `document.querySelector('#ov-body > .ov-head .fleet-switch[data-scope=machine]')`;
  assert.equal(await p.ev(`${m}.querySelector('[data-fleet=run]').getAttribute('aria-pressed')`), 'true');
  assert.equal(await p.ev(`${m}.querySelector('.k').textContent`), 'Every fleet');
  assert.deepEqual(await p.ev(`(() => { const a = document.querySelector('#ov-body > .ov-head .acts a.set'); return a && [a.getAttribute('href'), a.textContent, a.closest('.acts').contains(${m})]; })()`), ['#settings', 'Settings', true]);
  assert.equal(await p.ev(`[...document.querySelectorAll('#ov-body button')].some((b) => /^(Park all|Resume all)/.test(b.textContent))`), false, 'no Park all, no Resume all');
  await focusK(p, 'machine:park');
  await pressK(p, 'machine:park');
  await p.until('the confirm', `${textK('machine:park')} === 'Park 2 projects?'`);
  assert.equal(await p.ev(focusedK), 'machine:park');
  await p.ev('paintOverview()');
  assert.equal(await p.ev(focusedK), 'machine:park', 'a redraw keeps the keyboard');
  await p.key('Escape');
  await p.until('cancelled', `${textK('machine:park')} === 'Park'`);
  assert.deepEqual([F.asks.get(A), F.asks.get(B)], [[], []], 'nothing asked');
  await pressK(p, 'machine:park');
  await p.until('the confirm', `${textK('machine:park')} === 'Park 2 projects?'`);
  await pressK(p, 'machine:park');
  await until(() => F.asks.get(A).length && F.asks.get(B).length, 'both asked');
  assert.deepEqual([F.asks.get(A), F.asks.get(B)], [[{ mode: 'park', all: true }], [{ mode: 'park', all: true }]]);
  // a new mix: reload, so nothing the hub just set colours it
  F.setList([hello('alpha', A, { fleet: { mode: 'park', workers: 0 }, pulse: { state: 'parked' } }), hello('beta', B)]);
  await p.send('Page.reload');
  await p.until('Mixed', `${m}?.querySelector('.k').textContent === 'Mixed: 1 running, 0 draining, 1 parked'`);
  assert.equal(await p.ev(`${m}.querySelectorAll('[aria-pressed=true]').length`), 0, 'none pressed');
  await p.ev(`${kBtn('machine:run')}.click()`);
  await until(() => F.asks.get(A).length === 2, 'alpha asked to run');
  assert.deepEqual(F.asks.get(A)[1], { mode: 'run', all: false }, 'Run asks the parked one only');
  assert.equal(F.asks.get(B).length, 1, 'not the one running');
  F.setList([hello('alpha', A), hello('beta', B)]);
  // a dashboard that fails: its name, then its error
  await p.send('Page.reload');
  await p.until('running', `${m}?.querySelector('[data-fleet=run]').getAttribute('aria-pressed') === 'true'`);
  F.fail.set(B, 'no way');
  await p.ev(`${kBtn('machine:drain')}.click()`);
  await p.until('the error', `(${FT('fleet:beta')} ?? '').startsWith('beta: no way')`);
});

test("a card's switch: Park confirms, busy, error; pressing the current mode does nothing", CHROME, async (t) => {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A), hello('beta', B)]);
  const p = await hubPage(t, F.url('/'));
  await p.until('the switches', `!!${kBtn('/srv/alpha:park')}`);
  assert.equal(await p.ev(`${cardOf('alpha')}.querySelector('.foot [data-pin=fleet] .fleet-switch[data-scope=row]') !== null`), true, 'the row switch in the foot, pinned');
  await p.ev(`${kBtn('/srv/alpha:run')}.click()`);
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual(F.asks.get(A), [], 'the pressed mode does nothing');
  await focusK(p, '/srv/alpha:park');
  await pressK(p, '/srv/alpha:park');
  await p.until('the confirm', `${textK('/srv/alpha:park')} === 'Confirm park'`);
  await p.ev('paintOverview()');
  assert.equal(await p.ev(focusedK), '/srv/alpha:park');
  F.delay.set(A, 1000);
  await pressK(p, '/srv/alpha:park');
  await p.until('busy', `${cardOf('alpha')}.querySelector('.fleet-switch .msg')?.textContent === 'Parking…'`);
  await until(() => F.asks.get(A).length === 1, 'alpha asked');
  assert.deepEqual(F.asks.get(A), [{ mode: 'park', all: false }]);
  await p.until('done', `!${cardOf('alpha')}.querySelector('.fleet-switch .msg')`);
  F.fail.set(B, 'it broke');
  await p.ev(`${kBtn('/srv/beta:drain')}.click()`);
  await p.until('the error', `${FT('fleet:beta')} === 'beta: it broke'`);
});

test('a machine op: its busy words, the cards disabled while it runs; a confirm with nothing to do clears; a new press clears the error', CHROME, async (t) => {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A), hello('beta', B)]);
  const p = await hubPage(t, F.url('/'));
  await p.until('the machine switch', `!!${kBtn('machine:drain')}`);
  F.delay.set(A, 1500);
  F.delay.set(B, 1500);
  await p.ev(`${kBtn('machine:drain')}.click()`);
  await p.until('busy', `document.querySelector('#ov-body > .ov-head .fleet-switch .msg')?.textContent === 'Draining 2 projects…'`);
  assert.equal(await p.ev(`[...document.querySelectorAll('.ov-card .fleet-switch [data-fleet]')].every((b) => b.disabled)`), true, "the cards' buttons wait for it");
  assert.equal(await p.ev(`[...document.querySelectorAll('.ov-card .fleet-switch .msg')].map((m) => m.textContent).join()`), 'Draining…,Draining…');
  await until(() => F.asks.get(A).length && F.asks.get(B).length, 'both asked');
  await p.until('done', `!document.querySelector('#ov-body .fleet-switch .msg')`);
  F.delay.clear();
  // every project parked: the machine's Park is the mode it is in, and pressing it does nothing (spec: the current mode)
  F.setList([hello('alpha', A, { fleet: { mode: 'park', workers: 0 }, pulse: { state: 'parked' } }), hello('beta', B, { fleet: { mode: 'park', workers: 0 }, pulse: { state: 'parked' } })]);
  await p.send('Page.reload');
  await p.until('parked', `${kBtn('machine:park')}?.getAttribute('aria-pressed') === 'true'`);
  await p.ev(`${kBtn('machine:park')}.click()`);
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(await p.ev(textK('machine:park')), 'Park', 'no confirm for the mode it is in');
  await p.ev(`${kBtn('/srv/alpha:park')}.click()`);
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(await p.ev(textK('/srv/alpha:park')), 'Park', 'nor on a parked card');
  assert.deepEqual([F.asks.get(A).length, F.asks.get(B).length], [1, 1], 'nothing asked');
  // an error, then a new press: the error goes
  F.setList([hello('alpha', A), hello('beta', B)]);
  await p.send('Page.reload');
  await p.until('running', `!!${kBtn('/srv/alpha:drain')} && ${kBtn('/srv/alpha:run')}.getAttribute('aria-pressed') === 'true'`);
  F.fail.set(A, 'it broke');
  await p.ev(`${kBtn('/srv/alpha:drain')}.click()`);
  await p.until('the error', `${FT('fleet:alpha')} === 'alpha: it broke'`);
  await p.ev(`${kBtn('/srv/alpha:park')}.click()`);
  await p.until('the confirm, the error gone', `${textK('/srv/alpha:park')} === 'Confirm park' && ${FT('fleet:alpha')} === undefined`);
});

test('a partly held card: Run asks "Run every goal?" in place, posts on the second press, Escape cancels', CHROME, async (t) => {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A, { fleet: { mode: 'run', workers: 1, goals: { run: 2, drain: 0, park: 9 } } }), hello('beta', B, { fleet: { mode: 'park', workers: 0, goals: { run: 0, drain: 1, park: 3 } }, pulse: { state: 'parked' } })]);
  const p = await hubPage(t, F.url('/'));
  await p.until('the switches', `!!${kBtn('/srv/alpha:run')} && !!${kBtn('/srv/beta:run')}`);
  for (const [name, port] of [['alpha', A], ['beta', B]]) {
    const k = `/srv/${name}:run`;
    await focusK(p, k);
    await pressK(p, k);
    await p.until('the confirm', `${textK(k)} === 'Run every goal?' && ${cardOf(name)}.querySelector('.fleet-switch[data-confirming="1"]') !== null`);
    assert.equal(await p.ev(focusedK), k);
    assert.deepEqual(F.asks.get(port), [], 'nothing asked yet');
    await p.key('Escape');
    await p.until('cancelled', `${textK(k)} === 'Run'`);
    await pressK(p, k);
    await p.until('the confirm', `${textK(k)} === 'Run every goal?'`);
    await pressK(p, k);
    await until(() => F.asks.get(port).length === 1, `${name} asked`);
    assert.deepEqual(F.asks.get(port), [{ mode: 'run', all: false }]);
  }
});

test('a space bar press a redraw splits is pressed again, once: the confirm shows', CHROME, async (t) => {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A, { fleet: { mode: 'run', workers: 1, goals: { run: 2, drain: 0, park: 9 } } }), hello('beta', B)]);
  const p = await hubPage(t, F.url('/'));
  const k = '/srv/alpha:run';
  await p.until('the switch', `!!${kBtn(k)}`);
  await focusK(p, k);
  // the first press split by a redraw, as a post's last draws or the 10 s one can: it did nothing, so it is pressed again
  assert.equal(await pressK(p, k, { between: (n) => (n === 1 ? p.ev('paintOverview()') : null) }), 2, 'pressed twice');
  await p.until('the confirm', `${textK(k)} === 'Run every goal?'`);
  assert.deepEqual(F.asks.get(A), [], 'one press of Run asks first: the confirm was not pressed');
});

// The hub can't post an owner action. Its Overview asks the project's dashboard, in its frame, and
// that page posts to itself: only for its parent, only when that parent is another origin (the hub,
// by frame-ancestors), never in the viewer, never opened on its own.
test('the Overview in Chrome: Park by keyboard on a card, the machine switch\'s Park and Run through each dashboard; nothing but the hub above a dashboard is heard', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-hub-ov-'));
  defer(t, () => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const HUB = PORTS + 60;
  const P = PORTS + 61;
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(P), DEVTEAM_HUB_RETRY_MS: '500', CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  const A = bareProject(base, 'alpha');
  const B = bareProject(base, 'beta');
  for (const r of [A, B]) execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm init'], { cwd: r });
  // the fleet's mode as the project itself says it now (the hub's list is up to 10 s behind)
  const mode = (root) => { const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'hello', '--json', '--no-kit'], { cwd: root, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return json(r.stdout).fleet.mode; };
  const a = startDashboard(A, env);
  defer(t, () => a.stop());
  await until(() => a.out().includes(`127.0.0.1:${P}`), "alpha's dashboard");
  const b = startDashboard(B, env);
  defer(t, () => b.stop());
  await until(async () => { try { const l = (await (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).json()).instances; return l.length === 2 && l.every((x) => x.pulse); } catch { return false; } }, 'both projects listed with a pulse');
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.navigate', { url: `http://127.0.0.1:${HUB}/` });
  const page = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  const card = (name) => `[...document.querySelectorAll('.ov-card')].find((c) => c.querySelector('.ov-name')?.textContent === '${name}')`;
  const park = (name) => `${card(name)}.querySelector('.fleet-switch [data-fleet=park]')`;
  const mbtn = (m) => `document.querySelector('#ov-body > .ov-head .fleet-switch[data-scope=machine] [data-fleet=${m}]')`;
  await page('a card each', `document.querySelectorAll('.ov-card').length === 2 && document.querySelectorAll('.ov-card .fleet-switch').length === 2`);
  assert.equal(await p.ev(`document.querySelector('[role=tab][aria-selected=true]').textContent`), 'Overview', 'the page opens on the Overview');
  assert.equal(await p.ev(`location.hash`), '#overview');
  assert.equal(await p.ev(`document.querySelectorAll('iframe').length`), 0, 'no dashboard is loaded until one is opened or asked');

  // Park, by keyboard: two presses of the space bar on one button, across the redraw between them
  await p.ev(`${park('alpha')}.focus()`);
  const parkK = await p.ev(focusedK);
  assert.ok(parkK, "alpha's Park has the keyboard");
  await pressK(p, parkK);
  await page('the press asking to be confirmed', `document.activeElement?.textContent === 'Confirm park'`);
  assert.equal(mode(A), 'run', 'one press parks nothing');
  await pressK(p, parkK);
  await until(() => mode(A) === 'park', 'alpha parked');
  assert.equal(mode(B), 'run', 'and only alpha');
  // the card says so as soon as alpha's dashboard answers, not a hello later
  await page('the card showing Park pressed', `${card('alpha')}.querySelector('.fleet-switch [data-fleet=park][aria-pressed=true]') !== null && ${card('alpha')}.querySelector('.card-head .pill:not(.shrink)').textContent === 'Parked'`);
  await page('the frame made to ask, gone again', `document.querySelectorAll('iframe').length === 0`);
  const held = spawnSync(process.execPath, [path.join(A, 'docs/devteam/scripts/devteam.mjs'), 'fleet', 'status'], { cwd: A, env, encoding: 'utf8' }).stdout;
  assert.match(held, /parked from the hub's Overview/, 'the reason says where it came from');

  // every project at once, by the machine switch, and back
  await page('the machine switch offering Park', `${mbtn('park')}?.disabled === false`);
  await p.ev(`${mbtn('park')}.click()`);
  await page('the machine asking first', `${mbtn('park')}.textContent === 'Park 1 project?'`);
  assert.equal(mode(B), 'run', 'the machine switch asks first');
  await p.ev(`${mbtn('park')}.click()`);
  await until(() => mode(B) === 'park', 'beta parked');
  await page('the machine switch offering Run', `${mbtn('run')}?.disabled === false && ${mbtn('park')}.getAttribute('aria-pressed') === 'true'`);
  await p.ev(`${mbtn('run')}.click()`);
  await until(() => mode(A) === 'run' && mode(B) === 'run', 'both running again');

  // a project's tab after all that: its dashboard, shown
  await p.ev(`[...document.querySelectorAll('[role=tab]')].find((x) => x.textContent.startsWith('alpha')).click()`);
  await page("alpha's dashboard in its frame", `document.querySelectorAll('iframe:not([hidden])').length === 1 && document.getElementById('overview').hidden`);
  await until(() => p.evIn(`http://127.0.0.1:${P}`, `document.readyState === 'complete' && typeof loadFleet === 'function'`).catch(() => false), "alpha's page running");

  // Who is not heard. Each is given 2 s to park beta, which would take well under one.
  const ask = (nonce) => JSON.stringify({ devteam: 'hub-fleet', mode: 'park', nonce });
  const quiet = async (why) => { await new Promise((r) => setTimeout(r, 2000)); assert.equal(mode(B), 'run', why); };
  // the dashboard's own page, to itself (its parent is itself: any script of its own origin)
  await p.evIn(`http://127.0.0.1:${P}`, `window.postMessage(${ask('aaaaaaaa01')}, '*')`);
  // the viewer under the hub: the same page, but never the hub's to steer
  await p.ev(`(() => { const f = document.createElement('iframe'); f.id = 'viewer'; f.src = 'http://127.0.0.1:${P + 1}/view/artifact/some-page'; document.getElementById('frames').append(f); return new Promise((r) => f.addEventListener('load', r)); })()`);
  // kit-1012: hub.html's wait read index.html's top-level VIEWER, which the dashboard app keeps module-private. The
  // viewer's listeners are bootViewer()'s (views/viewer/stage.ts:365, run once by ViewerClient's effect), so the
  // sign is one of them answering: bootViewerNotes()'s change listener on #av-filter writes devteam.notes.filter
  // (lsSet), which nothing else does. Before the effect the dispatched change writes nothing; the key is removed
  // after each look. showArtifact on window is no sign: it is there before the effect runs.
  const VIEWER_UP = `location.pathname === '/view/artifact/some-page' && document.readyState === 'complete' && (() => { const f = document.getElementById('av-filter'); if (!f) return false; const k = 'devteam.notes.filter'; localStorage.removeItem(k); f.dispatchEvent(new Event('change')); const on = localStorage.getItem(k) !== null; localStorage.removeItem(k); return on; })()`;
  await until(() => p.evIn(`http://127.0.0.1:${P + 1}`, VIEWER_UP).catch(() => false), "beta's viewer running");
  await p.ev(`document.getElementById('viewer').contentWindow.postMessage(${ask('aaaaaaaa02')}, '*')`);
  await quiet('the viewer does not listen');
  // another page on this machine can't hold a dashboard at all, so it has no frame to ask
  const other = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><iframe id="d" src="http://127.0.0.1:${P + 1}/"></iframe><script>const f = document.getElementById('d'); f.addEventListener('load', () => { window.loaded = true; }); setInterval(() => f.contentWindow.postMessage(${ask('aaaaaaaa03')}, '*'), 200);</script>`); });
  await new Promise((r) => other.listen(PORTS + 90, '127.0.0.1', r));
  defer(t, () => other.close());
  const q = await chrome.newPage();
  defer(t, () => q.close());
  // kit-1012: beta's dashboard refuses the other page by frame-ancestors, as this step means it to; that refusal is
  // taken, and only it, and must be seen before the step ends
  const refusedHere = [];
  q.spare((v) => v.directive === 'frame-ancestors' && v.blocked.startsWith(`http://127.0.0.1:${P + 1}`) && refusedHere.push(v) > 0);
  await q.send('Page.enable');
  await q.send('Runtime.enable');
  await q.send('Page.navigate', { url: `http://127.0.0.1:${PORTS + 90}/` });
  await until(() => q.ev(`document.getElementById('d') !== null`).catch(() => false), 'the other page');
  await quiet('a page that is not the hub frames no dashboard');
  assert.ok(refusedHere.length > 0, "beta's dashboard refused the other page by frame-ancestors");
  // and a dashboard in a tab of its own hears nobody: it has no parent
  await q.send('Page.navigate', { url: `http://127.0.0.1:${P + 1}/` });
  await until(() => q.ev(`location.port === '${P + 1}' && document.readyState === 'complete' && typeof loadFleet === 'function'`).catch(() => false), "beta's dashboard on its own");
  await q.ev(`window.postMessage(${ask('aaaaaaaa04')}, '*')`);
  await quiet('a dashboard opened on its own hears nobody');
  // the hub itself still is: the same ask from the page above beta's dashboard parks it
  // kit-1012: the other page's tab came to the front, and a background tab runs no animation frame, on which a
  // dashboard's export boots: the hub's tab comes back to the front first
  await p.send('Page.bringToFront');
  await p.ev(`[...document.querySelectorAll('[role=tab]')].find((x) => x.textContent.startsWith('beta')).click()`);
  await until(() => p.evIn(`http://127.0.0.1:${P + 1}`, `location.pathname === '/' && document.readyState === 'complete' && typeof loadFleet === 'function'`).catch(() => false), "beta's dashboard under the hub");
  // kit-1826: loadFleet is there once the page's script loads, but the page listens only once it has booted, and an ask
  // sent before that is lost. So it is asked as the hub asks (fleetAsk): the same nonce again until it answers. The
  // 60 s is a bound, not a wait: past it the step says what is missing, inside the case's own limit
  const beta = `[...document.querySelectorAll('iframe')].find((f) => f.title === 'beta').contentWindow`;
  await p.ev(`window.addEventListener('message', (e) => { if (e.source === ${beta} && e.data?.devteam === 'hub-fleet-done' && e.data.nonce === 'aaaaaaaa05') window.__answer = e.data; })`);
  const by = Date.now() + 60000;
  const answer = await until(async () => {
    await p.ev(`${beta}.postMessage(${ask('aaaaaaaa05')}, 'http://127.0.0.1:${P + 1}')`);
    const got = await p.ev('window.__answer ?? null');
    assert.ok(got || Date.now() < by, "beta's dashboard answered no ask of its parent, the hub, for 60 s");
    return got;
  }, "beta's dashboard answering its parent, the hub");
  assert.equal(answer.ok, true, `beta's dashboard took the ask: ${JSON.stringify(answer)}`);
  assert.equal(mode(B), 'park', 'beta parked by its parent, the hub');
});
