// kit-939: one thread per hand-over in the viewer and the Threads tab (design §Re-plan, "The viewer and the Threads
// tab"), on kit-938's artifact-notes@2 (a note's round and pin, as /api/threads gives them). Checked in headless Chrome
// on kit-145's harness (fixtures/artifact-notes-viewer/kit.mjs): its pricing artifact, its notes, and /api/threads
// stubbed in the page with each note's fields laid over it. The rounds are kit-938's fake's r01 (three notes handed in one
// round, pins 1-3, then two new ones in the open round, pins 1-2), laid over pricing's notes; the published tree's
// hand-over is the real server's. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP, setupWait } from './fixtures/artifact-viewer/harness.mjs';
import { notes, HTML, AT, ROW, withFrame } from './fixtures/artifact-notes-viewer/kit.mjs';

// kit-938's fake, r01: the hand-over's id (its round), and each note's round and pin
const M = 'm-20261126-101001000-owner';
const inM = (pin, row) => ({ ...row, round: M, pin });
const inOpen = (pin, row) => ({ ...row, round: 'open', pin });
const KEY_M = `m:${M}`, KEY_OPEN = 'open:pricing:plan-pricing';

// the page's source, by region: the round card's handler is note-rounds', the layer's shared listener has none of it
// A box's words as typing puts them: the value, then the input event typing fires, so a compound box grows to its text
// at once (cbGrow) and not on the frame after some later redraw, which can move its Send under a press (kit-1602)
const fill = (sel, words) => `(() => { const b = document.querySelector(${J(sel)}); b.value = ${words}; b.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`;
// (kit-1469, the apps tree: the app's sources. note-rounds is its region in viewer/notes/index.ts; the layer is every
// file of the views that hold index.html's threads-layer functions, thread/ and threads-panel/)
const VIEWS = new URL('../apps/dashboard/src/views/', import.meta.url);
const viewText = (dir) => fs.readdirSync(new URL(`${dir}/`, VIEWS)).filter((f) => /\.tsx?$/.test(f)).sort().map((f) => fs.readFileSync(new URL(`${dir}/${f}`, VIEWS), 'utf8')).join('\n');
const region = (name) => {
  if (name === 'threads-layer') return viewText('thread') + viewText('threads-panel');
  const src = fs.readFileSync(new URL('viewer/notes/index.ts', VIEWS), 'utf8');
  const a = src.indexOf(`/* ${name} start */`), b = src.indexOf(`/* ${name} end */`); return a < 0 || b < a ? null : src.slice(a, b);
};

test('one thread per hand-over: the Threads tab rows, the round card, the pins, the stepper and the count (kit-939)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const X = await notes(t, 'artifact-note-rounds-viewer');
  const { sub, N, F, AV_WT, openAt, shown, text, has, tabOf, cardOf } = X;
  // r01 on pricing: trial, plans and annual handed to plan-pricing in round M; monthly and cancel never handed
  const R01 = (o = {}) => ({ [N.trial]: inM(1, ROW.C1()), [N.plans]: inM(2, ROW.C1()), [N.annual]: inM(3, ROW.C1()), [N.monthly]: inOpen(1, ROW.C20()), [N.cancel]: inOpen(2, ROW.C20()), ...o });
  const rowsOf = `[...document.querySelectorAll('#tl-list li')].filter((li) => li.querySelector('.th-row')).map((li) => ({ round: li.querySelector('.th-row').dataset.nrRow ?? null, open: li.querySelector('.th-row').dataset.tlOpen, title: li.querySelector('.th-w')?.textContent ?? '', where: li.querySelector('.th-where')?.textContent ?? '', words: li.querySelector('.nr-words')?.textContent ?? null, mark: li.querySelector('.th-st')?.getAttribute('aria-label') ?? null }))`;
  const pricing = (V) => V.p.ev(`${rowsOf}.filter((r) => ${J(Object.values(N))}.includes(r.open))`);
  const card = '#nr-card';
  // The page's data lists pricing by its title. The dashboard starts before the artifact is made, and one whose builds
  // take over 5 s answers from its last build and paces the next, so the row can come many seconds after the page; until
  // then a round is named by its slug, as it should be (kit-1999)
  const listed = (V) => setupWait(V.p, `DATA.library?.artifacts?.some((a) => a.slug === 'pricing' && a.title === 'Pricing mock')`, "setup: the page's data lists pricing by its title");
  const pinOf = (id) => `(() => { const b = document.querySelector('#av-pins [data-tl-pin="${id}"]'); return b ? { html: b.innerHTML, muted: b.classList.contains('nr-muted'), label: b.getAttribute('aria-label') } : null; })()`;

  await sub('V1: the Threads tab shows one row per round, "<title> · <N> notes", its pages and its state; no row per note', async () => {
    const V = await tabOf(R01(), '#library?th=threads');
    await V.soon(`!!document.querySelector('#tl-list .th-row')`, 'setup: the Threads list drawn');
    // the rows' titles are the Library's once it lists the artifact (the slug until then)
    await listed(V);
    await V.settle(`${rowsOf}.filter((r) => ${J(Object.values(N))}.includes(r.open)).every((r) => r.title.startsWith('Pricing mock ·'))`, 4000);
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
    // the round's row stands for its most pressing note (kit-1468): an older note that is the owner's move leads over a
    // newer one with a session, which newest-first alone would pick
    await V.p.ev(`location.hash = '#library?th=threads'; void 0`);
    await V.rows({ [N.trial]: inM(1, { ...ROW.C20(), activity_at: '2026-11-26T10:00:00.000Z' }), [N.plans]: inM(2, { ...ROW.C1(), activity_at: '2026-11-26T11:00:00.000Z' }) });
    assert.ok(await V.settle(`${rowsOf}.some((r) => r.round === ${J(KEY_M)} && r.title === 'Pricing mock · 2 notes')`, 4000), `setup: round M's row of two: ${J(await pricing(V))}`);
    assert.equal(await V.p.ev(`document.querySelector('[data-nr-row="${KEY_M}"]').dataset.tlOpen`), N.trial, "the older note, the owner's move, leads over the newer one with plan-pricing");
    // all resolved: one row under Resolved, "Resolved"
    const done = (pin, id) => inM(pin, { ...ROW.C1(), status: 'resolved', resolved_at: `2026-11-26T10:2${pin}:00.000Z`, outcome: `done ${id}` });
    const W = await tabOf({ [N.trial]: done(1, 'a'), [N.plans]: done(2, 'b'), [N.annual]: done(3, 'c') }, '#library?th=resolved');
    await W.soon(`!!document.querySelector('#tl-list .th-row')`, 'setup: the Resolved list drawn');
    await listed(W);
    await W.settle(`${rowsOf}.filter((r) => ${J(Object.values(N))}.includes(r.open)).every((r) => r.title.startsWith('Pricing mock ·'))`, 4000);
    assert.deepEqual((await pricing(W)).map((r) => [r.round, r.title, r.words]), [[KEY_M, 'Pricing mock · 3 notes', 'Resolved']], 'one resolved row');
    // the resolved row stands for the round's newest resolved note and shows its time (kit-1468): not the first in pin
    // order, nor the oldest
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const doneAt = (pin, id, h) => inM(pin, { ...ROW.C1(), status: 'resolved', resolved_at: ago(h), outcome: `done ${id}` });
    await W.rows({ [N.trial]: doneAt(1, 'a', 30), [N.plans]: doneAt(2, 'b', 2), [N.annual]: doneAt(3, 'c', 75) });
    const lead = `(() => { const b = document.querySelector('[data-nr-row="${KEY_M}"]'); return b ? [b.dataset.tlOpen, b.querySelector('.th-tm').textContent] : null; })()`;
    await W.settle(`${lead}?.[0] === ${J(N.plans)}`, 4000);
    assert.deepEqual(await W.p.ev(lead), [N.plans, '2h'], 'the newest resolved note leads the Resolved row, and the row shows its time');
  });

  await sub('V2: the row opens one card: its notes in pin order, each with the owner\'s words, its state, a reply box and Show or Show me; to check, the mark, its picture and Resolve', async () => {
    const V = await tabOf(R01({ [N.annual]: inM(3, ROW.C12()) }), '#library?th=threads');
    await listed(V);
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, 'setup: the round\'s row');
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await V.soon(`${VIEWER_UP} && TS.ready && TS.at === 'plan-pricing'`, 'the viewer opens on the round\'s version');
    await has(V, card, 'the round\'s card');
    assert.equal(await V.p.ev('TL.open'), null, 'no one-thread card: the round\'s card never goes through TL.open');
    assert.equal(await V.p.ev(text(`${card} .nr-title`)), 'Notes on Pricing mock', 'its title');
    assert.match(await V.p.ev(text(`${card} .nr-sub`)), /^Handed over .+ · 3 notes · 1 to check$/, 'handed over when, how many, its state');
    const items = await V.p.ev(`[...document.querySelectorAll('${card} [data-nr-item]')].map((li) => { const t = TL.threads.find((x) => x.id === li.dataset.nrItem); return { id: li.dataset.nrItem, n: li.querySelector('.pinchip').textContent, said: [...li.querySelectorAll(':scope .nr-body > .nr-tx')].map((x) => x.textContent), owner: t.turns.filter((u) => u.by === 'owner').map((u) => u.text), st: li.querySelector('.nr-st').textContent, box: !!li.querySelector('textarea[data-nr-text="' + li.dataset.nrItem + '"]'), show: li.querySelector('[data-nr-show]')?.textContent ?? null, resolve: !!li.querySelector('[data-nr-accept]'), mark: li.querySelector('.nr-mark .nr-tx')?.textContent ?? null, pic: !!li.querySelector('.nr-mark .tl-shot, .nr-mark .tl-shot-cap') }; })`);
    assert.deepEqual(items.map((i) => [i.id, i.n]), [[N.trial, '1'], [N.plans, '2'], [N.annual, '3']], 'its notes in pin order, numbered');
    for (const i of items) assert.deepEqual(i.said, i.owner, `${i.n}: the owner's words`);
    assert.deepEqual(items.map((i) => [i.st, i.box, i.show, i.resolve]), [['With plan-pricing', true, 'Show', false], ['With plan-pricing', true, 'Show', false], ['To check', true, 'Show me', true]], 'each its state, a reply box, Show or Show me; Resolve on the one to check');
    assert.deepEqual([items[2].mark, items[2].pic], [ROW.C12().addressed.note, true], 'the mark and its picture (kit-147)');
  });

  await sub('V3: the card\'s controls act on their item\'s own thread, by a handler of the note-rounds region; the one-thread card as before', async () => {
    const nr = region('note-rounds'), layer = region('threads-layer');
    assert.ok(nr && /data-nr-send/.test(nr) && /data-nr-accept/.test(nr) && /addEventListener\('click'/.test(nr), 'the round card\'s handler is in its own note-rounds region');
    assert.ok(layer && !/data-nr-(send|accept|show|close|text|item)|nr-card/.test(layer), 'the layer handles none of the round card\'s controls');
    const V = await tabOf(R01({ [N.annual]: inM(3, ROW.C12()) }), '#library?th=threads');
    await V.p.ev(`(window.__replies['thread-say'] = { body: { ok: true, out: '' } }, window.__replies['thread-accept-addressed'] = { body: { ok: true, out: '' } }, true)`);
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, 'setup: the round\'s row');
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await has(V, card, 'setup: the round\'s card');
    assert.equal(await V.p.ev(`(() => { const b = document.querySelector('${card} [data-nr-accept="${N.annual}"]'); return avStep.held(b) === b; })()`), true, "the card's Resolve is held by kit-145's press guard");
    // Resolve on item 3, under kit-145's press guard: its own thread and its mark's time; the card scrolled to it
    // first (it is below the card's fold, and the guard holds what isn't seen)
    await V.p.ev(`(() => { const c = document.querySelector('${card}'), r = c.querySelector('[data-nr-accept="${N.annual}"]').getBoundingClientRect(), cr = c.getBoundingClientRect(); if (r.bottom > cr.bottom) c.scrollTop += r.bottom - cr.bottom + 8; return true; })()`);
    await V.p.click(`${card} [data-nr-accept="${N.annual}"]`);
    await V.soon(`window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'Resolve posted');
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action.startsWith('thread-accept')).map((x) => x.body)`), [{ id: N.annual, at: AT }], "Resolve on item 3 accepts item 3's mark");
    // a reply on item 2 posts to item 2's thread
    await V.p.click(`${card} textarea[data-nr-text="${N.plans}"]`);
    await V.p.ev(fill(`${card} textarea[data-nr-text="${N.plans}"]`, J('Not yet: the heading')));
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    await V.soon(`window.__posts.some((x) => x.action === 'thread-say')`, 'the reply posted');
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action === 'thread-say').map((x) => [x.body.id, x.body.text])`), [[N.plans, 'Not yet: the heading']], "a reply on item 2 posts to item 2's thread, once");
    assert.ok(await V.settle(`(document.querySelector('${card} textarea[data-nr-text="${N.plans}"]')?.value ?? null) === ''`, 4000), 'the reply\'s words leave its box once it is taken, so a second Send has nothing to send again');
    // a press in the card holds its redraw: a read landing between pointerdown and click keeps the control pressed
    assert.equal(await V.p.ev(`(() => { const b = document.querySelector('${card} [data-nr-show="${N.trial}"]'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); NR.html = ''; nrDraw(); const same = b.isConnected; b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return same; })()`), true, 'a press in the card holds its redraw');
    // Show on item 1: its own card, at its spot
    await V.p.click(`${card} [data-nr-show="${N.trial}"]`);
    await V.soon(`TL.open === ${J(N.trial)} && !document.getElementById('tl-card').hidden && document.getElementById('nr-card').hidden`, "Show opens item 1's own card in the round card's place");
    // the one-thread card: its Send still posts to its own thread
    await cardOf(V, N.monthly);
    await V.p.ev(fill('#tl-c-text', J('Bigger, please')));
    await V.p.click('#tl-card [data-tl-send]');
    await V.soon(`window.__posts.filter((x) => x.action === 'thread-say').length === 2`, 'the one-thread card posted');
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action === 'thread-say').map((x) => x.body.id)`), [N.plans, N.monthly], "the one-thread card's Send posts to its own thread");
  });

  await sub('V4: pins by round: the round in focus as before, another muted <k>.<n>; a pin\'s card "Note n of N" opens the round\'s card; the stepper steps the round in focus', async () => {
    const V = await tabOf(R01());
    await openAt(V, AV_WT, 'plan-pricing');
    const drawn = (ids) => V.soon(`${J(ids)}.every((id) => !!document.querySelector('#av-pins [data-tl-pin="' + id + '"]'))`, 'setup: the pins drawn');
    await drawn([N.trial, N.plans, N.monthly]);
    // no card: the open round is in focus; round M is the first hand-over on plan-pricing, k = 1
    assert.ok(await V.settle(`${pinOf(N.monthly)}.html === '1' && ${pinOf(N.trial)}.html === '1.1'`, 4000), `the pins: ${J(await V.p.ev(`[${pinOf(N.trial)}, ${pinOf(N.plans)}, ${pinOf(N.monthly)}]`))}`);
    const when = await V.p.ev(`nrWhen(nrRounds().get(${J(KEY_M)}))`);
    assert.deepEqual(await V.p.ev(`[${pinOf(N.trial)}, ${pinOf(N.plans)}, ${pinOf(N.monthly)}]`), [
      { html: '1.1', muted: true, label: `Note 1 of 3, handed over ${when}` },
      { html: '1.2', muted: true, label: `Note 2 of 3, handed over ${when}` },
      { html: '1', muted: false, label: 'Note 1 of 2' },
    ], 'the open round\'s pin as before, round M\'s muted, 1.<n>');
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 2', 'the stepper on the open round: its two notes');
    // plans' own card: Note 2 of 3, round M in focus
    await V.p.click(`#av-pins [data-tl-pin="${N.plans}"]`);
    await V.soon(`TL.open === ${J(N.plans)} && !document.getElementById('tl-card').hidden`, 'setup: plans\' card');
    assert.equal(await V.p.ev(text('#tl-c-nr')), 'Note 2 of 3', 'the pin\'s card says its place in its round');
    assert.ok(await V.settle(`${pinOf(N.plans)}.html === '2' && ${pinOf(N.monthly)}.html === '2.1'`, 4000), 'round M in focus: its pins as before, the open round\'s muted, 2.1');
    assert.equal(await V.p.ev(`${pinOf(N.trial)}.muted`), false, 'round M\'s pins are not muted');
    await V.p.click('#tl-c-nr');
    await has(V, card, 'Note 2 of 3 opens the round\'s card');
    assert.deepEqual(await V.p.ev(`[TL.open, [...document.querySelectorAll('${card} [data-nr-item]')].map((li) => li.dataset.nrItem)]`), [null, [N.trial, N.plans, N.annual]], 'round M\'s card, the pin\'s card closed');
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 3', 'the stepper on round M: its three notes');
    await V.p.click(`${card} [data-nr-close]`);
    assert.ok(await V.settle(`document.getElementById('nr-card').hidden && ${text('#av-stepn')} === '– / 3'`, 4000), 'closed, round M stays in focus');
    await V.p.click(`#av-pins [data-tl-pin="${N.monthly}"]`);
    await V.soon(`TL.open === ${J(N.monthly)}`, 'setup: monthly\'s card');
    assert.equal(await V.p.ev(text('#tl-c-nr')), 'Note 1 of 2', 'the open round\'s note');
    await V.p.ev('(tlClose(), true)');
    assert.ok(await V.settle(`${text('#av-stepn')} === '– / 2'`, 4000), `the stepper back on the open round: ${await V.p.ev(text('#av-stepn'))}`);
    // a step stays in the round in focus
    await V.p.click('#av-next');
    await V.soon(`[${J(N.monthly)}, ${J(N.cancel)}].includes(TL.open)`, 'a step lands on a note of the open round');
    // notes in no round (canvas notes) keep the dock's pin order, after the rounds' notes
    const loose = await V.p.ev(`(() => { const keep = TL.threads; try { const b = avNotes()[0]; const mk = (id, node, at) => ({ ...b, id, round: undefined, status: 'open', created_at: at, subject: { ...b.subject, anchor: { node } } }); TL.threads = [...keep, mk('t-loose-new', 'n2', '2099-01-02T00:00:00.000Z'), mk('t-loose-old', 'n1', '2099-01-01T00:00:00.000Z')]; const ids = avNotes().map((t) => t.id); return [ids.filter((id) => id.startsWith('t-loose-')), ids.slice(-2)]; } finally { TL.threads = keep; } })()`);
    assert.deepEqual(loose, [['t-loose-old', 't-loose-new'], ['t-loose-old', 't-loose-new']], 'notes in no round follow the rounds\' notes, in pin order');
    // a note on a canvas is in no round (kit-665; kit-1469's check): a node's, and one on an artifact the Library says is a canvas
    const node = await V.p.ev(`(() => { const b = TL.threads.find((t) => t.id === ${J(N.trial)}); return [nrKey(b), nrKey({ ...b, subject: { ...b.subject, anchor: { node: 'n1' } } })]; })()`);
    assert.deepEqual(node, [KEY_M, null], 'a canvas node\'s note is in no round');
    const canvas = await V.p.ev(`(() => { const b = TL.threads.find((t) => t.id === ${J(N.trial)}); const lib = DATA.library.artifacts; const was = nrKey({ ...b, subject: { ...b.subject, slug: 'canvas-x' } }); DATA.library.artifacts = [...lib, { slug: 'canvas-x', at: b.subject.at, canvas: true }]; try { return [was === null ? null : 'keyed', nrKey({ ...b, subject: { ...b.subject, slug: 'canvas-x' } })]; } finally { DATA.library.artifacts = lib; } })()`);
    assert.deepEqual(canvas, ['keyed', null], 'a note on a canvas is in no round');
    // a thread in no round: its card has no "Note n of N"
    const other = await V.p.ev('TL.threads.find((t) => t.status === \'open\' && !nrKey(t))?.id ?? null');
    assert.ok(other, 'setup: an open thread in no round');
    await V.p.ev(`(tlOpen(${J(other)}), true)`);
    await V.soon(`TL.open === ${J(other)} && !document.getElementById('tl-card').hidden`, 'setup: its card');
    assert.equal(await V.p.ev(`document.getElementById('tl-c-nr').hidden`), true, 'a thread in no round has no "Note n of N" on its card');
  });

  await sub('V8: a resolved item keeps its outcome, Show and a reply box; its Send reopens it under the press guard', async () => {
    const done = { ...ROW.C1(), status: 'resolved', resolved_at: '2026-11-26T10:22:00.000Z', outcome: 'The heading is bigger' };
    const V = await tabOf(R01({ [N.plans]: inM(2, done) }), '#library?th=threads');
    await V.p.ev(`(window.__replies['thread-reopen'] = { body: { ok: true, out: '' } }, true)`);
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, 'setup: the round\'s row');
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await has(V, card, 'setup: the round\'s card');
    const item = `${card} [data-nr-item="${N.plans}"]`;
    assert.deepEqual(await V.p.ev(`(() => { const li = document.querySelector('${item}'); return { st: li.querySelector('.nr-st').textContent, out: li.textContent.includes('Resolved: The heading is bigger'), box: !!li.querySelector('textarea[data-nr-text]'), show: li.querySelector('[data-nr-show]')?.textContent ?? null }; })()`),
      { st: 'Resolved', out: true, box: true, show: 'Show' }, 'the resolved item: its state, its outcome, a box and Show');
    // its round is open: no row under Resolved, and none counted (while plans is resolved, before its reopen below)
    assert.equal(await V.p.ev(`feedRows('resolved').filter((r) => r.key === 'thread:${N.plans}').length`), 0, 'a partly resolved round has no Resolved row, drawn or counted');
    assert.equal(await V.p.ev(`(() => { const b = document.querySelector('${item} [data-nr-send]'); return avStep.held(b) === b; })()`), true, "its Send is held by kit-145's press guard, as the one-thread card's resolved Send");
    await V.p.ev(fill(`${item} textarea`, J('Still too small')));
    await V.p.ev(`(() => { const c = document.querySelector('${card}'), r = c.querySelector('${item} [data-nr-send]').getBoundingClientRect(), cr = c.getBoundingClientRect(); if (r.bottom > cr.bottom) c.scrollTop += r.bottom - cr.bottom + 8; return true; })()`);
    await V.p.click(`${item} [data-nr-send]`);
    await V.soon(`window.__posts.some((x) => x.action === 'thread-reopen' || x.action === 'thread-say')`, 'the reply posted');
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action === 'thread-reopen' || x.action === 'thread-say').map((x) => [x.action, x.body.id, x.body.text])`), [['thread-reopen', N.plans, 'Still too small']], 'Send on the resolved note reopens it with the words, as the one-thread card\'s (tlSend)');
    assert.match(String(await V.p.ev(`window.__posts.find((x) => x.action === 'thread-reopen').body.client`)), /^c-[0-9a-f]{32}$/, "the reopen carries the page's Send id, as tlSend's");
    // the server's next read has it open: the item reopens, its words on it
    await V.rows(R01());
    assert.ok(await V.settle(`(() => { const li = document.querySelector('${item}'); return !!li && li.querySelector('.nr-st').textContent !== 'Resolved' && li.textContent.includes('Still too small'); })()`, 4000), `the item reopens with the words: ${J(await V.p.ev(`document.querySelector('${item}')?.textContent ?? null`))}`);
    await V.p.click(`${item} [data-nr-show]`);
    await V.soon(`TL.open === ${J(N.plans)} && !document.getElementById('tl-card').hidden`, 'Show opens the resolved note\'s own card');
  });

  await sub('V10: a question asked in a round\'s note shows on its round\'s row, in Questions, and on its item in the card', async () => {
    const ask = { ...ROW.C1(), questions: [{ id: 'q-r1', status: 'open', question: 'Which plan goes first?' }] };
    const V = await tabOf(R01({ [N.plans]: inM(2, ask) }), '#library?th=questions');
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, 'Questions lists round M\'s row');
    const rows = await pricing(V);
    assert.deepEqual(rows.map((r) => [r.round, r.open, r.words, r.mark]), [[KEY_M, N.plans, 'Asks you (1 of 1): Which plan goes first? · note 2', 'Your move']], `round M's row stands for the asking note and carries its ask: ${J(rows)}`);
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await has(V, card, 'the round\'s card');
    const item = `${card} [data-nr-item="${N.plans}"]`;
    assert.deepEqual(await V.p.ev(`(() => { const li = document.querySelector('${item}'); return { ask: li.querySelector('.nr-ask')?.textContent ?? null, show: li.querySelector('[data-nr-show]')?.textContent ?? null }; })()`),
      { ask: 'Asks you: Which plan goes first?', show: 'Answer' }, 'its item shows the ask, and Answer');
    await V.p.click(`${item} [data-nr-show]`);
    await V.soon(`TL.open === ${J(N.plans)} && !document.getElementById('tl-card').hidden`, 'Answer opens the note\'s own card, where the ask is answered');
  });

  await sub('V9: a round handed on a draft that is gone opens on main', async () => {
    const on = (id, at) => ({ ...JSON.parse(F.owner(['thread', 'show', id, '--json'])).subject, at });
    const gone = (row, id) => ({ ...row, subject: on(id, 'x-gone') });
    const V = await tabOf({
      [N.trial]: inM(1, gone(ROW.C1(), N.trial)), [N.plans]: inM(2, gone(ROW.C1(), N.plans)), [N.annual]: inM(3, gone(ROW.C1(), N.annual)),
      [N.monthly]: inOpen(1, gone(ROW.C20(), N.monthly)), [N.cancel]: inOpen(2, gone(ROW.C20(), N.cancel)), [N.onMain]: inOpen(3, ROW.C20()),
    }, '#library?th=threads');
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, 'setup: the round\'s row');
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await V.soon(`${VIEWER_UP} && TS.ready && TS.at === 'main'`, 'the handed round\'s card opens the viewer on main');
    await has(V, card, 'the round\'s card on main');
    assert.deepEqual(await V.p.ev(`[...document.querySelectorAll('${card} [data-nr-item]')].map((li) => li.dataset.nrItem)`), [N.trial, N.plans, N.annual], 'its three notes');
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

  await sub('V6: at 375px wide the round card fits, with no horizontal scroll', async () => {
    const V = await tabOf(R01({ [N.annual]: inM(3, ROW.C12()) }), '#library', { width: 375, height: 740 });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await V.p.click('#tl-c-nr');
    await has(V, card, 'the round\'s card');
    const fit = await V.p.ev(`(() => { const c = document.getElementById('nr-card'), r = c.getBoundingClientRect(); return { left: r.left, right: r.right, w: innerWidth, sw: c.scrollWidth, cw: c.clientWidth, page: document.documentElement.scrollWidth }; })()`);
    assert.ok(fit.left >= 0 && fit.right <= fit.w && fit.sw <= fit.cw && fit.page <= fit.w, `the card inside the window, nothing scrolls sideways: ${J(fit)}`);
  });

  await sub('V11: the card\'s Send carries the one-thread card\'s Send id: a reply the server took before the network failed, sent again, adds no second turn', async () => {
    const V = await tabOf(R01(), '#library?th=threads');
    // every toast the page shows, in order
    await V.p.ev(`(window.__toasts = [], toastState().on(() => { const c = toastState().current(); if (c) window.__toasts.push(c.text); }), true)`);
    // the first reply reaches the server, which takes it; its answer is lost on the way back
    await V.p.ev(`(() => { const f = window.fetch; let n = 0; window.fetch = async (u, o) => { const r = await f(u, o); if (String(u).endsWith('/api/thread-say') && ++n === 1) throw new TypeError('Failed to fetch'); return r; }; return true; })()`);
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, 'setup: the round\'s row');
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await has(V, card, 'setup: the round\'s card');
    const box = `${card} textarea[data-nr-text="${N.plans}"]`, words = 'The heading, once';
    const says = `window.__posts.filter((x) => x.action === 'thread-say')`;
    // a refusal's error bar slides in (flash@1's fl-in, --dur) and pushes the page, the card's Send with it, 48px down;
    // a loaded machine can show its first frame after pressAt finds Send at rest, and the press lands above it
    // (d-20261211-084405254): each press after a refusal waits for the bar to finish (the shift itself: kit-1479)
    const barIn = () => V.soon(`!document.getAnimations().some((a) => a.animationName === 'fl-in')`, 'setup: the error bar in place');
    await V.p.ev(fill(box, J(words)));
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    await V.soon(`${says}.length === 1 && SAVING === 0 && document.querySelector('${box}')?.value === ${J(words)}`, 'setup: the first Send failed, its words back in the box');
    const why = 'Not saved: could not send: Failed to fetch';
    const said = `[flashState().list().filter((x) => x.key === ${J(`press:tl:${N.plans}`)}).map((x) => x.text), ${text('#e-nr')}]`;
    await V.settle(`${said}[0].length > 0`, 4000);
    assert.deepEqual(await V.p.ev(said), [[why], ''], 'the refused Send is said once, as its error flash, and not again in the card');
    // the next read shows the turn the server took, before the Send again
    await V.p.ev('tlRefresh()');
    await V.soon(`(TL.raw.find((x) => x.id === ${J(N.plans)})?.turns ?? []).some((u) => u.by === 'owner' && u.text === ${J(words)})`, 'setup: the read shows the turn taken');
    await barIn();
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    await V.soon(`${says}.length === 2 && SAVING === 0`, 'setup: the Send again answered');
    const mine = () => JSON.parse(F.owner(['thread', 'show', N.plans, '--json'])).turns.filter((u) => u.by === 'owner' && u.text === words).length;
    assert.equal(mine(), 1, 'one turn with the words, after the Send again');
    const ids = await V.p.ev(`${says}.map((x) => x.body.client)`);
    assert.ok(/^c-[0-9a-f]{32}$/.test(ids[0]) && ids[1] === ids[0], `the Send again carries the first one's id: ${J(ids)}`);
    // the card shows the words once, nothing of that Send left pending, once a read has landed
    await V.p.ev('tlRefresh()');
    const once = `[[...document.querySelectorAll('${card} [data-nr-item="${N.plans}"] .nr-tx')].filter((x) => x.textContent === ${J(words)}).length, TL.pend.filter((x) => tPendId(x) === ${J(N.plans)}).length]`;
    await V.settle(`${once}.join() === '1,0'`, 4000);
    assert.deepEqual(await V.p.ev(once), [1, 0], 'the card shows the words once, and nothing pending for the note');
    // the kept id is spent by the Send again: the same words sent once more are a Send of their own, a second turn
    await V.soon(`document.querySelector('${box}')?.value === ''`, 'setup: the box emptied');
    await V.p.ev(fill(box, J(words)));
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    await V.soon(`${says}.length === 3 && SAVING === 0`, 'setup: the same words answered');
    const again = await V.p.ev(`${says}[2].body.client`);
    assert.deepEqual([mine(), /^c-[0-9a-f]{32}$/.test(again) && again !== ids[0]], [2, true], `the same words sent once more are a second turn, under a new id: ${J(again)}`);
    // other words on the same note are a Send of their own
    await V.soon(`document.querySelector('${box}')?.value === ''`, 'setup: the box emptied');
    await V.p.ev(fill(box, J('And the price')));
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    await V.soon(`${says}.length === 4 && SAVING === 0`, 'setup: the other words answered');
    const third = await V.p.ev(`${says}[3].body.client`);
    assert.ok(/^c-[0-9a-f]{32}$/.test(third) && third !== ids[0], `other words carry a new id: ${J(third)}`);
    // three Sends taken, none toasting Saved: the card's turn says it
    assert.deepEqual(await V.p.ev('window.__toasts.filter((x) => x === \'Saved\')'), [], 'the card\'s Sends toast nothing: their turns show them taken');
    // the server refuses an id as used for other words: the same words sent again carry a new one
    const used = '--client c-0: this Send id was already used for other words or another question picked (u-1 in t-1); nothing new was written';
    await V.soon(`document.querySelector('${box}')?.value === ''`, 'setup: the box emptied');
    await V.p.ev(`(window.__replies['thread-say'] = { status: 400, body: { error: ${J(used)} } }, ${fill(box, J('Once more'))})`);
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    await V.soon(`${says}.length === 5 && SAVING === 0 && document.querySelector('${box}')?.value === 'Once more'`, 'setup: the id refused, the words back');
    await V.p.ev(`(delete window.__replies['thread-say'], true)`);
    await barIn();
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    await V.soon(`${says}.length === 6 && SAVING === 0`, 'setup: sent again');
    const re = await V.p.ev(`${says}.slice(4).map((x) => x.body.client)`);
    assert.ok(/^c-[0-9a-f]{32}$/.test(re[1]) && re[1] !== re[0], `after the id is refused as used, the same words carry a new one: ${J(re)}`);
    // words over the turn's cap are refused in the card, nothing posted, and the card keeps saying why when it redraws
    // (the forced redraws let go of the press guard's hold first: NR.pressed, the Send's press, would skip them). The
    // words grow the box to its 160 px cap, which takes Send, under it since kit-1538, past the card's visible bottom
    // (the card scrolls): fill grows it at once, as typing does, and Send is scrolled into the card's view before the
    // press, as the owner scrolls to it; set bare, the box grew on the frame after a later read's redraw, and the
    // press landed outside the window whenever that came first (kit-1602)
    await V.soon(`document.querySelector('${box}')?.value === ''`, 'setup: the box emptied');
    await V.p.ev(fill(box, `'x'.repeat(T_TURN_MAX + 1)`));
    const sendAt = `document.querySelector('${card} [data-nr-send="${N.plans}"]')`;
    await V.p.ev(`(${sendAt}.scrollIntoView({ block: 'nearest' }), true)`);
    await V.soon(`(() => { const r = ${sendAt}.getBoundingClientRect(), c = document.getElementById('nr-card').getBoundingClientRect(); return r.top >= c.top && r.bottom <= c.bottom && r.bottom <= innerHeight; })()`, 'setup: Send in the card\'s view');
    await V.p.click(`${card} [data-nr-send="${N.plans}"]`);
    const long = await V.p.ev(`tTooLong('x'.repeat(T_TURN_MAX + 1)).replace(/\\s+/g, ' ').trim()`);
    await V.settle(`${text('#e-nr')} === ${J(long)}`, 4000);
    assert.deepEqual(await V.p.ev(`[(NR.pressed = null, NR.html = '', nrDraw(), ${text('#e-nr')}), ${says}.length]`), [long, 6], 'too many words: the card says so through its redraws, and nothing is posted');
  });

  await sub('V7: on a published tree, Hand over counts and names main\'s whole open set, and hands that many', async () => {
    const tree = F.g(['rev-parse', 'HEAD:docs/devteam/project/artifacts/pricing'], F.old).trim();
    const onTree = F.owner(['thread', 'new', 'On the tree', '--subject', J({ kind: 'artifact', slug: 'pricing', at: `tree:${tree}`, path: 'index.html', point: { x: 600, y: 90 } })]).split('\n')[0].trim();
    const V = await tabOf({ [N.onMain]: {}, [onTree]: {} });
    await V.p.ev(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o); if (String(u).endsWith('/api/artifact-handoff')) window.__handed = await r.clone().json(); return r; }; return true; })()`);
    await openAt(V, `#artifact/tree/${tree}/pricing`, `tree:${tree}`);
    await has(V, '#av-handover', 'Hand over on the tree');
    const label = await V.p.ev(text('#av-handover'));
    assert.equal(label, 'Hand over (2) on main', "the tree's bar counts main's whole open set, and says it is main's");
    await V.p.click('#av-handover');
    await V.soon('!!window.__handed', 'the hand-over answered');
    const out = await V.p.ev('window.__handed');
    assert.deepEqual([out.count, out.whole], [2, 'main'], `the count is what the hand-over hands: ${J(out)}`);
  });
});
