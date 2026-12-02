import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort, startDashboard, until } from './kit.mjs';
import { openChrome } from './chrome.mjs';

// The helpers test/dashboard-goals-reorder.test.mjs and its split files share, moved verbatim from test/dashboard-goals-reorder.test.mjs
// (kit-225).

// The fixture project: A, B and C approved by the owner (priorities 1, 2, 3), D a draft with no priority,
// M met and L let go. { root, env, ids: { A, B, C, D, M, L }, dt } (dt runs a kit command as role, null
// for the owner).
export function reorderFixture(base, name = 'goals-reorder') {
  const root = bareProject(base, name);
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 0), DEVTEAM_PORT_BASE: String(PORTS + 1), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const mk = (args) => dt(args).split('\n')[0].trim();
  const O = mk(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']);
  const full = (title, priority) => ['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', 'prices defined', '--priority', String(priority), '--from', O];
  const ids = {};
  ids.A = mk(full('Admins pay alone', 1));
  ids.B = mk(full('Receipts for every payment', 2));
  ids.C = mk(full('Invoices in one click', 3));
  ids.D = mk(['goal', 'add', '--title', 'Faster onboarding', '--outcome', 'new admins set up alone', '--from', O]);
  ids.M = mk(full('Cards on file', 5));
  ids.L = mk(full('A hosted billing page', 6));
  for (const k of ['A', 'B', 'C', 'M']) dt(['goal', 'decide', ids[k], 'approve', '--force', '--notes', 'go'], null);
  dt(['goal', 'status', ids.M, 'met', '--force'], null);
  dt(['goal', 'decide', ids.L, 'let-go', '--notes', 'the processor\'s page covers it'], null);
  for (const id of Object.values(ids)) assert.match(id, /^[A-Za-z0-9_-]+$/, 'a goal id fits in a selector as is');
  return { root, env, ids, dt };
}

// Run in each load before the page's own: the 10 s refresh at 300 ms and a poll counter (window.__polls);
// every POST /api/goal-order body recorded in window.__orders; and while window.__holdOrder is true, the
// next one is parked (and __holdOrder set back to false) as window.__held = { body, resolve(toServer,
// status, body) }: resolve(true) sends it on to the server, resolve(false, status, body) answers it with
// that status and JSON body without the server.
export function initScript() {
  return `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  window.__polls = 0;
  window.__orders = [];
  window.__holdOrder = false;
  window.__held = null;
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    if (method === 'POST' && url.startsWith('/api/goal-order')) {
      const body = (() => { try { return JSON.parse(o.body || 'null'); } catch { return o.body; } })();
      window.__orders.push(body);
      if (window.__holdOrder) {
        window.__holdOrder = false;
        return new Promise((done, fail) => {
          window.__held = {
            body,
            resolve(toServer, status = 400, json = { error: 'refused' }) {
              window.__held = null;
              if (toServer) real(u, o).then(done, fail);
              else done(new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } }));
            },
          };
        });
      }
    }
    const r = await real(u, o);
    if (method === 'GET' && url.startsWith('/api/data') && r.ok) window.__polls++;
    return r;
  };
})();`;
}

// a wait on a condition in the page
export const soonIn = (p, ms = 20000, server = null) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}${server ? `; the server said, last: ${JSON.stringify(String(server()).slice(-600))}` : ''}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

// The dashboard on the fixture, Chrome on it with the init script, at a size: { p, soon, dash, port, go,
// reload }. later is the test's cleanup(t), so all of it is stopped before the fixture is removed.
// inBlock: the dashboard on a port of the block the hub scans (DEVTEAM_PORT_BASE), so the hub lists it.
export async function openOn(later, root, env, { width = 1440, height = 900, inBlock = false } = {}) {
  let dash, port;
  if (inBlock) {
    dash = startDashboard(root, env);
    later(() => dash.stop());
    await until(() => /dashboard on http/.test(dash.out()) || dash.p.exitCode !== null, 'the dashboard');
    port = Number(/dashboard on http:\/\/127\.0\.0\.1:(\d+)/.exec(dash.out())?.[1]);
    assert.ok(port, `the dashboard's port: ${dash.out().slice(-400)}`);
  } else {
    ({ dash, port } = await dashboardOnFreePort(root, env));
    later(() => dash.stop());
  }
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript() });
  const soon = soonIn(p, 20000, () => dash.out());
  const loaded = "!window.__old && !document.querySelector('main.waiting') && typeof DATA !== 'undefined' && !!DATA";
  // a fresh document at a head (from about:blank, so a head that differs only in its hash loads anew)
  const go = async (hash) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    await soon(loaded, 'the page with its data');
  };
  // the same head, reloaded
  const reload = async () => { await p.ev('window.__old = 1'); await p.send('Page.reload'); await soon(loaded, 'the page reloaded, with its data'); };
  return { p, soon, dash, port, go, reload };
}

// The Goals page's cards in the order shown: 'upkeep', then goal ids.
export const order = (p) => p.ev(`[...document.querySelectorAll('#goals .card.goal[data-subject]')].map((c) => c.dataset.subject.replace(/^goal:/, ''))`);

// An active goal's card (one with the reorder controls), as a selector.
export const card = (id) => `#goals [data-goal-card="${id}"]`;

// The active goals in priority order (no priority last, ties as given), from a data object.
export const activeOf = (d) => {
  const pri = (g) => (typeof g.priority === 'number' ? g.priority : Infinity);
  return d.ooda.goals.filter((g) => !['met', 'abandoned'].includes(g.status)).sort((a, b) => pri(a) - pri(b)).map((g) => g.id);
};

// Settled on ids: the server's /api/data gives the active goals in that order, the page's DATA agrees,
// and the page has polled once more since.
export async function settled(p, port, ids, what = 'the order') {
  const soon = soonIn(p);
  const want = JSON.stringify(ids);
  const end = Date.now() + 20000;
  for (let last = null; ; ) {
    try { last = JSON.stringify(activeOf(await (await fetch(`http://127.0.0.1:${port}/api/data`)).json())); } catch (e) { last = e.message; }
    if (last === want) break;
    if (Date.now() > end) assert.fail(`timed out: the server's ${what}: ${last}, not ${want}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  await soon(`typeof DATA !== 'undefined' && !!DATA && JSON.stringify((${activeOf.toString()})(DATA)) === ${JSON.stringify(want)}`, `the page's DATA on ${what}`);
  const n = await p.ev('window.__polls');
  await soon(`window.__polls > ${n}`, 'one more poll');
}

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// The log's lines, every file of it
export const logOf = (root) => {
  const dir = path.join(root, 'docs/devteam/run/log');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
};

export const dashOrderActs = (root) => logOf(root).filter((l) => l.type === 'act' && l.class === 'goal-order' && l.by === 'owner' && l.channel === 'dashboard').length;

// what document.activeElement is: a goal's handle or ⋯ summary ({ grip | menu: id }), the body, or other
export const focusOf = (p) => p.ev(`(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return 'body';
  if (a.matches('.goal-grip')) return { grip: a.dataset.goalGrip };
  if (a.matches('details.menu > summary') && a.closest('[data-goal-card]')) return { menu: a.closest('[data-goal-card]').dataset.goalCard };
  return a.outerHTML.slice(0, 80);
})()`);
