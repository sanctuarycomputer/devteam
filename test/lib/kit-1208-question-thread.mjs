// kit-1208: question-thread's project, page and helpers, shared by test/question-thread*.test.mjs (moved from
// test/question-thread.test.mjs as it was; fixture() takes the parts a test builds, open() the row it waits for).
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

const LONG = (n) => `Choice ${n}: ${'a longer way to say what this choice does, so that eight of them run well past the panel '.repeat(2).trim()}`;
// The project: one question of each kind the view draws, made as the supervisor and the owner would.
//   qA  a decision on goal G, three choices with detail, Recommended Stripe (80% sure) with evidence o, a default and its
//       deadline, approving two chores, stake 3; Tq is its own thread (the owner asked about it; the supervisor replied)
//   qD  a one-way door with no default; no thread yet
//   q8  eight long choices
//   qG  a goal approval on goal GA; qM a goal-met on goal GM; qR a review of a committed page; qS a secret to post
//   qL  qA's three choices under a context of 40 lines (A7b)
// kit-1208: parts names the items a test reads (and the siblings its negative and count checks need), each made in
// today's order by today's commands; an item left out still takes its goal's priority, so every kept item's is today's.
// The base (the committed page, o and G) is always made. Every item: ALL.
export const ALL = ['qA', 'qD', 'q8', 'qG', 'qM', 'qR', 'qS', 'qL', 'Tq', 'To'];
export function fixture(root, env, parts = ALL) {
  const want = (k) => parts.includes(k);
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
  const qA = want('qA') ? dt(['ask', '--question', 'Which processor?', '--context', 'Two processors were priced last week.', '--choices', JSON.stringify([{ label: 'Stripe', detail: 'The one we know.' }, { label: 'Adyen', detail: 'Cheaper at volume.' }, { label: 'Mollie', detail: 'Strong in the EU.' }]), '--recommendation', 'Stripe', '--confidence', '0.8', '--default', 'Stripe', '--evidence', o, '--approves', 'chore-receipts', 'chore-refunds', '--goal', G, '--stake', '3', '--urgency', '3']) : null;
  const qD = want('qD') ? dt(['ask', '--kind', 'one-way-door', '--question', 'Drop the old API?', '--choices', '[{"label":"Keep it"},{"label":"Drop it"}]', '--recommendation', 'Keep it', '--stake', '2', '--urgency', '1']) : null;
  const q8 = want('q8') ? dt(['ask', '--question', 'Which of eight?', '--choices', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `Option ${n}`, detail: LONG(n) }))), '--recommendation', 'Option 3', ...RATE]) : null;
  let GA = null, qG = null;
  if (want('qG')) {
    GA = goal('Admins pay alone', 5);
    dt(['goal', 'set', GA, '--milestones', JSON.stringify([{ title: 'Most admins pay alone', target: 0, preconditions: [1, 2], tickets: 2 }])]);
    qG = dt(['ask', '--kind', 'goal-approval', '--goal', GA, '--question', 'Approve the Admins pay alone design?', '--recommendation', 'Yes', '--links', JSON.stringify([{ title: 'The design', path: 'docs/devteam/project/designs/x.md' }]), ...RATE]);
  } else pri++;
  let GM = null, qM = null;
  if (want('qM')) {
    GM = goal('Floor holds');
    own(['goal', 'decide', GM, 'approve', '--force']);
    qM = dt(['ask', '--class', 'goal-met', '--goal', GM, '--recommendation', 'yes']);
  } else pri++;
  const qR = want('qR') ? dt(['ask', '--kind', 'review', '--question', 'Does the page look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]) : null;
  const qS = want('qS') ? dt(['ask', '--kind', 'owner-action', '--question', 'Post the API key', '--secrets', JSON.stringify([{ name: 'KEY', sink: 'file:secrets/key.txt' }]), ...RATE]) : null;
  const qL = want('qL') ? dt(['ask', '--question', 'Which processor, read in full?', '--context', Array.from({ length: 40 }, (_, k) => `Context line ${k + 1} of 40.`).join('\n'), '--choices', JSON.stringify([{ label: 'Stripe', detail: 'The one we know.' }, { label: 'Adyen', detail: 'Cheaper at volume.' }, { label: 'Mollie', detail: 'Strong in the EU.' }]), '--recommendation', 'Stripe', '--confidence', '0.8', '--default', 'Stripe', '--evidence', o, '--goal', G, ...RATE]) : null;
  let Tq = null;
  if (want('Tq')) {
    Tq = own(['thread', 'new', 'Why Stripe over Adyen?', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qA}` })]);
    dt(['thread', 'reply', Tq, 'Stripe is the one the team knows.']);
  }
  const To = want('To') ? own(['thread', 'new', 'Is the build green?']) : null;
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

export async function open(t, parts = ALL, row = 'qA', hash = '#overview?th=inbox') {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-question-view-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'qview');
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
  const url = (h) => `http://127.0.0.1:${port}/${h.replace(/\$\{(\w+)\}/g, (m, k) => fx[k])}`;
  await p.send('Page.navigate', { url: url(hash) });
  const soon = soonIn(p);
  await soon(`typeof DATA === "object" && DATA !== null && TL.have > 0 && document.body.classList.contains("threads-open") && !!document.querySelector('#tl-list [data-feed="q:${fx[row]}"]')`, 'the page, its threads, the panel and the feed');
  return { p, soon, size, fx, root, env, url, row: fx[row] };
}

// shown: laid out and not hidden by an ancestor
export const SEEN = '(el) => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]")';
export const card = (id) => `document.getElementById('q-${id}')`;
// a question opened from its row in the feed, as the owner would
export async function openRow({ p, soon }, qid) {
  await soon(`(${SEEN})(document.querySelector('#tl-list [data-feed="q:${qid}"]'))`, `${qid}'s row`);
  // the row scrolled into view and pressed (a row below the fold is out of a pointer's reach)
  await p.ev(`(() => { const r = document.querySelector('#tl-list [data-feed="q:${qid}"]'); r.scrollIntoView({ block: 'center' }); r.click(); })(); void 0`);
  await soon(`(${SEEN})(${card(qid)}) && !(${SEEN})(document.getElementById('tl-list'))`, `${qid}'s view`);
  await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
}
// a part of an open question's view, as a box and its words
export const part = (qid, sel) => `(() => { const c = ${card(qid)}, e = c && c.querySelector(${JSON.stringify(sel)}); if (!e || !(${SEEN})(e)) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, text: e.textContent.replace(/\\s+/g, ' ').trim() }; })()`;
export const rectOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width }; })()`;

// The bodies kit-100's card posted for each pick, recorded at main 972c88ed by this file's own steps there (the
// question's id as <q>, its seen hash as <seen>, an upload's path as <upload>).
export const MAIN = {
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
export function norm(post, fx, qid, hash) {
  const s = JSON.stringify(post, (k, v) => (k === 'path' && typeof v === 'string' && post.url !== '/api/goal-decide' ? '<upload>' : v));
  return JSON.parse(s.replaceAll(qid, '<q>').replaceAll(hash, '<seen>').replace(/"g-[^"]+"/g, '"<g>"'));
}
// the posts since n, the last one as MAIN keeps it
export const lastPost = async ({ p, soon, fx }, n, qid) => {
  await soon(`window.__posts.length > ${n}`, 'a post');
  const post = await p.ev('window.__posts[window.__posts.length - 1]');
  const hash = await p.ev(`DATA.questions.find((q) => q.id === ${JSON.stringify(qid)})?.hash ?? ''`);
  return norm(post, fx, qid, hash);
};
// QT_RECORD=1 (run at main to record MAIN): print each body instead of comparing it, and skip the view's own checks
export const RECORD = !!process.env.QT_RECORD;
export const same = (got, key, what = key) => { if (RECORD) return void console.log(`RECORD ${key} ${JSON.stringify(got)}`); assert.deepEqual(got, MAIN[key], what); };
// a question's view, its note and pick as they were never touched: the page loaded again (a faked answer leaves the
// page thinking it answered), then the question opened from its row
export async function fresh(P, qid) {
  const { p, soon, fx } = P;
  const fake = await p.ev('window.__fake');
  // no leave-page prompt: a faked answer or an upload can leave SAVING (the page's count of sends in flight) above 0, and
  // its beforeunload listener (index.html:8425) then asks; one still asked is accepted below
  await p.ev('SAVING = 0; history.replaceState(null, "", "#overview?th=inbox"); void 0');
  await p.send('Page.reload', { ignoreCache: false });
  for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 300)); await p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
  await soon(`document.readyState === 'complete' && typeof DATA === "object" && DATA !== null && TL.have > 0 && !!document.querySelector('#tl-list [data-feed="q:${P.row}"]')`, 'the page again');
  if (fake) await p.ev('window.__fake = true; void 0');
  await openRow(P, qid);
}
// a press as the owner makes it: the control brought into view (inside the bar's own scroll too), then clicked
export const tap = async (P, sel) => {
  await P.p.ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'nearest' }); void 0`);
  await P.soon(STEADY(sel), `${sel} at rest`);
  await P.p.click(sel);
};
// an element whose box is the same on two reads in a row
export const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;
export const choose = (P, qid, label) => tap(P, `#q-${qid} input[data-pick][value="${label}"]`);
export const typeNote = async (P, qid, words) => { await tap(P, `#q-${qid} textarea[data-q]`); await P.p.type(words); };
export const answer = (P, qid) => tap(P, `#q-${qid} button[data-answer]`);

// "ask about this"'s setup, shared by its parts: the page with the parts named, and its address helpers
export async function aboutThis(t, parts) {
  const P = await open(t, parts);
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
  return { P, p, soon, fx, head, at, inView, chat };
}
