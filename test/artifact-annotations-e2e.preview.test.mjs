// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (check, step 4 open A/B and preview)
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, AIM } from './fixtures/artifact-viewer/harness.mjs';
import { storyWorld, nudges, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: check, step 4 open A/B and preview', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, AV_A, AV_B, PV, ran, step, openDraft } = await WORLD(t);
  // openDraft's way through an undrawn stage, with a stand-in for Chrome's: #av-frame display: none (kit-948's) until
  // the window's width changes. openDraft nudges once and returns with the page drawn, so the first aim finds #to-a,
  // and with the window back at WIN, so later aims are at 1100x800 (final-1 F1)
  await step('check: an undrawn stage is nudged once and drawn', async () => {
    const V = await visit('#library', WIN);
    await V.p.ev("(() => { const s = document.createElement('style'); s.textContent = '#av-frame { display: none !important; }'; document.head.append(s); const w = innerWidth; addEventListener('resize', function off() { if (innerWidth === w) return; s.remove(); removeEventListener('resize', off); }); return true; })()");
    const before = nudges;
    await openDraft(V, { forced: true });
    assert.notEqual(await V.p.ev(AIM('to-a')), null, "check: the stage's page says where #to-a is drawn once openDraft returns");
    assert.equal(nudges - before, 1, 'check: openDraft nudged the undrawn stage once');
    assert.equal(await V.p.ev('innerWidth + "x" + innerHeight'), `${WIN.width}x${WIN.height}`, `check: openDraft put the window back to ${WIN.width}x${WIN.height} after its nudge`);
  });

  await step('step 4: open A, close, open B, close', async () => {
    const V = await visit('#library', WIN);
    await V.open(AV_A);
    await V.close('x');
    await V.closedOn('#library', 'open A, close');
    await V.open(AV_B);
    await V.close('x');
    await V.closedOn('#library', 'open A, close, open B, close');
  });
  await step("step 4: a preview's route change, then close", async () => {
    const V = await visit('#library', WIN);
    await V.open(PV);
    await V.appLink();
    await V.close('x');
    await V.closedOn('#library', 'a preview after a route change');
  });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 1, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });
});
