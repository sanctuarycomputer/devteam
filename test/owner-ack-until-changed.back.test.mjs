// kit-1811: the way back from an owner's set-aside (C8), and Yes until it changes end to end (C1e). Asking
// again about a finding the owner set aside takes --new-because, records the severity the owner ruled on,
// and raises the finding while asked; a re-ask left to its default No keeps it up. The supervisor's own
// ack is not the owner's: asking about it is refused as before. Yes until it changes holds past
// OWNER_ACK_DAYS_MAX and ends when what the finding says changes.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DAY, H, sleep, SUP } from './lib/kit-1202-ack-budget.mjs';
import { elapse } from './lib/kit-1202-shared.mjs';
import { fleetFixture, json } from './lib/kit.mjs';

const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

test('C8, C1e: asking again undoes the owner\'s set-aside while asked; Yes until it changes holds past day 91', () => {
  const F = fleetFixture('owner-ack-back');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const fails = (args, role) => { const r = run(old, args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"gates": {}', '"gates": {}, "ack_budget": 1, "question_default_after_hours": 0.0003').replace('"worktree_files": ["config/dev.key"]', '"worktree_files": ["config/dev.key", "config/master.key"]'));
  fs.writeFileSync(path.join(old, 'config/credentials.yml.enc'), 'not real\n');
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const sup = (args) => ok(old, args, SUP);
  const R = 'tracked-runtime-file';
  for (const f of ['.aider.a', '.aider.b', '.aider.c']) fs.writeFileSync(path.join(old, f), 'x\n');
  g(['add', '-f', '.aider.a', '.aider.b', '.aider.c'], old);
  const S = json(ok(old, ['metrics', '--json'])).findings.find((x) => x.kind === R)?.subject;
  assert.ok(S, 'the finding is live');
  // one metrics run: the finding as raised, and as set aside
  const state = () => {
    const m = json(ok(old, ['metrics', '--json']));
    const mine = (x) => x.kind === R && x.subject === S;
    return { open: m.findings.find(mine), acked: m.acknowledged.find(mine) };
  };
  let n = 0;
  const ask = (...extra) => ['ask', '--acks', `${R} ${S}`, '--question', `Leave them tracked, round ${++n}?`, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', ...extra];
  const asked = (...extra) => sup(ask(...extra)).split('\n').pop().trim();
  const view = (q) => json(ok(old, ['questions', '--id', q, '--json']))[0];

  // (a) the supervisor's own ack is not the owner's: asking about it is refused as before
  sup(['ack', R, S, '--reason', 'later']);
  assert.ok(state().acked, 'the supervisor set it aside');
  assert.match(fails(ask('--new-because', 'x'), SUP), /no current finding/);
  elapse(old, 25 * H);
  assert.ok(state().open, 'raised again once that ack lapsed');

  // (b) the owner picks Yes until it changes on a question that names the production key (high) first;
  // the budget spent, the runtime finding reads high while set aside
  const q1 = sup(['ask', '--acks', 'production-key-in-worktrees config/master.key', ...ask().slice(1)]).split('\n').pop().trim();
  assert.deepEqual(view(q1).acks.map((a) => a.severity), ['high', 'medium'], 'two findings, the production key first, each its own severity');
  ok(old, ['answer', q1, '--choice', 'Yes until it changes']);
  const ruled = state();
  assert.ok(ruled.acked && !ruled.open, 'set aside by the owner');
  assert.equal(ruled.acked.severity, 'high', 'positive control: the spread reads the budget-raised severity');
  assert.equal(ruled.acked.ack_spent, true, 'positive control: the budget is spent');

  // (c) at once: asking again takes --new-because, records the severity the owner ruled on, and raises it while asked
  assert.match(fails(ask(), SUP), /is set aside by the owner's answer to .*--new-because/);
  const q2 = asked('--new-because', 'the owner asked', '--default', 'No');
  assert.equal(view(q2).acks.severity, 'medium', 'expected \'medium\': the severity the owner ruled on');
  assert.match(view(q2).context, /\(medium, shown high now only because it has been set aside often\)/);
  assert.equal(view(q2).new_because, 'the owner asked', 'the owner reads why they are asked again');
  assert.ok(state().open, 'up while asked');
  sleep(1500);
  sup(['answer', q2, '--defaulted']);
  assert.equal(view(q2).status, 'defaulted');
  assert.ok(state().open, 'stays up after a default No');

  // (d) asked again, the owner's Yes until it changes holds past OWNER_ACK_DAYS_MAX, and ends when what it says changes
  const q3 = asked('--new-because', 'round d');
  ok(old, ['answer', q3, '--choice', 'Yes until it changes']);
  assert.ok(state().acked, 'set aside again');
  elapse(old, 91 * DAY);
  const later = state();
  assert.ok(later.acked && !later.open, 'C1e: still set aside 91 days on');
  assert.equal(later.acked.ack.until, null, 'C1e: no end date');
  fs.writeFileSync(path.join(old, '.aider.d'), 'x\n');
  g(['add', '-f', '.aider.d'], old);
  const changed = state();
  assert.ok(changed.open && !changed.acked, 'C1e: back once what it says changed');
});
