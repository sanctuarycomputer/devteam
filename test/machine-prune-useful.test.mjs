// machine prune, what makes its report true and its undo usable (the round-3 usefulness final of PR
// #1297): a tool cache's entries go as one batch, restored whole, by run or one by its path; what was put
// back by hand is left alone; sizes say what they leave out; a subagent's spend starts at its parent's last
// word and its line names the work; processes of one parent are one line; and a pass that asks about
// processes alone reads no transcript.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { pruneFixture, transcript, linux, key, age, pause, of, where, sid, yarn, childOf, waitChild, IDLE } from './lib/prune-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const procs = { skip: !linux && 'the process classes read /proc' };
const KEPT = { DEVTEAM_PRUNE_FACTS: JSON.stringify({ free_bytes: 200e9, total_bytes: 492e9 }) };
const hours = (n) => new Date(Date.now() - n * 3600000).toISOString();

test('a tool cache goes as one batch: one id, one manifest line and log line, its list on disk first; what changed or is open goes back; one restore for a path or for all', procs, () => {
  const F = pruneFixture('useful-batch');
  const { base, tmp } = F;
  try {
    const jest = path.join(tmp, 'jest_rs'), real = path.join(fs.realpathSync(tmp), 'jest_rs'), seen = path.join(base, 'seen');
    const names = Array.from({ length: 12 }, (_, i) => `e${String(i).padStart(2, '0')}`), at = (n) => path.join(jest, n);
    const fill = () => { for (const n of names) if (!fs.existsSync(at(n))) { if (n === 'e11') write(path.join(at(n), 'deep', 'f'), 'x'); else write(at(n), `entry ${n}`); age(at(n), 9); } };
    const take = (extra = {}) => of(F.prune(['--apply', '--only', 'cache-tool-old'], { ...KEPT, ...extra }), 'cache-tool-old');
    const restore = (...a) => F.run(['machine', 'prune', '--restore', ...a], KEPT, base);
    const there = () => names.filter((n) => fs.existsSync(at(n)));
    const ids = () => fs.readdirSync(F.quarantine).filter((n) => /^\d{14}-/.test(n));
    fill();
    // before the first move the manifest, the log and the list name it all; e03 is written to and e04 opened as they move
    const r = take({
      DEVTEAM_PRUNE_BEFORE_MOVE: `test -e "${seen}" || { mkdir "${seen}"; cp "${F.quarantine}/manifest.jsonl" "${F.logFile}" "${F.quarantine}"/2*/list.jsonl "${seen}/"; ls "${jest}" > "${seen}/ls"; }; case "$1" in */e03) echo more >> "$1" ;; esac`,
      DEVTEAM_PRUNE_AFTER_MOVE: 'case "$1" in */e04) tail -f "$1" >/dev/null 2>&1 </dev/null & sleep 0.5 ;; esac',
    });
    assert.equal(r.length, 1, JSON.stringify(r));
    const [id] = ids();
    assert.match(r[0].done, new RegExp(`^set aside 10 of 12 \\(${id}\\)$`));
    const line = JSON.parse(cliRead(fs.readFileSync, fs, path.join(seen, 'manifest.jsonl'), 'utf8').trim());
    assert.deepEqual([line.id, line.op, line.from, line.class, line.count, /^run-\d{14}-[0-9a-f]{4}$/.test(line.run)], [id, 'take', real, 'cache-tool-old', 12, true]);
    assert.deepEqual(cliRead(fs.readFileSync, fs, path.join(seen, 'list.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).name).sort(), names);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(seen, 'ls'), 'utf8').trim().split('\n').length, 12, 'nothing moved before that');
    const log = () => cliRead(fs.readFileSync, fs, F.logFile, 'utf8').split('\n').filter((l) => /about to set aside/.test(l));
    assert.equal(log().length, 1);
    assert.ok(log()[0].includes(`12 entries of ${real} (${id}), each named in ${path.join(F.quarantine, id, 'list.jsonl')}`));
    assert.deepEqual(there(), ['e03', 'e04']);
    assert.match(cliRead(fs.readFileSync, fs, at('e03'), 'utf8'), /entry e03more/);
    assert.deepEqual(F.manifest().map((l) => [l.op, l.count]), [['take', 12], ['part', 10]]);
    for (const p of fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d))) try { if (cliRead(fs.readFileSync, fs, `/proc/${p}/cmdline`, 'utf8') === `tail\0-f\0${path.join(F.quarantine, id, 'item', 'e04')}\0`) F.spawned.push(Number(p)); } catch {}

    // the list is one line; by its path, one entry; what is put back isn't taken again until it is written to
    const listed = restore().out.split('\n');
    assert.deepEqual([listed.length, /^run-\S+ {2}1 item, /.test(listed[0]), listed[1].includes(`${id} cache-tool-old`) && listed[1].includes(`10 entries of ${real}`)], [3, true, true], listed.join('\n'));
    assert.match(restore(at('e05')).out, /^put back .*\/e05$/);
    assert.match(restore(at('e05')).err, /nothing set aside has the id, path or run/);
    assert.equal(cliRead(fs.readFileSync, fs, at('e05'), 'utf8'), 'entry e05');
    age(at('e03'), 9);
    assert.match(take()[0].done, /^set aside /);
    assert.deepEqual(there(), ['e04', 'e05'], 'e05 stays, e03 goes now it is quiet again');
    write(at('e05'), 'written again'); age(at('e05'), 9); take();
    assert.ok(!fs.existsSync(at('e05')), 'written to since it was put back, and quiet again');
    // the cache's own path puts every batch of it back
    const all = restore(jest);
    assert.equal(all.status, 0, all.err);
    assert.deepEqual(there(), names);
    assert.equal(cliRead(fs.readFileSync, fs, at('e05'), 'utf8'), 'written again', 'the newest of two');
    assert.match(restore().out, /^nothing is set aside$/);
    assert.deepEqual(take(), [], 'all were put back by hand');

    // trimmed, the lines that keep them where they are stay: a later run takes none of them
    const mf = path.join(F.quarantine, 'manifest.jsonl'), old = (h) => write(mf, `${F.manifest().map((l) => JSON.stringify({ ...l, at: hours(h) })).join('\n')}\n`);
    old(31 * 24); for (const d of ids()) age(path.join(F.quarantine, d), 1);
    F.prune(['--apply'], KEPT);
    assert.ok(F.manifest().length > 3);
    assert.ok(ids().every((d) => fs.existsSync(path.join(F.quarantine, d, 'list.jsonl'))), 'each batch\'s list stays');
    F.prune(['--apply'], KEPT);
    assert.deepEqual(there(), names);
    for (const n of names) fs.rmSync(at(n), { recursive: true });
    F.prune(['--apply'], KEPT);
    assert.deepEqual([F.manifest(), ids()], [[], []], 'gone from where they were: forgotten');

    // 48 hours later the batch goes, but for an entry written to since
    fill(); const [{ done }] = take(); const last = /\((.*)\)$/.exec(done)[1];
    old(49); fs.appendFileSync(path.join(F.quarantine, last, 'item', 'e02'), 'x');
    const t = F.prune(['--apply'], KEPT).totals;
    assert.deepEqual([t.removed, t.quarantined, fs.readdirSync(path.join(F.quarantine, last, 'item'))], [11, 1, ['e02']]);
    assert.equal(F.manifest().at(-1).count, 1);
    // a whole run, every kind it took
    fs.rmSync(path.join(F.quarantine, last), { recursive: true }); fill();
    const one = path.join(tmp, yarn(1)); write(path.join(one, 'f'), 'x'); age(one, 3);
    F.prune(['--apply', '--only', 'cache-tool-old,temp-ephemeral'], KEPT);
    assert.deepEqual([there(), fs.existsSync(one)], [[], false]);
    const { run } = F.manifest().at(-1);
    assert.equal(restore(run).out.split('\n').length, 2);
    assert.deepEqual([there(), fs.existsSync(one)], [names, true]);
    // neither a list nor a log that can't be written lets anything move
    for (const n of names) fs.utimesSync(at(n), new Date(Date.now() - 8 * 86400000), new Date(Date.now() - 8 * 86400000));
    fs.rmSync(F.logFile); fs.mkdirSync(F.logFile);
    assert.equal(take()[0].done, 'skipped: the log can\'t be written, so nothing is done');
    assert.deepEqual(there(), names);
  } finally { F.done(); }
});

test('what --restore put back is left alone until it is written to; its path restores the newest', () => {
  const F = pruneFixture('useful-restored');
  try {
    const p = path.join(F.tmp, yarn(1)), take = () => F.prune(['--apply', '--only', 'temp-ephemeral'], KEPT).findings.map((f) => f.done);
    write(path.join(p, 'a', 'f.txt'), 'mine'); age(p, 3);
    assert.match(take()[0], /^set aside/);
    assert.equal(F.run(['machine', 'prune', '--restore', yarn(1)], KEPT, F.tmp).status, 0, 'a path as typed there');
    assert.deepEqual([take(), take(), cliRead(fs.readFileSync, fs, path.join(p, 'a', 'f.txt'), 'utf8')], [[], [], 'mine']);
    // a full run, which trims, a month later
    const mf = path.join(F.quarantine, 'manifest.jsonl');
    write(mf, `${F.manifest().map((l) => JSON.stringify({ ...l, at: hours(40 * 24) })).join('\n')}\n`);
    F.prune(['--apply'], KEPT);
    assert.deepEqual([take(), F.manifest().length], [[], 2]);
    write(path.join(p, 'a', 'g.txt'), 'x'); age(p, 3);
    assert.match(take()[0], /^set aside/);
  } finally { F.done(); }
});

test('sizes: a hard link counts once and only with all its links; a line half measured says "at least", and the total says how many', () => {
  const F = pruneFixture('useful-sizes');
  const { base, tmp, old } = F;
  try {
    const big = (p) => { write(p, 'x'.repeat(400000)); return p; };
    const inside = path.join(tmp, yarn(1)), shared = path.join(tmp, yarn(2));
    big(path.join(inside, 'a')); fs.linkSync(path.join(inside, 'a'), path.join(inside, 'b')); age(inside, 3);
    big(path.join(shared, 'a')); fs.linkSync(path.join(shared, 'a'), path.join(base, 'store')); age(shared, 3);
    const r = F.prune(['--only', 'temp-ephemeral']);
    const bytes = (p) => r.findings.find((f) => f.where === p).bytes;
    assert.ok(bytes(inside) >= 400000 && bytes(inside) < 700000, `once: ${bytes(inside)}`);
    assert.ok(bytes(shared) < 100000, `its file stays in the store: ${bytes(shared)}`);

    // run/ copies: one line for them all; du answers for three of six
    const run = path.join(old, 'docs/devteam/run'), names = ['rv-a1', 'review-b', 'scratch-c', 'art7-d', 'rp-e', 'fr-f'];
    for (const n of names) { write(path.join(run, n, 'f'), 'x'); age(path.join(run, n), 5); }
    F.script(path.join(F.bin, 'du'), `for a in "$@"; do case "$a" in */rv-a1|*/rp-e|*/fr-f) printf '2000000\\t%s\\n' "$a" ;; esac; done`);
    const s = F.run(['machine', 'prune', '--only', 'run-scratch'], {}, base).out;
    assert.match(s, /REPORT run-scratch +6 run\/ folders at \S+docs\/devteam\/run \(at least 6\.1 GB, 5d\).*the biggest: /);
    assert.match(s, /1 line of files with no size yet, or only a part of it, "at least"/);
    // folders that hold a checkout: one line too, and the words for a folder a run by hand can't read whole
    for (let i = 1; i <= 6; i++) { const d = path.join(F.scratch(`/somewhere/${i}`), sid(i)); write(path.join(d, 'repo', '.git', 'HEAD'), 'x'); age(d, 5); }
    const c = of(F.prune(['--only', 'scratch-checkout,scratch-stale']), 'scratch-checkout');
    assert.deepEqual(c.map((f) => [f.what, f.items.length]), [['6 folders', 6]], JSON.stringify(c));
    const many = path.join(tmp, yarn(3)); for (let i = 0; i < 1100; i++) write(path.join(many, `f${i}`), ''); age(many, 3);
    const w = F.prune(['--only', 'temp-ephemeral'], { DEVTEAM_PRUNE_WALK_MS: '0' });
    assert.match(w.findings.find((f) => f.where === many).why, /too big to read whole in a run by hand: the daily run reads it/);
  } finally { F.done(); }
});

test('a subagent\'s spend starts at its parent\'s last word, a message sent while it worked too; its line names the project and the work, and goes to its supervisor', () => {
  const F = pruneFixture('useful-subagent');
  const { old, home } = F;
  try {
    const projects = path.join(home, '.claude', 'projects'), root = fs.realpathSync(old);
    const spend = (id, n) => ({ type: 'assistant', timestamp: new Date().toISOString(), message: { id, usage: { input_tokens: n, output_tokens: 0 } } });
    const meta = (content, extra = {}) => ({ type: 'user', isMeta: true, timestamp: '2026-12-13T01:00:00.000Z', message: { role: 'user', content }, ...extra });
    const sub = (dir, sess, id, lines, description) => {
      const d = path.join(projects, key(dir), sess, 'subagents');
      write(path.join(d, `${id}.jsonl`), `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
      if (description) write(path.join(d, `${id}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description }));
      transcript(path.join(projects, key(dir), `${sess}.jsonl`), [{ user: 'go' }]);
      return path.join(d, `${id}.jsonl`);
    };
    const go = { type: 'user', timestamp: '2026-12-13T00:00:00.000Z', message: { role: 'user', content: 'go' } };
    const said = 'The coordinator sent a message while you were working:\nAlso fix the docs.';
    // told something since: by a meta line, by its origin alone, by a queued command
    sub(root, 'told', 'agent-a', [go, spend('1', 3e6), meta(said), spend('2', 1e6)]);
    sub(root, 'told', 'agent-b', [go, spend('1', 3e6), meta([{ type: 'text', text: 'More.' }], { origin: { kind: 'coordinator' } }), spend('2', 1e6)]);
    sub(root, 'told', 'agent-c', [go, spend('1', 3e6), { type: 'attachment', timestamp: '2026-12-13T01:00:00.000Z', attachment: { type: 'queued_command', prompt: 'Stop that run.', origin: { kind: 'coordinator' }, isMeta: true } }, spend('2', 1e6)]);
    // no word of a parent's: a meta line of the harness, a task's notification in both its forms
    const spent = sub(path.join(root, '.worktrees', 'ch-9-t'), 'sess-9', 'agent-d', [go, spend('1', 3e6), meta('Stop hook feedback: run the tests'), meta('[SYSTEM NOTIFICATION - NOT USER INPUT]\ndone', { origin: { kind: 'task-notification' } }), { type: 'attachment', attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: '<task-notification>done</task-notification>', origin: { kind: 'task-notification' } } }, spend('2', 1e6)], 'Final review, ticket 9');
    const ops = sub(path.join(home, 'operator'), 'sess-op', 'agent-e', [go, spend('1', 3e6)], 'Prune the box');
    const s = of(F.prune(['--only', 'subagent-unattended']), 'subagent-unattended');
    assert.deepEqual(s.map((f) => f.where).sort(), [spent, ops].sort());
    const [mine, theirs] = [spent, ops].map((p) => s.find((f) => f.where === p));
    const name = path.basename(root);
    assert.deepEqual([mine.what, mine.supervisor, mine.root, mine.tokens.new_since_contact], [`subagent "Final review, ticket 9" (agent-d) in ${name}'s worktree ch-9-t`, `${name}'s supervisor`, root, 4e6]);
    assert.deepEqual([theirs.what, theirs.supervisor, theirs.root], ['subagent "Prune the box" (agent-e) in the operator\'s session', 'the operator', undefined]);
    for (const f of s) { assert.match(f.why, /check that subagent/); assert.doesNotMatch(f.why, /session it runs in/); }
  } finally { F.done(); }
});

test('processes of one parent are one line; a long test is named by its file; the process classes read no transcript; a status that fails or is huge', procs, () => {
  const F = pruneFixture('useful-procs');
  const { old, base, home, claude } = F;
  try {
    const idle = `${process.execPath} -e 'setInterval(() => {}, 1000)'`;
    const reaper = F.start(base, 'sh', ['-c', `(true) & (true) & (true) & exec ${idle}`]);
    waitChild(reaper); pause(300);
    const zombies = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).map(Number).filter((p) => { try { return new RegExp(`\\) Z ${reaper} `).test(cliRead(fs.readFileSync, fs, `/proc/${p}/stat`, 'utf8')); } catch { return false; } });
    F.spawned.push(...zombies);
    const testRun = F.start(path.join(base, 'tests'), 'bash', ['-c', `exec -a "node test/run.mjs" ${idle} -- --file-timeout 1200 test/slow.test.mjs`]);
    // prune rounds a process's age to whole seconds and wants it over TEST_S (0): under 0.5 s it rounds
    // to 0 and isn't flagged, which a fast runner can reach. 1.2 s leaves it at least 1.
    pause(1200);
    const r = F.prune(['--only', 'zombie-old,test-long'], { DEVTEAM_PRUNE_TEST_S: '0' });
    assert.equal(zombies.length, 3);
    const z = of(r, 'zombie-old');
    assert.deepEqual([z.length, z[0].pids.sort(), z[0].what.startsWith('3 ') && z[0].what.endsWith(`(pid ${reaper})`)], [1, zombies.sort(), true], JSON.stringify(z));
    assert.deepEqual(of(r, 'test-long').map((f) => [f.pid, /^test\/run\.mjs of test\/slow\.test\.mjs: running/.test(f.why)]), [[testRun, true]], JSON.stringify(of(r, 'test-long')));

    // an agent with a transcript: what a run read is in its token counts (pruneTokens)
    const work = path.join(base, 'work'); F.parented(work, claude);
    const tf = path.join(home, '.claude', 'projects', key(fs.realpathSync(work)), `${sid(1)}.jsonl`);
    transcript(tf, [{ user: 'go' }, { id: 'a', usage: { input_tokens: 5, output_tokens: 5 } }]);
    const counted = () => { try { return Object.keys(JSON.parse(cliRead(fs.readFileSync, fs, path.join(home, '.devteam', `prune-tokens-${F.port}.json`), 'utf8')).files); } catch { return []; } };
    F.prune(['--quick', '--only', 'kit-test-leak,tmux-leak,watchman-root'], { DEVTEAM_PRUNE_SAMPLE_MS: '0' });
    assert.deepEqual(counted(), [], 'no transcript read');
    F.prune(['--quick', '--only', 'agent-unattended'], { DEVTEAM_PRUNE_SAMPLE_MS: '0' });
    assert.deepEqual(counted(), [tf], 'one that asks about agents reads it');

    // two more projects, one whose kit's status fails, one whose status is 3 MB
    const other = (n, body) => { const d = path.join(base, n); write(path.join(d, 'docs/devteam/scripts/devteam.mjs'), body); write(path.join(d, 'docs/devteam/project/settings.md'), 'x'); fs.mkdirSync(path.join(d, '.worktrees', 'x-1-t'), { recursive: true }); write(path.join(home, '.devteam', `repos-${F.port}`, `${n}.json`), JSON.stringify({ root: fs.realpathSync(d), at: new Date().toISOString() })); return fs.realpathSync(d); };
    const fails = other('fails', 'process.exit(1);\n');
    other('huge', 'process.stdout.write(JSON.stringify({ tickets: [{ id: "x-1-t", pad: "x".repeat(3e6) }] }));\n');
    const u = of(F.prune(['--only', 'worktree-unread']), 'worktree-unread');
    assert.deepEqual(u.map((f) => f.root), [fails]);
    assert.match(u[0].why, /status --json failed, so none of them could be judged: run its status by hand to see why/);
  } finally { F.done(); }
});
