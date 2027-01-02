// The measure's case `failing` (test/bounds-measure.mjs): a worker whose job runs away again and again is closed at the third
// stop, and the kit's own command then refuses to start it. An honest job in another session of the project, and another
// project's session, live on. Prints "bounded" last when all of it is so. The clock is given, so that the stops are 11 minutes apart.
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture } from '../../lib/kit.mjs';
import { FEW, bed, lives, until } from './case-processes.mjs';

process.env.DEVTEAM_TEST = '1'; process.env.DEVTEAM_TEST_BOUNDS_ROOT = String(process.pid);
const T = 'sh-01-a', F = threadsFixture('failing', { home: true }), b = await bed();
let ok = false;
try {
  const root = fs.realpathSync(F.old), clock = { t: Date.now() - 30 * 60000 };
  F.sup(['feature', 'add', 'hold', '--json', JSON.stringify({ title: 'Hold', goals: [F.goal], stories: [{ id: 'SH-S1', text: 'a hold', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', T, '--json', JSON.stringify({ title: T, feature: 'hold', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SH-S1'], depends_on: [], touches: ['a/**'], done_when: ['its test passes'] })]);
  fs.mkdirSync(path.join(root, 'docs/devteam/run/agent/pids'), { recursive: true }); b.roots.push({ root, name: 'old' });
  const a = await b.session(root, T), c = await b.session(root, 'sh-02-b'), z = await b.session(b.project('beta'), T);
  await c.start('honest', FEW(5)); await z.start('neighbour', FEW(5));
  const beside = [c.pane, c.agent, z.pane, z.agent, ...b.jobs('honest'), ...b.jobs('neighbour')];
  const w = b.watch({ clock, bounds: { processes: 30 }, machine: path.join(F.base, 'home', '.devteam', `machine-${process.env.DEVTEAM_HUB_PORT ?? 4320}`) });
  for (let i = 1; i <= 3; i++) {
    if (!lives(a.agent)) throw new Error(`the agent ended before stop ${i}`);
    await a.start(`runaway${i}`, FEW(40)); await until(() => w.lines().length === i, `stop ${i}`); await until(() => !b.jobs(`runaway${i}`).length, `runaway ${i} is gone`); clock.t += 11 * 60000;
  }
  await until(() => !lives(a.agent), 'the agent is ended');
  const r = F.run(F.old, ['worker', T], { DEVTEAM_ROLE: 'supervisor' });
  ok = r.status === 1 && /sh-01-a is held after 3 stops in 6 hours/.test(r.err) && !fs.existsSync(path.join(root, '.worktrees', T)) && beside.every(lives);
  if (!ok) process.stderr.write(`${r.status} ${r.err}\n`);
} catch (e) { process.stderr.write(`${e.message}\n`); }
await b.end(); F.done();
console.log(ok ? 'bounded' : 'not bounded');
process.exit(ok ? 0 : 1);
