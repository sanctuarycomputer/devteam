// goal's read forms (goal [list] [--json], goal show), ack's finding lookup and observe-metrics' findings read git at one sha:
// each git question asked once, and every ticket branch's review files in one batch (readsAtOneSha,
// as status and metrics read). The answers are the ones live reads give, byte for
// byte under a frozen clock (DEVTEAM_TEST_LIVE_READS=1 is the old path), and nothing is written
// while those caches are on (DEVTEAM_TEST_READ_CACHE_TRACE): goal's write forms read live, and ack
// drops them before it writes.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, json, testDir, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const LIVE = { DEVTEAM_TEST_LIVE_READS: '1' };
const FREEZE = pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs')).href;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

// Six tickets, each with a plan review on its branch: two merged, four open (read at their branch);
// two goals; the log landed on main.
function project() {
  const F = fleetFixture('reads-at-a-sha');
  fixtures.push(F);
  const { old, ok, g, base } = F;
  const ids = ['ch-01-a', 'ch-02-b', 'ch-03-open', 'ch-04-open', 'ch-05-open', 'ch-06-open'];
  for (const id of ids) ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['the tidy check passes'], notes: 'n' })], SUP);
  const origin = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
  const goalArgs = (title, priority) => ['goal', 'add', '--title', title, '--outcome', 'it ships', '--measure', 'shipped', '--target', '1', '--unit', 'x', '--direction', 'up', '--source', 'owner', '--priority', String(priority), '--from', origin];
  const goals = [ok(old, goalArgs('Ship it', 1), SUP), ok(old, goalArgs('Tidy up', 2), SUP)];
  F.land();
  for (const id of ids) {
    const dir = `docs/devteam/project/tickets/${id}`;
    g(['checkout', '-q', '-b', `ticket/${id}`, 'main'], old);
    write(path.join(old, `${id}/a.txt`), `${id}\n`);
    write(path.join(old, `${dir}/reviews/plan-1.md`), `# Review\n\n- Stage: plan\n- Pass: 1\n\nVerdict: APPROVE ${'a'.repeat(40)}\n`);
    g(['add', '-A', id, dir], old);
    g(['commit', '-qm', `${id} work`], old);
    g(['checkout', '-q', 'main'], old);
    if (!id.endsWith('-open')) g(['merge', '-q', '--no-ff', '-m', `Merge from ticket/${id}`, `ticket/${id}`], old);
  }
  g(['push', '-q', 'origin', 'main'], old);
  // every git call a command makes, one line each
  const bin = path.join(base, 'bin');
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  write(path.join(bin, 'git'), `#!/bin/sh\n[ -n "$GIT_CALLS" ] && printf '%s\\n' "$*" >> "$GIT_CALLS"\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  let n = 0;
  // the kit run cold (no warm process, so --import takes), its git calls counted, the clock frozen
  // when freeze is given
  const kit = (args, env = {}, freeze = null) => {
    const calls = path.join(base, `calls-${++n}.log`);
    const r = spawnSync(process.execPath, [...(freeze ? ['--import', FREEZE] : []), path.join(old, 'docs/devteam/scripts/devteam.mjs'), ...args], {
      cwd: old, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: F.env({ ...env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, GIT_CALLS: calls, ...(freeze ? { DEVTEAM_TEST_FREEZE_AT: freeze } : {}) }),
    });
    const made = fs.existsSync(calls) ? cliRead(fs.readFileSync, fs, calls, 'utf8').trim().split('\n').filter(Boolean) : [];
    return { status: r.status, out: r.stdout, err: r.stderr, calls: made };
  };
  // the run folder (the live log, the caches metrics rewrites) as it is, and put back
  const runDir = path.join(old, 'docs/devteam/run');
  const snap = () => { const to = path.join(base, `run-snap-${++n}`); fs.cpSync(runDir, to, { recursive: true }); return to; };
  const restore = (from) => { fs.rmSync(runDir, { recursive: true, force: true }); fs.cpSync(from, runDir, { recursive: true }); };
  const logText = () => { const d = path.join(runDir, 'log'); return Object.fromEntries(fs.readdirSync(d).sort().map((f) => [f, cliRead(fs.readFileSync, fs, path.join(d, f), 'utf8')])); };
  return { F, ids, goals, kit, snap, restore, logText };
}

const perTicketShows = (calls) => calls.filter((c) => /^show \S*:docs\/devteam\/project\/tickets\/[^/]+\//.test(c));

test('goal and ack read at one sha: the same answers, in fewer git calls, and every write reads live', async (t) => {
  const P = project();
  const { kit, goals, ids } = P;
  // a minute after the fixture's last line, the same for every run compared
  const frozen = new Date(Date.now() + 60000).toISOString();

  await t.test('goal --json, goal list and goal show answer byte for byte as live reads do', () => {
    for (const args of [['goal', '--json'], ['goal', 'list', '--json'], ['goal'], ['goal', 'list'], ['goal', 'show', goals[0]], ['goal', 'show', 'upkeep']]) {
      const live = kit(args, { ...SUP, ...LIVE }, frozen);
      const now = kit(args, SUP, frozen);
      assert.equal(live.status, 0, `${args.join(' ')} live: ${live.err}`);
      assert.equal(now.status, 0, `${args.join(' ')}: ${now.err}`);
      assert.ok(now.out.length > 20, `${args.join(' ')} says something`);
      assert.equal(now.out, live.out, `${args.join(' ')}: the same bytes`);
    }
  });

  await t.test('goal --json asks git far less: no review file read per ticket', () => {
    const live = kit(['goal', '--json'], { ...SUP, ...LIVE });
    const now = kit(['goal', '--json'], SUP);
    assert.ok(perTicketShows(live.calls).length >= 4, `live reads go one file at a time (${perTicketShows(live.calls).length}):\n${live.calls.join('\n')}`);
    assert.deepEqual(perTicketShows(now.calls), [], 'nothing shown per ticket');
    // each open branch's reviews: one listing and one batch, however many files (a ticket's own cost)
    assert.ok(now.calls.length < live.calls.length, `${now.calls.length} git calls at one sha against ${live.calls.length} live:\n${now.calls.join('\n')}`);
    assert.ok(now.calls.length <= 40, `${now.calls.length} git calls:\n${now.calls.join('\n')}`);
  });

  await t.test('ack: the finding looked up as live reads find it, the same line written, a gone one refused', () => {
    const found = json(kit(['metrics', '--json'], SUP, frozen).out).findings;
    const f = found.find((x) => x.kind === 'idle-capacity');
    assert.ok(f, `the fixture has its idle-capacity finding: ${found.map((x) => `${x.kind} ${x.subject}`).join(', ')}`);
    const args = ['ack', f.kind, String(f.subject), '--reason', 'the fixture waits on purpose'];
    const before = P.snap();
    const live = kit(args, { ...SUP, ...LIVE }, frozen);
    const liveLog = P.logText();
    P.restore(before);
    const now = kit(args, SUP, frozen);
    // put back whatever happens: the cases after this one ack the same finding
    try {
      assert.equal(live.status, 0, live.err);
      assert.equal(now.status, 0, now.err);
      assert.equal(now.out, live.out);
      assert.deepEqual(P.logText(), liveLog, 'the same log, line for line');
      assert.ok(now.calls.length < live.calls.length, `${now.calls.length} git calls at one sha against ${live.calls.length} live`);
      assert.deepEqual(perTicketShows(now.calls), [], 'nothing shown per ticket');
    } finally { P.restore(before); }
    const unchanged = P.logText();
    // a finding that is not there now: refused, before anything is written, as live reads refuse it
    const gone = ['ack', 'idle-capacity', '99 ready', '--reason', 'r'];
    const a = kit(gone, { ...SUP, ...LIVE }, frozen);
    const b = kit(gone, SUP, frozen);
    assert.notEqual(b.status, 0);
    assert.equal(b.status, a.status);
    assert.equal(b.err, a.err);
    assert.match(b.err, /no current finding idle-capacity "99 ready"/);
    assert.deepEqual(P.logText(), unchanged, 'nothing written');
  });

  await t.test('ack reads each run afresh: a finding that changed since is refused, the new one taken', () => {
    const subject = () => String(json(kit(['metrics', '--json'], SUP).out).findings.find((x) => x.kind === 'idle-capacity')?.subject);
    const was = subject();
    const before = P.snap();
    // a ready ticket held: idle capacity now counts one fewer
    P.F.ok(P.F.old, ['ticket', 'hold', 'ch-06-open', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)], SUP);
    const is = subject();
    assert.notEqual(is, was, `holding a ticket changes the finding (${was})`);
    const r = kit(['ack', 'idle-capacity', was, '--reason', 'r'], SUP);
    assert.notEqual(r.status, 0, `the old finding is refused: ${r.out}`);
    assert.match(r.err, /no current finding/);
    try {
      if (is !== 'undefined') assert.equal(kit(['ack', 'idle-capacity', is, '--reason', 'r'], SUP).status, 0, 'the finding as it is now is taken');
    } finally { P.restore(before); }
  });

  // The tick's metrics step read its findings live: on a fleet of ~500 tickets that was thousands of
  // git processes (each ticket's branch resolved, and its reviews listed, several times over), so
  // observe-metrics ran past its caller's bound and the tick skipped it, leaving spend and metrics
  // lines days stale. It reads them at one sha now, and writes after.
  await t.test('observe-metrics reads its findings at one sha: the same lines written, no ticket ref asked one at a time, and no write with a cache on', () => {
    const TRACE = { DEVTEAM_TEST_READ_CACHE_TRACE: '1' };
    const writes = (r) => r.err.split('\n').filter((l) => l.startsWith('log write '));
    const perRef = (calls) => calls.filter((c) => /^rev-parse --verify --quiet refs\/(heads|remotes\/origin)\/ticket\//.test(c));
    // an open branch's reviews: one listing per read phase (the findings, the digest's moves, the hub's cache)
    const listings = (calls) => calls.filter((c) => /^ls-tree .*refs\/heads\/ticket\//.test(c));
    const open = ids.filter((id) => id.endsWith('-open')).length;
    const before = P.snap();
    const live = kit(['observe-metrics'], { ...SUP, ...LIVE, ...TRACE }, frozen);
    const liveLog = P.logText();
    P.restore(before);
    const now = kit(['observe-metrics'], { ...SUP, ...TRACE }, frozen);
    try {
      assert.equal(live.status, 0, live.err);
      assert.equal(now.status, 0, now.err);
      assert.match(now.out, /new observation\(s\)/);
      assert.equal(now.out, live.out);
      assert.ok(writes(now).some((l) => l.startsWith('log write observation:')), `the fixture's findings are written: ${now.out} ${now.err}`);
      assert.deepEqual(P.logText(), liveLog, 'the same log, line for line');
      assert.deepEqual(writes(now).filter((l) => / on$/.test(l)), [], 'observe-metrics wrote with a read cache on');
      assert.ok(perRef(live.calls).length >= 3 * ids.length, `live reads ask each ticket's refs one at a time (${perRef(live.calls).length})`);
      assert.deepEqual(perRef(now.calls), [], `no ticket ref asked one at a time:\n${now.calls.join('\n')}`);
      assert.ok(listings(now.calls).length <= 3 * open, `${listings(now.calls).length} review listings for ${open} open branches (${listings(live.calls).length} live)`);
      assert.ok(now.calls.length * 2 < live.calls.length, `${now.calls.length} git calls at one sha against ${live.calls.length} live`);
    } finally { P.restore(before); }
  });

  await t.test('nothing is written while the read caches are on: ack, and goal\'s write forms', () => {
    const TRACE = { ...SUP, DEVTEAM_TEST_READ_CACHE_TRACE: '1' };
    const writes = (r) => r.err.split('\n').filter((l) => l.startsWith('log write '));
    const runs = [
      ['goal', 'set', goals[1], '--title', 'Tidy up the repo'],
      ['goal', 'hold', goals[1], 'drain', '--reason', 'the owner wants it later', '--for', 'external:the-owner', '--until', new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)],
    ];
    const f = json(kit(['metrics', '--json'], SUP).out).findings.find((x) => x.kind === 'idle-capacity');
    assert.ok(f, 'a finding to ack');
    runs.unshift(['ack', f.kind, String(f.subject), '--reason', 'traced']);
    for (const args of runs) {
      const r = kit(args, TRACE);
      assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`);
      assert.ok(writes(r).length, `${args.join(' ')} wrote a line: ${r.err}`);
      assert.deepEqual(writes(r).filter((l) => / on$/.test(l)), [], `${args.join(' ')} wrote with a read cache on`);
    }
    const added = kit(['goal', 'add', '--title', 'Owner goal', '--owner'], { DEVTEAM_TEST_READ_CACHE_TRACE: '1' });
    assert.equal(added.status, 0, added.err);
    assert.deepEqual(writes(added).filter((l) => / on$/.test(l)), [], 'goal add wrote with a read cache on');
    const read = kit(['goal', 'reading', goals[0], '--value', '0', '--owner'], { DEVTEAM_TEST_READ_CACHE_TRACE: '1' });
    assert.equal(read.status, 0, read.err);
    assert.deepEqual(writes(read).filter((l) => / on$/.test(l)), [], 'goal reading wrote with a read cache on');
    const decided = kit(['goal', 'decide', goals[1], 'let-go'], { DEVTEAM_TEST_READ_CACHE_TRACE: '1' });
    assert.equal(decided.status, 0, decided.err);
    assert.deepEqual(writes(decided).filter((l) => / on$/.test(l)), [], 'goal decide wrote with a read cache on');
    // the read forms write nothing at all
    for (const args of [['goal', '--json'], ['goal', 'show', goals[0]]]) assert.deepEqual(writes(kit(args, TRACE)), [], `${args.join(' ')} writes nothing`);
  });
});
