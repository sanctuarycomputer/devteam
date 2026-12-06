import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PORTS, bareProject, dashboardOnFreePort, line } from './kit.mjs';
import { openChrome } from './chrome.mjs';

// The helpers test/dashboard-overview-goals.test.mjs and its split files share, moved verbatim from test/dashboard-overview-goals.test.mjs
// (kit-225).

// 14 days in kit-84's shape, oldest first, today (UTC) last: a busy day (index 5, five items), a failed
// one (index 12), quiet days, and today with two items
export function upkeepDaysFixture(now = new Date()) {
  const day0 = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const items = (ws) => ws.map((words, i) => ({ kind: 'chore', ref: `c-${i}`, words, at: new Date(day0).toISOString() }));
  return Array.from({ length: 14 }, (_, i) => {
    const starts_at = new Date(day0 - (13 - i) * 864e5).toISOString();
    if (i === 5) return { starts_at, items: items(['a chore', 'a retro', 'a kit sync', 'a CI fix', 'a trial']), failed: false };
    if (i === 12) return { starts_at, items: items(['ran the retro']), failed: true };
    if (i === 13) return { starts_at, items: items(['fixed CI on main', 'synced the kit']), failed: false };
    return { starts_at, items: [], failed: false };
  });
}

// hello's pulse: 84 days of commits (P16), the state the header's pill shows
export const pulseFixture = () => ({ state: 'waiting', activity: Array.from({ length: 84 }, (_, i) => (i * 7) % 5), last_activity: new Date(Date.now() - 120000).toISOString() });

// Run in each load before the page's own: the 10 s refresh at 300 ms and a poll counter; every POST to
// /api/ recorded; window.__patchData deep-merged into /api/data, __patchHello into /api/hello and
// __patchThreads into /api/threads (an object merges key by key, anything else replaces); and
// window.__failHello = true makes /api/hello fail (P11). The patches start as given here and a test
// changes them in the page.
export function initScript({ data = {}, hello = {}, threads = {}, failHello = false } = {}) {
  return `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  window.__polls = 0;
  window.__posts = [];
  window.__patchData = ${JSON.stringify(data)};
  window.__patchHello = ${JSON.stringify(hello)};
  window.__patchThreads = ${JSON.stringify(threads)};
  window.__failHello = ${JSON.stringify(failHello)};
  const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const merge = (a, b) => { if (!plain(b)) return a; for (const [k, v] of Object.entries(b)) a[k] = plain(v) && plain(a[k]) ? merge({ ...a[k] }, v) : v; return a; };
  const json = (r, body) => new Response(JSON.stringify(body), { status: r.status, statusText: r.statusText, headers: r.headers });
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    if (method === 'POST' && url.startsWith('/api/')) window.__posts.push({ url, body: (() => { try { return JSON.parse(o.body || 'null'); } catch { return o.body; } })() });
    if (method === 'GET' && url.startsWith('/api/hello') && window.__failHello) return new Response('{"error":"down"}', { status: 503, headers: { 'content-type': 'application/json' } });
    const r = await real(u, o);
    if (method !== 'GET' || !r.ok) return r;
    if (url.startsWith('/api/data')) { window.__polls++; return json(r, merge(await r.json(), window.__patchData)); }
    if (url.startsWith('/api/hello')) return json(r, merge(await r.json(), window.__patchHello));
    if (url.startsWith('/api/threads')) return json(r, merge(await r.json(), window.__patchThreads));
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

// The fixture project, seeded with the kit's own commands (as supervisor, or as the owner where the owner
// acts), and log lines by hand where no command writes them (a worker's phase). Goals:
// g0 a draft being defined; g1 ready, one feature, two tickets, one in phase blocked and one held (full);
// g2 ready, one ticket blocked and one moving (partial); g3 ready, at its target, one ticket moving
// (nothing waiting); g4 met; g5 let go; g6 a draft whose design waits on the owner's approval (an open
// goal-approval question). Three open questions in all: g6's approval and two others (P14).
export const XSS_MEASURE = '<img src=x id=probe-xss>';

export function goalsFixture(base, name = 'overview-goals') {
  const root = bareProject(base, name);
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 48), DEVTEAM_PORT_BASE: String(PORTS + 49), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const mk = (args, role) => dt(args, role).split('\n')[0].trim();
  const OWNER = null;
  const reading = path.join(base, `${name}-g3-reading`);
  fs.writeFileSync(reading, '5\n');
  const O = mk(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']);
  const full = (title, priority, check = 'echo 5', measure = 'self-serve share') => ['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', measure, '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', check, '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', 'prices defined', '--priority', String(priority), '--from', O];
  const ms = JSON.stringify([{ title: 'Most admins pay alone', target: 80, preconditions: [1, 2], tickets: 2 }]);
  const ids = {};
  ids.g0 = mk(['goal', 'add', '--title', 'Faster onboarding', '--outcome', 'new admins set up alone', '--from', O]);
  ids.g1 = mk(full('Admins pay alone', 1));
  ids.g2 = mk(full('Receipts for every payment', 2));
  ids.g3 = mk(full('Invoices in one click', 3, `cat ${reading}`));
  // g6: its first precondition is "the registry is complete", so its card carries the registry attestation line
  ids.g6 = mk([...full('Refunds without support', 4), '--registry-precondition', '1']);
  // g4's measure is markup, as log text can be: the page shows it as text (never an element)
  ids.g4 = mk(full('Cards on file', 5, 'echo 5', XSS_MEASURE));
  ids.g5 = mk(full('A hosted billing page', 6));
  for (const g of ['g1', 'g2', 'g3', 'g4', 'g6']) {
    dt(['goal', 'reading', ids[g], '--run']);
    dt(['goal', 'set', ids[g], '--milestones', ms]);
  }
  for (const g of ['g1', 'g2', 'g3', 'g4']) dt(['goal', 'decide', ids[g], 'approve', '--force', '--notes', 'go'], OWNER);
  dt(['goal', 'status', ids.g4, 'met', '--force'], OWNER);
  dt(['goal', 'decide', ids.g5, 'let-go', '--notes', 'the processor\'s page covers it'], OWNER);
  dt(['goal', 'impact', ids.g1, '3', '--rationale', 'moves the number the strategy watches']);
  // g6: its design up for the owner's approval
  ids.qApprove = mk(['ask', '--kind', 'goal-approval', '--goal', ids.g6, '--question', 'Approve the refunds design?', '--links', JSON.stringify([{ title: 'The refunds design', path: 'docs/devteam/project/designs/refunds.md' }]), '--stake', '2', '--urgency', '2']);
  // the work: a feature each for g1, g2 and g3
  const feature = (slug, g) => dt(['feature', 'add', slug, '--json', JSON.stringify({ title: slug, goals: [ids[g]], design: `project/designs/${slug}.md`, notes: 'one page', preconditions: [`${ids[g]}#1`, `${ids[g]}#2`], stories: [{ id: `${slug.toUpperCase()}-S1`, text: `${slug} works`, release: 'v0.2.0' }] })]);
  const ticket = (id, feat, title) => dt(['ticket', 'add', id, '--json', JSON.stringify({ title, feature: feat, component: feat, kind: 'build', size: 'S', risk: 'normal', serves: [`${feat.toUpperCase()}-S1`], depends_on: [], touches: [`${feat}/${id}/**`], done_when: [`${title} works`] })]);
  feature('pay', 'g1'); feature('receipts', 'g2'); feature('invoices', 'g3');
  ids.t1a = 'pay-01-form'; ids.t1b = 'pay-02-capture'; ids.t2a = 'receipts-01-mail'; ids.t2b = 'receipts-02-pdf'; ids.t3a = 'invoices-01-button';
  ticket(ids.t1a, 'pay', 'the card form'); ticket(ids.t1b, 'pay', 'card capture');
  ticket(ids.t2a, 'receipts', 'mail the receipt'); ticket(ids.t2b, 'receipts', 'a receipt as a PDF');
  ticket(ids.t3a, 'invoices', 'the invoice button');
  dt(['ticket', 'set', ids.t1b, '--json', JSON.stringify({ held: 'until the processor is chosen', held_for: ['external:the processor choice'], held_until: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) })]);
  // a worker's phase line, as the worker writes it (no command does): t1a and t2a are blocked
  const logDir = path.join(root, 'docs/devteam/run/log');
  fs.mkdirSync(logDir, { recursive: true });
  const T0 = Date.now();
  for (const [i, t] of [ids.t1a, ids.t2a].entries()) {
    const at = new Date(T0 - 60000 * (i + 1));
    fs.appendFileSync(path.join(logDir, `${t}.jsonl`), line({ op: 'new', type: 'phase', to: 'blocked', from: 'build', id: `h-${at.toISOString().slice(0, 10).replace(/-/g, '')}-${at.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${t}`, at: at.toISOString(), by: t }));
  }
  // two more open questions
  ids.q1 = mk(['ask', '--question', 'Which processor?', '--choices', '[{"label":"Stripe"},{"label":"Adyen"}]', '--stake', '3', '--urgency', '3']);
  ids.q2 = mk(['ask', '--question', 'Keep receipts a year?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--stake', '1', '--urgency', '1']);
  // g3 reaches its target
  fs.writeFileSync(reading, '90\n');
  dt(['goal', 'reading', ids.g3, '--run']);
  return { root, env, ids, dt };
}

// /api/data shows what the fixture seeded, before any browser opens
export async function checkSeeded(port, ids) {
  const d = await (await fetch(`http://127.0.0.1:${port}/api/data`)).json();
  const g = (k) => d.ooda.goals.find((x) => x.id === ids[k]);
  assert.deepEqual(['g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6'].map((k) => g(k)?.status), ['draft', 'ready', 'ready', 'ready', 'met', 'abandoned', 'draft']);
  assert.ok(g('g0').check.definition.length, 'g0 is being defined');
  assert.ok(g('g3').at_target, 'g3 at its target');
  assert.ok(g('g1').impact, 'g1 has an impact');
  const t = (k) => d.tickets.find((x) => x.id === ids[k]);
  assert.equal(t('t1a').phase, 'blocked');
  assert.ok(t('t1b').held, 't1b held');
  assert.equal(t('t2a').phase, 'blocked');
  assert.equal(t('t2b').phase, null);
  assert.equal(d.questions.length, 3, 'three open questions');
  assert.ok(d.questions.some((q) => q.id === ids.qApprove && q.kind === 'goal-approval' && q.goal === ids.g6), 'g6\'s approval is open');
  assert.ok(d.upkeep, 'Upkeep');
  return d;
}

// The dashboard on the fixture, Chrome on it with the init script, at a size: { p, soon, dash, port, go,
// reload }. later is the test's cleanup(t), so all of it is stopped before the fixture is removed.
export async function openOn(later, root, env, { width = 1440, height = 900, init = {} } = {}) {
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript(init) });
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

export const DATA_PATCH = () => ({ upkeep_days: upkeepDaysFixture() });
