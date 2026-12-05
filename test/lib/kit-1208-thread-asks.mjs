// kit-1208: thread-asks' project, page and helpers, shared by test/thread-asks*.test.mjs (moved from
// test/thread-asks.test.mjs as it was; fixture() takes the parts a test builds, open() the row it waits for).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';

// A wait on a condition in the page: an evaluation that throws is "not yet"; timed out, it says what it waited for.
export const soonIn = (p, ms = 30000) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}; at ${await p.ev('location.href').catch(() => '?')}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};
// A wait on a condition outside the page (the log, through the kit's commands), with a bound.
export const until = async (f, what, ms = 30000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
};

export const CH3 = (a, b, c) => JSON.stringify([{ label: a, detail: `${a}, in a line.` }, { label: b, detail: `${b}, in a line.` }, { label: c, detail: `${c}, in a line.` }]);
// The project, made as the supervisor and the owner would.
//   T3  a thread with no subject (so in the panel) where the supervisor asked three questions (Q1 Q2 Q3) after a reply,
//       then wrote one more turn
//   TP  a thread with one open ask (QP) and a live proposal
//   To  a thread with no ask
//   TS  a thread asking QS, and QI the same question in the Inbox (its own row, kit-715's view), for what each sends
//   TG  a thread asking GA's goal approval (QG), with a live proposal; TG2 asking GA2's (QG2), none; TB asking GB's (QB)
//   TM  a thread asking three (M1 M2 M3), M1 and M3 answered from the terminal: "Question 2 of 3" above two You picked
// kit-1208: parts names the items a test reads (and the siblings its negative and count checks need), each made in
// today's order by today's commands; a goal left out still takes its priority, so every kept goal's is today's. The
// base (the commit, o and G) is always made. Every item: ALL.
export const ALL = ['T3', 'TP', 'To', 'TS', 'QI', 'TG', 'TG2', 'TB', 'TM'];
export function fixture(root, env, parts = ALL) {
  const want = (k) => parts.includes(k);
  const run = (args, role) => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout;
  };
  const dt = (args, role = 'supervisor') => run(args, role).trim().split('\n')[0].trim();
  const own = (args) => dt(args, null);
  const id = (s, re) => s.match(re)?.[0] ?? s;
  const git = (args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, stdio: 'pipe' });
  git(['add', '-A']);
  git(['commit', '-qm', 'fixture', '--allow-empty']);
  const o = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']);
  let pri = 0;
  const goal = (title, now = 0) => { const g = id(dt(['goal', 'add', '--priority', String(++pri), '--title', title, '--outcome', `${title} holds`, '--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'prod', '--check', `echo ${now}`, '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', 'b', '--from', o]), /g-\S+/); dt(['goal', 'reading', g, '--run']); return g; };
  const G = goal('Launch checkout');
  const RATE = ['--goal', G, '--stake', '1', '--urgency', '1'];
  const thread = (words) => id(own(['thread', 'new', words]), /t-\S+/);
  const ask = (t, q, choices, rec, more = []) => id(dt(['thread', 'ask', t, '--question', q, '--choices', choices, '--recommendation', rec, ...RATE, '--off-subject', 'the thread settles it', ...more]), /q-\S+/);
  let T3 = null, Q1 = null, Q2 = null, Q3 = null;
  if (want('T3')) {
    T3 = thread('Define the checkout goal');
    dt(['thread', 'reply', T3, 'Three things to settle first.', '--no-ask', 'the questions follow, each asked on its own']);
    Q1 = ask(T3, 'Which processor?', CH3('Stripe', 'Adyen', 'Mollie'), 'Stripe', ['--confidence', '0.8']);
    Q2 = ask(T3, 'Which currency first?', CH3('EUR', 'USD', 'GBP'), 'EUR');
    Q3 = ask(T3, 'Ship on Friday?', CH3('Yes', 'No', 'Next week'), 'Yes');
    // a turn after the asks: an answer's card lands after it (where it was answered), not at Q1's ask before it
    dt(['thread', 'reply', T3, 'Take your time with these.', '--no-ask', 'the three are asked above', '--refs', `question:${Q1}`]);
  }
  let TP = null, QP = null;
  if (want('TP')) {
    TP = thread('Name the release');
    QP = ask(TP, 'Call it v1?', CH3('v1', 'v0.9', 'beta'), 'v1');
    dt(['thread', 'ready', TP, '--outcome', 'Named v1']);
  }
  const To = want('To') ? thread('Is the build green?') : null;
  let TS = null, QS = null;
  if (want('TS')) {
    TS = thread('Pick a processor in the thread');
    QS = ask(TS, 'Which processor?', CH3('Stripe', 'Adyen', 'Mollie'), 'Stripe', ['--confidence', '0.8']);
  }
  const QI = want('QI') ? dt(['ask', '--question', 'Which processor?', '--choices', CH3('Stripe', 'Adyen', 'Mollie'), '--recommendation', 'Stripe', '--confidence', '0.8', ...RATE]) : null;
  const draft = (title) => { const g = goal(title, 5); dt(['goal', 'set', g, '--milestones', JSON.stringify([{ title: `${title}, mostly`, target: 0, preconditions: [1, 2], tickets: 2 }])]); return g; };
  const approval = (t, g, title) => id(dt(['thread', 'ask', t, '--kind', 'goal-approval', '--goal', g, '--question', `Approve the ${title} design?`, '--recommendation', 'Yes', '--links', JSON.stringify([{ title: 'The design', path: 'docs/devteam/project/designs/x.md' }]), '--stake', '1', '--urgency', '1', '--off-subject', 'the thread drafts it']), /q-\S+/);
  let GA = null, TG = null, QG = null;
  if (want('TG')) {
    GA = draft('Admins pay alone'), TG = thread('Draft the admins goal'), QG = approval(TG, GA, 'Admins pay alone');
    dt(['thread', 'ready', TG, '--outcome', 'The admins goal is drafted']);
  } else pri++;
  let GA2 = null, TG2 = null, QG2 = null;
  if (want('TG2')) GA2 = draft('Teams pay alone'), TG2 = thread('Draft the teams goal'), QG2 = approval(TG2, GA2, 'Teams pay alone');
  else pri++;
  let GB = null, TB = null, QB = null;
  if (want('TB')) GB = draft('Owners pay alone'), TB = thread('Draft the owners goal'), QB = approval(TB, GB, 'Owners pay alone');
  else pri++;
  let TM = null, M1 = null, M2 = null, M3 = null;
  if (want('TM')) {
    TM = thread('Settle the launch');
    M1 = ask(TM, 'Which processor?', CH3('Stripe', 'Adyen', 'Mollie'), 'Stripe');
    M2 = ask(TM, 'Which currency first?', CH3('EUR', 'USD', 'GBP'), 'EUR', ['--context', 'Most early buyers pay in euros; the other two can follow a week later.']); // its context: the measured bar holds prose (.ctx)
    M3 = ask(TM, 'Ship on Friday?', CH3('Yes', 'No', 'Next week'), 'Yes');
    own(['answer', M1, 'Adyen']);
    own(['answer', M3, 'Next week']);
  }
  const goalStatus = (g) => JSON.parse(run(['goal', 'show', g, '--json'], null)).status;
  const threadOf = (t) => JSON.parse(run(['thread', 'show', t, '--json'], null));
  return { o, G, T3, Q1, Q2, Q3, TP, QP, To, TS, QS, QI, GA, TG, QG, GA2, TG2, QG2, GB, TB, QB, TM, M1, M2, M3, dt, own, goalStatus, threadOf };
}

// The page's script first: every POST to /api/ kept (url, body) in window.__posts; while window.__fake is set, such a POST
// is answered ok by the page itself and never reaches the server (so one question can be answered over and over).
const pageInit = `(() => {
  window.__posts = [];
  window.__fake = false;
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    if (String(o?.method || 'GET').toUpperCase() === 'POST' && url.startsWith('/api/')) {
      let body = null; try { body = JSON.parse(o.body); } catch {}
      window.__posts.push({ url, body });
      if (window.__fake) return new Response(JSON.stringify({ ok: true, out: '' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return real(u, o);
  };
})()`;

export async function open(t, parts = ALL, row = 'T3', hash = '#overview?th=inbox') {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-thread-asks-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'asks');
  const fx = fixture(root, env, parts);
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1440, 900);
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: pageInit });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
  const soon = soonIn(p);
  await soon(`typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open") && !!document.querySelector('#tl-list [data-feed="thread:${fx[row]}"]')`, 'the page, its threads, the panel and the feed');
  return { p, soon, size, fx, root, env, port };
}

// shown: laid out and not hidden by an ancestor
export const SEEN = '(el) => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]")';
export const seen = (sel) => `(${SEEN})(document.querySelector(${JSON.stringify(sel)}))`;
// the bottom of the open thread: the question it asks, as a bar of qAnswer's (id t-qa-<q>)
export const BAR = (q) => `#tl-card #tl-c-bar #t-qa-${q}`;
export const heading = (q) => `document.querySelector('${BAR(q)} .qv-head > b')?.textContent.trim() ?? null`;
export const text = (sel) => `(document.querySelector(${JSON.stringify(sel)})?.textContent ?? '').replace(/\\s+/g, ' ').trim()`;
// an element whose box is the same on two reads in a row
export const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;
// a press as the owner makes it: the control brought into view (inside the bar's own scroll too), then clicked
export const tap = async (P, sel) => {
  await P.soon(seen(sel), `${sel} shown`);
  await P.p.ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'nearest' }); void 0`);
  await P.soon(STEADY(sel), `${sel} at rest`);
  await P.p.click(sel);
};
export const typeIn = async (P, sel, words) => { await tap(P, sel); await P.p.type(words); };
// a thread opened from its row in the feed, as the owner would
export async function openThread(P, tid) {
  const row = `#tl-list [data-feed="thread:${tid}"]`;
  await P.soon(seen(row), `${tid}'s row`);
  await P.p.ev(`(() => { const r = document.querySelector('${row}'); r.scrollIntoView({ block: 'center' }); r.click(); })(); void 0`);
  await P.soon(`document.getElementById('tl-card')?.dataset.key === '${tid}' && (${SEEN})(document.getElementById('tl-card'))`, `${tid}'s card`);
  await P.p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
}
// the feed again, as Back in the pane gives it
export async function toFeed(P) {
  await P.p.ev(`thBack(); void 0`);
  await P.soon(seen('#tl-list'), 'the feed');
}
// the You picked cards in the open thread's chat, in order: the question above, the answer
export const PICKED = `[...document.querySelectorAll('#tl-c-turns .qa-picked')].filter((e) => (${SEEN})(e)).map((e) => ({ q: e.querySelector('.qa-pq')?.textContent.trim() ?? null, a: e.querySelector('.qa-pa')?.textContent.trim() ?? null }))`;
// every button in the thread's card that reads Approve, shown or not
export const APPROVE_BUTTONS = `[...document.querySelectorAll('#tl-card button')].filter((b) => /^\\s*Approve\\b/.test(b.textContent)).length`;

// a body as both copies send it: the question's id and seen hash put back as their names
export async function lastBody(P, k, qid) {
  await P.soon(`window.__posts.length > ${k}`, 'a post');
  const post = await P.p.ev('window.__posts[window.__posts.length - 1]');
  const hash = await P.p.ev(`DATA.questions.find((q) => q.id === ${JSON.stringify(qid)})?.hash ?? ''`);
  return JSON.parse(JSON.stringify(post).replaceAll(qid, '<q>').replaceAll(hash || '<none>', '<seen>'));
}
// the page loaded again, so no faked answer stays in its memory
export async function reload(P) {
  await P.p.ev('SAVING = 0; history.replaceState(null, "", "#overview?th=inbox"); void 0');
  await P.p.send('Page.reload', { ignoreCache: false });
  for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 300)); await P.p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
  await P.soon(`document.readyState === 'complete' && typeof DATA === "object" && DATA !== null && TL.have > 0 && !!document.querySelector('#tl-list [data-feed="thread:${P.fx.TS}"]')`, 'the page again');
  await P.p.ev('window.__fake = true; void 0');
}
// what one set of presses sends from a card: kit-715's view of QI (its Inbox row), or TS's pinned bottom for QS
export async function sent(P, where, steps) {
  const { fx } = P;
  await reload(P);
  let at;
  if (where === 'view') {
    const row = `#tl-list [data-feed="q:${fx.QI}"]`;
    await P.soon(seen(row), "QI's row");
    await P.p.ev(`document.querySelector('${row}').click(); void 0`);
    at = `#q-${fx.QI} .qv-bar`;
  } else {
    await openThread(P, fx.TS);
    at = BAR(fx.QS);
  }
  await P.soon(seen(at), `${where}'s answer`);
  for (const [k, v] of steps) {
    if (k === 'pick') await tap(P, `${at} input[data-pick][value="${v}"]`);
    if (k === 'note') await typeIn(P, `${at} textarea[data-q]`, v);
  }
  const k = await P.p.ev('window.__posts.length');
  await tap(P, `${at} button[data-answer]`);
  return lastBody(P, k, where === 'view' ? fx.QI : fx.QS);
}
