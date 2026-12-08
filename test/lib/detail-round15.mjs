// What the detail-question tests of round 15 share (PR #961): questions on a merged ticket, and what
// "owed" and "settled" mean there.
import assert from 'node:assert/strict';
import { DAY, kit, ready } from './detail-round11.mjs';
export const TM = 'console-02-merged';
// n Save/Store questions on a merged ticket
export function asked(F, n) {
  const k = kit(F);
  ready(F, TM);
  const qs = Array.from({ length: n }, () => k.saveStore(TM));
  k.sup(['merge', TM]);
  // a follow-up named for the answer now and merged
  k.ship = (q, t) => { ready(F, t); k.sup(['detail', q, '--follow-up', t]); k.sup(['merge', t]); };
  // owed: not settled, with a finding now that is high four days on
  k.owed = (q, what) => {
    const o = k.outcome(q);
    assert.equal(o.state, 'follow-up', `${what}: owed (${JSON.stringify(o)})`);
    assert.equal(k.fu(q)?.severity, 'medium', `${what}: a finding now`);
    assert.equal(k.fu(q, k.findingsAt(4 * DAY))?.severity, 'high', `${what}: and it ages`);
    return o;
  };
  k.settled = (q, what) => {
    const o = k.outcome(q);
    assert.equal(o.state, 'logged', `${what}: settled (${JSON.stringify(o)})`);
    assert.deepEqual(k.above(q, k.findingsAt(4 * DAY)), [], `${what}: nothing left`);
    return o;
  };
  return { k, qs };
}
