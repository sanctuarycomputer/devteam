// The draft test's later subtests (kit-106): the poll's guards (C9), a framed viewer tab (C10) and
// kit-206's outline, which a draft never shows (C6). Split from artifact-live-reload.test.mjs by kit-757
// so neither file nears CI's 300 s per-file watchdog; the top-level test keeps its name, and this file
// sets up a stage of its own (lib/artifact-live.mjs's draftStage). Headless Chrome against a real
// dashboard, the fingerprint route faked in the page; skipped where Chrome can't be driven.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-live-reload.guards.test.mjs (C9 (b), C9 (c))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, SLUG, WT, sleep } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-live-reload.guards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('a viewer on a draft reloads by itself when its fingerprint changes (part 2 of 6: C9 (b))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, soon, VIEW, open, asks, titles } = await WORLD(t);
    await open(`${VIEW}?at=${WT}`, WT, 'v1');
    await soon('__fpAsks.length >= 1 && __fpAsks.every((x) => x.done)', 'the first ask answered');
    // (b) answers that aren't { fp: a string of 1 to 128 characters }
    const fp0 = await p.ev('TS.fp');
    for (const body of ['{}', '{"fp":null}', J({ fp: 'x'.repeat(129) }), J({ fp: '' }), 'not json']) {
      await p.ev(`(window.__fake.body = ${J(body)}, true)`);
      const n = await asks();
      await soon(`__fpAsks.length >= ${n} + 2`, `two asks answered ${body.slice(0, 20)}`);
      assert.equal((await titles()).length, 1, `${body.slice(0, 20)}: no reload`);
      assert.equal(await p.ev('TS.fp'), fp0, `${body.slice(0, 20)}: TS.fp unchanged`);
    }
    await p.ev('(window.__fake.body = null, true)');
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 3 of 6: C9 (c))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, soon, VIEW, open, titles, NEW_FP } = await WORLD(t);
    await open(`${VIEW}?at=${WT}`, WT, 'v1');
    await soon('__fpAsks.length >= 1 && __fpAsks.every((x) => x.done)', 'the first ask answered');
    // (c) a new fp held 1.5 s; the stage goes to main in place while it is out: the answer is dropped.
    // main's own fp, as /api/view gives it: since kit-750 (A1) a viewer on main reloads by itself on
    // any other, so a made-up one would reload it at the next check. Read before the new fp is held, so
    // nothing the test waits on falls inside the hold
    const mainFp = await p.ev(`fetch('/api/view?' + new URLSearchParams({ kind: 'artifact', slug: ${J(SLUG)}, at: 'main' })).then((r) => r.json()).then((j) => j.fp)`);
    // the hold, and the move once the page has the held ask, in one evaluation in the page: the move waits
    // on the page's own state, never on a round trip of the test's (kit-1464)
    const held = await p.ev(`new Promise((r) => { const n = __fpAsks.length; window.__fake.delay = 1500; window.__fake.fp = ${J(NEW_FP)}; const look = () => { const a = __fpAsks[__fpAsks.length - 1]; if (__fpAsks.length > n && !a.done) { showArtifact(${J(SLUG)}, 'main', { fp: ${J(mainFp)} }); r(!a.done); } else setTimeout(look, 10); }; look(); })`);
    assert.equal(held, true, 'the stage moved while the ask with the new fp was held');
    await soon(`__titles.some((x) => x.title === 'main')`, "main's frame ready");
    await sleep(3000);
    assert.deepEqual(await titles(), ['v1', 'main'], "the answer for the draft didn't reload main's frame");
    assert.equal(await p.ev('TS.fp'), mainFp, "main's fp unchanged");
});
