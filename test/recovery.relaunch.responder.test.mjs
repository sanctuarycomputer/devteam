// The responder after a dead machine: never held at the memory ceiling that holds workers and
// planners, and brought back before them, so the owner's fast lane is the first thing up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, until, write } from './lib/kit.mjs';
import { fixture, memory, UNDER } from './lib/recovery-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FULL = (F) => memory(F, 0.5);
// a fleet whose responder ran and whose window is now gone, with the fleet's session up. Its
// stand-in writes nothing in its worktree (the fixture's claude does, which a restart refuses).
const responderGone = (F) => {
  const idle = path.join(F.base, 'responder-agent.cjs');
  write(idle, 'setInterval(() => {}, 1000);\n');
  const sf = path.join(F.root, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"project":', `"responder_command": ${JSON.stringify(`${process.execPath} ${idle}`)},\n  "project":`));
  execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm responder'], { cwd: F.root });
  F.ensureSession();
  const r = F.run(['responder'], UNDER(F));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(F.windows().includes('responder'));
  F.killSession();
  F.ensureSession();
  assert.ok(!F.windows().includes('responder'));
};

test('at the memory ceiling: the workers wait for room, the responder comes back', { skip: !hasTmux }, async () => {
  const F = fixture('responder-full');
  try {
    F.worker('demo-90-a');
    F.planner('p90');
    responderGone(F);
    const said = F.tick(FULL(F));
    assert.match(said, /^relaunched the responder: no window /m);
    assert.match(said, /^2 gone sessions wait for room to relaunch: .*at or over its 80% ceiling$/m);
    const st = F.state();
    assert.deepEqual(st.relaunched, ['responder']);
    assert.equal(st.memory_held, 2, 'the worker and the planner are held as before');
    assert.equal(st.responder_down_since, undefined, 'up again: not down');
    assert.ok(F.windows().includes('responder'), 'its window is back');
    assert.ok(!F.windows().includes('demo-90-a') && !F.windows().includes('plan-p90'), 'no worker or planner window');
  } finally { F.done(); }
});

test('the order: the responder comes back before workers and planners, as one of the tick\'s 3', { skip: !hasTmux }, async () => {
  const F = fixture('responder-first');
  try {
    F.worker('demo-91-build');
    F.logLine('demo-91-build', { type: 'phase', from: 'starting', to: 'build' });
    F.worker('demo-92-a');
    F.planner('p91');
    responderGone(F);
    const said = F.tick(UNDER(F));
    assert.deepEqual(F.state().relaunched, ['responder', 'demo-91-build', 'demo-92-a'], 'the responder first, then work in progress, three in all');
    assert.ok(said.indexOf('relaunched the responder') < said.indexOf('relaunched demo-91-build'), said);
    await until(() => F.relaunched().length === 2, 'both workers resumed');
  } finally { F.done(); }
});
