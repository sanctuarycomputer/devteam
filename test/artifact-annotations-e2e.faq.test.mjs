// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (6b, 7b)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { ok, markLine, FAQ, CHORE } from './fixtures/artifact-annotations-e2e/stack.mjs';
import { storyWorld, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: 6b, 7b', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { fileAt, F, ran, step, stack, L, FAQ_ON, copies, showMe } = await WORLD(t);
  await step('step 6b: L1 and L2 on faq at main, handed over; L1 marked from the chore draft, L2 ready after main-2', async () => {
    for (const [key, text] of [['L1', 'Say how long a refund takes'], ['L2', 'Link the refund policy']]) {
      const out = ok(F, 'owner', ['thread', 'new', text, '--title', `Refund ${key}`, '--subject', J(FAQ_ON[key]), '--frame', J({ w: 1068, h: 690, hash: '' })]);
      L[key] = out.split('\n')[0].trim();
      assert.match(L[key], /^t-/, `setup: the owner's note ${key} was made: ${out}`);
    }
    const handed = JSON.parse(ok(F, 'owner', ['artifact', 'handoff', FAQ, '--at', 'main', '--json']));
    assert.equal(handed.to, 'supervisor', 'step 6b: faq at main is handed to the supervisor');
    assert.equal(handed.count, 2, 'step 6b: two notes handed over');
    const keep = (id, out) => { const m = /^picture: (\S+-light\.png)/m.exec(out); assert.ok(m, `step 6b: the mark prints its picture's path: ${out}`); const stamp = path.basename(m[1]).replace(/-light\.png$/, ''); const line = markLine(F, id, stamp); assert.ok(line?.shot, `step 6b: a log line for ${id} carries the shot stamped ${stamp}`); return line.shot; };
    const s1 = keep(L.L1, ok(F, 'supervisor', ['artifact', 'addressed', L.L1, '--note', 'The answer now says refunds take five days', '--draft', CHORE]));
    assert.equal(s1.src, CHORE, `step 6b L1: shot.src is ${CHORE}`);
    stack.landFaq('main-2');
    const tip = F.g(['rev-parse', 'origin/main'], F.old);
    const s2 = keep(L.L2, ok(F, 'supervisor', ['thread', 'ready', L.L2, '--outcome', 'The refund policy is linked on main']));
    assert.equal(s2.src, 'main', 'step 6b L2: shot.src is main');
    assert.equal(s2.sha, tip, "step 6b L2: shot.sha is origin main's head");
  }, { timeout: 240000 });

  await step('step 7b: Show me on L1 and L2, with the chore draft and after it is removed', async () => {
    // each version's p over #library with the panel open (kit-273)
    const CHORE_P = `#library?th=open&p=${encodeURIComponent(`artifact/wt/${CHORE}/${FAQ}`)}`, MAIN_P = `#library?th=open&p=${encodeURIComponent(`artifact/main/${FAQ}`)}`;
    await showMe('L1', CHORE_P, 'chore', 'C5g L1');
    await showMe('L2', MAIN_P, 'main-2', 'C5h L2 while the chore draft exists');
    F.g(['worktree', 'remove', '--force', stack.CHORE], F.old);
    assert.equal(fs.existsSync(stack.CHORE), false, 'C5h: the chore worktree is removed');
    await showMe('L1', MAIN_P, 'main-2', 'C5h L1 after the chore draft is gone');
    await showMe('L2', MAIN_P, 'main-2', 'C5h L2 after the chore draft is gone');
    assert.equal(copies.includes('old'), false, `C5h: the stage's page never said copy: old (${J(copies)})`);
  }, { timeout: 240000 });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 2, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });

  t.diagnostic(`file: ${Date.now() - fileAt} ms`);
});
