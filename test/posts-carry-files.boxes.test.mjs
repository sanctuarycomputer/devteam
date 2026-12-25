// kit-722: every owner post with a note can carry files (design question-threads.md, "Files on every post"; owner
// E1 "Paperclip everywhere", q-20261121-005711549). goal decide, a review's verdict (answer --review-result) and
// send-back (answer --decline), knowledge set and correct take --files with kit-171's attachedFiles checks, and keep
// the files on the line each writes: the goal-approval or review question's answer line, the knowledge set line, and
// a top-level files beside corrected on the decision or act set line correct writes. Their dashboard actions pass
// files as /api/answer does, and their boxes on the page get the paperclip.
// The commands and actions run over a real dashboard on a throwaway HOME (attachments-fixture, DEVTEAM_BOX=off, so
// POST /upload is the laptop's route); the boxes in real headless Chrome over a threads fixture.
// Run: /usr/local/bin/node --test --test-concurrency=2 test/posts-carry-files.test.mjs (Node 22: on 18 the Chrome
// tests skip), with a throwaway HOME and every DEVTEAM_* unset.
// kit-1206: split from test/posts-carry-files.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { FRAMES, soonIn } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';


const J = JSON.stringify;
const RATE = ['--stake', '1', '--urgency', '1'];
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head><body><p>Look.</p></body></html>\n';

// The page's fetch, recorded: each POST to /api/ with its body, and each upload's answer.
const INIT = `(() => {
  window.__posts = [];
  window.__thrown = [];
  addEventListener('error', (e) => window.__thrown.push(String(e.error?.stack || e.message)));
  const f0 = window.fetch;
  window.fetch = (u, o) => { if (o?.method === 'POST' && String(u).startsWith('/api/')) window.__posts.push({ url: String(u), body: JSON.parse(o.body) }); return f0(u, o); };
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
})();`;

// The threads fixture, with a page that can open each box: a goal approval, a review (its card and its page), a
// lesson for the owner, and a goal with the supervisor's impact.
function boxesFixture(t, later) {
  const F = threadsFixture('posts-files');
  later(() => F.done());
  fs.mkdirSync(path.join(F.old, 'review'), { recursive: true });
  fs.writeFileSync(path.join(F.old, 'review/page.html'), PAGE);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: F.old, stdio: 'pipe' });
  git('add', 'review/page.html');
  git('commit', '-qm', 'a review page');
  const review = () => F.sup(['ask', '--kind', 'review', '--question', 'Does it look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]).split('\n')[0];
  const X = { F, goal: F.approval(), review: review(), review2: review(), review3: review() };
  X.K = F.sup(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']).match(/k-\S+/)[0];
  F.sup(['goal', 'impact', F.goal, '3', '--rationale', 'It moves revenue.']);
  X.D = JSON.parse(F.sup(['goal', 'show', F.goal])).impact.decision;
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  X.setsOf = (id) => lines().filter((l) => l.id === id && l.op === 'set');
  return X;
}
async function boxesPage(t, later, X) {
  const { dash, port } = await dashboardOnFreePort(X.F.old, X.F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=inbox` });
  const soon = soonIn(p, 30000, () => dash.out());
  await soon(`document.readyState === 'complete' && !!document.querySelector('#th-inbox [data-qcard]')`, 'the Inbox drawn');
  const go = async (hash, ready, what) => { await p.ev(`void (location.hash = ${J(hash)})`); await soon(ready, what); await p.ev(FRAMES); };
  // the box holding a field: its paperclip, its chooser and its pills (a box that takes files is .dropbox[data-drop])
  const boxOf = (field) => `document.querySelector(${J(field)})?.closest('.cbox')`;
  const shape = (field) => p.ev(`(() => { const b = ${boxOf(field)}; return b ? { clip: !!b.querySelector(':scope > .cbar [data-cb-clip]'), chooser: !!b.querySelector(':scope > .cbar input[data-cb-file][multiple]'), pills: !!b.querySelector(':scope > .pills'), key: b.dataset.drop ?? null } : null; })()`);
  // a file chosen through the box's own chooser (the paperclip's input), as the change a real choice fires: it
  // uploads through POST /upload and is a pill, taken (ok)
  const choose = async (field, name) => {
    await p.ev(`(() => { const i = ${boxOf(field)}.querySelector('input[data-cb-file]'); const dt = new DataTransfer(); dt.items.add(new File(['file for ' + ${J(name)}], ${J(name)}, { type: 'text/plain' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await soon(`[...(${boxOf(field)}?.querySelectorAll('.att-pill') ?? [])].some((x) => x.dataset.pillState === 'ok' && x.textContent.includes(${J(name)}))`, `${name}: a pill, uploaded`);
  };
  const posted = (url) => p.ev(`window.__posts.filter((x) => x.url === ${J(url)}).map((x) => x.body)`);
  return { p, soon, go, shape, choose, posted };
}
const ON = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 };
const FILE_OF = (body) => (body?.files ?? []).map((f) => f.name);


// --- done-when 3: the boxes ----------------------------------------------------------------------------------------
test('posts carry files boxes: the goal approval\'s notes, a review card\'s "What should change?", a lesson\'s note and the impact correction\'s reason have the paperclip and pills, and a file added there posts with the press', ON, async (t) => {
  const later = cleanup(t);
  const X = boxesFixture(t, later);
  const P = await boxesPage(t, later, X);
  const want = { clip: true, chooser: true, pills: true };
  const shown = (sel) => `(() => { const e = document.querySelector(${J(sel)}); return !!e && e.getClientRects().length > 0; })()`;

  // B1: the goal approval's notes (kit-715's view): Refine with a note and a file posts goal-decide with it
  const gq = X.goal.question;
  const gField = `#th-inbox [id="q-${gq}"] textarea[data-q]`;
  await P.go(`#overview?th=inbox&i=${gq}`, shown(gField), "the goal approval's view");
  assert.deepEqual(await P.shape(gField), { ...want, key: `q:${gq}` }, "the goal approval's notes: paperclip, chooser, pills");
  await P.choose(gField, 'plan.txt');
  await P.p.ev(`(() => { const c = document.querySelector('#th-inbox [id="q-${gq}"]'); [...c.querySelectorAll('input[data-pick]')].find((r) => r.value === 'Refine').click(); c.querySelector('textarea[data-q]').value = 'smaller first'; c.querySelector('[data-answer]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/goal-decide')`, 'goal-decide posted');
  const gd = (await P.posted('/api/goal-decide'))[0];
  assert.deepEqual([gd.verdict, gd.notes, FILE_OF(gd)], ['refine', 'smaller first', ['plan.txt']], 'the verdict posts the file');
  await (async () => { const end = Date.now() + 20000; while (Date.now() < end && !X.setsOf(gq).some((l) => l.files)) await new Promise((r) => setTimeout(r, 100)); })();
  assert.deepEqual(X.setsOf(gq).filter((l) => l.answer !== undefined).pop()?.files?.map((f) => f.name), ['plan.txt'], "the goal approval's answer line has it");

  // B2: a review card's "What should change?" (kit-715's view): Send it back posts the file with the reason
  const rq = X.review;
  const rField = `#th-inbox [id="q-${rq}"] textarea[data-q]`;
  await P.go(`#overview?th=inbox&i=${rq}`, shown(`[data-decline-open="${rq}"]`), "the review's view");
  await P.p.ev(`document.querySelector('[data-decline-form="${rq}"]').hidden && document.querySelector('[data-decline-open="${rq}"]').click()`);
  await P.soon(shown(rField), 'the send-back box');
  assert.deepEqual(await P.shape(rField), { ...want, key: `q:${rq}` }, "a review card's send-back box: paperclip, chooser, pills");
  await P.choose(rField, 'header.txt');
  // a file in the box, no words yet: a redraw keeps the form open, the file in sight
  await P.p.ev('redrawNow()');
  assert.equal(await P.p.ev(`document.querySelector('[data-decline-form="${rq}"]').hidden`), false, 'a file in the send-back box keeps it open across a redraw');
  await P.p.ev(`(() => { document.querySelector(${J(rField)}).value = 'the header is wrong'; document.querySelector('[data-decline="${rq}"]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/answer' && x.body.decline === true)`, 'the send-back posted');
  const sb = (await P.posted('/api/answer')).find((b) => b.decline === true);
  assert.deepEqual([sb.answer, FILE_OF(sb)], ['the header is wrong', ['header.txt']], 'the send-back posts the file');

  // B3: a lesson's note (the feed's lesson card): Keep it posts the file with the note
  const kField = `textarea[data-know-note="${X.K}"]`;
  // opened from its row in the feed, as the owner opens it
  await P.go('#overview?th=inbox', `!!document.querySelector('#tl-list [data-feed="lesson:${X.K}"]')`, "the lesson's row");
  await P.p.ev(`document.querySelector('#tl-list [data-feed="lesson:${X.K}"]').click()`);
  await P.soon(shown(kField), "the lesson's card");
  assert.deepEqual(await P.shape(kField), { ...want, key: `know:${X.K}` }, "a lesson's note: paperclip, chooser, pills");
  await P.choose(kField, 'why.txt');
  await P.p.ev(`(() => { document.querySelector(${J(kField)}).value = 'and make test'; document.querySelector('[data-know="${X.K}"][data-status="accepted"]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/knowledge')`, 'the knowledge set posted');
  const kn = (await P.posted('/api/knowledge'))[0];
  assert.deepEqual([kn.status, kn.note, FILE_OF(kn)], ['accepted', 'and make test', ['why.txt']], 'Keep it posts the file');

  // B4: the impact correction's reason (impactBlock, the goal's peek): Send posts the file with the correction
  const cField = `textarea[data-reason="imp:${X.D}"]`;
  await P.go(`#goal/${X.F.goal}`, `!!document.querySelector('[data-correct="imp:${X.D}"]') && !document.querySelector('#drawer-body .loading')`, "the goal's peek");
  await P.p.ev(`document.querySelector('[data-correct="imp:${X.D}"]').click()`);
  await P.soon(shown(cField), 'the correction form');
  assert.deepEqual(await P.shape(cField), { ...want, key: `c:imp:${X.D}` }, "the impact correction's reason: paperclip, chooser, pills");
  await P.choose(cField, 'impact.txt');
  await P.p.ev(`(() => { document.querySelector(${J(cField)}).value = 'housekeeping'; document.querySelector('[data-correct-send="imp:${X.D}"]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/correct')`, 'the correction posted');
  const co = (await P.posted('/api/correct'))[0];
  assert.deepEqual([co.reason, FILE_OF(co)], ['housekeeping', ['impact.txt']], 'the correction posts the file');
  const end = Date.now() + 20000;
  while (Date.now() < end && !X.setsOf(X.D).some((l) => l.files)) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(X.setsOf(X.D).pop()?.files?.map((f) => f.name), ['impact.txt'], "the correction's line has it");
  assert.deepEqual(await P.p.ev('window.__thrown'), [], 'no error on the page');
});

test('posts carry files actions: the review page\'s send-back box (renderReviewActions) has the paperclip and posts its files', ON, async (t) => {
  const later = cleanup(t);
  const X = boxesFixture(t, later);
  const P = await boxesPage(t, later, X);
  // A8: a send-back with no files posts exactly as today: { id, answer, decline, seen } (d-20261202-062506512)
  const bare = X.review3;
  await P.go(`#review/${encodeURIComponent(bare)}`, `!!document.querySelector('[data-rv-decline-open]') && !document.querySelector('[data-rv-decline-open]').disabled`, 'the bare review page');
  await P.p.ev(`document.getElementById('rv-decline-form').hidden && document.querySelector('[data-rv-decline-open]').click()`);
  await P.soon(`!document.getElementById('rv-decline-form').hidden`, 'its send-back box');
  await P.p.ev(`(() => { document.getElementById('rv-decline-note').value = 'just words'; document.querySelector('[data-rv-decline]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/answer' && x.body.id === ${J(bare)})`, 'the bare send-back posted');
  const plain = (await P.posted('/api/answer')).find((b) => b.id === bare);
  assert.deepEqual(Object.keys(plain).sort(), ['answer', 'decline', 'id', 'seen'], 'a send-back with no files posts exactly as today');
  assert.deepEqual([plain.answer, plain.decline], ['just words', true]);
  const rq = X.review2;
  await P.go(`#review/${encodeURIComponent(rq)}`, `!!document.querySelector('[data-rv-decline-open]') && !document.querySelector('[data-rv-decline-open]').disabled`, 'the review page');
  await P.p.ev(`document.getElementById('rv-decline-form').hidden && document.querySelector('[data-rv-decline-open]').click()`);
  await P.soon(`!document.getElementById('rv-decline-form').hidden`, 'the send-back box');
  assert.deepEqual(await P.shape('#rv-decline-note'), { clip: true, chooser: true, pills: true, key: `q:${rq}` }, "the review page's send-back box: paperclip, chooser, pills");
  await P.choose('#rv-decline-note', 'shot.txt');
  await P.p.ev(`(() => { document.getElementById('rv-decline-note').value = 'the footer too'; document.querySelector('[data-rv-decline]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/answer' && x.body.id === ${J(rq)})`, 'the send-back posted');
  const sb = (await P.posted('/api/answer')).find((b) => b.id === rq);
  assert.deepEqual([sb.id, sb.answer, FILE_OF(sb)], [rq, 'the footer too', ['shot.txt']], 'the send-back posts the file');
  const end = Date.now() + 20000;
  while (Date.now() < end && !X.setsOf(rq).some((l) => l.files)) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(X.setsOf(rq).filter((l) => l.declined).pop()?.files?.map((f) => f.name), ['shot.txt'], 'the sent-back line has it');
  assert.deepEqual(await P.p.ev('window.__thrown'), [], 'no error on the page');
});
