// kit-1209: test/artifact-notes-viewer.short.test.mjs's world and shared code, for its files (test/artifact-notes-viewer.short.test.mjs, test/artifact-notes-viewer.short.phone.test.mjs, test/artifact-notes-viewer.short.narrow.test.mjs, test/artifact-notes-viewer.short.wide.test.mjs, test/artifact-notes-viewer.short.tall.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: the module code a block or two files name (exported), the setup its parts share (one function per block), and each setup let a block assigns and a part reads, hoisted.
import assert from 'node:assert/strict';
import { J, FRAMES } from '../fixtures/artifact-viewer/harness.mjs';
import { notes, SHOT, ADDR, ROW, V_C11, V_C12 } from '../fixtures/artifact-notes-viewer/kit.mjs';

export async function shortWorld(t) {
  const X = await notes(t, 'artifact-notes-short');
  const { sub, N, plant, tabOf, cardOf, holdPoll, openAt, spot, AV_MAIN } = X;
  // kit-882: a to-check card in a short window. One tab, the note on main, its poll held; each case drawn as A26 draws
  // it in three places: hung from the stage's corner (a step onto a note this view doesn't show), beside its spot on
  // screen (tPlace; the page says where the spot is), and with no spot on screen (the dock; the sheet under 640 wide)
  let SHORT = null;
  const shortCard = async () => (SHORT ??= await shortTab());
  async function shortTab() {
    const long = 'The trial button says what it does now, and the price under it reads as the plan page has it. '.repeat(4).slice(0, 300);
    const said = (n) => Array.from({ length: n }, (_, i) => ({ id: `u-${i}`, by: i % 2 ? 'supervisor' : 'owner', at: V_C12.addressed.at, refs: [], text: 'What is said here of the note is about as long as people write, some hundred and sixty characters of it, over a few lines of the card at its width, or so.' }));
    plant(N.onMain, V_C11.shot.stamp);
    const note = (turns, o = {}) => ({ ...ROW.C12({ addressed: ADDR({ note: long }), shot: SHOT({ anchor: 'hidden' }), ...o }), turns: said(turns) });
    const short = { addressed: ADDR({ note: 'Done.' }), shot: null, noshot: 'no-change' };
    const V = await tabOf({ [N.onMain]: note(2) });
    await openAt(V, AV_MAIN, 'main');
    await cardOf(V, N.onMain);
    await holdPoll(V);
    // the terminal's ask as a read of the threads gives it: window.__ask, whatever the stubbed read says
    await V.p.ev(`(window.__ask = null, window.__askSet = askSet, askSet = () => window.__askSet(window.__ask), true)`);
    // a session at work on the note as a read gives it (TL.working): window.__working, whatever the stubbed read says
    await V.p.ev(`(window.__working = null, Object.defineProperty(TL, 'working', { get: () => window.__working ?? {}, set() {}, configurable: true }), true)`);
    const Q = { kind: 'menu', digest: 'd-28', token: 'tok', question: 'Which of the three should it be, with the words the terminal shows over several lines of it?', options: [1, 2, 3].map((n) => ({ n, label: `Option ${n}, said at some length` })), hint: 'Enter to confirm' };
    // [its name, its row, { the terminal's ask, the context open, the tall picture, the box focused when the ask comes,
    //   who is responding on its newest owner turn (the state line: one line for the supervisor, two for a session) }]
    const CASES = [
      ['all of it', note(2), { ask: true, ctx: true, pic: true }],
      ['a conversation', note(16), { ask: true, ctx: true, pic: true }],
      ['a conversation alone', note(16), { pic: true }],
      ['a short mark, one turn, the ask', note(1, short), { ask: true }],
      ['all of it, the ask coming while the box has the focus', note(2), { ask: true, ctx: true, pic: true, focus: true }],
      ['a short mark, the ask coming while the box has the focus', note(1, short), { ask: true, focus: true }],
      ['a short mark, sixteen turns', note(16, short), {}],
      ['the mark, two turns', note(2), {}],
      ['all of it, the supervisor responding', note(2), { ask: true, ctx: true, pic: true, work: 'supervisor' }],
      ['all of it, a session responding', note(2), { ask: true, ctx: true, pic: true, work: 'kit-882-to-check-card-short-window' }],
      ['a short mark, the ask, a session responding', note(1, short), { ask: true, work: 'kit-882-to-check-card-short-window' }],
      ['all of it, the ask coming while the box has the focus, a session responding', note(2), { ask: true, ctx: true, pic: true, focus: true, work: 'kit-882-to-check-card-short-window' }],
    ];
    // each case at w x h, in each place; what each gives back, by its name
    const PLACES = { corner: 'the corner', spot: 'beside its spot', none: 'no spot on screen' };
    const each = async (w, h, look) => {
      await V.size(w, h);
      const out = [];
      for (const where of Object.keys(PLACES)) for (const [name, row, o] of CASES) {
        const corner = where === 'corner';
        // (no focus left from the case before: the card would stay where that one put it)
        await V.p.ev('(window.__ask = null, document.activeElement?.blur?.(), true)');
        // the session's record: for the newest owner turn, begun after every turn (or none)
        const lo = row.turns.findLast((x) => x.by === 'owner')?.id;
        await V.p.ev(`(window.__working = ${o.work ? J({ [N.onMain]: { stage: 'responding', by: o.work, turn: lo, at: new Date(Date.now() + 3600e3).toISOString() } }) : 'null'}, true)`);
        await V.rows({ [N.onMain]: row });
        await V.p.ev(`(() => {
          avStep.unseen = () => ${corner}; avStep.off = ${corner ? '{ id: TL.open, av: AV, gone: true }' : 'null'};
          tlDraw();
          const i = document.querySelector('#tl-card .tl-shot img');
          if (i) i.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="390" height="700"><rect width="390" height="700" fill="red"/></svg>');
          return true; })()`);
        if (o.pic) await V.soon(`document.querySelector('#tl-card .tl-shot img')?.naturalHeight === 700`, `setup: a tall picture (${name})`);
        // the spot at the stage's top left as the page says it; or none, as when the lens can't find it on this view
        if (where === 'spot') await spot(V, N.onMain, { x: 24, y: 12, w: 80, h: 20 });
        else await V.p.ev(`(TS.rects.delete(TS.keyOf.get(tKey(TL.threads.find((t) => t.id === ${J(N.onMain)}).subject))), tlDraw(), true)`);
        await V.p.ev(FRAMES);
        await V.p.ev(FRAMES);
        // the terminal's ask comes once the card is placed, drawn as the page draws it (tlDraw: the card placed, then the ask),
        // with the box focused first in the focus cases; looked at once the frames after it have run
        if (o.focus) await V.p.ev(`(document.getElementById('tl-c-text').focus(), document.activeElement.id)`);
        if (o.ask) { await V.p.ev(`(window.__ask = ${J(Q)}, true)`); await V.rows({ [N.onMain]: row }); }
        await V.p.ev(FRAMES);
        await V.p.ev(FRAMES);
        const ask = `if (${!!o.focus} && document.activeElement?.id !== 'tl-c-text') return ['setup: the box lost the focus'];`;
        // (each place as it should be: hung for the corner and the spot, the dock or the sheet for none)
        const placed = `(() => { const c = document.getElementById('tl-card').classList, m = c.contains('sheet') ? 'sheet' : c.contains('in-dock') ? 'dock' : 'hung';
          const want = innerWidth < 640 ? 'sheet' : ${J(where)} === 'none' ? 'dock' : 'hung'; return m === want ? [] : ['setup: the card is ' + m + ', not ' + want]; })()`;
        for (const x of await V.p.ev(`(() => { ${ask} return [...${placed}, ...${look(corner, o)}]; })()`)) out.push(`${w}x${h}, ${PLACES[where]}, ${name}: ${x}`);
      }
      return out;
    };
    return { V, each };
  }
  return { X, sub, N, plant, tabOf, cardOf, holdPoll, openAt, spot, AV_MAIN, SHORT, shortCard, shortTab };
}

// kit-1209: replays (new code)
// Each is (ctx, w) => Promise<object>, run in a file's world build after shortWorld (d-20261212-215204343: A28 cut
// by viewport). The to-check card's tab, as the first A28 or A29 case opens it (shortCard: once per file), opened in
// the build, so each file's test is judged net of it.
export async function replayShortCard(t, w) {
  const { each } = await w.shortCard();
  assert.equal(typeof each, 'function', 'setup: the short card\'s tab is open');
  return {};
}
