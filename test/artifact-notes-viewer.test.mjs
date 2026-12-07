// kit-145: the viewer's Hand over, the note stepper, to-check cards, the picture and Show me. The
// viewer reads kit-143's note fields from /api/threads and draws them; it computes no state and no
// version of its own. Checked in headless Chrome on the kit-141 harness
// (fixtures/artifact-viewer/harness.mjs) with an artifact of this file's own, `pricing`, written by the
// test (on main and in three worktrees); /api/threads and the two new actions stubbed in the page from
// kit-143's fixture rows (the view block of test/fixtures/artifact-notes/<case>/expected.json: what
// /api/threads gives once kit-144 folds the marks); the pictures planted where kit-147's /api/shot/ route
// reads them. The lens's arrow keys are checked in vm. Skipped where Chrome can't be driven, as the kit's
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

const SRC = fs.readFileSync(path.join(kit, 'scripts/devteam.mjs'), 'utf8');
const LENS = /const ARTIFACT_LENS = String\.raw`([^`]*)`;/.exec(SRC)[1];
const ANCESTOR = 'http://127.0.0.1:4321';

// --- the lens in vm (kit-142's stand-in page, cut to what the keys need) -----------------------------
function lens() {
  const listeners = {};
  const posted = [];
  const timers = [];
  const parent = { postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))) };
  const location = { pathname: '/artifact/main/pricing/index.html', hash: '', ancestorOrigins: [ANCESTOR] };
  const body = { nodeType: 1, localName: 'body' };
  const doc = { title: 'A mock', documentElement: {}, body, activeElement: body, elementFromPoint: () => null, querySelectorAll: () => [], querySelector: () => null, getElementsByTagName: () => [], getElementById: () => null };
  const win = {
    document: doc, parent, location, innerWidth: 800, innerHeight: 600,
    history: { pushState() {}, replaceState() {} },
    addEventListener: (type, f) => { (listeners[type] ??= []).push(f); },
    setInterval: () => 0, setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout: () => {}, requestAnimationFrame: () => 0,
    getComputedStyle: () => ({ visibility: 'visible', overflowX: '', overflowY: '' }),
    MutationObserver: class { observe() {} }, TextEncoder, CSS: { escape: (s) => s },
  };
  win.window = win;
  vm.runInNewContext(LENS, win);
  // one event through every listener (capture and bubble alike, in the order they were added); the event
  // is returned, so a test can mark it taken (as a page's own handler would) before the timers run
  const fire = (type, ev = {}) => { const e = { type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...ev }; for (const f of listeners[type] ?? []) f(e); return e; };
  const run = () => { for (const f of timers.splice(0)) f(); };
  const hear = (m) => fire('message', { data: { lens: 1, ...m }, source: parent, isTrusted: true, origin: ANCESTOR });
  const keys = () => posted.filter((m) => m.type === 'key');
  return { doc, body, fire, hear, keys, run };
}

test('A7b: the lens tells ArrowLeft and ArrowRight with nothing of the page focused, once the page has not taken the key', () => {
  const L = lens();
  const press = (key, { focus = L.body, taken = false } = {}) => { L.doc.activeElement = focus; const e = L.fire('keydown', { key, shiftKey: false, target: focus ?? L.body }); if (taken) e.preventDefault(); L.run(); };
  press('ArrowRight');
  assert.equal(L.keys().length, 0, 'nothing before hello');
  L.hear({ type: 'hello' });
  press('ArrowRight');
  assert.deepEqual(L.keys().map((m) => [m.key, m.shift]), [['ArrowRight', false]], 'the lens tells ArrowRight after hello');
  press('ArrowLeft', { focus: null });
  for (const focus of [{ nodeType: 1, localName: 'input', type: 'text' }, { nodeType: 1, localName: 'input', type: 'radio' }, { nodeType: 1, localName: 'select' }, { nodeType: 1, localName: 'button' }]) press('ArrowRight', { focus });
  press('ArrowRight', { taken: true });
  assert.deepEqual(L.keys().map((m) => m.key), ['ArrowRight', 'ArrowLeft'], 'one more for ArrowLeft; none with a control of the page focused or for a key the page took');
});

test('A7b: tLensMessage keeps the arrows and maps any other key as today', () => {
  const src = /\nfunction tLensMessage\(e, frameWin, minted\) \{[\s\S]*?\n\}\n/.exec(HTML)[0];
  const ctx = { T_LENS_SAYS: ['ready', 'route', 'hit-reply', 'rects', 'key', 'errors', 'nav'], T_UNSAFE: /[\u0000-\u001f\u202a-\u202e]/g, tCut: (s) => s, tUncap: (s) => s, tLine: (s) => s, tBox: () => null, tAnchor: () => null, T_CAPS: { path: 300, route: 300 }, T_ERRORS: 5, T_ERROR_MAX: 300 };
  vm.runInNewContext(`${src}; this.f = tLensMessage;`, ctx);
  const w = {};
  const of = (key) => ctx.f({ source: w, data: { lens: 1, type: 'key', key, shift: false } }, w, new Set())?.key;
  assert.deepEqual([of('ArrowRight'), of('ArrowLeft')], ['ArrowRight', 'ArrowLeft'], 'the arrows pass');
  assert.deepEqual([of('Escape'), of('Shift'), of('Enter')], ['Escape', 'Shift', 'Shift'], 'any other key as today');
});

// kit-860: a note whose session's worktree is gone is with the supervisor (with differs from handed.to): open to Hand over again
test('G4a: tNoteState reads a gone session\'s note as open, and any other handed note as with', () => {
  const src = /function tNoteState\(t\) \{[\s\S]*?\n\}/.exec(HTML)[0];
  const tNoteState = vm.runInNewContext(`(${src})`);
  const at = '2026-11-20T10:01:00.000Z';
  assert.equal(tNoteState({ status: 'open', handed: { to: 'plan-gone', at }, with: 'supervisor', waiting: 'supervisor' }), 'open');
  assert.equal(tNoteState({ status: 'open', handed: { to: 'plan-pricing', at }, with: 'plan-pricing', waiting: 'session' }), 'with');
  assert.equal(tNoteState({ status: 'open', handed: { to: 'supervisor', at }, with: 'supervisor', waiting: 'supervisor' }), 'with');
  assert.equal(tNoteState({ status: 'open', handed: null }), 'open');
});

test('A21: --av-measure in css-viewer; no ch width in css-viewer or css-threads', () => {
  const part = (n) => new RegExp(`/\\* ${n} start \\*/([\\s\\S]*?)/\\* ${n} end \\*/`).exec(HTML)?.[1] ?? '';
  assert.match(part('css-viewer'), /--av-measure:\s*calc\(\(var\(--page-max, 1200px\) - 2 \* var\(--page-pad, 32px\) - 11 \* var\(--gap, 16px\)\) \/ 2 \+ 5 \* var\(--gap, 16px\)\)/, '--av-measure defined in css-viewer');
  for (const n of ['css-viewer', 'css-threads']) assert.doesNotMatch(part(n), /\b\d+(\.\d+)?ch\b/, `no ch width in ${n}`);
});

// --- the viewer, in Chrome ---------------------------------------------------------------------------
test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 1 of 2: A1-A10)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const X = await notes(t, 'artifact-notes-viewer');
  const { sub } = X;
  const { N, AV_WT, plant, openAt, shown, text, has, tabOf, cardOf, holdPoll, ARMED, at, press, settled, spot, AV_MAIN, AV_WT_P } = X;
  await sub('A1: Hand over (N) counts the open notes and is absent at 0', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20(), [N.plans]: ROW.C20(), [N.annual]: ROW.C1() });
    // the legacy head (kit-273): the old head assigned in the running page lands on its p over #library, in place
    const n0 = await V.p.ev('history.length');
    await openAt(V, AV_WT, 'plan-pricing');
    assert.deepEqual(await V.p.ev('[location.hash, history.length]'), [AV_WT_P, n0 + 1], `the old head ${AV_WT} lands on #library?p=, one entry (the assignment's own), none from the rewrite`);
    await has(V, '#av-handover', 'two open, one handed');
    assert.equal(await V.p.ev(text('#av-handover')), 'Hand over (2)', 'the pill counts the open notes only');
    await V.rows({ [N.trial]: ROW.C1(), [N.plans]: ROW.C1(), [N.annual]: ROW.C1() });
    assert.ok(await V.settle(`!${shown('#av-handover')}`, 4000), 'with none open the pill is hidden');
  });

  await sub('A2: pressing Hand over posts artifact-handoff {slug, at} once, and the bar says With plan-pricing', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20(), [N.plans]: ROW.C20() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-handover', 'the pill');
    await V.p.ev(`(window.__replies['artifact-handoff'] = { body: { to: 'plan-pricing', typed: true, count: 2 }, wait: 1500 }, true)`);
    await V.p.click('#av-handover');
    await V.p.ev(`(addEventListener('click', (e) => { if (e.target.id === 'av-handover') window.__again = true; }, true), 0)`);
    // (a click with no pointer, so the in-flight guard is what stops it, not the press rule)
    await V.p.ev(`(document.getElementById('av-handover').click(), true)`);
    assert.equal(await V.p.ev('window.__again === true'), true, 'setup: the second press reached the pill');
    await V.soon(`window.__posts.some((x) => x.action === 'artifact-handoff')`, 'the press posted');
    assert.ok(await V.settle(`${text('#av-with')} === 'With plan-pricing'`, 4000), 'the first answer');
    assert.equal(await V.p.ev(`document.getElementById('av-with').title`), 'With plan-pricing', 'its whole words in its title, where the bar cuts them');
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action === 'artifact-handoff')`), [{ action: 'artifact-handoff', body: { slug: 'pricing', at: 'plan-pricing' } }], 'one post, {slug, at}');
    assert.ok(await V.settle(`${text('#av-with')} === 'With plan-pricing' && !${shown('#av-handover')}`, 4000), `the bar says With plan-pricing (it says ${J(await V.p.ev(text('#av-with')))})`);
    await V.rows({ [N.trial]: ROW.C20(), [N.plans]: ROW.C1() });
    await V.p.ev(`(window.__replies['artifact-handoff'] = { body: { to: 'plan-pricing', typed: false, count: 0 } }, true)`);
    await V.p.click('#av-handover');
    assert.ok(await V.settle(`${text('#av-with')} === 'Nothing to hand over'`, 4000), 'count 0: Nothing to hand over');
    await V.rows({ [N.trial]: ROW.C20(), [N.plans]: ROW.C1() });
    await V.p.ev(`(window.__replies['artifact-handoff'] = { status: 400, body: { error: 'x' } }, true)`);
    await V.p.click('#av-handover');
    assert.ok(await V.settle(`${text('#e-avn')} === 'Not saved: x'`, 4000), 'a refusal shows Not saved');
    assert.equal(await V.p.ev(`document.getElementById('e-avn').title`), 'Not saved: x', 'a refusal whole in its title');
    // a refusal that comes once another version is shown is not said there
    await V.rows({ [N.trial]: ROW.C20(), [N.onMain]: ROW.C20() });
    await V.p.ev(`(window.__replies['artifact-handoff'] = { status: 400, body: { error: 'late' }, wait: 800 }, true)`);
    await V.p.click('#av-handover');
    await V.p.ev(`showArtifact('pricing', 'main', { picked: true }); void 0`);
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(await V.p.ev(`window.__posts.filter((x) => x.action === 'artifact-handoff').length`), 4, 'setup: it was posted');
    assert.deepEqual(await V.p.ev(`[AV.at, ${text('#e-avn')}]`), ['main', ''], "another version's refusal");
  });

  await sub('G4b: a gone session\'s note counts in Hand over (N), and a press no pane took says where it waits', async () => {
    const V = await tabOf({ [N.trial]: { ...ROW.C1(), with: 'supervisor', waiting: 'supervisor' }, [N.plans]: ROW.C1() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-handover', 'the gone one is open again');
    assert.equal(await V.p.ev(text('#av-handover')), 'Hand over (1)', 'only the gone session\'s note');
    // its card (kit-148's tCardState): open again, so Hand over again; never With the gone session
    // (at a place the Library doesn't list, as a gone session's isn't: Hand over goes to the supervisor)
    assert.equal(await V.p.ev(`(() => { const t = TL.threads.find((x) => x.id === ${J(N.trial)}); return tCardState({ ...t, subject: { ...t.subject, at: 'plan-went' } }, Date.now()); })()`), 'Not handed over yet. Hand over sends it to the supervisor.', "the gone session's card says to hand it over again");
    const gone = { ...ROW.C1(), with: 'supervisor', waiting: 'supervisor' };
    // each press on a note of its own: the one just pressed is believed handed for 10 s
    for (const [to, words, rows, nobody = false] of [['plan-pricing', 'Not typed: plan-pricing has no pane. It waits in its messages until plan-pricing or the supervisor reads it.', { [N.trial]: gone, [N.plans]: ROW.C1() }], ['supervisor', 'Not typed: the supervisor has no pane. It waits in its messages until it reads them.', { [N.trial]: ROW.C1(), [N.plans]: gone }], ['plan-pricing', 'Not typed: neither plan-pricing nor the supervisor has a pane. It waits in their messages until one of them is back.', { [N.trial]: ROW.C1(), [N.plans]: ROW.C1(), [N.annual]: gone }, true]]) {
      await V.rows(rows);
      assert.ok(await V.settle(`${shown('#av-handover')} && ${text('#av-handover')} === 'Hand over (1)' && !AV.notesBusy`, 4000), `${to}: setup: one note to press`);
      await V.p.ev(`(avNotes.say(''), window.__replies['artifact-handoff'] = { body: { to: ${J(to)}, typed: false, count: 1, nobody: ${nobody} } }, true)`);
      const posts = await V.p.ev(`window.__posts.filter((x) => x.action === 'artifact-handoff').length`);
      await V.p.click('#av-handover');
      await V.soon(`window.__posts.filter((x) => x.action === 'artifact-handoff').length === ${posts + 1}`, `${to}: setup: the press posted`);
      assert.ok(await V.settle(`${text('#e-avn')} === ${J(words)}`, 4000), `${to}: it says ${J(await V.p.ev(text('#e-avn')))}`);
    }
  });

  await sub('G4d: the reminder\'s Hand over says the bar\'s line when no pane took it, under With <to>', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20() });
    // each case: the viewer opened on an open note and closed by Back (a close the page can't stop, so kit-148's
    // reminder shows; the X would ask first, kit-937); its Hand over answered typed: false
    for (const [to, words, nobody = false] of [['plan-pricing', 'Not typed: plan-pricing has no pane. It waits in its messages until plan-pricing or the supervisor reads it.'], ['supervisor', 'Not typed: the supervisor has no pane. It waits in its messages until it reads them.'], ['plan-pricing', 'Not typed: neither plan-pricing nor the supervisor has a pane. It waits in their messages until one of them is back.', true]]) {
      await V.rows({ [N.trial]: ROW.C20() });
      await openAt(V, AV_WT, 'plan-pricing');
      await has(V, '#av-handover', `${to}: setup: an open note`);
      await V.p.ev('history.back(); void 0');
      assert.ok(await V.settle(shown('#av-remind'), 4000), `${to}: setup: the reminder shows`);
      assert.equal(await V.p.ev(text('#e-avr')), '', `${to}: a new card shows no line from the one before`);
      await V.p.ev(`(window.__replies['artifact-handoff'] = { body: { to: ${J(to)}, typed: false, count: 1, nobody: ${nobody} } }, true)`);
      const posts = await V.p.ev(`window.__posts.filter((x) => x.action === 'artifact-handoff').length`);
      await V.p.click('#av-remind-hand');
      await V.soon(`window.__posts.filter((x) => x.action === 'artifact-handoff').length === ${posts + 1}`, `${to}: setup: the card's press posted`);
      const got = `[${text('#av-remind .tx')}, ${text('#e-avr')}]`;
      assert.ok(await V.settle(`(([tx, e]) => tx === ${J(`With ${to}`)} && e === ${J(words)})(${got})`, 4000), `${to}: it says ${J(await V.p.ev(got))}`);
    }
  });

  await sub('A3: the filter starts on To check once any exist, Open and All on choice, kept in localStorage', async () => {
    const V = await tabOf({ [N.trial]: ROW.C12(), [N.plans]: ROW.C20(), [N.cancel]: ROW.C20() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-filter', 'the stepper');
    assert.equal(await V.p.ev(`document.getElementById('av-filter').value`), 'check', 'To check by default once any exist');
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 1', 'one note to check, none current');
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.equal(await V.p.ev(`localStorage.getItem('devteam.notes.filter')`), '"all"', 'the choice kept');
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 3', 'All: every open note');
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'open'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 2', 'Open: the open and handed notes');
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await V.reload();
    await V.rows({ [N.trial]: ROW.C12(), [N.plans]: ROW.C20(), [N.cancel]: ROW.C20() });
    await openAt(V, AV_WT, 'plan-pricing');
    assert.equal(await V.p.ev(`document.getElementById('av-filter').value`), 'all', 'a reload keeps All');
    const W = await tabOf({ [N.trial]: ROW.C20() });
    await openAt(W, AV_WT, 'plan-pricing');
    assert.equal(await W.p.ev(`document.getElementById('av-filter')?.value`), 'open', 'with none to check, Open');
  });

  await sub('A3b: the version Show me opened holds the note whose change is there', async () => {
    const V = await tabOf({ [N.onMain]: withFrame(ROW.C9(), '') }, '#library?th=open');
    await V.soon(`!!document.querySelector('[data-tl-show="${N.onMain}"]')`, 'the row has Show me');
    await V.p.click(`[data-tl-show="${N.onMain}"]`);
    await V.soon(`location.hash === '#library?th=open&p=artifact%2Fwt%2Fchore-artifact-pricing%2Fpricing' && TS.ready`, 'Show me opened the chore draft');
    await has(V, '#av-step', 'the stepper on the chore draft');
    assert.deepEqual(await V.p.ev(`[document.getElementById('av-filter').value, ${text('#av-stepn')}]`), ['check', '1 / 1'], 'the note to check, current');
  });

  // the stepper on All, the list in pin order; the step to id, by › presses
  async function stepTo(V, id) {
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    for (let i = 0; i < 12; i++) {
      if (await V.p.ev(`TL.open === ${J(id)}`)) return;
      const was = await V.p.ev('TL.open');
      await V.p.click('#av-next');
      await V.settle(`TL.open !== ${J(was)}`, 6000);
    }
    assert.fail(`setup: never stepped to ${id}`);
  }

  await sub('A4: a step to a note on another file sets the frame\'s src, posts scroll-to and opens the card', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12({ addressed: ADDR({ note: 'The cancel answer is one line', sha: null, draft: null }) }), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon(`TL.open === ${J(N.trial)}`, 'the first step opens the first note');
    const before = await V.p.ev('window.__tsPosts.length');
    await V.p.click('#av-next');
    await V.soon(`(tsFrame().getAttribute('src') || '').endsWith('/pricing/faq.html')`, "the frame's src is faq.html");
    await V.soon(`TS.ready && TS.path === 'faq.html' && window.__tsPosts.slice(${before}).some((m) => m.type === 'scroll-to' && m.anchor && m.anchor.selector === '#q-cancel')`, 'scroll-to the note\'s anchor');
    assert.ok(await V.settle(`TL.open === ${J(N.cancel)} && !document.getElementById('tl-card').hidden`, 4000), 'its card open');
    // another file with a view hash: back on index.html, then the step to faq.html carries #x
    const W = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '#x') });
    await openAt(W, AV_WT, 'plan-pricing');
    await stepTo(W, N.cancel);
    await W.soon(`(tsFrame().getAttribute('src') || '').endsWith('/pricing/faq.html#x')`, 'src ends /faq.html#x');
  });

  await sub('A5: a step on the same file to another view posts go, with no load', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.annual]: withFrame(ROW.C12(), '#annual'), [N.pointAnnual]: ROW.C12() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon(`TL.open === ${J(N.trial)}`, 'on the trial note');
    const loads = await V.p.ev('window.__loads.length'), k = await V.p.ev('window.__tsPosts.length');
    await V.p.click('#av-next');
    await V.soon(`window.__tsPosts.slice(${k}).some((m) => m.type === 'go' && m.hash === '#annual')`, 'go #annual posted');
    await V.soon(`TS.hash === '#annual'`, 'the frame on #annual');
    assert.equal(await V.p.ev('window.__loads.length'), loads, 'no load');
    // back to the default view (the trial note, frame.hash ''), then the point-only note on index.html#annual
    await stepTo(V, N.trial);
    await V.soon(`TS.hash === ''`, 'setup: back on the default view');
    const k2 = await V.p.ev('window.__tsPosts.length');
    // straight to it, past the annual price's own #annual
    await V.p.ev(`(avStep.to(TL.threads.find((t) => t.id === ${J(N.pointAnnual)})), true)`);
    await V.soon(`window.__tsPosts.slice(${k2}).some((m) => m.type === 'go' && m.hash === '#annual')`, "the point note's hash, read from its path: go #annual");
  });

  await sub('A6: an empty view hash resets to the plain file; an element note with no frame never moves the hash', async () => {
    const V = await tabOf({ [N.annual]: withFrame(ROW.C12(), '#annual'), [N.trial]: withFrame(ROW.C12(), ''), [N.monthly]: ROW.C12() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await stepTo(V, N.annual);
    await V.soon(`TS.hash === '#annual'`, 'setup: on #annual');
    await stepTo(V, N.trial);
    await V.soon(`/\\/pricing\\/index\\.html$/.test(tsFrame().getAttribute('src') || '')`, 'the plain file loaded');
    await stepTo(V, N.annual);
    await V.soon(`TS.hash === '#annual' && TS.ready`, 'setup: on #annual again');
    const k = await V.p.ev('window.__tsPosts.length'), loads = await V.p.ev('window.__loads.length');
    await stepTo(V, N.monthly);
    await V.p.ev(FRAMES);
    assert.deepEqual(await V.p.ev(`[window.__tsPosts.slice(${k}).filter((m) => m.type === 'go').length, window.__loads.length - ${loads}, TS.hash]`), [0, 0, '#annual'], 'no go, no load, the hash kept for a note with no frame');
  });

  await sub('A7: the arrow keys step with the viewer focused, not from the composer', async (t) => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.plans]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    // the page's own field and radio keep their arrows (a real click focuses each, in the frame), checked first, before
    // any note's card has opened (kit-1132)
    for (const id of ['field', 'plan-annual']) {
      // no card over the stage, and none has opened yet; the element pressed is the frame's, and the page says it has the focus
      assert.deepEqual(await V.p.ev("[TL.open, document.querySelectorAll('sj-crop').length]"), [null, 0], 'setup: no card has opened yet');
      // aimed as V.frameClick aims: the stage's frame at rest, then where #id is by the stage's own drawn word (kit-928, kit-948)
      await V.soon("(() => { const r = tsFrame().getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = window.__a7Steady; window.__a7Steady = k; return was === k; })()", "setup: the stage's frame at rest");
      await V.soon(`${AIM(id)} !== null`, `setup: the page on the stage said where #${id} is`);
      const at = await V.p.ev(AIM(id));
      assert.ok(at.hit, `setup: #${id} is not covered`);
      // pressed as V.press presses: drawn first and the mouse moved there. Chrome can drop a press in a fresh document
      // onto the frame's own element, so the dashboard's document gets it (window.__clicks) and the page never does:
      // then, and only then, it is pressed once more, and said so (kit-1132, ruling d-20261202-172242311)
      const focused = `window.__own.filter((m) => m.own === 'focus' && window.__ownFrom.get(m) === tsFrame()).pop()?.id === ${J(id)}`;
      for (let i = 0; i < 2; i++) {
        const n = await V.p.ev('window.__clicks.length');
        await V.p.ev(FRAMES);
        await V.p.move(at.x, at.y);
        await V.p.ev(FRAMES);
        await V.p.clickAt(at.x, at.y);
        await V.soon(`${focused} || window.__clicks.slice(${n}).includes('av-frame')`, `setup: the page's #${id} has the focus`);
        if (await V.p.ev(focused)) break;
        t.diagnostic(`the press on #${id} reached the dashboard's frame element, not the page: ${i ? 'twice' : 'pressed again'}`);
      }
      await V.soon(focused, `setup: the page's #${id} has the focus`);
      const now = await V.p.ev('TL.open');
      assert.equal(now, null, 'setup: no card open');
      await V.p.key('ArrowRight');
      await new Promise((r) => setTimeout(r, 400));
      assert.equal(await V.p.ev('TL.open'), now, `nothing with the page's #${id} focused`);
    }
    await V.focusBody();
    await V.p.key('ArrowRight');
    assert.ok(await V.settle(`TL.open !== null`, 3000), 'ArrowRight stepped');
    const first = await V.p.ev('TL.open');
    await V.p.key('ArrowRight');
    await V.soon(`TL.open !== ${J(first)}`, 'ArrowRight again');
    await V.p.key('ArrowLeft');
    await V.soon(`TL.open === ${J(first)}`, 'ArrowLeft back');
    await V.p.ev(`document.getElementById('tl-c-text').focus(); void 0`);
    await V.p.key('ArrowRight');
    await V.p.ev(FRAMES);
    assert.equal(await V.p.ev('TL.open'), first, 'nothing from the composer');
    await V.focusFrame();
    await V.p.key('ArrowRight');
    assert.ok(await V.settle(`TL.open !== ${J(first)}`, 3000), 'ArrowRight from the frame stepped');
  });

  await sub('A7: a page that takes the arrow keys keeps them', async () => {
    const V = await tabOf({ [N.cancel]: withFrame(ROW.C12(), ''), [N.hiddenQ]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await V.p.ev(`(tsFrame().setAttribute('src', artSrc('pricing', 'plan-pricing') + 'faq.html'), true)`);
    await V.soon(`TS.ready && TS.path === 'faq.html'`, 'setup: faq.html, a page that takes the arrows');
    await V.focusFrame();
    const now = await V.p.ev('TL.open');
    await V.p.key('ArrowRight');
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await V.p.ev('TL.open'), now, 'a key the page took steps nothing');
    assert.equal(await V.p.ev(`window.__lensKeys.filter((k) => k.key === 'ArrowRight').length`), 0, 'the lens told nothing');
  });

  await sub('A8: a step to a note on the same file and view hash does not reload the frame', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.plans]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon('TL.open !== null', 'setup: first step');
    const loads = await V.p.ev('[window.__loads.length, AV_LOADS.get(tsFrame())]'), one = await V.p.ev('TL.open');
    await V.p.click('#av-next');
    await V.soon(`TL.open !== null && TL.open !== ${J(one)}`, 'second step');
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(await V.p.ev('[window.__loads.length, AV_LOADS.get(tsFrame())]'), loads, 'no load');
  });

  await sub('A9: X closes to the pre-open hash after a step that loaded and after Show me on another version', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), ''), [N.onMain]: withFrame(ROW.C11(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await stepTo(V, N.cancel);
    await V.soon(`TS.path === 'faq.html' && AV_NAVS === 1`, 'the step loaded faq.html, counted');
    const len = await V.p.ev('history.length');
    await V.close('x');
    await V.closedOn('#library', 'after a step');
    assert.equal(await V.p.ev('history.length'), len, 'no entry added');
    // Show me from an open viewer's card onto another version (main)
    const W = await tabOf({ [N.onMain]: withFrame(ROW.C11(), '') });
    await openAt(W, AV_WT, 'plan-pricing');
    await W.p.ev(`tlOpen(${J(N.onMain)}, false); void 0`);
    await W.soon(`!!document.querySelector('#tl-card [data-tl-show]')`, 'the card has Show me');
    // the picture isn't there: its words are in, so nothing moves under the press
    await W.soon(`/Picture not on this machine/.test(${text('#tl-card')})`, 'the card at rest');
    const navs = await W.p.ev('AV_NAVS');
    await W.p.click('#tl-card [data-tl-show]');
    await W.soon(`TS.at === 'main' && TS.ready`, 'Show me opened main in the open viewer');
    assert.deepEqual(await W.p.ev('[AV_RET, AV_NAVS]'), ['#library', navs + 1], 'AV_RET kept, the version change counted');
    await W.close('x');
    await W.closedOn('#library', 'after Show me on another version');
  });

  await sub('A10: Show me from the closed viewer is a plain open', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') }, '#library?th=open');
    await V.soon(`!!document.querySelector('[data-tl-show="${N.trial}"]')`, 'the row has Show me');
    await V.p.click(`[data-tl-show="${N.trial}"]`);
    await V.soon(`${VIEWER_UP} && TS.ready && TS.at === 'plan-pricing'`, 'up');
    await V.soon(`TL.open === ${J(N.trial)}`, 'its card');
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await V.p.ev('[AV_NAVS, AV_RET]'), [0, '#library?th=open'], 'the first load not counted');
    await V.p.ev('window.__backs = 0, 0');
    await V.close('x');
    await V.closedOn('#library?th=open', 'after Show me');
    assert.equal(await V.p.ev('window.__backs'), 1, 'one step back');
  });
});
