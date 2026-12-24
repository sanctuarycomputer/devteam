// machine prune, the round-4 finals of PR #1297: per-worktree kit commands are no polling; orphans in one
// session's scratch are one line, routed to its project; token counts are kept between runs; a batch
// stops when its folder is swapped, and says what it kept; a probe's empty registry falls back to the
// machine's; TMPDIR inside home is scanned; the summary's words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { kitEntry } from './lib/kit-line.mjs';
import { pruneFixture, linux, key, age, pause, of, sid, yarn } from './lib/prune-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const procs = { skip: !linux && 'the process classes read /proc' };
const KEPT = { DEVTEAM_PRUNE_FACTS: JSON.stringify({ free_bytes: 200e9, total_bytes: 492e9 }) };

test('seven workers each running gate are no polling; orphans under one worktree session\'s scratch are one line for its supervisor; watchman\'s memory is said once', procs, () => {
  const F = pruneFixture('r4-procs');
  const { old, base, tmp, claude } = F;
  try {
    const root = fs.realpathSync(old), name = path.basename(root);
    const kit = path.join(base, 'fake-kit', 'devteam.mjs'); write(kit, 'setInterval(() => {}, 1000);\n');
    for (let i = 1; i <= 7; i++) F.start(path.join(old, '.worktrees', `ch-${i}-t`), process.execPath, [kit, 'gate', 'test']);
    for (let i = 1; i <= 4; i++) F.start(old, process.execPath, [kit, 'wait']);
    // a live agent in a worktree, and five test runners its session left in its scratch
    const wt = path.join(root, '.worktrees', 'ch-1-t');
    F.parented(wt, claude);
    const dir = path.join(F.scratch(wt), sid(1), 'run');
    const kids = [1, 2, 3, 4, 5].map(() => F.orphan(dir));
    // watchman watching two folders that are gone
    const wm = path.join(base, 'wmd'); F.script(path.join(wm, 'watchman'), 'sleep 300'); F.start(base, path.join(wm, 'watchman'), []);
    write(path.join(tmp, `${os.userInfo().username}-state`, 'state'), JSON.stringify({ version: '1', watched: [path.join(base, 'gone-a'), path.join(base, 'gone-b')].map((p) => ({ path: p, triggers: [] })) }));
    pause(500);
    const r = F.prune(['--only', 'kit-poll,process-scratch-live,watchman-root']);
    assert.deepEqual(of(r, 'kit-poll').map((f) => f.what), ['4 devteam.mjs wait'], 'per-worktree gates are work');
    const s = of(r, 'process-scratch-live');
    assert.equal(s.length, 1, JSON.stringify(s));
    assert.deepEqual([s[0].pids.sort(), s[0].supervisor, s[0].root], [kids.sort(), `${name}'s supervisor`, root]);
    assert.match(s[0].what, new RegExp(`^5 node in ${name}'s worktree ch-1-t's scratch$`));
    const w = of(r, 'watchman-root');
    assert.equal(w.length, 2);
    assert.deepEqual(w.map((f) => Number.isFinite(f.rss)).sort(), [false, true]);
    assert.ok(w.some((f) => /the same watchman/.test(f.why)));
  } finally { F.done(); }
});

test('a batch stops when its folder is swapped for a link before a move; what changed and can\'t go back is said as kept', procs, () => {
  const F = pruneFixture('r4-batch');
  const { base, tmp } = F;
  try {
    const jest = path.join(tmp, 'jest_rs'), live = path.join(base, 'live'), names = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'];
    const fill = () => { for (const n of names) { write(path.join(jest, n), n); age(path.join(jest, n), 9); } };
    fill();
    for (const n of names) write(path.join(live, n), `live ${n}`);
    const take = (extra) => of(F.prune(['--apply', '--only', 'cache-tool-old'], { ...KEPT, ...extra }), 'cache-tool-old')[0];
    const swapped = take({ DEVTEAM_PRUNE_BEFORE_MOVE: `test -L "${jest}" || { mv "${jest}" "${jest}.away" && ln -s "${live}" "${jest}"; }` });
    assert.match(swapped.done, /is not the folder that was judged: the batch stopped/);
    for (const n of names) { assert.equal(cliRead(fs.readFileSync, fs, path.join(live, n), 'utf8'), `live ${n}`); assert.ok(fs.existsSync(path.join(`${jest}.away`, n))); }
    fs.rmSync(jest); fs.renameSync(`${jest}.away`, jest);
    // swapped for another plain folder of the same names: its own inode says so
    const other = take({ DEVTEAM_PRUNE_BEFORE_MOVE: `test -e "${jest}.away" || { mv "${jest}" "${jest}.away" && mv "${live}" "${jest}"; }` });
    assert.match(other.done, /the batch stopped/);
    for (const n of names) assert.equal(cliRead(fs.readFileSync, fs, path.join(jest, n), 'utf8'), `live ${n}`);
    fs.renameSync(jest, live); fs.renameSync(`${jest}.away`, jest);
    // changed as it moved, and something new where it was: it stays set aside, and is counted so
    const r = F.prune(['--apply', '--only', 'cache-tool-old'], { ...KEPT, DEVTEAM_PRUNE_AFTER_MOVE: `case "$1" in */e3) echo more >> "$1"; echo new > "${jest}/e3" ;; esac` });
    const f = of(r, 'cache-tool-old')[0];
    assert.match(f.done, /^set aside 5 of 6 \(\S+\); 1 changed and still set aside$/);
    assert.deepEqual([r.totals.set_aside, r.totals.set_aside_items, r.totals.kept_aside], [5, 1, 1]);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(jest, 'e3'), 'utf8'), 'new\n');
    const text = F.run(['machine', 'prune', '--apply', '--only', 'cache-tool-old'], KEPT, base).out;
    assert.match(text, /set aside 0 files or folders \(0\.0 GB\) as 0 items/);
    assert.match(F.run(['machine', 'prune', '--quick'], KEPT, base).out, /machine prune without --quick sizes it by hand$/m);
  } finally { F.done(); }
});

test('token counts are kept between runs: an unchanged transcript is not read again, one that grew is read on from where it stopped', () => {
  const F = pruneFixture('r4-tokens');
  const { home } = F;
  try {
    const sess = path.join(home, '.claude', 'projects', key('/somewhere/p'), 'sess');
    const f = path.join(sess, 'subagents', 'agent-1.jsonl');
    const line = (o) => `${JSON.stringify(o)}\n`;
    const spend = (id, n) => line({ type: 'assistant', timestamp: new Date().toISOString(), message: { id, usage: { input_tokens: n, output_tokens: 0 } } });
    write(f, line({ type: 'user', timestamp: '2026-12-13T00:00:00.000Z', message: { role: 'user', content: 'go' } }) + spend('a', 3e6));
    write(`${sess}.jsonl`, line({ type: 'user', message: { content: 'go' } })); age(`${sess}.jsonl`, 1);
    const tokens = () => of(F.prune(['--only', 'subagent-unattended']), 'subagent-unattended')[0].tokens.new_since_contact;
    assert.equal(tokens(), 3e6);
    const cache = path.join(home, '.devteam', `prune-tokens-${F.port}.json`), c = JSON.parse(cliRead(fs.readFileSync, fs, cache, 'utf8'));
    assert.equal(c.files[f].end, fs.statSync(f).size);
    // its counts, not the file, answer while the file is as it was
    c.files[f].r.new_since_contact = 7e6; write(cache, JSON.stringify(c));
    assert.equal(tokens(), 7e6);
    fs.appendFileSync(f, spend('b', 1e6) + spend('b', 1e6));
    assert.equal(tokens(), 8e6, 'only the new lines, each message once');
    // a line still being written is read once it is whole
    fs.appendFileSync(f, spend('c', 1e6).trimEnd());
    assert.equal(tokens(), 8e6);
    fs.appendFileSync(f, '\n');
    assert.equal(tokens(), 9e6);
    // a subagents folder a run found a day quiet is not read again until it gains a file (the daily run reads all)
    const quiet = path.join(home, '.claude', 'projects', key('/somewhere/q'), 'old');
    const q1 = path.join(quiet, 'subagents', 'agent-1.jsonl');
    write(q1, spend('q', 3e6)); write(`${quiet}.jsonl`, '{}\n'); age(`${quiet}.jsonl`, 1); age(path.join(quiet, 'subagents'), 2);
    const found = () => of(F.prune(['--only', 'subagent-unattended']), 'subagent-unattended').map((g) => path.basename(path.dirname(path.dirname(g.where)))).sort();
    assert.deepEqual(found(), ['sess']);
    fs.appendFileSync(q1, spend('r', 1));
    assert.deepEqual(found(), ['sess'], 'not read: its folder is as it was');
    write(path.join(quiet, 'subagents', 'agent-2.jsonl'), spend('s', 3e6));
    assert.deepEqual(found(), ['old', 'old', 'sess']);
    // one cut short in place and written again past its old size is read fresh, not on from the old place
    const was = fs.statSync(f).size;
    fs.truncateSync(f, 0);
    fs.appendFileSync(f, spend('z', 5e6) + line({ type: 'x', pad: 'p'.repeat(was + 100) }));
    assert.equal(tokens(), 5e6, 'read fresh');
    // a subagents folder that is gone leaves the cache
    const dirsOf = () => Object.keys(JSON.parse(cliRead(fs.readFileSync, fs, cache, 'utf8')).dirs);
    assert.ok(dirsOf().includes(path.join(quiet, 'subagents')));
    fs.rmSync(path.join(quiet, 'subagents'), { recursive: true });
    found();
    assert.ok(!dirsOf().includes(path.join(quiet, 'subagents')), 'gone from the cache');
  } finally { F.done(); }
});

test('a hub port that records no project reads the machine hub\'s record, and says so; a temp folder inside home is scanned; a status too slow for a run by hand says so', () => {
  const F = pruneFixture('r4-where');
  const { home, old, base } = F;
  try {
    fs.mkdirSync(path.join(old, '.worktrees', 'zz-1-t'), { recursive: true });
    fs.renameSync(path.join(home, '.devteam', `repos-${F.port}`), path.join(home, '.devteam', 'repos-4320'));
    const r = F.prune(['--only', 'worktree-unrecorded']);
    assert.match(r.roots_from, new RegExp(`^no project is recorded for hub port ${F.port}: read the machine hub's record \\(port 4320\\), 1 project$`));
    assert.deepEqual(of(r, 'worktree-unrecorded').map((f) => f.root), [fs.realpathSync(old)]);
    assert.match(F.run(['machine', 'prune', '--only', 'worktree-unrecorded'], {}, base).out, /^prune: no project is recorded for hub port/);

    const inside = path.join(home, 'tmp'), y = path.join(inside, yarn(1));
    write(path.join(y, 'f'), 'x'); age(y, 3);
    const t = F.prune(['--apply', '--only', 'temp-ephemeral'], { TMPDIR: inside, ...KEPT });
    assert.deepEqual(of(t, 'temp-ephemeral').map((f) => [f.where, f.safe, /^set aside/.test(f.done)]), [[path.join(fs.realpathSync(inside), yarn(1)), true, true]]);
    assert.ok(!fs.existsSync(y));

    // the kit's entry, which every command runs: devteam.mjs at the source, cli.mjs in the package
    const slow = kitEntry(path.join(old, 'docs/devteam'));
    fs.writeFileSync(slow, `${cliRead(fs.readFileSync, fs, slow, 'utf8')}\nif (process.argv[2] === 'status') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);\n`);
    const u = of(F.prune(['--only', 'worktree-unread'], { DEVTEAM_PRUNE_STATUS_MS: '1500' }), 'worktree-unread');
    assert.match(u[0]?.why ?? '', /didn't answer in \dm?.*: a run by hand gives it 5 minutes and won't judge them; the daily run gives it 40/);
  } finally { F.done(); }
});
