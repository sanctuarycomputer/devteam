import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, threadsFixture, fleetFixture, hasTmux, until } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// worker_compact_window (the owner's): a smaller auto-compact window for workers, a spend lever. The
// launch strips every CLAUDE_CODE_* variable it sees, so a worker's window comes only from the setting.
const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const fns = () => {
  const i = src.indexOf('/* compact window start */'), j = src.indexOf('/* compact window end */');
  assert.ok(i >= 0 && j > i, 'the compact window block in devteam.mjs');
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  return vm.runInContext(`${src.slice(i, j)}\n;({ workerCompactWindowProblem, workerCompactWindow })`, vm.createContext({ crypto, isObj }));
};
const { workerCompactWindowProblem: problem, workerCompactWindow: windowFor } = fns();
// ticket ids the share puts in its arm and out of it, as the kit picks them
const inShare = (id, share) => crypto.createHash('sha256').update(id).digest().readUInt32BE(0) / 2 ** 32 < share;

test('worker_compact_window: unset, a token count, or { tokens, share }; anything else is refused', () => {
  for (const ok of [null, undefined, 100000, 200000, 10000000, { tokens: 200000 }, { tokens: 200000, share: 0.5 }, { tokens: 150000, share: 1 }]) assert.equal(problem(ok), null, JSON.stringify(ok));
  for (const bad of [99999, 10000001, 200000.5, '200000', '200k', 0, -1, true, [], {}, { tokens: 50000 }, { tokens: 200000, share: 0 }, { tokens: 200000, share: 1.5 }, { tokens: 200000, share: '0.5' }, { tokens: 200000, every: 2 }, { share: 0.5 }]) {
    assert.match(problem(bad), /^settings\.worker_compact_window is .*: the tokens a worker's context may reach before its agent compacts it/, JSON.stringify(bad));
  }
});

test('the window a worker gets: none when unset or refused, the tokens for all, and a share by ticket id alone', () => {
  assert.equal(windowFor('w-01', null), null);
  assert.equal(windowFor('w-01', undefined), null);
  assert.equal(windowFor('w-01', 50000), null, 'a value validate refuses gives no window');
  assert.equal(windowFor('w-01', '200000'), null);
  assert.equal(windowFor('w-01', 200000), 200000);
  assert.equal(windowFor('w-01', { tokens: 180000 }), 180000, 'no share is every worker');
  const ids = Array.from({ length: 400 }, (_, i) => `web-${String(i).padStart(3, '0')}-thing`);
  const got = ids.map((id) => windowFor(id, { tokens: 200000, share: 0.5 }));
  for (const [i, id] of ids.entries()) assert.equal(got[i], inShare(id, 0.5) ? 200000 : null, id);
  const n = got.filter(Boolean).length;
  assert.ok(n > 150 && n < 250, `about half the tickets (${n} of 400)`);
  assert.deepEqual(ids.map((id) => windowFor(id, { tokens: 200000, share: 0.5 })), got, 'the same ticket lands in the same arm every time');
  assert.equal(ids.filter((id) => windowFor(id, { tokens: 200000, share: 1 })).length, 400);
});

test('worker_compact_window is the owner\'s, and documented where settings and spend levers are', () => {
  assert.match(src.match(/const OWNER_SETTINGS = \{([\s\S]*?)\};/)[1], /worker_compact_window: 'governance-edit'/);
  const sup = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'supervisor.md'), 'utf8');
  assert.match(sup, /\*\*Owner settings, in any PR\.\*\*[^\n]*`worker_compact_window`/);
  assert.match(sup, /## 9\. Improvement[\s\S]*\*\*A smaller compact window for workers, the owner's\.\*\*[^\n]*CLAUDE_CODE_AUTO_COMPACT_WINDOW/);
  const bullet = sup.split('\n').find((l) => l.includes("**A smaller compact window for workers, the owner's.**"));
  // one question for start and end, as the class merge takes; a settings env block wins
  assert.match(bullet, /Ask one question for the whole trial, `ask --kind owner-decision --class governance-edit --approves chore-<start>,chore-<end>`, showing the trial's value \(tokens and share\) and the end's \(null\), the measures \(cost per point and quality per arm, as below\), the length and the end condition/);
  assert.match(bullet, /when the end condition is met, land the end chore under the same answer, then report the trial's numbers to the owner as information, never as a second question/);
  assert.match(bullet, /Never ask it as an `improvement-trial` too: one question, never two/);
  assert.match(bullet, /`act --class improvement-trial --refs <qid>`[^\n]*not `--approved`/);
  assert.match(bullet, /An `env` block in a Claude Code settings file[^\n]*overrides the launch's variable/);
  assert.match(bullet, /A ticket's arm comes from its id, the same at every start and resume, so a ticket's window changes only if the owner changes the setting mid-ticket/);
  assert.doesNotMatch(bullet, /second `governance-edit` answer|first start recorded|placed by its id/);
  const quality = cliRead(fs.readFileSync, fs, path.join(kit, 'governance', 'quality.md'), 'utf8');
  assert.match(quality, /\n\| `governance-edit` \|[^\n]*`worker_compact_window`/);
  assert.match(quality, /\*\*Trialling `worker_compact_window`\*\*\n\nA trial is asked as one `governance-edit` question\. The question:\n\n- names both its chores \(`--approves chore-<start>,chore-<end>`\)\n[^\n]*\n\nThe end chore lands under that same answer, never a second question/);
});

// A launch, end to end: a stand-in agent records the window it was started with. The tmux server
// carries a window of its own (as one started from inside an agent session would), which never
// reaches any agent; the owner's setting on main reaches workers only.
test('a worker\'s agent starts with the owner\'s window and nothing inherited; a planner never gets one', { skip: hasTmux ? false : 'no tmux' }, async () => {
  const F = threadsFixture('compact');
  const calls = path.join(F.base, 'calls.jsonl');
  // a claude on PATH that only says it ran: no launch here may ever start the real one
  const fakeBin = path.join(F.base, 'bin');
  fs.mkdirSync(fakeBin);
  fs.writeFileSync(path.join(fakeBin, 'claude'), `#!/bin/sh\necho '{"real_claude":true}' >> ${JSON.stringify(calls)}\n`, { mode: 0o755 });
  // the supervisor's own session: a window and its markers, in the commands' environment and tmux's
  const MARKERS = ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_PID'];
  const LEAK = { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '777777', CLAUDECODE: '1', CLAUDE_CODE_CHILD_SESSION: '1', CLAUDE_PID: '4242', CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1', PATH: `${fakeBin}${path.delimiter}${process.env.PATH}` };
  try {
    const agent = path.join(F.base, 'agent.mjs');
    fs.writeFileSync(agent, `import fs from 'node:fs';
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ role: process.env.DEVTEAM_ROLE, id: process.env.DEVTEAM_TICKET ?? process.env.DEVTEAM_FEATURE, window: process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? null, dialogOff: process.env.CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG ?? null, markers: ${JSON.stringify(MARKERS)}.filter((k) => k in process.env) }) + '\\n');
setInterval(() => {}, 1e6);
`);
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const cmd = JSON.stringify(`${process.execPath} ${agent}`);
    const onMain = (edit, msg) => {
      const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
      const now = edit(was);
      assert.notEqual(now, was, `${msg}: settings.md changed`);
      if (msg !== 'stand-in agent') assert.ok(now.includes(`"agent_command": ${cmd}`), `${msg}: the stand-in agent stays`);
      fs.writeFileSync(sf, now);
      F.g(['commit', '-qm', msg, '--', 'docs/devteam/project/settings.md'], F.old);
      F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    };
    onMain((t) => t.replace('"agent_command": "true", "resume_command": "true"', `"agent_command": ${cmd}, "resume_command": ${cmd}`), 'stand-in agent');
    // the setting set to v, in place of the one before (none: it goes in beside agent_command)
    let was;
    const setWindow = (v, msg) => { onMain((t) => (was === undefined ? t.replace('"agent_command": ', `"worker_compact_window": ${JSON.stringify(v)}, "agent_command": `) : t.replace(`"worker_compact_window": ${JSON.stringify(was)}`, `"worker_compact_window": ${JSON.stringify(v)}`)), msg); was = v; };
    // the tmux server starts carrying the leaked window in its global environment
    const session = /tmux_session=(\S+)/.exec(F.sup(['whoami']))?.[1];
    assert.ok(session);
    spawnSync('tmux', ['new-session', '-d', '-s', session, '-n', 'keep', 'sleep 600'], { env: F.env(LEAK) });
    const serverEnv = spawnSync('tmux', ['show-environment', '-g'], { env: F.env(), encoding: 'utf8' }).stdout;
    for (const [k, v] of Object.entries(LEAK)) if (k !== 'PATH') assert.ok(serverEnv.includes(`\n${k}=${v}\n`) || serverEnv.startsWith(`${k}=${v}\n`), `the server has ${k}`);
    F.sup(['feature', 'add', 'compact', '--json', JSON.stringify({ title: 'Compact', goals: [F.goal], stories: [{ id: 'CW-S1', text: 'windows', release: 'v1.0.0' }] })]);
    const ids = Array.from({ length: 40 }, (_, i) => `cw-${String(i + 1).padStart(2, '0')}-t`);
    const arm = ids.filter((id) => inShare(id, 0.5)), out = ids.filter((id) => !inShare(id, 0.5));
    assert.ok(arm.length >= 1 && out.length >= 1);
    const tickets = { none: ids[0] === arm[0] ? out[0] : ids[0], all: null, bad: null, armed: arm.find((id) => id !== ids[0]), unarmed: out.find((id) => id !== ids[0]) };
    const rest = ids.filter((id) => !Object.values(tickets).includes(id));
    [tickets.all, tickets.bad] = rest;
    for (const id of Object.values(tickets)) F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'compact', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['CW-S1'], depends_on: [], touches: [`${id}/**`], done_when: ['its test passes'] })]);
    const lines = () => (fs.existsSync(calls) ? cliRead(fs.readFileSync, fs, calls, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    const launch = async (args, id) => {
      const n = lines().length;
      assert.match(F.sup(args, LEAK), new RegExp(`made (worker|planner) ${id}`));
      try { await until(() => lines().length > n, `the agent for ${id}`); } catch (e) { e.message += `\n${spawnSync('tmux', ['capture-pane', '-p', '-J', '-t', `=${session}:${id}`], { env: F.env(), encoding: 'utf8' }).stdout}`; throw e; }
      const got = lines().at(-1);
      assert.ok(!lines().some((l) => l.real_claude), 'the real claude never runs');
      assert.equal(got.id, id.replace(/^plan-/, ''));
      assert.deepEqual(got.markers, [], `${id}: no session marker of the supervisor's reaches its agent, windowed or not`);
      // a setting, not a marker: the box's account-dialog switch reaches every agent (cloud/Dockerfile)
      assert.equal(got.dialogOff, '1', `${id}: CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG reaches its agent`);
      return got.window;
    };
    const actOf = (id) => JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && (a.refs ?? []).includes(id)).at(-1) ?? {};
    const act = (id) => actOf(id).what ?? '';

    // unset: nothing, though the supervisor's environment and the tmux server both carry a window
    assert.equal(await launch(['worker', tickets.none], tickets.none), null, 'never inherited');
    assert.doesNotMatch(act(tickets.none), /compact window/);
    assert.ok(!('compact_window' in actOf(tickets.none)), 'no window set: no arm recorded');

    // set for every worker: the worker gets it, a planner doesn't
    setWindow(200000, 'compact window for all');
    assert.equal(await launch(['worker', tickets.all], tickets.all), '200000');
    assert.match(act(tickets.all), /, with a 200000-token compact window/);
    assert.equal(actOf(tickets.all).compact_window, 200000);
    assert.equal(await launch(['planner', 'big', '--goal', F.goal], 'plan-big'), null, 'a planner is never given one');
    const plannerAct = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'worker-slots' && /planner plan-big/.test(x.what ?? '')).at(-1);
    assert.ok(plannerAct && !('compact_window' in plannerAct), 'and its act records no window');

    // a value validate refuses: named there, and no worker gets a window from it
    setWindow({ tokens: 50000 }, 'a bad window');
    const v = F.run(F.old, ['validate'], F.SUP);
    assert.match(`${v.out}\n${v.err}`, /settings\.worker_compact_window is \{"tokens":50000\}/);
    assert.equal(await launch(['worker', tickets.bad], tickets.bad), null);
    assert.ok(!('compact_window' in actOf(tickets.bad)), 'a refused value records no arm');

    // a share: by the ticket's id, the leaked value never in either arm
    setWindow({ tokens: 150000, share: 0.5 }, 'a trial on half');
    assert.equal(await launch(['worker', tickets.armed], tickets.armed), '150000');
    assert.equal(await launch(['worker', tickets.unarmed], tickets.unarmed), null);
    assert.match(act(tickets.armed), /with a 150000-token compact window/);
    assert.doesNotMatch(act(tickets.unarmed), /compact window/);
    assert.equal(actOf(tickets.armed).compact_window, 150000);
    assert.equal(actOf(tickets.unarmed).compact_window, null, 'outside the share: recorded as null');
    const resume = async (id) => {
      spawnSync('tmux', ['kill-window', '-t', `=${session}:${id}`], { env: F.env() });
      const n = lines().length;
      assert.match(F.sup(['worker', id, '--resume'], LEAK), new RegExp(`(resumed|made) worker ${id}`));
      await until(() => lines().length > n, `the resumed agent for ${id}`);
      const got = lines().at(-1);
      assert.equal(got.id, id);
      assert.deepEqual(got.markers, []);
      return got.window;
    };
    // the same setting: each resume lands in its id's arm again
    assert.equal(await resume(tickets.unarmed), null, 'out, and out again on its resume');
    assert.equal(actOf(tickets.unarmed).compact_window, null);
    assert.equal(await resume(tickets.armed), '150000', 'in, and in again on its resume');
    assert.equal(actOf(tickets.armed).compact_window, 150000);
    // the owner widens the share mid-ticket: only then does a ticket's window change, and its act says so
    assert.ok(inShare(tickets.unarmed, 0.9999), 'the wider share takes the unarmed id');
    setWindow({ tokens: 150000, share: 0.9999 }, 'a wider share');
    assert.equal(await resume(tickets.unarmed), '150000');
    assert.equal(actOf(tickets.unarmed).compact_window, 150000, 'each start records its own launch');
    // ending the trial: unset gives every worker nothing, whatever its arm
    setWindow(null, 'the trial ends');
    assert.equal(await resume(tickets.armed), null, 'the trial over, no window');
    assert.ok(!('compact_window' in actOf(tickets.armed)), 'and no arm recorded while none is set');
    assert.ok(!lines().some((l) => l.real_claude), 'the real claude never ran');
  } finally {
    spawnSync('tmux', ['kill-server'], { env: F.env() });
    F.done();
  }
});

// A trial's start and end are two settings chores, and one governance-edit answer that names both
// (--approves) lands each of them once; a chore it doesn't name is refused under it.
test('one answer naming both chores lands a trial\'s start and its end; a third chore is refused', () => {
  const F = fleetFixture('compact-trial');
  const { old, g, ok, run } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const settingsFile = (dir) => path.join(dir, 'docs/devteam/project/settings.md');
  // a chore off origin's main that sets worker_compact_window to v, pushed, with its PR description
  const chore = (slug, v) => {
    g(['fetch', '-q', 'origin'], old);
    const w = path.join(old, '.worktrees', `chore-${slug}`);
    g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], old);
    const f = settingsFile(w);
    const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j = JSON.parse(m[1]);
    j.worker_compact_window = v;
    fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    g(['commit', '-qam', slug], w);
    g(['push', '-q', 'origin', `chore-${slug}`], w);
    g(['worktree', 'remove', '--force', w], old);
    fs.mkdirSync(path.join(old, 'docs/devteam/run/pr'), { recursive: true });
    fs.writeFileSync(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: worker_compact_window\n\n## One-way doors\n\nNone.\n`);
  };
  const merge = (slug, q, ...extra) => { const r = run(old, ['merge', '--chore', slug, '--approved', q, ...extra], SUP); return { status: r.status, text: `${r.out}\n${r.err}` }; };
  const onMain = () => { g(['fetch', '-q', 'origin'], old); const m = g(['show', 'origin/main:docs/devteam/project/settings.md'], old).match(/```json devteam\s*\n([\s\S]*?)\n```/); return JSON.parse(m[1]).worker_compact_window; };
  try {
    const q = ok(old, ['ask', '--kind', 'owner-decision', '--class', 'governance-edit', '--approves', 'chore-cw-start,chore-cw-end', '--question', 'Trial a 200000-token compact window on half the workers for 14 days (worker_compact_window { "tokens": 200000, "share": 0.5 }), then end it (null)? Measures: cost per point and quality per arm.', '--recommendation', 'yes', '--reasons', 'owner-only'], SUP);
    ok(old, ['answer', q, 'yes']);
    chore('cw-start', { tokens: 200000, share: 0.5 });
    const start = merge('cw-start', q);
    assert.equal(start.status, 0, start.text);
    assert.deepEqual(onMain(), { tokens: 200000, share: 0.5 }, 'the trial landed');
    chore('cw-end', null);
    const end = merge('cw-end', q);
    assert.equal(end.status, 0, end.text);
    assert.equal(onMain(), null, 'the end landed under the same answer');
    chore('cw-other', 300000);
    const other = merge('cw-other', q, '--dry-run');
    assert.notEqual(other.status, 0, 'a chore the answer does not name is refused');
    assert.match(other.text, /approves chore-cw-start, chore-cw-end, not chore-cw-other/);
    assert.equal(onMain(), null);
  } finally { F.done(); }
});
