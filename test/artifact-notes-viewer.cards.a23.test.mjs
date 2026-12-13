// kit-145's viewer in headless Chrome, as test/artifact-notes-viewer.test.mjs: the Hand over test's subtests A11 to A21.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte (the setup lines copied), so
// each file is well under its watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.cards.test.mjs (A23, A13, A14b)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { ROW, READY_AT, withFrame, V_C11 } from './fixtures/artifact-notes-viewer/kit.mjs';
import { cardsWorld } from './lib/kit-1209-artifact-notes-viewer.cards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await cardsWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 2 of 2: A11-A21): A23, A13, A14b', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, text, tabOf, cardOf, at, AV_MAIN, counts } = await WORLD(t);
  await sub('A23: an open note whose newest turn is the owner\'s is kept with it, whatever the send said; the rest as today', async () => {
    const KEPT = 'Not handed over yet. Hand over sends it to the supervisor.';
    const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
    const own = (m, o = {}) => ({ id: 'u-20261120-100000000-owner', by: 'owner', at: ago(m), text: 'Make it primary', refs: [], question: null, files: [], ...o });
    const sup = (m) => ({ ...own(m), id: 'u-20261120-110000000-supervisor', by: 'supervisor', text: 'Why?' });
    const V = await tabOf({ [N.trial]: { ...ROW.C20(), turns: [own(1)] } });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    const line = () => V.p.ev(text('#tl-c-state'));
    const says = async (row, typed) => {
      await V.rows({ [N.trial]: row });
      await V.p.ev(`(TL.typed[${J(N.trial)}] = ${J(typed ?? null)}, TL.polled = true, tlRefresh(), true)`);
      await V.p.ev(FRAMES);
      await new Promise((r) => setTimeout(r, 400));
      return line();
    };
    assert.equal(await says({ ...ROW.C20(), turns: [own(1)] }, false), KEPT, 'a send no terminal took');
    assert.equal(await says({ ...ROW.C20(), turns: [own(30)] }), KEPT, 'after a reload, 30 minutes on');
    assert.equal(await says({ ...ROW.C20(), turns: [own(30, { routed_to: 'supervisor' })] }), KEPT, 'a turn from before, routed to the supervisor');
    const before = [];
    for (const [what, row] of [
      ['a note handed over', { ...ROW.C1(), turns: [own(30)] }],
      ['a note to check', { ...ROW.C17(), turns: [own(30)] }],
      ['a turn a session has', { ...ROW.C20(), turns: [own(1, { routed_to: 'session', routed_session: 'kit-9-x' })] }],
      ["the supervisor's reply", { ...ROW.C20(), turns: [own(30), sup(5)] }],
      ['a resolved note', { ...ROW.C20(), status: 'resolved', outcome: 'done', turns: [own(30)] }],
      ['a turn on its way', { ...ROW.C20(), turns: [own(0, { id: null, pending: true })] }],
      ['a turn the responder has', { ...ROW.C20(), turns: [own(1, { routed_to: 'responder', delivered: 'typed' })] }],
    ]) before.push([what, await says(row)]);
    for (const [what, said] of before) assert.notEqual(said, KEPT, what);
    const of = Object.fromEntries(before);
    assert.equal(of['a note handed over'], 'With plan-pricing.', 'handed over: With plan-pricing.');
    assert.equal(of['a note to check'], '', 'to check: no line');
    assert.match(of['a turn a session has'], /the agent on|kit-9-x/i, "a session's: as today");
    assert.equal(of["the supervisor's reply"], '', 'a reply: nothing, as today');
    assert.match(of['a resolved note'], /^Resolved/, 'resolved: as today');
    assert.equal(of['a turn on its way'], 'Sending…', 'on its way: as today');
    assert.match(of['a turn the responder has'], /responder/, "the responder's: as today");
    // a session whose record has it says so first; a thread on anything but an artifact is as today
    const drawn = (over, stage) => V.p.ev(`(() => { const was = TL.working; TL.working = ${stage ? `{ [${J(N.trial)}]: { turn: ${J(own(1).id)}, stage: ${J(stage)}, by: 'supervisor', at: new Date().toISOString() } }` : 'null'}; tlCardBody({ ...TL.threads.find((x) => x.id === ${J(N.trial)}), turns: [${J(own(1))}], status: 'open', check: null, handed: null, ...${J(over)} }); TL.working = was; return document.getElementById('tl-c-state').textContent; })()`);
    assert.equal(await drawn({}), KEPT, 'setup: kept');
    assert.match(await drawn({}, 'responding'), / is responding…$/, 'a working session first');
    assert.match(await drawn({}, 'picked-up'), / picked it up\.$/, 'one that picked it up too');
    for (const subject of [null, { kind: 'page', page: 'library' }, { kind: 'preview', name: 'p', route: '/' }]) assert.notEqual(await drawn({ subject }), KEPT, `not on an artifact: ${J(subject)}`);
  });
  await sub('A13: a ready artifact card shows the outcome; Resolve sends thread-accept with its at', async () => {
    const V = await tabOf({ [N.onMain]: ROW.C11() });
    await openAt(V, AV_MAIN, 'main');
    await cardOf(V, N.onMain);
    assert.ok(await V.settle(`${text('#tl-card .tl-addr .by')} === 'Proposed by the supervisor'`, 3000), 'Proposed by the supervisor');
    assert.equal(await V.p.ev(text('#tl-card .tl-addr .tx')), V_C11.ready.outcome, 'the outcome');
    await V.p.ev(`(window.__replies['thread-accept'] = { body: { ok: true, out: '' } }, true)`);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept')`, 'Resolve posted');
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action === 'thread-accept').map((x) => x.body)`), [{ id: N.onMain, at: READY_AT }], 'thread-accept {id, at}');
  });

  await sub('A14b: Show me works when the head stands already, and says nothing of another artifact', async () => {
    const V = await tabOf({ [N.onMain]: withFrame(ROW.C11(), '') });
    await openAt(V, AV_MAIN, 'main');
    // another version shown in place, the head unchanged
    await V.p.ev(`showArtifact('pricing', 'plan-pricing', { picked: true }); void 0`);
    await V.soon(`TS.at === 'plan-pricing' && TS.ready`, 'setup: another version in place');
    await V.p.ev(`(avShowMe(${J(N.onMain)}), true)`);
    await V.soon(`TS.at === 'main' && TS.ready && TL.open === ${J(N.onMain)}`, 'main shown, its card open');
    assert.equal(await V.p.ev('SHOW_NOTE'), null, 'nothing left for the next open');
    // a leftover says nothing of another artifact
    await V.close('x');
    await V.closedOn('#library', 'closed');
    await V.p.ev(`(tlClose(), SHOW_NOTE = { id: ${J(N.onMain)}, gone: false, head: ${J(AV_MAIN)} }, location.hash = '#artifact/main/viewer-a', true)`);
    await V.soon(`${VIEWER_UP} && TS.slug === 'viewer-a' && TS.ready`, 'another artifact');
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await V.p.ev(`[SHOW_NOTE, TL.open, AV_NAVS, /\\/viewer-a\\/$/.test(tsFrame().getAttribute('src'))]`), [null, null, 0, true], 'plainly opened');
  });
});
