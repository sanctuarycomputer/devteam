import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, threadsFixture, hasTmux, until } from './lib/kit.mjs';

// worker_compact_window (the owner's): a smaller auto-compact window for workers, a spend lever. The
// launch strips every CLAUDE_CODE_* variable it sees, so a worker's window comes only from the setting.
const src = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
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

test('the window a worker gets: none when unset or refused, the tokens for all, and a share by ticket id that a resume keeps', () => {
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
  const sup = fs.readFileSync(path.join(kit, 'process', 'supervisor.md'), 'utf8');
  assert.match(sup, /\*\*Owner settings, in any PR\.\*\*[^\n]*`worker_compact_window`/);
  assert.match(sup, /## 9\. Improvement[\s\S]*\*\*A smaller compact window for workers, the owner's\.\*\*[^\n]*CLAUDE_CODE_AUTO_COMPACT_WINDOW/);
  assert.match(fs.readFileSync(path.join(kit, 'governance', 'quality.md'), 'utf8'), /`worker_compact_window`[^\n]*\(`governance-edit`\)/);
});

// A launch, end to end: a stand-in agent records the window it was started with. The tmux server
// carries a window of its own (as one started from inside an agent session would), which never
// reaches any agent; the owner's setting on main reaches workers only.
test('a worker\'s agent starts with the owner\'s window and nothing inherited; a planner never gets one', { skip: hasTmux ? false : 'no tmux' }, async () => {
  const F = threadsFixture('compact');
  const LEAK = { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '777777' };
  try {
    const calls = path.join(F.base, 'calls.jsonl');
    const agent = path.join(F.base, 'agent.mjs');
    fs.writeFileSync(agent, `import fs from 'node:fs';
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ role: process.env.DEVTEAM_ROLE, id: process.env.DEVTEAM_TICKET ?? process.env.DEVTEAM_FEATURE, window: process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? null }) + '\\n');
setInterval(() => {}, 1e6);
`);
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const cmd = JSON.stringify(`${process.execPath} ${agent}`);
    const onMain = (edit, msg) => {
      const was = fs.readFileSync(sf, 'utf8');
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
    assert.match(spawnSync('tmux', ['show-environment', '-g', 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'], { env: F.env(), encoding: 'utf8' }).stdout, /=777777/, 'the server has it');
    F.sup(['feature', 'add', 'compact', '--json', JSON.stringify({ title: 'Compact', goals: [F.goal], stories: [{ id: 'CW-S1', text: 'windows', release: 'v1.0.0' }] })]);
    const ids = Array.from({ length: 40 }, (_, i) => `cw-${String(i + 1).padStart(2, '0')}-t`);
    const arm = ids.filter((id) => inShare(id, 0.5)), out = ids.filter((id) => !inShare(id, 0.5));
    assert.ok(arm.length >= 1 && out.length >= 1);
    const tickets = { none: ids[0] === arm[0] ? out[0] : ids[0], all: null, bad: null, armed: arm.find((id) => id !== ids[0]), unarmed: out.find((id) => id !== ids[0]) };
    const rest = ids.filter((id) => !Object.values(tickets).includes(id));
    [tickets.all, tickets.bad] = rest;
    for (const id of Object.values(tickets)) F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'compact', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['CW-S1'], depends_on: [], touches: [`${id}/**`], done_when: ['its test passes'] })]);
    const lines = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    const launch = async (args, id) => {
      const n = lines().length;
      assert.match(F.sup(args, LEAK), new RegExp(`made (worker|planner) ${id}`));
      try { await until(() => lines().length > n, `the agent for ${id}`); } catch (e) { e.message += `\n${spawnSync('tmux', ['capture-pane', '-p', '-J', '-t', `=${session}:${id}`], { env: F.env(), encoding: 'utf8' }).stdout}`; throw e; }
      const got = lines().at(-1);
      assert.equal(got.id, id.replace(/^plan-/, ''));
      return got.window;
    };
    const act = (id) => JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && (a.refs ?? []).includes(id)).at(-1)?.what ?? '';

    // unset: nothing, though the supervisor's environment and the tmux server both carry a window
    assert.equal(await launch(['worker', tickets.none], tickets.none), null, 'never inherited');
    assert.doesNotMatch(act(tickets.none), /compact window/);

    // set for every worker: the worker gets it, a planner doesn't
    setWindow(200000, 'compact window for all');
    assert.equal(await launch(['worker', tickets.all], tickets.all), '200000');
    assert.match(act(tickets.all), /, with a 200000-token compact window/);
    assert.equal(await launch(['planner', 'big', '--goal', F.goal], 'plan-big'), null, 'a planner is never given one');

    // a value validate refuses: named there, and no worker gets a window from it
    setWindow({ tokens: 50000 }, 'a bad window');
    const v = F.run(F.old, ['validate'], F.SUP);
    assert.match(`${v.out}\n${v.err}`, /settings\.worker_compact_window is \{"tokens":50000\}/);
    assert.equal(await launch(['worker', tickets.bad], tickets.bad), null);

    // a share: by the ticket's id, the leaked value never in either arm
    setWindow({ tokens: 150000, share: 0.5 }, 'a trial on half');
    assert.equal(await launch(['worker', tickets.armed], tickets.armed), '150000');
    assert.equal(await launch(['worker', tickets.unarmed], tickets.unarmed), null);
    assert.match(act(tickets.armed), /with a 150000-token compact window/);
    assert.doesNotMatch(act(tickets.unarmed), /compact window/);
  } finally {
    spawnSync('tmux', ['kill-server'], { env: F.env() });
    F.done();
  }
});
