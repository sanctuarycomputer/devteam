// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (imports, step 1, step 2, C2a, step 3)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { ok, SLUG, FAQ, PLAN } from './fixtures/artifact-annotations-e2e/stack.mjs';
import { storyWorld, WIN, HEAD_P, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { keptHead } from './lib/kit-1211-data-at-once.mjs';

// The process's time before the test body: Node's start and every import, kit-147's import-time Chrome warm-up
// (test/fixtures/artifact-shots/kit.mjs, up to its 60 s spawnSync timeout) included. Under this budget the file
// keeps more than 100 s of room under its 300 s CI watchdog (test/run.mjs) at CI's ~90 s for the rest.
const IMPORTS_BUDGET = 75000;
// How long step 1 waits for a data build started after the drafts. After a build over 5 s: one under way, a build's
// length of rest, then one more, so builds up to about 26 s. After a quicker one: up to 20 s of that build served
// again, then one more. Under the step's own 120 s, so a miss says what it saw.
const BUILD_WAIT = 80000;
const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: imports, step 1', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { imports, F, visit, step, ROWS, rows } = await WORLD(t);
  await step(`imports: the file's imports, kit-147's Chrome warm-up included, took under ${IMPORTS_BUDGET} ms`, async () => {
    assert.ok(imports < IMPORTS_BUDGET, `imports: ${imports} ms before the test body, over the ${IMPORTS_BUDGET} ms budget`);
  });
  await step('step 1: pricing at plan-pricing only, faq on main and in two drafts', async () => {
    const wrote = Date.now(); // the world's build wrote the drafts before this
    const listed = JSON.parse(ok(F, 'owner', ['artifacts', '--json'])).filter((a) => [SLUG, FAQ].includes(a.slug));
    assert.deepEqual(rows(listed), ROWS, 'artifacts --json lists the four rows');
    // The dashboard was up before the stack was built: a fresh visit lists the same four. kit-1995: a dashboard whose
    // last data build ran over 5 s answers at once from that build, here one from before the drafts, so the rows are
    // judged only once the page has a build that started after them. The server keeps each good build with its start
    // (keptHead's asOf); the page has that build, or a later one, once its generated_at is that build's or past it.
    const V = await visit('#library', WIN);
    const kept = path.join(F.old, 'docs/devteam/run/cache/dashboard-data.last');
    const newer = () => { try { const t = cliRead(fs.readFileSync, fs, kept, 'utf8'); return keptHead(t).asOf >= wrote ? JSON.parse(t.slice(t.indexOf('\n') + 1)).generated_at : null; } catch { return null; } };
    const end = Date.now() + BUILD_WAIT;
    let since = null, at, seen;
    for (;;) {
      [at, seen] = await V.p.ev(`[DATA.generated_at, DATA.library.artifacts.filter((a) => ['${SLUG}', '${FAQ}'].includes(a.slug)).map((a) => a.slug + ' ' + a.at).sort()]`);
      if (J(seen) === J(ROWS) || (since !== null && at >= since)) break;
      if (Date.now() > end) assert.fail(`the page got no data build started after the drafts were written in ${BUILD_WAIT / 1000} s; its library lists ${J(seen)}`);
      since ??= newer();
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.deepEqual(seen, ROWS, `the dashboard's library lists the same four rows; missing from a data build started after the drafts: ${J(ROWS.filter((r) => !seen.includes(r)))}`);
  });

});

test('artifact annotations, end to end: step 2, C2a, step 3', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { F, visit, ran, step, openDraft, notes, widths, place, pinsAre } = await WORLD(t);
  await step('step 2: four notes placed by real input on the draft', async () => {
    const V = await visit('#library', WIN);
    // the legacy head (kit-273): openDraft assigns the old head in the running page; it lands on its p, in place
    const n0 = await V.p.ev('history.length');
    await openDraft(V);
    assert.deepEqual(await V.p.ev('[location.hash, history.length]'), [`#library?p=${encodeURIComponent(`artifact/wt/${PLAN}/${SLUG}`)}`, n0 + 1], `step 2: the old head ${HEAD_P} lands on #library?p=, one entry (the assignment's own), none from the rewrite`);
    await V.frameClick('to-a', 'pricing/a.html');
    await place(V, 'N1', { id: 'plan-monthly' }, 'Make the monthly plan stand out');
    await V.frameClick('to-tab2', 'pricing/a.html', { hash: '#tab2', load: false });
    await place(V, 'N2', { id: 'annual-price' }, 'Show the saving on the annual price');
    await place(V, 'N3', { x: 800, y: 420 }, 'This half of the annual view is empty');
    await V.frameClick('to-b', 'pricing/b.html');
    await V.frameClick('to-section-2', 'pricing/b.html', { hash: '#section-2', load: false });
    await place(V, 'N4', { id: 'faq-cancel' }, 'Answer the cancel question first');
  });

  await step('C2a: each note has its subject and the frame it was placed over', async () => {
    const want = { N1: ['a.html', '#plan-monthly', ''], N2: ['a.html', '#annual-price', '#tab2'], N3: ['a.html#tab2', undefined, '#tab2'], N4: ['b.html', '#faq-cancel', '#section-2'] };
    for (const [key, [path, selector, hash]] of Object.entries(want)) {
      assert.ok(notes[key], `C2a: ${key} was placed in step 2`);
      const th = JSON.parse(ok(F, 'owner', ['thread', 'show', notes[key].id, '--json']));
      const sub = th.subject, frame = th.frame;
      assert.equal(sub.kind, 'artifact', `C2a: ${key} is an artifact note`);
      assert.equal(sub.slug, SLUG, `C2a: ${key} is about ${SLUG}`);
      assert.equal(sub.at, PLAN, `C2a: ${key} is at ${PLAN}`);
      assert.equal(sub.path, path, `C2a: ${key}'s path`);
      assert.equal(sub.anchor?.selector, selector, `C2a: ${key}'s anchor selector`);
      assert.ok(frame, `C2a: ${key} carries the frame it was placed over: ${J(th)}`);
      if (key === 'N2' || key === 'N4') assert.equal(frame.hash, hash, `C2a: ${key}'s frame.hash`);
      assert.ok(Number.isInteger(widths[key]) && widths[key] > 0, `C2a: ${key}'s placement width was read (${widths[key]})`);
      assert.equal(frame.w, widths[key], `C2a: ${key}'s frame.w equals #av-frame's clientWidth at its placement`);
    }
  });

  await step('step 3: each view shows only its own pins', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    await V.frameClick('to-a', 'pricing/a.html');
    await pinsAre(V, ['N1'], 'a.html');
    await V.frameClick('to-tab2', 'pricing/a.html', { hash: '#tab2', load: false });
    await pinsAre(V, ['N2', 'N3'], 'a.html#tab2');
    await V.frameClick('to-b', 'pricing/b.html');
    await pinsAre(V, ['N4'], 'b.html');
    await V.frameClick('to-section-2', 'pricing/b.html', { hash: '#section-2', load: false });
    await pinsAre(V, ['N4'], 'b.html#section-2');
  });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 3, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });
});
