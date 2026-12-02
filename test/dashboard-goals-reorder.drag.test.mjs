import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { activeOf, card, dashOrderActs, focusOf, openOn, order, pause, reorderFixture, settled } from './lib/dashboard-goals-reorder-fixture.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };

// A mouse event at x, y with the left button held (buttons 1) or let go (0)
const mouse = (p, type, x, y, buttons) => p.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, ...(type === 'mouseMoved' ? {} : { clickCount: 1 }) });
// The centres of what the selectors find, read in one go after one scroll of the goals list into view
// (no scrolling after, so the points stay true)
// Counts, in window.__clicks, every click that reaches the document in the bubble phase (so reaches a card
// and the page's card-open handler); the drag's swallow stops one in the capture phase, before any of that.
const countClicks = (p) => p.ev(`(() => { window.__clicks = []; document.addEventListener('click', (e) => window.__clicks.push(e.target?.closest?.('[data-goal-card]')?.dataset.goalCard ?? e.target?.tagName ?? '?')); })()`);
const centres = (p, sels) => p.ev(`(() => {
  document.querySelector('#goals-list').scrollIntoView({ block: 'start' });
  return ${JSON.stringify(sels)}.map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
})()`);

test('dragging a goal by its grip', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-goals-reorder-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env, ids, dt } = reorderFixture(base);
  const { A, B, C, D } = ids;
  const { p, soon, port, go, reload } = await openOn(later, root, env);
  const shows = (ids, what) => soon(`JSON.stringify([...document.querySelectorAll('#goals .card.goal[data-subject]')].map((c) => c.dataset.subject.replace(/^goal:/, ''))) === ${JSON.stringify(JSON.stringify(['upkeep', ...ids]))}`, what);
  const fresh = async () => {
    dt(['goal', 'order', A, B, C, D], null);
    await go('#goals');
    await shows([A, B, C, D], 'the cards in the order A, B, C, D');
    await settled(p, port, [A, B, C, D], 'the order put back');
  };

  await t.test('dragging a grip reorders with one post, opens no peek, and persists', async () => {
    await fresh();
    const acts = dashOrderActs(root);
    await countClicks(p);
    const [from, to] = await centres(p, [`${card(C)} .goal-grip`, card(A)]);
    await mouse(p, 'mouseMoved', from.x, from.y, 0);
    await mouse(p, 'mousePressed', from.x, from.y, 1);
    assert.equal(await p.ev(`document.querySelector(${JSON.stringify(card(C))}).classList.contains('dragging')`), true, 'the dragged card is marked');
    for (let i = 1; i <= 5; i++) await mouse(p, 'mouseMoved', from.x + ((to.x - from.x) * i) / 5, from.y + ((to.y - from.y) * i) / 5, 1);
    assert.deepEqual(await order(p), ['upkeep', C, A, B, D], 'the live preview, before the drop');
    assert.equal((await p.ev('window.__orders')).length, 0, 'nothing posted before the drop');
    await mouse(p, 'mouseReleased', to.x, to.y, 0);
    await pause(300);
    assert.deepEqual(await p.ev('window.__clicks'), [], "the release's click reached nothing (swallowed)");
    await settled(p, port, [C, A, B, D], 'the order after the drag');
    await shows([C, A, B, D], 'the cards after the drag');
    assert.deepEqual(await p.ev('window.__orders'), [{ ids: [C, A, B, D] }], 'one post, the whole order');
    assert.equal(dashOrderActs(root), acts + 1, 'one goal-order act by the owner on the dashboard');
    const pri = (id) => JSON.parse(dt(['goal', 'show', id, '--json'])).priority;
    assert.deepEqual([pri(C), pri(A), pri(B)], [1, 2, 3], 'the priorities saved');
    assert.equal(await p.ev('location.hash'), '#goals', 'the release opened no peek');
    assert.equal(await p.ev(`document.querySelectorAll('#goals .card.goal.dragging').length`), 0, 'no card left marked');
    assert.deepEqual(await focusOf(p), { grip: C }, "focus on the dragged card's handle");
    await reload();
    await shows([C, A, B, D], 'the cards after reload');
    assert.deepEqual(await order(p), ['upkeep', C, A, B, D]);
  });

  // A drop that changes the order replaces the list in the release itself (the save's redraw), and Chrome then
  // makes no click at all. A moved drag dropped in place keeps its nodes: its release does make a click (on
  // the grip, which holds the pointer), and the drop's swallow is what stops it.
  await t.test('a moved drag dropped in place posts nothing, and its click reaches nothing', async () => {
    await fresh();
    await countClicks(p);
    const [from] = await centres(p, [`${card(C)} .goal-grip`]);
    await mouse(p, 'mouseMoved', from.x, from.y, 0);
    await mouse(p, 'mousePressed', from.x, from.y, 1);
    for (let i = 1; i <= 4; i++) await mouse(p, 'mouseMoved', from.x + 6 * i, from.y, 1);
    assert.deepEqual(await order(p), ['upkeep', A, B, C, D], 'no preview: the pointer stayed on C');
    await mouse(p, 'mouseReleased', from.x + 24, from.y, 0);
    await pause(500);
    assert.deepEqual(await p.ev('window.__clicks'), [], "the release's click reached nothing (swallowed)");
    assert.deepEqual(await p.ev('window.__orders'), [], 'no post');
    assert.equal(await p.ev('location.hash'), '#goals', 'no peek');
    assert.deepEqual(await order(p), ['upkeep', A, B, C, D], 'the order unchanged');
    assert.equal(await p.ev(`document.querySelectorAll('#goals .card.goal.dragging').length`), 0, 'no card left marked');
  });

  await t.test('Escape cancels a drag, and only the drag', async () => {
    await fresh();
    // the Threads panel open over the page: the page's own Escape closes it
    await go('#goals?th=inbox');
    const PANEL = "document.body.classList.contains('threads-open')";
    await soon(`${PANEL} && getComputedStyle(document.getElementById('threads')).transform === 'none' && document.querySelectorAll('#goals .goal-grip').length === 4`, 'the Threads panel open over the goals, at rest');
    // the page beside it laid out anew: B's grip where it was a moment ago
    const gripAt = `JSON.stringify(document.querySelector(${JSON.stringify(`${card(B)} .goal-grip`)}).getBoundingClientRect())`;
    for (let last = null, n = 0, i = 0; n < 3 && i < 60; i++) { await pause(150); const now = await p.ev(gripAt); n = now === last ? n + 1 : 0; last = now; }
    const [from, over] = await centres(p, [`${card(B)} .goal-grip`, card(C)]);
    await mouse(p, 'mouseMoved', from.x, from.y, 0);
    await mouse(p, 'mousePressed', from.x, from.y, 1);
    for (let i = 1; i <= 3; i++) await mouse(p, 'mouseMoved', from.x + ((over.x - from.x) * i) / 3, from.y + ((over.y - from.y) * i) / 3, 1);
    assert.deepEqual(await order(p), ['upkeep', A, C, B, D], 'the live preview');
    await p.key('Escape');
    assert.deepEqual(await order(p), ['upkeep', A, B, C, D], 'Escape puts the cards back at once');
    await mouse(p, 'mouseReleased', over.x, over.y, 0);
    await p.ev('load({ force: true })');
    const n = await p.ev('window.__polls');
    await soon(`window.__polls > ${n}`, 'one more poll');
    assert.deepEqual(await p.ev('window.__orders'), [], 'no post');
    assert.deepEqual(await order(p), ['upkeep', A, B, C, D], 'the order unchanged');
    assert.deepEqual(activeOf(await (await fetch(`http://127.0.0.1:${port}/api/data`)).json()), [A, B, C, D], "the server's order unchanged");
    assert.equal(await p.ev(PANEL), true, "the drag's Escape left the Threads panel open");
    assert.equal(await p.ev('location.hash'), '#goals?th=inbox', 'Escape closed and opened nothing');
    assert.equal(await p.ev(`document.querySelectorAll('#goals .card.goal.dragging').length`), 0, 'no card left marked');
    // with no drag, Escape is the page's again: it closes the panel
    await p.key('Escape');
    await soon(`!${PANEL} && location.hash === '#goals'`, 'a second Escape, no drag: the panel closed');
  });

  await t.test('a cancelled drag opens no peek where it is released', async () => {
    await fresh();
    // B's grip, and a point on B's card body: nothing there but the card (a click there opens its peek)
    const [from, box] = await p.ev(`(() => {
      document.querySelector('#goals-list').scrollIntoView({ block: 'start' });
      const g = document.querySelector(${JSON.stringify(`${card(B)} .goal-grip`)}).getBoundingClientRect();
      const c = document.querySelector(${JSON.stringify(card(B))}).getBoundingClientRect();
      return [{ x: g.left + g.width / 2, y: g.top + g.height / 2 }, { left: c.left, top: c.top, width: c.width, height: c.height }];
    })()`);
    const body = await p.ev(`(() => {
      const c = document.querySelector(${JSON.stringify(card(B))});
      for (let fy = 0.5; fy < 0.95; fy += 0.05) for (let fx = 0.3; fx < 0.95; fx += 0.05) {
        const x = ${box.left} + ${box.width} * fx, y = ${box.top} + ${box.height} * fy;
        const el = document.elementFromPoint(x, y);
        if (el && c.contains(el) && !el.closest('button, a, summary, details, input, textarea, select, label')) return { x, y };
      }
      return null;
    })()`);
    assert.ok(body, "a plain point on B's card body");
    await countClicks(p);
    // press, move a little within B's card (not over another), Escape, release on the body
    await mouse(p, 'mouseMoved', from.x, from.y, 0);
    await mouse(p, 'mousePressed', from.x, from.y, 1);
    for (let i = 1; i <= 4; i++) await mouse(p, 'mouseMoved', from.x + ((body.x - from.x) * i) / 4, from.y + ((body.y - from.y) * i) / 4, 1);
    assert.deepEqual(await order(p), ['upkeep', A, B, C, D], 'no preview: the pointer stayed on B');
    await p.key('Escape');
    await mouse(p, 'mouseReleased', body.x, body.y, 0);
    await pause(500);
    assert.deepEqual(await p.ev('window.__clicks'), [], "the release's click reached nothing (swallowed)");
    assert.equal(await p.ev('location.hash'), '#goals', 'the release opened no peek');
    assert.deepEqual(await p.ev('window.__orders'), [], 'no post');
    // the same point, a plain click: it does open B's peek (so the release above was a click that would have)
    await mouse(p, 'mousePressed', body.x, body.y, 1);
    await mouse(p, 'mouseReleased', body.x, body.y, 0);
    await soon(`location.hash !== '#goals'`, "a plain click on B's card body opens its peek");
  });
});
