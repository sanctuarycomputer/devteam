// The goals reordered on the dashboard (kit-234): the Goals page's Active tab draws a drag handle and
// Move up / Move down on each goal's card, never on Upkeep's or a closed goal's. In real headless Chrome
// over a real dashboard on a fixture project seeded with the kit's own commands (skipped where Chrome
// can't run). One top-level test per group, each with its own fixture, dashboard and Chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTS, until } from './lib/kit.mjs';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { SIZES, measureAt } from './lib/measure.mjs';
import { card, openOn, order, pause, reorderFixture, settled, soonIn } from './lib/dashboard-goals-reorder-fixture.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };

test('the reorder controls: on active goal cards only', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-goals-reorder-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env, ids } = reorderFixture(base);
  const { A, B, C, D, M, L } = ids;
  const { p, soon, port, go } = await openOn(later, root, env);
  await go('#goals');
  await settled(p, port, [A, B, C, D], 'the seeded order');

  await t.test('AC1: a handle and Move up / Move down on each goal card, none on Upkeep', async () => {
    await go('#goals');
    await soon(`[${[A, B, C, D].map((x) => JSON.stringify(card(x))).join(', ')}].every((s) => !!document.querySelector(s)) && !!document.querySelector('#goals .card.goal[data-subject="goal:upkeep"]')`, 'the goal cards and Upkeep');
    assert.deepEqual(await order(p), ['upkeep', A, B, C, D]);
    for (const [i, id] of [A, B, C, D].entries()) {
      const c = await p.ev(`(() => {
        const c = document.querySelector(${JSON.stringify(card(id))});
        const grips = [...c.querySelectorAll('.goal-grip')];
        const btn = (d) => { const b = c.querySelectorAll('details.menu .pop [data-goal-move="' + d + '"]'); return { n: b.length, text: b[0]?.textContent.trim(), disabled: b[0]?.disabled, id: b[0]?.dataset.goalId }; };
        return { grips: grips.length, label: grips[0]?.getAttribute('aria-label'), gripId: grips[0]?.dataset.goalGrip, inHead: !!grips[0]?.closest('.card-head'), up: btn('up'), down: btn('down') };
      })()`);
      assert.equal(c.grips, 1, `one handle on card ${i}`);
      assert.ok(c.label.startsWith('Reorder '), `the handle's label: ${c.label}`);
      assert.equal(c.gripId, id);
      assert.ok(c.inHead, 'the handle is in the card head');
      assert.deepEqual(c.up, { n: 1, text: 'Move up', disabled: i === 0, id }, `Move up on card ${i}`);
      assert.deepEqual(c.down, { n: 1, text: 'Move down', disabled: i === 3, id }, `Move down on card ${i}`);
    }
    const up = await p.ev(`(() => { const c = document.querySelector('#goals .card.goal[data-subject="goal:upkeep"]'); return { grips: c.querySelectorAll('.goal-grip').length, moves: c.querySelectorAll('[data-goal-move]').length, card: c.hasAttribute('data-goal-card') }; })()`);
    assert.deepEqual(up, { grips: 0, moves: 0, card: false }, 'Upkeep has no reorder controls');
    assert.equal(await p.ev(`document.querySelectorAll('#goals .goal-grip').length`), 4, 'four handles in all');
    assert.equal(await p.ev(`!!document.querySelector('#goals #e-goal-order.err')`), true, 'the reorder error line on the Active tab');
  });

  await t.test('AC5: a click on a handle, or on Move up, opens no peek', async () => {
    await go('#goals');
    await soon(`!!document.querySelector(${JSON.stringify(`${card(B)} .goal-grip`)})`, "B's handle");
    await p.click(`${card(B)} .goal-grip`);
    await pause(400);
    assert.equal(await p.ev('location.hash'), '#goals', 'a click on the handle keeps #goals');
    // Move up, held and refused (once saving exists): the fixture's order is unchanged
    await p.ev('window.__holdOrder = true');
    await p.click(`${card(B)} details.menu > summary`);
    await soon(`!!document.querySelector(${JSON.stringify(`${card(B)} details.menu[open]`)})`, "B's menu open");
    await p.click(`${card(B)} [data-goal-move="up"]`);
    await pause(400);
    assert.equal(await p.ev('location.hash'), '#goals', 'a click on Move up keeps #goals');
    await soon('!!window.__held', 'the Move up post, held');
    await p.ev("window.__held.resolve(false, 400, { error: 'x' })");
    await p.ev('window.__holdOrder = false');
    await settled(p, port, [A, B, C, D], 'the order after a refused move');
    await soon(`JSON.stringify([...document.querySelectorAll('#goals .card.goal[data-subject]')].map((c) => c.dataset.subject.replace(/^goal:/, ''))) === ${JSON.stringify(JSON.stringify(['upkeep', A, B, C, D]))}`, 'the cards back in the fixture order');
  });

  await t.test('AC7: no controls on the Met and Let go tabs', async () => {
    for (const [hash, id] of [['#goals?gt=met', M], ['#goals?gt=letgo', L]]) {
      await go(hash);
      await soon(`!!document.querySelector('#goals .card.goal[data-subject="goal:${id}"]')`, `${hash}: its card`);
      assert.equal(await p.ev(`document.querySelectorAll('#goals .goal-grip, #goals [data-goal-move], #goals [data-goal-card]').length`), 0, `${hash}: no controls`);
      const text = await p.ev(`document.querySelector('#goals').textContent`);
      assert.doesNotMatch(text, /Move up|Move down/, `${hash}: no Move up or Move down`);
    }
  });
});

// No reorder control on a read-only view (AC8, AC9): the hub's page, and the artifact viewer. The rendered
// text (innerText: no script, nothing hidden) has neither Move up nor Move down.
const noControls = async (p, where) => {
  assert.equal(await p.ev(`document.querySelectorAll('.goal-grip, [data-goal-move]').length`), 0, `${where}: no handle, no Move up or Move down`);
  assert.doesNotMatch(await p.ev('document.body.innerText'), /Move up|Move down/, `${where}: no Move up or Move down in its text`);
};

test('no reorder control on the hub or in the viewer', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-goals-reorder-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env } = reorderFixture(base);
  // an artifact, written and committed by hand before the dashboard starts (`artifact new` refuses on main)
  const dir = path.join(root, 'docs/devteam/project/artifacts/reorder-probe');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'artifact.json'), JSON.stringify({ v: 1, title: 'Reorder probe', summary: 'A page', by: 'supervisor', for: [] }));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><body><p id="art">the probe</p></body></html>');
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root, encoding: 'utf8' }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); };
  git('add', '-A', dir);
  git('commit', '-qm', 'artifact: reorder-probe');
  const { p, dash, port } = await openOn(later, root, env, { inBlock: true });
  const soon = soonIn(p, 60000, () => dash.out());

  await t.test('AC8: the hub', async () => {
    const hub = `http://127.0.0.1:${PORTS + 0}/`;
    // the project in the hub's list with its pulse, before the page waits on its card
    await until(async () => { try { return (await (await fetch(`${hub}instances.json`)).json()).instances?.some((x) => x.pulse); } catch { return false; } }, "the project in the hub's list");
    await p.send('Page.navigate', { url: hub });
    await soon(`!!document.querySelector('.hub-goal')`, "the hub's goal line (the project's pulse)");
    await noControls(p, 'the hub');
  });

  await t.test('AC9: the artifact viewer', async () => {
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/view/artifact/reorder-probe` });
    await soon(`document.documentElement.classList.contains('viewer') && document.getElementById('av-title')?.textContent === 'Reorder probe' && !!document.getElementById('av-frame') && !document.getElementById('av-frame').hidden && !!document.getElementById('av-frame').getAttribute('src')`, 'the viewer: its frame and title');
    await noControls(p, 'the viewer');
  });
});

test('the goals page measure with handles at three sizes', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-goals-reorder-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env, ids } = reorderFixture(base);
  const { A, B, C, D } = ids;
  const { p, soon, port } = await openOn(later, root, env);
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  const GRIPS = `document.querySelectorAll('#goals .goal-grip').length === 4`;

  await t.test('AC10/AC11: the measure at each size, then Move down from the menu on a phone', async () => {
    // as dashboard-measure.test.mjs measures #goals: page-top at 1440 only (its view a selector no element has
    // below 900px, where kit-87's nav row sits between the bar and the page)
    for (const [i, size] of SIZES.entries()) {
      const res = await measureAt(p, url('#goals'), { ready: GRIPS, sizes: [size], ...(i ? { view: '#no-such-view' } : {}) });
      const at = `${size[0]}x${size[1]}`;
      assert.deepEqual(res, { [at]: [] }, `#goals at ${at}`);
      assert.equal(await p.ev(`document.querySelectorAll('#goals .goal-grip').length`), 4, `four handles at ${at}`);
    }
    assert.deepEqual(await p.ev('[innerWidth, innerHeight]'), [390, 844], 'on the phone size');
    await settled(p, port, [A, B, C, D], 'the seeded order');
    const posts = (await p.ev('window.__orders')).length;
    await p.click(`${card(B)} details.menu > summary`);
    await soon(`!!document.querySelector(${JSON.stringify(`${card(B)} details.menu[open]`)})`, "B's menu open");
    const boxes = await p.ev(`(() => {
      document.querySelector(${JSON.stringify(`${card(B)} details.menu .pop`)}).scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return [...document.querySelectorAll(${JSON.stringify(`${card(B)} [data-goal-move]`)})].map((b) => {
        const r = b.getBoundingClientRect();
        return { move: b.dataset.goalMove, seen: b.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && r.width > 0 && r.height > 0, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
      });
    })()`);
    assert.deepEqual(boxes, [{ move: 'up', seen: true, inside: true }, { move: 'down', seen: true, inside: true }], "B's Move up and Move down, shown and inside the window");
    await p.click(`${card(B)} [data-goal-move="down"]`);
    await soon(`window.__orders.length === ${posts + 1}`, 'one more post');
    await settled(p, port, [A, C, B, D], 'the order after Move down on a phone');
    assert.deepEqual((await p.ev('window.__orders')).slice(posts), [{ ids: [A, C, B, D] }], 'the post: the whole order');
  });
});
