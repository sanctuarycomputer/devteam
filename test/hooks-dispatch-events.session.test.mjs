// Events at the dispatcher (kit-1621, lifecycle-events@1): a launch. planner <feature> fires work-start
// with role planner and the feature; with a harness that has no transport of its own (a non-Claude
// agent_command), worker <id> and planner <feature> fire session-start with source launch, and with a
// Claude Code agent_command they don't (its SessionStart is the transport's). Seen through kit-1618's
// trace seam. Every tmux call, the kit's included, goes to this test's own server: a tmux first on PATH
// that runs the real one with -S <a socket in the fixture>, killed by that socket at the end. A stand-in
// claude on PATH, so no real agent starts. Skipped without tmux.
// Run: env -u TMUX node --test --test-concurrency=2 test/hooks-dispatch-events.session.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { threadsFixture, hasTmux, realTmux, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

test('S1: planner <feature> fires work-start with role planner and the feature; with a non-Claude agent_command, worker <id> and planner <feature> fire session-start with source launch, and with a claude agent_command they do not', { skip: hasTmux && realTmux ? false : 'no tmux' }, () => {
  const F = threadsFixture('hde-launch');
  const bin = path.join(F.base, 'bin');
  const sock = path.join(F.base, 'tmux.sock');
  write(path.join(bin, 'tmux'), `#!/bin/sh\nexec ${JSON.stringify(realTmux)} -S ${JSON.stringify(sock)} "$@"\n`);
  write(path.join(bin, 'claude'), '#!/bin/sh\nexit 0\n');
  for (const f of ['tmux', 'claude']) fs.chmodSync(path.join(bin, f), 0o755);
  let n = 0;
  let trace = null;
  const fresh = () => { trace = path.join(F.base, `trace-${++n}.jsonl`); };
  const env = { DEVTEAM_TEST: '1', PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const sup = (args) => { const r = F.run(F.old, args, { ...SUP, ...env, DEVTEAM_TEST_HOOK_TRACE: trace }); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  const events = () => (fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).filter((x) => x.event);
  const agent = (cmd) => {
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const text = fs.readFileSync(sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), agent_command: cmd, resume_command: cmd }, null, 2)));
    F.g(['commit', '-qm', `agent ${cmd}`, '--', 'docs/devteam/project/settings.md'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  };
  try {
    F.sup(['feature', 'add', 'hdl', '--json', JSON.stringify({ title: 'Hdl', goals: [F.goal], stories: [{ id: 'HL-S1', text: 'launched', release: 'v1.0.0' }] })]);
    for (const id of ['web-01-launch', 'web-02-claude']) F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'hdl', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['HL-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    // the fixture's agent_command is "true": a harness with no transport of its own
    fresh();
    sup(['planner', 'beta', '--goal', F.goal]);
    assert.deepEqual(events(), [
      { event: 'work-start', ctx: { writer: 'supervisor', role: 'planner', feature: 'beta' } },
      { event: 'session-start', ctx: { writer: 'supervisor', role: 'planner', feature: 'beta', source: 'launch' } },
    ]);
    fresh();
    sup(['worker', 'web-01-launch']);
    assert.deepEqual(events(), [{ event: 'session-start', ctx: { writer: 'supervisor', role: 'worker', ticket: 'web-01-launch', source: 'launch' } }]);
    // Claude Code: its own SessionStart fires session-start, through the transport, never here
    agent('claude');
    fresh();
    sup(['planner', 'gamma', '--goal', F.goal]);
    assert.deepEqual(events(), [{ event: 'work-start', ctx: { writer: 'supervisor', role: 'planner', feature: 'gamma' } }]);
    fresh();
    sup(['worker', 'web-02-claude']);
    assert.deepEqual(events(), [], 'a Claude Code worker\'s launch fires nothing here');
    // the tmux calls went to this test's socket
    assert.ok(fs.existsSync(sock), 'the kit\'s tmux ran on the test\'s own -S socket');
  } finally {
    spawnSync(realTmux, ['-S', sock, 'kill-server'], { stdio: 'ignore' });
    F.done();
  }
});
