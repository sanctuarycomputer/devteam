// What the detail-questions.records test files share: a fleet with questions on a merged ticket, and a read of
// an outcome that checks every surface says the same.
//
// Detail questions (ask --detail), PR #961 round 25: what an answer came to is the supervisor's explicit record
// (detail <qid> --applied-in | --follow-up | --chore [--pick], or --no-change), never a reading of a message's
// words. One finding: medium while the newest record that landed doesn't carry the owner's answer now, low while
// named work that carries it is on its way. The card, detail and the finding say the same.
import { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './kit.mjs';
import { asked } from './detail-round15.mjs';
import { seenIn } from './detail-seen.mjs';

export const owedState = (o) => ['follow-up', 'apply-in-ticket'].includes(o.state);

// fn on a fleet of its own with n Save/Store questions on a merged ticket; the log is valid after it
export function records(name, n, fn) {
  const F = seenIn(multiFixture(`detail-round25-${name}`, { home: true }));
  try {
    const { k, qs } = asked(F, n);
    const { owner, sup, dq, refused } = k;
    // every read of an outcome checks that the card's data, detail and the finding say the same: the state,
    // what shipped, and the one finding (low on its way, medium owed, none once logged)
    const outcome = (x) => {
      const o = k.outcome(x);
      if (!o) return o;
      assert.equal(k.fu(x)?.severity, o.state === 'logged' || o.carried ? undefined : o.state === 'pending' ? 'low' : 'medium', `the finding agrees: ${JSON.stringify(o)}`);
      const d = dq(x).out;
      assert.match(d, new RegExp(`^\\S+ {2}\\[${o.state}\\] {2}${o.shipped ? `${o.shipped.name} shipped "${o.shipped.pick}"` : ''}`), `detail agrees: ${d}`);
      if (o.state !== 'logged' && !o.carried) assert.match(k.fu(x).detail, new RegExp(o.shipped ? `${o.shipped.name} shipped "${o.shipped.pick}"` : 'is being built with'), 'the finding names what shipped');
      return o;
    };
    const shipped = (x) => outcome(x).shipped && `${outcome(x).shipped.name} ${outcome(x).shipped.pick}`;
    fn({ F, k, qs, owner, sup, dq, refused, outcome, shipped });
    sup(['validate']);
  } finally { F.done(); }
}

// Every test here blocks (spawnSync), so node --test would print no result until the file ends, and run.mjs's
// timeout could name no test. One turn of the event loop before each lets the results so far out.
beforeEach(() => new Promise((r) => { setImmediate(r); }));
