// kit-1206: test/artifact-close-ask.test.mjs's world, shared by its files (test/artifact-close-ask.test.mjs, test/artifact-close-ask.answers.test.mjs, test/artifact-close-ask.hold.test.mjs, test/artifact-close-ask.link.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { J, FRAMES, VIEWER_UP, CLOSED } from '../fixtures/artifact-viewer/harness.mjs';
import { PORTS, startDashboard, until } from './kit.mjs';


// A page of the two-page artifact: a link to the other page, and its own word of where the link is (as
// the harness's fixtures say it), so V.frameClick can press it.
export const PAGE = (me, other, title) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body { margin: 0; font: 16px/1.4 sans-serif; } #to-${other} { position: absolute; display: block; box-sizing: border-box; left: 40px; top: 160px; width: 160px; height: 32px; }</style></head>
<body><h1>${title}</h1><a id="to-${other}" href="${other === 'a' ? 'index.html' : 'b.html'}">To ${other}</a>
<script>
const rects = () => { const r = document.getElementById('to-${other}').getBoundingClientRect(); return { 'to-${other}': { x: r.left, y: r.top, w: r.width, h: r.height } }; };
const say = () => parent.postMessage({ own: 'at', page: 'two-pages/${me === 'a' ? 'index' : 'b'}.html', hash: location.hash, rects: rects() }, '*');
addEventListener('load', () => { say(); requestAnimationFrame(() => requestAnimationFrame(say)); });
addEventListener('resize', say);
</script></body></html>`;

// The ask: up (drawn, not hidden), and what it says
export const ASK = "(() => { const d = document.getElementById('av-ask'); return !!d && !d.hidden && d.getBoundingClientRect().height > 0; })()";
export const ASKS = `(() => { const d = document.getElementById('av-ask'); if (!d) return null; return {
  shown: ${ASK}, role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'),
  head: document.getElementById('av-ask-h')?.textContent ?? null, tx: document.getElementById('av-ask-tx')?.textContent ?? null,
  buttons: [...d.querySelectorAll('button')].map((b) => b.textContent), err: document.getElementById('e-ava')?.textContent ?? '',
  focus: document.activeElement?.id ?? null, focusIn: d.contains(document.activeElement), up: ${VIEWER_UP} }; })()`;
// kit-148's card, and its words
export const REMIND = "(() => { const r = document.getElementById('av-remind'); return !!r && !r.hidden && r.getBoundingClientRect().height > 0; })()";
export const CARD = "(() => { const r = document.getElementById('av-remind'); return { shown: " + REMIND + ", tx: r?.querySelector('.tx')?.textContent ?? null, later: document.getElementById('av-remind-later')?.textContent ?? null, err: document.getElementById('e-avr')?.textContent ?? '' }; })()";
export const POSTS = "window.__posts.filter((p) => p.action === 'artifact-handoff').map((p) => p.body)";
export const HELD = "(() => { const e = document.getElementById('av-held'); return !!e && !e.hidden && e.textContent === 'That moved just now. Press again in a second.'; })()";
export const BUTTONS = ['Keep annotating', "I'll come back", 'Hand over and close'];


export async function world(t, opts = {}, H) {
  const { F, PV, visit, sub } = await H(t);

  // two-pages landed on main, with three open notes (two on index.html, one on b.html)
  const art = (root) => {
    const dir = path.join(root, 'docs/devteam/project/artifacts/two-pages');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'artifact.json'), J({ v: 1, title: 'Two pages', summary: 'Two pages that link to each other', by: 'supervisor', for: [] }));
    fs.writeFileSync(path.join(dir, 'index.html'), PAGE('a', 'b', 'Page A'));
    fs.writeFileSync(path.join(dir, 'b.html'), PAGE('b', 'a', 'Page B'));
    return dir;
  };
  art(F.old);
  F.g(['add', '-A', 'docs'], F.old);
  F.g(['commit', '-qm', 'artifact two-pages'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  let spot = 0;
  const note = (at, p = 'index.html', title = 'A note') => {
    spot++;
    return F.owner(['thread', 'new', title, '--subject', J({ kind: 'artifact', slug: 'two-pages', at, path: p, point: { x: 20 + (spot % 40) * 9, y: 20 + Math.floor(spot / 40) * 9 } })]).split('\n')[0].trim();
  };
  const MAIN = [note('main'), note('main'), note('main', 'b.html')];
  // a draft of two-pages in the fixture's worktree w (one byte of its own, so the Library lists it) and n notes on it
  const version = (w, n) => { if (opts.make && !opts.make.includes(w)) { spot += n; return Array(n).fill(null); }
    const dir = art(path.join(F.old, '.worktrees', w));
    fs.appendFileSync(path.join(dir, 'index.html'), `\n<!-- the draft in ${w} -->\n`);
    return Array.from({ length: n }, () => note(w));
  };
  const V_PLAN = version('plan-ask', 2);
  version('ask-one', 1);
  version('ask-guard', 2);
  version('ask-refuse', 2);
  const V_HOLD = version('ask-hold', 2);
  const V_HOLD2 = version('ask-hold2', 2);
  version('ask-keep', 2);
  version('ask-vo', 2);
  version('ask-narrow', 2);
  version('ask-moved', 2);
  version('ask-focus', 2);

  // The viewer opened on two-pages at w (main, or a draft), up, its lens ready and its notes read.
  const openAt = async (V, w, ids = []) => {
    await V.p.ev(`location.hash = ${J(w === 'main' ? '#artifact/main/two-pages' : `#artifact/wt/${w}/two-pages`)}; void 0`);
    await V.soon(`${VIEWER_UP} && TS.kind === 'artifact' && TS.slug === 'two-pages' && TS.at === ${J(w)} && TS.ready && TL.have > 0`, `setup: the viewer up on two-pages@${w}`);
    if (ids.length) { await V.p.ev('tlRefresh(); void 0'); await V.soon(`${J(ids)}.every((id) => TL.threads.some((t) => t.id === id))`, `setup: the page has read ${ids.join(', ')}`); }
    await V.soon("!document.getElementById('av-handover').hidden", 'setup: the bar shows Hand over');
    await V.p.ev(FRAMES);
  };
  // Every fetch through a wrapper: POST bodies in __posts; a stub per action (window.__stub[action] = {status, body, ms}).
  const wrap = (V) => V.p.ev(`(() => {
    if (window.__wrapped) return true;
    window.__wrapped = true; window.__posts = []; window.__stub = {};
    const f = window.fetch.bind(window);
    window.fetch = async (u, o = {}) => {
      if ((o.method || 'GET').toUpperCase() !== 'POST') return f(u, o);
      let body = null; try { body = JSON.parse(o.body); } catch {}
      const action = String(u).replace(/^.*\\/api\\//, '').split('?')[0];
      window.__posts.push({ action, body });
      const s = window.__stub[action];
      if (!s) return f(u, o);
      if (s.ms) await new Promise((r) => setTimeout(r, s.ms));
      return new Response(JSON.stringify(s.body), { status: s.status || 200, headers: { 'content-type': 'application/json' } });
    };
    return true;
  })()`);
  // a real press on the dashboard's element #id, at its centre, uncovered
  const centre = (V, id) => V.p.ev(`(() => { const b = document.getElementById(${J(id)}); if (!b) return null; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, top: !!document.elementFromPoint(x, y)?.closest('#' + ${J(id)}) }; })()`);
  const pressId = async (V, id) => {
    const at = await centre(V, id);
    assert.ok(at, `setup: #${id} is not in the page`);
    assert.ok(at.top, `setup: #${id} is covered`);
    await V.press(at.x, at.y, id);
  };
  // a press on a control kit-145's guard holds, once the guard says it has settled (as kit-148's R4b does)
  const ARMED = (id) => `(() => { const el = document.getElementById(${J(id)}); return !!el && performance.now() - avStep.press.last <= 250 && [...avStep.press.seen.values()].some((r) => r.el === el && avStep.settled(r)); })()`;
  const pressArmed = async (V, id) => {
    for (let k = 0; k < 6; k++) {
      await V.soon(ARMED(id), `setup: #${id} settled, by kit-145's press guard`);
      const at = await centre(V, id);
      assert.ok(at.top, `setup: #${id} is covered`);
      const n = await V.p.ev('window.__clicks.length');
      await V.p.move(at.x, at.y);
      await V.p.clickAt(at.x, at.y);
      if (await V.settle(`window.__clicks.slice(${n}).includes(${J(id)})`, 1500)) return;
      t.diagnostic(`the press on #${id} once settled never reached the page: pressed again once it settles`);
    }
    assert.fail(`setup: six presses on #${id}, each once it had settled, never reached the page`);
  };
  // A close the viewer owns, as the owner makes it; then the ask, up within 3 s, read
  const askedBy = async (V, kind, what) => {
    await V.close(kind);
    await V.settle(ASK, 3000);
    const s = await V.p.ev(ASKS);
    assert.ok(s?.shown, `${what}: #av-ask is not shown after ${kind} (the viewer ${(await V.p.ev(CLOSED)) ? 'closed' : 'is up'})`);
    return s;
  };
  const noAsk = async (V, what) => { await V.settle(ASK, 1000); assert.equal(await V.p.ev(ASK), false, `${what}: #av-ask is shown`); };
  const noCard = async (V, what) => { await V.settle(REMIND, 1000); assert.equal(await V.p.ev(REMIND), false, `${what}: kit-148's card is shown`); };
  const MAIN_TX = "3 notes on Two pages aren't handed over yet. The supervisor won't start on them until you do.";


  // ---- A8: the focus put back (kit-976) ----
  // The Tab round (A1) is the keydown trap's; this is the focusout handler's: a focus that leaves the ask
  // any other way (a click on its own text, which has nothing to take the focus; the focus sent to the
  // page body, as a script's blur does) comes back inside it. A click outside it takes it away (A5 veil),
  // so the page body is reached by the focus, not by a click.
  const INSIDE = "document.getElementById('av-ask').contains(document.activeElement)";
  const ON = "(document.activeElement?.id || document.activeElement?.tagName || null)";
  return { F, PV, visit, sub, art, spot, note, MAIN, version, V_PLAN, V_HOLD, V_HOLD2, openAt, wrap, centre, pressId, ARMED, pressArmed, askedBy, noAsk, noCard, MAIN_TX, INSIDE, ON };
}

export async function hub(t, opts = {}, H, w) {
  const { F, visit } = w;
  // ---- A1: the owner's path, in the hub's frame ----
  // a second dashboard on a port of the block the hub scans, so the hub frames it
  let hd = null, hport = 0;
  for (let k = 1; k <= 25 && !hd; k++) {
    const d = startDashboard(F.old, F.env({}), ['--port', String(PORTS + k)]);
    await until(() => /dashboard on http/.test(d.out()) || d.p.exitCode !== null || d.p.signalCode !== null, 'a dashboard in the hub block');
    if (/dashboard on http/.test(d.out())) { hd = d; hport = PORTS + k; } else await d.stop();
  }
  assert.ok(hd, 'setup: a dashboard on a port the hub scans'); await until(async () => (await fetch(`http://127.0.0.1:${hport}/api/data`).then((r) => r.json()).catch(() => null))?.library?.artifacts?.some((a) => a.slug === 'two-pages' && a.at === 'main'), "the second dashboard's data listing two-pages");
  t.after(() => hd.stop());
  const IN_HUB = `http://127.0.0.1:${hport}`, HUB = `http://127.0.0.1:${PORTS}`;
  const name = await until(async () => {
    const l = await fetch(`${HUB}/instances.json`, { headers: { 'sec-fetch-site': 'same-origin' } }).then((r) => r.json()).catch(() => null);
    return l?.instances?.find((x) => Number(x.port) === hport)?.name ?? null;
  }, 'the hub listing the second dashboard');
  const inHub = (w = 1534, h = 740) => visit('#library', { hub: `${HUB}/#${encodeURIComponent(name)}/library`, inHub: IN_HUB, width: w, height: h });
  // in the frame: index -> b -> index -> b -> index, by the pages' own links (two moves out, and the link back, twice)
  const moves = async (V) => {
    for (const [id, to] of [['to-b', 'b.html'], ['to-a', 'index.html'], ['to-b', 'b.html'], ['to-a', 'index.html']]) await V.frameClick(id, `two-pages/${to}`);
  };
  return { hd, hport, IN_HUB, HUB, name, inHub, moves };
}
