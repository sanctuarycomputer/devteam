import assert from 'node:assert/strict';

// The helpers test/dashboard-autonomy.test.mjs and its split files share, moved verbatim from test/dashboard-autonomy.test.mjs
// (kit-225).

// A wait on a condition in the page.
export const soonIn = (p, ms = 15000) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};
