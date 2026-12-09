// kit-272: permalinks end to end, through a real laptop hub (test/lib/permalinks-e2e-fixture.mjs). F0 the fixture
// itself. Its siblings, test/permalinks-e2e.ids*.test.mjs, open every shown id's Copy link (done-when 1).
// Ports: +0 the hub (started by alpha's dashboard, as a laptop's first dashboard starts it), +1 alpha's dashboard, +2
// beta's (test/lib/permalinks-e2e-fixture.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, LOADED, e2eFixture, seedOf } from './lib/permalinks-e2e-fixture.mjs';

let fx = null;
let done = null;
before(async () => { if (canDrive) fx = await e2eFixture({ after: (f) => { done = f; } }); }, { timeout: 600000 });
after(async () => { await done?.(); });

test('F0 the fixture: the hub lists alpha and beta and frames alpha; a fresh context sees none of another context\'s storage, and its seed is in alpha\'s storage (C2b proves it is read)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async () => {
  const list = await (await fetch(`${fx.hub}/instances.json`)).json();
  const ports = (list.instances ?? []).map((i) => Number(i.port ?? new URL(i.url ?? 'http://x').port)).sort();
  assert.deepEqual(ports, [Number(new URL(fx.A).port), Number(new URL(fx.B).port)], `the hub lists alpha and beta: ${J(list.instances)}`);
  // one context writes into alpha's localStorage; another, fresh, doesn't see it
  const one = await fx.hubTab('#alpha');
  try {
    // the hub selects alpha and writes its head (#alpha/<head>, as hub-route keeps it)
    assert.match(await one.ev('location.hash'), /^#alpha\/overview\b/, 'the hub at alpha, on its head');
    await one.in("localStorage.setItem('kit-272-mark', 'one')");
    assert.equal(await one.in("localStorage.getItem('kit-272-mark')"), 'one');
    const two = await fx.hubTab('#alpha', { storage: seedOf(fx) });
    try {
      assert.equal(await two.in("localStorage.getItem('kit-272-mark')"), null, 'a fresh context sees none of the other\'s storage');
      // the seed is in alpha's storage (that the page reads it before its first route is C2b's, in the ids file)
      assert.equal(await two.in("JSON.parse(localStorage.getItem('devteam.board.filters') || '{}').goal"), fx.ids.goal2, 'the seeded goal is in alpha\'s localStorage');
      assert.equal(await two.in(LOADED), true);
    } finally { await two.dispose(); }
  } finally { await one.dispose(); }
});
