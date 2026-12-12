// kit-145: the viewer's Hand over, the note stepper, to-check cards, the picture and Show me. The
// viewer reads kit-143's note fields from /api/threads and draws them; it computes no state and no
// version of its own. Checked in headless Chrome on the kit-141 harness
// (fixtures/artifact-viewer/harness.mjs) with an artifact of this file's own, `pricing`, written by the
// test (on main and in three worktrees); /api/threads and the two new actions stubbed in the page from
// kit-143's fixture rows (the view block of test/fixtures/artifact-notes/<case>/expected.json: what
// /api/threads gives once kit-144 folds the marks); the pictures planted where kit-147's /api/shot/ route
// reads them. The lens's arrow keys are checked in vm. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.test.mjs (A1, A2, G4b, G4d)
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { cliSource } from './lib/cli-source.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { HTML, ROW } from './fixtures/artifact-notes-viewer/kit.mjs';
import { viewerWorld } from './lib/kit-1209-artifact-notes-viewer.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const SRC = cliSource();
const LENS = /const ARTIFACT_LENS = String\.raw`([^`]*)`;/.exec(SRC)[1];
const ANCESTOR = 'http://127.0.0.1:4321';

// kit-1005: the page's script runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's views;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
// a view's statement, as the built app has it (ruling m-20261128-085239616-supervisor): the text of the one
// lib-dist/lib/ module that holds it; until that view is ported (the viewer's notes, kit-1086), none does
const libSlice = (marker, what) => {
  const dir = new URL('lib/', LIB);
  const hits = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && fs.readFileSync(new URL(f, dir), 'utf8').includes(marker));
  assert.equal(hits.length, 1, `${what}: ${marker} in exactly one apps/dashboard/lib-dist/lib/ module`);
  return fs.readFileSync(new URL(hits[0], dir), 'utf8');
};
// the app's stylesheets, as its source has them (src/**/*.css, joined in path order): the build bundles and
// minifies them, so a region's markers are only in the source
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
const APP_CSS = walk(path.join(kit, '..', '..', 'apps', 'dashboard', 'src')).filter((f) => f.endsWith('.css')).sort().map((f) => fs.readFileSync(f, 'utf8')).join('\n');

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

const WORLD = oneWorld(async (t) => { const w1 = await viewerWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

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
  const src = /\nexport function tLensMessage\(e, frameWin, minted\) \{[\s\S]*?\n\}\n/.exec(libSlice('function tLensMessage(', 'tLensMessage (threads-core, kit-1003)'))[0].replace('\nexport ', '\n');
  ctx.threadsCoreState = { T_CAPS: ctx.T_CAPS };
  const ctx = { T_LENS_SAYS: ['ready', 'route', 'hit-reply', 'rects', 'key', 'errors', 'nav'], T_UNSAFE: /[\u0000-\u001f\u202a-\u202e]/g, tCut: (s) => s, tUncap: (s) => s, tLine: (s) => s, tBox: () => null, tAnchor: () => null, T_CAPS: { path: 300, route: 300 }, T_ERRORS: 5, T_ERROR_MAX: 300 };
  vm.runInNewContext(`${src}; this.f = tLensMessage;`, ctx);
  const w = {};
  const of = (key) => ctx.f({ source: w, data: { lens: 1, type: 'key', key, shift: false } }, w, new Set())?.key;
  assert.deepEqual([of('ArrowRight'), of('ArrowLeft')], ['ArrowRight', 'ArrowLeft'], 'the arrows pass');
  assert.deepEqual([of('Escape'), of('Shift'), of('Enter')], ['Escape', 'Shift', 'Shift'], 'any other key as today');
});

// kit-860: a note whose session's worktree is gone is with the supervisor (with differs from handed.to): open to Hand over again
test('G4a: tNoteState reads a gone session\'s note as open, and any other handed note as with', () => {
  const src = /function tNoteState\(t\) \{[\s\S]*?\n\}/.exec(libSlice('function tNoteState(', 'tNoteState (viewer-notes, kit-1086)'))[0];
  const tNoteState = vm.runInNewContext(`(${src})`);
  const at = '2026-11-20T10:01:00.000Z';
  assert.equal(tNoteState({ status: 'open', handed: { to: 'plan-gone', at }, with: 'supervisor', waiting: 'supervisor' }), 'open');
  assert.equal(tNoteState({ status: 'open', handed: { to: 'plan-pricing', at }, with: 'plan-pricing', waiting: 'session' }), 'with');
  assert.equal(tNoteState({ status: 'open', handed: { to: 'supervisor', at }, with: 'supervisor', waiting: 'supervisor' }), 'with');
  assert.equal(tNoteState({ status: 'open', handed: null }), 'open');
});

test('A21: --av-measure in css-viewer; no ch width in css-viewer or css-threads', () => {
  const part = (n) => new RegExp(`/\\* ${n} start \\*/([\\s\\S]*?)/\\* ${n} end \\*/`).exec(APP_CSS)?.[1] ?? '';
  assert.match(part('css-viewer'), /--av-measure:\s*calc\(\(var\(--page-max, 1200px\) - 2 \* var\(--page-pad, 32px\) - 11 \* var\(--gap, 16px\)\) \/ 2 \+ 5 \* var\(--gap, 16px\)\)/, '--av-measure defined in css-viewer');
  for (const n of ['css-viewer', 'css-threads']) assert.doesNotMatch(part(n), /\b\d+(\.\d+)?ch\b/, `no ch width in ${n}`);
});

// --- the viewer, in Chrome ---------------------------------------------------------------------------
test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 1 of 2: A1-A10): A1, A2, G4b, G4d', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, shown, text, has, tabOf, at, AV_WT_P } = await WORLD(t);
  await sub('A1: Hand over (N) counts the open notes and is absent at 0', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20(), [N.plans]: ROW.C20(), [N.annual]: ROW.C1() });
    await openAt(V, AV_WT, 'plan-pricing');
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

});
