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
      const send = (m, params = {}) => new Promise((a, b) => { const id = ++n; const t = setTimeout(() => { waits.delete(id); b(new Error(`${m}: no answer in 30 s`)); }, 30000); waits.set(id, { ok: a, no: b, m, t }); ws.send(J({ id, method: m, params })); });
      const val = (r, x) => { if (r.exceptionDetails) throw new Error(`${x.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
      const ev = async (x) => val(await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }), x);
      const evIn = async (origin, x) => {
        for (const id of [...worlds].filter(([, o]) => o === origin).map(([i]) => i).reverse()) {
          const at = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true, contextId: id }).catch(() => null);
          if (!String(at?.result?.value).startsWith(origin)) continue;
          return val(await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, contextId: id }), x);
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
  const st = fs.readFileSync(sf, 'utf8');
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
// the teardown (as a before() hook does), run last-started-first.
export async function e2eFixture(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-permalinks-e2e-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS), DEVTEAM_PORT_BASE: String(PORTS + 1), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const alpha = bareProject(base, 'alpha');
  const { ids, dt } = alphaRecords(alpha, env);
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
  await soon(() => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n'), 'DevToolsActivePort', 10000);
  const [dport, wsPath] = fs.readFileSync(portFile, 'utf8').split('\n');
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
    // in alpha's frame (the hub's, or the top page when alpha is opened straight)
    p.in = (x) => p.evIn(A, x);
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

// A press at the middle of an element in alpha's frame (expr gives it), the frame's offset in the hub added; the element
// is brought into view first. Fails naming what when there is none.
export async function pressIn(p, expr, what) {
  const at = await p.in(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  assert.ok(at, `nothing to press: ${what}`);
  const o = await p.ev(`(() => { const f = [...document.querySelectorAll('iframe')].find((x) => !x.hidden && x.getClientRects().length && x.contentWindow); if (!f) return { x: 0, y: 0 }; const r = f.getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  await p.clickAt(o.x + at.x, o.y + at.y);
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
