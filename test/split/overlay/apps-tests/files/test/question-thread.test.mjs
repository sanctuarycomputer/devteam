// kit-1128 (apps tree copy; ruling d-20261202-215223642): main's test with only E1's source read changed: E1 reads the
// app's lib/words-plain.ts and lib/review-page.ts, types stripped, in place of index.html; every assert as main's.
// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { measure } from './lib/measure.mjs';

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

const LONG = (n) => `Choice ${n}: ${'a longer way to say what this choice does, so that eight of them run well past the panel '.repeat(2).trim()}`;
// The project: one question of each kind the view draws, made as the supervisor and the owner would.
//   qA  a decision on goal G, three choices with detail, Recommended Stripe (80% sure) with evidence o, a default and its
//       deadline, approving two chores, stake 3; Tq is its own thread (the owner asked about it; the supervisor replied)
//   qD  a one-way door with no default; no thread yet
//   q8  eight long choices
//   qG  a goal approval on goal GA; qM a goal-met on goal GM; qR a review of a committed page; qS a secret to post
//   qL  qA's three choices under a context of 40 lines (A7b)
function fixture(root, env) {
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const own = (args) => dt(args, null);
  const id = (s, re) => s.match(re)?.[0] ?? s;
  const git = (args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, stdio: 'pipe' });
  fs.mkdirSync(path.join(root, 'review'), { recursive: true });
  fs.writeFileSync(path.join(root, 'review/page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head><body><p>Look.</p></body></html>\n');
  fs.appendFileSync(path.join(root, '.gitignore'), 'secrets/\n');
  git(['add', '-A']);
  git(['commit', '-qm', 'fixture']);
  const o = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']);
  let pri = 0;
  const goal = (title, now = 0) => { const g = id(dt(['goal', 'add', '--priority', String(++pri), '--title', title, '--outcome', `${title} holds`, '--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'prod', '--check', `echo ${now}`, '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', 'b', '--from', o]), /g-\S+/); dt(['goal', 'reading', g, '--run']); return g; };
  const G = goal('Launch checkout');
  const RATE = ['--stake', '1', '--urgency', '1'];
  const qA = dt(['ask', '--question', 'Which processor?', '--context', 'Two processors were priced last week.', '--choices', JSON.stringify([{ label: 'Stripe', detail: 'The one we know.' }, { label: 'Adyen', detail: 'Cheaper at volume.' }, { label: 'Mollie', detail: 'Strong in the EU.' }]), '--recommendation', 'Stripe', '--confidence', '0.8', '--default', 'Stripe', '--evidence', o, '--approves', 'chore-receipts', 'chore-refunds', '--goal', G, '--stake', '3', '--urgency', '3']);
  const qD = dt(['ask', '--kind', 'one-way-door', '--question', 'Drop the old API?', '--choices', '[{"label":"Keep it"},{"label":"Drop it"}]', '--recommendation', 'Keep it', '--stake', '2', '--urgency', '1']);
  const q8 = dt(['ask', '--question', 'Which of eight?', '--choices', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `Option ${n}`, detail: LONG(n) }))), '--recommendation', 'Option 3', ...RATE]);
  const GA = goal('Admins pay alone', 5);
  dt(['goal', 'set', GA, '--milestones', JSON.stringify([{ title: 'Most admins pay alone', target: 0, preconditions: [1, 2], tickets: 2 }])]);
  const qG = dt(['ask', '--kind', 'goal-approval', '--goal', GA, '--question', 'Approve the Admins pay alone design?', '--recommendation', 'Yes', '--links', JSON.stringify([{ title: 'The design', path: 'docs/devteam/project/designs/x.md' }]), ...RATE]);
  const GM = goal('Floor holds');
  own(['goal', 'decide', GM, 'approve', '--force']);
  const qM = dt(['ask', '--class', 'goal-met', '--goal', GM, '--recommendation', 'yes']);
  const qR = dt(['ask', '--kind', 'review', '--question', 'Does the page look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]);
  const qS = dt(['ask', '--kind', 'owner-action', '--question', 'Post the API key', '--secrets', JSON.stringify([{ name: 'KEY', sink: 'file:secrets/key.txt' }]), ...RATE]);
  const qL = dt(['ask', '--question', 'Which processor, read in full?', '--context', Array.from({ length: 40 }, (_, k) => `Context line ${k + 1} of 40.`).join('\n'), '--choices', JSON.stringify([{ label: 'Stripe', detail: 'The one we know.' }, { label: 'Adyen', detail: 'Cheaper at volume.' }, { label: 'Mollie', detail: 'Strong in the EU.' }]), '--recommendation', 'Stripe', '--confidence', '0.8', '--default', 'Stripe', '--evidence', o, '--goal', G, ...RATE]);
  const Tq = own(['thread', 'new', 'Why Stripe over Adyen?', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qA}` })]);
  dt(['thread', 'reply', Tq, 'Stripe is the one the team knows.']);
  const To = own(['thread', 'new', 'Is the build green?']);
  return { o, G, GA, GM, qA, qD, q8, qG, qM, qR, qS, qL, Tq, To, dt, own };
}

// The page's script first (its 10 s poll left as it is, so a card is not redrawn under a press): every POST to /api/ kept (url, body) in window.__posts; while
// window.__fake is set, such a POST is answered ok by the page itself and never reaches the server (so one question
// can be answered over and over); uploads (/upload) always reach it.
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
  window.__dt = (files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(new File([f.text], f.name, { type: 'text/plain' })); return dt; };
  window.__drop = (sel, files) => { const el = document.querySelector(sel); if (!el) throw new Error('no ' + sel); const dt = window.__dt(files); for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt })); };
})()`;

async function open(t, hash = '#overview?th=inbox') {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-question-view-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'qview');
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
  const url = (h) => `http://127.0.0.1:${port}/${h.replace(/\$\{(\w+)\}/g, (m, k) => fx[k])}`;
  await p.send('Page.navigate', { url: url(hash) });
  const soon = soonIn(p);
  await soon(`typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open") && !!document.querySelector('#tl-list [data-feed="q:${fx.qA}"]')`, 'the page, its threads, the panel and the feed');
  return { p, soon, size, fx, root, env, url };
}

// shown: laid out and not hidden by an ancestor
const SEEN = '(el) => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]")';
const card = (id) => `document.getElementById('q-${id}')`;
// a question opened from its row in the feed, as the owner would
async function openRow({ p, soon }, qid) {
  await soon(`(${SEEN})(document.querySelector('#tl-list [data-feed="q:${qid}"]'))`, `${qid}'s row`);
  // the row scrolled into view and pressed (a row below the fold is out of a pointer's reach)
  await p.ev(`(() => { const r = document.querySelector('#tl-list [data-feed="q:${qid}"]'); r.scrollIntoView({ block: 'center' }); r.click(); })(); void 0`);
  await soon(`(${SEEN})(${card(qid)}) && !(${SEEN})(document.getElementById('tl-list'))`, `${qid}'s view`);
  await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
}
// a part of an open question's view, as a box and its words
const part = (qid, sel) => `(() => { const c = ${card(qid)}, e = c && c.querySelector(${JSON.stringify(sel)}); if (!e || !(${SEEN})(e)) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, text: e.textContent.replace(/\\s+/g, ' ').trim() }; })()`;
const rectOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width }; })()`;

test('question view: its context open at the top, the whole answer pinned at the bottom', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  await openRow(P, fx.qA);
  await t.test('A1 the context at the top: subject line, badge, risk, age, the question, its context', async () => {
    const ctx = await p.ev(part(fx.qA, '.qv-ctx'));
    const bar = await p.ev(part(fx.qA, '.qv-bar'));
    assert.ok(ctx && bar && ctx.bottom <= bar.top + 1, `the context (${JSON.stringify(ctx)}) above the answer (${JSON.stringify(bar)})`);
    assert.match((await p.ev(part(fx.qA, '.qv-ctx .qv-subject')))?.text ?? '', /Launch checkout/, 'the subject line names the goal (qSubject, qt-subject)');
    assert.equal(await p.ev(`typeof qSubject === 'function' && qSubject(DATA.questions.find((q) => q.id === ${JSON.stringify(fx.qA)})).includes('qv-subject')`), true, 'the line comes from qSubject');
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx .badge')))?.text, 'Your decision');
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx .qv-risk')))?.text, 'risk high');
    assert.match((await p.ev(part(fx.qA, '.qv-ctx .qv-age')))?.text ?? '', /^asked (now|\d+[mhd] ago)$/);
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx h4')))?.text, 'Which processor?');
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx .ctx')))?.text, 'Two processors were priced last week.');
  });
  await t.test('A2 the choices with detail, the recommended one preselected, Recommended · N% sure, Why recommended, Something else', async () => {
    const got = await p.ev(`(() => { const b = ${card(fx.qA)}?.querySelector('.qv-bar .qv-body'); if (!b) return null; return [...b.querySelectorAll('.choice')].map((c) => ({ label: c.querySelector('b')?.textContent, checked: c.querySelector('input').checked, tag: c.querySelector('.tag')?.textContent ?? null, d: c.querySelector('.d')?.textContent ?? null, why: c.querySelector('.qv-why')?.textContent.replace(/\\s+/g, ' ').trim() ?? null })); })()`);
    assert.ok(got, 'the choices are in the pinned answer');
    assert.deepEqual(got.map((c) => [c.label, c.checked, c.tag]), [['Stripe', true, 'Recommended · 80% sure'], ['Adyen', false, null], ['Mollie', false, null], ['Something else', false, null]]);
    assert.deepEqual(got.slice(0, 3).map((c) => c.d), ['The one we know.', 'Cheaper at volume.', 'Strong in the EU.']);
    // the evidence ids linked as the page links ids (linkify's idLink: a shortened code text, the full id in the href)
    assert.ok(got[0].why?.startsWith('Why recommended: '), `the why line: ${got[0].why}`);
    assert.deepEqual(await p.ev(`[...${card(fx.qA)}.querySelectorAll('.qv-bar .qv-why a')].map((a) => a.getAttribute('href'))`), [`#observation/${encodeURIComponent(fx.o)}`], 'the why line links the evidence in full');
    assert.equal(await p.ev(`picks[${JSON.stringify(fx.qA)}] ?? null`), 'Stripe', 'the preselected pick is the one a press sends');
  });
  await t.test('A3 the door line opens with a bold Two-way door. or One-way door., and no Stakes label', async () => {
    assert.match((await p.ev(part(fx.qA, '.qv-bar .qv-door')))?.text ?? '', /^Two-way door\. /);
    assert.equal(await p.ev(`${card(fx.qA)}?.querySelector('.qv-door > b:first-child')?.textContent ?? null`), 'Two-way door.');
    assert.equal(await p.ev(`/Stakes/.test(${card(fx.qA)}.textContent)`), false);
  });
  await t.test('A4 what it approves, the default and its deadline', async () => {
    assert.match((await p.ev(part(fx.qA, '.qv-bar .qv-approves')))?.text ?? '', /^Your answer approves each of these, once: chore-receipts, chore-refunds$/);
    assert.match((await p.ev(part(fx.qA, '.qv-bar .qv-default')))?.text ?? '', /^If you don’t answer by .+, the supervisor goes with: Stripe$/);
  });
  await t.test('A5 the note box holds the standing-rule checkbox, Answer to its right, in view', async () => {
    const box = await p.ev(rectOf(`#q-${fx.qA} .qv-bar .qv-row .cbox`));
    const ans = await p.ev(rectOf(`#q-${fx.qA} .qv-bar .qv-row button[data-answer]`));
    assert.ok(box && ans && ans.left >= box.right - 1 && ans.bottom <= box.bottom + 2 && ans.top >= box.top - 2 - ans.height, `Answer (${JSON.stringify(ans)}) right of the box (${JSON.stringify(box)})`);
    assert.equal(await p.ev(`!!${card(fx.qA)}.querySelector('.qv-row .cbox input[data-rulebox]')`), true, 'the standing rule inside the box');
    const body = await p.ev(rectOf('#th-body'));
    assert.ok(ans.bottom <= body.bottom + 1 && ans.top >= body.top, 'Answer is in the panel\'s view');
  });
  await t.test('A6 a one-way door: One-way door. and No default, because: a one-way door waits for you.', async () => {
    await fresh(P, fx.qD);
    assert.equal((await p.ev(part(fx.qD, '.qv-ctx .badge')))?.text, 'One-way door');
    assert.equal(await p.ev(`${card(fx.qD)}?.querySelector('.qv-door > b:first-child')?.textContent ?? null`), 'One-way door.');
    assert.equal((await p.ev(part(fx.qD, '.qv-bar .qv-default')))?.text, 'No default, because: a one-way door waits for you.');
  });
  await t.test('A7 eight long choices: the answer stops at 60% of the panel, scrolls inside, Answer in view', async () => {
    await fresh(P, fx.q8);
    const body = await p.ev(rectOf('#th-body'));
    const bar = await p.ev(rectOf(`#q-${fx.q8} .qv-bar`));
    assert.ok(bar, 'the pinned answer');
    const share = bar.height / body.height;
    assert.ok(Math.abs(share - 0.6) <= 0.02, `the answer is ${(share * 100).toFixed(1)}% of the panel`);
    assert.equal(await p.ev(`(() => { const b = ${card(fx.q8)}.querySelector('.qv-body'); return b.scrollHeight > b.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(b).overflowY); })()`), true, 'its middle scrolls inside');
    const ans = await p.ev(rectOf(`#q-${fx.q8} button[data-answer]`));
    assert.ok(ans.top >= body.top && ans.bottom <= body.bottom + 1, 'Answer in view');
    await p.ev(`document.getElementById('th-body').scrollTop = 1e6; ${card(fx.q8)}.querySelector('.qv-body').scrollTop = 1e6; void 0`);
    const ans2 = await p.ev(rectOf(`#q-${fx.q8} button[data-answer]`));
    assert.ok(ans2.top >= body.top && ans2.bottom <= body.bottom + 1, 'Answer still in view, scrolled');
  });
  await t.test('A7b a long context and its answer at 390×700: the context\'s last line reachable by scrolling, Answer in view', async () => {
    await P.size(390, 700);
    await fresh(P, fx.qL);
    const body = await p.ev(rectOf('#th-body'));
    const seen = (r) => !!r && r.top >= body.top && r.bottom <= body.bottom + 1;
    // the context's last line, as a box (a text node of its own: qblock puts a <br> between lines)
    const last = `(() => { const c = ${card(fx.qL)}?.querySelector('.qv-ctx .ctx'); if (!c) return null; const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.textContent.trim() === 'Context line 40 of 40.') { const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; } return null; })()`;
    const frame = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
    const bar0 = await p.ev(rectOf(`#q-${fx.qL} .qv-bar`)), last0 = await p.ev(last);
    assert.ok(bar0 && last0 && last0.bottom > Math.min(bar0.top, body.bottom),`the last line (${JSON.stringify(last0)}) starts out of sight, under or past the answer (${JSON.stringify(bar0)})`);
    // its answer is long too: at its cap, 60% of #th-body's content height, its middle scrolling inside
    const cap = await p.ev(`(() => { const t = document.getElementById('th-body'), cs = getComputedStyle(t), b = ${card(fx.qL)}.querySelector('.qv-bar'), m = b.querySelector('.qv-body'); return { bar: b.getBoundingClientRect().height, content: t.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), sh: m.scrollHeight, ch: m.clientHeight }; })()`);
    assert.ok(Math.abs(cap.bar - 0.6 * cap.content) <= 0.02 * cap.content && cap.sh > cap.ch, `the answer at its cap, its middle scrolling (${JSON.stringify(cap)})`);
    const ans = await p.ev(rectOf(`#q-${fx.qL} button[data-answer]`));
    assert.ok(seen(ans), `Answer in view at the top (${JSON.stringify(ans)}, the panel ${JSON.stringify(body)})`);
    await p.ev(`document.getElementById('th-body').scrollTop = 1e6; void 0`);
    await p.ev(frame);
    const bar = await p.ev(rectOf(`#q-${fx.qL} .qv-bar`)), end = await p.ev(last);
    assert.ok(end && end.top >= body.top && end.bottom <= bar.top + 1, `the last line (${JSON.stringify(end)}) shown above the answer (${JSON.stringify(bar)}), scrolled`);
    const ans2 = await p.ev(rectOf(`#q-${fx.qL} button[data-answer]`));
    assert.ok(seen(ans2), `Answer still in view while it is (${JSON.stringify(ans2)})`);
    // the answer never overflows sideways: nothing in it wider than it, and it ends inside the panel
    const side = await p.ev(`(() => { const b = ${card(fx.qL)}.querySelector('.qv-bar'); return { sw: b.scrollWidth, cw: b.clientWidth, right: b.getBoundingClientRect().right }; })()`);
    assert.ok(side.sw <= side.cw + 1 && side.right <= body.right + 1, `the answer fits the panel's width (${JSON.stringify(side)}, the panel's right ${body.right})`);
  });
});

// The bodies kit-100's card posted for each pick, recorded at main 972c88ed by this file's own steps there (the
// question's id as <q>, its seen hash as <seen>, an upload's path as <upload>).
const MAIN = {
  pick: {"url":"/api/answer","body":{"id":"<q>","answer":"","choice":"Adyen","seen":"<seen>"}},
  other: {"url":"/api/answer","body":{"id":"<q>","answer":"Use Braintree instead","choice":null,"seen":"<seen>"}},
  file: {"url":"/api/answer","body":{"id":"<q>","answer":"See the price sheet","choice":"Mollie","seen":"<seen>","files":[{"name":"prices.txt","path":"<upload>","bytes":11}]}},
  rule: {"url":"/api/answer","body":{"id":"<q>","answer":"","choice":"Adyen","rule":"Adyen: the standing answer to questions like “Which processor?”","seen":"<seen>"}},
  repick: {"url":"/api/answer","body":{"id":"<q>","answer":"cheaper","choice":"Mollie","seen":"<seen>"}},
  'goal-approve': {"url":"/api/goal-decide","body":{"id":"<g>","verdict":"approve"}},
  'goal-refine': {"url":"/api/goal-decide","body":{"id":"<g>","verdict":"refine","notes":"Narrow the measure"}},
  'goal-letgo': {"url":"/api/goal-decide","body":{"id":"<g>","verdict":"let-go"}},
  'review-back': {"url":"/api/answer","body":{"id":"<q>","answer":"The heading is wrong","decline":true,"seen":"<seen>"}},
  secret: {"url":"/api/secret","body":{"id":"<q>","values":{"KEY":"sk-test-1"}}},
  'met-yes': {"url":"/api/answer","body":{"id":"<q>","answer":"","choice":"Yes","seen":"<seen>"}},
};
// a body as MAIN keeps it: ids, the seen hash and an upload's path put back as their names
function norm(post, fx, qid, hash) {
  const s = JSON.stringify(post, (k, v) => (k === 'path' && typeof v === 'string' && post.url !== '/api/goal-decide' ? '<upload>' : v));
  return JSON.parse(s.replaceAll(qid, '<q>').replaceAll(hash, '<seen>').replace(/"g-[^"]+"/g, '"<g>"'));
}
// the posts since n, the last one as MAIN keeps it
const lastPost = async ({ p, soon, fx }, n, qid) => {
  await soon(`window.__posts.length > ${n}`, 'a post');
  const post = await p.ev('window.__posts[window.__posts.length - 1]');
  const hash = await p.ev(`DATA.questions.find((q) => q.id === ${JSON.stringify(qid)})?.hash ?? ''`);
  return norm(post, fx, qid, hash);
};
// QT_RECORD=1 (run at main to record MAIN): print each body instead of comparing it, and skip the view's own checks
const RECORD = !!process.env.QT_RECORD;
const same = (got, key, what = key) => { if (RECORD) return void console.log(`RECORD ${key} ${JSON.stringify(got)}`); assert.deepEqual(got, MAIN[key], what); };
// a question's view, its note and pick as they were never touched: the page loaded again (a faked answer leaves the
// page thinking it answered), then the question opened from its row
async function fresh(P, qid) {
  const { p, soon, fx } = P;
  const fake = await p.ev('window.__fake');
  // no leave-page prompt: a faked answer or an upload can leave SAVING (the page's count of sends in flight) above 0, and
  // its beforeunload listener (index.html:8425) then asks; one still asked is accepted below
  await p.ev('SAVING = 0; history.replaceState(null, "", "#overview?th=inbox"); void 0');
  await p.send('Page.reload', { ignoreCache: false });
  for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 300)); await p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
  await soon(`document.readyState === 'complete' && typeof DATA === "object" && DATA !== null && TL.have > 0 && !!document.querySelector('#tl-list [data-feed="q:${fx.qA}"]')`, 'the page again');
  if (fake) await p.ev('window.__fake = true; void 0');
  await openRow(P, qid);
}
// a press as the owner makes it: the control brought into view (inside the bar's own scroll too), then clicked
const tap = async (P, sel) => {
  await P.p.ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'nearest' }); void 0`);
  await P.soon(STEADY(sel), `${sel} at rest`);
  await P.p.click(sel);
};
// an element whose box is the same on two reads in a row
const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;
const choose = (P, qid, label) => tap(P, `#q-${qid} input[data-pick][value="${label}"]`);
const typeNote = async (P, qid, words) => { await tap(P, `#q-${qid} textarea[data-q]`); await P.p.type(words); };
const answer = (P, qid) => tap(P, `#q-${qid} button[data-answer]`);

test('question view sends what it shows: the same POST /api/answer body as kit-100\'s card', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  await p.ev('window.__fake = true; void 0');
  const n = () => p.ev('window.__posts.length');
  // the one change in what is sent: the recommended choice is preselected, so Answer with nothing else pressed sends it
  // (main's body for a pick, with Stripe; at main the press posts nothing: "Pick a choice or write an answer.")
  await t.test('B0 Answer with nothing else pressed sends the preselected recommended choice', async () => {
    await fresh(P, fx.qA);
    const k = await n(); await answer(P, fx.qA);
    if (RECORD) return;
    await soon(`window.__posts.length > ${k}`, 'a post with nothing pressed but Answer');
    assert.deepEqual(await lastPost(P, k, fx.qA), { ...MAIN.pick, body: { ...MAIN.pick.body, choice: 'Stripe' } });
  });
  await t.test('B1 a picked choice', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "pick");
  });
  await t.test('B2 Something else, with words', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, '__other');
    await typeNote(P, fx.qA, 'Use Braintree instead');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "other");
  });
  await t.test('B3 a note with a file', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Mollie');
    await typeNote(P, fx.qA, 'See the price sheet');
    await p.ev(`window.__drop('#q-${fx.qA} .dropbox[data-drop="q:${fx.qA}"]', [{ name: 'prices.txt', text: 'Stripe 2.9%' }]); void 0`);
    await soon(`(ATTACH.get('q:${fx.qA}') || []).some((x) => x.state === 'ok')`, 'the file uploaded');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "file");
  });
  await t.test('B4 the standing rule ticked', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    await tap(P, `#q-${fx.qA} input[data-rulebox]`);
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "rule");
  });
  await t.test('B5 a pick changed after the note is typed sends the new pick', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    await typeNote(P, fx.qA, 'cheaper');
    await choose(P, fx.qA, 'Mollie');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "repick");
  });
  // what is sent is the radio shown: the page's memory of the pick (picks) set apart from the checked radio, with no redraw
  await t.test('B6 the press sends the checked radio, not the page\'s memory of the pick', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    const k = await n();
    await p.ev(`picks[${JSON.stringify(fx.qA)}] = 'Mollie'; ${card(fx.qA)}.querySelector('button[data-answer]').click(); void 0`);
    if (RECORD) return;
    assert.equal((await lastPost(P, k, fx.qA)).body.choice, 'Adyen', 'the checked radio');
  });
  await t.test('B7 a press on the side peek\'s copy shows its refusal on that copy, not on the Inbox\'s', async () => {
    await fresh(P, fx.qA);
    await p.ev(`location.hash = '#q/${fx.qA}'; void 0`);
    await soon(`!!document.querySelector('#drawer-body [id="p-q-${fx.qA}"] button[data-answer]')`, "qA's peek copy");
    // the pick first, and the peek at rest after the redraw it brings; then Answer on the copy as drawn
    await p.ev(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="__other"]').click(); void 0`);
    await soon(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="__other"]')?.checked === true`, "Something else picked on the peek copy");
    await p.ev('new Promise((r) => setTimeout(r, 1500))');
    await p.ev(`document.querySelector('#p-q-${fx.qA} button[data-answer]').click(); void 0`);
    if (RECORD) return;
    await soon(`(document.getElementById('e-p-${fx.qA}')?.textContent ?? '') !== ''`, "the refusal on the peek copy's error line");
    assert.equal(await p.ev(`document.getElementById('e-${fx.qA}')?.textContent ?? ''`), '', "the Inbox copy's error line stays empty");
  });
  // two copies open at once: a pick on the peek is the pick both copies draw (Review focus 3)
  await t.test('B8 a pick on the side peek\'s copy is checked on the Inbox copy after a redraw', async () => {
    await fresh(P, fx.qA);
    await p.ev(`location.hash = '#q/${fx.qA}'; void 0`);
    await soon(`!!document.querySelector('#drawer-body [id="p-q-${fx.qA}"] input[data-pick][value="Mollie"]')`, "qA's peek copy");
    await p.ev(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="Mollie"]').click(); void 0`);
    await soon(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="Mollie"]')?.checked === true`, 'Mollie picked on the peek copy');
    // both copies drawn again from the page's data, as a poll does
    await p.ev('load({ force: true })');
    if (RECORD) return;
    assert.equal(await p.ev(`document.querySelector('#q-${fx.qA} input[data-pick][value="Mollie"]')?.checked ?? null`), true, 'Mollie checked on the Inbox copy');
  });
});

test('question view kinds: each kind\'s own controls in the pinned bottom, posting what they post at main', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  await p.ev('window.__fake = true; void 0');
  const n = () => p.ev('window.__posts.length');
  const inBar = (qid, sel) => p.ev(`(() => { const e = ${card(qid)}?.querySelector(${JSON.stringify(`.qv-bar ${sel}`)}); return !!e && (${SEEN})(e); })()`);
  await t.test('C1 a goal approval: Approve, Refine and Let go, each posting what it posts at main', async () => {
    for (const [label, note, key] of [['Approve', '', 'goal-approve'], ['Refine', 'Narrow the measure', 'goal-refine'], ['Let go', '', 'goal-letgo']]) {
      await fresh(P, fx.qG);
      if (!RECORD) assert.equal(await inBar(fx.qG, `input[data-pick][value="${label}"]`), true, `${label} in the pinned bottom`);
      await choose(P, fx.qG, label);
      if (note) await typeNote(P, fx.qG, note);
      const k = await n(); await answer(P, fx.qG);
      same(await lastPost(P, k, fx.qG), key, label);
    }
  });
  await t.test('C2 a review: its review link and Send back, posting what it posts at main', async () => {
    await fresh(P, fx.qR);
    if (!RECORD) assert.equal(await inBar(fx.qR, '[data-open-review]'), true, 'Open the review in the pinned bottom');
    if (!RECORD) assert.equal(await inBar(fx.qR, '[data-decline-open]'), true, 'Send it back in the pinned bottom');
    // the form opened and its box focused before a poll's redraw can close it again (it stays open once it has words)
    for (let i = 0; ; i++) {
      await tap(P, `#q-${fx.qR} [data-decline-open]`);
      await p.ev(`document.querySelector('#q-${fx.qR} textarea[data-q]')?.focus(); void 0`);
      if (await p.ev(`document.activeElement?.matches('#q-${fx.qR} textarea[data-q]') && (${SEEN})(document.activeElement)`)) break;
      assert.ok(i < 5, 'the send-back form opens');
    }
    await p.type('The heading is wrong');
    const k = await n(); await tap(P, `#q-${fx.qR} [data-decline]`);
    same(await lastPost(P, k, fx.qR), 'review-back');
  });
  await t.test('C3 an owner-action: its secret fields and Post, posting what it posts at main', async () => {
    await fresh(P, fx.qS);
    if (!RECORD) assert.equal(await inBar(fx.qS, 'textarea[data-secret]'), true, 'the secret field in the pinned bottom');
    if (!RECORD) assert.equal(await inBar(fx.qS, '[data-post-secrets]'), true, 'Post in the pinned bottom');
    assert.equal(await p.ev(`${card(fx.qS)}.querySelector('.qv-bar input[data-pick]')`), null, 'no radio on a secrets bar');
    await tap(P, `#q-${fx.qS} textarea[data-secret]`);
    await p.type('sk-test-1');
    const k = await n(); await tap(P, `#q-${fx.qS} [data-post-secrets]`);
    same(await lastPost(P, k, fx.qS), "secret");
  });
  await t.test('C4 a goal-met: Yes and No, posting what it posts at main', async () => {
    await fresh(P, fx.qM);
    if (!RECORD) assert.equal(await inBar(fx.qM, 'input[data-pick][value="Yes"]'), true, 'Yes in the pinned bottom');
    if (!RECORD) assert.equal(await inBar(fx.qM, 'input[data-pick][value="No"]'), true, 'No in the pinned bottom');
    await choose(P, fx.qM, 'Yes');
    const k = await n(); await answer(P, fx.qM);
    same(await lastPost(P, k, fx.qM), 'met-yes');
  });
});

test('ask about this: the question\'s own thread in the panel, Back to the answer, and the address walked back', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 400000 }, async (t) => {
  const P = await open(t);
  const { p, soon, fx } = P;
  const head = () => p.ev('Object.fromEntries(new URLSearchParams(location.hash.split("?")[1] || ""))');
  // each check from its own address, the page loaded again there (so none rests on another's steps)
  const at = async (hash) => {
    await p.ev(`history.replaceState(null, '', ${JSON.stringify(hash.replace(/\$\{(\w+)\}/g, (m, k) => fx[k]))}); void 0`);
    await p.send('Page.reload', { ignoreCache: false });
    for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 300)); await p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
    await soon(`document.readyState === 'complete' && typeof DATA === 'object' && DATA !== null && TL.have > 0 && !!document.querySelector('#tl-list [data-feed="q:${fx.qA}"]')`, `the page at ${hash}`);
  };
  // the chat side (d-20261201-185248005): the thread's card inside the question's view, its composer shown, the answer bar not
  const inView = (qid) => `!!document.getElementById('tl-card')?.closest(${JSON.stringify(`#q-${qid}`)}) && (${SEEN})(document.getElementById('tl-card'))`;
  const chat = `TL.open === ${JSON.stringify(fx.Tq)} && ${inView(fx.qA)} && (${SEEN})(document.getElementById('tl-c-text'))`;
  // d-20261201-185248005: #th-card-slot is unchanged for every other thread
  await t.test('D13 a thread with no question subject still opens in #th-card-slot, with Resolve', async () => {
    await at('#overview?th=inbox&t=${To}');
    await soon(`TL.open === ${JSON.stringify(fx.To)} && document.getElementById('tl-card').parentElement.id === 'th-card-slot' && (${SEEN})(document.getElementById('tl-card'))`, "To's card in #th-card-slot");
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card [data-tl-resolve]'))`), true, 'Resolve, as today');
    assert.equal(await p.ev(`!!document.querySelector('#tl-card [data-qv-back]')`), false, 'no question Back');
    // and opened over qA's view (i=qA): still #th-card-slot's, never the view's, after a read of the threads too
    await at('#overview?th=inbox&i=${qA}&t=${To}');
    await soon(`TL.open === ${JSON.stringify(fx.To)} && (${SEEN})(document.getElementById('tl-card'))`, "To's card over qA's view");
    await p.ev('tlRefresh().then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))');
    assert.equal(await p.ev(`document.getElementById('tl-card').parentElement.id`), 'th-card-slot', "To's card in #th-card-slot over qA's view");
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card [data-tl-resolve]'))`), true, 'Resolve, over the view too');
  });
  await t.test('D1 opening a question from the feed sets i=<q-id>, a new entry', async () => {
    await at('#overview?th=inbox');
    const len = await p.ev('history.length');
    await openRow(P, fx.qA);
    assert.equal((await head()).i, fx.qA, 'i in the head');
    assert.equal(await p.ev('history.length'), len + 1, 'a history entry');
  });
  await t.test('D12 both sides keep the question\'s context and its turns; Ask about this counts them', async () => {
    await at('#overview?th=inbox&i=${qA}');
    const both = (side) => `(${SEEN})(${card(fx.qA)}?.querySelector('.qv-ctx')) && ${inView(fx.qA)} && [...document.querySelectorAll('#tl-c-turns .tl-turn')].some((e) => (${SEEN})(e))`;
    await soon(`${both('answer')} && (${SEEN})(${card(fx.qA)}.querySelector('.qv-bar'))`, 'the answer side: context, turns and the answer bar');
    assert.equal(await p.ev(`(${SEEN})(document.getElementById('tl-c-text'))`), false, 'the answer side: no chat composer');
    const turns = await p.ev("[...document.querySelectorAll('#tl-c-turns .tl-turn')].length");
    assert.equal(await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]').textContent.replace(/\\s+/g, ' ').trim()`), `Ask about this · ${turns}`);
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]').click(); void 0`);
    await soon(`${both('chat')} && (${SEEN})(document.getElementById('tl-c-text')) && !(${SEEN})(${card(fx.qA)}.querySelector('.qv-bar'))`, 'the chat side: context, turns and the composer, no answer bar');
  });
  await t.test('D2 Ask about this at the bar\'s top right', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    const ask = await p.ev(rectOf(`#q-${fx.qA} .qv-bar [data-qv-ask]`));
    const bar = await p.ev(rectOf(`#q-${fx.qA} .qv-bar`));
    assert.ok(ask && bar && bar.right - ask.right <= 24 && ask.top - bar.top <= 16, `Ask about this (${JSON.stringify(ask)}) at the top right of the bar (${JSON.stringify(bar)})`);
    assert.match(await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]').textContent.trim()`), /^Ask about this\b/);
  });
  await t.test('D3 Ask about this swaps the bar to its thread\'s chat inside the view, pushing t=<thread id> beside i', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    const len = await p.ev('history.length');
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(chat, "Tq's chat inside qA's view");
    const h = await head();
    assert.deepEqual([h.i, h.t, await p.ev('history.length')], [fx.qA, fx.Tq, len + 1], 'i kept, t pushed, a new entry');
    assert.equal(await p.ev(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`), false, 'the answer side gives way to the chat');
  });
  await t.test('D4 the chat side: Back at its top left, no Resolve', async () => {
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(chat, "Tq's chat inside qA's view");
    const back = await p.ev(rectOf('#tl-c-bar [data-qv-back]'));
    const bar = await p.ev(rectOf('#tl-c-bar'));
    assert.ok(back && bar && back.left - bar.left <= 16 && back.top - bar.top <= 16, `Back (${JSON.stringify(back)}) at the top left of the bar (${JSON.stringify(bar)})`);
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card [data-tl-resolve]'))`), false, 'no Resolve');
  });
  await t.test('D5 Back returns to the answer with the pick kept', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    await choose(P, fx.qA, 'Mollie');
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(chat, "Tq's card in the panel");
    await p.click('#tl-c-bar [data-qv-back]');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar')) && TL.open === null`, 'the answer again');
    assert.equal(await p.ev(`${card(fx.qA)}.querySelector('input[data-pick][value="Mollie"]').checked`), true, 'Mollie still picked');
    const h = await head();
    assert.deepEqual([h.i, h.t], [fx.qA, undefined], 'i kept, t dropped');
  });
  await t.test('D6 history Back walks t, then i, in reverse', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(chat, "Tq's card in the panel");
    await p.ev('history.back(); void 0');
    await soon(`TL.open === null && (${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`, 'back: the answer');
    assert.deepEqual([(await head()).i, (await head()).t], [fx.qA, undefined], 'back once: i, no t');
    await p.ev('history.back(); void 0');
    await soon(`(${SEEN})(document.getElementById('tl-list'))`, 'back again: the feed');
    assert.equal((await head()).i, undefined, 'back twice: no i');
  });
  await t.test('D7 a question with no thread: the first send posts thread-new with the question as subject, then t is pushed', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qD);
    await p.ev(`${card(fx.qD)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(`${inView(fx.qD)} && (${SEEN})(document.getElementById('tl-c-text'))`, "a new chat inside qD's view");
    const k = await p.ev('window.__posts.length');
    await p.click('#tl-c-text');
    await p.type('Why keep it?');
    await p.click('[data-tl-send]');
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/thread-new')`, 'thread-new');
    const post = await p.ev(`window.__posts.slice(${k}).find((x) => x.url === '/api/thread-new')`);
    assert.deepEqual([post.body.subject, post.body.text], [{ kind: 'item', ref: `question:${fx.qD}` }, 'Why keep it?'], 'the question as subject');
    await soon(`/[?&]t=t-/.test(location.hash) && /[?&]i=${fx.qD}/.test(location.hash)`, 't pushed beside i');
  });
  // final-1 F2: D7's adopt is for the view's own question only; a draft about another record (goal G, as a Shift+click
  // on it starts one) sent while qA's view is open starts its thread with no t in the head
  await t.test('D19 a goal\'s draft sent beside the view leaves t out of the head', async () => {
    await at('#overview?th=inbox&i=${qA}');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`, "qA's view open");
    // the draft as a Shift+click on G starts it (tlStart, the hit a Shift+click or a peek's Start a thread hands it): a
    // cold head with i and p=g/<G> draws no peek beside the view, so its button can't be pressed here
    await p.ev(`tlStart({ subject: { kind: 'item', ref: 'goal:${fx.G}', quote: 'Launch checkout' }, title: 'Launch checkout', x: 200, y: 200 }); void 0`);
    await soon(`TL.draft?.subject?.ref === 'goal:${fx.G}' && TH.i === ${JSON.stringify(fx.qA)} && (${SEEN})(document.getElementById('tl-c-text'))`, "a draft about G, qA's view still open");
    const k = await p.ev('window.__posts.length');
    await p.click('#tl-c-text');
    await p.type('Is G on track?');
    await p.click('[data-tl-send]');
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/thread-new')`, 'thread-new');
    const post = await p.ev(`window.__posts.slice(${k}).find((x) => x.url === '/api/thread-new')`);
    assert.equal(post.body.subject?.ref, `goal:${fx.G}`, 'the goal as subject');
    // the threads read that has the new thread is where an adopt would push t (thAdopt)
    await soon(`!!TL.open && !String(TL.open).startsWith('pending-') && TL.raw.some((x) => x.id === TL.open)`, 'the new thread read, open');
    await p.ev('tlRefresh().then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))');
    const h = await head();
    assert.deepEqual([h.t, h.i], [undefined, fx.qA], `no t in the head, the view's i kept: ${await p.ev('location.hash')}`);
  });
  await t.test('D8 a cold load of i=<q-id> opens its view', async () => {
    await at('#overview?th=inbox&i=${qA}');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar')) && !(${SEEN})(document.getElementById('tl-list'))`, "qA's view from its address");
  });
  // last: it leaves a proposal on Tq
  await t.test('D9 a proposal on that thread shows as a supervisor turn, not as the resolve side', async () => {
    fx.dt(['thread', 'ready', fx.Tq, '--outcome', 'Stripe, as recommended']);
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(`!!TL.threads.find((x) => x.id === ${JSON.stringify(fx.Tq)})?.ready && TL.open === ${JSON.stringify(fx.Tq)} && (${SEEN})(document.getElementById('tl-card'))`, 'the proposal read, Tq open');
    await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    assert.equal(await p.ev(`[...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].some((e) => e.textContent.includes('Stripe, as recommended'))`), true, 'the proposal as a supervisor turn');
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-c-ready .tl-ready'))`), false, 'no resolve side');
  });
  // plan-1 F1, F6: a data read rebuilds #questions under the chat; the card goes back into the view with its words
  await t.test('D16 a redraw under the chat side keeps the card in the view, its words, and its focus', async () => {
    const frames = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(chat, "Tq's chat inside qA's view");
    await p.click('#tl-c-text');
    await p.type('draft words');
    // (a) blurred: a threads read and a forced redraw
    await p.ev('document.activeElement.blur(); void 0');
    await p.ev('tlRefresh().then(() => true)');
    await p.ev('redrawNow(); void 0');
    await p.ev(frames);
    assert.deepEqual(await p.ev(`[${inView(fx.qA)}, (${SEEN})(document.getElementById('tl-c-text')), document.getElementById('tl-c-text')?.value ?? null, TL.open]`), [true, true, 'draft words', fx.Tq], 'blurred: the card in the view, its composer shown, the words kept, Tq open');
    // (b) focused: a forced redraw rebuilds #questions under the focused composer
    await p.ev("document.getElementById('tl-c-text').focus(); void 0");
    await p.ev('redrawNow(); void 0');
    await p.ev(frames);
    assert.deepEqual(await p.ev(`[document.getElementById('tl-c-text')?.value ?? null, document.activeElement?.id ?? null, ${inView(fx.qA)}]`), ['draft words', 'tl-c-text', true], 'focused: the words kept, the focus on the composer');
    // the draft let go, so the next checks start with an empty box
    await p.ev("(() => { const b = document.getElementById('tl-c-text'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); b.blur(); })(); void 0");
  });
  // dashboard-shell@5 (c): a question thread's talk/ link opens that question's view on its chat side
  await t.test('D14 a cold #talk/<thread> of a question thread opens its view on the chat side', async () => {
    await at(`#talk/${fx.Tq}`);
    await soon(`${chat} && (${SEEN})(${card(fx.qA)}?.querySelector('.qv-ctx'))`, "qA's view, Tq's chat inside it");
    const h = await head();
    assert.deepEqual([h.th, h.i, h.t], ['inbox', fx.qA, fx.Tq], 'the head it lands on');
  });
  // dashboard-shell@5 (b): an open question's thread t comes with its i
  await t.test('D15 t of a question thread with no i gets its i, in place', async () => {
    await at('#overview?th=inbox&t=${Tq}');
    await soon(`new URLSearchParams(location.hash.split('?')[1]).get('i') === ${JSON.stringify(fx.qA)} && ${chat}`, 'i added beside t, the chat inside the view');
  });
  // review focus: the question's thread resolved elsewhere while its chat side is open; Back still returns to the answer
  await t.test('D17 its thread resolved elsewhere while the chat side shows: Back still returns to the answer', async () => {
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(chat, "Tq's chat inside qA's view");
    fx.own(['thread', 'resolve', fx.Tq, '--outcome', 'done']);
    const end = Date.now() + 30000;
    for (;;) {
      await p.ev('tlRefresh().then(() => true)');
      if (await p.ev(`TL.threads.find((x) => x.id === ${JSON.stringify(fx.Tq)})?.status === 'resolved'`)) break;
      assert.ok(Date.now() < end, 'timed out: Tq read as resolved');
      await new Promise((r) => setTimeout(r, 200));
    }
    await soon(`TL.open === ${JSON.stringify(fx.Tq)} && ${inView(fx.qA)} && (${SEEN})(document.querySelector('#tl-c-bar [data-qv-back]'))`, 'the chat side, Tq resolved, Back shown');
    // the chat side says the thread is resolved (task-6 F2)
    assert.match(await p.ev("document.getElementById('tl-c-state')?.textContent ?? ''"), /^Resolved: done\./, 'the chat side shows Tq resolved');
    await p.click('#tl-c-bar [data-qv-back]');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar')) && TL.open === null`, 'the answer again');
    const h = await head();
    assert.deepEqual([h.i, h.t], [fx.qA, undefined], 'i kept, t dropped');
  });
  // dashboard-shell@4 (shell.md:133): an i the Inbox has no card for is replaced by that record's peek, p=q/<id>
  await t.test('D10 an i with no open question is replaced by p=q/<id>, in place', async () => {
    const gone = 'q-20260101-000000000-supervisor';
    await at(`#overview?th=inbox&i=${gone}`);
    await soon(`!/[?&]i=/.test(location.hash) && new URLSearchParams(location.hash.split('?')[1]).get('p') === 'q/${gone}'`, 'i replaced by p=q/<id>');
    // stamped as a cold p head is (dashboard-shell §7): its page the head without p, depth 1, so closing the peek can leave it
    const st = await p.ev('history.state');
    assert.deepEqual([typeof st?.page === 'string' && !/[?&]p=/.test(st.page), st?.depth, st?.openedHere], [true, 1, false], `the entry stamped as a cold peek: ${JSON.stringify(st)}`);
  });
  // task-6 F1: a question's side peek, Start a thread, with no thread and its view not open: a draft as before (kit-88)
  await t.test('D18 a question peek\'s Start a thread opens a draft about it, its view not open', async () => {
    await at('#overview?th=inbox');
    await p.ev(`location.hash = '#q/${fx.q8}'; void 0`);
    const btn = `#drawer-body [data-thread-on="question:${fx.q8}"]`;
    await soon(`(${SEEN})(document.querySelector(${JSON.stringify(btn)}))`, "q8's peek with Start a thread");
    // (pressed in the page: at 1440px the open panel lies over the peek's right edge, where the button may be)
    await p.ev(`document.querySelector(${JSON.stringify(btn)}).click(); void 0`);
    await soon(`TL.draft?.subject?.ref === 'question:${fx.q8}' && !document.getElementById('tl-card').hidden && (${SEEN})(document.getElementById('tl-c-text'))`, "a draft about q8, its composer shown");
    assert.equal(await p.ev("document.activeElement?.id ?? null"), 'tl-c-text', 'its composer focused');
  });
  // task-5-2 F1 (dashboard-shell §7: a stamp's page never holds p): a question answered elsewhere while a talk/ link is
  // open over its view: the page under the link loses the i, with no p in its place (it answers q8)
  await t.test('D11b under a talk/ link, a question answered elsewhere leaves the page under it with no i and no p', async () => {
    await at('#overview?th=inbox&i=${q8}');
    await soon(`(${SEEN})(${card(fx.q8)}?.querySelector('.qv-bar'))`, "q8's view open");
    await p.ev(`location.hash = '#talk/${fx.To}'; void 0`);
    await soon(`TL.open === ${JSON.stringify(fx.To)} && location.hash.startsWith('#talk/') && /[?&]i=/.test(history.state?.page ?? '')`, "To's card over q8's view, i in the page under the link");
    fx.own(['answer', fx.q8, 'Option 3']);
    await soon(`!DATA.questions.some((q) => q.id === ${JSON.stringify(fx.q8)}) && !/[?&]i=/.test(history.state?.page ?? '')`, 'q8 answered, its i gone from the page under the link', 30000);
    const st = await p.ev('({ hash: location.hash, page: history.state?.page ?? null })');
    assert.ok(st.hash.startsWith('#talk/'), `the link left on screen: ${st.hash}`);
    assert.equal(/[?&]p=/.test(st.page ?? ''), false, `no p in the page under a link: ${st.page}`);
  });
  // last of all: it answers qA. A question answered elsewhere while its view is open: the view closes, i becomes its peek
  await t.test('D11 the question answered elsewhere: its view closes and i becomes p=q/<id>', async () => {
    await at('#overview?th=inbox&i=${qA}');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`, "qA's view open");
    fx.own(['answer', fx.qA, 'Stripe']);
    await soon(`!DATA.questions.some((q) => q.id === ${JSON.stringify(fx.qA)}) && !/[?&]i=/.test(location.hash) && new URLSearchParams(location.hash.split('?')[1]).get('p') === 'q/${fx.qA}'`, 'the view closed, i become its peek', 30000);
    // the thread card survived the read that emptied #questions of qA (tlCard put it back)
    assert.equal(await p.ev("document.getElementById('tl-card')?.isConnected === true"), true, 'the thread card still in the page');
  });
});

test('question view: one answer layout in qt-question, taking a question and a heading', async () => {
  // the apps tree has no index.html: its two files that hold these functions, types stripped (the blanks stripping leaves
  // before ) or , dropped, as the kit's copies' stripped helper does) and export dropped at each line's start
  const { default: module } = await import('node:module');
  const stripped = (rel) => module.stripTypeScriptTypes(fs.readFileSync(new URL(`../apps/dashboard/src/${rel}`, import.meta.url), 'utf8')).replace(/ +(?=[),])/g, '').replace(/^export /gm, '');
  const html = `${stripped('lib/words-plain.ts')}\n${stripped('lib/review-page.ts')}`;
  const region = html.match(/\/\* qt-question start \*\/([\s\S]*?)\/\* qt-question end \*\//)?.[1] ?? '';
  assert.match(region, /^function qAnswer\(q, heading\b/m, 'E1 qAnswer(q, heading, …) is defined in qt-question');
  const qc = html.match(/^function questionCard\([\s\S]*?^}/m)?.[0] ?? '';
  const rc = html.match(/^function reviewCard\([\s\S]*?^}/m)?.[0] ?? '';
  assert.match(qc, /qAnswer\(q, /, 'E2 questionCard draws its answer with qAnswer');
  assert.match(rc, /qAnswer\(q, /, 'E3 reviewCard draws its answer with qAnswer');
});

test('question view in the panel: the measure check at three sizes, light and dark, with three and eight choices', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  const fails = [];
  for (const dark of [false, true]) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [w, h] of [[1440, 900], [720, 800], [390, 844]]) {
      await P.size(w, h);
      for (const qid of [fx.qA, fx.q8]) {
        await fresh(P, qid);
        const got = await measure(p, { view: '#no-such-view', inbox: '#no-such-inbox' });
        assert.equal(await p.ev(`!!${card(qid)}?.querySelector('.qv-bar')`), true, `F0 ${qid}'s view has its pinned answer`);
        for (const f of got) fails.push(`${dark ? 'dark' : 'light'} ${w}x${h} ${qid === fx.qA ? 'three' : 'eight'}: ${f}`);
      }
    }
  }
  assert.deepEqual(fails, [], 'F1 the measure check passes');
});

