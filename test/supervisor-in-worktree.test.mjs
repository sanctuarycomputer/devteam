// A supervisor whose shell a plain cd left in a ticket's (or plan's) worktree is refused there, as ever, and
// the refusal says why and prints the same command from the main checkout, which works pasted as it is. Every
// other role's refusal is the one it always was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const WAY = /\. This shell is inside (.+)'s worktree \((.+)\), so the kit takes it for that (ticket|plan)'s session; supervisor commands run from the main checkout: (\(cd [^]+\))\. A relative path in it is read from there\. A notice that this session now lives in this worktree comes from the shell's own cd, not from the owner$/;

test('a supervisor refused from a ticket\'s or plan\'s worktree is shown why and the way out; nobody else is, and nothing more is let through', () => {
  const F = fleetFixture('wayout');
  const { old, g, ok } = F;
  try {
    const T = ok(old, ['thread', 'new', '--title', 'A question', '--', 'How is it going?']).split('\n')[0].match(/t-[\w-]+/)[0];
    const wt = path.join(old, '.worktrees', 'web-1');
    const planWt = path.join(old, '.worktrees', 'plan-f');
    g(['worktree', 'add', '-q', '-b', 'ticket/web-1', wt], old);
    g(['worktree', 'add', '-q', '-b', 'plan/f', planWt], old);
    const main = fs.realpathSync(old);
    const kit = path.join(old, 'docs/devteam/scripts/devteam.mjs');
    const run = (cwd, args, env) => { const r = spawnSync(process.execPath, [kit, ...args], { cwd, env: F.env(env), encoding: 'utf8', input: '', timeout: 120000 }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
    const logDir = path.join(old, 'docs/devteam/run/log');
    const snap = () => Object.fromEntries(fs.readdirSync(logDir).sort().map((f) => [f, fs.readFileSync(path.join(logDir, f), 'utf8')]));

    // each refusal a supervisor meets there, word for word as it was, and as a worker still reads it
    const Q = 'q-20260101-000000001-supervisor';
    const heard = "the supervisor records what the owner said in a thread or in its session; in your own terminal, run the command without --from-chat or --from-turn; the supervisor runs it from home's main checkout";
    const recover = (who) => `recover: not from here: ${who}. The owner, the operator or the supervisor runs it, from the main checkout (${main})`;
    const session = (role) => `session start: the supervisor's, or the owner's in their own terminal, from home's own checkout (DEVTEAM_ROLE=${role})`;
    const cases = [
      [['problem', 'add', '--title', 'p', '--severity', '2'], 'problem: the supervisor does this'],
      [['answer', Q, 'yes', '--from-chat', '--said', 'yes'], 'answer --from-chat: the supervisor records what the owner said in its session; in your own terminal, answer directly'],
      [['goal', 'decide', 'g-1', 'approve', '--from-turn', 'u-20260101-000000001-owner'], heard],
      [['correct', 'd-1', '--from-chat', '--said', 'no'], 'correct --from-turn or --from-chat: the supervisor records what the owner said; in your own terminal, correct directly'],
      [['ticket', 'hold', 'web-1', '--reason', 'r'], 'tickets are written by the supervisor or a planner (plan-<feature>)'],
      [['ticket', 'add', 'web-90-new', '--json', '{}'], 'tickets are written by the supervisor or a planner (plan-<feature>)'],
      [['thread', 'reply', T, 'hello'], 'this thread isn\'t about your work; send supervisor instead (send supervisor "…")'],
      [['recover'], recover("this session or checkout is web-1's (a ticket or plan branch)")],
      [['browser', 'open', 'http://127.0.0.1:1/'], "browser: the supervisor's browser; workers ask the supervisor"],
      [['session', 'start', '--thread', T], session('supervisor'), session('worker')],
    ];
    const before = snap();
    for (const [args, was, worker = was] of cases) {
      const s = run(wt, args, SUP);
      assert.notEqual(s.status, 0, `${args.join(' ')}: still refused`);
      assert.ok(s.err.startsWith(`devteam: ${was}. This shell`), `${args.join(' ')}: the refusal as it was, then why: ${s.err}`);
      const m = s.err.match(WAY);
      assert.ok(m, `${args.join(' ')}: the way out: ${s.err}`);
      assert.deepEqual([m[1], fs.realpathSync(m[2]), m[3]], ['ticket web-1', fs.realpathSync(wt), 'ticket']);
      assert.ok(m[4].startsWith(`(cd ${main} && node docs/devteam/scripts/devteam.mjs ${args[0]} ${args[1] ?? ''}`.trimEnd()), m[4]);
      const w = run(wt, args, { DEVTEAM_ROLE: 'worker' });
      assert.notEqual(w.status, 0);
      assert.equal(w.err, `devteam: ${worker}`, `${args.join(' ')}: a worker's refusal, unchanged`);
    }
    const PROBLEM = cases[0][0];
    const plain = 'devteam: problem: the supervisor does this';
    assert.match(run(planWt, PROBLEM, SUP).err.match(WAY)?.[1] ?? '', /^plan f$/, 'a plan\'s worktree too');
    // where the main checkout would refuse it all the same, or the caller is nobody's supervisor: as before
    for (const env of [{}, { DEVTEAM_ROLE: 'planner' }, { ...SUP, DEVTEAM_TICKET: 'web-1' }, { ...SUP, DEVTEAM_FEATURE: 'f' }]) assert.equal(run(wt, PROBLEM, env).err, plain, JSON.stringify(env));
    assert.deepEqual(snap(), before, 'nothing was logged by any of them');

    // the printed command, pasted in the same shell, in the worktree: it runs, with every word as given
    const title = `it's "$HOME" & \`x\`; a \\ b\nsecond line`;
    const s = run(wt, ['problem', 'add', '--title', title, '--severity', '2'], SUP);
    const r = spawnSync('bash', ['-c', `${s.err.match(WAY)[4]} && pwd`], { cwd: wt, env: F.env(SUP), encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.realpathSync(r.stdout.trim().split('\n').pop()), fs.realpathSync(wt), 'the shell stays where it was');
    const line = Object.values(snap()).join('').trim().split('\n').map((l) => JSON.parse(l)).find((l) => l.type === 'problem');
    assert.deepEqual([line.by, line.title], ['supervisor', title], 'logged as the supervisor');

    // the main checkout itself on a ticket's branch: a cd there changes nothing, so none is offered
    g(['checkout', '-q', '-b', 'ticket/web-2'], old);
    assert.equal(run(old, PROBLEM, SUP).err, plain);
  } finally { F.done(); }
});
