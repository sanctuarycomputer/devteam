// kit-939: one thread per hand-over in the viewer and the Threads tab (design §Re-plan, "The viewer and the Threads
// tab"), on kit-938's artifact-notes@2 (a note's round and pin, as /api/threads gives them). Checked in headless Chrome
// on kit-145's harness (fixtures/artifact-notes-viewer/kit.mjs): its pricing artifact, its notes, and /api/threads
// stubbed in the page with each note's fields laid over it. The rounds are kit-938's fake's r01 (three notes handed in one
// round, pins 1-3, then two new ones in the open round, pins 1-2), laid over pricing's notes; the published tree's
// hand-over is the real server's. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { notes, HTML, AT, ROW, withFrame } from './fixtures/artifact-notes-viewer/kit.mjs';

// kit-938's fake, r01: the hand-over's id (its round), and each note's round and pin
const M = 'm-20261126-101001000-owner';
const inM = (pin, row) => ({ ...row, round: M, pin });
const inOpen = (pin, row) => ({ ...row, round: 'open', pin });
const KEY_M = `m:${M}`, KEY_OPEN = 'open:pricing:plan-pricing';

// the page's source, by region: the round card's handler is note-rounds', the layer's shared listener has none of it
const region = (name) => { const a = HTML.indexOf(`/* ${name} start */`), b = HTML.indexOf(`/* ${name} end */`); return a < 0 || b < a ? null : HTML.slice(a, b); };

test('one thread per hand-over: the Threads tab rows, the round card, the pins, the stepper and the count (kit-939)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const X = await notes(t, 'artifact-note-rounds-viewer');
  const { sub, N, F, AV_WT, openAt, shown, text, has, tabOf, cardOf } = X;
  // r01 on pricing: trial, plans and annual handed to plan-pricing in round M; monthly and cancel never handed
  const R01 = (o = {}) => ({ [N.trial]: inM(1, ROW.C1()), [N.plans]: inM(2, ROW.C1()), [N.annual]: inM(3, ROW.C1()), [N.monthly]: inOpen(1, ROW.C20()), [N.cancel]: inOpen(2, ROW.C20()), ...o });
  const rowsOf = `[...document.querySelectorAll('#tl-list li')].filter((li) => li.querySelector('.th-row')).map((li) => ({ round: li.querySelector('.th-row').dataset.nrRow ?? null, open: li.querySelector('.th-row').dataset.tlOpen, title: li.querySelector('.th-w')?.textContent ?? '', where: li.querySelector('.th-where')?.textContent ?? '', words: li.querySelector('.nr-words')?.textContent ?? null, mark: li.querySelector('.th-st')?.getAttribute('aria-label') ?? null }))`;
  const pricing = (V) => V.p.ev(`${rowsOf}.filter((r) => ${J(Object.values(N))}.includes(r.open))`);
  const card = '#nr-card';
  const pinOf = (id) => `(() => { const b = document.querySelector('#av-pins [data-tl-pin="${id}"]'); return b ? { html: b.innerHTML, muted: b.classList.contains('nr-muted'), label: b.getAttribute('aria-label') } : null; })()`;

  await sub('V1: the Threads tab shows one row per round, "<title> · <N> notes", its pages and its state; no row per note', async () => {
    const V = await tabOf(R01(), '#library?th=threads');
    await V.soon(`!!document.querySelector('#tl-list .th-row')`, 'setup: the Threads list drawn');
    const rows = await pricing(V);
    assert.deepEqual(rows.map((r) => [r.round, r.title, r.where, r.words]).sort(), [
      [KEY_M, 'Pricing mock · 3 notes', 'index.html', 'With plan-pricing'],
      [KEY_OPEN, 'Pricing mock · 2 notes', 'index.html, faq.html', 'Open · not handed over yet'],
    ].sort(), `two rows, one per round, and none per note: ${J(rows)}`);
    // the open round is the owner's move: listed before the one with plan-pricing
    assert.deepEqual(rows.map((r) => r.round), [KEY_OPEN, KEY_M], 'the owner\'s move first');
    // to check is the most pressing: its count, its mark; two of them, "2 to check"
    await V.rows(R01({ [N.annual]: inM(3, ROW.C12()) }));
    assert.ok(await V.settle(`${rowsOf}.some((r) => r.round === ${J(KEY_M)} && r.words === '1 to check' && r.mark === '1 to check')`, 4000), `one to check: ${J(await pricing(V))}`);
    await V.rows(R01({ [N.annual]: inM(3, ROW.C12()), [N.plans]: inM(2, ROW.C12()) }));
    assert.ok(await V.settle(`${rowsOf}.some((r) => r.round === ${J(KEY_M)} && r.words === '2 to check')`, 4000), `two to check: ${J(await pricing(V))}`);
    // a note to check keeps kit-145's block on its round's row: its picture's place and Show me
    assert.deepEqual(await V.p.ev(`[...document.querySelectorAll('#tl-list li:has([data-nr-row="${KEY_M}"]) .th-check [data-tl-show]')].map((b) => b.dataset.tlShow)`), [N.plans, N.annual], 'Show me for each note to check, in pin order');
    // the Inbox panel's All lists the same two rounds, and its rows are what it counts
    await V.p.ev(`location.hash = '#library?th=inbox'; void 0`);
    assert.ok(await V.settle(`${rowsOf}.filter((r) => ${J(Object.values(N))}.includes(r.open)).map((r) => r.round).sort().join() === ${J([KEY_M, KEY_OPEN].sort().join())}`, 4000), `All: one row per round, none per note: ${J(await pricing(V))}`);
    assert.equal(await V.p.ev(`feedRows('inbox').filter((r) => r.key?.startsWith('thread:') && ${J(Object.values(N))}.includes(r.key.slice(7))).length`), 2, 'All\'s rows for the five notes are two, as drawn');
    // all resolved: one row under Resolved, "Resolved"
    const done = (pin, id) => inM(pin, { ...ROW.C1(), status: 'resolved', resolved_at: `2026-11-26T10:2${pin}:00.000Z`, outcome: `done ${id}` });
    const W = await tabOf({ [N.trial]: done(1, 'a'), [N.plans]: done(2, 'b'), [N.annual]: done(3, 'c') }, '#library?th=resolved');
    await W.soon(`!!document.querySelector('#tl-list .th-row')`, 'setup: the Resolved list drawn');
    assert.deepEqual((await pricing(W)).map((r) => [r.round, r.title, r.words]), [[KEY_M, 'Pricing mock · 3 notes', 'Resolved']], 'one resolved row');
  });

  await sub('V5: the Inbox button counts a round once (two rounds of five notes: 2)', async () => {
    const V = await tabOf({});
    const btn = `(() => { const n = document.querySelector('.pagebar .tt .n.th'); return n ? { n: Number(n.textContent), cls: n.className } : { n: 0, cls: '' }; })()`;
    await V.p.ev('(thButton(), true)');
    const was = await V.p.ev(btn);
    assert.equal(was.cls, 'n th you', `setup: the fixture's other threads are the owner's move (${J(was)})`);
    // round M: one to check, two with plan-pricing; the open round: two never handed (per note: 1 ready + 2 your move)
    await V.rows(R01({ [N.trial]: inM(1, ROW.C12()) }));
    assert.ok(await V.settle(`${btn}.cls === 'n th ok'`, 4000), 'setup: a note to check makes the button ready');
    assert.equal((await V.p.ev(btn)).n - was.n, 2, 'two rounds count 2: round M ready, the open round your move');
  });

});
