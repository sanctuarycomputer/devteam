// machine prune's guards, each with a case that fails when the guard is gone (the safety final of PR
// #1297): what must never be removed or stopped, whatever a class's rule says. A checkout at any depth, a
// file written to lately, anything in use, anything of the operator's or stacksbot's, a claude's own tool
// under another name, an agent whose output goes to a file, a project being moved, and everything that
// changed between the survey and the act.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, write } from './lib/kit.mjs';
import { pruneFixture, transcript, SUP, IDLE, IDLE_SH, linux, key, age, alive, waitGone, pause, of } from './lib/prune-fixture.mjs';

const DEEP = 'a/b/c/d/e/f/g/h/i';
const procs = { skip: !linux && 'the process classes read /proc' };
const doneOf = (r, where) => r.findings.filter((f) => f.where === where).map((f) => [f.class, f.safe, f.done]);

// one old entry of each class that removes files: [class, its path, how many days untouched]
const entries = (F, tag) => {
  const scratchRoot = path.join(F.tmp, `claude-${process.getuid?.() ?? 0}`);
  return [
    ['temp-ephemeral', path.join(F.tmp, `tmp.${tag}`), 2],
    ['temp-stale', path.join(F.tmp, `${tag}-left-here`), 8],
    ['browser-profile-stale', path.join(F.tmp, `puppeteer_dev_chrome_profile-${tag}`), 2],
    ['cache-npx', path.join(F.home, '.npm', '_npx', tag), 15],
    ['devteam-litter', path.join(F.home, '.devteam', `repos-${tag === 'plain' ? 23451 : tag === 'fresh' ? 23452 : tag === 'git' ? 23453 : 23454}`), 2],
    ['scratch-stale', path.join(scratchRoot, key(`/somewhere/${tag}`)), 4],
    ['scratch-session', path.join(scratchRoot, 's', `${tag}-1`), 4],
  ];
};

test('a file class removes nothing that holds a git checkout, or anything written to lately, however deep', () => {
  const F = pruneFixture('safety-files');
  try {
    const make = (tag, put) => entries(F, tag).map(([cls, p, days]) => { write(path.join(p, DEEP, 'f.txt'), 'x'); put?.(path.join(p, DEEP)); age(p, days); return [cls, p]; });
    const plain = make('plain');
    const fresh = make('fresh');
    for (const [, p] of fresh) fs.utimesSync(path.join(p, DEEP, 'f.txt'), new Date(), new Date());
    const git = make('git', (d) => write(path.join(d, 'repo', '.git', 'HEAD'), 'ref: refs/heads/main\n'));
    // a linked worktree's .git is a file; a bare repository has no .git; one inside node_modules
    const file = make('link', (d) => write(path.join(d, 'wt', '.git'), 'gitdir: /somewhere\n'));
    const bare = path.join(F.tmp, 'bare-left'); for (const n of ['HEAD', 'objects/x', 'refs/y']) write(path.join(bare, 'a', 'mirror', n), 'x'); age(bare, 8);
    const inModules = path.join(F.tmp, 'modules-left'); write(path.join(inModules, 'node_modules', 'x', '.git', 'HEAD'), 'x'); age(inModules, 8);
    // a checkout someone also wrote beside today is still reported, not dropped in silence
    const both = path.join(F.tmp, 'both-left'); write(path.join(both, DEEP, 'r', '.git', 'HEAD'), 'x'); write(path.join(both, DEEP, 'z.txt'), 'x'); age(both, 8); fs.utimesSync(path.join(both, DEEP, 'z.txt'), new Date(), new Date());
    // a group: one of its six holds a checkout, one was written to today
    const group = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const p = path.join(F.tmp, `audit-run-${i}x${i}`); write(path.join(p, DEEP, 'f'), 'x'); if (i === 3) write(path.join(p, DEEP, 'r', '.git', 'HEAD'), 'x'); age(p, 8); return p; });
    fs.utimesSync(path.join(group[4], DEEP, 'f'), new Date(), new Date());
    const held = [...git, ...file, ['temp-stale', bare], ['temp-stale', inModules], ['temp-stale', both], ['temp-stale', group[2]]];

    for (const apply of [false, true]) {
      const r = F.prune(apply ? ['--apply'] : []);
      const at = (p) => doneOf(r, p);
      for (const [cls, p] of plain) assert.deepEqual(at(p), [[cls, true, apply ? 'removed' : undefined]], `${cls}: a plain one is SAFE`);
      for (const [cls, p] of fresh) assert.deepEqual(at(p), [], `${cls}: one written to today is no finding`);
      for (const [cls, p] of held) {
        assert.deepEqual(at(p), [['scratch-checkout', false, undefined]], `${cls} ${p}: a checkout inside is reported`);
        assert.match(r.findings.find((f) => f.where === p).why, /holds a git checkout/);
      }
      const g = r.findings.find((f) => f.items);
      assert.deepEqual(g.items.map((i) => i.where), group.filter((_, i) => i !== 2 && i !== 4));
      assert.match(g.what, /^6 temp entries/);
      if (apply) assert.equal(g.done, 'removed 6 of 6');
    }
    for (const [, p] of plain) assert.ok(!fs.existsSync(p), `${p} removed`);
    for (const [, p] of [...fresh, ...held]) assert.ok(fs.existsSync(path.join(p)), `${p} kept`);
    assert.ok(fs.existsSync(group[4]));

    // what can't be read whole is never taken for clean
    const big = path.join(F.tmp, 'big-left'); for (let i = 0; i < 60; i++) write(path.join(big, 'd', `f${i}`), 'x'); age(big, 8);
    const u = F.prune(['--apply', '--only', 'temp-stale'], { DEVTEAM_PRUNE_WALK_MAX: '50' });
    assert.deepEqual(doneOf(u, big), [['temp-stale', false, undefined]]);
    assert.match(u.findings.find((f) => f.where === big).why, /not judged: too big to read whole/);
    // a copy that kept its files' old times was still made today
    const b = F.prune(['--apply', '--only', 'temp-stale'], { DEVTEAM_PRUNE_BIRTH: '1' });
    assert.deepEqual(doneOf(b, big), []);
    assert.ok(fs.existsSync(big));
    if (process.getuid?.() !== 0) {
      const shut = path.join(F.tmp, 'shut-left'); write(path.join(shut, 'd', 'in', 'f'), 'x'); age(shut, 8);
      fs.chmodSync(path.join(shut, 'd', 'in'), 0);
      try {
        const c = F.prune(['--apply', '--only', 'temp-stale']);
        assert.deepEqual(doneOf(c, shut), [['temp-stale', false, undefined]]);
        assert.match(c.findings.find((f) => f.where === shut).why, /not judged: .*in can't be read/);
      } finally { fs.chmodSync(path.join(shut, 'd', 'in'), 0o755); }
    }
  } finally { F.done(); }
});

test('what changed between the survey and the act is seen: each finding is looked at again right before its own act', procs, () => {
  const F = pruneFixture('safety-between');
  const { old, base, tmp } = F;
  try {
    const entry = (n) => { const p = path.join(tmp, n); write(path.join(p, DEEP, 'f'), 'x'); age(p, 8); return p; };
    const [gets, wrote, used, plain] = ['gets-a-clone', 'is-written', 'is-entered', 'stays-plain'].map(entry);
    // right before each act: a clone appears in one, a file is written in another, a process enters a third
    const hook = `case "$1" in
      *gets-a-clone) mkdir "$1/${DEEP}/.git"; find "$1" -exec touch -h -d '8 days ago' {} + ;;
      *is-written) touch "$1/${DEEP}/f" ;;
      *is-entered) cd "$1/${DEEP}" && sleep 300 >/dev/null 2>&1 </dev/null & ;;
    esac`;
    const r = F.prune(['--apply', '--only', 'temp-stale'], { DEVTEAM_PRUNE_BEFORE_ACT: hook });
    assert.deepEqual(doneOf(r, gets), [['temp-stale', true, 'skipped: a git checkout inside']]);
    assert.deepEqual(doneOf(r, wrote), [['temp-stale', true, 'skipped: written to lately']]);
    assert.match(doneOf(r, used)[0][2], /^skipped/);
    assert.deepEqual(doneOf(r, plain), [['temp-stale', true, 'removed']]);
    for (const p of [gets, wrote, used]) assert.ok(fs.existsSync(path.join(p, DEEP, 'f')), `${p} kept`);

    // a group takes minutes: each item is asked about again when its turn comes
    const group = [1, 2, 3, 4, 5, 6].map((i) => entry(`audit-run-${i}x${i}`));
    const g = F.prune(['--apply', '--only', 'temp-stale'], { DEVTEAM_PRUNE_LOOK_MS: '0', DEVTEAM_PRUNE_BEFORE_ITEM: `case "$1" in *-4x4) cd "$1" && sleep 300 >/dev/null 2>&1 </dev/null & ;; *-5x5) touch "$1/${DEEP}/f" ;; esac` });
    assert.equal(g.findings.find((f) => f.items).done, 'removed 4 of 6');
    assert.deepEqual(group.map((p) => fs.existsSync(p)), [false, false, false, true, true, false]);

    // processes: two left by removed worktrees; the first is stopped, then both worktrees come back
    const wts = ['gone-1', 'gone-2'].map((n) => path.join(old, '.worktrees', n));
    const left = wts.map((w) => F.start(path.join(base, 'elsewhere'), process.execPath, [...IDLE, path.join(w, 'server.js')]));
    const flag = path.join(base, 'acted');
    const p = F.prune(['--apply', '--only', 'process-orphan'], { DEVTEAM_PRUNE_BEFORE_ACT: `if [ -e "${flag}" ]; then mkdir -p ${wts.map((w) => `"${w}"`).join(' ')}; else : > "${flag}"; fi` });
    const acts = of(p, 'process-orphan').map((f) => [f.pid, f.done]);
    assert.deepEqual(acts.map(([pid]) => pid).sort(), [...left].sort());
    assert.deepEqual(acts.map(([, d]) => d).sort(), ['skipped: no longer safe when looked at again', 'stopped (SIGTERM)']);
    for (const [pid, d] of acts) assert.equal(/^stopped/.test(d) ? waitGone(pid) : alive(pid), true, `${pid}: ${d}`);
  } finally { F.done(); }
});

test('what is in use is never removed: a process in it, a file open in it, a command naming it', procs, () => {
  const F = pruneFixture('safety-used');
  const { base, tmp } = F;
  try {
    const entry = (n) => { const p = path.join(tmp, n); write(path.join(p, DEEP, 'f'), 'x'); age(p, 8); return p; };
    const [inIt, openIn, namedBy, free] = ['used-cwd', 'used-open', 'used-named', 'used-not'].map(entry);
    F.start(path.join(inIt, DEEP), process.execPath, IDLE);
    F.start(base, process.execPath, ['-e', `require('fs').openSync(${JSON.stringify(path.join(openIn, DEEP, 'f'))}); setInterval(() => {}, 1000)`]);
    F.start(base, process.execPath, [...IDLE, '--', `--require=${path.join(namedBy, DEEP, 'f')}`]);
    pause(800);
    const r = F.prune(['--apply', '--only', 'temp-stale']);
    assert.deepEqual(of(r, 'temp-stale').map((f) => [f.where, f.done]), [[free, 'removed']]);
    for (const p of [inIt, openIn, namedBy]) assert.ok(fs.existsSync(p), `${p} kept`);
  } finally { F.done(); }
});

test("the operator's and stacksbot's are reported, never acted on: their files, their scratch, and processes in or naming them", procs, () => {
  const F = pruneFixture('safety-kept');
  const { old, base, tmp, home } = F;
  try {
    const scratchRoot = path.join(tmp, `claude-${process.getuid()}`);
    const entry = (p) => { write(path.join(p, 'x', 'f'), 'x'); age(p, 8); return p; };
    // scratch of a session run from ~/operator itself, and from folders in it; stacksbot's; a file entry
    const files = [key(path.join(home, 'operator')), key(path.join(home, 'operator', 'wt', 'some-branch')), key('/data/code/stacksbot/.worktrees/x'), key('/data/code/stacksbot-data')].map((k) => entry(path.join(scratchRoot, k)));
    files.push(entry(path.join(tmp, 'stacksbot-eval')));
    // a name that only starts like it is nobody's
    const other = entry(path.join(scratchRoot, key(path.join(home, 'operators-guide'))));
    for (const apply of [false, true]) {
      const r = F.prune(apply ? ['--apply'] : []);
      // five of one class are one line: what is kept is a line of its own, never an item of the SAFE one
      const naming = (p) => r.findings.filter((f) => (f.where === p || f.items?.some((i) => i.where === p)) && !f.class.startsWith('temp-l'));
      for (const p of files) assert.deepEqual(naming(p).map((f) => [f.safe, f.done]), [[false, undefined]], p);
      for (const p of files) assert.match(naming(p)[0].why, /reported, never acted on/);
      assert.deepEqual(naming(other).map((f) => [f.class, f.safe, f.done]), [['scratch-stale', true, apply ? 'removed 1 of 1' : undefined]]);
    }
    assert.ok(!fs.existsSync(other));
    for (const p of files) assert.ok(fs.existsSync(p), `${p} kept`);
    const gone = path.join(old, '.worktrees', 'gone-1', 'server.js');
    const el = path.join(base, 'elsewhere');
    const kept = [
      F.start(path.join(scratchRoot, key(path.join(home, 'operator', 'rev', 'x')), 'sess-1'), process.execPath, IDLE), // its scratch
      F.start(path.join(home, 'operator', 'rev'), process.execPath, [...IDLE, gone]), // its folder
      F.start(el, process.execPath, [...IDLE, gone, path.join(home, 'operator', 'bin', 'x.sh')]), // its words
      F.start(el, process.execPath, [...IDLE, '--', gone, `--config=${path.join(home, 'operator')}`]),
      F.start(path.join(base, 'stacksbot', 'rev'), process.execPath, [...IDLE, gone]),
      F.start(el, process.execPath, [...IDLE, '--', gone, '--db=stacksbot_test']),
    ];
    const plain = F.start(el, process.execPath, [...IDLE, gone]);
    pause(500);
    const r = F.prune(['--apply', '--quick']);
    for (const pid of kept) assert.deepEqual(r.findings.filter((f) => f.pid === pid).map((f) => [f.class, f.safe, f.done]), [['process-orphan', false, undefined]], `process ${kept.indexOf(pid)}`);
    assert.deepEqual(r.findings.filter((f) => f.safe).map((f) => f.pid), [plain]);
    for (const pid of kept) assert.ok(alive(pid), `pid ${kept.indexOf(pid)} still runs`);
    assert.ok(waitGone(plain));
  } finally { F.done(); }
});

test('agents and their tools: only a bundled search by its own name, and only an agent whose output nobody can read; nothing under a live session', procs, () => {
  const F = pruneFixture('safety-agents');
  const { base, home, tmp, claude } = F;
  try {
    const as = (name) => F.start(path.join(base, 'w0'), 'bash', ['-c', `exec -a ${name} ${claude} ${IDLE_SH}`]);
    const search = as('ugrep'), other = as('my-server');
    const unread = F.orphan(path.join(base, 'w1'), claude);
    const toFile = F.orphan(path.join(base, 'w2'), claude, { out: path.join(base, 'review.txt') });
    const [, child] = F.parented(path.join(base, 'w3'), claude);
    // a live agent's session id in a scratch key its folder doesn't name (it moved), and a dead one's
    const sid = 'abcd1234-live';
    const [sh, live] = F.parented(path.join(base, 'w4'), 'bash', { args: ['-c', `exec -a claude ${claude} ${IDLE_SH} -- --resume ${sid}`] });
    const scratchRoot = path.join(tmp, `claude-${process.getuid()}`);
    const ofLive = F.orphan(path.join(scratchRoot, key('/moved/away'), sid, 'scratchpad'));
    const ofDead = F.orphan(path.join(scratchRoot, key('/moved/away'), 'dead0000', 'scratchpad'));
    // s/<n> and a loose entry name no session: a live one's server or review copy may be there
    const inS = F.orphan(path.join(scratchRoot, 's', '177832931749', 'scratchpad'));
    const loose = F.orphan(path.join(scratchRoot, 'review-1292', 'copy'));
    // an Agent SDK run is known by what it executes, not by a word in its arguments
    const sdk = path.join(base, 'node_modules', '@anthropic-ai', 'claude-agent-sdk', 'cli.js');
    write(sdk, 'setInterval(() => {}, 1000);\n');
    const sdkRun = F.start(path.join(base, 'w5'), process.execPath, [sdk]);
    const notSdk = F.start(path.join(base, 'w6'), process.execPath, [...IDLE, sdk]);
    pause(300);

    const young = F.prune(['--apply', '--quick'], { DEVTEAM_PRUNE_MIN_AGE_S: '600' });
    assert.deepEqual(young.findings.filter((f) => f.safe), [], 'nothing started in the last 10 minutes');
    const r = F.prune(['--apply', '--quick']);
    const cls = (pid) => r.findings.filter((f) => f.pid === pid).map((f) => f.class).join();
    const want = { search: 'tool-orphan', other: '', unread: 'agent-orphan', toFile: 'agent-unattended', child: '', live: '', ofLive: 'process-scratch-live', ofDead: 'process-orphan', inS: 'process-scratch-live', loose: 'process-scratch-live', sdkRun: 'agent-orphan', notSdk: '' };
    const pids = { search, other, unread, toFile, child, live, ofLive, ofDead, inS, loose, sdkRun, notSdk };
    assert.deepEqual(Object.fromEntries(Object.entries(pids).map(([k, p]) => [k, cls(p)])), want);
    assert.match(r.findings.find((f) => f.pid === toFile).why, /its output goes to .*review\.txt/);
    const stop = [search, unread, ofDead, sdkRun];
    assert.deepEqual(r.findings.filter((f) => f.safe).map((f) => f.pid).sort(), [...stop].sort());
    for (const p of stop) assert.ok(waitGone(p));
    for (const [k, p] of Object.entries({ ...pids, sh })) if (!stop.includes(p)) assert.ok(alive(p), `${k} still runs`);

    // in-process subagents: one still writing while its parent is silent past the budget, or gone
    const proj = path.join(home, '.claude', 'projects', key('/somewhere/p'));
    const line = (id) => ({ id, usage: { input_tokens: 5, output_tokens: 5 } });
    const sub = (sess, silent) => { const f = path.join(proj, sess, 'subagents', 'agent-1.jsonl'); transcript(f, [{ user: 'go', at: '2026-12-12T10:00:00.000Z' }, line('a'), { user: '<task-notification>done</task-notification>', at: '2026-12-12T11:00:00.000Z' }, { user: 'This session is being continued from a previous conversation that ran out of context.', at: '2026-12-12T12:00:00.000Z' }, line('b')]); if (silent !== null) { transcript(`${path.join(proj, sess)}.jsonl`, [{ user: 'go' }]); age(`${path.join(proj, sess)}.jsonl`, silent); } return f; };
    const silent = sub('sess-silent', 1), orphaned = sub('sess-gone', null);
    sub('sess-busy', 0);
    const s = of(F.prune(['--quick']), 'subagent-unattended');
    assert.deepEqual(s.map((f) => [f.where, f.safe]).sort(), [[silent, false], [orphaned, false]].sort());
    // a task's notification and a compaction's summary are not a parent's words
    assert.deepEqual([s[0].tokens.last_contact_at, s[0].tokens.new_since_contact], ['2026-12-12T10:00:00.000Z', 20]);
  } finally { F.done(); }
});

test('while a project here is being moved to another machine, nothing is acted on; nor when its log can\'t be read', () => {
  const F = pruneFixture('safety-move');
  const { old, tmp } = F;
  try {
    const entry = (n) => { const p = path.join(tmp, n); write(path.join(p, 'f'), 'x'); age(p, 8); return p; };
    const only = ['--apply', '--only', 'temp-stale'];
    const live = path.join(old, 'docs/devteam/run/log', 'zz-prune-test.jsonl'), durable = path.join(old, 'docs/devteam/project/log', 'zz-prune-test.jsonl');
    const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const hold = (h, hd, id = 'g-20260101-000000000') => `${JSON.stringify({ type: 'goal', op: 'set', id, at: at(h), hold: hd })}\n`;
    const move = { mode: 'drain', fleet: 'drain', move: true };
    const p = entry('held-by-a-move');
    const held = (what) => { const r = F.prune(only); assert.deepEqual(doneOf(r, p), [['temp-stale', true, what]]); assert.ok(fs.existsSync(p)); };
    write(live, hold(1, move)); held('skipped: old is being moved to another machine');
    fs.rmSync(live); write(durable, hold(1, move)); held('skipped: old is being moved to another machine');
    // undone, then moved again
    write(live, hold(0.5, { mode: 'run', undoes: 'x' }) + hold(0.2, move)); held('skipped: old is being moved to another machine');
    fs.rmSync(live); fs.rmSync(durable);
    fs.mkdirSync(live, { recursive: true }); held("skipped: old's log can't be read (EISDIR)");
    fs.rmdirSync(live);
    // an undone one, one past six hours, and a park that is only a pause hold nothing
    write(durable, hold(1, move)); write(live, hold(0.5, { mode: 'run', undoes: 'x' }) + hold(7, move, 'g-20260101-000000001') + hold(1, { mode: 'park', fleet: 'park' }, 'g-20260101-000000002'));
    assert.deepEqual(doneOf(F.prune(only), p), [['temp-stale', true, 'removed']]);
  } finally { F.done(); }
});

test('the runs: --quick and --only keep the daily totals and clock; a laptop acts only when every project says so; one daily run at a time; a killed one runs again', () => {
  const F = pruneFixture('safety-runs');
  const { old, base, home, tmp, g } = F;
  const state = () => json(fs.readFileSync(F.stateFile, 'utf8'));
  const lock = path.join(home, '.devteam', `prune-run-${F.port}.json`);
  const duty = (extra = {}) => { const r = F.run(['machine', 'prune', '--duty'], extra, old); assert.equal(r.status, 0, r.err); return r.out; };
  try {
    const entry = (n, size = 200000) => { const p = path.join(tmp, n); write(path.join(p, 'f'), 'x'.repeat(size)); age(p, 8); return p; };
    const [one, two] = [entry('left-one'), entry('left-two')];
    // a worker's session starts neither
    for (const a of ['--duty', '--apply']) assert.match(F.run(['machine', 'prune', a], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-1-t' }, old).err, /not from a worker session/);
    // the daily run, off a box: a report, its state stamped
    assert.match(duty(), /^prune \(daily, report only\): removed 0/m);
    const first = state();
    assert.equal(first.apply, false);
    assert.ok(first.reclaimable_bytes >= 400000, `${first.reclaimable_bytes}`);
    assert.ok(!fs.existsSync(lock), 'its lock goes with it');
    // a part of it applied: the totals go down by what went; the time and the needs stay
    const part = F.prune(['--apply', '--only', 'temp-stale'], { DEVTEAM_PRUNE_BEFORE_ACT: 'case "$1" in *left-two) touch "$1/f" ;; esac' });
    assert.ok(!fs.existsSync(one) && fs.existsSync(two));
    assert.ok(part.totals.freed_bytes >= 200000 && part.totals.reclaimable_bytes >= 200000, JSON.stringify(part.totals));
    const after = state();
    assert.equal(after.reclaimable_bytes, first.reclaimable_bytes - part.totals.freed_bytes);
    assert.deepEqual([after.at, after.needs], [first.at, first.needs], 'the daily clock and its lines stay');
    // --quick: no file is looked at, the last full run's totals are said
    age(two, 8);
    const q = F.prune(['--quick', '--apply']);
    assert.deepEqual([q.quick, q.last_full.at, of(q, 'temp-stale')], [true, first.at, []]);
    assert.equal(state().at, first.at);
    assert.match(F.run(['machine', 'prune', '--quick'], {}, base).out, /^the last full run \(.*Z\): .* reclaimable$/m);

    // a second project on this machine: one's prune_off_box doesn't decide for the other
    const other = path.join(base, 'other');
    g(['clone', '-q', F.org, other], base);
    for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) g(['config', k, v], other);
    write(path.join(home, '.devteam', `repos-${F.port}`, 'b.json'), JSON.stringify({ root: fs.realpathSync(other), at: new Date().toISOString() }));
    F.setting(old, 'prune_off_box', true);
    assert.match(duty(), /report only/);
    assert.ok(fs.existsSync(two));
    g(['pull', '-q', 'origin', 'main'], other);
    assert.match(duty(), /^prune \(daily, acted\): removed 1/m, 'both say so now');
    assert.ok(!fs.existsSync(two));

    // one at a time: while one runs (its pid and start time in the lock), another leaves it to that one
    const was = state().at;
    if (linux) {
      const t = fs.readFileSync(`/proc/${process.pid}/stat`, 'utf8');
      const start = Number(t.slice(t.lastIndexOf(')') + 2).split(' ')[19]);
      write(lock, JSON.stringify({ v: 1, pid: process.pid, start, at: new Date().toISOString() }));
      assert.match(duty(), /another run is going on this machine/);
      assert.equal(state().at, was);
      // a killed one (its pid is another process's now) left no state: not again at once, again after half an hour
      fs.rmSync(F.stateFile);
      const tick = () => F.ok(old, ['observe-metrics'], { ...SUP, DEVTEAM_PRUNE_DUTY: 'on' });
      write(lock, JSON.stringify({ v: 1, pid: process.pid, start: start - 1, at: new Date().toISOString() }));
      assert.ok(!/running in the background/.test(tick()));
      write(lock, JSON.stringify({ v: 1, pid: process.pid, start: start - 1, at: new Date(Date.now() - 31 * 60000).toISOString() }));
      assert.match(tick(), /^prune \(daily\): running in the background/m);
      for (let i = 0; i < 1200 && (!fs.existsSync(F.stateFile) || fs.existsSync(lock)); i++) pause(50);
      assert.ok(fs.existsSync(F.stateFile), fs.readFileSync(F.logFile, 'utf8').slice(-600));
    }
    // the log turns over
    F.prune(['--apply', '--only', 'temp-stale']);
    entry('left-three');
    F.prune(['--apply', '--only', 'temp-stale'], { DEVTEAM_PRUNE_LOG_MAX: '10' });
    assert.ok(fs.existsSync(`${F.logFile}.1`) && fs.statSync(F.logFile).size < fs.statSync(`${F.logFile}.1`).size);
  } finally { F.done(); }
});
