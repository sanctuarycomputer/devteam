// Questions in any thread (kit-716, design question-threads.md "Questions in any thread", owner decision D6): a thread
// where the supervisor asked questions with thread ask shows the oldest open one in its pinned bottom through kit-715's
// answer layout (qAnswer), headed "Question k of n"; each answer folds into the chat as a "You picked" card where it was
// answered, and the next open one takes the bottom; with none left, the reply box returns. Ask about this swaps to the
// thread's chat, Back returns to the open question. A goal drafted in a thread is approved only by its goal-approval
// question: Accept or Resolve on the thread approves nothing. Headless Chrome against a real dashboard on a project of its
// own, built with the kit's commands; skipped where Chrome can't be driven.
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { DEFAULTS, measureInPage } from './lib/measure.mjs';

// A wait on a condition in the page: an evaluation that throws is "not yet"; timed out, it says what it waited for.
const soonIn = (p, ms = 30000) => async (expr, what) => {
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
const until = async (f, what, ms = 30000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
};

const CH3 = (a, b, c) => JSON.stringify([{ label: a, detail: `${a}, in a line.` }, { label: b, detail: `${b}, in a line.` }, { label: c, detail: `${c}, in a line.` }]);
// The project, made as the supervisor and the owner would.
//   T3  a thread with no subject (so in the panel) where the supervisor asked three questions (Q1 Q2 Q3) after a reply,
//       then wrote one more turn
//   TP  a thread with one open ask (QP) and a live proposal
//   To  a thread with no ask
//   TS  a thread asking QS, and QI the same question in the Inbox (its own row, kit-715's view), for what each sends
//   TG  a thread asking GA's goal approval (QG), with a live proposal; TG2 asking GA2's (QG2), none; TB asking GB's (QB)
//   TM  a thread asking three (M1 M2 M3), M1 and M3 answered from the terminal: "Question 2 of 3" above two You picked
function fixture(root, env) {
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
  const T3 = thread('Define the checkout goal');
  dt(['thread', 'reply', T3, 'Three things to settle first.', '--no-ask', 'the questions follow, each asked on its own']);
  const Q1 = ask(T3, 'Which processor?', CH3('Stripe', 'Adyen', 'Mollie'), 'Stripe', ['--confidence', '0.8']);
  const Q2 = ask(T3, 'Which currency first?', CH3('EUR', 'USD', 'GBP'), 'EUR');
  const Q3 = ask(T3, 'Ship on Friday?', CH3('Yes', 'No', 'Next week'), 'Yes');
  // a turn after the asks: an answer's card lands after it (where it was answered), not at Q1's ask before it
  dt(['thread', 'reply', T3, 'Take your time with these.', '--no-ask', 'the three are asked above', '--refs', `question:${Q1}`]);
  const TP = thread('Name the release');
  const QP = ask(TP, 'Call it v1?', CH3('v1', 'v0.9', 'beta'), 'v1');
  dt(['thread', 'ready', TP, '--outcome', 'Named v1']);
  const To = thread('Is the build green?');
  const TS = thread('Pick a processor in the thread');
  const QS = ask(TS, 'Which processor?', CH3('Stripe', 'Adyen', 'Mollie'), 'Stripe', ['--confidence', '0.8']);
  const QI = dt(['ask', '--question', 'Which processor?', '--choices', CH3('Stripe', 'Adyen', 'Mollie'), '--recommendation', 'Stripe', '--confidence', '0.8', ...RATE]);
  const draft = (title) => { const g = goal(title, 5); dt(['goal', 'set', g, '--milestones', JSON.stringify([{ title: `${title}, mostly`, target: 0, preconditions: [1, 2], tickets: 2 }])]); return g; };
  const approval = (t, g, title) => id(dt(['thread', 'ask', t, '--kind', 'goal-approval', '--goal', g, '--question', `Approve the ${title} design?`, '--recommendation', 'Yes', '--links', JSON.stringify([{ title: 'The design', path: 'docs/devteam/project/designs/x.md' }]), '--stake', '1', '--urgency', '1', '--off-subject', 'the thread drafts it']), /q-\S+/);
  const GA = draft('Admins pay alone'), TG = thread('Draft the admins goal'), QG = approval(TG, GA, 'Admins pay alone');
  dt(['thread', 'ready', TG, '--outcome', 'The admins goal is drafted']);
  const GA2 = draft('Teams pay alone'), TG2 = thread('Draft the teams goal'), QG2 = approval(TG2, GA2, 'Teams pay alone');
  const GB = draft('Owners pay alone'), TB = thread('Draft the owners goal'), QB = approval(TB, GB, 'Owners pay alone');
  const TM = thread('Settle the launch');
  const M1 = ask(TM, 'Which processor?', CH3('Stripe', 'Adyen', 'Mollie'), 'Stripe');
  const M2 = ask(TM, 'Which currency first?', CH3('EUR', 'USD', 'GBP'), 'EUR', ['--context', 'Most early buyers pay in euros; the other two can follow a week later.']); // its context: the measured bar holds prose (.ctx)
  const M3 = ask(TM, 'Ship on Friday?', CH3('Yes', 'No', 'Next week'), 'Yes');
  own(['answer', M1, 'Adyen']);
  own(['answer', M3, 'Next week']);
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

async function open(t, hash = '#overview?th=inbox') {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-thread-asks-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'asks');
  const fx = fixture(root, env);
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
  await soon(`typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open") && !!document.querySelector('#tl-list [data-feed="thread:${fx.T3}"]')`, 'the page, its threads, the panel and the feed');
  return { p, soon, size, fx, root, env, port };
}

// shown: laid out and not hidden by an ancestor
const SEEN = '(el) => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]")';
const seen = (sel) => `(${SEEN})(document.querySelector(${JSON.stringify(sel)}))`;
// the bottom of the open thread: the question it asks, as a bar of qAnswer's (id t-qa-<q>)
const BAR = (q) => `#tl-card #tl-c-bar #t-qa-${q}`;
const heading = (q) => `document.querySelector('${BAR(q)} .qv-head > b')?.textContent.trim() ?? null`;
const text = (sel) => `(document.querySelector(${JSON.stringify(sel)})?.textContent ?? '').replace(/\\s+/g, ' ').trim()`;
// an element whose box is the same on two reads in a row
const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;
// a press as the owner makes it: the control brought into view (inside the bar's own scroll too), then clicked
const tap = async (P, sel) => {
  await P.soon(seen(sel), `${sel} shown`);
  await P.p.ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'nearest' }); void 0`);
  await P.soon(STEADY(sel), `${sel} at rest`);
  await P.p.click(sel);
};
const typeIn = async (P, sel, words) => { await tap(P, sel); await P.p.type(words); };
// a thread opened from its row in the feed, as the owner would
async function openThread(P, tid) {
  const row = `#tl-list [data-feed="thread:${tid}"]`;
  await P.soon(seen(row), `${tid}'s row`);
  await P.p.ev(`(() => { const r = document.querySelector('${row}'); r.scrollIntoView({ block: 'center' }); r.click(); })(); void 0`);
  await P.soon(`document.getElementById('tl-card')?.dataset.key === '${tid}' && (${SEEN})(document.getElementById('tl-card'))`, `${tid}'s card`);
  await P.p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
}
// the feed again, as Back in the pane gives it
async function toFeed(P) {
  await P.p.ev(`thBack(); void 0`);
  await P.soon(seen('#tl-list'), 'the feed');
}
// the You picked cards in the open thread's chat, in order: the question above, the answer
const PICKED = `[...document.querySelectorAll('#tl-c-turns .qa-picked')].filter((e) => (${SEEN})(e)).map((e) => ({ q: e.querySelector('.qa-pq')?.textContent.trim() ?? null, a: e.querySelector('.qa-pa')?.textContent.trim() ?? null }))`;
// every button in the thread's card that reads Approve, shown or not
const APPROVE_BUTTONS = `[...document.querySelectorAll('#tl-card button')].filter((b) => /^\\s*Approve\\b/.test(b.textContent)).length`;

test('thread asks: the oldest open question in the pinned bottom, each answer a You picked card, then the reply box', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  await t.test('A1 the feed row reads Asks you (1 of 3)', async () => {
    await soon(`${text(`#tl-list [data-feed="thread:${fx.T3}"] .th-last`)} === 'Asks you (1 of 3): Which processor?'`, "T3's row asking 1 of 3");
  });
  await t.test('A2 the oldest open question in the pinned bottom, headed Question 1 of 3, the reply box gone', async () => {
    await openThread(P, fx.T3);
    await soon(seen(BAR(fx.Q1)), "Q1 in T3's bottom");
    assert.equal(await p.ev(heading(fx.Q1)), 'Question 1 of 3', 'the heading');
    assert.match(await p.ev(text(BAR(fx.Q1))), /Which processor\?/, 'the question in the bottom');
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card').closest('#th-body')) && document.querySelector('${BAR(fx.Q1)}').closest('#tl-c-bar') !== null`), true, "the bottom is the card's pinned bar");
    assert.deepEqual(await p.ev(`[...document.querySelectorAll('${BAR(fx.Q1)} input[data-pick]')].map((r) => r.value + (r.checked ? '*' : ''))`), ['Stripe*', 'Adyen', 'Mollie', '__other'], "kit-715's choices, the recommended one picked, Something else");
    assert.equal(await p.ev(seen('#tl-c-text')), false, 'no reply box while it asks');
    assert.equal(await p.ev(seen(BAR(fx.Q2))) || await p.ev(seen(BAR(fx.Q3))), false, 'one question at a time');
    assert.equal(await p.ev(`!!document.querySelector('#tl-c-turns [data-qcard]')`), false, 'no question card in the chat');
  });
  await t.test('A3 answered: posted, a You picked card where it was answered, Question 2 of 3, the row Asks you (2 of 3)', async () => {
    const k = await p.ev('window.__posts.length');
    await tap(P, `${BAR(fx.Q1)} input[data-pick][value="Adyen"]`);
    await tap(P, `${BAR(fx.Q1)} button[data-answer]`);
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/answer' && x.body?.id === '${fx.Q1}' && x.body.choice === 'Adyen')`, "Q1's answer posted");
    await soon(`${PICKED}.length === 1`, 'one You picked card');
    assert.deepEqual(await p.ev(PICKED), [{ q: 'Which processor?', a: 'You picked: Adyen' }], 'the question above, the pick');
    assert.equal(await p.ev(`(() => { const c = document.querySelector('#tl-c-turns .qa-picked'); const t = c.closest('.tl-turn'); return !t.nextElementSibling || t.nextElementSibling.classList.contains('tl-typing'); })()`), true, 'folded in where it was answered: after every turn before it');
    assert.match(await p.ev(`(() => { const t = document.querySelector('#tl-c-turns .qa-picked').closest('.tl-turn').previousElementSibling; return t ? t.textContent : ''; })()`), /Take your time with these\./, 'after the turn written after Q1 was asked');
    assert.equal(await p.ev(`(() => { const c = document.querySelector('#tl-c-turns .qa-picked'), q = c.querySelector('.qa-pq'), a = c.querySelector('.qa-pa'); return q.getBoundingClientRect().bottom <= a.getBoundingClientRect().top + 1 && parseFloat(getComputedStyle(q).fontSize) < parseFloat(getComputedStyle(a).fontSize); })()`), true, 'the question in small type above the pick');
    await soon(seen(BAR(fx.Q2)), "Q2 in T3's bottom");
    assert.equal(await p.ev(heading(fx.Q2)), 'Question 2 of 3', 'the heading');
    await until(() => fx.threadOf(fx.T3).questions.find((q) => q.id === fx.Q1).status === 'answered', "Q1 answered in the log");
    await toFeed(P);
    await soon(`${text(`#tl-list [data-feed="thread:${fx.T3}"] .th-last`)} === 'Asks you (2 of 3): Which currency first?'`, "T3's row asking 2 of 3");
  });
  await t.test('A4 Ask about this swaps to the chat (the reply box, Back at its top left); Back returns to the open question', async () => {
    await openThread(P, fx.T3);
    await soon(seen(BAR(fx.Q2)), 'Q2 again');
    await tap(P, `${BAR(fx.Q2)} [data-qa-chat]`);
    await soon(`${seen('#tl-c-text')} && !${seen(BAR(fx.Q2))}`, "the thread's chat");
    const r = await p.ev(`(() => { const b = document.querySelector('#tl-c-bar [data-qa-back]'), bar = document.getElementById('tl-c-bar'); if (!b || !(${SEEN})(b)) return null; const x = b.getBoundingClientRect(), y = bar.getBoundingClientRect(); return { dl: x.left - y.left, dt: x.top - y.top }; })()`);
    assert.ok(r && r.dl < 24 && r.dt < 24, `Back at the bar's top left: ${JSON.stringify(r)}`);
    await tap(P, '#tl-c-bar [data-qa-back]');
    await soon(`${seen(BAR(fx.Q2))} && !${seen('#tl-c-text')}`, 'the open question again');
    assert.equal(await p.ev(heading(fx.Q2)), 'Question 2 of 3');
  });
  await t.test('A5 after the last, the reply box returns, the chat holding three You picked cards', async () => {
    await tap(P, `${BAR(fx.Q2)} button[data-answer]`);
    await soon(seen(BAR(fx.Q3)), 'Q3');
    assert.equal(await p.ev(heading(fx.Q3)), 'Question 3 of 3');
    await tap(P, `${BAR(fx.Q3)} input[data-pick][value="Next week"]`);
    await tap(P, `${BAR(fx.Q3)} button[data-answer]`);
    await soon(`${seen('#tl-c-text')} && !document.querySelector('#tl-card .qv-bar')`, 'the reply box, no question left');
    assert.deepEqual(await p.ev(PICKED), [{ q: 'Which processor?', a: 'You picked: Adyen' }, { q: 'Which currency first?', a: 'You picked: EUR' }, { q: 'Ship on Friday?', a: 'You picked: Next week' }]);
  });
  await t.test('A6 a thread with an open ask and a live proposal opens on the ask', async () => {
    await toFeed(P);
    await openThread(P, fx.TP);
    await soon(seen(BAR(fx.QP)), "QP in TP's bottom");
    assert.equal(await p.ev(heading(fx.QP)), 'Question 1 of 1');
    assert.equal(await p.ev(seen('#tl-c-ready .tl-ready')), false, 'not the resolve side');
    // answered, the last: the live proposal's resolve side (Call 7, as the artifact's askAdvance)
    await tap(P, `${BAR(fx.QP)} button[data-answer]`);
    await soon(`${seen('#tl-c-ready .tl-ready')} && !document.querySelector('#tl-card .qv-bar')`, 'the resolve side after the last answer');
    assert.equal(await p.ev(text('#tl-c-ready .cb-row > button')), 'Accept');
  });
  await t.test('A9 an answered review or secrets question stays as the chat drew it, never a You picked card', async () => {
    // once answered it leaves DATA.questions; its kind is read from the page's answered list
    const r = await p.ev(`(() => {
      const rows = [{ id: 'q-a9-review', kind: 'review', question: 'Review it?', answer: 'Approve', channel: 'dashboard', answered_at: new Date().toISOString() },
        { id: 'q-a9-secret', kind: 'owner-action', secrets: ['TOKEN'], question: 'Set the token?', answer: 'Done', channel: 'dashboard', answered_at: new Date().toISOString() }];
      DATA.ooda.answered = [...(DATA.ooda.answered || []), ...rows];
      try {
        return rows.map((x) => qaTurn({ questions: [{ id: x.id, kind: x.kind, question: x.question, status: 'answered', answer: x.answer, channel: 'dashboard', answered_at: x.answered_at }] }, { question: x.id }));
      } finally { DATA.ooda.answered = DATA.ooda.answered.filter((x) => !rows.includes(x)); }
    })()`);
    assert.deepEqual(r, [null, null], 'drawn as today (tlQuestion), not folded');
  });
  await t.test('A8 a question arriving while the owner is on the resolve side leaves it there, with Back to the question', async () => {
    // TP is open on its resolve side (A6); the supervisor asks again (Call 2: the bar stays, and shows Back)
    const Q = fx.dt(['thread', 'ask', fx.TP, '--question', 'Tag it today?', '--choices', CH3('Yes', 'No', 'Monday'), '--recommendation', 'Yes', '--goal', fx.G, '--stake', '1', '--urgency', '1', '--off-subject', 'the thread settles it']).match(/q-\S+/)[0];
    await soon(`${seen('#tl-c-bar [data-qa-back]')} && (DATA?.questions || []).some((q) => q.id === '${Q}')`, 'Back to the arriving question');
    assert.equal(await p.ev(seen('#tl-c-ready .tl-ready')), true, 'still the resolve side');
    assert.equal(await p.ev(seen(BAR(Q))), false, 'the question waits behind Back');
    await tap(P, '#tl-c-bar [data-qa-back]');
    await soon(seen(BAR(Q)), 'the arriving question in the bottom');
    assert.equal(await p.ev(heading(Q)), 'Question 2 of 2');
  });
  await t.test('A7 a thread with no ask is as before: the reply box and Resolve', async () => {
    await toFeed(P);
    await openThread(P, fx.To);
    await soon(`${seen('#tl-c-text')} && ${seen('#tl-c-acts [data-tl-resolve]')}`, "To's reply box and Resolve");
    assert.equal(await p.ev(`!!document.querySelector('#tl-card .qv-bar')`), false, 'no question bar');
  });
});

// a body as both copies send it: the question's id and seen hash put back as their names
async function lastBody(P, k, qid) {
  await P.soon(`window.__posts.length > ${k}`, 'a post');
  const post = await P.p.ev('window.__posts[window.__posts.length - 1]');
  const hash = await P.p.ev(`DATA.questions.find((q) => q.id === ${JSON.stringify(qid)})?.hash ?? ''`);
  return JSON.parse(JSON.stringify(post).replaceAll(qid, '<q>').replaceAll(hash || '<none>', '<seen>'));
}
// the page loaded again, so no faked answer stays in its memory
async function reload(P) {
  await P.p.ev('SAVING = 0; history.replaceState(null, "", "#overview?th=inbox"); void 0');
  await P.p.send('Page.reload', { ignoreCache: false });
  for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 300)); await P.p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
  await P.soon(`document.readyState === 'complete' && typeof DATA === "object" && DATA !== null && TL.have > 0 && !!document.querySelector('#tl-list [data-feed="thread:${P.fx.TS}"]')`, 'the page again');
  await P.p.ev('window.__fake = true; void 0');
}
// what one set of presses sends from a card: kit-715's view of QI (its Inbox row), or TS's pinned bottom for QS
async function sent(P, where, steps) {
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

test('thread asks sends what it shows: the pinned bottom posts the body kit-715\'s question view posts', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  await P.p.ev('window.__fake = true; void 0');
  for (const [name, steps] of [
    ['B1 a picked choice', [['pick', 'Adyen']]],
    ['B2 Something else, with words', [['pick', '__other'], ['note', 'Use Braintree instead']]],
    ['B3 a choice and a note', [['pick', 'Mollie'], ['note', 'cheaper in the EU']]],
  ]) {
    await t.test(name, async () => {
      const view = await sent(P, 'view', steps);
      const bottom = await sent(P, 'bottom', steps);
      assert.equal(view.url, '/api/answer', "the view's post");
      assert.deepEqual(bottom, view, 'the same body');
    });
  }
});

test('thread asks goal: a goal approval asked in a thread approves only by its own question', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  const before = { GA: fx.goalStatus(fx.GA), GA2: fx.goalStatus(fx.GA2) };
  await t.test('G1 Approve, Refine and Let go in the pinned bottom; no button on the thread reads Approve', async () => {
    await openThread(P, fx.TG);
    await soon(seen(BAR(fx.QG)), "QG in TG's bottom");
    assert.deepEqual(await p.ev(`[...document.querySelectorAll('${BAR(fx.QG)} input[data-pick]')].map((r) => r.value)`), ['Approve', 'Refine', 'Let go']);
    assert.equal(await p.ev(APPROVE_BUTTONS), 0, 'no Approve button');
  });
  await t.test('G2 Accept on the thread resolves it and leaves the goal as it was', async () => {
    await tap(P, `${BAR(fx.QG)} [data-qa-chat]`);
    await tap(P, '#tl-c-acts [data-tl-resolve]');
    await soon(seen('#tl-c-ready .cb-row > button'), 'the resolve side');
    assert.equal(await p.ev(text('#tl-c-ready .cb-row > button')), 'Accept');
    assert.equal(await p.ev(APPROVE_BUTTONS), 0, 'no Approve button');
    await tap(P, '#tl-c-ready .cb-row > button');
    await until(() => fx.threadOf(fx.TG).status === 'resolved', 'TG resolved');
    assert.equal(fx.goalStatus(fx.GA), before.GA, "GA's status unchanged");
  });
  await t.test('G3 Resolve with an outcome typed leaves the goal as it was', async () => {
    await toFeed(P);
    await openThread(P, fx.TG2);
    await soon(seen(BAR(fx.QG2)), "QG2 in TG2's bottom");
    await tap(P, `${BAR(fx.QG2)} [data-qa-chat]`);
    await tap(P, '#tl-c-acts [data-tl-resolve]');
    await typeIn(P, '#tl-outcome', 'Drafted, approve it later');
    assert.equal(await p.ev(APPROVE_BUTTONS), 0, 'no Approve button');
    assert.equal(await p.ev(text('#tl-c-ready .cb-row > button')), 'Resolve');
    await tap(P, '#tl-c-ready .cb-row > button');
    await until(() => fx.threadOf(fx.TG2).status === 'resolved', 'TG2 resolved');
    assert.equal(fx.goalStatus(fx.GA2), before.GA2, "GA2's status unchanged");
  });
  await t.test('G4 Approve in its own question runs goal decide', async () => {
    await toFeed(P);
    await openThread(P, fx.TB);
    await soon(seen(BAR(fx.QB)), "QB in TB's bottom");
    const k = await p.ev('window.__posts.length');
    await tap(P, `${BAR(fx.QB)} input[data-pick][value="Approve"]`);
    await tap(P, `${BAR(fx.QB)} button[data-answer]`);
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/goal-decide' && x.body?.id === '${fx.GB}' && x.body.verdict === 'approve')`, 'goal decide posted');
    await until(() => fx.goalStatus(fx.GB) !== fx.goalStatus(fx.GA2) && fx.goalStatus(fx.GB) === 'ready', 'GB approved (ready, devteam.mjs goal decide)');
  });
});

test('thread asks measure: Question 2 of 3 above two You picked cards, at three sizes, light and dark', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  await openThread(P, fx.TM);
  // measure.mjs skips .no-shell regions (the thread card is one) and what a scrolling or clipping container holds; as
  // compound-box's measure does, .no-shell is judged here, and each clipping ancestor of the bar and the chat is fixed
  // at its own width with its overflow visible for the measure, then put back. What lies outside the thread card is
  // marked out for the measure (task-6 review F1: every failure inside the card counts, not only named classes)
  const IGNORE = DEFAULTS.ignore.replace(', .no-shell', '');
  assert.notEqual(IGNORE, DEFAULTS.ignore, '.no-shell taken out of the ignore list');
  const OPTS = JSON.stringify({ ...DEFAULTS, view: '#no-such-view', inbox: '#no-such-inbox', ignore: `${IGNORE}, .ta-out` });
  const expose = `(() => {
    window.__exposed = [];
    for (const from of ['#tl-c-bar', '#tl-c-turns']) for (let x = document.querySelector(from)?.parentElement; x && x !== document.body; x = x.parentElement) {
      if (!/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX) || window.__exposed.some(([y]) => y === x)) continue;
      window.__exposed.push([x, x.style.width, x.style.overflow]);
      x.style.width = getComputedStyle(x).width; x.style.overflow = 'visible';
    }
    for (let x = document.getElementById('tl-card'); x && x !== document.body; x = x.parentElement) for (const y of x.parentElement.children) if (y !== x) y.classList.add('ta-out');
    return !!document.getElementById('tl-card');
  })()`;
  const unexpose = '(() => { for (const [x, w, o] of window.__exposed ?? []) { x.style.width = w; x.style.overflow = o; } window.__exposed = []; document.querySelectorAll(\'.ta-out\').forEach((y) => y.classList.remove(\'ta-out\')); })()';
  const fails = [];
  for (const dark of [false, true]) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [w, h] of [[1440, 900], [720, 800], [390, 844]]) {
      await P.size(w, h);
      await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
      await soon(`${seen(BAR(fx.M2))} && ${PICKED}.length === 2`, `M2 in the bottom above two You picked cards at ${w}`);
      assert.equal(await p.ev(heading(fx.M2)), 'Question 2 of 3', 'M0 the heading');
      assert.equal(await p.ev(seen(`${BAR(fx.M2)} .ctx`)), true, 'M0 its context shown, so the prose check measures the bar');
      assert.equal(await p.ev(expose), true, 'the thread card to measure');
      const got = await p.ev(`(${measureInPage.toString()})(${OPTS})`);
      await p.ev(unexpose);
      for (const f of got) fails.push(`${dark ? 'dark' : 'light'} ${w}x${h}: ${f}`);
    }
  }
  assert.deepEqual(fails, [], 'M1 the measure check passes');
});

test('thread asks supervisor.md: §14 says to ask one at a time in the thread, and what approves a goal', () => {
  const md = fs.readFileSync(new URL('../docs/devteam/process/supervisor.md', import.meta.url), 'utf8');
  const s = md.match(/^## 14\. Questions one at a time in a thread\n([\s\S]*?)(?=^## )/m)?.[1] ?? null;
  assert.ok(s !== null, 'S1 supervisor.md has "## 14. Questions one at a time in a thread", ended by the next heading');
  assert.ok(md.indexOf('## 13. The responder') < md.indexOf('## 14. Questions one at a time in a thread'), 'S2 §14 after §13');
  const flat = s.replace(/\s+/g, ' ');
  for (const [k, re] of [
    ['S3 several answers in a row: one at a time in its thread with thread ask, each its own question, not separate Inbox questions', /several owner answers in a row[^.]*one at a time in its thread with `thread ask`[^.]*each its own question[^.]*rather than as separate Inbox questions/],
    ['S4 a goal drafted in a thread is approved only by its goal-approval question', /a goal drafted in a thread is approved only by its goal-approval question/i],
    ['S5 an accepted thread outcome approves nothing', /an accepted thread outcome approves nothing/i],
    ['S6 in a question\'s own thread, reply with --refs question:<qid>', /in a question's own thread, reply with `--refs question:<qid>`/i],
    ['S7 answer --from-turn <u-id> proposes the outcome in the owner\'s words; the owner\'s Accept resolves the thread', /`answer[^`]*--from-turn <u-id>`[^.]*proposes the outcome in the owner's words[^.]*the owner's Accept resolves the thread/i],
  ]) assert.match(flat, re, k);
});
