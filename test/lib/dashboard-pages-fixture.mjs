// What the dashboard pages' test files share (kit-226 split test/dashboard-pages.test.mjs): a project, its dashboard and a Chrome tab on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort, until } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';

// One project, its dashboard and a Chrome tab on it. With records, the project has what the
// supervisor would make (kit CLI): a goal being defined with an open goal-definition question (its
// link is on Goals), a ticket (a card on Progress), an open question and an answered one on that
// ticket (links in its peek), and an open review question whose page is committed on main.
// Gives the tab (p), the port, the ids, and helpers: dt (the kit CLI; role null is the owner), load
// (a fresh visit), shown, onPage, size.
// True once an element's box reads the same twice running (until polls 100 ms apart): the page slides back over --dur
// after the panel closes, and a click at a box read a moment before lands beside the button.
export const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;
// the panel open and at rest, and the Threads button still (a click takes its centre once: kit-100)
// kit-712 (dashboard-shell@4): Threads is a button of the Inbox filter, under the Inbox tab the panel opens on
export const THREADS_TAB = '#th-pane .seg [data-thf="threads"]';
export const PANEL_STILL = `document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none' && ${STEADY(THREADS_TAB)}`;
export async function pagesFixture(t, name, { records = true } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `devteam-dash-${name}-`));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  // DEVTEAM_BOX stays (lib/kit.mjs sets it off): the kit under test sees no box, as on a CI runner, even
  // on a machine that is one (its owner saves would otherwise need the box's gateway)
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, name);
  const ids = {};
  // the supervisor's commands, and the owner's (no role)
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  if (records) {
    const rate = ['--stake', '1', '--urgency', '1'];
    fs.mkdirSync(path.join(root, 'review'));
    fs.writeFileSync(path.join(root, 'review/page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head>\n<body>\n<p>Look.</p>\n</body></html>\n');
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'add', '-A'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'the project'], { cwd: root });
    ids.ticket = 'ch-01-small';
    dt(['ticket', 'add', ids.ticket, '--json', JSON.stringify({ title: 'small', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['small/**'], done_when: ['the small check passes'], notes: 'turns on small' })]);
    const origin = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim();
    ids.goal = dt(['goal', 'add', '--title', 'Launch checkout', '--outcome', 'admins pay alone', '--from', origin]);
    ids.goalQ = dt(['ask', '--kind', 'goal-definition', '--goal', ids.goal, '--question', 'What is the measure?', ...rate]);
    ids.open = dt(['ask', '--question', 'Which way?', '--ticket', ids.ticket, '--choices', '[{"label":"Left"},{"label":"Right"}]', ...rate]);
    ids.answered = dt(['ask', '--question', 'Ship it?', '--ticket', ids.ticket, '--choices', '[{"label":"Yes"},{"label":"No"}]', ...rate]);
    dt(['answer', ids.answered, 'Yes'], null);
    ids.review = dt(['ask', '--kind', 'review', '--question', 'Does it look right?', '--ref', 'main', '--page', 'review/page.html', ...rate]);
  }
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  // no classic scrollbar: innerWidth is the window's right edge
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  // p.ev while a navigation may be under way: an evaluate that lands as the old document goes (or before
  // the new one has a context) is "not yet", not a failure
  const evNav = (expr) => p.ev(expr).catch((e) => { if (/navigated or closed|Cannot find context|context was destroyed|Execution context/i.test(e.message)) return false; throw e; });
  // and loaded (kit-784): until the load event, Chrome makes a script's hash change with no user gesture (every
  // p.ev here) replace the entry rather than add one, so a Back or a close after it would land off the page
  const drawn = () => until(() => evNav("location.protocol === 'http:' && document.readyState === 'complete' && !!document.querySelector('main') && !document.querySelector('main.waiting')"), 'the dashboard drawn');
  // a fresh visit: a new document, so its first route is a cold one
  const load = async (hash) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await until(() => evNav("location.href === 'about:blank'"), 'about:blank');
    await p.send('Page.navigate', { url: url(hash) });
    await drawn();
  };
  // a reload: the old document marked, then a new one (without the mark) drawn
  const reload = async () => {
    await p.ev('window.__unloaded = false');
    await p.send('Page.reload');
    await until(() => evNav('window.__unloaded === undefined'), 'the reload');
    await drawn();
  };
  const shown = () => p.ev("[...document.querySelectorAll('main > section[data-page]')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.dataset.page)");
  const onPage = (id) => until(async () => JSON.stringify(await shown()) === JSON.stringify([id]) && await p.ev(`location.hash === ${JSON.stringify(`#${id}`)}`), `page ${id} alone`);
  return { p, port, root, ids, dt, size, url, drawn, load, reload, shown, onPage };
}
