// kit-797 (QT-S7; dev-710's W1): a reply handed over a paragraph at a time. The replier hands
// over each paragraph but the last with `thread reply <t> --part <n> "<words>"`, then writes the turn
// with `thread reply <t> --after-parts "<last words>"`. The parts sit on the thread's working record
// (run/thread-working.json, markThreadWorking), never as a log line; /api/threads serves them
// (threadWorking). kit-718 adds the page's cases (qt-stream).
// kit-1209: split from test/thread-streaming.test.mjs (P4-P6, P7-responder)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { pageWorld, RESPONDER, ago, J, PARTIAL, DOT, META, streamPage } from './lib/kit-1209-thread-streaming.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const PARAS = `[...(${PARTIAL}?.firstElementChild?.querySelectorAll('p') ?? [])].map((x) => x.textContent)`;
const WORDS = `(${PARTIAL}?.firstElementChild?.textContent ?? null)`;
const UNFIN = `(document.querySelector('#tl-c-turns [data-tl-unfinished]')?.textContent.trim() ?? null)`;
const STATE = `document.getElementById('tl-c-state')?.textContent ?? null`;
const WORLD = oneWorld(async (t) => { const w1 = await pageWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('reply streams page: the dot, then part 1, then parts 1 and 2, with no reload; the whole turn replaces them', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 200000 }, async (t) => {
  const { S, p, soon, go, reads } = await streamPage(t, 'streams-page');
  const { T, U } = S.thread('Streams page');
  await go(T);
  S.F.sup(['thread', 'show', T]);
  S.F.sup(['thread', 'working', T]);
  await soon(`!!${DOT} && !${PARTIAL}`, 'the typing dot alone first');
  await p.ev('void (window.__k718 = 1)');

  await t.test('P1 part 1 is drawn with no reload, and again after a reload', async () => {
    S.part(T, 1, 'p1');
    await soon(`${J(J(['p1']))} === JSON.stringify(${PARAS})`, 'part 1 drawn');
    assert.equal(await p.ev('window.__k718'), 1, 'part 1 drawn with no reload');
    await go(T);
    await soon(`${J(J(['p1']))} === JSON.stringify(${PARAS})`, 'part 1 drawn after a reload');
  });

  await t.test('P2 parts 1 and 2, then the dot; the chat is redrawn for the new part', async () => {
    await p.ev(`void (window.__k718 = 1, window.__redraws = 0, new MutationObserver((m) => { window.__redraws += m.length; }).observe(document.getElementById('tl-c-turns'), { childList: true }))`);
    S.part(T, 2, 'p2');
    await soon(`${J(J(['p1', 'p2']))} === JSON.stringify(${PARAS})`, 'parts 1 and 2, then the dot');
    assert.equal(await p.ev('window.__k718'), 1, 'with no reload');
    assert.ok(await p.ev('window.__redraws') > 0, 'a new part redraws the chat');
    assert.equal(await p.ev(`(() => { const b = ${PARTIAL}, d = ${DOT}; return !!b && !!d && !!(b.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING) && document.getElementById('tl-c-turns').lastElementChild === d; })()`), true, 'parts 1 and 2, then the dot: the dot comes after the bubble, last');
    assert.equal(await p.ev(META), 'Supervisor · writing', 'its meta line says it is writing');
  });

  await t.test('P3 the turn replaces the parts, with its meta line; a record left after it draws nothing', async () => {
    const was = S.rec()[T];
    S.after(T, 'last');
    await soon(`!${PARTIAL} && !${DOT} && [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop()?.querySelectorAll('.tl-text p').length === 3`, 'the turn replaces the parts');
    const [paras, meta] = await p.ev(`(() => { const u = [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop(); return [[...u.querySelectorAll('.tl-text p')].map((x) => x.textContent), ((m) => { const c = m.cloneNode(true); c.querySelectorAll('[data-copy-link]').forEach((b) => b.remove()); return c.textContent.trim(); })(u.querySelector(':scope > .meta'))]; })()`);
    assert.deepEqual(paras, ['p1', 'p2', 'last'], 'the turn replaces the parts: its words');
    // "just now": the turn came on presence's changed, so it is marked as arrived (kit-638)
    assert.match(meta, /^Supervisor · (just now|now|\d+m)$/, 'the turn replaces the parts: its meta line');
    // a late clear: the record still in the file after the turn
    S.setRec(T, () => ({ ...was, beat: new Date().toISOString(), pid: null }));
    await reads(3);
    assert.equal(await p.ev(`!!${PARTIAL}`), false, 'the turn replaces the parts: a record left after the turn draws nothing');
  });
});

test('reply streams page checks: markup as text, the dot alone, stopped writing, a reply started and not finished, the layout: P4-P6', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { S, p, soon, go, reads, live } = await WORLD(t);

  await t.test('P4 markup in a part shows as text', async () => {
    const { T } = S.thread('Markup');
    await go(T);
    S.part(T, 1, '<b>x</b>');
    await soon(`${WORDS} === ${J('<b>x</b>')}`, 'markup shows as text');
    assert.equal(await p.ev(`!!${PARTIAL}.querySelector('b')`), false, 'markup shows as text: no element made');
  });

  await t.test('P5 a reply with no parts shows the dot alone until the turn', async () => {
    const { T } = S.thread('No parts');
    await go(T);
    await p.ev(`void (window.__sawPartial = false, window.__sawDot = false, new MutationObserver(() => { if (${PARTIAL}) window.__sawPartial = true; if (${DOT}) window.__sawDot = true; }).observe(document.getElementById('tl-c-turns'), { childList: true, subtree: true }))`);
    S.F.sup(['thread', 'show', T]);
    S.F.sup(['thread', 'working', T]);
    await soon(`!!${DOT}`, 'no parts, no bubble: the dot');
    await reads(2);
    S.F.sup(['thread', 'reply', T, 'plain']);
    await soon(`!${DOT} && [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop()?.textContent.includes('plain')`, 'no parts, no bubble: the turn');
    assert.deepEqual(await p.ev('[window.__sawDot, window.__sawPartial]'), [true, false], 'no parts, no bubble');
  });

  await t.test('P6 no new part for 60 s: the words, no dot, "stopped writing", and the state line as with no record', async () => {
    const { T, U } = S.thread('Stopped');
    await go(T);
    await reads(2);
    const baseline = await p.ev(STATE);
    assert.ok(baseline && !/ is responding…$/.test(baseline), `a baseline with no record: ${baseline}`);
    S.setRec(T, () => live(U, { partial: 's1', parts: 1, part_at: ago(61000) }));
    await soon(`${J(J(['s1']))} === JSON.stringify(${PARAS})`, 'stopped writing: its words');
    assert.match(await p.ev(META), /^Supervisor · stopped writing (now|\d+m)$/, 'stopped writing');
    assert.equal(await p.ev(`!!${DOT}`), false, 'stopped writing: no dot');
    assert.equal(await p.ev(`!!document.getElementById('tl-c-state')`), true, 'the state line is drawn');
    assert.equal(await p.ev(STATE), baseline, 'stopped writing: the state line reads as with no record');
  });

});

test('reply streams page checks: markup as text, the dot alone, stopped writing, a reply started and not finished, the layout: P7-responder', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { S, p, soon, go, reads, live } = await WORLD(t);
  await t.test('P7 an unfinished mark for the newest owner turn says so, gone once a reply follows', async () => {
    const { T, U } = S.thread('Unfinished');
    await go(T);
    const mark = { by: 'supervisor', stage: 'unfinished', turn: U, at: ago(5000), beat: new Date().toISOString(), pid: null };
    S.setRec(T, () => mark);
    await soon(`${UNFIN} === 'A reply was started and not finished.'`, 'started and not finished');
    assert.equal(await p.ev(`!!${DOT} || !!${PARTIAL}`), false, 'started and not finished: no dot, no words');
    S.F.sup(['thread', 'reply', T, 'after all']);
    await soon(`${UNFIN} === null && [...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].pop()?.textContent.includes('after all')`, 'started and not finished: gone once a reply follows');
    S.setRec(T, () => ({ ...mark, beat: new Date().toISOString() }));
    await reads(3);
    assert.equal(await p.ev(UNFIN), null, 'started and not finished: a mark left after the reply draws nothing');
  });

  await t.test('the Inbox feed row says replying only while the dot shows', async () => {
    const { T, U } = S.thread('Feed row');
    await go(T);
    const row = `feedThread(TL.threads.find((x) => x.id === ${J(T)}), new Map()).html.includes('Supervisor is replying…')`;
    for (const [what, r, says, ready] of [
      ['streaming', () => live(U, { partial: 'f1', parts: 1, part_at: new Date().toISOString() }), true, `!!${PARTIAL} && !!${DOT}`],
      ['stopped', () => live(U, { partial: 'f1', parts: 1, part_at: ago(61000) }), false, `!!${PARTIAL} && !${DOT}`],
      ['unfinished', () => ({ by: 'supervisor', stage: 'unfinished', turn: U, at: ago(5000), beat: new Date().toISOString(), pid: null }), false, `${UNFIN} !== null`],
      // final-1 F1: the row never reads the replier's words for the dot
      ['stopped, its words naming tl-typing', () => live(U, { partial: 'the tl-typing class', parts: 1, part_at: ago(61000) }), false, `${WORDS} === 'the tl-typing class' && !${DOT}`],
    ]) {
      S.setRec(T, r);
      await soon(ready, `the feed row: ${what} drawn`);
      assert.equal(await p.ev(row), says, `the feed row: ${what} ${says ? 'says' : "doesn't say"} replying`);
    }
  });

  await t.test('the draft and focus are kept while parts arrive', async () => {
    const { T } = S.thread('Draft kept');
    await go(T);
    await p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.focus(); f.value = 'draft'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    S.part(T, 1, 'd1');
    await soon(`${J(J(['d1']))} === JSON.stringify(${PARAS})`, 'a part drawn while typing');
    assert.deepEqual(await p.ev(`[document.getElementById('tl-c-text').value, document.activeElement?.id]`), ['draft', 'tl-c-text'], 'the draft and focus are kept');
  });

  await t.test('a responder\'s part reads Responder · writing', async () => {
    const { T } = S.thread('Responder parts');
    await go(T);
    S.part(T, 1, 'r1', RESPONDER);
    await soon(`${J(J(['r1']))} === JSON.stringify(${PARAS})`, "the responder's part drawn");
    assert.equal(await p.ev(META), 'Responder · writing', 'Responder · writing');
  });

});
