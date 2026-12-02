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
import { card, openOn, reorderFixture, settled, soonIn } from './lib/dashboard-goals-reorder-fixture.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };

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
