// kit-146: the artifact-annotations design's §End to end, run against the real kit in headless Chrome.
// One top-level test, a subtest per step, each reading what the last left (a failed step fails the rest).
// kit-1209: split from test/artifact-annotations-e2e.test.mjs (7 (e), 7 (f))
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES } from './fixtures/artifact-viewer/harness.mjs';
import { storyWorld, replayNotes, replayHandoff, replayMarks, replayPanel, WIN, stepAt } from './lib/kit-1209-artifact-annotations-e2e.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await storyWorld(t); Object.assign(w1, await replayNotes(t, w1)); Object.assign(w1, await replayHandoff(t, w1)); Object.assign(w1, await replayMarks(t, w1)); Object.assign(w1, await replayPanel(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact annotations, end to end: 7 (e), 7 (f)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { visit, ran, step, openDraft, TOCHECK, stepBy, landsOn, showMeOnRow, openDraftWithPanel, stack } = await WORLD(t);
  await step('step 7 (e): from N4\'s card on b.html, ‹ lands on a.html#tab2 with N2\'s pin and card', async () => {
    const V = await visit('#library', WIN);
    await openDraft(V);
    for (const key of TOCHECK) await stepBy(V, 'av-next', key, `C6e (i) (e) stepping to ${key}`);
    await V.soon(`TS.path === 'b.html'`, 'C6e (i) (e): N4\'s card is open on b.html');
    await stepBy(V, 'av-prev', 'N2', 'C6e (i) (e)');
    await landsOn(V, 'N2', 'a.html', '#tab2', 'C6e (i) (e)');
  }, { timeout: 180000 });

  await step('step 7 (f): from b.html, Show me on N2\'s Threads row lands on a.html#tab2 with N2\'s pin and card', async () => {
    const V = await openDraftWithPanel();
    await V.frameClick('to-b', 'pricing/b.html');
    await V.soon(`TS.path === 'b.html' && TL.open === null`, 'C6e (ii) (f): the viewer is up on b.html with no card open');
    await showMeOnRow(V, 'N2');
    await landsOn(V, 'N2', 'a.html', '#tab2', 'C6e (ii) (f)');
  }, { timeout: 180000 });

  // kit-1998: Show me pressed as the draft reloads. The reload asks twice (the draft's fingerprint, then whether the
  // page on the stage is still there), and a step sent while either answer is out was lost: the reload put the page
  // left back over it for good. Each answer is held here until the step is sent, then let go before its page loads
  // (back: the page check's only once the owner has then followed a link back).
  // Both must hold: the step lands, and the page it lands on was loaded again, so the change is on it. A link the
  // owner follows wins over both. N2's note is far down its page here: the viewer must be left scrolled to it (landsOn: its pin shows).
  const tall = `${stack.WT}/docs/devteam/project/artifacts/pricing/a.html`;
  const page = readFileSync(tall, 'utf8'), taller = page.replace('</style>', 'body { min-height: 4000px; } #annual-price { top: 2400px !important; } #to-b { position: fixed; }</style>');
  assert.ok(taller !== page, "the tall-page edit left a.html as it was: it has no '</style>' to replace");
  writeFileSync(tall, taller);
  const CROSS = [
    ['sent while the reload checks b.html', { held: '/pricing/b.html' }],
    ['sent just before the reload starts', { held: '/api/artifact-fp' }],
    ['sent just before the reload starts, then left by a link before its page check answers', { held: '/api/artifact-fp', back: true }],
    ['whose page never came, the owner on b.html by a link since', { held: '/api/artifact-fp', lost: true }],
  ];
  for (const [name, { held, back = false, lost = false }] of CROSS) await step(`step 7 (f), as the draft reloads: Show me on N2's row, ${name}, ${back || lost ? 'stays where the link went' : 'lands on a.html#tab2'}`, async () => {
    const V = await openDraftWithPanel(), what = `C6e (ii) (f), ${name}`;
    // a page opened from an older listing reloads once by itself, and would take its frame from under the click below
    const fp = await V.p.ev(`fetch('/api/artifact-fp?' + new URLSearchParams({ slug: TS.slug, at: TS.at })).then((r) => r.json()).then((j) => j.fp)`);
    await V.soon(`TS.fp === ${J(fp)} && AV_LOADS.get(tsFrame()) > 0 && TS.ready`, `${what}: the stage has the draft as it is now`);
    await V.frameClick('to-b', 'pricing/b.html');
    await V.soon(`TS.path === 'b.html' && TS.hash === '' && TS.ready && TL.open === null`, `${what}: the viewer is up on b.html with no card open`);
    await V.p.ev(`(() => {
      const real = window.fetch;
      let sent = avStep.sent, go = null, older = false;
      window.__cross = 'waiting';
      window.fetch = (u, o) => {
        const at = new URL(u, location.href).pathname;
        // once the step is sent, the page check answers at once, so always before the step's page loads; back: only after the link
        if (window.__cross === 'sent' && at.endsWith('.html')) return (async () => { window.__asked = true; while (${back ? '!window.__back' : 'false'}) await new Promise((k) => setTimeout(k, 20)); window.__answered = true; return new Response(''); })();
        // the stage has an older draft from the next poll on: a poll already out would spend the change on a reload of its own
        if (!older && at.endsWith('/api/artifact-fp')) { older = true; TS.fp = 'an older draft'; }
        const r = real(u, o);
        if (!older || window.__cross !== 'waiting' || !at.endsWith(${J(held)})) return r;
        // held only once it has come, body and all: a slow server's answer can't then outlast the step
        window.__cross = 'asked';
        return r.then(async (x) => { const body = await x.text(); await new Promise((ok) => { go = ok; window.__cross = 'held'; }); return new Response(body, { status: x.status }); });
      };
      // the viewer notes where it sends the frame in avStep.sent, just before it sends it
      Object.defineProperty(avStep, 'sent', { configurable: true, get: () => sent, set: (v) => { sent = v; if (v && window.__cross === 'held') { window.__cross = 'sent'; tsFrame().__left = true; go(); } } });
    })(); void 0`);
    await V.soon(`window.__cross === 'held'`, `${what}: the reload asked for ${held}`);
    // (lost: what the viewer holds once a step's page didn't come and a link was followed instead. It lasts a minute here,
    // so that only the reload's own limit of 3 s can end the wait)
    if (lost) await V.p.ev(`avStep.sent = { av: AV, file: 'a.html', vh: '#tab2', load: true, until: Date.now() + 60000 }; void 0`);
    else await showMeOnRow(V, 'N2');
    await V.soon(`window.__cross === 'sent'`, `${what}: Show me sent the step while the answer was out`);
    if (!lost) await landsOn(V, 'N2', 'a.html', '#tab2', what);
    if (back) {
      await V.soon('window.__asked', `${what}: the reload checks its page`);
      await V.p.ev('tlClose(); void 0');
      await V.frameClick('to-b', 'pricing/b.html');
      await V.soon(`TS.path === 'b.html' && TS.ready`, `${what}: the link went to b.html`);
      await V.p.ev('window.__back = true; void 0');
      await V.soon('window.__answered', `${what}: the page check answered`);
      await V.p.ev(FRAMES);
    }
    // (back: the page the link went to was read after the change, so it needn't be loaded again)
    await V.soon(`${back ? '' : '!tsFrame().__left && '}AV_LOADS.get(tsFrame()) > 0 && TS.ready`, `${what}: the changed draft was loaded`);
    if (back || lost) assert.deepEqual(await V.p.ev('[TS.path, TS.hash, TL.open]'), ['b.html', '', null], `${what}: the viewer stays on b.html, no card open`);
    else await landsOn(V, 'N2', 'a.html', '#tab2', `${what}, the change loaded`);
  }, { timeout: 180000 });

  await step("step 7 (f), as the draft reloads: Show me on N2's row from outside the viewer, the change seen as its page loads, lands on a.html#tab2", async () => {
    const V = await visit('#library?th=open', WIN), what = 'C6e (ii) (f), from outside the viewer';
    // the first poll is answered at once, from what the server says now: a slow answer would come after the page had
    // landed, and a change seen then loses the scroll, as any reload does
    await V.p.ev(`(async () => {
      const now = await (await fetch('/api/artifact-fp?slug=pricing&at=plan-pricing')).text(), real = window.fetch;
      let polls = 0;
      window.fetch = (u, o) => (new URL(u, location.href).pathname === '/api/artifact-fp' && !polls++ ? Promise.resolve(new Response(now)) : real(u, o));
      let sent = avStep.sent, once = false;
      Object.defineProperty(avStep, 'sent', { configurable: true, get: () => sent, set: (v) => { sent = v; if (v && !once) { once = true; TS.fp = 'an older draft'; tsFrame().__left = true; document.dispatchEvent(new Event('visibilitychange')); } } });
    })()`);
    await showMeOnRow(V, 'N2');
    await V.soon('!tsFrame().__left && AV_LOADS.get(tsFrame()) > 0 && TS.ready', `${what}: the changed draft was loaded`);
    await landsOn(V, 'N2', 'a.html', '#tab2', what);
  }, { timeout: 180000 });

  await step('the design steps ran in order', async () => {
    const order = ran.map((name) => [name, stepAt(name)]).filter(([, at]) => at !== null);
    assert.equal(new Set(order.map(([, at]) => at)).size, 1, `the order: ten design steps, 1 to 8 with 6b and 7b (${J(order)})`);
    order.forEach(([name, at], i) => assert.ok(i === 0 || order[i - 1][1] <= at, `the order: "${name}" ran after "${order[i - 1]?.[0]}"`));
  });
});
