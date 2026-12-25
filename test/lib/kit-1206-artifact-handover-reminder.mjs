// kit-1206: test/artifact-handover-reminder.test.mjs's world, shared by its files (test/artifact-handover-reminder.test.mjs, test/artifact-handover-reminder.hand.test.mjs, test/artifact-handover-reminder.later.test.mjs, test/artifact-handover-reminder.card.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { J, FRAMES, VIEWER_UP, CLOSED } from '../fixtures/artifact-viewer/harness.mjs';

export const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VIEWER_A = path.join(HERE, 'fixtures/artifact-viewer/viewer-a');

// The card shown (in the page, drawn, not hidden), and what it says.
export const REMIND = "(() => { const r = document.getElementById('av-remind'); return !!r && !r.hidden && r.getBoundingClientRect().height > 0; })()";
export const SAYS = `(() => { const r = document.getElementById('av-remind'); if (!r) return null; return {
  shown: ${REMIND}, role: r.getAttribute('role'), live: r.getAttribute('aria-live'),
  tx: r.querySelector('.tx')?.textContent ?? null,
  later: document.getElementById('av-remind-later')?.textContent ?? null,
  hand: document.getElementById('av-remind-hand')?.textContent ?? null,
  err: document.getElementById('e-avr')?.textContent ?? '',
  focusIn: r.contains(document.activeElement) }; })()`;


export async function world(t, opts = {}, H) {
  const { F, PV, T, visit, sub } = await H(t);

  // A draft of viewer-a in the fixture's worktree w (a plain folder: S5), and n open notes on it, each on
  // a point of its own (one subject per spot).
  let spot = 0;
  const draft = (w) => {
    const to = path.join(F.old, '.worktrees', w, 'docs/devteam/project/artifacts/viewer-a');
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(VIEWER_A, to, { recursive: true });
    // a copy identical to main's is not a draft the Library lists (draftArtifacts): one byte of its own
    fs.appendFileSync(path.join(to, 'index.html'), `\n<!-- the draft in ${w} -->\n`);
  };
  const note = (w, title = 'A note') => {
    spot++;
    const out = F.owner(['thread', 'new', title, '--subject', J({ kind: 'artifact', slug: 'viewer-a', at: w, path: 'index.html', point: { x: 20 + (spot % 40) * 9, y: 20 + Math.floor(spot / 40) * 9 } })]);
    return out.split('\n')[0].trim();
  };
  const version = (w, n) => { if (opts.make && !opts.make.includes(w)) { spot += n; return Array(n).fill(null); } draft(w); return Array.from({ length: n }, (_, i) => note(w, `Note ${i + 1} on ${w}`)); };
  const V_REM = version('plan-rem', 2);
  version('rem-one', 1);
  version('rem-x', 2);
  const V_SUP = version('rem-sup', 2);
  const V_HOLD = version('rem-hold', 2);
  const V_QUIET = version('rem-quiet', 3);
  version('rem-bar', 2);
  version('rem-busy', 2);
  version('ch-01-tidy-docs', 2);
  version('plan-gone', 2);
  version('rem-u1', 1);
  version('rem-u2', 1);
  const [RES] = version('rem-res', 1);
  const [CARD] = version('rem-card', 1);
  if (RES) F.owner(['thread', 'resolve', RES, '--outcome', 'Bigger now']);

  // The viewer opened on viewer-a's draft in w (a new entry), up, its lens ready and the threads read.
  const openW = async (V, w) => {
    await V.p.ev(`location.hash = ${J(`#artifact/wt/${w}/viewer-a`)}; void 0`);
    await V.soon(`${VIEWER_UP} && TS.kind === 'artifact' && TS.slug === 'viewer-a' && TS.at === ${J(w)} && TS.ready && TL.have > 0`, `setup: the viewer up on viewer-a@${w}`);
    await V.p.ev(FRAMES);
  };
  // the page's threads hold every id in ids (read now, not at the page's next 5 s poll)
  const hasThreads = async (V, ids) => {
    await V.p.ev('tlRefresh(); void 0');
    await V.soon(`${J(ids)}.every((id) => TL.threads.some((t) => t.id === id))`, `setup: the page has read ${ids.join(', ')}`);
  };
  // Every fetch through a wrapper: POST bodies kept in __posts; a stub per action (window.__stub[action]
  // = {status, body, ms}); /api/threads rows with window.__over[id]'s fields laid over them.
  const wrap = (V) => V.p.ev(`(() => {
    if (window.__wrapped) return true;
    window.__wrapped = true; window.__posts = []; window.__stub = {}; window.__over = {}; window.__pushes = 0;
    const push = History.prototype.pushState;
    History.prototype.pushState = function () { window.__pushes++; return push.apply(this, arguments); };
    const f = window.fetch.bind(window);
    window.fetch = async (u, o = {}) => {
      const url = String(u);
      if ((o.method || 'GET').toUpperCase() === 'POST') {
        let body = null; try { body = JSON.parse(o.body); } catch {}
        const action = url.replace(/^.*\\/api\\//, '').split('?')[0];
        window.__posts.push({ action, body });
        const s = window.__stub[action];
        if (s) { if (s.ms) await new Promise((r) => setTimeout(r, s.ms)); return new Response(JSON.stringify(s.body), { status: s.status || 200, headers: { 'content-type': 'application/json' } }); }
        return f(u, o);
      }
      const r = await f(u, o);
      if (!/\\/api\\/threads(\\?|$)/.test(url) || !Object.keys(window.__over).length) return r;
      const j = await r.json();
      const rows = Array.isArray(j) ? j : j.threads;
      for (const x of rows ?? []) if (window.__over[x.id]) Object.assign(x, window.__over[x.id]);
      return new Response(JSON.stringify(j), { status: r.status, headers: { 'content-type': 'application/json' } });
    };
    return true;
  })()`);
  // fields laid over thread id's row, and the page's threads re-read until they show
  const over = async (V, id, fields) => {
    await wrap(V);
    await V.p.ev(`window.__over[${J(id)}] = ${J(fields)}; tlRefresh(); void 0`);
    await V.soon(`TL.threads.some((t) => t.id === ${J(id)} && ${J(Object.keys(fields))}.every((k) => JSON.stringify(t[k] ?? null) === JSON.stringify(${J(fields)}[k] ?? null)))`, `setup: the row of ${id} shows its laid fields`);
  };
  // a real press on the dashboard's element #id, at its centre
  const pressId = async (V, id) => {
    const at = await V.p.ev(`(() => { const b = document.getElementById(${J(id)}); if (!b) return null; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, top: !!document.elementFromPoint(x, y)?.closest('#' + ${J(id)}) }; })()`);
    assert.ok(at, `setup: #${id} is not in the page`);
    assert.ok(at.top, `setup: #${id} is covered`);
    await V.press(at.x, at.y, id);
  };
  // A real press on a decision in the viewer's bar (#av-handover). kit-145's guard (avStep.press) takes a pointer press
  // on one only once it has sat in the same box, uncovered, for ASK_ARM_MS (1 s) by the page's own frames, a frame gap
  // over 250 ms starting that second again; any other press it stops before the page's listeners (and WATCH's) see
  // it. The bar is drawn as the viewer comes up, so a press straight after openW is always stopped, and on a loaded
  // box the 1 s retry of V.press can be too (rem2). So: pressed once the page's guard says it has settled (kit-145's
  // own LIVE, fixtures/artifact-notes-viewer), and again, once settled again, if a stalled frame began its second anew.
  const ARMED = (id) => `(() => { const el = document.getElementById(${J(id)}); return !!el && performance.now() - avStep.press.last <= 250 && [...avStep.press.seen.values()].some((r) => r.el === el && avStep.settled(r)); })()`;
  const pressArmed = async (V, id) => {
    for (let k = 0; k < 6; k++) {
      await V.soon(ARMED(id), `setup: #${id} settled, by kit-145's press guard`);
      const at = await V.p.ev(`(() => { const b = document.getElementById(${J(id)}), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, top: !!document.elementFromPoint(x, y)?.closest('#' + ${J(id)}) }; })()`);
      assert.ok(at.top, `setup: #${id} is covered`);
      const n = await V.p.ev('window.__clicks.length');
      await V.p.move(at.x, at.y);
      await V.p.clickAt(at.x, at.y);
      if (await V.settle(`window.__clicks.slice(${n}).includes(${J(id)})`, 1500)) return;
      t.diagnostic(`the press on #${id} once settled never reached the page: pressed again once it settles`);
    }
    assert.fail(`setup: six presses on #${id}, each once it had settled, never reached the page`);
  };
  const closeBy = async (V, kind) => {
    if (kind === 'back') await V.p.ev('history.back(); void 0');
    else if (kind === 'link') await V.p.ev("location.hash = '#board'; void 0");
    else await V.close(kind);
    await V.settle(CLOSED, 3000);
    assert.equal(await V.p.ev(CLOSED), true, `setup: the viewer closed (${kind})`);
  };
  const shownSoon = async (V, what) => { await V.settle(REMIND, 3000); const s = await V.p.ev(SAYS); assert.ok(s?.shown, `${what}: #av-remind is not shown`); return s; };
  const notShown = async (V, what) => { await V.settle(REMIND, 1000); assert.equal(await V.p.ev(REMIND), false, `${what}: #av-remind is shown`); };
  const TWO_REM = "2 notes on Viewer A aren't handed over. plan-rem, the session drawing it, won't start on them until you do.";

  // R1: a close the page can't stop (Back, a link) shows it, its words, and it takes no focus. A close the viewer
  // owns (X, both Escapes, the scrim) asks first instead (kit-937's #av-ask): the viewer stays and no card shows.
  const ASK = "(() => { const d = document.getElementById('av-ask'); return !!d && !d.hidden && d.getBoundingClientRect().height > 0; })()";


  // R13 (kit-916): the guard's words ("That moved just now. Press again in a second.", #av-held) and View only's
  // (#view-only-toast) never cover the card's buttons while it shows, at 1280 and 375 px wide, and stay inside the
  // window. A sampler in the page reads, every frame once the frame's own callbacks have run (what is drawn),
  // whether either message's box meets I'll come back's or Hand over's, or leaves the window. Three ways in, each its own
  // case: (a) held, as the card appears; (b) View only's words up, then the card comes up under them; (c) View
  // only, pressed on the card's own Hand over.
  const SAMPLE = `(() => {
    window.__hits = []; window.__out = []; window.__seen = { 'av-held': 0, 'view-only-toast': 0 }; window.__sampling = true;
    const box = (e) => { if (!e || e.hidden || getComputedStyle(e).display === 'none') return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
    const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const tick = () => {
      if (!window.__sampling) return;
      const c = document.getElementById('av-remind');
      if (c && !c.hidden) for (const id of ['av-held', 'view-only-toast']) {
        const m = box(document.getElementById(id));
        if (!m) continue;
        window.__seen[id]++;
        if (m.top < 0 || m.left < 0 || m.right > innerWidth || m.bottom > innerHeight) window.__out.push([id, Math.round(m.top), Math.round(m.bottom)]);
        for (const b of ['av-remind-later', 'av-remind-hand']) { const r = box(document.getElementById(b)); if (r && meet(m, r)) window.__hits.push([id, b, Math.round(m.top), Math.round(m.bottom), Math.round(r.top), Math.round(r.bottom)]); }
      }
      requestAnimationFrame(() => setTimeout(tick));
    };
    requestAnimationFrame(() => setTimeout(tick));
    return true;
  })()`;
  const SAMPLED = '(() => { window.__sampling = false; return { hits: window.__hits.slice(0, 3), n: window.__hits.length, out: window.__out.slice(0, 3), seen: window.__seen }; })()';
  // the close as the X's own first way (the entry replaced by the page, then routed): the card comes up in this turn
  const CLOSE_NOW = "history.replaceState({ page: '#library', depth: 0, openedHere: false }, '', '#library'); route();";
  const STUB = "window.__stub['artifact-handoff'] = { status: 200, body: { to: 'supervisor', typed: false, count: 2 } };";
  // (kept at view through the page's polls, as R4b (d) does)
  const VIEW = `${STUB} window.__vo = viewOnly; viewOnly = () => window.__vo('view'); viewOnly(); void 0`;
  const clear = (s, id, what, w) => {
    assert.ok(s.seen[id] > 0, `setup: R13 ${w} ${what} showed with the card (${J(s)})`);
    assert.deepEqual(s.hits, [], `R13: at ${w} px ${what} never meet the card's buttons (${s.n} frames)`);
    assert.deepEqual(s.out, [], `R13: at ${w} px ${what} stay inside the window`);
  };

  // R9-R12: the thread code, called in the page on rows shaped like kit-143's views.
  const T0 = '2026-11-20T10:00:00.000Z';
  const row = (o = {}) => ({ id: 't-20261120-100000000-owner', title: 'A note', subject: { kind: 'artifact', slug: 'viewer-a', at: 'plan-rem', path: 'index.html', point: { x: 5, y: 5 } }, status: 'open', outcome: null, ready: null, turns: [{ id: 'u-1', by: 'owner', at: T0, text: 'Make it bigger', refs: [], question: null, files: [] }], questions: [], waiting: 'owner', created_at: T0, resolved_at: null, activity_at: T0, first_reply_ms: null, handed: null, addressed: null, check: null, shot: null, noshot: null, unready: null, frame: null, source: null, ...o });
  const withRow = (to, extra = {}) => row({ handed: { to, at: T0 }, waiting: 'session', with: to, ...extra });
  const plain = row({ subject: null, waiting: 'owner' });
  const ev = (V, js) => V.p.ev(`(() => { ${js} })()`);
  const where = (V, r) => ev(V, `const d = document.createElement('ul'); d.innerHTML = thRow(${J(r)}, new Map()); return d.querySelector('.th-where')?.textContent ?? null;`);

  return { F, PV, T, visit, sub, spot, draft, note, version, V_REM, V_SUP, V_HOLD, V_QUIET, RES, CARD, openW, hasThreads, wrap, over, pressId, ARMED, pressArmed, closeBy, shownSoon, notShown, TWO_REM, ASK, SAMPLE, SAMPLED, CLOSE_NOW, STUB, VIEW, clear, T0, row, withRow, plain, ev, where };
}
