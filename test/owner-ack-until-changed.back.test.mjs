// kit-1811: the way back from an owner's set-aside (C8), and Yes until it changes end to end (C1e). Asking
// again about a finding the owner set aside takes --new-because, records the severity the owner ruled on,
// and raises the finding while asked; a re-ask left to its default No keeps it up. The supervisor's own
// ack is not the owner's: asking about it is refused as before. Yes until it changes holds past
// OWNER_ACK_DAYS_MAX and ends when what the finding says changes.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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
  const sup2 = (args, env) => ok(old, args, { ...SUP, ...env });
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
  assert.match(view(q2).context, /Your earlier answer set this aside; this question ends that, and no answer leaves it ended\. No, or no answer, keeps it up\.$/, 'the card says what asking again does');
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

  // (e) the tick records that end, so the words as they were when asked don't hide it again
  const logDir = path.join(old, 'docs/devteam/run/log');
  const endings = () => fs.readdirSync(logDir).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n')).filter((l) => l.includes('"kind":"set-aside-ended"')).map((l) => JSON.parse(l));
  const tick = (env = {}) => sup2(['observe-metrics'], env);
  const track = (...files) => { for (const x of files) fs.writeFileSync(path.join(old, x), 'x\n'); g(['add', '-f', ...files], old); };
  const untrack = (...files) => g(['rm', '-q', '--cached', ...files], old);
  tick();
  assert.deepEqual(endings().map((x) => x.refs[1]), [q3], 'one line, for the answer it ended');
  untrack('.aider.d');
  assert.ok(state().open, 'the same words again: raised, not hidden');

  // (f) set aside once more: gone counts only when two ticks in a row lack it
  const q4 = asked('--new-because', 'round f');
  ok(old, ['answer', q4, '--choice', 'Yes until it changes']);
  assert.ok(state().acked, 'set aside a third time');
  tick();
  assert.equal(endings().length, 1, 'a tick that finds it holding ends nothing');
  // another ack over it, made while a re-ask since withdrawn was open: the finding is still there, so no miss
  const q5 = asked('--new-because', 'round f, withdrawn');
  ok(old, ['ack', R, S, '--reason', 'a day', '--owner']);
  sup(['withdraw', q5, '--reason', 'asked by mistake']);
  tick();
  tick();
  assert.equal(endings().length, 1, 'set aside by another ack is not gone');
  elapse(old, 25 * H);
  assert.ok(state().acked, 'the owner\'s answer still holds once that ack lapsed');
  const all = ['.aider.a', '.aider.b', '.aider.c'];
  const none = (why) => assert.equal(endings().length, 1, why);
  // one miss, then back: nothing ends, and the next miss is a first one again
  untrack(...all);
  tick();
  none('one miss ends nothing');
  track(...all);
  assert.ok(state().acked, 'back after one miss: still set aside');
  tick();
  untrack(...all);
  tick();
  none('a miss after it was back is a first miss');
  // a checkout git can't read: that run is no second miss, and takes the first one off neither
  const bin = path.join(old, '..', 'broken-git');
  fs.mkdirSync(bin, { recursive: true });
  const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n[ "$1" = ls-files ] && exit 128\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  tick({ PATH: `${bin}:${process.env.PATH}` });
  none('an unreadable checkout counts for nothing');

  // (g) the second miss ends it, once, and the same words are raised when they come back
  tick();
  assert.equal(endings().length, 2, 'the first miss was kept through the unreadable run: this is the second');
  tick();
  assert.deepEqual(endings().map((x) => x.refs[1]), [q3, q4], 'two misses: one line, not one a tick');
  assert.match(endings()[1].detail, /it is no longer a finding$/);
  track(...all);
  const again = state();
  assert.ok(again.open && !again.acked, 'the same words after it went away: raised again');
});
