// kit-145's viewer in headless Chrome, as test/artifact-notes-viewer.test.mjs: the Hand over test's subtests A11 to A21.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte (the setup lines copied), so
// each file is well under its watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.cards.test.mjs (A12c-A12b)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES } from './fixtures/artifact-viewer/harness.mjs';
import { AT, ADDR, ROW, withFrame, V_C12, NEWER } from './fixtures/artifact-notes-viewer/kit.mjs';
import { cardsWorld } from './lib/kit-1209-artifact-notes-viewer.cards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await cardsWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 2 of 2: A11-A21): A12c-A12b', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, text, has, tabOf, cardOf, holdPoll, ARMED, at, press, settled, counts } = await WORLD(t);
  await sub('A12c: Resolve waits its second again when its block comes back', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await settled(V);
    for (const [off, on] of [['TL.resolving = true', 'TL.resolving = false'], ['tlClose()', `tlOpen(${J(N.trial)}, false)`]]) {
      await V.p.ev(`(${off}, tlDraw(), true)`);
      await V.p.ev(FRAMES);
      await V.p.ev(`(${on}, tlDraw(), true)`);
      await V.p.ev(FRAMES);
      assert.equal(await V.p.ev(`document.querySelector('#tl-card .tl-addr [data-tl-accept]').classList.contains('waiting')`), true, `waiting again after ${off}`);
      await settled(V);
    }
  });
  await sub('A12: an addressed card says who and what; Resolve sends the at as drawn; a changed note is refused and redrawn', async () => {
    const V = await tabOf({ [N.trial]: ROW.C12() });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await has(V, '#tl-card .tl-addr .tl-words', 'the addressed block');
    await holdPoll(V);
    assert.equal(await V.p.ev(text('#tl-card .tl-addr .by')), 'Addressed by plan-pricing · 3f7c2a9', 'who, and the commit');
    assert.equal(await V.p.ev(text('#tl-card .tl-addr .tx')), V_C12.addressed.note, 'the note');
    const changed = ROW.C12({ addressed: ADDR({ at: NEWER, note: 'Now the button is green too', sha: null }) });
    await V.p.ev(`(window.__replies['thread-accept-addressed'] = { status: 400, body: { error: 'The note changed; read it again' }, notes: { [${J(N.trial)}]: ${J(changed)} } }, true)`);
    // the panel's own poll reads the threads too: the refusal's read is told by its caller
    await V.p.ev(`(window.__reread = 0, window.__real = tlRefresh, tlRefresh = (...a) => { if (/restore/.test(new Error().stack)) window.__reread++; return window.__real(...a); }, true)`);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'Resolve posted');
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action === 'thread-accept-addressed').map((x) => x.body)`), [{ id: N.trial, at: AT }], 'the at as drawn');
    assert.ok(await V.settle(`flashState().list().find((x) => x.key === ${J(`press:tl:${N.trial}`)})?.text === 'Not saved: The note changed; read it again'`, 4000), 'the refusal shown');
    assert.ok(await V.settle(`${text('#tl-card .tl-addr .tx')} === 'Now the button is green too'`, 3000), 'the card re-read and redrawn with the new note');
    assert.equal(await V.p.ev('window.__reread'), 1, 'the card re-read and redrawn: the refusal reads the threads');
  });

  await sub('A12b: Resolve is armed only once the note has sat still', async () => {
    const V = await tabOf({ [N.trial]: ROW.C12() });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await has(V, '#tl-card .tl-addr .tl-words', 'the addressed block');
    await holdPoll(V);
    await new Promise((r) => setTimeout(r, ARMED));
    await V.rows({ [N.trial]: ROW.C12({ addressed: ADDR({ at: NEWER, note: 'Swapped in', sha: null }) }) });
    await V.soon(`${text('#tl-card .tl-addr .tx')} === 'Swapped in'`, 'the new note drawn');
    await V.p.ev(`(window.__replies['thread-accept-addressed'] = { body: { ok: true, out: '' } }, true)`);
    assert.deepEqual(await V.p.ev(`(({ className, title, disabled }) => [/waiting/.test(className), title, disabled])(document.querySelector('#tl-card [data-tl-accept]'))`), [true, 'Read it first', false], 'says it waits, without being disabled');
    await press(V, '#tl-card [data-tl-accept]');
    await V.p.ev(FRAMES);
    assert.equal(await V.p.ev(`window.__posts.filter((x) => x.action === 'thread-accept-addressed').length`), 0, 'a click within the arm time posts nothing');
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'armed: Resolve posts');
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action === 'thread-accept-addressed').map((x) => x.body)`), [{ id: N.trial, at: NEWER }], 'the note shown');
  });

  await sub('A12b: Resolve is armed again after a step opens the card', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await holdPoll(V);
    await V.p.ev(`(window.__replies['thread-accept-addressed'] = { body: { ok: true, out: '' } }, true)`);
    const posts = () => V.p.ev(`window.__posts.filter((x) => x.action === 'thread-accept-addressed').map((x) => x.body.id)`);
    // armed, then opened again by a step (the list's only note)
    await settled(V);
    const k = await V.p.ev('window.__tsPosts.length');
    await V.p.click('#av-next');
    await V.soon(`window.__tsPosts.slice(${k}).some((m) => m.type === 'scroll-to')`, 'setup: stepped');
    await press(V, '#tl-card [data-tl-accept]');
    await V.p.ev(FRAMES);
    assert.deepEqual(await posts(), [], 'a click right after a step posts nothing');
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'armed: Resolve posts');
    assert.deepEqual(await posts(), [N.trial], 'the note shown');
  });

});
