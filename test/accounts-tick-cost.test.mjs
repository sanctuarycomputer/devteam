// The minute tick's two repeated costs. A session worktree that failed its gone-check (sessionWorktreeGone:
// a network ls-remote and two status walks) is not asked again until what it was judged on changes
// (HEAD, the branch as last pushed, its index or top folder) or SESSION_GONE_RECHECK_MS passes, and a
// removal still runs every check afresh. cswap list, the machine's answer, is run once for every
// dashboard on the machine within CSWAP_LIST_MS, a failed one is kept for CSWAP_LIST_FAILED_MS only, and
// a cswap run that can change the accounts drops it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fleetFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { kitProbe } from './lib/kit-code.mjs';

const read = (f) => (fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8') : '');
// a probe of the fixture's kit (kit-code@1), run in a process of its own in the fixture's checkout, as the tick is
const runProbe = (F, file, env) => {
  const r = spawnSync(process.execPath, [file], { cwd: F.old, env: { ...F.env({}), ...env }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').pop());
};

test('a failed gone-check is not asked again until HEAD or the pushed branch changes, or an hour passes', () => {
  const F = fleetFixture('gone-memo', { home: true });
  try {
    const T = 't-20270101-000000000-memo';
    const wt = path.join(F.old, '.worktrees', `session-${T}`);
    F.g(['worktree', 'add', '-q', '-b', `session/${T}`, wt], F.old);
    // every git the check runs, logged: a stand-in first on PATH that hands each call to the real one
    const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    const bin = path.join(F.base, 'gitlog-bin');
    const log = path.join(F.base, 'git.log');
    write(path.join(bin, 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\nexec ${JSON.stringify(realGit)} "$@"\n`);
    fs.chmodSync(path.join(bin, 'git'), 0o755);
    const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    const lsRemotes = () => read(log).split('\n').filter((l) => l.startsWith('ls-remote ')).length;
    const statuses = () => read(log).split('\n').filter((l) => l.startsWith('status ')).length;
    const probe = kitProbe(path.join(F.old, 'docs/devteam'), 'gone-probe.mjs', { names: ['out', 'sessionWorktreeGone'], body: 'const r = [];\nfor (let i = 0; i < Number(process.env.N); i++) r.push(sessionWorktreeGone(process.env.T, process.env.WT));\nout(JSON.stringify(r));' });
    const gone = (n = 1) => runProbe(F, probe, { ...env, N: String(n), T, WT: wt });
    const memo = path.join(F.old, 'docs/devteam/run/session-gone', `session-${T}`);

    // never pushed: it fails once on origin's answer, and the next asks remember it, without a network call
    let r = gone(3);
    assert.deepEqual(r.map((x) => x.ok), [false, false, false]);
    assert.ok(r.every((x) => x.why === 'its branch is not on origin as its worktree has it'), JSON.stringify(r));
    assert.deepEqual(r.map((x) => !!x.remembered), [false, true, true]);
    assert.equal(lsRemotes(), 1);
    assert.ok(fs.existsSync(memo), 'remembered');

    // a new commit (HEAD changed) is asked about afresh
    write(path.join(wt, 'work.txt'), 'work\n');
    F.g(['add', 'work.txt'], wt);
    F.g(['commit', '-qm', 'work'], wt);
    r = gone(2);
    assert.deepEqual(r.map((x) => [x.ok, !!x.remembered]), [[false, false], [false, true]]);
    assert.equal(lsRemotes(), 2);

    // an hour on, it is asked again though nothing changed
    const m = JSON.parse(read(memo));
    fs.writeFileSync(memo, JSON.stringify({ ...m, at: Date.now() - 3600000 - 1000 }));
    r = gone();
    assert.equal(r[0].remembered, undefined);
    assert.equal(lsRemotes(), 3);

    // uncommitted work, once on origin: remembered too, with both status walks run only on a real check
    F.g(['push', '-q', 'origin', `session/${T}`], wt);
    write(path.join(wt, 'draft.txt'), 'not committed\n');
    const walks = statuses();
    r = gone(2);
    assert.deepEqual(r.map((x) => [x.ok, x.why, !!x.remembered]), [[false, 'it has uncommitted work', false], [false, 'it has uncommitted work', true]]);
    assert.equal(lsRemotes(), 4);
    assert.equal(statuses(), walks + 1);

    // the draft gone (a file removed at its top folder): checked afresh, every check run, and removed
    fs.rmSync(path.join(wt, 'draft.txt'));
    r = gone();
    assert.equal(r[0].ok, true, JSON.stringify(r));
    assert.equal(lsRemotes(), 5);
    assert.equal(statuses(), walks + 3);
    assert.ok(!fs.existsSync(wt), 'removed');
    assert.ok(!fs.existsSync(memo), 'its memo went with it');
  } finally { F.done(); }
});

test('two callers within the TTL run cswap list once; a failure is kept briefly, and a switch drops the list', () => {
  const F = fleetFixture('cswap-list-cache', { home: true });
  try {
    const bin = path.join(F.base, 'cswap-bin', 'cswap');
    const calls = path.join(F.base, 'cswap-calls');
    const answer = path.join(F.base, 'cswap-answer');
    fs.writeFileSync(answer, JSON.stringify({ accounts: [{ number: 1, email: 'a@example.com', active: true }] }));
    write(bin, `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(calls)}\ncat ${JSON.stringify(answer)}\n`);
    fs.chmodSync(bin, 0o755);
    // the shared list as a machine has it (test/lib/kit.mjs turns it off for every other test)
    const env = { DEVTEAM_CSWAP: bin, DEVTEAM_CSWAP_LIST_MS: '' };
    const lists = () => read(calls).split('\n').filter((l) => l.startsWith('list ')).length;
    const probe = kitProbe(path.join(F.old, 'docs/devteam'), 'cswap-probe.mjs', { names: ['out', 'cswapAccounts', 'findCswap', 'runCswap'], body: "if (process.env.DO === 'switch') { runCswap(findCswap(), ['switch', '2', '--json']); out('true'); } else out(JSON.stringify(cswapAccounts(findCswap())));" });
    const accounts = () => runProbe(F, probe, env);
    const file = path.join(F.home, '.devteam', `cswap-list-${process.env.DEVTEAM_HUB_PORT ?? 4320}.json`);

    // two callers (two projects' ticks) within the TTL: one cswap list between them, the same answer
    const a = accounts();
    const b = accounts();
    assert.deepEqual(a, b);
    assert.equal(a[0].email, 'a@example.com');
    assert.equal(lists(), 1);
    assert.ok(fs.existsSync(file), 'the shared list is in the home');

    // past the TTL it is asked again
    const c = JSON.parse(read(file));
    fs.writeFileSync(file, JSON.stringify({ ...c, at: Date.now() - 60000 }));
    accounts();
    assert.equal(lists(), 2);

    // a cswap run that can change the accounts drops it: the next caller asks again and sees the change
    fs.writeFileSync(answer, JSON.stringify({ accounts: [{ number: 2, email: 'b@example.com', active: true }] }));
    runProbe(F, probe, { ...env, DO: 'switch' });
    assert.equal(accounts()[0].email, 'b@example.com');
    assert.equal(lists(), 3);

    // a failed list is shared for seconds only
    fs.writeFileSync(file, JSON.stringify({ dropped: Date.now() }));
    fs.writeFileSync(answer, 'not json');
    assert.equal(accounts(), null);
    assert.equal(accounts(), null);
    assert.equal(lists(), 4);
    const f = JSON.parse(read(file));
    fs.writeFileSync(file, JSON.stringify({ ...f, at: Date.now() - 11000 }));
    fs.writeFileSync(answer, JSON.stringify({ accounts: [{ number: 2, email: 'b@example.com', active: true }] }));
    assert.equal(accounts()[0].email, 'b@example.com');
    assert.equal(lists(), 5);
  } finally { F.done(); }
});
