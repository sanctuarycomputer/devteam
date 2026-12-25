// The shared fixture of test/permalinks-e2e*.test.mjs (kit-272): a real laptop hub framing two fixture projects, and
// fresh browser contexts to open copied links in. Each test file is a process of its own and builds one.
//
// The hub is no fake: alpha's dashboard, the first to start on the test's port block, starts it on DEVTEAM_HUB_PORT
// (PORTS) as a laptop's first dashboard does, and it frames alpha (PORTS + 1) and beta (PORTS + 2), each on its own
// 127.0.0.1 origin. alpha has records that make 11 of the 14 pages show ids (the spec's "alpha's records"): two
// goals, the feature pay (story PAY-S1, release v0.2.0) with tickets pay-01-card and pay-02-receipt, an open question
// q1 on the goal linking the artifact link-mock at main, a review question, an answered question, a lesson for the
// owner, thread S (its second turn names pay-01-card, q1 and the goal, so its text carries #ticket/, #q/ and #goal/
// links) and thread G on the goal, a problem, a decision and an act, a release-scope question answered with
// --autonomy 3 (Trust's level move), a retro, a sensor, a note, and link-mock committed twice (index.html and b.html,
// each page's link to the other at its top left). beta is bare.
//
// A fresh context (fresh()) is a browser context of its own, made through the browser's CDP endpoint (a page's session
// may not make one): it shares no storage, cookies, cache or history with any other. Its clipboard is stubbed into
// window.__copied, and with storage given, alpha's localStorage holds those keys before alpha's first script runs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PORTS, bareProject, startDashboard } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { cliRead } from './cli-source.mjs';

export const J = JSON.stringify;
export const enc = encodeURIComponent;
// every wait in a check is 20 s at most, and each setup step has its own bound (195 s if every one ran to its limit,
// past alpha's records): a missing step fails, named, while the file is well inside CI's 300 s limit
export const WAIT_MS = 20000;
const CMD_MS = 60000;
// a setup step that can't hang: past ms it fails, naming itself
const step = (what, ms, p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what}: no end in ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t)); };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

// the clipboard every context has, in every frame: what is written goes to window.__copied
const CLIPBOARD = "Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (s) => { (window.__copied ||= []).push(s); return Promise.resolve(); } } });";
// the dashboard's data and threads are in
export const LOADED = "typeof DATA !== 'undefined' && !!DATA && typeof TL !== 'undefined' && TL.have > 0 && document.readyState === 'complete'";

// f's value once truthy, polled every 100 ms for up to ms; past it, fails naming what (and f's last error)
export async function soon(f, what, ms = WAIT_MS) {
  const end = Date.now() + ms;
  let last = null;
  for (;;) {
    try { const v = await f(); if (v) return v; } catch (e) { last = e; }
    if (Date.now() > end) assert.fail(`timed out: ${what}${last ? ` (${last.message})` : ''}`);
    await nap(100);
  }
}

// A CDP client on one socket: send, ev (the target's top page), evIn (the newest frame of an origin), clickAt (a press
// at a point of the top page's viewport), close.
function client(url) {
  return new Promise((ok, no) => {
    const ws = new WebSocket(url);
    let n = 0;
    const waits = new Map();
    const worlds = new Map();
    ws.onmessage = (m) => {
      const o = JSON.parse(m.data);
      if (o.method === 'Runtime.executionContextCreated' && o.params.context.auxData?.isDefault) worlds.set(o.params.context.id, o.params.context.origin);
      else if (o.method === 'Runtime.executionContextDestroyed') worlds.delete(o.params.executionContextId);
      else if (o.method === 'Runtime.executionContextsCleared') worlds.clear();
      const w = waits.get(o.id);
      if (!w) return;
      waits.delete(o.id);
      clearTimeout(w.t);
      if (o.error) w.no(new Error(`${w.m}: ${o.error.message}`)); else w.ok(o.result);
    };
    ws.onerror = () => no(new Error(`no CDP socket at ${url}`));
    ws.onclose = () => { for (const w of waits.values()) { clearTimeout(w.t); w.no(new Error(`${w.m}: the socket closed`)); } waits.clear(); };
    ws.onopen = () => {
      const send = (m, params = {}, ms = 30000) => new Promise((a, b) => { const id = ++n; const t = setTimeout(() => { waits.delete(id); b(new Error(`${m}: no answer in ${ms / 1000} s`)); }, ms); waits.set(id, { ok: a, no: b, m, t }); ws.send(J({ id, method: m, params })); });
      const val = (r, x) => { if (r.exceptionDetails) throw new Error(`${x.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
      const ev = async (x) => val(await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }), x);
      const evIn = async (origin, x, ms) => {
        for (const id of [...worlds].filter(([, o]) => o === origin).map(([i]) => i).reverse()) {
          const at = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true, contextId: id }).catch(() => null);
          if (!String(at?.result?.value).startsWith(origin)) continue;
          return val(await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, contextId: id }, ms), x);
        }
        throw new Error(`no page of ${origin} yet`);
      };
      const clickAt = async (x, y) => {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      };
      ok({ send, ev, evIn, clickAt, close: () => { try { ws.close(); } catch {} } });
    };
  });
}

// alpha's records, through its own CLI; every command must exit 0
function alphaRecords(alpha, env) {
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(alpha, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: alpha, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8', timeout: CMD_MS });
    assert.equal(r.status, 0, `devteam ${args.map((a) => (a.length > 60 ? `${a.slice(0, 57)}...` : a)).join(' ')}: ${r.error ? r.error.message : `${r.stderr}${r.stdout}`}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const git = (...a) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: alpha, encoding: 'utf8', timeout: CMD_MS });
    assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.error ? r.error.message : `${r.stderr}${r.stdout}`}`);
    return r.stdout.trim();
  };
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(alpha, rel)), { recursive: true }); fs.writeFileSync(path.join(alpha, rel), text); };
  const ids = { ticket: 'pay-01-card', ticket2: 'pay-02-receipt', feature: 'pay', story: 'PAY-S1', release: 'v0.2.0', artifact: 'link-mock' };
  // the review's page, a note, a sensor
  put('review/page.html', '<!doctype html><html><head><meta charset="utf-8"><title>Group</title></head><body><p>Look.</p></body></html>\n');
  put('review/data.json', `${J({ rows: [{ id: 'g1' }] })}\n`);
  put('docs/notes/plan.md', '# The plan\n\nA file to peek at.\n');
  const sf = path.join(alpha, 'docs/devteam/project/settings.md');
  const st = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(st);
  assert.ok(block, "settings.md's json devteam block");
  fs.writeFileSync(sf, st.replace(block[1], J({ ...JSON.parse(block[1]), sensors: { uptime: { kind: 'probe', probe: 'project/sensors/uptime.mjs' } } }, null, 2)));
  // the artifact, twice; each page's link to the other is a block at its top left (pressed at the frame's top left)
  const art = `docs/devteam/project/artifacts/${ids.artifact}`;
  const page = (title, n, other) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>a{position:fixed;left:0;top:0;width:120px;height:60px;display:block;background:#eee}</style></head><body><a href="${other}">${other}</a><p style="margin-top:80px">${title}, version ${n}</p></body></html>\n`;
  const putArt = (n) => {
    put(`${art}/artifact.json`, J({ v: 1, title: 'Link mock', summary: 'A page to view', by: 'supervisor', for: [] }));
    put(`${art}/index.html`, page('Link mock', n, 'b.html'));
    put(`${art}/b.html`, page('Link mock b', n, 'index.html'));
  };
  putArt(1);
  git('add', '-A');
  git('commit', '-qm', 'link-mock v1');
  ids.tree = git('rev-parse', `HEAD:${art}`);
  putArt(2);
  git('add', '-A');
  git('commit', '-qm', 'link-mock v2');
  assert.notEqual(git('rev-parse', `HEAD:${art}`), ids.tree, 'two versions of the artifact');
  const RATE = ['--stake', '1', '--urgency', '1'];
  ids.obs = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']);
  ids.goal = dt(['goal', 'add', '--title', 'Launch checkout', '--outcome', 'admins pay alone', '--from', ids.obs]);
  ids.goal2 = dt(['goal', 'add', '--title', 'Launch receipts', '--outcome', 'every payment has a receipt', '--from', ids.goal]);
  dt(['feature', 'add', ids.feature, '--json', J({ title: 'Pay', goals: [ids.goal], stories: [{ id: ids.story, text: 'admin adds a card', release: ids.release }] })]);
  for (const [id, title] of [[ids.ticket, 'card capture'], [ids.ticket2, 'receipt mail']]) dt(['ticket', 'add', id, '--json', J({ title, feature: ids.feature, component: 'pay', kind: 'build', size: 'S', risk: 'normal', serves: [ids.story], depends_on: [], touches: ['pay/**'], done_when: ['the card check passes in CI'] })]);
  ids.q1 = dt(['ask', '--question', 'Which processor?', '--choices', '[{"label":"Stripe"},{"label":"Adyen"}]', '--links', J([{ artifact: ids.artifact, at: 'main', title: 'The mock' }]), '--goal', ids.goal, ...RATE]);
  ids.r = dt(['ask', '--kind', 'review', '--question', 'Which items belong to each group?', '--ref', 'main', '--page', 'review/page.html', '--data', 'review/data.json', ...RATE]);
  ids.answered = dt(['ask', '--question', 'Keep the receipts?', '--choices', '[{"label":"Yes"},{"label":"No"}]', ...RATE]);
  dt(['answer', ids.answered, 'Yes'], null);
  const slow = dt(['observe', '--subject', 'app', '--kind', 'slow-test', '--detail', 'the checkout test is slow']);
  ids.k = dt(['knowledge', 'add', '--kind', 'lesson', '--scope', 'project', '--statement', 'ask before changing the processor', '--for-owner', '--plain', 'Ask the owner before the checkout changes processor.', '--evidence', slow]).match(/k-\S+/)?.[0];
  assert.ok(ids.k, 'the lesson has an id');
  ids.S = dt(['thread', 'new', 'A thought about checkout'], null);
  dt(['thread', 'reply', ids.S, '--', `The checkout keeps the card form on one page: ${ids.ticket}, as ${ids.q1} asks, for ${ids.goal}.`]);
  ids.G = dt(['thread', 'new', 'About this goal', '--subject', J({ kind: 'item', ref: `goal:${ids.goal}` })], null);
  ids.problem = dt(['problem', 'add', '--title', 'Checkout drops carts', '--severity', '1']);
  ids.decision = dt(['decide', '--class', 'worker-slots', '--', 'two workers on checkout']);
  ids.act = dt(['act', '--class', 'worker-slots', '--', 'started a second worker']).match(/a-\S+/)?.[0];
  assert.ok(ids.act, 'the act has an id');
  ids.trustq = dt(['ask', '--class', 'release-scope', '--question', 'Ship the card form in v0.2.0?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--recommendation', 'Yes', '--confidence', '0.8', '--default', 'Yes', ...RATE]);
  dt(['answer', ids.trustq, 'Yes', '--autonomy', '3'], null);
  dt(['correct', ids.act, '--reason', 'one worker is enough', '--owner'], null);
  ids.retro = dt(['observe', '--subject', 'project', '--kind', 'retro', '--detail', 'the week went well']);
  for (const k of ['q1', 'r', 'answered', 'trustq']) assert.match(ids[k], /^q-/, `${k} is a question id`);
  for (const k of ['S', 'G']) assert.match(ids[k], /^t-/, `${k} is a thread id`);
  return { ids, dt };
}

// The fixture: { hub, A, B (origins), ids, dt, chrome, fresh, hubTab }. t: a test context, or { after(f) } to be given
// the teardown (as a before() hook does), run last-started-first. more({ alpha, ids, dt }): a file's own records, made
// after alpha's and before any dashboard starts, so alpha's first build has them: a record made once its dashboard runs
// shows only after a rebuild, which a slow build paces (kit-1822). It runs synchronously: a promise it returns isn't
// awaited.
export async function e2eFixture(t, { more = null } = {}) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-permalinks-e2e-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS), DEVTEAM_PORT_BASE: String(PORTS + 1), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const alpha = bareProject(base, 'alpha');
  const { ids, dt } = alphaRecords(alpha, env);
  more?.({ alpha, ids, dt });
  const beta = bareProject(base, 'beta');
  // alpha first: its dashboard starts the hub
  const dA = startDashboard(alpha, env, ['--port', String(PORTS + 1)]);
  later(() => dA.stop());
  await soon(() => /dashboard on http/.test(dA.out()) || dA.p.exitCode !== null, "alpha's dashboard", 30000);
  assert.match(dA.out(), /dashboard on http/, `alpha's dashboard on ${PORTS + 1}: ${dA.out().slice(-600)}`);
  const dB = startDashboard(beta, env, ['--port', String(PORTS + 2)]);
  later(() => dB.stop());
  await soon(() => /dashboard on http/.test(dB.out()) || dB.p.exitCode !== null, "beta's dashboard", 30000);
  assert.match(dB.out(), /dashboard on http/, `beta's dashboard on ${PORTS + 2}: ${dB.out().slice(-600)}`);
  const hub = `http://127.0.0.1:${PORTS}`;
  const listed = async () => { try { const r = await fetch(`${hub}/instances.json`); return r.ok ? (await r.json()).instances ?? [] : []; } catch { return []; } };
  await soon(async () => (await listed()).length === 2, 'the hub listing alpha and beta', 15000);
  // a Chrome that starts after its step gave up is still closed with the fixture
  const starting = openChrome();
  later(() => step('closing Chrome', 15000, starting.then((c) => c.close(), () => {})).catch(() => {}));
  const chrome = await step('Chrome', 30000, starting);
  // the browser's own endpoint: only it may make a browser context
  const profile = path.dirname(chrome.tmp);
  const portFile = path.join(profile, 'DevToolsActivePort');
  await soon(() => fs.existsSync(portFile) && cliRead(fs.readFileSync, fs, portFile, 'utf8').includes('\n'), 'DevToolsActivePort', 10000);
  const [dport, wsPath] = cliRead(fs.readFileSync, fs, portFile, 'utf8').split('\n');
  const browser = await step('the browser endpoint', 10000, client(`ws://127.0.0.1:${dport}${wsPath}`));
  later(() => browser.close());
  const A = `http://127.0.0.1:${PORTS + 1}`;
  const B = `http://127.0.0.1:${PORTS + 2}`;
  const contexts = new Set();
  // a fresh browser context with one tab at about:blank; storage: alpha's localStorage keys set before its first script
  const fresh = async ({ storage = null, width = 1440, height = 900 } = {}) => {
    const { browserContextId } = await browser.send('Target.createBrowserContext', {});
    const dispose = async () => { contexts.delete(dispose); try { p?.close(); } catch {} await browser.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); };
    contexts.add(dispose);
    let p = null;
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
    // a tab whose socket doesn't open in time goes with its context, now
    try { p = await step('a fresh tab', 10000, client(`ws://127.0.0.1:${dport}/devtools/page/${targetId}`)); } catch (e) { await dispose(); throw e; }
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    await p.send('Emulation.setScrollbarsHidden', { hidden: true });
    await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: CLIPBOARD });
    if (storage) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { try { if (location.origin !== ${J(A)} || sessionStorage.getItem('__seeded')) return; sessionStorage.setItem('__seeded', '1'); for (const [k, v] of Object.entries(${J(storage)})) localStorage.setItem(k, v); } catch {} })();` });
    p.dispose = dispose;
    // in alpha's frame (the hub's, or the top page when alpha is opened straight); ms: the wait for its answer (30 s)
    p.in = (x, ms) => p.evIn(A, x, ms);
    // a client on an out-of-process frame of this tab whose URL starts with prefix (the artifact viewer's sandboxed
    // frame is one: its page runs in a process of its own, with a target of its own), or null while there is none
    p.oopif = async (prefix) => {
      const { targetInfos } = await p.send('Target.getTargets');
      const t = targetInfos.find((x) => x.type === 'iframe' && x.browserContextId === browserContextId && x.url.startsWith(prefix));
      return t ? step("the frame's socket", 10000, client(`ws://127.0.0.1:${dport}/devtools/page/${t.targetId}`)) : null;
    };
    p.soon = (x, what, ms = WAIT_MS) => soon(() => p.in(x), what, ms);
    return p;
  };
  // any context a check left open goes with the fixture
  later(async () => { for (const d of [...contexts]) await d(); });
  // a fresh context on the hub at head ('#alpha/…'), once alpha's frame has its data and threads
  const hubTab = async (head, opts = {}) => {
    const p = await fresh(opts);
    await p.send('Page.navigate', { url: `${hub}/${head}` });
    await p.soon(LOADED, `${head}: alpha loaded in the hub`, opts.loadMs ?? WAIT_MS);
    return p;
  };
  const fx = { hub, A, B, ids, dt, chrome, fresh, hubTab, alphaOut: () => dA.out() };
  // a first visit, so alpha's first background run (hello) is behind every check's own 20 s waits
  const first = await hubTab('#alpha', { loadMs: 60000 });
  await first.dispose();
  return fx;
}

// The seed every link is opened under: another goal remembered, the Threads panel open
export const seedOf = (fx) => ({ 'devteam.board.filters': J({ goal: fx.ids.goal2 }), 'devteam.threads.open': J({ th: 'open' }) });

// A press at the middle of an element in alpha's frame (expr gives it), the frame's offset in the hub added: once the
// element is drawn, brought into view, still (no transition or animation running on it or a box around it, as the
// Threads panel and a peek slide in, and the same place on two reads 100 ms apart) and under the pointer (the mouse
// moved there and the element :hover, so the press lands where the page itself has it), for up to 20 s. Fails naming
// what when there is none.
export async function pressIn(p, expr, what) {
  const where = `(() => { const e = ${expr}; if (!e || !e.getClientRects().length) return null; if (document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.contains?.(e))) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`;
  const frameAt = `(() => { const f = [...document.querySelectorAll('iframe')].find((x) => !x.hidden && x.getClientRects().length && x.contentWindow); if (!f) return { x: 0, y: 0 }; const r = f.getBoundingClientRect(); return { x: r.left, y: r.top }; })()`;
  let at = null;
  try {
    await soon(async () => {
      const a = await p.in(where);
      if (!a) return false;
      await nap(100);
      const b = await p.in(where);
      if (!b || a.x !== b.x || a.y !== b.y) return false;
      const o = await p.ev(frameAt);
      await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: o.x + b.x, y: o.y + b.y });
      if (!(await p.in(`(() => { const e = ${expr}; return !!e && e.matches(':hover'); })()`))) return false;
      at = { x: o.x + b.x, y: o.y + b.y };
      return true;
    }, what);
  } catch {}
  assert.ok(at, `nothing to press: ${what}`);
  await p.clickAt(at.x, at.y);
}

// The view as the checks compare it: the hub's hash, alpha's frame hash, the peek's ID row, the panel (filter, open
// card, open thread), the marked card, the viewer's head.
export async function stateOf(p) {
  const hub = await p.ev('location.hash');
  const frame = await p.in('location.hash');
  const view = await p.in(`(() => {
    const drawer = document.getElementById('drawer');
    const idrow = [...document.querySelectorAll('#drawer dl.props dt')].find((d) => d.textContent.trim() === 'ID')?.nextElementSibling?.textContent.trim() ?? null;
    const av = document.getElementById('artifact-view');
    return {
      peek: drawer.hidden ? null : idrow,
      panel: document.body.classList.contains('threads-open') ? { th: TH.th, card: FEED?.open ?? null, thread: TL?.open ?? null } : null,
      marked: document.querySelector('[data-marked]')?.id ?? null,
      viewer: av && !av.hidden ? viewerHead() : null,
    };
  })()`);
  return { hub, frame, ...view };
}

// ===== done-when 1: every shown id (test/permalinks-e2e.ids*.test.mjs) =====
//
// The walk of one page runs in alpha's frame (inPage, serialized): on the page head `#<page>?th=` (an empty th pins the
// panel shut, so a remembered one from the page before doesn't cover it), on each tab of its tab set in turn, it
// gathers (a) every Copy ID menu and its sibling Copy link, (b) every peek the page opens by a card, a link or a table
// row, with the peek's ID row and its header's Copy link (and the Copy ID menus inside it, as a), and (c) every Inbox
// card under th=inbox and th=resolved, with its own menu's Copy link. Each element is found again by its key before its
// press (a redraw after a peek closes detaches the ones gathered before; a click on a detached card never reaches the
// document's handler), and the selection is cleared (the card handler leaves a click alone while text is selected).

// the 14 pages over the five ids files, by measured cost (rulings m-20261209-144527307, m-20261209-152036375); the
// ids file checks they are index.html's SHELL_ROUTES_PAGES, each once
export const IDS_SPLIT = {
  ids: ['overview', 'board', 'awareness', 'settings'],
  'ids-more': ['library', 'trust', 'jobs'],
  'ids-rest': ['governance', 'efficiency'],
  'ids-loop': ['goals', 'loop', 'retros'],
  'ids-progress': ['progress', 'sensors'],
};

// what each page shows of its own in the fixture (sets a and b), at least; every page also shows the five Inbox cards
export const OWN_IDS = { overview: 7, goals: 15, progress: 15, board: 5, library: 2, trust: 1, efficiency: 0, awareness: 0, governance: 8, sensors: 4, jobs: 4, retros: 1, loop: 8, settings: 0 };
export const CARDS = 5;

// budget: the walk's own time (ms); past it, it stops at the next step and says where, so what it found and what was
// missing come back, never a bare timeout: inside the caller's 90 s answer wait, the longest step between two checks
// being about 28 s (an opener whose peek's copy is the walk's first empty one: 3 s to find it again, 2.5 s for the peek,
// 1.5 s for its details, 8 s for the copy, 1 s and 8 s for the second press, 2.5 s to close, 1.5 s to restore the
// address; its menus check the budget themselves).
async function walkPage(page, budget = 50000) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const end = performance.now() + budget;
  let stopped = null;
  const late = (where) => { if (!stopped && performance.now() > end) stopped = where; return !!stopped; };
  const until = async (f, ms = 3000) => { const end = performance.now() + ms; while (performance.now() < end) { try { const v = f(); if (v) return v; } catch {} await sleep(50); } return null; };
  const drawn = (e) => !!e && e.getClientRects().length > 0;
  // a Copy link pressed: find() gives { m (its menu, or none), b (the button) } as the page is now, found again in the
  // same step as the press, since a redraw between finding a button and pressing it leaves a detached one, whose click
  // never reaches the document's handler. { url } once copied (8 s at most), with whether the button was in the page.
  const copy = async (find) => {
    const n = (window.__copied || []).length;
    const x = find();
    if (!x?.b) return { url: null, connected: false };
    if (x.m) x.m.open = true;
    const connected = x.b.isConnected;
    x.b.click();
    const url = await until(() => (window.__copied || []).length > n && window.__copied.at(-1), 8000);
    if (x.m) x.m.open = false;
    return { url, connected };
  };
  let explained = false;
  // an empty copy, explained: the button's state at the press, and whether a second press a second later copies
  const why = async (find, first) => {
    const x = find();
    // the second press, for the walk's first empty copy only (each costs 9 s)
    const second = !explained;
    explained = true;
    const what = J({ connected: first.connected, menuInTurn: !!x?.m?.closest('.tl-turn'), menuInTlCard: !!x?.m?.closest('#tl-card'), cl: x?.b ? { ...x.b.dataset } : null, tlKey: document.getElementById('tl-card')?.dataset.key ?? null });
    if (!second) return `copied nothing in 8 s; pressed ${what}`;
    await sleep(1000);
    const again = await copy(find);
    return `copied nothing in 8 s; pressed ${what}; a second press ${again.url ? `copied ${again.url}` : 'copied nothing too'}`;
  };
  const drawer = () => document.getElementById('drawer');
  const viewer = () => document.getElementById('artifact-view')?.hidden === false;
  const J = JSON.stringify;
  const found = [], missing = [], passed = [];
  const menus = async (root, set, tab, from) => {
    // the menus with a Copy ID, as the page is now (n-th of them, and its id)
    const idMenus = () => [...root.querySelectorAll('details.menu')].filter((d) => drawn(d.querySelector('summary'))).filter((d) => /Copy ID/.test(d.querySelector(':scope > .pop > [data-copy]')?.textContent ?? ''));
    const list = idMenus().map((d) => d.querySelector(':scope > .pop > [data-copy]').dataset.copy);
    for (const [i, id] of list.entries()) {
      if (late(`${set} ${id}${from ? ` in ${from}` : ''}`)) break;
      const find = () => { const m = idMenus()[i]; return m && m.querySelector(':scope > .pop > [data-copy]').dataset.copy === id ? { m, b: m.querySelector(':scope > .pop > [data-copy-link]') } : null; };
      if (!find()?.b) { missing.push(`${set} ${id} (tab ${tab || 'none'}${from ? `, in ${from}` : ''}): a Copy ID with no Copy link`); continue; }
      // its own link's p: its record's own peek (the menu's open), else, inside a peek, the peek's; on the page, none
      const open = find().b.dataset.clOpen || (root.closest?.('#drawer') || root.id === 'drawer' ? parseHead(location.hash, SHELL_ROUTES).state?.p ?? null : null);
      const r = await copy(find);
      const url = r.url;
      if (!url) missing.push(`${set} ${id} (tab ${tab || 'none'}${from ? `, in ${from}` : ''}): its Copy link ${await why(find, r)}`);
      else found.push({ set, id, url, tab, from: from ?? null, own: { p: open, i: null } });
    }
  };
  const SEC = `main.page > section[data-page="${page}"]`;
  location.hash = `#${page}?th=`;
  await until(() => drawn(document.querySelector(SEC)));
  const sec = document.querySelector(SEC);
  if (!sec) return { found, missing: [`no section for ${page}`], passed, tabs: [] };
  const OPENERS = '[data-open], a[href^="#"], tr.click[data-row]';
  const keyOf = (x) => x.dataset.open ?? x.getAttribute('href') ?? `row ${[...sec.querySelectorAll('table')].indexOf(x.closest('table'))} ${x.dataset.row}`;
  const openers = () => [...sec.querySelectorAll(OPENERS)].filter(drawn).filter((e) => !e.closest('details.menu'));
  await until(() => sec.querySelector(`${OPENERS}, details.menu`), 3000);
  await sleep(300);
  const tabNames = [...sec.querySelectorAll('.tabbar [role=tab]')].filter(drawn).map((t) => t.textContent.trim());
  for (let ti = 0; ti < Math.max(1, tabNames.length); ti++) {
    if (late(`tab ${tabNames[ti] ?? 'none'}`)) break;
    const tab = tabNames.length ? [...sec.querySelectorAll('.tabbar [role=tab]')].filter(drawn)[ti] : null;
    if (tab) {
      tab.click();
      await until(() => tab.getAttribute('aria-selected') === 'true', 1500);
      // the tab's own elements: 3 s to draw, or its empty state (a drawn .empty) to say it has none
      await until(() => [...sec.querySelectorAll(`${OPENERS}, details.menu > summary, .empty`)].some(drawn), 3000);
      await sleep(300);
    }
    const label = tab ? tabNames[ti] : '';
    await menus(sec, 'a', label);
    const seen = new Set();
    for (const key of openers().map(keyOf)) {
      if (late(`opener ${key}`)) break;
      if (seen.has(key)) continue;
      seen.add(key);
      if (key.startsWith('#')) { const h = parseHead(key, SHELL_ROUTES); if (!(h.legacy || h.state?.p)) { passed.push(`${key}: not a peek head`); continue; } }
      const before = location.hash;
      const el = await until(() => openers().find((x) => keyOf(x) === key), 3000);
      if (!el) { missing.push(`${key} (tab ${label || 'none'}): gone after a redraw, not back in 3 s`); continue; }
      getSelection().removeAllRanges();
      (el.tagName === 'TR' ? (el.querySelector('td div') || el) : el).click();
      const ok = await until(() => !drawer().hidden && parseHead(location.hash, SHELL_ROUTES).state?.p, 2500);
      if (!ok) {
        const v = viewer();
        if (v) passed.push(`${key}: opens the artifact viewer (no ID row)`);
        else if (el.tagName === 'TR') passed.push(`${key}: a row that opens nothing`);
        else if (el.hasAttribute('data-open')) missing.push(`${key} (tab ${label || 'none'}): a card that opens no peek`);
        else passed.push(`${key}: opens no peek`);
        if (v) { document.getElementById('av-close')?.click(); await until(() => !viewer(), 1500); }
        if (location.hash !== before) { location.hash = before; await until(() => location.hash === before, 1500); await sleep(100); }
        continue;
      }
      const p = parseHead(location.hash, SHELL_ROUTES).state.p;
      // its ID row: 3 s to draw; only a class/ peek (an act class explained, no record) has none
      const idOf = () => [...document.querySelectorAll('#drawer dl.props dt')].find((d) => d.textContent.trim() === 'ID')?.nextElementSibling?.textContent.trim() || null;
      const idrow = await until(idOf, /^class\//.test(p) ? 1500 : 3000);
      const cl = document.querySelector('#drawer .drawer-head [data-copy-link]');
      if (!idrow && /^class\//.test(p)) passed.push(`${p}: a class peek, no ID row`);
      else if (!idrow) missing.push(`${p} (tab ${label || 'none'}, from ${key}): a peek with no ID row`);
      else if (!cl) missing.push(`b ${idrow} (tab ${label || 'none'}, from ${key}): a peek with no Copy link in its header`);
      else { const find = () => ({ b: document.querySelector('#drawer .drawer-head [data-copy-link]') }); const r = await copy(find); if (r.url) found.push({ set: 'b', id: idrow, url: r.url, tab: label, from: key, own: { p: parseHead(location.hash, SHELL_ROUTES).state?.p ?? null, i: null } }); else missing.push(`b ${idrow} (tab ${label || 'none'}): its peek's Copy link ${await why(find, r)}`); }
      await menus(drawer(), 'a', label, p);
      document.getElementById('drawer-close').click();
      await until(() => drawer().hidden && location.hash === before, 2500);
      if (location.hash !== before) { location.hash = before; await until(() => location.hash === before, 1500); }
      await sleep(100);
    }
  }
  // (c) the Inbox cards, from their rows
  for (const th of ['inbox', 'resolved']) {
    if (late(`th=${th}`)) break;
    location.hash = `#${page}?th=${th}`;
    await until(() => TH.th === th && document.querySelector('#tl-list [data-feed-el]'));
    await sleep(200);
    for (const el of [...document.querySelectorAll('#tl-list [data-feed-el]')].map((b) => b.dataset.feedEl).filter((x) => /^(q|k|a)-/.test(x))) {
      if (late(`card ${el}`)) break;
      getSelection().removeAllRanges();
      document.querySelector(`#tl-list [data-feed-el="${el}"]`)?.click();
      const card = await until(() => FEED.open === el && document.getElementById(el));
      if (!card) { missing.push(`c ${el}: its card didn't open`); continue; }
      await sleep(150);
      // the card's own menu (not one in the thread card its view holds), else its own button (an answered card's)
      const find = () => { const c = document.getElementById(el); if (!c) return null; const m = [...c.querySelectorAll('details.menu')].find((x) => !x.closest('#tl-card')); return { m, b: m ? m.querySelector(':scope > .pop > [data-copy-link]') : [...c.querySelectorAll('[data-copy-link]')].find((x) => !x.closest('#tl-card')) ?? null }; };
      const id = el.replace(/^(q|k|a)-/, '');
      if (!find()?.b) missing.push(`c ${id} (th=${th}): an Inbox card with no Copy link`);
      else {
        // its own link: an answered card's names its question's peek, an Inbox card's names the card (i)
        const b = find().b;
        const own = b.dataset.copyLink === 'answered' ? { p: `q/${b.dataset.clId}`, i: null } : { p: null, i: b.dataset.clId || id };
        const r = await copy(find);
        if (r.url) found.push({ set: 'c', id, url: r.url, tab: `th=${th}`, from: el, own });
        else missing.push(`c ${id} (th=${th}): its Copy link ${await why(find, r)}`);
      }
      document.querySelector('#th-pane [data-tl-back]')?.click();
      await until(() => FEED.open === null);
      await sleep(100);
    }
  }
  location.hash = `#${page}?th=`;
  if (stopped) missing.push(`the walk stopped at its ${budget / 1000} s budget, at ${stopped}: what follows it unchecked`);
  return { found, missing, passed, tabs: tabNames };
}

// One copied link, opened in a fresh context seeded with seedOf(fx): null when the hub shows alpha at the copied head
// exactly (panel open only when the head's th says so) with each of want shown; else what was wrong.
export async function checkLink(fx, url, want) {
  const at = url.indexOf('#alpha/');
  if (!url.startsWith(`${fx.hub}/`) || at < 0) return `${url}: not a link to alpha on this hub`;
  const head = `#${url.slice(at + '#alpha/'.length)}`;
  const p = await fx.fresh({ storage: seedOf(fx) });
  try {
    await p.send('Page.navigate', { url });
    await soon(() => p.in(LOADED), `${url}: alpha loaded`, 15000);
    const look = () => p.in(`(() => {
      const st = parseHead(location.hash, SHELL_ROUTES).state;
      const want = ${J(want)};
      const idrow = [...document.querySelectorAll('#drawer dl.props dt')].find((d) => d.textContent.trim() === 'ID')?.nextElementSibling?.textContent.trim() ?? null;
      const shown = st.p ? (document.getElementById('drawer').hidden ? [] : [idrow])
        : st.i ? [document.querySelector('[data-marked]')?.id ?? null]
        : [...document.querySelectorAll('details.menu > .pop > [data-copy]')].filter((b) => b.closest('details').getClientRects().length).map((b) => b.dataset.copy);
      const ok = want.every((w) => shown.some((v) => v && (st.i ? v.endsWith('-' + w) : v === w)));
      return { frame: location.hash, panel: document.body.classList.contains('threads-open'), th: st.th ?? '', shown, ok };
    })()`);
    let v = null;
    try { await soon(async () => { v = await look(); return v.ok && v.frame === head && v.panel === !!v.th; }, 'the view', 5000); } catch {}
    v ??= await look();
    const hubHash = await p.ev('location.hash');
    const wrong = [];
    if (hubHash !== url.slice(url.indexOf('#'))) wrong.push(`the hub's address is ${hubHash}`);
    if (v.frame !== head) wrong.push(`the frame's head is ${v.frame}`);
    if (v.panel !== !!v.th) wrong.push(`the panel is ${v.panel ? 'open' : 'shut'} with th=${v.th}`);
    if (!v.ok) wrong.push(`it shows ${v.shown.filter(Boolean).join(', ') || 'no id'}`);
    return wrong.length ? `${url} (for ${want.join(', ')}): ${wrong.join('; ')}` : null;
  } catch (e) {
    return `${url} (for ${want.join(', ')}): ${e.message}`;
  } finally {
    await p.dispose();
  }
}

// An ids file: one test per page (gather, then every link it gave that the file hasn't opened yet, three fresh
// contexts at a time), then the count. control: the seed's positive control (C2b) too. skip: the file's own
// `canDrive ? false : '<reason>'`, given to every test it registers; the fixture is built only when it is false.
export function idsFile({ test, before, after, skip }, file, { control = false } = {}) {
  const pages = IDS_SPLIT[file];
  assert.ok(pages, `no file ${file} in IDS_SPLIT`);
  let fx = null;
  let done = null;
  let g = null;
  const opened = new Map();
  const counts = {};
  before(async () => { if (!skip) { fx = await e2eFixture({ after: (f) => { done = f; } }); g = await fx.hubTab('#alpha'); } }, { timeout: 300000 });
  after(async () => { await g?.dispose(); await done?.(); });
  if (control) {
    test('C2b the seed takes effect: #alpha/board in a seeded fresh context opens Board on the seeded goal with the panel open', { skip, timeout: 60000 }, async () => {
      const p = await fx.fresh({ storage: seedOf(fx) });
      try {
        await p.send('Page.navigate', { url: `${fx.hub}/#alpha/board` });
        await p.soon(LOADED, 'alpha loaded');
        const want = `#board?goal=${fx.ids.goal2}&th=open`;
        let seen = null;
        try { await soon(async () => { seen = { frame: await p.in('location.hash'), panel: await p.in("document.body.classList.contains('threads-open')") }; return seen.frame === want && seen.panel; }, 'the seeded head', 10000); } catch {}
        assert.equal(seen?.frame, want, `the seed's remembered goal and open panel fill a head that names neither: ${J(seen)}`);
        assert.equal(seen.panel, true, 'the Threads panel is open');
      } finally { await p.dispose(); }
    });
  }
  for (const page of pages) {
    test(`C1 C2 ${page}: every id shown has a Copy link, and each link opened fresh shows it`, { skip, timeout: 150000 }, async (t) => {
      const t0 = Date.now();
      const r = await g.in(`(${walkPage.toString()})(${J(page)})`, 90000);
      t.diagnostic(`${page}: walked in ${Math.round((Date.now() - t0) / 1000)} s; tabs ${r.tabs.join(', ') || 'none'}; passed over: ${r.passed.join('; ') || 'none'}`);
      assert.deepEqual(r.missing, [], `${page}: ids with no Copy link, or one that copied nothing`);
      const own = r.found.filter((x) => x.set !== 'c').length;
      const cards = new Set(r.found.filter((x) => x.set === 'c').map((x) => x.id)).size;
      assert.ok(own >= OWN_IDS[page], `${page}: ${own} ids of its own checked, the fixture shows at least ${OWN_IDS[page]}`);
      assert.equal(cards, CARDS, `${page}: the ${CARDS} Inbox cards`);
      // each id's link names its own p and i (a card's menu its card's peek, never the page's or a peek around it)
      const bad = [];
      for (const x of r.found) {
        const q = new URLSearchParams(x.url.includes('?') ? x.url.slice(x.url.indexOf('?') + 1) : '');
        const got = { p: q.get('p') || null, i: q.get('i') || null };
        if (got.p !== x.own.p || got.i !== x.own.i) bad.push(`${x.set} ${x.id} (tab ${x.tab || 'none'}): its link names p=${got.p} i=${got.i}, its own is p=${x.own.p} i=${x.own.i}`);
      }
      // every link with an id this file hasn't yet seen it open (opened: url -> the ids it showed)
      const idsOf = (u) => [...new Set(r.found.filter((x) => x.url === u).map((x) => x.id))];
      const urls = [...new Set(r.found.map((x) => x.url))].filter((u) => idsOf(u).some((id) => !opened.get(u)?.has(id)));
      for (const u of urls) opened.set(u, new Set([...(opened.get(u) ?? []), ...idsOf(u)]));
      for (let i = 0; i < urls.length; i += 3) {
        const batch = urls.slice(i, i + 3);
        bad.push(...(await Promise.all(batch.map((u) => checkLink(fx, u, idsOf(u))))).filter(Boolean));
      }
      counts[page] = r.found.length;
      assert.deepEqual(bad, [], `${page}: copied links that don't open their id`);
    });
  }
  test('the count of ids checked', { skip }, (t) => {
    const n = Object.values(counts).reduce((a, b) => a + b, 0);
    t.diagnostic(`ids checked: ${n} (${pages.map((p) => `${p}: ${counts[p] ?? 'not run'}`).join(', ')})`);
    assert.deepEqual(pages.filter((p) => counts[p] === undefined), [], 'every page of the file was checked');
  });
}
