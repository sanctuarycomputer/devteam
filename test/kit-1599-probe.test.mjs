// kit-1599 scratch probe, never committed: is a press on a round's row lost when it comes as soon as the row is there?
// Mode real: CDP press straight after the row exists (as 9d). Mode instant: the page itself clicks the row
// the moment it is first drawn (no Chrome input involved, so a loss there is the page's own race).
import test from 'node:test';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { FAQ, OLD } from './fixtures/artifact-annotations-e2e/stack.mjs';
import { roundsWorld } from './lib/kit-1209-artifact-annotations-e2e.rounds.mjs';
import * as stack from './fixtures/artifact-annotations-e2e/stack.mjs';

const N = Number(process.env.PROBE_N) || 8;
const row = (key) => `#tl-list [data-nr-row="${key}"]`;
// the row whole on screen, its box the same two frames running
const AT_REST = (sel) => `new Promise((done) => { const box = () => { const r = document.querySelector(${J(sel)})?.getBoundingClientRect(); return r && r.width > 0 && r.left >= 0 && r.right <= innerWidth ? [r.left, r.top].join() : null; }; const was = box(); requestAnimationFrame(() => requestAnimationFrame(() => done(was !== null && was === box()))); })`;
const recorder = (sel, instant) => `(() => {
  if (window !== top) return; const rec = window.__rec = []; const at = () => Math.round(performance.now());
  const name = (e) => e && e.nodeType === 1 ? e.tagName + (e.id ? '#' + e.id : '') + '.' + String(e.className).slice(0, 40) + (e.closest('[data-nr-row]') ? ' IN ' + e.closest('[data-nr-row]').dataset.nrRow : '') : String(e);
  for (const k of ['pointerdown', 'pointerup', 'click']) window.addEventListener(k, (e) => rec.push([at(), k, Math.round(e.clientX), Math.round(e.clientY), name(e.target)]), true);
  for (const k of ['hashchange', 'popstate']) window.addEventListener(k, () => rec.push([at(), k, location.hash]), true);
  let last = '', node = null, done = false;
  const look = (why) => { const r = document.querySelector(${J(sel)}); const b = r && r.getBoundingClientRect(); const s = b ? [b.left, b.top, b.width, b.height].map(Math.round).join() : 'none'; if (s !== last || r !== node) { rec.push([at(), r === node ? 'moved' : 'new-node', s, why]); last = s; node = r; } if (${instant} && r && b.width > 0 && !done) { done = true; rec.push([at(), 'instant click']); r.click(); } };
  new MutationObserver(() => look('mutation')).observe(document, { childList: true, subtree: true });
  const tick = () => { look('frame'); requestAnimationFrame(tick); }; tick();
})()`;

test('probe', { skip: canDrive ? false : 'no chrome', timeout: 280000 }, async (t) => {
  const W = await roundsWorld(t);
  const { F, H, visit, noteOn, handovers } = W;
  for (const [k, y] of [['R1', 80], ['R2', 140], ['R3', 200]]) noteOn(k, { point: { x: 300, y } });
  // round 1 handed over as 9b does it, then two new notes, so the list is 9d's: two rows, the press on the handed one
  const V0 = await visit('#library', { width: 1100, height: 800 });
  await W.openOld(V0);
  await V0.soon(`document.getElementById('av-handover').textContent === 'Hand over (3)'`, 'bar');
  await V0.close('x');
  if (!(await V0.settle(W.ASK, 5000))) throw new Error('setup: no ask on close');
  await W.pressGuarded(V0, 'av-ask-hand');
  let m = []; for (let i = 0; i < 200 && !m.length; i++) { m = handovers(); if (!m.length) await new Promise((r) => setTimeout(r, 100)); }
  noteOn('R4', { point: { x: 300, y: 260 } }); noteOn('R5', { point: { x: 300, y: 320 } });
  const ROW = row(`m:${m[0].id}`);
  for (const MODE of ['rest', 'restrec', 'as9d']) {
  let lost = 0;
  for (let i = 0; i < N; i++) {
    // the blank page first, so the recorder is in place before the dashboard's scripts run
    const V = await visit('#library?th=threads', { width: 1100, height: 800 });
    if (MODE === 'restrec') {
      await V.p.send('Page.addScriptToEvaluateOnNewDocument', { source: recorder(ROW, MODE === 'instant') });
      await V.p.send('Page.reload');
    }
    await V.soon(`${MODE === 'restrec' ? 'Array.isArray(window.__rec)' : 'true'} && !!document.querySelector(${J(ROW)})`, 'row');
    if (MODE !== 'as9d') await V.soon(AT_REST(ROW), 'the row on screen and at rest');
    await V.p.click(ROW);
    const up = await V.settle(`${VIEWER_UP} && !document.getElementById('nr-card')?.hidden && !!document.querySelector('#nr-card textarea[data-nr-text="${W.R.R2}"]')`, 6000);
    if (!up) lost++;
    console.log(`visit ${i}: ${up ? 'opened' : 'LOST'} ${J(await V.p.ev('[location.hash, NR.open, NR.shown, window.__clicks, Math.round(performance.now()), window.__rec ?? null]'))}`);
  }
  console.log(`mode ${MODE}: lost ${lost} of ${N}`);
  }
});
