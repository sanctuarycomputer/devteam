// Each worker and planner gets a temp folder of its own (session-bounds@1 §8), named on its agent's launch line
// and nowhere else. Real tmux on each fixture's own server, with a stand-in agent that writes down what it was given.
// Run: env -u TMUX HOME="$(mktemp -d)" node --test --test-concurrency=1 test/session-bounds.temp-folder.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hasTmux, sessionOf, threadsFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { sessionBounds } from '../docs/devteam/scripts/lib/hub/bounds.mjs';

const read = (f) => cliRead(fs.readFileSync, fs, f, 'utf8');
const rows = (f) => (fs.existsSync(f) ? read(f).split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
// the markers of the session that runs this test, taken out: a case that wants some sets its own
const MARKERS = Object.fromEntries(Object.keys(process.env).filter((k) => /^(CLAUDECODE|CLAUDE_CODE_.*|CLAUDE_PID|DEVTEAM_SUPERVISOR_POLICY)$/.test(k)).map((k) => [k, undefined]));
const realTmux = (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, 'tmux')).find((f) => fs.existsSync(f));
const skip = hasTmux ? false : 'no tmux';
const T = 'tf-01-a';

// A project whose agent writes down its TMPDIR, with a temp folder short enough for a session's own to fit,
// and a tmux first on PATH that keeps every line typed into a pane, byte for byte.
function project(name, settings = {}) {
  const F = threadsFixture(name, { home: true });
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir().length > 35 ? '/tmp' : os.tmpdir(), 'tf-')));
  const calls = path.join(F.base, 'calls.jsonl');
  const typed = path.join(F.base, 'typed');
  const agent = path.join(F.base, 'agent.mjs');
  write(agent, `import fs from 'node:fs';
const e = process.env, t = e.TMPDIR ?? null;
const st = (d) => { try { const s = fs.lstatSync(d); return { folder: s.isDirectory(), mode: s.mode & 0o777, mine: s.uid === process.getuid() }; } catch { return null; } };
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ role: e.DEVTEAM_ROLE ?? null, id: e.DEVTEAM_TICKET ?? e.DEVTEAM_FEATURE ?? null, tmp: t, at: t && st(t), above: t && st(t + '/..') }) + '\\n');
setInterval(() => {}, 1e6);
`);
  const bin = path.join(F.base, 'bin');
  write(path.join(bin, 'tmux'), `#!/bin/sh\nif [ "$1" = send-keys ] && [ "$4" = -l ]; then printf '%s\\n' "$5" >> '${typed}'; fi\nexec '${realTmux}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'tmux'), 0o755);
  const cmd = `${process.execPath} ${agent}`;
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const set = (o) => {
    fs.writeFileSync(sf, read(sf).replace(/```json devteam\s*\n([\s\S]*?)\n```/, (_m, j) => `\`\`\`json devteam\n${JSON.stringify({ ...JSON.parse(j), ...o }, null, 2)}\n\`\`\``));
    F.g(['commit', '-qam', 'settings'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  };
  set({ agent_command: cmd, resume_command: cmd, ...settings });
  const env = (extra = {}) => F.env({ ...MARKERS, TMPDIR: tmp, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...extra });
  const cli = (args, extra = {}, cwd = F.old) => { const r = spawnSync(process.execPath, [path.join(cwd, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd, env: env({ DEVTEAM_ROLE: 'supervisor', ...extra }), encoding: 'utf8' }); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}${r.stdout}`); return r.stdout; };
  F.sup(['feature', 'add', 'temp', '--json', JSON.stringify({ title: 'Temp', goals: [F.goal], stories: [{ id: 'TF-S1', text: 'a folder', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', T, '--json', JSON.stringify({ title: T, feature: 'temp', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['TF-S1'], depends_on: [], touches: ['a/**'], done_when: ['its test passes'] })]);
  const start = async (args, extra, cwd) => {
    const n = rows(calls).length, said = cli(args, extra, cwd);
    // bounded here, so a start whose agent never comes up fails with what its panes show
    for (const end = Date.now() + 45000; rows(calls).length === n;) {
      if (Date.now() > end) assert.fail(`no agent from ${args.join(' ')} (${said.trim()}); typed:\n${fs.existsSync(typed) ? read(typed) : 'nothing'}`);
      await new Promise((r) => { setTimeout(r, 50); });
    }
    return rows(calls).at(-1);
  };
  const tmux = (args) => spawnSync('tmux', args, { env: env(), encoding: 'utf8' });
  const close = (w, root = F.old) => assert.equal(tmux(['kill-window', '-t', `=${sessionOf(root, name)}:${w}`]).status, 0);
  // the launch line last typed, and what is typed today after whatever comes before the agent's command
  const line = () => read(typed).split('\n').filter((l) => l.includes(agent)).at(-1);
  const rest = (w) => `${cmd} 'Your prompt for this session is in the file ${path.join(fs.realpathSync(F.old), 'docs/devteam/run/prompts', `${w}.txt`)}. Read all of it now, every part (a long file takes more than one read), and follow it.'`;
  const done = () => { tmux(['kill-server']); F.done(); fs.rmSync(tmp, { recursive: true, force: true }); };
  return { ...F, tmp, calls, cli, start, set, tmux, close, line, rest, done };
}
const own = (P, got, what) => {
  assert.match(String(got.tmp), new RegExp(`^${P.tmp}/dt/[0-9a-f]{8}$`), `${what}: a temp folder of its own`);
  assert.deepEqual(got.at, { folder: true, mode: 0o700, mine: true }, `${what}: there, and private to the user`);
  assert.deepEqual(got.above, { folder: true, mode: 0o700, mine: true }, `${what}: as is the folder it is in`);
};

test('D1 a worker and a planner each start in a private temp folder of their own, the same on a resume', { skip }, async () => {
  const P = project('tfown');
  try {
    const w = await P.start(['worker', T]);
    own(P, w, 'the worker');
    // the one the hub works out for it, from the project's path as its list of projects has it
    const hubs = (kind, id) => sessionBounds.tempFolder(P.tmp, sessionBounds.id(kind, fs.realpathSync(P.old), id));
    assert.equal(w.tmp, hubs('worker', T), 'the worker: the folder the hub looks in');
    const p = await P.start(['planner', 'big', '--goal', P.goal]);
    own(P, p, 'the planner');
    assert.equal(p.tmp, hubs('planner', 'big'), 'the planner: the folder the hub looks in');
    assert.notEqual(p.tmp, w.tmp, 'two sessions, two folders');
    write(path.join(w.tmp, 'kept'), 'x');
    for (const d of [w.tmp, path.dirname(w.tmp)]) fs.chmodSync(d, 0o755);
    P.close(T);
    const again = await P.start(['worker', T, '--resume']);
    own(P, again, 'the resumed worker');
    assert.equal(again.tmp, w.tmp, 'a resume gets the same folder');
    assert.ok(fs.existsSync(path.join(w.tmp, 'kept')), 'with what was in it');
    P.close('plan-big');
    assert.equal((await P.start(['planner', 'big', '--resume'])).tmp, p.tmp, 'and so does a planner');
  } finally { P.done(); }
});

test('D2 two projects with a ticket of the same id get different folders', { skip }, async () => {
  const P = project('tftwo');
  try {
    const other = path.join(P.base, 'other');
    fs.cpSync(P.old, other, { recursive: true });
    const a = await P.start(['worker', T]);
    const b = await P.start(['worker', T], {}, other);
    own(P, a, 'one project');
    own(P, b, 'the other');
    assert.equal(b.id, a.id);
    assert.notEqual(b.tmp, a.tmp);
  } finally { P.done(); }
});

test('D3 no other session gets one', { skip }, async (t) => {
  const P = project('tfrest', { owner_sessions: true });
  const today = (got, role) => { assert.equal(got.role, role); assert.equal(got.tmp, P.tmp, `${role}: the temp folder it has today`); };
  try {
    await t.test('a supervisor', async () => today(await P.start(['recover', '--force'], { DEVTEAM_ROLE: '', DEVTEAM_CSWAP: 'off' }), 'supervisor'));
    await t.test('a responder', async () => today(await P.start(['responder']), 'responder'));
    // the owner's new thread starts its own session
    await t.test('an interactive session', async () => today(await P.start(['thread', 'new', '--title', 'Hello', '--', 'hello there'], { DEVTEAM_ROLE: undefined }), 'session'));
    await t.test('the operator', async () => today(await P.start(['operator-thread', 'start'], { DEVTEAM_ROLE: '' }), 'operator'));
    assert.ok(!fs.existsSync(path.join(P.tmp, 'dt')), 'and none is made');
  } finally { P.done(); }
});

test('D4 with no folder to give, a worker starts with the temp folder it has today', { skip }, async (t) => {
  const P = project('tfnone');
  const dt = path.join(P.tmp, 'dt');
  // the pane has the tmux server's TMPDIR, the first start's; each start here is told its own
  const today = async (what, tmp = P.tmp) => {
    const got = await P.start(fs.existsSync(path.join(P.old, '.worktrees', T)) ? ['worker', T, '--resume'] : ['worker', T], { TMPDIR: tmp });
    P.close(T);
    assert.equal(got.tmp, P.tmp, `${what}: today's`);
    assert.equal(P.line(), P.rest(T), `${what}: today's line`);
  };
  try {
    P.tmux(['new-session', '-d', '-s', sessionOf(P.old, 'tfnone'), '-n', 'keep', 'sleep 600']);
    await t.test('over 60 characters', async () => {
      const long = (n) => { const d = path.join(P.tmp, 'x'.repeat(n - P.tmp.length - 1 - '/dt/12345678'.length)); fs.mkdirSync(d); return d; };
      await today('61', long(61));
      const at = long(60);
      const got = await P.start(['worker', T, '--resume'], { TMPDIR: at });
      P.close(T);
      assert.equal(got.tmp.length, 60);
      assert.equal(path.dirname(path.dirname(got.tmp)), at, '60 still fits');
    });
    await t.test('a file in its place', async () => {
      fs.rmSync(dt, { recursive: true, force: true });
      fs.writeFileSync(dt, '');
      try { await today('a file'); } finally { fs.rmSync(dt); }
    });
    const away = path.join(P.tmp, 'away');
    await t.test('a link in place of dt', async () => {
      fs.mkdirSync(away);
      fs.symlinkSync(away, dt);
      try { await today('a link for dt'); } finally { fs.rmSync(dt); }
      assert.deepEqual(fs.readdirSync(away), [], 'nothing made through it');
    });
    await t.test('a link in place of the folder', async () => {
      const got = await P.start(['worker', T, '--resume']);
      P.close(T);
      own(P, got, 'with no link');
      fs.rmdirSync(got.tmp);
      fs.symlinkSync(away, got.tmp);
      await today('a link for the folder');
    });
    await t.test('a temp folder that is not there', () => today('gone', path.join(P.tmp, 'gone')));
    // the agent runs in its worktree, so a path from here would name another place there
    await t.test('a temp folder that is not a full path', async () => {
      fs.mkdirSync(path.join(P.old, 'rel'));
      await today('a relative one', 'rel');
      assert.ok(!fs.existsSync(path.join(P.old, 'rel/dt')), 'and none is made');
    });
  } finally { P.done(); }
});

test('D5 the tmux server a start makes, and worktree_setup, keep the temp folder they have today', { skip }, async (t) => {
  const P = project('tfsrv');
  try {
    const seen = path.join(P.base, 'setup');
    P.set({ worktree_setup: `printf %s "$TMPDIR" > '${seen}'` });
    const got = await P.start(['worker', T]);
    await t.test('the agent alone has the folder', () => own(P, got, 'the agent'));
    await t.test('worktree_setup', () => assert.equal(read(seen), P.tmp));
    await t.test('the tmux server, and its session', () => {
      assert.equal(P.tmux(['show-environment', '-g', 'TMPDIR']).stdout, `TMPDIR=${P.tmp}\n`);
      assert.equal(P.tmux(['show-environment', '-t', `=${sessionOf(P.old, 'tfsrv')}`, 'TMPDIR']).stdout, '');
    });
  } finally { P.done(); }
});

test('D6 but for the folder, the launch line is today\'s, byte for byte', { skip }, async (t) => {
  const P = project('tfline');
  const M = { CLAUDECODE: '1', CLAUDE_PID: '4242' };
  try {
    let args = ['worker', T];
    const says = (what, before, extra) => t.test(what, async () => {
      const got = await P.start(args, extra);
      args = ['worker', T, '--resume'];
      P.close(T);
      assert.equal(P.line(), `TMPDIR='${got.tmp}' ${before}${P.rest(T)}`);
    });
    await says('no markers', '', {});
    await says('markers', 'env -u CLAUDECODE -u CLAUDE_PID ', M);
    P.set({ worker_compact_window: 200000 });
    await says('a compact window', 'env CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000 ', {});
    await says('both', 'env -u CLAUDECODE -u CLAUDE_PID CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000 ', M);
    await t.test('a planner, which gets no window', async () => {
      const p = await P.start(['planner', 'big', '--goal', P.goal]);
      assert.equal(P.line(), `TMPDIR='${p.tmp}' ${P.rest('plan-big')}`);
    });
  } finally { P.done(); }
});
