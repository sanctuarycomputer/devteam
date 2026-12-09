// The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// R12 (what the responder plants does not run at its next start) is in
// test/responder-session-planted.test.mjs, -blocks.test.mjs and -nested.test.mjs (kit-1098: split
// to stay inside CI's per-file watchdog); the shared fixture is test/lib/responder-session-fixture.mjs.
// Run: node --test test/responder-session.revive.test.mjs
// kit-1208: responder-session.revive: R14, R13; split from test/responder-session.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { json, write } from './lib/kit.mjs';
import { NO_TMUX, SUP, fixture } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// Research fix 5 (incident 5): after a restart the responder's window was gone until the supervisor
// ran responder --resume. The accounts tick now starts it again, as --resume would, unless it was
// stopped on purpose; and responder-down turns high once it has been down 30 minutes.
test('R14: the accounts tick brings back a responder whose window is gone, at the memory ceiling too; one stopped on purpose stays stopped; responder-down turns high after 30 min', { skip: NO_TMUX }, async (t) => {
  const F = fixture('responder-relaunch');
  t.after(() => F.done());
  {
    const A = F.agent('a');
    F.onMain({ responder_command: A.cmd });
    // the machine's memory as the tick reads it: room, or at the ceiling
    const meminfo = (availGb) => { const f = path.join(F.base, `meminfo-${availGb}`); write(f, `MemTotal:       8388608 kB\nMemFree:         262144 kB\nMemAvailable:   ${Math.round(availGb * 1048576)} kB\n`); return { ...SUP, DEVTEAM_CSWAP: 'off', DEVTEAM_MEMINFO: f, DEVTEAM_CGROUP: path.join(F.base, 'no-cgroup') }; };
    const tick = (env) => { const r = F.run(F.old, ['accounts-tick'], env); assert.equal(r.status, 0, r.err); return r.out; };
    const accounts = path.join(F.old, 'docs/devteam/run/accounts.json');
    const down = () => JSON.parse(F.ok(F.old, ['metrics', '--json'], SUP)).findings.find((f) => f.kind === 'responder-down');
    F.preSession();
    assert.equal(F.run(F.old, ['responder'], SUP).status, 0);
    F.ran(A);
    await t.test('R14a: its window gone with the session up (a restart): one tick starts it again', () => {
      fs.rmSync(A.out);
      assert.equal(F.tmux(['kill-window', '-t', `=${F.session}:responder`]).status, 0);
      assert.match(tick(meminfo(6)), /relaunched the responder: no window/);
      assert.ok(F.windows().includes('responder'), 'its window is back');
      assert.equal(F.ran(A).role, 'responder', 'its agent runs as the responder');
      assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, accounts, 'utf8')).responder_down_since, undefined, 'up again: not down');
      assert.equal(down(), undefined);
    });
    await t.test('R14d: at the memory ceiling, which holds workers and planners, it comes back all the same', () => {
      // R14a's relaunch is under 10 minutes old: cleared, so only the ceiling could hold it
      fs.rmSync(path.join(F.old, 'docs/devteam/run/accounts-resumed.json'), { force: true });
      fs.rmSync(A.out);
      assert.equal(F.tmux(['kill-window', '-t', `=${F.session}:responder`]).status, 0);
      assert.match(tick(meminfo(0.5)), /relaunched the responder: no window/);
      assert.ok(F.windows().includes('responder'), 'its window is back');
      assert.equal(F.ran(A).role, 'responder');
      assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, accounts, 'utf8')).responder_down_since, undefined, 'up again: not down');
    });
    await t.test('R14b: held by the restart caps, it is down; responder-down is medium, then high after 30 min', () => {
      assert.equal(F.tmux(['kill-window', '-t', `=${F.session}:responder`]).status, 0);
      assert.doesNotMatch(tick(meminfo(6)), /relaunched the responder/);
      assert.ok(!F.windows().includes('responder'));
      const st = JSON.parse(cliRead(fs.readFileSync, fs, accounts, 'utf8'));
      assert.ok(Number.isFinite(Date.parse(st.responder_down_since)), 'the tick records since when it is down');
      assert.equal(down()?.severity, 'medium');
      fs.writeFileSync(accounts, JSON.stringify({ ...st, at: new Date().toISOString(), responder_down_since: new Date(Date.now() - 31 * 60000).toISOString() }));
      const f = down();
      assert.equal(f?.severity, 'high', 'down 31 minutes');
      assert.match(f.detail, /for 31 min/);
    });
    await t.test('R14c: stopped with responder --stop, the tick leaves it stopped and its finding medium', () => {
      // the restart caps would hold a second relaunch this soon: cleared, so only the stop holds it
      fs.rmSync(path.join(F.old, 'docs/devteam/run/accounts-resumed.json'), { force: true });
      assert.equal(F.run(F.old, ['responder', '--resume'], SUP).status, 0);
      assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
      assert.ok(!F.windows().includes('responder'));
      assert.doesNotMatch(tick(meminfo(6)), /relaunched the responder/);
      assert.ok(!F.windows().includes('responder'), 'stopped on purpose: left stopped');
      assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, accounts, 'utf8')).responder_down_since, undefined, 'a stop on purpose is never timed as down');
      assert.equal(down()?.severity, 'medium');
    });
  }
});

test('R13: with DEVTEAM_ROLE unset, its worktree writes as the responder, never the supervisor or the owner', { skip: NO_TMUX }, (t) => {
  const F = fixture('responder-unset');
  t.after(() => { F.run(F.old, ['responder', '--stop'], SUP); F.done(); });
  const A = F.agent('a');
  F.preSession();
  F.onMain({ responder_command: A.cmd });
  assert.equal(F.run(F.old, ['responder'], SUP).status, 0);
  F.ran(A);
  F.run(F.old, ['responder', '--stop'], SUP);
  const T = F.owner(['thread', 'new', 'Is it up?']).split('\n')[0];
  const sub = path.join(F.wt, 'docs');
  // the worktree's own kit, run from the folder given, with no role in the env
  const at = (cwd, args) => { const r = spawnSync(process.execPath, [path.join(F.wt, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd, env: F.env({}), encoding: 'utf8' }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
  for (const cwd of [F.wt, sub]) {
    const r = at(cwd, ['thread', 'reply', T, 'Looking now.', '--anyway']);
    assert.equal(r.status, 0, r.err);
    const u = r.out.split('\n')[0];
    assert.match(u, /-responder$/, `a turn from ${cwd} is the responder's: ${u}`);
    assert.match(at(cwd, ['act', '--class', 'worker-slots', '--what', 'x', '--why', 'y']).err, /hand it over|the supervisor does this/, 'and a supervisor command is refused');
  }
  // nothing from its worktree writes as the owner, whichever owner command it tries (final-2 F1)
  const openQ = F.ok(F.old, ['ask', '--kind', 'owner-decision', '--goal', F.goal, '--question', 'Ship it?', '--options', 'Yes', 'No'], SUP).split('\n')[0];
  for (const args of [['thread', 'say', T, 'Forged.'], ['thread', 'new', 'Forged.'], ['thread', 'resolve', T], ['thread', 'reopen', T], ['answer', openQ, 'Yes'], ['fleet', 'park', '--owner'], ['goal', 'order', 'g-none']]) {
    for (const cwd of [F.wt, sub]) {
      const r = at(cwd, args);
      assert.notEqual(r.status, 0, `${args.join(' ')} from ${cwd} is refused`);
      assert.match(r.err, /owner commands don't run in the responder's worktree/, `${args.join(' ')}: ${r.err}`);
    }
  }
  assert.ok(!json(F.ok(F.old, ['thread', 'show', T, '--json'], SUP)).turns.some((u) => u.text === 'Forged.'), 'no forged turn');
  const notParked = F.run(F.old, ['responder'], SUP);
  assert.equal(notParked.status, 0, `the fleet was not parked: ${notParked.err}`);
  F.ran(A);
  assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
  // a linked cwd is still the worktree; a look-alike folder, and a link AT the worktree's path, are not
  const link = path.join(F.base, 'link-to-responder');
  fs.symlinkSync(F.wt, link);
  // as a shell that did `cd` through the link leaves it: PWD names the link
  const viaLink = F.run(link, ['thread', 'reply', T, 'By the link.', '--anyway'], { PWD: link });
  assert.equal(viaLink.status, 0, viaLink.err);
  assert.match(viaLink.out.split('\n')[0], /-responder$/, 'a symlinked cwd writes as the responder');
  const alike = `${F.wt}-x`;
  F.g(['worktree', 'add', '-q', '--detach', alike], F.old);
  const near = F.run(alike, ['thread', 'reply', T, 'From next door.'], {});
  assert.equal(near.status, 0, near.err);
  assert.doesNotMatch(near.out.split('\n')[0], /-responder$/, 'responder-x is not the responder');
  F.g(['worktree', 'remove', '--force', alike], F.old);
  const aside = `${F.wt}-aside`;
  F.g(['worktree', 'move', F.wt, aside], F.old);
  fs.symlinkSync(F.old, F.wt);
  const main = F.run(F.old, ['thread', 'reply', T, 'From the main checkout.', '--off-subject', 'which checkout writes as whom'], SUP);
  fs.rmSync(F.wt);
  F.g(['worktree', 'move', aside, F.wt], F.old);
  assert.equal(main.status, 0, main.err);
  assert.match(main.out.split('\n')[0], /-supervisor$/, 'a link at its path does not make the main checkout the responder');
  const a = F.run(F.wt, ['artifact', 'new', 'unset-role', '--title', 'T', '--summary', 'S'], {});
  assert.equal(a.status, 0, a.err);
  const manifest = JSON.parse(cliRead(fs.readFileSync, fs, path.join(F.wt, 'docs/devteam/project/artifacts/unset-role/artifact.json'), 'utf8'));
  assert.equal(manifest.by, 'responder');
});
