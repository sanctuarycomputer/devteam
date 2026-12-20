// The artifact viewer harness's lookFirst (kit-1007-dashboard-e2e, kit-1092 final-1 F1): it wraps a tab's
// calls so each runs look() first, into a new object. The tab it was given stays raw, as kit-1092's spec
// says other tabs are ("Other tabs are `raw` itself"), and wrapping the same tab twice doesn't stack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookFirst } from './fixtures/artifact-viewer/harness.mjs';

// a stand-in tab: each call is logged; ev throws a CSP violation while `refuse` is set
const tab = () => {
  const log = [];
  const t = {
    refuse: 0,
    port: 9222,
    ev: async (e) => { log.push(`ev ${e}`); if (t.refuse > 0) { t.refuse--; throw new Error('CSP violation: frame-src'); } return `v ${e}`; },
    send: async (m) => { log.push(`send ${m}`); return m; },
    violations: () => [],
    spare: () => {},
    close: async () => {},
  };
  return { t, log };
};
const looker = (log, found = 0) => { const f = async () => { log.push('look'); return f.found; }; f.found = found; return f; };

test('lookFirst wraps into a new object and leaves the tab it was given raw', async () => {
  const { t, log } = tab();
  const before = { ...t };
  const p = lookFirst(t, looker(log));
  assert.notEqual(p, t, 'lookFirst returns the tab itself');
  for (const k of Object.keys(before)) assert.equal(t[k], before[k], `the given tab's ${k} was replaced`);
  assert.equal(await t.ev('1'), 'v 1');
  assert.deepEqual(log, ['ev 1'], 'a call on the given tab looked first');
});

test('each wrapped call looks first; violations, spare, close and values are copied as they are', async () => {
  const { t, log } = tab();
  const p = lookFirst(t, looker(log));
  assert.equal(await p.ev('1'), 'v 1');
  assert.equal(await p.send('Page.enable'), 'Page.enable');
  assert.deepEqual(log, ['look', 'ev 1', 'look', 'send Page.enable']);
  for (const k of ['violations', 'spare', 'close', 'port']) assert.equal(p[k], t[k], `${k} was wrapped`);
});

test('an evaluation refused by CSP is asked once more only when look found the relay', async () => {
  const { t, log } = tab();
  const look = looker(log, 1);
  const p = lookFirst(t, look);
  t.refuse = 1;
  assert.equal(await p.ev('2'), 'v 2');
  assert.deepEqual(log, ['look', 'ev 2', 'look', 'ev 2']);
  look.found = 0; t.refuse = 1;
  await assert.rejects(p.ev('3'), /CSP violation/);
});

test('wrapping the same tab twice does not stack: one look per call', async () => {
  const { t, log } = tab();
  lookFirst(t, looker(log));
  const p = lookFirst(t, looker(log));
  await p.send('x');
  assert.deepEqual(log, ['look', 'send x']);
});
