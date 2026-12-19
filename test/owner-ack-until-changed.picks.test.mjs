// kit-1811: each length an --acks question offers, picked by the owner, sets the finding aside for that
// long from that one answer (C5); Yes until it changes has no end date. Its own fixture, so the ruling
// file (owner-ack-until-changed.test.mjs) stays under the watchdog.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DAY, SUP } from './lib/kit-1202-ack-budget.mjs';
import { elapse } from './lib/kit-1202-shared.mjs';
import { fleetFixture, json } from './lib/kit.mjs';

const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

test('C5: each pick sets it aside for its own length from its one answer', () => {
  const F = fleetFixture('owner-ack-picks');
  fixtures.push(F);
  const { old, ok, g } = F;
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"worktree_files": ["config/dev.key"]', '"worktree_files": ["config/dev.key", "config/master.key"]'));
  fs.writeFileSync(path.join(old, 'config/credentials.yml.enc'), 'not real\n');
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const K = 'production-key-in-worktrees';
  const S = 'config/master.key';
  // one metrics run: the finding as raised, and as set aside
  const state = () => {
    const m = json(ok(old, ['metrics', '--json']));
    const mine = (x) => x.kind === K && x.subject === S;
    return { open: m.findings.find(mine), acked: m.acknowledged.find(mine) };
  };
  let n = 0;
  for (const [choice, days] of [['Yes', 7], ['Yes for 2 weeks', 14], ['Yes for 30 days', 30], ['Yes for 90 days', 90], ['Yes until it changes', null]]) {
    const q = ok(old, ['ask', '--acks', `${K} ${S}`, '--for-days', '7', '--question', `Set the reminder aside, round ${++n}?`, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', `round ${n}`], SUP).split('\n').pop().trim();
    const t0 = Date.now();
    const said = ok(old, ['answer', q, '--choice', choice]);
    const { open, acked } = state();
    assert.ok(acked && !open, `${choice}: set aside (${said})`);
    assert.equal(acked.ack.question, q);
    if (days === null) {
      assert.equal(acked.ack.until, null, `${choice}: no end date`);
      assert.match(said, /set aside until what it says changes or it grows more severe \(no end date\)/);
      continue;
    }
    const until = Date.parse(acked.ack.until);
    assert.ok(until >= t0 + days * DAY - 5000 && until <= Date.now() + days * DAY, `${choice}: ${days} days on, ${acked.ack.until}`);
    assert.match(said, new RegExp(`set aside for ${days} day\\(s\\)`));
    // over a day after its length: raised again, so the next round asks afresh
    elapse(old, (days + 1) * DAY);
    const back = state();
    assert.ok(back.open && !back.acked, `${choice}: back after ${days} days`);
  }
});
