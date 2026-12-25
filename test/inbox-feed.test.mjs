// The Inbox as one feed (kit-713, design question-threads.md "The feed", owner decisions D1, D6, D10): open
// questions in the kit's rank, then the owner's lessons, then the threads it's the owner's move on (or with a
// proposal), then the threads waiting on the supervisor; no group headers. A filter (All, Questions, Threads,
// Resolved) picks the rows; a row opens its item in the panel with Back to the feed. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort, pastDeadline } from './lib/kit.mjs';
import { canDrive, cleanup, endIfGone, firstLoad, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

// A wait on a condition in the page: an evaluation that throws is "not yet", unless the page's connection closed,
// which ends the wait; timed out, it says what it waited for.
const soonIn = (p, ms = 30000) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { endIfGone(e, what); err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}; at ${await p.ev('location.href').catch(() => '?')}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

// The project: every kind of row the feed draws, made as the supervisor and the owner would.
//   qA  open question, Recommended Stripe, on goal G (its chip), ranked first (its default fires within the hour, a floor
//       as the one-way door's, and a higher score)
//   qD  open one-way door, ranked second
//   L   a lesson sent to the owner; Lk one the owner kept
//   Ta  a thread the supervisor asked qT in (qT has no row of its own; Ta says "Asks you (1 of 1): …")
//   Tq  a thread on qA (qA's chat: no row of its own)
//   Tc  a thread on qT, asked in Ta (qT has no row, so its chat has one, waiting; once Ta is resolved qT has a row and
//       Tc none)
//   Ty  the supervisor spoke last: the owner's move ("Supervisor: …")
//   Tr  the supervisor proposed an outcome (a proposal: the resolve side)
//   Tw  the owner spoke last, on goal G (its chip): waiting on the supervisor, which the page is told is responding; the
//       newest activity of all (made last), so activity order alone would put it first: only the
//       owner's-move group puts it after Ta, Ty and Tr
//   Td  resolved; ans answered Yes; dft defaulted to 8080 (Overrule)
// A question's default deadline moved to ms from now, in the log as pastDeadline (lib/kit.mjs) moves it to the past.
function deadlineIn(root, qid, ms) {
  const dir = path.join(root, 'docs/devteam/run/log');
  for (const f of fs.readdirSync(dir).filter((x) => x.startsWith('supervisor-'))) {
    const p = path.join(dir, f);
    fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${qid}"`) && l.includes('"deadline"') ? JSON.stringify({ ...JSON.parse(l), deadline: new Date(Date.now() + ms).toISOString() }) : l)).join('\n'));
  }
}
function feedFixture(root, env) {
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const own = (args) => dt(args, null);
  const id = (s, re) => s.match(re)?.[0] ?? s;
  const origin = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']);
  const G = id(dt(['goal', 'add', '--title', 'Launch checkout', '--outcome', 'admins pay alone', '--from', origin]), /g-\S+/);
  const ans = dt(['ask', '--question', 'Keep the receipts?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--stake', '1', '--urgency', '1']);
  own(['answer', ans, 'Yes']);
  const dft = dt(['ask', '--question', 'Which port?', '--default', '8080']);
  pastDeadline(root, dft);
  dt(['answer', dft, '--defaulted']);
  const qA = dt(['ask', '--question', 'Which processor?', '--choices', '[{"label":"Stripe"},{"label":"Adyen"}]', '--recommendation', 'Stripe', '--confidence', '0.8', '--default', 'Stripe', '--goal', G, '--stake', '3', '--urgency', '3']);
  deadlineIn(root, qA, 3600000);
  const qD = dt(['ask', '--kind', 'one-way-door', '--question', 'Drop the old API?', '--choices', '[{"label":"Keep it"},{"label":"Drop it"}]', '--recommendation', 'Keep it', '--stake', '2', '--urgency', '1']);
  const o = dt(['observe', '--subject', 'app', '--kind', 'slow-test', '--detail', 'the checkout test is slow']);
  const lesson = (statement, plain) => id(dt(['knowledge', 'add', '--kind', 'lesson', '--scope', 'project', '--statement', statement, '--for-owner', '--plain', plain, '--evidence', o]), /k-\S+/);
  const Lk = lesson('ask before changing the receipts', 'Ask the owner before the receipts change.');
  own(['knowledge', 'set', Lk, '--status', 'accepted', '--owner']);
  const L = lesson('ask before changing the processor', 'Ask the owner before the checkout changes processor.');
  const thread = (text, subject) => own(['thread', 'new', text, ...(subject ? ['--subject', JSON.stringify(subject)] : [])]);
  const Td = thread('An old idea');
  own(['thread', 'resolve', Td, '--outcome', 'Dropped it']);
  const Tr = thread('Rename the button');
  dt(['thread', 'reply', Tr, 'Renamed it to Pay.']);
  dt(['thread', 'ready', Tr, '--outcome', 'The button reads Pay']);
  const Ty = thread('A thought about checkout');
  dt(['thread', 'reply', Ty, 'The cart page, I think.']);
  const Tq = thread('About the processor', { kind: 'item', ref: `question:${qA}` });
  const Ta = thread('Plan the EU launch');
  const qT = dt(['thread', 'ask', Ta, '--question', 'Narrow the launch to EU orders?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--goal', G, '--stake', '1', '--urgency', '1']);
  const Tc = thread('About the EU orders', { kind: 'item', ref: `question:${qT}` });
  const Tw = thread('Check the receipts', { kind: 'item', ref: `goal:${G}` });
  return { G, qA, qD, qT, L, Lk, Ta, Tq, Tc, Ty, Tr, Tw, Td, ans, dft, own };
}

// The page's script first: the 10 s poll every 300 ms; every POST kept (url, body) in window.__posts; every
// /api/threads read says the supervisor is responding to window.__working's newest owner turn, and carries the
// terminal's waiting question (the ask card, drawn above the feed).
const pageInit = `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  window.__posts = [];
  window.__working = null;
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    if (String(o?.method || 'GET').toUpperCase() === 'POST') { try { window.__posts.push({ url, body: JSON.parse(o.body) }); } catch { window.__posts.push({ url, body: null }); } }
    const r = await real(u, o);
    if (!r.ok || !url.startsWith('/api/threads')) return r;
    const j = await r.json();
    const t = (j.threads || []).find((x) => x.id === window.__working);
    const turn = t ? [...t.turns].reverse().find((x) => x.by === 'owner') : null;
    const working = turn ? { ...(j.working || {}), [t.id]: { stage: 'responding', turn: turn.id, at: new Date().toISOString(), by: 'supervisor' } } : j.working;
    const question = { kind: 'menu', digest: '${'a1'.repeat(20)}', question: 'Claude wants to edit checkout.js. Do you want to proceed?', options: [{ n: 1, label: 'Yes' }, { n: 2, label: 'No' }], selected: 1, hint: 'Enter to confirm · Esc to cancel', first: 'Claude wants to edit checkout.js', token: '${'b2'.repeat(32)}' };
    return new Response(JSON.stringify({ ...j, working, supervisor: { ...(j.supervisor || {}), pane: true, question } }), { status: r.status, headers: r.headers });
  };
})()`;

async function open(t, hash = '#overview?th=inbox') {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-inbox-feed-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'feed');
  const fx = feedFixture(root, env);
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const { p, size, soon } = await firstLoad(t, async () => {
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
    await soon('typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open")', 'the page, its threads and the panel');
    return { p, size, soon };
  });
  await p.ev(`window.__working = ${JSON.stringify(fx.Tw)}; void 0`);
  // the next read of the threads carries the working record; two more, so the page has drawn it
  await soon('(window.__seq0 ??= TL.seq) && TL.have >= window.__seq0 + 2', 'two reads of the threads after the working record');
  return { p, soon, size, fx, root, env };
}

const SEEN = `(e) => { if (!e || e.closest('[hidden]')) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && e.getClientRects().length > 0; }`;
// The feed's rows as the owner sees them, top to bottom: none when there is no feed.
const ROWS = `(() => { const seen = ${SEEN}; return [...document.querySelectorAll('#tl-list > li > .th-row')].filter(seen).map((b) => ({
  key: b.dataset.feed ?? null,
  mark: b.querySelector('.th-st') ? [...b.querySelector('.th-st').classList].filter((c) => c !== 'th-st' && !c.startsWith('icon-')).sort().join(' ') : null,
  k: b.querySelector('.k')?.textContent.trim() ?? null,
  chip: b.querySelector('.sj-chip')?.textContent.trim() || null,
  tm: b.querySelector('.th-tm')?.textContent.trim() ?? null,
  w: b.querySelector('.th-w')?.textContent.trim() ?? null,
  last: b.querySelector('.th-last')?.textContent.trim() ?? null,
  ask: !!b.querySelector('.th-last.ask'),
})); })()`;
const KEYS = `${ROWS}.map((r) => r.key)`;
const FILTER = (f) => `#th-pane .seg [data-thf="${f}"]`;
const pick = async ({ p, soon }, f) => {
  await soon(`!!document.querySelector('${FILTER(f)}')`, `the filter's ${f}`);
  await p.click(FILTER(f));
  await soon(`TH.th === '${f}' && document.querySelector('${FILTER(f)}').getAttribute('aria-pressed') === 'true'`, `the filter on ${f}`);
};
// the feed steady: the data and the threads read in (none of it the feed), then the same rows over reads 400 ms apart,
// a 300 ms poll between them (never asserts; an empty feed settles too, and the next assertion says so)
const settle = async ({ p, soon }, what) => {
  for (let prev = null; ;) {
    // after the page's data and its first threads read (TL.have: the read's number) are in: the fixture's threads drawn
    const now = await soon(`(() => !!DATA && TL.have > 0 && TL.threads.length >= 7 ? JSON.stringify(${KEYS}) : null)()`, what);
    if (now === prev) return;
    prev = now;
    await new Promise((r) => setTimeout(r, 400));
  }
};

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// an element whose box is the same on two reads in a row (at rest, for a press)
const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;

test('inbox feed: All lists questions in rank, the lesson, the owner\'s-move and proposal threads, then the waiting one', { skip: SKIP, timeout: 240000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  await settle(P, 'the feed steady');
  const rank = await p.ev(`DATA.questions.map((q) => q.id).filter((q) => q !== ${JSON.stringify(fx.qT)})`);
  assert.deepEqual(rank, [fx.qA, fx.qD], 'fixture: the one-way door is ranked second (qT, asked in Ta, aside)');
  // the owner's-move and proposal threads by latest activity, as the page has them
  const act = await p.ev(`Object.fromEntries(TL.threads.map((x) => [x.id, x.activity_at]))`);
  const byAct = (ids) => [...ids].sort((a, b) => act[b].localeCompare(act[a]));
  // fixture: Tw is the newest by activity, so the order below holds only with the owner's-move group first
  assert.deepEqual(byAct([fx.Ta, fx.Ty, fx.Tr, fx.Tw])[0], fx.Tw, 'fixture: the waiting thread Tw has the newest activity');
  const want = [...rank.map((q) => `q:${q}`), `lesson:${fx.L}`, ...byAct([fx.Ta, fx.Ty, fx.Tr]).map((x) => `thread:${x}`), ...byAct([fx.Tw, fx.Tc]).map((x) => `thread:${x}`)];
  assert.deepEqual(await p.ev(KEYS), want, 'All: questions in rank, lesson, your move and proposals, then waiting; no row for qT or Tq');
  // no group headers: the feed holds rows only
  assert.deepEqual(await p.ev("[...document.querySelectorAll('#tl-list > *')].filter((e) => !e.matches('li') || !e.querySelector(':scope > .th-row')).map((e) => e.outerHTML.slice(0, 80))"), [], 'nothing in the feed but rows');
});

test('inbox feed: each row has its mark, kind, chip, time, title and line', { skip: SKIP, timeout: 240000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  await settle(P, 'the feed steady');
  const rows = Object.fromEntries((await p.ev(ROWS)).map((r) => [r.key, r]));
  const row = (k) => rows[k] ?? assert.fail(`no row ${k}; rows: ${Object.keys(rows).join(', ')}`);
  const pickOut = (r) => ({ mark: r.mark, k: r.k, chip: r.chip, w: r.w, last: r.last, ask: r.ask, tm: /^(now|\d+[mhd])$/.test(r.tm ?? '') });
  // marks: a question an amber square (q), a one-way door red (q door), a lesson its bulb, a thread its TH_MARK state
  assert.deepEqual(pickOut(row(`q:${fx.qA}`)), { mark: 'q', k: 'Question', chip: 'Launch checkout', w: 'Which processor?', last: 'Recommended: Stripe', ask: false, tm: true });
  assert.deepEqual(pickOut(row(`q:${fx.qD}`)), { mark: 'door q', k: 'Question · one-way', chip: null, w: 'Drop the old API?', last: 'Recommended: Keep it', ask: false, tm: true });
  assert.deepEqual(pickOut(row(`lesson:${fx.L}`)), { mark: 'lesson', k: 'Lesson', chip: null, w: 'Ask the owner before the checkout changes processor.', last: null, ask: false, tm: true });
  assert.deepEqual(pickOut(row(`thread:${fx.Ta}`)), { mark: 'you', k: 'Thread', chip: null, w: 'Plan the EU launch', last: 'Asks you (1 of 1): Narrow the launch to EU orders?', ask: true, tm: true });
  assert.deepEqual(pickOut(row(`thread:${fx.Ty}`)), { mark: 'you', k: 'Thread', chip: null, w: 'A thought about checkout', last: 'Supervisor: The cart page, I think.', ask: false, tm: true });
  assert.deepEqual(pickOut(row(`thread:${fx.Tr}`)), { mark: 'ok', k: 'Thread', chip: null, w: 'Rename the button', last: 'Supervisor: Renamed it to Pay.', ask: false, tm: true });
  assert.deepEqual(pickOut(row(`thread:${fx.Tw}`)), { mark: 'wait', k: 'Thread', chip: 'Goals', w: 'Check the receipts', last: 'Supervisor is replying…', ask: false, tm: true });
  // the ask line is blue (your move): the colour --blue-fg resolves to
  const colours = await p.ev(`(() => { const probe = document.createElement('span'); probe.style.color = 'var(--blue-fg)'; document.body.append(probe); const blue = getComputedStyle(probe).color; probe.remove();
    const l = document.querySelector('#tl-list [data-feed="thread:${fx.Ta}"] .th-last'); return { blue, ask: l ? getComputedStyle(l).color : null, bar: l ? getComputedStyle(l).borderLeftWidth : null }; })()`);
  assert.equal(colours.ask, colours.blue, "the Asks you line is --blue-fg");
  // and not the terminal ask card's red bar (the page's bare .ask rule)
  assert.equal(colours.bar, '0px', "the Asks you line has no left bar");
});

test('inbox feed: a question asked in a thread, and a thread on a question, have no row until the thread is resolved; the ask card stays above', { skip: SKIP, timeout: 240000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  await settle(P, 'the feed steady');
  const keys = await p.ev(KEYS);
  assert.equal(keys.includes(`q:${fx.qT}`), false, 'qT, asked in the open thread Ta, has no row');
  assert.equal(keys.includes(`thread:${fx.Tq}`), false, "Tq, qA's chat, has no row");
  assert.equal(keys.includes(`thread:${fx.Tc}`), true, "Tc, the chat of qT (which has no row), has its own row");
  // the terminal's ask card above the feed, both shown
  const at = await p.ev(`(() => { const a = document.querySelector('#ask-inbox .card, #ask-inbox > *'), f = document.querySelector('#tl-list'); const seen = ${SEEN}; return a && f && seen(a) && seen(f) ? { ask: a.getBoundingClientRect().bottom, feed: f.getBoundingClientRect().top } : null; })()`);
  assert.ok(at && at.ask <= at.feed + 1, `the ask card above the feed: ${JSON.stringify(at)}`);
  // Ta resolved with qT still open: qT gets its own row (Questions and All), Ta goes to Resolved
  fx.own(['thread', 'resolve', fx.Ta, '--outcome', 'Planned it']);
  await soon(`${KEYS}.includes('q:${fx.qT}')`, 'qT has its own row once Ta is resolved');
  assert.equal((await p.ev(KEYS)).includes(`thread:${fx.Ta}`), false, 'Ta left the open feed');
  assert.equal((await p.ev(KEYS)).includes(`thread:${fx.Tc}`), false, 'Tc, now the chat of a question with a row, has none');
});

test('inbox filter: Questions, Threads and Resolved list only their kind; Resolved newest first; no Answered list', { skip: SKIP, timeout: 240000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  await settle(P, 'the feed steady');
  const all = await p.ev(KEYS);
  await pick(P, 'questions');
  await settle(P, 'Questions steady');
  assert.deepEqual(await p.ev(KEYS), all.filter((k) => k.startsWith('q:') || k === `thread:${fx.Ta}`), 'Questions: every open question and the thread asking one');
  // every question q counts is reachable: a row of its own, or an open ask on a thread row
  const reach = await p.ev(`(() => { const n = panelNow().q.n - promptCount(); const rows = ${KEYS}; const own = rows.filter((k) => k.startsWith('q:')).length;
    const asks = rows.filter((k) => k.startsWith('thread:')).map((k) => TL.threads.find((x) => x.id === k.slice(7))).reduce((s, x) => s + (x?.questions || []).filter((q) => q.status === 'open').length, 0); return { n, reached: own + asks }; })()`);
  assert.equal(reach.reached, reach.n, 'each question q counts is reachable from a row');
  await pick(P, 'threads');
  await settle(P, 'Threads steady');
  assert.deepEqual(await p.ev(KEYS), all.filter((k) => k.startsWith('thread:')), 'Threads: the thread rows only');
  await pick(P, 'resolved');
  await settle(P, 'Resolved steady');
  // the filter's count is its rows': the answered, defaulted, kept and resolved four (a resolved thread alone is one)
  assert.equal(await p.ev(`document.querySelector('#th-pane [data-thf="resolved"] .n')?.textContent`), '4', 'Resolved counts its 4 rows');
  const rows = await p.ev(ROWS);
  const keys = rows.map((r) => r.key);
  assert.deepEqual([...keys].sort(), [`answered:${fx.ans}`, `answered:${fx.dft}`, `kept:${fx.Lk}`, `thread:${fx.Td}`].sort(), 'Resolved: the answered and defaulted questions, the kept lesson, the resolved thread');
  const line = Object.fromEntries(rows.map((r) => [r.key, r.last]));
  assert.equal(line[`answered:${fx.ans}`], 'Done: Yes');
  assert.equal(line[`thread:${fx.Td}`], 'Dropped it');
  // newest first, by each item's own time
  const times = await p.ev(`(() => { const o = DATA.ooda; const at = {};
    for (const q of o.answered) at['answered:' + q.id] = q.answered_at;
    for (const k of o.knowledge) at['kept:' + k.id] = (k.updates || []).filter((u) => u.status !== undefined).pop()?.at ?? k.created_at;
    for (const x of TL.threads) at['thread:' + x.id] = x.resolved_at; return at; })()`);
  assert.deepEqual(keys.filter((k) => typeof times[k] !== 'string'), [], 'every Resolved row has its time');
  assert.equal(new Set(keys.map((k) => times[k])).size, keys.length, 'fixture: four different times');
  assert.deepEqual(keys, [...keys].sort((a, b) => times[b].localeCompare(times[a])), 'Resolved newest first');
  assert.equal(await p.ev("document.getElementById('answered-wrap')"), null, 'no Answered <details>');
});

test('inbox open: a row opens its item in the panel; Back returns to the same filter and scroll', { skip: SKIP, timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, size, fx } = P;
  // short, so the feed scrolls
  await size(1440, 420);
  await settle(P, 'the feed steady');
  // press a row at a known scroll, without the click's own scrollIntoView; come Back to the same filter and scroll
  const openRow = async (key, shown, what) => {
    // the row 60 px under #th-body's top, the body scrolled at least 30 px (the ask card is above the first row)
    const at = await p.ev(`(() => { const b = document.getElementById('th-body'), r = document.querySelector('#tl-list [data-feed="${key}"]'); if (!r) return null;
      const top = r.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop; b.scrollTop = Math.max(30, top - 60);
      const x = r.getBoundingClientRect(), v = b.getBoundingClientRect(), w = (r.querySelector('.th-w') ?? r).getBoundingClientRect(); return { scroll: b.scrollTop, x: w.left + w.width / 2, y: w.top + w.height / 2, inView: x.top >= v.top && x.top + 12 <= v.bottom, th: TH.th }; })()`);
    assert.ok(at, `${what}: no row ${key}`);
    assert.ok(at.scroll >= 30 && at.inView, `${what}: the feed scrolled (${at.scroll} px) with the row in view`);
    await p.clickAt(at.x, at.y);
    await soon(shown, `${what} opened`);
    assert.equal(await p.ev('TH.th'), at.th, `${what}: th stays the filter's value`);
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-list'))`), false, `${what}: the feed gives way to it`);
    await soon("!!document.querySelector('#th-pane [data-tl-back]')", `${what}: Back`);
    await p.click('#th-pane [data-tl-back]');
    await soon(`(${SEEN})(document.querySelector('#tl-list')) && TH.th === ${JSON.stringify(at.th)}`, `${what}: Back to the feed`);
    await soon(`Math.abs(document.getElementById('th-body').scrollTop - ${at.scroll}) <= 1`, `${what}: the same scroll (${at.scroll})`);
    await soon(`document.activeElement?.dataset?.feed === ${JSON.stringify(key)}`, `${what}: the focus on its row again`);
  };
  const shownEl = (sel) => `(${SEEN})(document.querySelector(${JSON.stringify(sel)}))`;
  await openRow(`q:${fx.qA}`, `${shownEl(`#q-${fx.qA} [data-answer]`)} && !${shownEl(`#q-${fx.qD}`)}`, 'a question, on its answer');
  await openRow(`thread:${fx.Tr}`, `${shownEl('#th-card-slot .tl-ready [data-tl-accept]')}`, 'a thread with a proposal, on its resolve side');
  await openRow(`thread:${fx.Ty}`, `${shownEl('#th-card-slot #tl-c-text')} && !${shownEl('#th-card-slot .tl-ready')}`, 'another thread, on its reply box');
  await openRow(`lesson:${fx.L}`, `${shownEl(`#th-inbox [data-know="${fx.L}"]`)}`, 'a lesson, on its card');
  // Resolved: the defaulted question opens its answered card with Overrule, which posts what main's card posts
  await pick(P, 'resolved');
  await settle(P, 'Resolved steady');
  await openRow(`answered:${fx.dft}`, `${shownEl(`#a-${fx.dft} [data-overrule-send]`)}`, 'a defaulted question, on its answered card');
  await p.click(`#th-body [data-feed="answered:${fx.dft}"]`);
  await soon(shownEl(`#a-${fx.dft} textarea[data-overrule]`), 'the Overrule box');
  await p.click(`#a-${fx.dft} textarea[data-overrule]`);
  await p.type('9090');
  await p.click(`#a-${fx.dft} [data-overrule-send]`);
  const body = await soon(`window.__posts.find((x) => x.url.startsWith('/api/answer') && x.body?.id === ${JSON.stringify(fx.dft)})?.body`, 'the overrule posted');
  const hash = await p.ev(`DATA.ooda.answered.find((x) => x.id === ${JSON.stringify(fx.dft)})?.hash ?? null`);
  // main's body for the same overrule, recorded from main at 7aa5681a through the Answered list:
  // {"id":"q-…","answer":"9090","choice":null,"seen":"<the answered question's hash>"}
  assert.ok(hash, 'the answered question has its hash');
  assert.deepEqual(body, { id: fx.dft, answer: '9090', choice: null, seen: hash }, "the overrule's body as at main");
});

test('inbox open: a question\'s own thread opens inside its view; a road to a question asked in a thread opens that thread', { skip: SKIP, timeout: 240000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  await settle(P, 'the feed steady');
  // Tq, qA's chat, opened by its address: qA's view opens in the feed, and Tq's card is drawn inside it (kit-715), both shown
  await p.ev(`location.hash = '#overview?th=inbox&t=${fx.Tq}'; void 0`);
  await soon(`TL.open === ${JSON.stringify(fx.Tq)}`, 'Tq opened');
  await soon(`(${SEEN})(document.getElementById('q-${fx.qA}')) && (${SEEN})(document.getElementById('tl-card'))`, "qA's card and Tq's card both shown");
  assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-list'))`), false, 'the feed gives way to the card');
  // a road to qT (asked in the open thread Ta: D6, it shows there): Ta opens, not a card of its own
  await p.ev(`history.back(); void 0`);
  await soon(`TL.open !== ${JSON.stringify(fx.Tq)}`, 'Tq closed');
  await p.ev(`inboxGo({ scrollTo: '#q-${fx.qT}' }); void 0`);
  await soon(`TH.t === ${JSON.stringify(fx.Ta)} && TL.open === ${JSON.stringify(fx.Ta)}`, 'the road to qT opened Ta');
  assert.equal(await p.ev(`(${SEEN})(document.getElementById('q-${fx.qT}'))`), false, "qT has no card of its own shown");
  // a road after a row: qA's row pressed at a scroll, then a road to qD's card, then Back. The feed comes back without
  // qA's place (not its scroll): a road keeps no Back place, and leaves none from the row before it
  await P.size(1440, 420);
  await p.ev(`location.hash = '#overview?th=inbox'; void 0`);
  await soon(`TL.open === null && (${SEEN})(document.querySelector('#tl-list [data-feed="q:${fx.qA}"]'))`, 'the feed again');
  await settle(P, 'the feed steady');
  const at = await p.ev(`(() => { const b = document.getElementById('th-body'), r = document.querySelector('#tl-list [data-feed="q:${fx.qA}"]');
    const top = r.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop; b.scrollTop = Math.max(30, top - 60);
    const x = r.getBoundingClientRect(), w = (r.querySelector('.th-w') ?? r).getBoundingClientRect(); return { scroll: b.scrollTop, x: w.left + w.width / 2, y: w.top + w.height / 2 }; })()`);
  assert.ok(at.scroll >= 30, `the feed scrolled (${at.scroll} px) before qA's row`);
  await p.clickAt(at.x, at.y);
  await soon(`(${SEEN})(document.getElementById('q-${fx.qA}'))`, "qA's card, from its row");
  await p.ev(`inboxGo({ scrollTo: '#q-${fx.qD}' }); void 0`);
  await soon(`(${SEEN})(document.getElementById('q-${fx.qD}')) && !(${SEEN})(document.getElementById('q-${fx.qA}'))`, "the road to qD: its card alone");
  await soon(STEADY('#th-pane [data-tl-back]'), 'Back at rest');
  await p.click('#th-pane [data-tl-back]');
  await soon(`(${SEEN})(document.querySelector('#tl-list'))`, 'Back from the road: the feed');
  await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  const back = await p.ev("document.getElementById('th-body').scrollTop");
  assert.ok(Math.abs(back - at.scroll) > 1, `Back from the road keeps no place of qA's row: the scroll ${back}, not qA's ${at.scroll}`);
});
