// kit-1206: one world per test file, for a long test split into top-level parts. kit-223's oneHarness
// (lib/browser-fixture.mjs) with the build passed in: a file-level before runs build(ctx) once, for every part
// that calls WORLD(t). The build gets a stand-in ctx whose after queues each cleanup for the file's after
// (last first, the first error thrown when all have run, as cleanup's own), and whose diagnostic and test
// go to the part running now. WORLD(t) makes t that part and returns the world. A file whose parts skip
// builds nothing. With --test-name-pattern filtering out every part, the world is still built (before runs).
// node:test charges the before to the file's first test, so the first WORLD(t) says the build's time in a
// diagnostic ("world built in N ms"): that test's time net of the build is its duration less N.
import { before, after } from 'node:test';

export function oneWorld(build, skip) {
  let made = null, current = null, builtMs = null;
  const queued = [];
  const ctx = { after: (f) => { queued.push(f); }, diagnostic: (m) => current?.diagnostic(m), test: (...a) => current.test(...a) };
  if (!skip) {
    before(async () => { const t0 = Date.now(); made = await build(ctx); builtMs = Date.now() - t0; }, { timeout: 1500000 });
    after(async () => {
      let first = null;
      for (const f of queued.reverse()) { try { await f(); } catch (e) { first ??= e; } }
      if (first) throw first;
    });
  }
  return async (t) => {
    current = t;
    if (builtMs !== null) { t.diagnostic(`world built in ${builtMs} ms`); builtMs = null; }
    return made;
  };
}
