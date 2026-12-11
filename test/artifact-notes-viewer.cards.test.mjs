// kit-145's viewer in headless Chrome, as test/artifact-notes-viewer.test.mjs: the Hand over test's subtests A11 to A21.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte (the setup lines copied), so
// each file is well under its watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES, VIEWER_UP, CLOSED, AIM } from './fixtures/artifact-viewer/harness.mjs';
import { notes, HTML, AT, SHOT, ADDR, ROW, READY_AT, withFrame, V_C11, V_C12, NEWER } from './fixtures/artifact-notes-viewer/kit.mjs';

test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 2 of 2: A11-A21)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const X = await notes(t, 'artifact-notes-viewer');
  const { sub } = X;
  const { N, AV_WT, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, ARMED, LIVE, at, press, settled, spot, AV_MAIN } = X;
  // kit-1375: a Resolve press that must count, made once Resolve is live, and again only if its second began again
  // meanwhile (frames that stall on a busy runner restart it, and the page holds the press); a live Resolve's press that
  // doesn't count is red. As the press tests' counts (test/lib/kit-1206-artifact-notes-press.mjs).
  const counts = async (V, sel, done, what) => {
    const el = `document.querySelector(${J(sel)})`, since = `([...avStep.press.seen.values()].find((r) => r.el === ${el})?.since ?? null)`;
    for (let k = 0; k < 6; k++) {
      if (k && await V.p.ev(done)) return;
      // (read in one go: a second begun again between two reads would look like none)
      let was = null;
      const end = Date.now() + 8000;
      while (was === null && Date.now() < end) { was = await V.p.ev(`${LIVE(el)} ? ${since} : null`); if (was === null) await new Promise((r) => setTimeout(r, 40)); }
      assert.notEqual(was, null, `${what}: it is live`);
      await press(V, sel);
      if (await V.settle(done, 1500)) return;
      assert.notEqual(await V.p.ev(since), was, `${what}: a live control's press counts`);
    }
    assert.fail(what);
  };
  await sub('A11: a step to a note whose anchor is hidden opens its card at the stage\'s top right, Not on this view', async () => {
    const V = await tabOf({ [N.hiddenQ]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon(`TL.open === ${J(N.hiddenQ)} && TS.path === 'faq.html' && !document.getElementById('tl-card').hidden`, 'its card open');
    // the lens says where the anchor is a frame or two after the page is ready: the words come with it, then the place
    assert.ok(await V.settle(`/Not on this view/.test(${text('#tl-card .tl-nview')})`, 4000), 'the words');
    await V.p.ev(FRAMES);
    const box = await V.p.ev(`(() => { const c = document.getElementById('tl-card').getBoundingClientRect(), s = document.getElementById('av-stage').getBoundingClientRect(); return { right: s.right - c.right, top: c.top - s.top }; })()`);
    assert.ok(Math.abs(box.right - 8) <= 2 && Math.abs(box.top - 8) <= 2, `at the stage's top right, 8px in (${J(box)})`);
  });

  await sub('A8b: steps while one is under way: the last wins; the owner moving on drops it', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), ''), [N.plans]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    const ids = await V.p.ev('avStep.list().map((t) => t.id)');
    const i = ids.indexOf(N.cancel), next = ids[(i + 1) % 3], prev = ids[(i + 2) % 3];
    // from the note before: faq.html's, and at once the one after, on index.html
    await V.p.ev(`tlOpen(${J(prev)}, false); void 0`);
    await V.p.ev('(avStep(1), avStep(1), true)');
    assert.notEqual(await V.p.ev('TL.open'), next, 'not landed on the page being left');
    await V.soon(`TL.open === ${J(next)} && TS.ready && TS.path === 'index.html'`, 'the last step landed on its own page');
    await new Promise((r) => setTimeout(r, 600));
    assert.deepEqual(await V.p.ev('[TL.open, TS.path]'), [next, 'index.html'], 'the frame stays under its card');
    // under way to faq.html, the owner opens another note
    await V.p.ev(`(tlOpen(${J(prev)}, false), avStep(1), tlOpen(${J(next)}, false), true)`);
    await V.soon(`TS.ready && TS.path === 'faq.html'`, 'the frame came');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await V.p.ev('TL.open'), next, "the owner's own card kept");
  });
  await sub('A8c: a step under way is dropped by a new note, pin mode, or words in the card', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    // a new note with no card open: the draft alone says so
    await V.p.ev(`(avStep.sent = null, tlClose(), avStep.want = { id: ${J(N.cancel)}, av: AV, open: null, draft: null }, tlStart({ subject: tsSubject(null, 700, 500), title: 'x', x: 700, y: 500 }), document.activeElement?.blur?.(), avStep.land('late'), true)`);
    assert.deepEqual(await V.p.ev('[TL.open, !!TL.draft, avStep.want]'), [null, true, null], 'dropped by a draft alone');
    await V.p.ev('(tlClose(), true)');
    for (const [what, act, undo] of [
      ['a new note', `tlStart({ subject: tsSubject(null, 700, 500), title: 'x', x: 700, y: 500 })`, 'tlClose()'],
      ['pin mode', 'tlPinMode(true)', 'tlPinMode(false)'],
      ['words in the card', `document.getElementById('tl-c-text').focus()`, 'document.activeElement.blur()'],
      ['the picture', `document.getElementById('av-stage').insertAdjacentHTML('beforeend', '<div id="av-shot"></div>')`, `document.getElementById('av-shot')?.remove()`],
    ]) {
      await V.p.ev(`(avStep.sent = null, avStep.want = null, tlOpen(${J(N.trial)}, false), document.activeElement?.blur?.(), true)`);
      await V.soon(`TL.open === ${J(N.trial)} && !document.getElementById('tl-card').hidden`, `setup: the card (${what})`);
      await V.p.ev(`(avStep.want = { id: ${J(N.cancel)}, av: AV, open: TL.open, draft: TL.draft }, ${act}, avStep.land('late'), true)`);
      assert.equal(await V.p.ev(`TL.open === ${J(N.cancel)}`), false, `dropped by ${what}`);
      assert.equal(await V.p.ev('avStep.want'), null, `nothing left of it (${what})`);
      await V.p.ev(`(${undo}, true)`);
    }
    // and not dropped with none of them
    await V.p.ev(`(avStep.sent = null, tlOpen(${J(N.trial)}, false), document.activeElement?.blur?.(), avStep.want = { id: ${J(N.cancel)}, av: AV, open: TL.open, draft: TL.draft }, avStep.land('late'), true)`);
    await V.soon(`TL.open === ${J(N.cancel)}`, 'the late landing opens its card');
  });
  await sub('A8d: a page that is slow or changes its own view is loaded once; nothing of the step outlives its card', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '#own') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    // a lens that says nothing for the while: the step goes late
    await V.p.ev(`(window.__sets = 0, new MutationObserver((l) => { window.__sets += l.length; }).observe(tsFrame(), { attributes: true, attributeFilter: ['src'] }), tlOpen(${J(N.trial)}, false), avStep(1), TS.ready = false, true)`);
    await V.p.ev(`(avStep.land('late'), true)`);
    await V.soon(`TL.open === ${J(N.cancel)}`, 'late: its card');
    await V.p.ev(`(avStep.land('late'), avStep.land('late'), true)`);
    assert.deepEqual(await V.p.ev('[window.__sets, avStep.want]'), [1, null], 'sent once, the step over');
    // the owner opens another: next steps from it
    await V.soon(`TS.ready && TS.path === 'faq.html'`, 'the page came');
    await V.p.ev(`(tlOpen(${J(N.trial)}, false), avStep(1), true)`);
    await V.soon(`TL.open === ${J(N.cancel)}`, 'the next step goes from the open card');
    assert.equal(await V.p.ev('window.__sets'), 1, 'no load: it is on that page');
    // the owner opens another card while a step is under way: the next goes from that card, at once
    await V.p.ev(`(avStep.sent = null, avStep.want = { id: ${J(N.cancel)}, av: AV, open: ${J(N.cancel)}, draft: TL.draft }, TL.open = ${J(N.trial)}, true)`);
    assert.equal(await V.p.ev(`(() => { let to = null; const was = avStep.to; avStep.to = (t) => { to = t.id; }; avStep(1); avStep.to = was; return to; })()`), N.cancel, 'from the open card, not the step');
  });
  await sub('A8e: late never sends again; a late page is scrolled to when it comes; a forgotten move holds nothing', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    const cancel = `TL.threads.find((t) => t.id === ${J(N.cancel)})`;
    // sent, and the stage is ready elsewhere (a link the owner followed): late opens the card and sends nothing
    await V.p.ev(`(window.__sets = 0, new MutationObserver((l) => { window.__sets += l.length; }).observe(tsFrame(), { attributes: true, attributeFilter: ['src'] }), tlOpen(${J(N.trial)}, false), document.activeElement?.blur?.(), avStep.sent = { av: AV, file: 'faq.html', vh: '', load: true, until: Date.now() - 1 }, avStep.want = { id: ${J(N.cancel)}, av: AV, open: TL.open, draft: TL.draft }, window.__k = window.__tsPosts.length, avStep.land('late'), window.__left = avStep.want, true)`);
    await V.p.ev(FRAMES);
    assert.deepEqual(await V.p.ev(`[window.__sets, TL.open, avStep.sent?.scroll, window.__left]`), [0, N.cancel, N.cancel, null], 'nothing sent again, the step over');
    // the page comes: scrolled to
    await V.p.ev(`(TS.path = 'faq.html', avStep.land('ready'), true)`);
    assert.equal(await V.p.ev(`window.__tsPosts.slice(window.__k).filter((m) => m.type === 'scroll-to' && m.anchor.selector === '#q-cancel').length`), 1, 'scrolled when it came');
    // a move that never said so, and a note on the page that is there: landed at once, no load
    await V.p.ev(`(TS.path = 'index.html', TS.hash = '', TS.ready = true, tlOpen(${J(N.cancel)}, false), document.activeElement?.blur?.(), window.__sets = 0, avStep.sent = { av: AV, file: 'x.html', vh: '', load: true, until: Date.now() - 1 }, avStep.to(TL.threads.find((t) => t.id === ${J(N.trial)})), true)`);
    await V.p.ev(FRAMES);
    assert.deepEqual(await V.p.ev('[window.__sets, TL.open, avStep.sent]'), [0, N.trial, null], 'a forgotten move holds nothing');
    // a page not ready that is this file already is never loaded again
    await V.p.ev(`(avStep.sent = null, avStep.want = null, TS.ready = false, tsFrame().setAttribute('src', artSrc(AV.slug, AV.at)), true)`);
    await V.p.ev(FRAMES);
    await V.p.ev(`(window.__sets = 0, tlOpen(${J(N.cancel)}, false), document.activeElement?.blur?.(), avStep.want = { id: ${J(N.trial)}, av: AV, open: TL.open, draft: TL.draft }, TS.ready = false, avStep.land('late'), true)`);
    await V.p.ev(FRAMES);
    assert.equal(await V.p.ev('window.__sets'), 0, 'the plain address is index.html');
    // Show me's own load is on its way from the start
    assert.equal(await V.p.ev(`(avStep.sent = null, avStep.to(${cancel}, { opening: true }), avStep.sent?.file)`), 'faq.html', "Show me's page is on its way");
  });
  await sub('A6b: where a note is: a path with no view and no frame, or a bare #, says nothing of the view', async () => {
    const V = await tabOf({});
    const vh = (t) => V.p.ev(`avStep.where(${J(t)}).vh`);
    assert.equal(await vh({ subject: { path: 'index.html', point: { x: 1, y: 1 } } }), null, 'an old point note');
    assert.equal(await vh({ subject: { path: 'index.html#', point: { x: 1, y: 1 } } }), null, 'a bare #');
    assert.equal(await vh({ subject: { path: 'index.html', point: { x: 1, y: 1 } }, frame: { hash: '' } }), '', 'a framed one with no view');
    assert.equal(await vh({ subject: { path: 'index.html#a', point: { x: 1, y: 1 } } }), '#a', "its path's");
  });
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
  await sub('A14: Show me from the Threads panel opens the source, the note\'s own file first, its card open', async () => {
    // each lands on its p (kit-273) over #library with the panel open, the page in it when it isn't index.html
    const cases = [
      [N.trial, { at: 'plan-pricing', slug: 'pricing' }, '#library?th=open&p=artifact%2Fwt%2Fplan-pricing%2Fpricing', 'index.html', 'Draft · live in plan-pricing'],
      [N.cancel, { at: 'kit-9-x', slug: 'pricing' }, '#library?th=open&p=artifact%2Fwt%2Fkit-9-x%2Fpricing%3Fpath%3Dfaq.html', 'faq.html', 'Draft · live in kit-9-x'],
      [N.plans, { at: 'chore-artifact-pricing', slug: 'pricing' }, '#library?th=open&p=artifact%2Fwt%2Fchore-artifact-pricing%2Fpricing', 'index.html', 'Draft · live in chore-artifact-pricing'],
      [N.onMain, { at: 'main', slug: 'pricing' }, '#library?th=open&p=artifact%2Fmain%2Fpricing', 'index.html', 'Landed on main'],
    ];
    for (const [id, source, head, file, where] of cases) {
      const V = await tabOf({ [id]: withFrame(ROW.C12({ source }), '') }, '#library?th=open');
      await V.soon(`!!document.querySelector('[data-tl-show="${id}"]')`, `the row of ${file} has Show me`);
      const len = await V.p.ev('history.length');
      await V.p.click(`[data-tl-show="${id}"]`);
      await V.soon(`location.hash === ${J(head)} && ${VIEWER_UP} && TS.ready`, `Show me lands on ${head}`);
      assert.equal(await V.p.ev(`window.__loads.filter((l) => l.id === 'av-frame' && l.src).length`), 1, 'one load');
      assert.ok((await V.p.ev(`window.__loads.filter((l) => l.id === 'av-frame' && l.src)[0].src`)).endsWith(`/pricing/${file}`), `the first load is ${file}`);
      assert.equal(await V.p.ev('history.length'), len + 1, 'one entry');
      await V.soon(`TL.open === ${J(id)}`, 'its card open');
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await V.p.ev(`window.__loads.filter((l) => l.id === 'av-frame' && l.src).length`), 1, 'still one load');
      assert.ok((await V.p.ev(text('#av-where'))).startsWith(where), `the version pill names ${where}`);
    }
    const V = await tabOf({ [N.annual]: withFrame(ROW.C12(), '#annual') }, '#library?th=open');
    await V.p.click(`[data-tl-show="${N.annual}"]`);
    await V.soon(`${VIEWER_UP} && TS.ready && TS.hash === '#annual'`, 'a frame.hash #annual note lands on #annual');
    const W = await tabOf({ [N.trial]: withFrame(ROW.C12({ source: null }), '') }, '#library?th=open');
    await W.p.click(`[data-tl-show="${N.trial}"]`);
    await W.soon(`location.hash === '#library?th=open&p=artifact%2Fmain%2Fpricing' && ${VIEWER_UP} && TS.ready`, 'source null: main');
    assert.ok(await W.settle(`/Showing main: the version with the change is gone\\./.test(${text('#tl-card')})`, 4000), 'the card says so');
    await W.p.ev(`(tlClose(), tlOpen(${J(N.trial)}, false), true)`);
    await W.p.ev(FRAMES);
    assert.doesNotMatch(await W.p.ev(text('#tl-card')), /Showing main/, 'opened again, it does not');
    // the panel's thread route open on another thread: Show me still lands its card
    const X = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') , [N.plans]: withFrame(ROW.C12(), '') }, '#library?th=open');
    await X.soon(`!!document.querySelector('[data-tl-show="${N.trial}"]')`, 'the rows');
    // (the head's thread is put back by the route as it ends: no move of the owner's)
    await X.p.ev(`(thGo({ th: 'open', t: ${J(N.plans)} }), true)`);
    await X.soon(`TH.t === ${J(N.plans)} && TL.open === ${J(N.plans)}`, 'setup: the head names a thread');
    await X.p.ev(`(tlOpen(${J(N.trial)}, false), avShowMe(${J(N.trial)}), true)`);
    await X.soon(`TL.open === ${J(N.trial)} && TS.ready && TS.at === 'plan-pricing'`, "another card open: Show me's own card lands");
  });

  // kit-1388: the card beside its pin, where the lens says the note's element is. Until that answer the card stands in the
  // dock, then moves: a press aimed at it there lands on nothing.
  const beside = (V, id) => V.soon(`(() => { const t = TL.threads.find((x) => x.id === ${J(id)}); return !!TS.rects.get(TS.keyOf.get(tKey(t.subject)))?.rect && !document.getElementById('tl-card').matches('.in-dock, .sheet'); })()`, 'setup: the card beside its pin');
  await sub('A15: the picture: a 160px thumbnail from /api/shot/, its caption, full size with Light and Dark', async () => {
    plant(N.trial, V_C11.shot.stamp, ['light', 'dark']);
    const V = await tabOf({ [N.trial]: ROW.C12({ shot: SHOT({ dirty: true, dark: true, sum: V_C11.shot.sum }) }) });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await beside(V, N.trial);
    await has(V, '#tl-card .tl-shot img', 'the thumbnail');
    const img = await V.p.ev(`(() => { const i = document.querySelector('#tl-card .tl-shot img'); return { w: i.getBoundingClientRect().width, src: i.getAttribute('src'), n: i.naturalWidth }; })()`);
    assert.deepEqual([img.w, img.src], [160, `/api/shot/${N.trial}/${V_C11.shot.stamp}-light.png`], 'width and URL');
    assert.equal(await V.p.ev(text('#tl-card .tl-shot-cap')), "From plan-pricing's draft · 3f7c2a9 + uncommitted changes · 1400px wide", 'the caption');
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'the full-size view');
    assert.ok((await V.p.ev(`document.querySelector('#av-shot img').getAttribute('src')`)).endsWith('-light.png'), 'light first');
    await V.p.click('#av-shot [data-shot="dark"]');
    assert.ok((await V.p.ev(`document.querySelector('#av-shot img').getAttribute('src')`)).endsWith('-dark.png'), 'Dark');
    await V.p.key('Escape');
    assert.ok(await V.settle(`!${shown('#av-shot')} && !document.getElementById('tl-card').hidden`, 3000), 'Escape closes the picture, the card stays');
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'the full-size view again');
    await V.frameEscape();
    assert.ok(await V.settle(`!${shown('#av-shot')} && !document.getElementById('tl-card').hidden && ${VIEWER_UP}`, 3000), "the frame's Escape closes the picture only");
    // X; a press outside (the stage's corner); neither closes the card
    for (const how of ['x', 'outside']) {
      await V.p.click('#tl-card .tl-shot');
      await has(V, '#av-shot', `the view (${how})`);
      if (how === 'x') await V.p.click('#av-shot [data-shot-close]');
      else { const at = await V.p.ev(`(() => { const r = document.getElementById('av-shot').getBoundingClientRect(); return { x: r.left + 5, y: r.bottom - 5 }; })()`); await V.p.clickAt(at.x, at.y); }
      assert.ok(await V.settle(`!document.getElementById('av-shot') && !document.getElementById('tl-card').hidden && ${VIEWER_UP}`, 3000), `${how} closes the picture only`);
    }
    // the viewer closed under the picture: nothing of it is left to take a key
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'the view, then Back');
    await V.p.ev('history.back(); void 0');
    await V.soon(CLOSED, 'Back closed the viewer');
    assert.ok(await V.settle(`!document.getElementById('av-shot')`, 3000), 'the picture went with it');
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await beside(V, N.trial);
    await V.rows({ [N.trial]: ROW.C12({ shot: SHOT({ src: 'main' }) }) });
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'a picture with no dark one');
    assert.equal(await V.p.ev(`document.querySelectorAll('#av-shot [data-shot]').length`), 0, 'no switch');
    await V.p.key('Escape');
    assert.ok(await V.settle(`${text('#tl-card .tl-shot-cap')} === 'From main · 3f7c2a9 · 1400px wide'`, 3000), 'From main');
  });

  await sub('A16: the picture\'s words: gone, hidden, changed, no-change, none, a missing file; the row\'s thumbnail', async () => {
    const words = {
      gone: 'The noted element is gone; this is where it was.',
      hidden: 'The noted element is on the page but hidden on this view; this is where it was.',
      changed: 'Its text has changed since the note.',
    };
    plant(N.trial, V_C11.shot.stamp);
    const V = await tabOf({ [N.trial]: ROW.C12({ shot: SHOT({ anchor: 'gone' }) }) });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    assert.match(await V.p.ev(text('#tl-card')), new RegExp(words.gone.replace(/[.;]/g, '\\$&')), 'gone');
    for (const [a, w] of Object.entries(words).slice(1)) {
      await V.rows({ [N.trial]: ROW.C12({ shot: SHOT({ anchor: a }) }) });
      assert.ok(await V.settle(`${text('#tl-card')}.includes(${J(w)})`, 3000), a);
    }
    await V.rows({ [N.trial]: ROW.C17() });
    assert.ok(await V.settle(`${text('#tl-card')}.includes('Nothing to picture: proposed with no change')`, 3000), 'noshot');
    await V.rows({ [N.trial]: ROW.C12({ shot: null }) });
    assert.ok(await V.settle(`${text('#tl-card')}.includes('No picture (marked before pictures)')`, 3000), 'no picture');
    await V.rows({ [N.trial]: ROW.C12({ shot: SHOT({ stamp: '20261120-100900000' }) }) });
    assert.ok(await V.settle(`${text('#tl-card')}.includes('Picture not on this machine') && ${text('#tl-card')}.includes('The mark stands; Show me still opens the spot.')`, 4000), 'a missing file');
    assert.equal(await V.p.ev(`document.querySelectorAll('#tl-card img').length`), 0, 'no broken image left');
    const W = await tabOf({ [N.trial]: ROW.C12() }, '#library?th=open');
    assert.ok(await W.settle(`!!document.querySelector('[data-tl-show="${N.trial}"]')?.closest('li')?.querySelector('.th-shot img')`, 4000), "the row's thumbnail beside its Show me");
  });

  await sub('A17: a withdrawn mark shows its reason', async () => {
    const V = await tabOf({ [N.trial]: ROW.C13() });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    assert.ok(await V.settle(`${text('#tl-card')}.includes('The supervisor withdrew a mark: The mark no longer matches the page.')`, 3000), 'the reason');
  });

  await sub('A18: a new note posts frame {w, h, hash}: the frame element\'s own size, clamped', async () => {
    const frameOf = async (V) => {
      // a note on empty page, where no note is yet (a Shift+click there starts one by tlStart)
      await V.p.ev(`(TS.viewport = { w: 999, h: 999 }, tlStart({ subject: tsSubject(null, 700, 500), title: 'Empty page', x: 700, y: 500 }), true)`);
      await V.p.ev(`(window.__replies['thread-new'] = { body: { ok: true, out: 't-20261120-100000000-owner\\n' } }, true)`);
      await V.soon(`!!document.getElementById('tl-c-text')`, 'setup: the composer');
      await V.p.ev(`(document.getElementById('tl-c-text').value = 'Make it primary', document.getElementById('tl-c-text').dispatchEvent(new Event('input', { bubbles: true })), true)`);
      await V.p.ev('tlSend(); void 0');
      await V.soon(`window.__posts.some((x) => x.action === 'thread-new')`, 'setup: the note posted');
      return V.p.ev(`window.__posts.filter((x) => x.action === 'thread-new').pop().body.frame ?? null`);
    };
    const V = await tabOf({}, '#library', { width: 1280, height: 800 });
    await openAt(V, AV_MAIN, 'main');
    const want = await V.p.ev(`({ w: tsFrame().clientWidth, h: tsFrame().clientHeight, hash: TS.hash })`);
    assert.deepEqual(await frameOf(V), want, "the frame element's own size and TS.hash");
    const W = await tabOf({}, '#library', { width: 320, height: 800 });
    await openAt(W, AV_MAIN, 'main');
    assert.equal((await frameOf(W))?.w, 320, '304 wide posts 320');
    const X = await tabOf({}, '#library', { width: 4100, height: 900 });
    await openAt(X, AV_MAIN, 'main');
    assert.equal((await frameOf(X))?.w, 3840, '4000 posts 3840');
    // a window whose frame is under 240 tall (the bar and the margins take the rest)
    const Y = await tabOf({}, '#library', { width: 1280, height: 300 });
    await openAt(Y, AV_MAIN, 'main');
    assert.ok(await Y.p.ev('tsFrame().clientHeight < 240'), 'setup: the frame under 240 tall');
    assert.equal((await frameOf(Y))?.h, 240, 'under 240 tall posts 240');
  });

  await sub('A19: pins show a ring when handed and a check to check; the row says to check and counts as ready', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C1(), ''), [N.plans]: withFrame(ROW.C12(), '') }, '#library?th=open');
    await openAt(V, AV_WT, 'plan-pricing');
    await V.soon(`!!document.querySelector('#av-pins [data-tl-pin="${N.trial}"]') && !!document.querySelector('#av-pins [data-tl-pin="${N.plans}"]')`, 'setup: both pins');
    assert.deepEqual(await V.p.ev(`[document.querySelector('#av-pins [data-tl-pin="${N.trial}"]').classList.contains('handed'), document.querySelector('#av-pins [data-tl-pin="${N.plans}"]').classList.contains('check')]`), [true, true], 'ring and check');
    const look = await V.p.ev(`(() => { const p = (id) => document.querySelector('#av-pins [data-tl-pin="' + id + '"]'), h = getComputedStyle(p(${J(N.trial)})); return [h.backgroundColor, h.borderTopStyle, h.borderTopWidth, getComputedStyle(p(${J(N.plans)}), '::after').content]; })()`);
    assert.deepEqual(look.slice(0, 3), ['rgba(0, 0, 0, 0)', 'solid', '2px'], 'handed: a hollow ring');
    assert.match(look[3], /[^\s"]/, 'check: a mark');
    assert.deepEqual(await V.p.ev(`tButton(tCounts(TL.threads)).cls`), 'ok', 'the button counts it ready');
    assert.equal(await V.p.ev(`!!document.querySelector('[data-tl-open="${N.plans}"] .th-st.ok.icon-check') && document.querySelector('[data-tl-open="${N.plans}"]').closest('li').querySelector('.badge')?.textContent === 'to check'`), true, 'the green mark and the badge');
    assert.equal(await V.p.ev(`tState(TL.threads.find((t) => t.id === ${J(N.plans)}))`), 'ready', 'to check counts as ready');
    assert.match(await V.p.ev(`document.querySelector('[data-tl-open="${N.plans}"]')?.closest('li')?.textContent ?? ''`), /to check/, 'the row says to check');
  });

  await sub('A20: Hand over, With and the stepper are 20px pills between the version pill and Reload', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20(), [N.plans]: ROW.C1() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-handover', 'Hand over');
    const g = await V.p.ev(`(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { h: [r('av-handover').height, r('av-with').height, r('av-next').height], ver: r('av-ver').right, reload: r('av-reload').left, left: Math.min(r('av-handover').left, r('av-step').left), right: Math.max(r('av-handover').right, r('av-with').right, r('av-step').right) }; })()`);
    assert.deepEqual(g.h, [20, 20, 20], '20px');
    assert.deepEqual(await V.p.ev(`['av-prev', 'av-step', 'av-filter'].map((id) => document.getElementById(id).getBoundingClientRect().height)`), [20, 20, 20], '20px, the stepper');
    assert.ok(g.left >= g.ver && g.right <= g.reload, `between the version pill and Reload (${J(g)})`);
  });

  await sub('A21: at 1440x900 the card\'s running text is at most 560px; the bar and the rest uncapped', async () => {
    const V = await tabOf({ [N.trial]: ROW.C12(), [N.hiddenQ]: ROW.C13() }, '#library', { width: 1440, height: 900 });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await has(V, '#tl-card .tl-addr .tx', 'the note');
    const mw = (sel) => `getComputedStyle(document.querySelector(${J(sel)})).maxWidth`;
    assert.deepEqual(await V.p.ev(`[${mw('#tl-card .tl-addr .tx')}, ${mw('#tl-card .tl-turn .tl-text')}]`), ['560px', '560px'], 'the note and the turns');
    // (the withdrawn mark's card, opened by a step onto a note this view doesn't show)
    await V.p.ev(`tlOpen(${J(N.hiddenQ)}, false); void 0`);
    await has(V, '#tl-card .tl-wd .tx', 'the withdrawn mark');
    await V.p.ev(`document.querySelector('#tl-c-note').firstElementChild.insertAdjacentHTML('beforeend', '<div class="tl-nview">x</div><span class="badge">x</span>'); void 0`);
    assert.deepEqual(await V.p.ev(`[${mw('#tl-card .tl-wd .tx')}, ${mw('#tl-card .tl-nview')}]`), ['560px', '560px'], 'the withdrawn mark and the view line');
    assert.deepEqual(await V.p.ev(`['#av-step', '#av-next', '#tl-card .badge', '.tl-pin'].map((q) => getComputedStyle(document.querySelector(q)).maxWidth)`), ['none', 'none', 'none', 'none'], 'the controls uncapped');
    assert.deepEqual(await V.p.ev(`[${mw('#av-notes')}, ${mw('#av-handover')}, ${mw('#tl-c-title')}, ${mw('#artifact-view')}]`), ['none', 'none', 'none', 'none'], 'the bar and the viewer uncapped');
  });
});
