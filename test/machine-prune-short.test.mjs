// machine prune on Claude Code's short scratch layout, <tmp>/claude-<uid>/s/<12 digits>/scratchpad. The
// path names no project and no session, so a folder is SAFE only when a transcript here gives its number
// and that session is over for good. Each case here is one reason a live or resumable session's is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { pruneFixture, linux, key, age, pause, of, sid as fixedSid, IDLE, IDLE_SH } from './lib/prune-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const procs = { skip: !linux && 'the process classes read /proc' };
const short = (id) => String(BigInt(`0x${crypto.createHash('sha256').update(id).digest('hex').slice(0, 16)}`) % 1000000000000n).padStart(12, '0');
const DEEP = 'a/b/c/d/e/f';
// session ids of this run alone: another run of this file on the machine has other s/<n> names
const RUN = crypto.randomBytes(4).toString('hex');
const sid = (n) => `${RUN}-0000-4000-8000-${String(n).padStart(12, '0')}`;
// a transcript's first time: well before the branch's commits made here, unless said otherwise
const LONG_AGO = new Date(Date.now() - 30 * 86400000).toISOString();

function setup(name) {
  const F = pruneFixture(`short-${name}`);
  const { old, home, tmp, g } = F;
  const root = path.join(tmp, `claude-${process.getuid?.() ?? 0}`), S = path.join(root, 's');
  const wtOf = (n) => path.join(old, '.worktrees', n);
  // a worktree whose branch has a commit of its own (work) and is merged (merge), then removed (gone)
  const worktree = (n, { branch = `ticket/${n}`, work = true, merge = true, gone = true } = {}) => {
    const wt = wtOf(n);
    g(['worktree', 'add', '-q', '-b', branch, wt, 'origin/main'], old);
    if (work) F.commit(wt, `ch/${n}.txt`, n);
    if (work && merge) { g(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], old); g(['push', '-q', 'origin', 'main'], old); }
    if (gone) g(['worktree', 'remove', '--force', wt], old);
    return wt;
  };
  // the transcript of session n, started in dir and then working in each of also, last written days ago
  const said = (n, dir, { days = 4, also = [], pad = 0, began = LONG_AGO } = {}) => {
    const f = path.join(home, '.claude', 'projects', key(dir), `${sid(n)}.jsonl`);
    write(f, [dir, ...also].map((cwd) => `${JSON.stringify({ type: 'user', timestamp: began, cwd, message: { role: 'user', content: 'go' } })}\n`).join(pad ? `${JSON.stringify({ type: 'user', message: 'x'.repeat(pad) })}\n` : ''));
    age(f, days);
    return f;
  };
  const scratch = (n, { days = 4 } = {}) => { const p = path.join(S, short(sid(n))); write(path.join(p, 'scratchpad', DEEP, 'f.txt'), 'x'.repeat(2048)); age(p, days); return p; };
  // session n, over for good: its worktree gone, its branch merged
  const dead = (n, opts = {}) => { const wt = worktree(`ch-${n}-t`); said(n, wt, opts); return scratch(n); };
  const lines = (r, p) => r.findings.filter((f) => f.where === p || f.items?.some((i) => i.where === p)).map((f) => [f.class, f.safe]);
  const why = (r, p) => r.findings.find((f) => f.where === p || f.items?.some((i) => i.where === p))?.why ?? '';
  return { ...F, root, S, wtOf, worktree, said, scratch, dead, lines, why };
}

test('a short scratch folder is named by its session id\'s SHA-256', () => {
  assert.deepEqual([1, 2].map((n) => short(fixedSid(n))), ['877440582885', '725251574410']);
});

test('only the folder of a session that is over for good is set aside, and --restore puts it back', () => {
  const F = setup('over');
  const { old, base, home, S } = F;
  try {
    const over = F.dead(1), plan = (F.said(2, F.worktree('plan-some-feature', { branch: 'plan/some-feature' })), F.scratch(2));
    // ended, and can be resumed, however old: its worktree is there (merged or not), or it ran in the main checkout
    const kept = [];
    const keep = (p, re) => kept.push([p, re]);
    F.said(10, F.worktree('ch-10-t', { gone: false }), { days: 30 }); keep(F.scratch(10, { days: 30 }), /can be resumed: a folder it worked in is there/);
    F.said(11, old, { days: 30 }); keep(F.scratch(11, { days: 30 }), /can be resumed: a folder it worked in is there/);
    // its worktree is gone, but worker --resume would make it again: not merged, or no commit yet, or no branch
    F.said(12, F.worktree('ch-12-t', { merge: false })); keep(F.scratch(12), /can be resumed: its worktree is gone, but its branch isn't known to be merged/);
    F.said(13, F.worktree('ch-13-t', { work: false })); keep(F.scratch(13), /isn't known to be merged/);
    F.said(14, F.wtOf('ch-14-t')); keep(F.scratch(14), /isn't known to be merged/);
    // started in a folder of its worktree that is gone, the worktree itself still there
    F.worktree('ch-15-t', { gone: false }); F.said(15, path.join(F.wtOf('ch-15-t'), 'sub')); keep(F.scratch(15), /a folder it worked in is there/);
    // it went on in a folder that is there, megabytes later
    F.said(16, F.worktree('ch-16-t'), { also: [path.join(old, 'docs')], pad: 3 * 1024 ** 2 }); keep(F.scratch(16), /a folder it worked in is there/);
    // the same session in two projects' folders, one of them there
    F.said(17, F.worktree('ch-17-t')); F.said(17, path.join(old, 'docs')); keep(F.scratch(17), /a folder it worked in is there/);
    // a folder that is gone but was never a worktree of a project here
    F.said(18, '/nowhere/at/all'); keep(F.scratch(18), /in no project's \.worktrees/);
    // no transcript, or one that doesn't say where it started
    keep(F.scratch(19), /no transcript here is its session's/);
    const mute = F.said(20, F.worktree('ch-20-t')); write(mute, `${JSON.stringify({ type: 'user', cwd: '/nowhere/else' })}\n`); age(mute, 4); keep(F.scratch(20), /doesn't say where its session worked/);
    // paused for 13 hours, or its subagent wrote today: its worktree gone and merged, its files old
    F.dead(21, { days: 13 / 24 }); keep(path.join(S, short(sid(21))), /its session wrote lately/);
    const sub = F.dead(22); write(path.join(home, '.claude', 'projects', key(F.wtOf('ch-22-t')), sid(22), 'subagents', 'agent-1.jsonl'), '{}\n'); keep(sub, /its session wrote lately/);
    // a merged branch checked out again in a new worktree: a session begun after its last commit, the worktree gone
    F.said(27, F.worktree('ch-27-t'), { began: new Date(Date.now() + 5000).toISOString() }); keep(F.scratch(27), /began after its branch's last commit/);
    // stacksbot's
    F.said(23, F.worktree('ch-23-t'), { also: ['/nowhere/stacksbot/x'] }); keep(F.scratch(23), /the operator's or stacksbot's/);
    // written to this hour deep inside: no finding at all; a checkout inside: reported as one
    const fresh = F.dead(24); fs.utimesSync(path.join(fresh, 'scratchpad', DEEP, 'f.txt'), new Date(), new Date());
    const git = F.dead(25); write(path.join(git, 'scratchpad', DEEP, 'wt', '.git'), 'gitdir: /nowhere\n'); age(git, 4);
    // names no session has, and a link under a dead session's name
    const odd = ['12345678901', '1234567890123', 'notes', '12345678901x'].map((n) => { const p = path.join(S, n); write(path.join(p, 'f'), 'x'); age(p, 4); return p; });
    F.said(26, F.worktree('ch-26-t')); const to = path.join(base, 'elsewhere'); write(path.join(to, 'f'), 'x'); const link = path.join(S, short(sid(26))); fs.symlinkSync(to, link); age(link, 4); age(to, 4);
    // the older layout, as before: a gone worktree's after a day, another's after three
    const gone = path.join(F.root, key(F.wtOf('ch-99-t')), sid(1)), stale = path.join(F.root, key('/somewhere/else'), sid(2));
    for (const [p, d] of [[gone, 2], [stale, 4]]) { write(path.join(p, 'x.txt'), 'x'); age(p, d); }

    const safe = [over, plan, gone, stale];
    const r = F.prune();
    for (const p of safe) assert.deepEqual(F.lines(r, p), [['scratch-stale', true]], p);
    assert.match(F.why(r, over), /worktree is gone and whose branch is merged/);
    // one line for them all, with each reason and how many it keeps
    for (const [p, re] of kept) { assert.deepEqual(F.lines(r, p), [['scratch-session', false]], `${p} ${re}`); assert.match(F.why(r, p), re); }
    for (const p of odd) assert.deepEqual(F.lines(r, p), [['scratch-session', false]], p);
    assert.match(F.why(r, kept[0][0]), /5: its session can be resumed: a folder it worked in is there/);
    // the text line, cut at 300 characters, keeps the advice
    assert.match(F.run(['machine', 'prune', '--only', 'scratch-session'], {}, base).out, /^REPORT scratch-session .*: \d+ untouched 3\+ days, nothing in use, no checkout inside; remove one by hand once its session won't be resumed\. Kept: /m);
    assert.deepEqual(F.lines(r, fresh), []);
    assert.deepEqual(F.lines(r, git), [['scratch-checkout', false]]);
    assert.deepEqual(F.lines(r, link), []);

    const a = F.prune(['--apply', '--only', 'scratch-stale']);
    for (const p of safe) assert.equal(fs.existsSync(p), false, `${p} set aside`);
    for (const p of [...kept.map(([q]) => q), ...odd, fresh, git, link, to]) assert.ok(fs.existsSync(p), `${p} kept`);
    const took = of(a, 'scratch-stale').find((f) => f.where === over);
    assert.match(took.done, /^set aside \(\d{14}-[0-9a-f]{8}\)$/);
    // held 48 hours, and back where it was
    const b = F.prune(['--apply', '--only', 'scratch-stale']);
    assert.equal(b.totals.quarantined, 4);
    assert.ok(F.manifest().some((l) => l.op === 'take' && l.from === fs.realpathSync(S) + `/${short(sid(1))}`));
    const back = F.run(['machine', 'prune', '--restore', /\((.*)\)/.exec(took.done)[1]], {}, base);
    assert.equal(back.status, 0, back.err);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(over, 'scratchpad', DEEP, 'f.txt'), 'utf8').length, 2048);
    assert.deepEqual(F.lines(F.prune(), over).filter(([, s]) => s), [], 'put back by hand: left alone');
    // a full run holds the rest until the 48 hours are over, and only then removes them
    const held = () => fs.readdirSync(F.quarantine).filter((n) => /^\d{14}-/.test(n) && fs.existsSync(path.join(F.quarantine, n, 'item')));
    const first = F.manifest().filter((l) => l.op === 'take' && l.from !== fs.realpathSync(over)).map((l) => l.id);
    F.prune(['--apply']);
    for (const id of first) assert.ok(held().includes(id), `${id} held`);
    F.prune(['--apply'], { DEVTEAM_PRUNE_HOLD_S: '0' });
    for (const id of first) assert.ok(!held().includes(id), `${id} removed once its time is up`);
    assert.ok(fs.existsSync(over));
    for (const p of kept.map(([q]) => q)) assert.ok(fs.existsSync(p), `${p} kept by the full runs too`);
  } finally { F.done(); }
});

test('an old, quiet folder of a session still running is kept: each sign of it alone', procs, () => {
  const F = setup('running');
  const { base, home } = F;
  try {
    const free = F.dead(1);
    const inIt = F.dead(2), openIn = F.dead(3), words = F.dead(4), env = F.dead(5), resumed = F.dead(6), pidFile = F.dead(7), inFolder = F.dead(8), newest = F.dead(9), leftIn = F.dead(10), relative = F.dead(11);
    F.start(path.join(inIt, 'scratchpad', DEEP), process.execPath, IDLE);
    // the file's path is read from a file of its own: nothing in its command or environment names the folder
    const pathFile = path.join(base, 'open-path'); write(pathFile, path.join(openIn, 'scratchpad', DEEP, 'f.txt'));
    F.start(base, process.execPath, ['-e', `const fs = require('fs'); fs.openSync(fs.readFileSync(${JSON.stringify(pathFile)}, 'utf8')); setInterval(() => {}, 1000)`]);
    // named inside a longer word, as a shell's -c has it, and only in the environment
    F.start(base, process.execPath, [...IDLE, '--', `cd ${words}/scratchpad && make`]);
    F.start(base, process.execPath, IDLE, { env: { ...process.env, SOME_DIR: `${env}/scratchpad` } });
    // the agent itself, nowhere near the folder: by its --resume, by Claude Code's pid file, by the folder it
    // was started in (gone under it)
    F.start(path.join(base, 'w6'), 'bash', ['-c', `exec -a claude ${F.claude} ${IDLE_SH} -- --resume ${sid(6)}`]);
    const pid = F.start(path.join(base, 'w7'), F.claude, IDLE);
    write(path.join(home, '.claude', 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: sid(7) }));
    F.start(F.S, process.execPath, [...IDLE, '--', `${path.basename(relative)}/scratchpad/out.txt`]);
    F.start(F.wtOf('ch-8-t'), F.claude, IDLE); fs.rmdirSync(F.wtOf('ch-8-t'));
    // something its session started, still in the worktree that is gone
    F.start(F.wtOf('ch-10-t'), process.execPath, IDLE); fs.rmdirSync(F.wtOf('ch-10-t'));
    const f = path.join(newest, 'scratchpad', DEEP, 'f.txt'); fs.utimesSync(f, new Date(), new Date());
    pause(800);
    const kept = { inIt, openIn, words, env, resumed, pidFile, inFolder, newest, leftIn, relative };
    const r = F.prune(['--apply', '--only', 'scratch-stale']);
    assert.deepEqual(of(r, 'scratch-stale').map((x) => [x.where, x.safe]), [[free, true]]);
    assert.equal(fs.existsSync(free), false);
    for (const [n, p] of Object.entries(kept)) assert.ok(fs.existsSync(path.join(p, 'scratchpad', DEEP, 'f.txt')), `${n} kept`);
    const s = F.prune(['--only', 'scratch-session']);
    for (const p of [words, env, relative]) assert.match(F.why(s, p), /a running process names it/);
    for (const p of [resumed, pidFile]) assert.match(F.why(s, p), /2: its session is running/);
    for (const p of [inFolder, leftIn]) assert.match(F.why(s, p), /2: its session can be resumed: a folder it worked in is there, or in use/);
  } finally { F.done(); }
});

test('a session that comes back between the survey and the move keeps its folder; a group waits its three days deep down', () => {
  const F = setup('between');
  const { home, S } = F;
  try {
    const n = [1, 2, 3, 4, 5, 6, 7], ps = n.map((i) => F.dead(i));
    // written two days ago, below what the survey's quick look reads, in a run with a one-day group
    const two = new Date(Date.now() - 2 * 86400000); fs.utimesSync(path.join(ps[6], 'scratchpad', DEEP, 'f.txt'), two, two);
    const old = [1, 2, 3, 4, 5].map((i) => { const p = path.join(F.root, key(F.wtOf('ch-99-t')), sid(i)); write(path.join(p, 'x.txt'), 'x'); age(p, 2); return p; });
    const t = (i) => path.join(home, '.claude', 'projects', key(F.wtOf(`ch-${i}-t`)), `${sid(i)}.jsonl`);
    // right before the second's move its worktree is made again; as the third moves its session writes
    const r = F.prune(['--apply', '--only', 'scratch-stale'], { DEVTEAM_PRUNE_LOOK_MS: '0',
      DEVTEAM_PRUNE_BEFORE_ITEM: `case "$1" in */${path.basename(ps[1])}) mkdir -p "${F.wtOf('ch-2-t')}" ;; esac`,
      DEVTEAM_PRUNE_BEFORE_MOVE: `case "$1" in */${path.basename(ps[2])}) touch "${t(3)}" ;; esac` });
    const f = of(r, 'scratch-stale').find((x) => x.items?.some((i) => i.where === ps[0]));
    assert.equal(f.where, S);
    assert.equal(f.items.length, 6, 'the one written to two days ago is left out');
    assert.equal(f.done, 'set aside 4 of 6');
    assert.deepEqual(ps.map((p) => fs.existsSync(p)), [false, true, true, false, false, false, true]);
    assert.deepEqual(old.map((p) => fs.existsSync(p)), [false, false, false, false, false]);
  } finally { F.done(); }
});

test('a pushed clone in a short folder is reported only when no session that may want it is near', () => {
  const F = setup('clone');
  try {
    const url = execFileSync('git', ['-C', F.old, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
    const clone = (p) => { const d = path.join(p, 'scratchpad', 'kit'); execFileSync('git', ['clone', '-q', url, d]); age(p, 4); return d; };
    const over = clone(F.dead(1)), paused = clone(F.dead(2, { days: 13 / 24 }));
    const r = F.prune(['--only', 'checkout-pushed']);
    assert.deepEqual(F.lines(r, over), [['checkout-pushed', false]]);
    assert.deepEqual(F.lines(r, paused), []);
  } finally { F.done(); }
});

test('nothing is taken when the folder s/ is a link, or a project\'s transcripts can\'t be read', () => {
  const F = setup('link');
  try {
    const p = F.dead(1);
    const projects = path.join(F.home, '.claude', 'projects');
    if (process.getuid?.() !== 0) {
      const shut = path.join(projects, '-shut'); fs.mkdirSync(shut, { recursive: true }); fs.chmodSync(shut, 0);
      try { assert.match(F.why(F.prune(['--only', 'scratch-stale,scratch-session']), p), /the transcripts can't be read/); } finally { fs.chmodSync(shut, 0o755); }
    }
    assert.deepEqual(F.lines(F.prune(), p), [['scratch-stale', true]]);
    const real = path.join(F.base, 's-real'); fs.renameSync(F.S, real); fs.symlinkSync(real, F.S);
    const r = F.prune(['--apply', '--only', 'scratch-stale']);
    assert.deepEqual(of(r, 'scratch-stale'), []);
    assert.ok(fs.existsSync(path.join(real, path.basename(p))));
  } finally { F.done(); }
});
