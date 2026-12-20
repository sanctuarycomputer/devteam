// hub-project-hosts' helpers used by both of its files (kit-1211): hub-project-hosts.test.mjs and .frames.
import fs from 'node:fs';
import path from 'node:path';
import { freePort, testDir } from './kit.mjs';
import { canDrive } from './chrome.mjs';
import { cliRead } from './cli-source.mjs';

export const FIX = JSON.parse(cliRead(fs.readFileSync, fs, path.join(testDir, 'fixtures', 'project-hosts.json'), 'utf8'));

// A test's cleanup: the last step added runs first, every step runs, each bounded; the first error is thrown.
const cleanups = new WeakMap();
export function defer(t, fn) {
  let steps = cleanups.get(t);
  if (!steps) {
    steps = [];
    cleanups.set(t, steps);
    t.after(async () => {
      let first = null;
      for (const step of [...steps].reverse()) {
        let timer;
        const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error('cleanup step did not settle in 30 s')), 30000); });
        try { await Promise.race([Promise.resolve().then(step), limit]); } catch (e) { first ??= e; } finally { clearTimeout(timer); }
      }
      if (first) throw first;
    });
  }
  steps.push(fn);
}

export function hello(name, port, over = {}) {
  const { pulse, ...rest } = over;
  return {
    devteam: 1, name, root: `/srv/${name}`, port, kit: 'v0.57.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 }, ...rest,
    pulse: pulse === null ? null : { state: 'moving', blocking: null, working: 1, last_activity: new Date().toISOString(), activity: Array(84).fill(0), activity_of: 'commits', attention: [], open_tickets: 2, done_tickets: 1, blocked_tickets: 0, goals_open: 1, goal: { title: `${name}'s goal`, done: 1, total: 3 }, ...(pulse || {}) },
  };
}
// a project's dashboard, standing in: it says where it is (and its hash), and answers the hub's ask
export const STAND_IN = `<!doctype html><meta charset="utf-8"><title>stand-in</title><script>
const say = () => fetch('/seen?host=' + encodeURIComponent(location.host) + '&hash=' + encodeURIComponent(location.hash));
say(); addEventListener('hashchange', say);
addEventListener('message', async (ev) => {
  const m = ev.data;
  if (!m || m.devteam !== 'hub-fleet' || ev.source !== parent) return;
  const r = await (await fetch('/asked?mode=' + encodeURIComponent(m.mode) + '&nonce=' + encodeURIComponent(m.nonce))).json();
  if (r.answer) parent.postMessage({ devteam: 'hub-fleet-done', nonce: m.nonce, ...r.answer }, ev.origin);
});
</script>`;
export async function listenOn(t, srv, port = 0) {
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  defer(t, () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }));
  return srv.address().port;
}
// box.json as the fixture's boxJson has it, on the test's server
export const box2 = (F, over = {}) => ({ ...FIX.boxJson, terminal: F.at('term'), project: `http://{project}.localhost:${F.port}/`, passkeys: F.at('auth'), previews: F.at('previews'), ...over });
// ports a hello can name; nothing listens on them, and none is the hub's
export async function freePorts(n, not = []) { const out = []; while (out.length < n) { const p = await freePort(); if (!out.includes(p) && !not.includes(p)) out.push(p); } return out; }
export const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
export const cardOf = (name) => `[...document.querySelectorAll('.ov-card')].find((c) => c.querySelector('.ov-name')?.textContent === ${JSON.stringify(name)})`;
export const hasTerminal = `[...document.querySelectorAll('#tabs [role=tab]')].some((x) => x.textContent === 'Terminal')`;
// the one visible frame's src, once that root's tab is chosen
export const shown = `(() => { const f = [...document.querySelectorAll('#frames iframe')].filter((x) => !x.hidden); return f.length === 1 ? f[0].getAttribute('src') : null; })()`;
export const open = (root) => `select(${JSON.stringify(root)})`;
// the card's ⋯ menu: its rows and its buttons
export const menuOf = (name) => `(() => { ${cardOf(name)}.querySelector('.menu-btn').click(); const m = document.querySelector('.menu-pop'); return { rows: [...m.querySelectorAll('.mi > div')].map((d) => [d.children[0].textContent, d.children[1].textContent]), buttons: [...m.querySelectorAll('button')].map((b) => b.textContent) }; })()`;
