// kit-1209: test/artifact-annotations-e2e.test.mjs's world and shared code, for its files (test/artifact-annotations-e2e.test.mjs, test/artifact-annotations-e2e.close.test.mjs, test/artifact-annotations-e2e.hand.test.mjs, test/artifact-annotations-e2e.stepper.test.mjs, test/artifact-annotations-e2e.stepper.showme.test.mjs, test/artifact-annotations-e2e.resolve.test.mjs, test/artifact-annotations-e2e.resolve.reply.test.mjs, test/artifact-annotations-e2e.preview.test.mjs, test/artifact-annotations-e2e.faq.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: the module code a block or two files name (exported), the setup its parts share (one function per block), and each setup let a block assigns and a part reads, hoisted.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromePath } from './chrome.mjs';
import { harness, J, FRAMES, VIEWER_UP } from '../fixtures/artifact-viewer/harness.mjs';
import { buildStack, ok, markLine, draftChange, writeNoSandboxChrome, SLUG, FAQ, PLAN, CHORE, OLD } from '../fixtures/artifact-annotations-e2e/stack.mjs';

export const WIN = { width: 1100, height: 800 };
export const HEAD_P = `#artifact/wt/${PLAN}/${SLUG}`;
// a design step's place in §End to end's order (6b and 7b after their step); null for a check's subtest
export const stepAt = (name) => { const m = /^step (\d+)(b?)\b/.exec(name); return m ? Number(m[1]) + (m[2] ? 0.5 : 0) : null; };


export let nudges = 0;

export async function storyWorld(t) {
  const imports = Math.round(process.uptime() * 1000);
  t.diagnostic(`imports: ${imports} ms`);
  const fileAt = Date.now();
  const H = await harness(t, 'ann-e2e');
  const { F, visit, AV_A, AV_B, PV } = H;
  // From here every CLI child goes through stack.mjs's cli(), with DEVTEAM_CHROME_NO_SANDBOX=1: the fixture's own
  // runners refuse, and its F.run (cli's) checks the variable on each call.
  for (const name of ['sup', 'owner', 'ok', 'fails', 'approval', 'checkWith']) F[name] = () => assert.fail(`F.${name}: every CLI child goes through cli() (stack.mjs)`);
  const fixtureRun = F.run;
  F.run = (cwd, args, env, ...rest) => { assert.equal(env?.DEVTEAM_CHROME_NO_SANDBOX, '1', `${args.join(' ')}: started without DEVTEAM_CHROME_NO_SANDBOX=1`); return fixtureRun(cwd, args, env, ...rest); };
  const times = {};
  const ran = [];
  const step = (name, fn, opts = {}) => t.test(name, { timeout: 120000, ...opts }, async (s) => {
    const at = Date.now();
    ran.push(name);
    try { await fn(s); } finally { times[name] = Date.now() - at; t.diagnostic(`${name}: ${times[name]} ms`); }
  });
  const stack = buildStack(F);

  // the four rows the library lists: pricing only in the planner's worktree, faq on main and in two drafts
  const ROWS = [[SLUG, PLAN], [FAQ, 'main'], [FAQ, CHORE], [FAQ, OLD]].map(([slug, at]) => `${slug} ${at}`).sort();
  const rows = (list) => list.map((a) => `${a.slug} ${a.at}`).sort();

  // ---- the viewer helpers (the probe's, moved in) ----
  // the stage's own frame said, since from, where the draft index's elements are drawn: a word for that page from
  // tsFrame(), none of its rects 0x0 (kit-948's V.up rule; any frame's word, a Library thumbnail's too, isn't the stage's)
  const drawnIndex = (from) => `window.__own.slice(${from}).some((m) => m.own === 'at' && m.page === 'pricing/index.html' && window.__ownFrom.get(m) === tsFrame() && !!m.rects && Object.values(m.rects).every((r) => r.w > 0 && r.h > 0))`;
  // kit-1247: Chrome loads the stage's out-of-process page before it gives the frame its size, so the page's word on
  // load can say each element is 0x0, and its drawn word comes on the resize when the size lands. Under load the page
  // can stay unlaid-out after that (its resize words say innerWidth 1066, its root box 0 wide), and no drawn word comes
  // (CI runs 47246765972, 46616120024, 47408335180: none in 20 s). Another resize lays it out: still undrawn NUDGE_MS
  // after its lens is ready, the window goes 1 px wider until the page says it is drawn (NUDGE_HOLD_MS at most), then
  // back, and a line says so: the nudge that drew a stuck page here (kit-1247 spec S16)
  const NUDGE_MS = 5000, NUDGE_HOLD_MS = 3000;
  // the draft opened over the library, its lens ready and its index drawn in the stage's own frame
  // forced: the check's own undrawn stage, its nudge named apart ('nudge (forced by the check):') so '# nudge:' counts only Chrome's
  const openDraft = async (V, { forced = false } = {}) => {
    const n = await V.mark();
    await V.p.ev(`location.hash = ${J(HEAD_P)}; void 0`);
    await V.soon(`${VIEWER_UP} && TS.kind === 'artifact' && TS.slug === ${J(SLUG)} && TS.at === ${J(PLAN)} && TS.ready`, 'setup: the viewer up on the draft, its lens ready');
    if (!(await V.settle(drawnIndex(n), NUDGE_MS))) {
      nudges++;
      t.diagnostic(`nudge${forced ? ' (forced by the check)' : ''}: the stage's page said no drawn place ${NUDGE_MS} ms after its lens was ready; the window ${WIN.width + 1}x${WIN.height} and back`);
      await V.size(WIN.width + 1, WIN.height);
      await V.settle(drawnIndex(n), NUDGE_HOLD_MS);
      await V.size(WIN.width, WIN.height);
    }
    await V.soon(drawnIndex(n), "setup: the draft's index loaded in the stage's own frame and said where its elements are drawn");
  };
  const threads = () => JSON.parse(ok(F, 'owner', ['thread', 'list', '--all', '--json']));
  const notes = {}, widths = {};
  // a note placed by real input (the Threads panel closed): Shift held, the pointer moved there, the lens's hit heard,
  // Shift+click, the draft typed and sent (Enter); the frame's width at that moment kept for C2a
  const place = async (V, key, where, text) => {
    const { p, soon } = V;
    await p.ev('TS.waitMs = 2000');
    const at = await p.ev(`(() => { const f = tsFrame(), r = f.getBoundingClientRect(); const w = ${J(where)}; let x, y; if (w.id) { const m = window.__own.filter((m) => m.own === 'at' && m.rects && m.rects[w.id]).pop(); const e = m.rects[w.id]; x = e.x + e.w / 2; y = e.y + e.h / 2; } else { x = w.x; y = w.y; } return { x: r.left + f.clientLeft + x, y: r.top + f.clientTop + y }; })()`);
    await p.ev('(() => { document.activeElement?.blur?.(); window.focus(); return true; })()');
    await p.hold('Shift', true);
    await soon(`!document.getElementById('av-over').hidden`, 'setup: Shift raised the overlay');
    await p.move(at.x, at.y, 8);
    await soon(where.id ? `TS.hit?.anchor?.selector === ${J('#' + where.id)}` : 'TS.hit !== undefined && TS.hit !== null', `setup: the lens's hit for ${key}`);
    await p.clickAt(at.x, at.y, 8);
    await p.hold('Shift', false);
    await soon(`TL.draft?.subject?.kind === 'artifact'`, `setup: a note about to start (${key})`);
    widths[key] = await p.ev(`document.getElementById('av-frame').clientWidth`);
    const before = new Set(threads().map((x) => x.id));
    await p.type(text);
    await p.key('Enter', 2);
    let th = null;
    for (let i = 0; i < 200 && !th; i++) { th = threads().find((x) => !before.has(x.id) && x.subject?.kind === 'artifact'); if (!th) await new Promise((r) => setTimeout(r, 100)); }
    assert.ok(th, `setup: the note ${key} was written`);
    await p.ev('tlClose(); TS.waitMs = 150; void 0');
    notes[key] = th;
    t.diagnostic(`${key} ${th.id} subject ${J(th.subject)}`);
    return th;
  };
  const pins = (V) => V.p.ev(`[...document.querySelectorAll('#av-pins [data-tl-pin]')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && getComputedStyle(b).visibility !== 'hidden' && getComputedStyle(b).display !== 'none'; }).map((b) => b.dataset.tlPin).sort()`);
  const pinsAre = async (V, keys, what) => {
    const want = keys.map((k) => notes[k].id).sort();
    await V.settle(`(() => { const s = [...document.querySelectorAll('#av-pins [data-tl-pin]')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.dataset.tlPin).sort(); return ${J(want.join())} === s.join(); })()`, 4000);
    await V.p.ev(FRAMES);
    assert.deepEqual(await pins(V), want, `${what}: exactly ${keys.join(', ') || 'no'} pins`);
  };

  // the ask before a close (kit-937): up over the viewer, which stays; its I'll come back closes as the closer would have
  const ASK = "(() => { const d = document.getElementById('av-ask'); return !!d && !d.hidden && d.getBoundingClientRect().height > 0; })()";
  const askThenLater = async (V, what) => {
    assert.ok(await V.settle(ASK, 3000), `${what}: #av-ask is shown`);
    assert.equal(await V.p.ev(VIEWER_UP), true, `${what}: the viewer stays open under the ask`);
    await V.p.ev(FRAMES);
    const r = await V.p.ev("(() => { const r = document.getElementById('av-ask-later').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
    await V.press(r.x, r.y, 'av-ask-later');
  };

  // ---- step 5: the reminder and Hand over ----
  const centre = (V, id) => V.p.ev(`(() => { const r = document.getElementById(${J(id)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const shown = `(() => { const c = document.getElementById('av-remind'); return !!c && !c.hidden; })()`;
  // a real press on a control the press guard holds (kit-145): wait, by polling the page's own avStep.ready, until the
  // control has sat still and uncovered for the guard's second; never on time
  const pressGuarded = async (V, id) => {
    await V.soon(`avStep.ready(document.getElementById(${J(id)})) !== null`, `setup: #${id} settled under the press guard`);
    const at = await centre(V, id);
    await V.press(at.x, at.y, id);
  };
  // the reminder shows as the close lands; a window of polls in which it would have, if it were going to
  const staysHidden = async (V, what) => assert.equal(await V.settle(shown, 1500), false, what);

  // ---- step 6: the pricing marks and the kit's pictures ----
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const frameOf = (key) => JSON.parse(ok(F, 'owner', ['thread', 'show', notes[key].id, '--json'])).frame;
  const noteStates = () => Object.fromEntries(JSON.parse(ok(F, 'planner', ['artifact', 'notes', SLUG, '--at', PLAN, '--json'])).map((n) => [n.id, n.state]));
  // what a mark printed and wrote: the picture's path, the log line naming it by its stamp, the line's shot
  const marked = (key, out) => {
    const m = /^picture: (\S+-light\.png)/m.exec(out);
    assert.ok(m, `C5c ${key}: the mark prints its picture's path: ${out}`);
    const file = m[1];
    const stamp = path.basename(file).replace(/-light\.png$/, '');
    const line = markLine(F, notes[key].id, stamp);
    assert.ok(line?.shot, `C5c ${key}: a log line for ${notes[key].id} carries the shot stamped ${stamp}`);
    return { file, shot: line.shot };
  };
  const shots = {};
  // each mark's picture: the file, its sum, where it was taken from, its width, the ring at the anchor's box (S33)
  const BOX = { N1: { x: 60, y: 60, w: 200, h: 80 }, N2: { x: 60, y: 60, w: 200, h: 80 }, N4: { x: 40, y: 60, w: 240, h: 60 } };
  const FILL = { N1: '#dde3f0', N2: '#1a7f37' };
  // ---- step 6b: the landed faq artifact, its notes made at main ----
  const L = {};
  // one open note per subject (the kit refuses a second): L1 on the refund question, L2 on the cancel one
  const FAQ_SUBJECT = (selector, text) => ({ kind: 'artifact', slug: FAQ, at: 'main', path: 'index.html', anchor: { selector, tag: 'div', text, point: { x: 60, y: 20 } } });
  const FAQ_ON = { L1: FAQ_SUBJECT('#q-refund', 'Can I get a refund?'), L2: FAQ_SUBJECT('#q-cancel', 'Can I cancel?') };
  // ---- step 7: the stepper, the pictures, the crossings; then Resolve and the replies (step 8 after) ----
  // state after step 6: N1 ready, N2 and N4 to check (N4 marked again in C5f), N3 open with plan-pricing
  const TOCHECK = ['N1', 'N2', 'N4'];
  const idOfKey = (key) => notes[key].id;
  const cardUp = (key) => `TL.open === ${J(idOfKey(key))} && !document.getElementById('tl-card').hidden`;
  // the middle of the element sel finds, as the pointer will meet it: brought into view first (scroll: false for a
  // guarded control, which a scroll would unsettle), and what the page shows at that point named (toast: it is a toast)
  const rectOf = (V, sel, scroll = true) => V.p.ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; if (${scroll}) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y); return { x, y, on: !!hit && e.contains(hit), hit: hit ? hit.id || hit.className || hit.tagName : null, toast: !!hit && !!hit.closest('#toasts') }; })()`);
  // a real press on the first element sel finds (what: the click target's id or tag, as the harness names it); a guarded
  // control (Resolve) is pressed only once avStep.ready says it has sat still, found again by sel on every try
  // each try: the control found again, (guarded) settled, its box the same on four reads running (a picture arriving late
  // pushes the card's parts about), then the press; with until, a press that left it false is made again, a press that never
  // reached the page too, after naming what happened (never a second press once until holds)
  const pressSel = async (V, sel, what, { guard = null, until = null, check = 'setup' } = {}) => {
    let why = '';
    for (let i = 0; i < 4; i++) {
      if (i && until && await V.settle(until, 100)) return;
      await V.soon(`!!document.querySelector(${J(sel)})`, `setup: ${sel} is there`);
      await rectOf(V, sel);
      if (guard) await V.soon(guard, `setup: ${sel} settled under the press guard`);
      await V.soon(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(), s = window.__still; window.__still = s && s.k === k ? { k, n: s.n + 1 } : { k, n: 0 }; return window.__still.n >= 4; })()`, `setup: ${sel} at rest`);
      await V.p.ev(FRAMES);
      let at = await rectOf(V, sel, false);
      assert.ok(at, `setup: ${sel} has a box to press`);
      // a toast over the point (Resolve's "Thread resolved", bottom centre for 4 s, lies over the thread card's Send) is
      // waited out, as the owner sees it go, and the point found again: never a press through it
      if (!at.on && at.toast) {
        t.diagnostic(`press ${sel}: a toast (${at.hit}) lies over it; waiting for it to go`);
        await V.soon("!document.querySelector('#toasts .toast')", `setup: the toast over ${sel} (${at.hit}) went`);
        await V.p.ev(FRAMES);
        at = await rectOf(V, sel, false);
        assert.ok(at, `setup: ${sel} has a box to press once the toast went`);
      }
      assert.ok(at.on, `setup: the point at ${sel} (${at.x},${at.y}) is covered by ${at.hit}`);
      try { await V.press(at.x, at.y, what); } catch (e) { why = e.message; t.diagnostic(`press ${sel}: ${why}`); continue; }
      if (!until || await V.settle(until, 3000)) return;
      why = `${sel} pressed at ${at.x},${at.y} and ${until} stayed false: clicks ${J(await V.p.ev('window.__clicks.slice(-4)'))}`;
      t.diagnostic(`press ${sel}: ${why}`);
    }
    assert.fail(`${check}: ${why}`);
  };
  // one real press on ‹ or ›, and the wait for the step to land: the note's card open, its page there, no step under way
  const stepBy = async (V, id, key, what) => {
    await pressSel(V, `#${id}`, id);
    await V.soon(`${cardUp(key)} && TS.ready && !avStep.want`, `${what}: ${id === 'av-next' ? '›' : '‹'} lands on ${key}'s card`);
  };
  const landsOn = async (V, key, file, hash, what) => {
    await V.soon(`TS.ready && TS.path === ${J(file)} && TS.hash === ${J(hash)} && ${cardUp(key)}`, `${what}: the viewer lands on ${file}${hash} with ${key}'s card`);
    const want = idOfKey(key);
    await V.p.ev(FRAMES);
    const seen = await V.settle(`[...document.querySelectorAll('#av-pins [data-tl-pin]')].some((b) => b.dataset.tlPin === ${J(want)} && b.getBoundingClientRect().width > 0 && getComputedStyle(b).visibility !== 'hidden')`, 5000);
    assert.ok(seen, `${what}: ${key}'s pin is shown on ${file}${hash} (shown: ${J(await pins(V))})`);
    assert.equal(await V.p.ev('TS.path'), file, `${what}: TS.path`);
    assert.equal(await V.p.ev('TS.hash'), hash, `${what}: TS.hash`);
    assert.equal(await V.p.ev('TL.open'), want, `${what}: TL.open is ${key}`);
  };
  // Show me on a note's row in the Threads panel (the panel the page was opened with)
  const showMeOnRow = async (V, key) => {
    const sel = `#tl-list [data-tl-show="${idOfKey(key)}"]`;
    await pressSel(V, sel, 'BUTTON');
  };
  // the draft opened with the Threads panel up (th=open), for the crossing that needs the panel beside the viewer
  const openDraftWithPanel = async () => { const V = await visit('#library?th=open', WIN); await openDraft(V); return V; };

  // the state changes: Resolve N4 once its guard is ready, then a reply on N1 and one on N3
  const NOTE_N4 = 'The cancel question is answered at the top now';
  const poll = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };
  const reply = async (V, key, text) => {
    await pressSel(V, '#tl-c-text', 'tl-c-text');
    await V.p.type(text);
    await V.soon(`document.getElementById('tl-c-text').value === ${J(text)} && ${cardUp(key)}`, `C6b: ${key}'s composer holds the reply on ${key}'s card`);
    await pressSel(V, '#tl-card [data-tl-send]', 'BUTTON', { until: `document.getElementById('tl-c-text').value === ''` });
  };
  // step 7b: after step 7 and before step 8, as §End to end orders them
  // Show me on a faq note from a fresh visit with the viewer closed: where the viewer lands and what the framed page says
  const copies = [];
  const showMe = async (key, head, copy, check) => {
    const V = await visit('#library?th=open', WIN);
    const btn = `#tl-list [data-tl-show="${L[key]}"]`;
    await V.soon(`!!document.querySelector(${J(btn)})`, `${check}: ${key}'s row has Show me`);
    // only the stage's page counts: the Library's thumbnails frame every version (x-01-old's too) and post the same messages
    await V.p.ev(`window.__stage = []; addEventListener('message', (e) => { const f = document.getElementById('av-frame'); if (e.data && e.data.own === 'at' && f && e.source === f.contentWindow) window.__stage.push(e.data); }); void 0`);
    await pressSel(V, btn, 'BUTTON');
    assert.ok(await V.settle(`location.hash === ${J(head)}`, 8000), `${check}: Show me on ${key} opens ${head}, not ${await V.p.ev('location.hash')}`);
    const said = `window.__stage.some((m) => m.page === 'faq/index.html' && m.copy === ${J(copy)})`;
    const got = await V.settle(said, 10000);
    const seen = await V.p.ev(`[...new Set(window.__stage.filter((m) => m.copy).map((m) => m.copy))]`);
    copies.push(...seen);
    assert.ok(got, `${check}: the framed page says copy: ${copy} on ${key} (it said ${J(seen)})`);
  };
  return { imports, fileAt, H, F, visit, AV_A, AV_B, PV, fixtureRun, times, ran, step, stack, ROWS, rows, drawnIndex, NUDGE_MS, NUDGE_HOLD_MS, openDraft, threads, notes, widths, place, pins, pinsAre, ASK, askThenLater, centre, shown, pressGuarded, staysHidden, rgb, frameOf, noteStates, marked, shots, BOX, FILL, L, FAQ_SUBJECT, FAQ_ON, TOCHECK, idOfKey, cardUp, rectOf, pressSel, stepBy, landsOn, showMeOnRow, openDraftWithPanel, NOTE_N4, poll, reply, copies, showMe };
}

// kit-1209: replays (new code)
import { spawn } from 'node:child_process';
// Each is (ctx, w) => Promise<object>, run in a file's world build after storyWorld, and leaves what the base's
// earlier subtests left for the parts that file holds (probes/state-annotations.md §5). The same CLI commands as the
// base's subtests or what the page's controls run (devteam.mjs's 'artifact-handoff' action is `artifact handoff`),
// unasserted but for a setup check that each wrote what it should.

// step 2's four notes, by the owner's CLI with the subjects step 2 placed in the base's CI run (its "# N1 ... subject"
// lines) and the frame each was placed over (w: #av-frame's clientWidth at 1100x800, as step 6b's notes give it).
// C2a reads the real placement's width, so a file with these notes holds no C2a.
// d-20261212-220026044: the notes and the marks are built in parallel. cliLater is stack.mjs's cli() (the same roles,
// cwd and environment, DEVTEAM_CHROME_NO_SANDBOX=1) as a child that runs beside the others: the four notes at once
// (the owner's, each log line written under the log's lock), then the hand-over, then the planner's two marks in
// turn (one worktree) beside the supervisor's (the main checkout). Each child is killed after 120 s.
const NO_MACHINE = (F) => path.join(F.base, 'dt-no-such-machine');
function cliLater(F, who, args, extra = {}) {
  const at = { owner: [F.old, {}], supervisor: [F.old, { DEVTEAM_ROLE: 'supervisor' }], planner: [path.join(F.old, '.worktrees', PLAN), { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'pricing' }] }[who];
  assert.ok(at, `cliLater: no such role ${who}`);
  const [cwd, role] = at;
  const env = { DEVTEAM_CGROUP: NO_MACHINE(F), DEVTEAM_MEMINFO: NO_MACHINE(F), ...F.env({ ...role, DEVTEAM_CHROME_NO_SANDBOX: '1', ...extra }) };
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(cwd, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    const kill = setTimeout(() => c.kill('SIGKILL'), 120000);
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('error', (e) => { clearTimeout(kill); resolve({ status: null, out: '', err: String(e) }); });
    c.on('close', (status) => { clearTimeout(kill); resolve({ status, out: out.trim(), err: err.trim() }); });
  });
}
const okLater = async (F, who, args, extra) => { const r = await cliLater(F, who, args, extra); assert.equal(r.status, 0, `${who}: ${args.join(' ')}: ${r.err || r.out}`); return r.out; };

const NOTES = {
  N1: ['Make the monthly plan stand out', {"kind":"artifact","slug":"pricing","at":"plan-pricing","fp":"726fa737d71fc8abd4efa001da4f0b70bfdf9c8bad62ec81ee8f4e9e384ce062","path":"a.html","anchor":{"selector":"#plan-monthly","tag":"div","role":"","text":"Monthly plan","name":"Monthly plan","html":"<div id=\"plan-monthly\">Monthly plan</div>","rect":{"x":80,"y":200,"w":200,"h":80},"point":{"x":100,"y":40}},"point":{"x":180,"y":240}}, ''],
  N2: ['Show the saving on the annual price', {"kind":"artifact","slug":"pricing","at":"plan-pricing","fp":"726fa737d71fc8abd4efa001da4f0b70bfdf9c8bad62ec81ee8f4e9e384ce062","path":"a.html","anchor":{"selector":"#annual-price","tag":"div","role":"","text":"Annual price","name":"Annual price","html":"<div id=\"annual-price\">Annual price</div>","rect":{"x":80,"y":200,"w":200,"h":80},"point":{"x":100,"y":40}},"point":{"x":180,"y":240}}, '#tab2'],
  N3: ['This half of the annual view is empty', {"kind":"artifact","slug":"pricing","at":"plan-pricing","fp":"726fa737d71fc8abd4efa001da4f0b70bfdf9c8bad62ec81ee8f4e9e384ce062","path":"a.html#tab2","point":{"x":800,"y":420}}, '#tab2'],
  N4: ['Answer the cancel question first', {"kind":"artifact","slug":"pricing","at":"plan-pricing","fp":"726fa737d71fc8abd4efa001da4f0b70bfdf9c8bad62ec81ee8f4e9e384ce062","path":"b.html","anchor":{"selector":"#faq-cancel","tag":"div","role":"","text":"Can I cancel?","name":"Can I cancel?","html":"<div id=\"faq-cancel\">Can I cancel?</div>","rect":{"x":80,"y":60,"w":240,"h":60},"point":{"x":120,"y":30}},"point":{"x":200,"y":90}}, '#section-2'],
};
export async function replayNotes(t, w) {
  const made = await Promise.all(Object.entries(NOTES).map(([, [text, subject, hash]]) => okLater(w.F, 'owner', ['thread', 'new', text, '--subject', J(subject), '--frame', J({ w: 1068, h: 690, hash })])));
  for (const [i, [key]] of Object.entries(NOTES).entries()) {
    const out = made[i];
    const id = out.split('\n')[0].trim();
    assert.match(id, /^t-/, `setup: the owner's note ${key} was made: ${out}`);
    const th = w.threads().find((x) => x.id === id);
    assert.ok(th, `setup: the note ${key} is listed`);
    w.notes[key] = th;
    t.diagnostic(`${key} ${th.id} subject ${J(th.subject)} (replayed)`);
  }
  return {};
}

// step 5's Hand over (4): the press runs this command as the owner
export async function replayHandoff(t, w) {
  const handed = JSON.parse(ok(w.F, 'owner', ['artifact', 'handoff', SLUG, '--at', PLAN, '--json']));
  assert.equal(handed.count, 4, `setup: four notes handed over: ${J(handed)}`);
  return {};
}

// step 6's marks, the same commands; shots as step 6 keeps them
export async function replayMarks(t, w) {
  const { F, stack, notes, shots, marked } = w;
  assert.ok(chromePath, 'setup: a Chrome to wrap');
  draftChange(F, stack.WT);
  const wrapper = writeNoSandboxChrome(F.base, chromePath);
  const planner = (async () => {
    const r2 = await cliLater(F, 'planner', ['artifact', 'addressed', notes.N2.id, '--note', 'The annual price now shows the saving'], { CHROME_PATH: wrapper });
    assert.equal(r2.status, 0, `setup: the planner's mark on N2: ${r2.err || r2.out}`);
    return [r2.out, await okLater(F, 'planner', ['artifact', 'addressed', notes.N4.id, '--note', 'The cancel question is answered first now'])];
  })();
  const [[o2, o4], o1] = await Promise.all([planner, okLater(F, 'supervisor', ['thread', 'ready', notes.N1.id, '--outcome', 'The monthly plan stands out in draft 2'])]);
  shots.N2 = marked('N2', o2);
  shots.N4 = marked('N4', o4);
  shots.N1 = marked('N1', o1);
  return {};
}

// C5f's commands: N4's mark withdrawn, then marked again
export async function replayC5f(t, w) {
  const { F, notes, noteStates } = w;
  ok(F, 'supervisor', ['thread', 'unready', notes.N4.id, '--reason', 'the picture shows no cancel answer at all']);
  ok(F, 'planner', ['artifact', 'addressed', notes.N4.id, '--note', 'The cancel question is answered at the top now']);
  assert.equal(noteStates()[notes.N4.id], 'to check', 'setup: N4 is to check again');
  return {};
}

// the Threads panel's key as C5f's visit (#library?th=open) leaves it, for parts after C5f
export async function replayPanel(t, w) {
  const V = await w.visit('#library', WIN);
  await V.p.ev(`localStorage.setItem('devteam.threads.open', ${J(J({ th: 'open' }))}); void 0`);
  assert.equal(await V.p.ev("localStorage.getItem('devteam.threads.open')"), J({ th: 'open' }), 'setup: the panel key is set');
  return {};
}

// step 7 (g)'s first piece (d-20261212-220026044), for the file of its second: N4 resolved as its Resolve does it
// (the page posts thread-accept-addressed: thread resolve --accept-addressed --at=<the addressed note's time>)
export async function replayResolve(t, w) {
  const { F, notes } = w;
  const th = JSON.parse(ok(F, 'owner', ['thread', 'show', notes.N4.id, '--json']));
  assert.ok(th.addressed?.at, `setup: N4 has an addressed note: ${J(th.addressed ?? null)}`);
  ok(F, 'owner', ['thread', 'resolve', notes.N4.id, '--accept-addressed', `--at=${th.addressed.at}`]);
  assert.equal(JSON.parse(ok(F, 'owner', ['thread', 'show', notes.N4.id, '--json'])).status, 'resolved', 'setup: N4 is resolved');
  return {};
}
