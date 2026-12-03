import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { DATA_PATCH, checkSeeded, goalsFixture, openOn, pulseFixture } from './lib/dashboard-overview-goals-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(here, '..', 'apps', 'dashboard', 'lib-dist', 'lib');
const GOALS_BLOCK = path.join(LIB, 'goals-block.js'), HELLO = path.join(LIB, 'overview-hello.js'), SCORE = path.join(LIB, 'overview-score.js');
// with no lib-dist/ build, the module cases skip locally; under CI the file fails
const UNBUILT = [GOALS_BLOCK, HELLO, SCORE].every((f) => fs.existsSync(f)) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT && !o.skip ? { ...o, skip: UNBUILT } : o, fn); };
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };
// A press on the panel's tabs that comes before a hashchange is routed (input first, under load) acts on the head in
// force: after thGo's own entry (a card's ×) it acts on the new head, not the one before; after a fresh entry (a nav
// link) it leaves the router to bring back the remembered panel (CI inbox-panel 4; final-4 F4-1).
test('a tab press before the hashchange acts on the head in force', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-th-sync-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env } = goalsFixture(base, 'th-sync');
  const { p, soon, go } = await openOn(later, root, env, { init: { data: DATA_PATCH(), hello: { pulse: pulseFixture() } } });
  // kit-712 (dashboard-shell@4): Threads is a button of the Inbox filter (#th-pane .seg), which writes th=threads; the
  // press is the same one, a click in the same task as the hash change
  const TAB = (id) => `document.querySelector('#th-pane .seg [data-thf="${id}"]')`;
  await go('#goals?th=open');
  await soon(`TH.th === 'open' && !!${TAB('threads')} && JSON.parse(localStorage.getItem('devteam.threads.open') || 'null')?.th === 'open'`, 'the panel open on Threads, remembered');
  // a fresh entry (a nav link), then a press in the same task: the panel stays as remembered, never closed or forgotten
  await p.ev(`location.hash = '#overview'; ${TAB('threads')}.click(); void 0`);
  await soon(`location.hash === '#overview?th=open' && TH.th === 'open' && !document.querySelector('#overview').hidden`, 'Overview with the remembered panel');
  assert.equal(await p.ev(`JSON.parse(localStorage.getItem('devteam.threads.open') || 'null')?.th`), 'open', 'the remembered panel is kept');
  // thGo's own entry, then a press in the same task: the press acts on th=inbox, so Threads is a change
  await p.ev(`thGo({ th: 'inbox' }); ${TAB('threads')}.click(); void 0`);
  // kit-712: the filter's press writes th=threads (was th=open from the tab)
  await soon(`location.hash === '#overview?th=threads' && TH.th === 'threads'`, 'the press acted on the new head: back on Threads');
});

test('the Next chip', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-next-chip-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env, ids } = goalsFixture(base, 'next-chip');
  const { p, soon, port, go } = await openOn(later, root, env, { init: { data: DATA_PATCH(), hello: { pulse: pulseFixture() } } });
  await checkSeeded(port, ids);
  await go('#overview?th=inbox');
  await soon(`!document.getElementById('th-inbox').hidden && document.querySelectorAll('#th-inbox #questions > .qcard').length === 3 && !!document.querySelector('#overview .sec')`, 'the Inbox tab over Overview');
  const next = await p.ev('NEXT_ID()');
  const order = await p.ev('DATA.questions.map((q) => q.id)');
  assert.equal(next, order[0]);
  // the tab draws the cards in d.questions' order (S11)
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#th-inbox #questions > .qcard')].map((c) => c.dataset.qcard)`), order);
  // exactly two chips in the whole document: the first card's and Overview's first Needs you row's
  const chips = await p.ev(`[...document.querySelectorAll('.chip-next')].map((c) => ({ t: c.textContent, card: c.closest('#th-inbox .qcard')?.dataset.qcard ?? null, row: c.closest('#overview .rowline')?.getAttribute('href') ?? null }))`);
  assert.equal(chips.length, 2, `two Next chips in the document: ${JSON.stringify(chips)}`);
  assert.deepEqual(chips.map((c) => c.t), ['Next', 'Next']);
  assert.deepEqual(chips.filter((c) => c.card).map((c) => c.card), [next], 'on the card for NEXT_ID()');
  assert.deepEqual(chips.filter((c) => c.row).map((c) => c.row), [`#q/${encodeURIComponent(next)}`], 'on Overview\'s first Needs you row');
  assert.equal(await p.ev(`document.querySelector('#th-inbox [data-qcard="${next}"] .card-head .chip-next') === document.querySelector('#th-inbox [data-qcard="${next}"] .chip-next')`), true, 'in the card\'s head');
  // the card's parts as before
  const parts = await p.ev(`(() => { const c = document.querySelector('#th-inbox [data-qcard="${next}"]'); return { choices: [...c.querySelectorAll('.choices .choice b')].map((b) => b.textContent), textarea: !!c.querySelector('textarea[data-q="${next}"]'), answer: c.querySelector('[data-answer="${next}"]')?.textContent ?? null, head: !!c.querySelector('.card-head details.menu'), h4: c.querySelector('h4')?.textContent ?? '' }; })()`);
  const want = await p.ev(`(() => { const q = DATA.questions[0]; return [...choicesOf(q).map((c) => c.label), ...(['owner-action', 'goal-approval'].includes(q.kind) ? [] : ['Something else'])]; })()`);
  assert.ok(want.length >= 2);
  assert.deepEqual(parts.choices, want, 'its choices');
  assert.ok(parts.textarea, 'its textarea');
  assert.ok(['Answer', 'Send'].includes(parts.answer), `its Answer: ${parts.answer}`);
  assert.ok(parts.head && parts.h4, 'its head and question');
  // one column, the panel body's width: a card is hidden until its row is pressed, once the row is at rest
  const nrow = `#tl-list [data-feed="q:${next}"]`;
  await soon(`(() => { const e = document.querySelector('${nrow}'); if (!e) return false; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = window.__rowAt; window.__rowAt = k; return was === k; })()`, 'the next question\'s row at rest');
  await p.click(nrow);
  await soon(`(() => { const c = document.querySelector('#th-inbox [data-qcard="${next}"]'); return !!c && !c.hidden && c.getClientRects().length > 0; })()`, 'the next question\'s card shown');
  const w = await p.ev(`(() => { const b = document.getElementById('th-body'), cs = getComputedStyle(b); const inner = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); const cards = [...document.querySelectorAll('#th-inbox #questions > .qcard:not([hidden])')].map((c) => ({ w: c.getBoundingClientRect().width, left: c.getBoundingClientRect().left })); return { inner, cards }; })()`);
  for (const c of w.cards) assert.ok(Math.abs(c.w - w.inner) < 1, `a card is the panel body's width: ${c.w} of ${w.inner}`);
  assert.equal(new Set(w.cards.map((c) => Math.round(c.left))).size, 1, 'one column');

  // a secrets card as the next question: it carries the chip and keeps Post, Reply and Can't right now
  const SQ = 'q-20261117-000000001-supervisor';
  await p.ev(`(() => { const q0 = DATA.questions[0]; const sq = { ...q0, id: ${JSON.stringify(SQ)}, kind: 'owner-action', question: 'Post the API key', context: null, choices: [], recommendation: null, default: null, links: [], goal: null, rank: null, secrets: [{ name: 'KEY', sink: 'file:secrets/key.txt', to: 'secrets/key.txt', sink_type: 'file', warning: null }], secrets_posted: [] }; window.__patchData.questions = [sq, ...RAW.questions.filter((x) => x.id !== sq.id)]; })(); void 0`);
  await soon(`NEXT_ID() === ${JSON.stringify(SQ)} && !!document.querySelector('#th-inbox [data-qcard="${SQ}"] .card-head .chip-next')`, 'the secrets card, next, with its chip');
  const sp = await p.ev(`(() => { const c = document.querySelector('#th-inbox [data-qcard="${SQ}"]'); return { first: c === document.querySelector('#th-inbox #questions > .qcard'), secret: !!c.querySelector('.secrets .secret'), post: c.querySelector('[data-post-secrets]')?.textContent ?? null, reply: c.querySelector('[data-reply]')?.textContent ?? null, cant: c.querySelector('[data-cant]')?.textContent ?? null, textarea: !!c.querySelector('textarea[data-q]') }; })()`);
  assert.deepEqual(sp, { first: true, secret: true, post: 'Post', reply: 'Reply', cant: 'Can’t right now', textarea: true }, 'the secrets card\'s parts');
  const chips2 = await p.ev(`[...document.querySelectorAll('.chip-next')].map((c) => c.closest('#th-inbox .qcard')?.dataset.qcard ?? c.closest('#overview .rowline')?.getAttribute('href') ?? 'elsewhere')`);
  assert.deepEqual(chips2.sort(), [`#q/${encodeURIComponent(SQ)}`, SQ].sort(), 'still two chips: the secrets card and the first Needs you row');
});
