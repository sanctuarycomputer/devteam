// A side peek's address (kit-268, dashboard-shell@2 §6-§8 and the dashboard half of §10): the page head keeps the
// page under a peek and the peek as p; a pasted copy opens the same page and peek; old peek heads are rewritten
// to it. Headless Chrome against a real dashboard on a project of its own. The hub's half (hub-route, hub-base) is
// test/dashboard-hub-route.test.mjs, so each file stays well inside CI's per-file limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const RATE = ['--stake', '1', '--urgency', '1'];
const HUB_PORT = PORTS + 2;
const enc = encodeURIComponent;
// a wait of 20 s at most (lib/kit's until waits 120 s): a missing step fails while the file is inside CI's 300 s limit
async function until(f, what = 'the condition', ms = 20000) {
  const end = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) assert.fail(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 100)); }
}

// One project with a record of each peek kind the tests open, its dashboard, and a Chrome tab. Records: a goal
// with a feature (a story, its release) and a ticket on it (a card on Progress), an answered question, a message,
// a governance-free file on main, and an artifact (for the viewer's own tab).
async function linkFixture(t, name) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `devteam-links-${name}-`));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(HUB_PORT), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  // the hub's port is the hub fake's (the dashboard's frame-ancestors names it): the dashboard starts no hub there
  env.DEVTEAM_IMAGE_HUB = String(HUB_PORT);
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, name);
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const art = path.join(root, 'docs/devteam/project/artifacts/link-mock');
  fs.mkdirSync(art, { recursive: true });
  fs.writeFileSync(path.join(art, 'artifact.json'), JSON.stringify({ v: 1, title: 'Link mock', summary: 'A page to view', by: 'supervisor', for: [] }));
  fs.writeFileSync(path.join(art, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Link mock</title></head><body><p>the mock</p></body></html>\n');
  fs.mkdirSync(path.join(root, 'docs/notes'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs/notes/plan.md'), '# The plan\n\nA file to peek at.\n');
  fs.writeFileSync(path.join(root, 'docs/notes/a&b%.md'), '# A and B\n\nA file whose path needs escaping.\n');
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'add', '-A'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'the project'], { cwd: root });
  const ids = { feature: 'pay', story: 'PAY-S1', release: 'v0.2.0', ticket: 'pay-01-card', file: 'docs/notes/plan.md', artifact: 'link-mock' };
  const goalFrom = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']).split('\n')[0].trim();
  ids.goal = dt(['goal', 'add', '--title', 'Launch checkout', '--outcome', 'admins pay alone', '--from', goalFrom]);
  dt(['feature', 'add', 'pay', '--json', JSON.stringify({ title: 'Pay', goals: [ids.goal], stories: [{ id: ids.story, text: 'admin adds a card', release: ids.release }] })]);
  dt(['ticket', 'add', ids.ticket, '--json', JSON.stringify({ title: 'card capture', feature: 'pay', component: 'pay', kind: 'build', size: 'S', risk: 'normal', serves: [ids.story], depends_on: [], touches: ['pay/**'], done_when: ['the card check passes in CI'] })]);
  ids.q = dt(['ask', '--question', 'Ship it?', '--ticket', ids.ticket, '--choices', '[{"label":"Yes"},{"label":"No"}]', ...RATE]);
  dt(['answer', ids.q, 'Yes'], null);
  ids.qOpen = dt(['ask', '--question', 'Which way?', '--ticket', ids.ticket, '--choices', '[{"label":"Left"},{"label":"Right"}]', ...RATE]);
  ids.thread = dt(['send', ids.ticket, 'take the card form first', '--kind', 'info']);
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const origin = `http://127.0.0.1:${port}`;
  const evNav = (expr) => p.ev(expr).catch((e) => { if (/navigated or closed|Cannot find context|context was destroyed|Execution context/i.test(e.message)) return false; throw e; });
  const soon = (expr, what, ms) => until(() => evNav(expr), what, ms);
  const DRAWN = "location.protocol === 'http:' && document.readyState === 'complete' && !!document.querySelector('main') && !document.querySelector('main.waiting')";
  // a fresh visit (a new document, its history afresh): its first route is a cold one. before: script run before
  // the page's own, on every document of the visit (a store seeded, a listener). Gives history.length as the visit
  // arrived (about:blank's, plus the visit's own entry): a cold rewrite in place adds nothing to it
  const load = async (hash, { before = null, at = origin } = {}) => {
    await p.send('Page.resetNavigationHistory');
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    const blank = await p.ev('history.length');
    let script = null;
    if (before) script = (await p.send('Page.addScriptToEvaluateOnNewDocument', { source: before })).identifier;
    await p.send('Page.navigate', { url: `${at}/${hash}` });
    await soon(DRAWN, `${hash} drawn`);
    if (script) await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
    return blank + 1;
  };
  return { p, port, origin, root, ids, dt, soon, load, evNav, later };
}

// the page shown, alone
const SHOWN = "[...document.querySelectorAll('main > section[data-page]')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.dataset.page).join()";
// a peek of that kind open and at rest
const PEEK = (kind) => `(!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open') && DRAWER.kind === ${JSON.stringify(kind)} && getComputedStyle(document.getElementById('drawer')).transform === 'none' && !document.getElementById('drawer').getAnimations().some((a) => a.transitionProperty === 'transform'))`;
const NO_PEEK = "(document.getElementById('drawer').hidden && !document.body.classList.contains('peek-open'))";
const THREADS_OPEN = "document.body.classList.contains('threads-open')";
const at = (hash) => `location.hash === ${JSON.stringify(hash)}`;
const stamped = "typeof history.state?.page === 'string'";
// a link on the page shown, clicked as the owner would (a hash assigned by a click on an <a>)
const linkOn = async (p, page, href) => {
  await p.ev(`(() => { document.querySelector('#t-link')?.remove(); const a = document.createElement('a'); a.id = 't-link'; a.href = ${JSON.stringify(href)}; a.textContent = 'a link'; document.querySelector(${JSON.stringify(`#${page}`)}).prepend(a); })()`);
  await p.click('#t-link');
};
const closePeek = (p) => p.ev("document.getElementById('drawer-close').click()");
// The open peek has its record and nothing left in flight that draws its body again: its record's fetch, a lineage
// diagram, the schema's notes. Before then PEEK can hold over the placeholder a fetch is drawing, and the
// fetch's answer replaces #drawer-body whole, so a link put there can be gone under the press (kit-1242). It holds
// because the dashboard clears each flight set in the same synchronous step that redraws; a dashboard that defers
// that redraw reopens this race
const SETTLED = '(PEEKS.has(peekKey(DRAWER.kind, DRAWER.id, DRAWER.q || {})) && PEEK_FLIGHT.size === 0 && LINEAGE_FLIGHT.size === 0 && SCHEMA_DOCS !== null)';
// a link inside the open peek, as its feature row is one, pressed once the peek has settled; the click (its press and
// its release both on one element) must land on it
const linkInPeek = async (p, soon, href) => {
  await soon(SETTLED, 'the peek settled, its record drawn');
  await p.ev(`(() => { const a = document.createElement('a'); a.id = 't-in'; a.href = ${JSON.stringify(href)}; a.textContent = 'f'; document.getElementById('drawer-body').prepend(a); window.tPressed = null; addEventListener('click', (e) => { window.tPressed = e.target.id || e.target.tagName; }, { capture: true, once: true }); })()`);
  await p.click('#t-in');
  assert.equal(await p.ev('window.tPressed'), 't-in', 'the click landed on the link, not on a peek drawn again under it');
};
// Run before the page's own: the record's answer is held once it has come (tHeld), until the pointer moves onto
// #t-in or 3 s pass, then drawn within that move, the moment between a click's aim and its press that CI lost
const HELD = "(() => { const f = window.fetch; let go; const gate = new Promise((r) => { go = r; }); addEventListener('mousemove', (e) => { if (e.target.id === 't-in') go(); }, true); window.fetch = (u, o) => { if (!String(u).startsWith('/api/peek')) return f(u, o); const res = f(u, o).then(async (r) => { const j = await r.json(); window.tHeld = true; setTimeout(go, 3000); return { ok: r.ok, status: r.status, json: () => Promise.resolve(j) }; }); return gate.then(() => res); }; })()";
// Run before the page's own: the page's reads of the threads are held once they have come, until the pointer moves onto
// #t-link or a second after the panel's × is pressed. The first one runs the Threads route again, which stores the panel
// as it then is, closed: landing between a key the test seeds and the link it follows, it wipes that key (run 50452223340)
const LATE_THREADS = "(() => { const f = window.fetch; let go; const gate = new Promise((r) => { go = r; }); addEventListener('mousemove', (e) => { if (e.target.id === 't-link') go(); }, true); addEventListener('click', (e) => { if (e.target.closest?.('#th-close')) setTimeout(go, 1000); }, true); window.fetch = (u, o) => { if (!String(u).startsWith('/api/threads')) return f(u, o); const res = f(u, o).then(async (r) => { const j = await r.json(); return { ok: r.ok, status: r.status, json: () => Promise.resolve(j) }; }); return gate.then(() => res); }; })();";

test('a peek on Progress: its address keeps the page, a fresh page opens it, and closing it leaves the page', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { p, ids, soon, load } = await linkFixture(t, 'progress');
  const G = ids.goal, T = ids.ticket;
  const head = `#progress?goal=${G}&p=${enc(`ticket/${T}`)}`;
  await load(`#progress?goal=${G}`);
  // Progress draws no ticket card of its own: a ticket link on it, clicked, as a card's click assigns the same head
  await soon(`${SHOWN} === 'progress' && ${stamped}`, 'Progress');
  await linkOn(p, 'progress', `#ticket/${enc(T)}`);
  await soon(`${at(head)} && ${PEEK('ticket')} && ${SHOWN} === 'progress'`, `the click: ${head}, the peek over Progress`);
  // a fresh page at that address: Progress, filtered to the goal, the peek over it
  await load(head);
  await soon(`${at(head)} && ${PEEK('ticket')} && DRAWER.id === ${JSON.stringify(T)} && ${SHOWN} === 'progress' && filtersNow('progress').goal === ${JSON.stringify(G)}`, 'cold: Progress filtered to the goal, the ticket peek open');
  await closePeek(p);
  await soon(`${at(`#progress?goal=${G}`)} && ${NO_PEEK} && ${SHOWN} === 'progress'`, 'closed: Progress with its goal');
});

test('a cold p head out of order, or with Threads opened under its peek, closes onto its page without p', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { p, ids, soon, load } = await linkFixture(t, 'stamp');
  const G = ids.goal, T = ids.ticket, pk = `p=${enc(`ticket/${T}`)}`;
  await t.test('out of order: made canonical in place, and × lands on the page with its goal', async () => {
    await load(`#board?${pk}&goal=${G}`);
    await soon(`${at(`#board?goal=${G}&${pk}`)} && ${PEEK('ticket')}`, 'canonical, the peek open');
    assert.equal(await p.ev("history.state.page.includes('p=')"), false, "the stamp's page holds no p");
    await closePeek(p);
    await soon(`${at(`#board?goal=${G}`)} && ${NO_PEEK} && ${SHOWN} === 'board'`, 'closed onto Board with its goal');
  });
  await t.test('Threads opened under a cold peek: × lands on the page with the panel', async () => {
    await load(`#board?${pk}`);
    await soon(`${at(`#board?${pk}`)} && ${PEEK('ticket')}`, 'the peek open');
    const n = await p.ev('history.length');
    await p.ev("thGo({ th: 'open' })");
    await soon(`${at(`#board?th=open&${pk}`)} && ${THREADS_OPEN}`, 'the panel under the peek, p kept');
    assert.equal(await p.ev('history.length'), n, 'no entry added');
    assert.equal(await p.ev('history.state.page'), '#board?th=open', "the stamp's page: the page with the panel, no p");
    await closePeek(p);
    await soon(`${at('#board?th=open')} && ${NO_PEEK} && ${THREADS_OPEN}`, 'closed onto Board with the panel');
  });
});

test('remembered filters and the Threads panel fill in only what a head leaves unsaid', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { p, ids, soon, load } = await linkFixture(t, 'remember');
  const G = ids.goal, T = ids.ticket;
  // the store as a visit before left it: Board's goal, the panel open on Threads
  const before = `try { localStorage.setItem('devteam.board.filters', JSON.stringify({ goal: ${JSON.stringify(G)} })); localStorage.setItem('devteam.threads.open', JSON.stringify({ th: 'open' })); } catch {}`;
  const goalOn = (page) => `filtersNow(${JSON.stringify(page)}).goal === ${JSON.stringify(G)}`;
  const noGoal = (page) => `filtersNow(${JSON.stringify(page)}).goal === undefined`;
  await t.test('a cold #board applies both', async () => {
    await load('#board', { before });
    await soon(`${goalOn('board')} && ${THREADS_OPEN} && location.hash.includes(${JSON.stringify(`goal=${G}`)}) && location.hash.includes('th=open')`, 'the goal and the panel');
  });
  await t.test('a new tab of #goals restores the panel', async () => {
    await load('#goals', { before });
    await soon(`${THREADS_OPEN} && ${at('#goals?th=open')}`, 'the panel on Goals');
  });
  await t.test('a nav click on Board from another page applies the goal', async () => {
    await load('#goals', { before });
    await p.ev("localStorage.setItem('devteam.board.filters', JSON.stringify({ goal: " + JSON.stringify(G) + ' }))');
    await p.click('.side nav.nav a[href="#board"]');
    await soon(`${SHOWN} === 'board' && ${goalOn('board')}`, 'Board with the remembered goal');
  });
  await t.test('an in-page link to #loop/orient restores the panel', async () => {
    await load('#goals', { before: `${before} ${LATE_THREADS}` });
    await soon(THREADS_OPEN, 'the panel restored on Goals');
    await p.ev("document.getElementById('th-close').click()");
    // closed, and the closing stored: the page stores it only once it has read the threads, and a store seeded before
    // then is wiped by that read (kit-1945)
    await soon(`!${THREADS_OPEN} && localStorage.getItem('devteam.threads.open') === null`, 'the panel closed, and stored as closed');
    await p.ev("localStorage.setItem('devteam.threads.open', JSON.stringify({ th: 'open' }))");
    await linkOn(p, 'goals', '#loop/orient');
    await soon(`${SHOWN} === 'loop' && ${THREADS_OPEN} && ${at('#loop/orient?th=open')}`, 'the panel on the Loop');
  });
  await t.test('a cold peek link, canonical or old, shows no remembered goal and Threads closed', async () => {
    for (const h of [`#board?p=${enc(`ticket/${T}`)}`, `#ticket/${T}`]) {
      await load(h, { before });
      await soon(`${PEEK('ticket')} && ${SHOWN} === 'board' && ${at(`#board?p=${enc(`ticket/${T}`)}`)}`, `${h}: the peek over Board`);
      await p.ev('new Promise((r) => setTimeout(r, 600))');
      assert.equal(await p.ev(`${noGoal('board')} && !${THREADS_OPEN} && ${at(`#board?p=${enc(`ticket/${T}`)}`)}`), true, `${h}: no goal, no panel, the head as the link says`);
    }
  });
  await t.test('a cold pinned head with every key empty: unfiltered, Threads closed, the head unchanged', async () => {
    const h = '#board?goal=&feat=&repo=&att=&th=';
    await load(h, { before });
    await soon(`${SHOWN} === 'board'`, 'Board');
    await p.ev('new Promise((r) => setTimeout(r, 600))');
    assert.equal(await p.ev(`${noGoal('board')} && !${THREADS_OPEN} && ${at(h)}`), true, 'no goal, no panel, the head as written');
  });
  await t.test('a cold #board?att=1 applies no remembered goal and restores the panel', async () => {
    await load('#board?att=1', { before });
    await soon(`${SHOWN} === 'board' && ${THREADS_OPEN} && ${at('#board?att=1&th=open')}`, 'the panel, att kept');
    assert.equal(await p.ev(noGoal('board')), true, 'no remembered goal');
  });
  // each half of the panel's guards (task-3 F1): a turn link (u) names the panel as a peek link does; an empty t is a value
  await t.test('a cold head with u restores no remembered panel', async () => {
    const h = '#board?u=u-x';
    await load(h, { before });
    await soon(`${SHOWN} === 'board'`, 'Board');
    await p.ev('new Promise((r) => setTimeout(r, 600))');
    assert.equal(await p.ev(`!${THREADS_OPEN} && !location.hash.includes('th=')`), true, 'Threads closed, no th written');
  });
  await t.test('an empty t= stays in the head', async () => {
    // (on Goals, which remembers no filter: the remembered goal would fill a bare Board head)
    const h = '#goals?th=open&t=';
    await load(h, { before });
    await soon(`${SHOWN} === 'goals' && ${THREADS_OPEN}`, 'Goals with the panel');
    await p.ev('new Promise((r) => setTimeout(r, 600))');
    assert.equal(await p.ev('location.hash'), h, 't= kept as written');
    assert.equal(await p.ev('TL.open'), null, 'no thread open');
  });
});

test('every old peek head opens its peek and is rewritten to its canonical head', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { p, ids, soon, load } = await linkFixture(t, 'legacy');
  await load('#board');
  // every SHELL_ROUTES.peeks kind with a record in this fixture, but the viewers (kit-273): the records it makes
  // and the rows every project has (a wave of its ticket, the built-in jobs, the trust classes, its artifact's Library
  // item). A question, open or answered, is a peek like any other (kit-766's answer peek). The fixture's data must
  // hold each, so a kind the fixture stops having fails here rather than going untested
  const peeks = JSON.parse(await p.ev('JSON.stringify(SHELL_ROUTES.peeks)'));
  // (a fourth item stands for an id the kit makes in the subtests' names, so each has one name on every run: kit-1945)
  const REC = [['ticket', ids.ticket, 'board'], ['goal', ids.goal, 'goals', '<goal>'], ['feature', ids.feature, 'board'], ['story', ids.story, 'board'], ['release', ids.release, 'board'],
    ['wave', '1', 'board'], ['q', ids.q, 'overview', '<answered>'], ['q', ids.qOpen, 'overview', '<open>'], ['thread', ids.thread, 'board', '<message>'], ['file', ids.file, 'library'], ['file', 'docs/notes/a&b%.md', 'library'],
    ['lib', `artifact:${ids.artifact}`, 'library'], ['builtin', 'retro', 'goals'], ['class', 'new-feature', 'trust']];
  for (const [k] of REC) assert.ok(peeks.includes(k), `${k} is a peek`);
  assert.deepEqual(peeks.filter((k) => !REC.some(([r]) => r === k)).sort(), ['act', 'artifact', 'decision', 'learning', 'lesson', 'milestone', 'observation', 'planner', 'preview', 'problem', 'recurring', 'retro', 'sensor', 'signal', 'chore'].sort(), 'the kinds left out are the viewers and those this fixture has no record of');
  // once one kind fails, the rest are skipped: a router that broke every kind fails in seconds, inside CI's limit
  let broken = null;
  const each = (name, fn) => t.test(name, async (st) => { if (broken) return st.skip(`after ${broken}`); try { await fn(); } catch (e) { broken = name; throw e; } });
  for (const [k, id, home, label] of REC) {
    const old = k === 'file' ? `file?path=${enc(id)}` : `${k}/${enc(id)}`;
    const named = label ? `${k}/${label}` : old;
    await each(`#${named}, cold: #${home}?p=…, in place`, async () => {
      const len = await load(`#${old}`);
      const want = `#${home}?p=${enc(old)}`;
      await soon(`${at(want)} && ${PEEK(k)} && (${JSON.stringify(k)} !== 'file' || DRAWER.id === ${JSON.stringify(id)}) && ${SHOWN} === ${JSON.stringify(home)} && ${stamped}`, `${want}, the ${k} peek over ${home}`, 10000);
      assert.equal(await p.ev('history.length'), len, 'replaced in place: no entry added');
    });
    await each(`<a href="#${named}"> on Board: #board?…&p=…, one new entry`, async () => {
      await load('#board?att=1');
      await soon(`${SHOWN} === 'board' && ${stamped}`, 'Board');
      const page = await p.ev('location.hash');
      const n = await p.ev('history.length');
      await linkOn(p, 'board', `#${old}`);
      const want = `${page}&p=${enc(old)}`;
      await soon(`${at(want)} && ${PEEK(k)} && (${JSON.stringify(k)} !== 'file' || DRAWER.id === ${JSON.stringify(id)}) && ${SHOWN} === 'board'`, `${want}, the ${k} peek over Board`, 10000);
      assert.equal(await p.ev('history.length'), n + 1, 'one new entry');
    });
  }
});

test('history: a peek in a peek, Back, and a permalink to another page', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { p, ids, soon, load } = await linkFixture(t, 'history');
  const G = ids.goal, T = ids.ticket;
  const tk = `#board?p=${enc(`ticket/${T}`)}`, ft = `#board?p=${enc(`feature/${ids.feature}`)}`;
  await t.test('a peek opened from a peek replaces p; Back returns to the first peek, then to the page', async () => {
    await load('#board');
    await soon(`${SHOWN} === 'board' && ${stamped}`, 'Board');
    await linkOn(p, 'board', `#ticket/${enc(T)}`);
    await soon(`${at(tk)} && ${PEEK('ticket')}`, 'the ticket peek');
    await linkInPeek(p, soon, `#feature/${ids.feature}`);
    await soon(`${at(ft)} && ${PEEK('feature')}`, 'the feature peek, p replaced');
    await p.ev('history.back()');
    await soon(`${at(tk)} && ${PEEK('ticket')}`, 'Back: the ticket peek');
    await p.ev('history.back()');
    await soon(`${at('#board')} && ${NO_PEEK} && ${SHOWN} === 'board'`, 'Back: the page');
  });
  await t.test('a canonical link to another page, clicked on Board, opens that page; closing it leaves that page', async () => {
    await load('#board');
    await soon(`${SHOWN} === 'board' && ${stamped}`, 'Board');
    const h = `#progress?goal=${G}&p=${enc(`ticket/${T}`)}`;
    await linkOn(p, 'board', h);
    await soon(`${at(h)} && ${PEEK('ticket')} && ${SHOWN} === 'progress'`, 'the peek over Progress');
    await closePeek(p);
    await soon(`${at(`#progress?goal=${G}`)} && ${NO_PEEK} && ${SHOWN} === 'progress'`, 'closed onto Progress with its goal, not Board');
  });
  await t.test('a peek opened inside a cold-loaded peek closes in place to the page, never past it', async () => {
    const len = await load(tk);
    await soon(`${at(tk)} && ${PEEK('ticket')}`, 'the cold ticket peek');
    await linkInPeek(p, soon, `#feature/${ids.feature}`);
    await soon(`${at(ft)} && ${PEEK('feature')}`, 'the feature peek over the cold one');
    assert.deepEqual(await p.ev('JSON.stringify(history.state)').then(JSON.parse), { page: '#board', depth: 2, openedHere: false }, 'stamped over the page, not opened here');
    await closePeek(p);
    await soon(`${at('#board')} && ${NO_PEEK} && ${SHOWN} === 'board'`, 'closed in place onto Board');
    assert.equal(await p.ev('history.length'), len + 1, 'in place: the feature entry replaced, nothing gone back past');
  });
  await t.test("a link in a cold peek is pressed once its record is drawn, never on the placeholder the record replaces", async () => {
    await load(tk, { before: HELD });
    await soon(`${at(tk)} && ${PEEK('ticket')} && window.tHeld === true`, 'the cold ticket peek, its record come and held');
    await linkInPeek(p, soon, `#feature/${ids.feature}`);
    await soon(`${at(ft)} && ${PEEK('feature')}`, 'the feature peek over the cold one');
  });
  await t.test('Back and Forward onto a cold p entry reopen its peek over its page', async () => {
    await load(`#progress?goal=${G}&p=${enc(`ticket/${T}`)}`);
    await soon(`${PEEK('ticket')} && ${SHOWN} === 'progress'`, 'the cold peek over Progress');
    // a new entry, as a link to another page makes one (a click on the nav would land on the peek's scrim and close it)
    await p.ev("location.hash = '#goals'");
    await soon(`${SHOWN} === 'goals' && ${NO_PEEK}`, 'Goals, the peek gone');
    await p.ev('history.back()');
    await soon(`${at(`#progress?goal=${G}&p=${enc(`ticket/${T}`)}`)} && ${PEEK('ticket')} && ${SHOWN} === 'progress'`, 'Back: the peek over Progress');
    await p.ev('history.forward()');
    await soon(`${SHOWN} === 'goals' && ${NO_PEEK}`, 'Forward: Goals');
    await p.ev('history.back()');
    await soon(`${PEEK('ticket')} && ${SHOWN} === 'progress'`, 'Back again: the peek');
    await closePeek(p);
    await soon(`${at(`#progress?goal=${G}`)} && ${NO_PEEK} && ${SHOWN} === 'progress'`, 'closed onto Progress with its goal');
  });
  await t.test('a p naming no record opens its peek over the page, head unchanged', async () => {
    // a stale link: the peek opens with its "not in the log" row, over the page the head names
    const h = `#board?p=${enc('ticket/no-such-ticket')}`;
    await load(h);
    await soon(`${PEEK('ticket')} && ${SHOWN} === 'board' && document.getElementById('drawer-body').textContent.includes('not in the log')`, 'the ticket peek over Board, not in the log');
    assert.equal(await p.ev('location.hash'), h, 'the head as written');
  });
  await t.test('an i with no Inbox card becomes its peek, and the peek opens', async () => {
    // an answered question's view named by i: the Inbox has no card for it, so the head names its peek instead
    await load(`#overview?th=inbox&i=${enc(ids.q)}`);
    const qp = `p=${enc(`q/${ids.q}`)}`;
    await soon(`location.hash.includes(${JSON.stringify(qp)}) && !new URLSearchParams(location.hash.split('?')[1] || '').has('i') && ${PEEK('q')} && DRAWER.id === ${JSON.stringify(ids.q)}`, 'the q peek open');
  });
  await t.test('a page tab changed under a cold peek keeps p and adds no entry; × lands on the new tab', async () => {
    const gp = `p=${enc(`goal/${G}`)}`;
    await load(`#goals?${gp}`);
    await soon(`${at(`#goals?${gp}`)} && ${PEEK('goal')}`, 'the goal peek');
    const n = await p.ev('history.length');
    // as the Goals tab bar calls it (the bar sits under the peek's scrim)
    await p.ev("pageTabGo('goals', 'gt', 'met', 'active')");
    assert.equal(await p.ev(`${at(`#goals/met?${gp}`)} && history.length === ${n} && history.state.page === '#goals/met' && ${PEEK('goal')}`), true, 'p kept, no entry');
    await closePeek(p);
    await soon(`${at('#goals/met')} && ${NO_PEEK} && ${SHOWN} === 'goals'`, 'closed onto Goals on its new tab');
  });
});

// Done-when 7: no test asserts the address is an old peek head any more (the viewers' heads are kit-273's), and
// each file that did still opens one.
const KINDS = 'ticket|goal|feature|story|release|wave|milestone|act|decision|retro|lesson|problem|thread|planner|q|file|sensor|observation|signal|learning|lib|class|recurring|builtin';
const LEGACY = new RegExp(`['"\`]#(?:(?:${KINDS})/|file\\?)`);
const READS = /(location\.hash|\.hash\b|hash\))\s*(===|!==|\.startsWith\(|,)|assert\.(equal|deepEqual|strictEqual)\([^;]*hash|peekOver\(/;
const ASSERTED = ['test/artifact-viewer-close.history.test.mjs', 'test/dashboard-board-progress.test.mjs', 'test/dashboard-inbox-panel.test.mjs', 'test/dashboard-library.viewer.test.mjs', 'test/dashboard-loop.test.mjs', 'test/dashboard-overview-goals.peek.test.mjs', 'test/dashboard-pages.history.test.mjs', 'test/dashboard-peek.actions.test.mjs', 'test/dashboard-peek.rows.test.mjs', 'test/dashboard-peek.correct.test.mjs', 'test/dashboard-peek.calls.test.mjs', 'test/dashboard-peek.inventory.test.mjs', 'test/dashboard-peek.kinds.test.mjs', 'test/dashboard-question-peek.test.mjs', 'test/dashboard-tab-bars.test.mjs', 'test/dashboard-threads-sidebar.test.mjs', 'test/dashboard.loop-goals.test.mjs', 'test/recurring-dashboard.test.mjs', 'test/recurring-jobs-page.test.mjs'];
test('no test asserts an old peek head as the address; each file that did still opens one', () => {
  const files = fs.readdirSync(here).filter((f) => /^(dashboard[-.].*|artifact-viewer-close\.history|recurring-.*)\.test\.mjs$/.test(f) && f !== 'dashboard-shell.test.mjs' && f !== 'dashboard-permalinks.test.mjs' && f !== 'dashboard-hub-route.test.mjs');
  const left = [];
  for (const f of files) cliRead(fs.readFileSync, fs, path.join(here, f), 'utf8').split('\n').forEach((l, i) => { if (LEGACY.test(l) && READS.test(l) && !/location\.hash\s*=\s*['"`]/.test(l)) left.push(`test/${f}:${i + 1}`); });
  assert.deepEqual(left, [], 'an old peek head asserted as the address');
  for (const f of ASSERTED) {
    const s = cliRead(fs.readFileSync, fs, path.join(here, '..', f), 'utf8');
    assert.ok(/legacy head/.test(s) && LEGACY.test(s), `${f} keeps a case that opens an old peek head (marked "legacy head")`);
  }
});
