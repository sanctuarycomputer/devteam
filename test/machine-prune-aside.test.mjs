// machine prune: what it takes is set aside first, and from where (the second safety final of PR #1297).
// No file is deleted by the act that takes it: it is moved to a private folder for 48 hours, its manifest
// and log lines written before the move, put back when anything changed, and --restore puts one back. And
// the one containment check: no link, no mount, no checkout around or inside, nothing of a live session's;
// and the processes it may stop, only the kit's own leaked ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { pruneFixture, IDLE_SH, linux, key, age, alive, waitGone, pause, of, sid, yarn } from './lib/prune-fixture.mjs';

const procs = { skip: !linux && 'the process classes read /proc' };
const hasTmux = spawnSync('tmux', ['-V'], { encoding: 'utf8' }).status === 0;
const files = (F) => {
  const entry = (p, days = 3, body = 'x'.repeat(5000)) => { write(path.join(p, 'a', 'f.txt'), body); age(p, days); return p; };
  const at = (r, p) => r.findings.filter((f) => f.where === p).map((f) => [f.class, f.safe, f.done]);
  return { entry, at, one: (n, body) => entry(path.join(F.tmp, yarn(n)), 3, body), take: (extra) => F.prune(['--apply', '--only', 'temp-ephemeral'], extra) };
};
const KEPT = { DEVTEAM_PRUNE_FACTS: JSON.stringify({ free_bytes: 200e9, total_bytes: 492e9 }) };

test('what --apply takes is set aside, its lines written first; --restore puts it back; 48 hours later it goes', () => {
  const F = pruneFixture('aside');
  const { base, tmp, home } = F;
  try {
    const { one, take } = files(F);
    const p = one(1), real = path.join(fs.realpathSync(tmp), yarn(1)), seen = path.join(base, 'seen');
    // right before the move: the manifest names it, the log says so, and it is still where it was
    const hook = `cp "${F.quarantine}/manifest.jsonl" "${seen}.manifest"; cp "${F.logFile}" "${seen}.log"; ls "$1/a" > "${seen}.ls"`;
    const r = take({ DEVTEAM_PRUNE_BEFORE_MOVE: hook });
    const id = /^set aside \((.*)\)$/.exec(of(r, 'temp-ephemeral')[0].done)?.[1];
    assert.ok(id, JSON.stringify(of(r, 'temp-ephemeral')));
    const [line] = fs.readFileSync(`${seen}.manifest`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual([line.id, line.op, line.from, line.class, line.bytes > 4000, typeof line.reason, Number.isFinite(Date.parse(line.at))], [id, 'take', real, 'temp-ephemeral', true, 'string', true]);
    assert.ok(fs.readFileSync(`${seen}.log`, 'utf8').includes(`about to set aside temp-ephemeral ${real} (${id})`), 'logged before the move');
    assert.equal(fs.readFileSync(`${seen}.ls`, 'utf8').trim(), 'f.txt');
    // moved whole, to a folder only this user reads; counted apart from what is freed
    assert.ok(!fs.existsSync(p));
    assert.equal(fs.readFileSync(path.join(F.quarantine, id, 'item', 'a', 'f.txt'), 'utf8').length, 5000);
    assert.equal(fs.statSync(F.quarantine).mode & 0o777, 0o700);
    assert.deepEqual([r.totals.set_aside, r.totals.quarantined, r.totals.quarantined_bytes, r.totals.removed, r.totals.freed_bytes], [1, 1, line.bytes, 0, 0]);
    assert.match(F.run(['machine', 'prune', '--only', 'temp-ephemeral'], {}, base).out, /^set aside, not yet freed: [\d.]+ GB in 1 item/m);
    // the list, and back where it was; never over something there now
    const restore = (...a) => F.run(['machine', 'prune', '--restore', ...a], {}, base);
    assert.match(restore().out, new RegExp(`^ {2}${id} temp-ephemeral`, 'm'));
    assert.match(restore('20260101000000-00000000').err, /nothing set aside has the id/);
    write(path.join(p, 'new.txt'), 'made since');
    assert.match(restore(id).err, /not put back: something is at/);
    assert.equal(fs.readFileSync(path.join(p, 'new.txt'), 'utf8'), 'made since');
    fs.rmSync(p, { recursive: true });
    assert.equal(F.run(['machine', 'prune', '--restore', id], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-1-t' }, base).status, 1);
    assert.equal(restore(id).status, 0);
    assert.equal(fs.readFileSync(path.join(p, 'a', 'f.txt'), 'utf8').length, 5000);
    assert.deepEqual(F.manifest().map((l) => l.op), ['take', 'restored']);
    assert.match(restore().out, /^nothing is set aside$/m);

    // its age in the folder decides: at 47 hours it stays, at 49 it goes; a cache a tool rebuilds goes
    // after an hour while the disk is low, and nothing else does
    age(p, 3);
    const npx = path.join(home, '.npm', '_npx', '0123456789abcdef'); write(path.join(npx, 'x.js'), 'x'); age(npx, 15);
    const gh = path.join(home, '.cache', 'gh', 'run-log-1-2.zip'); write(gh, 'zip'); age(gh, 4);
    assert.equal(F.prune(['--apply', '--only', 'temp-ephemeral,cache-npx,cache-gh-logs'], KEPT).totals.quarantined, 3);
    const held = (hours) => { const m = path.join(F.quarantine, 'manifest.jsonl'); write(m, `${fs.readFileSync(m, 'utf8').trim().split('\n').map((l) => JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - hours * 3600000).toISOString() })).join('\n')}\n`); };
    const run = (facts) => { const t = F.prune(['--apply'], facts).totals; return [t.removed, t.quarantined]; };
    const low = { DEVTEAM_PRUNE_FACTS: JSON.stringify({ free_bytes: 5e9, total_bytes: 492e9 }) };
    held(47); assert.deepEqual(run(KEPT), [0, 3]);
    assert.deepEqual(F.prune([], KEPT).totals.quarantined, 3, 'a report removes nothing');
    held(0.5); assert.deepEqual(run(low), [0, 3]);
    held(2); assert.deepEqual(run(low), [2, 1], 'the two caches alone');
    const last = F.manifest().filter((l) => l.op === 'take' && l.class === 'temp-ephemeral').at(-1);
    const inside = path.join(F.quarantine, last.id, 'item', 'a', 'f.txt');
    // written to since: it stays
    held(49); fs.utimesSync(inside, new Date(), new Date()); assert.deepEqual(run(KEPT), [0, 1]);
    assert.match(fs.readFileSync(F.logFile, 'utf8'), /kept set aside .*: it changed since it was set aside/);
    age(path.join(F.quarantine, last.id, 'item'), 3);
    write(path.join(F.quarantine, 'manifest.jsonl'), `${JSON.stringify({ ...last, at: new Date(Date.now() - 49 * 3600000).toISOString() })}\n`);
    assert.deepEqual(run(KEPT), [0, 1], 'times put back differ from the ones it came with: still not the same');
    // the manifest stays short: finished items go from it after 30 days, a held one and a torn line never; an
    // empty id folder a crash left goes, one made just now stays
    const mf = path.join(F.quarantine, 'manifest.jsonl'), ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
    const pair = (id, d) => [{ ...last, id, at: ago(d) }, { id, op: 'gone', at: ago(d) }];
    const [gone31, gone29, crash, crashed, making] = ['1', '2', '3', '4', '5'].map((c) => `20260101000000-0000000${c}`);
    write(mf, `${[...pair(gone31, 31), ...pair(gone29, 29), { ...last, id: crash, at: ago(31) }, { ...last, at: ago(40) }].map((l) => JSON.stringify(l)).join('\n')}\n{"id":"torn`);
    for (const id of [crash, crashed, making]) fs.mkdirSync(path.join(F.quarantine, id));
    for (const id of [crash, crashed]) age(path.join(F.quarantine, id), 1);
    const q = F.prune(['--apply', '--quick'], KEPT).totals;
    assert.deepEqual([q.quarantined, q.quarantined_bytes], [null, null], 'a quick run does not read it');
    assert.equal(fs.readFileSync(mf, 'utf8').split('\n').length, 7);
    assert.deepEqual(run(KEPT), [0, 1]);
    assert.deepEqual(fs.readFileSync(mf, 'utf8').trim().split('\n').map((l) => /"id":"([^"]+)/.exec(l)[1]), [gone29, gone29, last.id, 'torn']);
    assert.deepEqual([crash, crashed, making].map((id) => fs.existsSync(path.join(F.quarantine, id))), [false, false, true]);
    write(mf, fs.readFileSync(mf, 'utf8').trimEnd());
    const again = one(2); take(KEPT);
    assert.equal(fs.readFileSync(mf, 'utf8').trim().split('\n').filter((l) => l === '{"id":"torn').length, 1, 'the next line does not join a torn one');
    write(mf, fs.readFileSync(mf, 'utf8').replace('{"id":"torn\n', '')); held(49);
    const t = F.prune(['--apply'], KEPT).totals;
    assert.deepEqual([t.removed, t.quarantined], [1, 1]);
    assert.ok(t.freed_bytes > 4000 && !fs.existsSync(again));
    assert.match(fs.readFileSync(F.logFile, 'utf8'), /about to remove temp-ephemeral .*, set aside /);
  } finally { F.done(); }
});

test('anything that changes as it moves is put back, or kept; with no log or no manifest nothing is done', procs, () => {
  const F = pruneFixture('aside-move');
  const { base, tmp } = F;
  try {
    const { one, take, at } = files(F);
    // written between the look and the move, and after the move
    const a = one(1), b = one(2), c = one(3, 'changes later\n'), d = one(4);
    const r = take({ DEVTEAM_PRUNE_BEFORE_MOVE: `case "$1" in *-0.1) echo new > "$1/a/late.txt" ;; *-0.4) mkdir "$1/.git" ;; esac`, DEVTEAM_PRUNE_AFTER_MOVE: `if grep -q 'changes later' "$1/a/f.txt"; then echo more >> "$1/a/f.txt"; fi` });
    assert.match(at(r, a)[0][2], /^skipped: it changed as it moved, so it was put back/);
    assert.equal(fs.readFileSync(path.join(a, 'a', 'late.txt'), 'utf8'), 'new\n');
    assert.match(at(r, d)[0][2], /^skipped: it changed as it moved/);
    assert.ok(fs.existsSync(path.join(d, '.git')));
    assert.match(at(r, b)[0][2], /^set aside \(/);
    assert.match(at(r, c)[0][2], /^skipped: it changed as it moved, so it was put back/);
    assert.equal(fs.readFileSync(path.join(c, 'a', 'f.txt'), 'utf8'), 'changes later\nmore\n');
    assert.deepEqual(F.manifest().map((l) => l.op).sort(), ['back', 'back', 'back', 'take', 'take', 'take', 'take']);
    // a process in it as it moves
    for (const p of [a, b, c, d]) fs.rmSync(p, { recursive: true, force: true });
    const e = one(5);
    const u = take({ DEVTEAM_PRUNE_BEFORE_MOVE: 'cd "$1/a" && sleep 300 >/dev/null 2>&1 </dev/null &\nsleep 0.5' });
    assert.match(at(u, e)[0][2], /^skipped: in use as it moved, so it was put back/);
    assert.ok(fs.existsSync(path.join(e, 'a', 'f.txt')));
    fs.renameSync(e, path.join(base, 'e'));

    // no manifest, no move
    const g = one(6);
    const m = path.join(F.quarantine, 'manifest.jsonl'); fs.renameSync(m, path.join(base, 'm')); fs.mkdirSync(m);
    assert.match(at(take(), g)[0][2], /^failed: the manifest can't be written/);
    assert.ok(fs.existsSync(g));
    fs.rmdirSync(m);
    // the folder itself a link, or open to others: not used
    fs.renameSync(F.quarantine, path.join(base, 'q')); fs.mkdirSync(path.join(base, 'theirs'), { mode: 0o700 }); fs.symlinkSync(path.join(base, 'theirs'), F.quarantine);
    take();
    assert.deepEqual(fs.readdirSync(path.join(base, 'theirs')), []);
    fs.rmSync(F.quarantine); fs.mkdirSync(F.quarantine); fs.chmodSync(F.quarantine, 0o755);
    const h = one(7); take();
    assert.deepEqual(fs.readdirSync(F.quarantine), []);
    assert.ok(!fs.existsSync(h) && fs.existsSync(path.join(tmp, `.devteam-prune-quarantine-${process.getuid()}`)), 'the temp folder\'s own is used');

    // no log, no act: neither a file nor a process
    const i = one(8), pid = F.leak(path.join(tmp, 'dtr-Gone01'));
    fs.rmSync(F.logFile); fs.mkdirSync(F.logFile);
    const n = F.prune(['--apply', '--only', 'temp-ephemeral,kit-test-leak']);
    assert.deepEqual(n.findings.map((f) => [f.class, f.done]).sort(), ['kit-test-leak', 'temp-ephemeral'].map((k) => [k, 'skipped: the log can\'t be written, so nothing is done']));
    assert.ok(fs.existsSync(i) && alive(pid));
    fs.rmdirSync(F.logFile);
    // every path of a group has its own line, before its move
    for (let k = 20; k < 26; k++) one(k);
    take();
    const log = fs.readFileSync(F.logFile, 'utf8').split('\n').filter((l) => /about to set aside/.test(l));
    for (let k = 20; k < 26; k++) assert.equal(log.filter((l) => l.includes(`/${yarn(k)} (`)).length, 1);
  } finally { F.done(); }
});

test('containment: nothing through a link, from inside a checkout, across a mount, or out of a live session\'s folder', procs, () => {
  const F = pruneFixture('aside-contain');
  const { base, tmp, home, claude } = F;
  try {
    const { entry, at } = files(F);
    const root = path.join(tmp, `claude-${process.getuid()}`), k = (n) => path.join(root, key(`/somewhere/${n}`));
    const outside = path.join(base, 'outside'), target = entry(path.join(outside, sid(1)), 9);
    const all = (extra) => F.prune(['--apply'], extra);
    const safe = (r) => r.findings.filter((f) => f.safe);
    const kept = (p, what) => assert.ok(fs.existsSync(path.join(p, 'a', 'f.txt')), `${what}: ${p} kept`);

    // a key folder, a session folder and a tool's own folder that are links elsewhere; a link inside is taken as a link
    fs.mkdirSync(root, { recursive: true }); fs.symlinkSync(outside, k('linked'));
    fs.mkdirSync(k('one')); fs.symlinkSync(target, path.join(k('one'), sid(2)));
    const npxOut = entry(path.join(outside, '0123456789abcdef'), 20); fs.mkdirSync(path.join(home, '.npm')); fs.symlinkSync(outside, path.join(home, '.npm', '_npx'));
    const ghOut = path.join(outside, 'run-log-9.zip'); write(ghOut, 'x'); age(ghOut, 9); fs.mkdirSync(path.join(home, '.cache')); fs.symlinkSync(outside, path.join(home, '.cache', 'gh'));
    const pointing = entry(path.join(tmp, yarn(1))); fs.symlinkSync(outside, path.join(pointing, 'a', 'link')); age(pointing, 3);
    const r = all();
    assert.deepEqual(safe(r).map((f) => f.where), [pointing], JSON.stringify(safe(r)));
    for (const p of [target, npxOut]) kept(p, 'a link elsewhere');
    assert.ok(fs.existsSync(ghOut));
    assert.match(at(r, path.join(home, '.npm', '_npx', '0123456789abcdef')).join(), /cache-npx,false/);
    // swapped for a link between the survey and the act
    const swap = entry(path.join(k('swap'), sid(1)), 4);
    const s = all({ DEVTEAM_PRUNE_BEFORE_ITEM: `case "$1" in *swap*) mv "${k('swap')}" "${base}/swapped" && ln -s "${base}/swapped" "${k('swap')}" ;; esac` });
    assert.match(at(s, swap)[0][2], /^skipped: not judged: .* is a link/);
    kept(path.join(base, 'swapped', sid(1)), 'swapped');

    // the folder above it is itself a checkout: a clone, a linked worktree (its .git a file), a bare repository
    const around = ['clone', 'linkedwt', 'bare'].map((n) => entry(path.join(k(n), sid(3)), 5));
    write(path.join(k('clone'), '.git', 'HEAD'), 'x'); write(path.join(k('linkedwt'), '.git'), 'gitdir: /x\n');
    for (const n of ['HEAD', 'objects/a', 'refs/b']) write(path.join(k('bare'), n), 'x');
    const c = all();
    for (const p of around) { assert.deepEqual(at(c, p), [['scratch-checkout', false, undefined]]); kept(p, 'in a checkout'); }
    assert.ok(fs.existsSync(path.join(k('linkedwt'), '.git')));
    // on another device, itself or something in it
    const on = entry(path.join(k('disk'), sid(4)), 5), real = fs.realpathSync(on);
    for (const q of [real, path.dirname(real), path.join(real, 'a')]) {
      const d = all({ DEVTEAM_PRUNE_OTHER_DEV: q });
      assert.deepEqual(at(d, on).map((l) => l.slice(0, 2)), [['scratch-stale', false]], q);
      assert.match(d.findings.find((f) => f.where === on).why, /another device/);
    }
    kept(on, 'another device');
    // a name a tool doesn't give: only reported
    const near = ['yarn--my-notes', 'yarn--1765000000001-0.5-keep', 'puppeteer_dev_chrome_profile-login', 'tmp.AbCdEf'].map((n) => entry(path.join(tmp, n), 9));
    near.push(entry(path.join(k('odd'), 'notes'), 9));
    all(); for (const p of near) kept(p, 'no tool\'s own name');

    // a live session: its own folder whatever is in it and however old, by its id in an agent elsewhere, by
    // its transcript, and one that resumes between the survey and the act
    const ids = [5, 6, 7].map(sid);
    const [byId, byTalk, resumes] = ids.map((id, i) => entry(path.join(k('work'), id), 9 + i));
    const old = path.join(byId, 'scratchpad', 'research'); write(path.join(old, 'notes.md'), 'x'); write(path.join(byId, 'scratchpad', 'one.txt'), 'x'); age(byId, 9);
    write(path.join(home, '.claude', 'projects', path.basename(k('work')), `${ids[1]}.jsonl`), '{}\n');
    F.parented(path.join(base, 'w1'), 'bash', { args: ['-c', `exec -a claude ${claude} ${IDLE_SH} -- --resume ${ids[0]}`] });
    pause(300);
    const pidAt = path.join(base, 'resumed.pid');
    const l = F.prune(['--apply'], { DEVTEAM_PRUNE_SCAN_PIDS: undefined, DEVTEAM_PRUNE_LOOK_MS: '0', DEVTEAM_PRUNE_BEFORE_ITEM: `case "$1" in *${ids[2]}) cd "${base}"; bash -c 'exec -a claude ${claude} ${IDLE_SH.replace(/'/g, '"')} -- --resume ${ids[2]}' >/dev/null 2>&1 </dev/null & echo $! > "${pidAt}"; sleep 0.5 ;; esac` });
    F.spawned.push(Number(fs.readFileSync(pidAt, 'utf8')));
    for (const p of [byId, byTalk, resumes]) kept(p, 'a session that lives');
    // a live supervisor's own session folder: a script it last ran a day ago, untouched for days, is no finding
    const supDir = path.join(base, 'sup');
    F.parented(supDir, claude);
    const supSession = entry(path.join(F.scratch(supDir), sid(9)), 3);
    write(path.join(supSession, 'scratchpad', 'run.sh'), 'echo'); age(supSession, 3);
    pause(300);
    const sup = all();
    assert.ok(!sup.findings.some((f) => f.safe && (f.where === supSession || f.items?.some((i) => i.where === supSession) || f.where.startsWith(`${supSession}/`))), 'nothing of a live session');
    kept(supSession, 'a live supervisor\'s session');
    assert.ok(fs.existsSync(path.join(old, 'notes.md')) && fs.existsSync(path.join(byId, 'scratchpad', 'one.txt')));
    assert.equal(l.findings.some((f) => f.safe && [byId, byTalk].includes(f.where)), false);
    assert.equal(at(l, resumes)[0][2], 'skipped: in use');
  } finally { F.done(); }
});

test('a tmux server is stopped only on the kit\'s own test socket, with no agent under it, no client and nothing working elsewhere', { skip: (!linux || !hasTmux) && 'needs /proc and tmux' }, () => {
  const F = pruneFixture('aside-tmux');
  const { base, tmp, claude } = F;
  const servers = [];
  const env = (dir) => ({ ...process.env, TMUX_TMPDIR: dir, TMUX: '' });
  const tm = (dir, args, cwd = base) => execFileSync('tmux', ['-L', 'prune', '-f', '/dev/null', ...args], { encoding: 'utf8', env: env(dir), cwd }).trim();
  const server = (dir, cmd, { from = dir, at = dir } = {}) => {
    fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(from, { recursive: true });
    tm(dir, ['new-session', '-d', '-c', at, '-s', 's', cmd], from); servers.push(dir);
    const pid = Number(tm(dir, ['display-message', '-p', '#{pid}'])); F.spawned.push(pid, Number(tm(dir, ['display-message', '-p', '#{pane_pid}']))); return pid;
  };
  try {
    const kits = (n) => path.join(tmp, `dtr-${n}`, `dt-tmux-x-${n}`);
    const agent = `bash -c 'exec -a claude ${claude} ${IDLE_SH.replace(/'/g, '"')}'`;
    const want = {
      plain: [server(kits('Plain1'), 'sleep 300'), true, /.*/],
      // a live supervisor whose launch folder is gone, on a socket of its own
      supervisor: [server(path.join(base, 'dt-tmux-own'), agent, { from: path.join(base, 'launch') }), false, /isn't where the kit's tests make one/],
      agent: [server(kits('Agent1'), agent), false, /an agent runs under it/],
      away: [server(kits('Away01'), 'sleep 300', { at: base }), false, /works outside that run's folder/],
      client: [server(kits('Client'), 'sleep 300'), false, /a client is attached/],
      odd: [server(path.join(tmp, 'dtr-OddOne', 'sub', 'dt-tmux-OddOne'), 'sleep 300'), false, /isn't where the kit's tests make one/],
    };
    fs.rmSync(path.join(base, 'launch'), { recursive: true });
    // one a gone test run started (its environment says so) on a socket elsewhere: no leaked process of the kit's
    const heldRun = path.join(tmp, 'dtr-Held01'), heldDir = path.join(base, 'dt-tmux-held');
    fs.mkdirSync(heldRun, { recursive: true }); fs.mkdirSync(heldDir);
    execFileSync('tmux', ['-L', 'prune', '-f', '/dev/null', 'new-session', '-d', '-c', heldRun, '-s', 's', 'sleep 300'], { env: { ...env(heldDir), TMPDIR: heldRun, DEVTEAM_TEST_SHARED_TMP: tmp }, cwd: heldRun });
    servers.push(heldDir);
    const heldServer = Number(tm(heldDir, ['display-message', '-p', '#{pid}'])); F.spawned.push(heldServer);
    fs.rmSync(heldRun, { recursive: true });
    // a run still going, known only by what it started: its environment, working elsewhere
    const going = server(kits('Going1'), 'sleep 300');
    F.leak(path.join(tmp, 'dtr-Going1'), { cwd: path.join(base, 'cwd'), gone: false });
    F.start(base, 'sh', ['-c', 'tail -f /dev/null | tmux -L prune -C attach'], { env: env(kits('Client')) });
    for (let i = 0; i < 100 && !tm(kits('Client'), ['list-clients']); i++) pause(50);
    const r = F.prune(['--apply', '--only', 'tmux-leak,kit-test-leak'], { DEVTEAM_PRUNE_TMUX_S: '0' });
    assert.ok(alive(heldServer) && !r.findings.some((f) => f.pid === heldServer && f.safe), 'a tmux server is never a leaked test process');
    for (const [n, [pid, safe, why]] of Object.entries(want)) {
      const f = r.findings.find((y) => y.pid === pid);
      assert.deepEqual([n, f?.safe], [n, safe], JSON.stringify(f ?? r.findings));
      assert.match(f.why, why, n);
      if (safe) assert.ok(waitGone(pid), `${n}: ${f.done}`); else assert.ok(alive(pid), `${n} still runs`);
    }
    assert.ok(alive(going) && !r.findings.some((f) => f.pid === going), 'a run still going keeps its server');
  } finally {
    for (const dir of servers) spawnSync('tmux', ['-L', 'prune', 'kill-server'], { env: env(dir) });
    F.done();
  }
});

test('a listener in a gone folder is an orphan only once its parent is gone; a signal goes only to the process that was judged', procs, () => {
  const F = pruneFixture('aside-procs');
  const { base } = F;
  try {
    const dir = path.join(base, 'served');
    const args = ['-e', "require('net').createServer().listen(0, '127.0.0.1'); setInterval(() => {}, 1000)"];
    const [, live] = F.parented(dir, process.execPath, { args });
    const orphan = F.start(dir, process.execPath, args);
    pause(600);
    fs.rmSync(dir, { recursive: true });
    const r = F.prune(['--apply', '--only', 'port-orphan,port-stray'], { DEVTEAM_PRUNE_PORT_S: '0' });
    // a worker's window names its ticket, components with hyphens and all
    const src0 = fs.readFileSync(path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'utf8');
    const windows = new Function(`${/\nconst PRUNE_WINDOWS = .*\n/.exec(src0)[0]}; return PRUNE_WINDOWS;`)();
    assert.deepEqual(['quickbooks-mcp-442-sync-fix', 'kit-1297', 'my-experiment', 'stacks-77'].map((w) => windows.test(w)), [true, true, false, true]);
    assert.deepEqual(of(r, 'port-orphan').map((f) => [f.pid, f.safe]), [[orphan, false]]);
    assert.ok(alive(live) && alive(orphan));

    // pruneStop as the kit has it: a pid now another process's (its start time differs) gets no signal
    const src = fs.readFileSync(path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'utf8');
    const part = (head) => { const i = src.indexOf(`\n${head}`); assert.ok(i > 0, head); return src.slice(i, head.startsWith('const') ? src.indexOf('\n', i + 1) : src.indexOf('\n}\n', i) + 2); };
    const stop = new Function('fs', 'process', `${['const pruneProcRead', 'const pruneKnob', 'const pruneMaySignal', 'function procStat', 'function pruneStop'].map(part).join('\n')}\nreturn { pruneStop, procStat };`)(fs, { ...process, kill: process.kill.bind(process), env: { DEVTEAM_TEST: '1', DEVTEAM_PRUNE_SIGNAL_PIDS: String(orphan), DEVTEAM_PRUNE_GRACE_MS: '2000' } });
    const { start } = stop.procStat(fs.readFileSync(`/proc/${orphan}/stat`, 'utf8'));
    assert.equal(stop.pruneStop({ pid: orphan, start: start - 1 }), 'already gone');
    pause(300);
    assert.ok(alive(orphan));
    assert.equal(stop.pruneStop({ pid: orphan, start }), 'stopped (SIGTERM)');
    assert.ok(waitGone(orphan));
  } finally { F.done(); }
});

test('clones that are clean and pushed, in scratch and run/scratchkit-*, are only reported; week-old entries of jest\'s and tsx\'s caches are SAFE', procs, () => {
  const F = pruneFixture('aside-clones');
  const { old, tmp, g, org, claude, base } = F;
  try {
    const at = (r, p) => r.findings.filter((f) => f.where === p || f.items?.some((i) => i.where === p)).map((f) => [f.class, f.safe]);
    const scratch = (n) => path.join(tmp, `claude-${process.getuid()}`, key(`/somewhere/c${n}`), sid(n), 'scratchpad', 'repo');
    const clone = (dir, change) => { fs.mkdirSync(path.dirname(dir), { recursive: true }); g(['clone', '-q', org, dir], base); for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['maintenance.auto', 'false'], ['gc.auto', '0']]) g(['config', k, v], dir); change?.(dir); age(path.dirname(dir), 4); return dir; };
    // what git calls clean can still hold the only copy of something: an ignored .env
    const pushed = clone(scratch(1), (d) => { fs.appendFileSync(path.join(d, '.git', 'info', 'exclude'), '.env\n'); write(path.join(d, '.env'), 'SECRET=1'); });
    const run = clone(path.join(old, 'docs/devteam/run', 'scratchkit-5', 'clone'));
    const not = {
      untracked: clone(scratch(2), (d) => write(path.join(d, 'new.txt'), 'x')),
      changed: clone(scratch(3), (d) => fs.appendFileSync(path.join(d, 'docs/devteam/project/settings.md'), 'x')),
      committed: clone(scratch(4), (d) => { write(path.join(d, 'c.txt'), 'x'); g(['add', '-A'], d); g(['commit', '-qm', 'local'], d); }),
      stash: clone(scratch(5), (d) => { write(path.join(d, 's.txt'), 'x'); g(['add', '-A'], d); g(['stash', '-q'], d); }),
      worktree: clone(scratch(6), (d) => g(['worktree', 'add', '-q', '--detach', path.join(path.dirname(d), 'wt2')], d)),
      nested: clone(scratch(7), (d) => g(['clone', '-q', org, path.join(d, 'vendor', 'inner')], d)),
      runCommitted: clone(path.join(old, 'docs/devteam/run', 'scratchkit-6', 'clone'), (d) => { write(path.join(d, 'c.txt'), 'x'); g(['add', '-A'], d); g(['commit', '-qm', 'local'], d); }),
    };
    // one under a live session's folder, clean and pushed all the same
    const liveDir = path.join(base, 'live'); F.parented(liveDir, claude);
    not.live = clone(path.join(F.scratch(liveDir), sid(8), 'scratchpad', 'repo'));
    // the tool caches: old entries go one by one, new ones and the caches stay
    const jest = path.join(tmp, 'jest_rs'), tsx = path.join(tmp, `tsx-${process.getuid()}`);
    const oldJ = path.join(jest, 'jest-transform-cache-abc'), oldT = path.join(tsx, '1234-deadbeef'), newJ = path.join(jest, 'haste-map-new');
    write(path.join(oldJ, '00', 'f'), 'x'.repeat(3000)); write(oldT, 'x'); write(newJ, 'x'); age(oldJ, 8); age(oldT, 8);
    pause(300);

    const r = F.prune([]);
    assert.deepEqual([at(r, pushed), at(r, run)].map((l) => l.filter(([c]) => c === 'checkout-pushed')), [[['checkout-pushed', false]], [['checkout-pushed', false]]], JSON.stringify(of(r, 'checkout-pushed')));
    for (const [k, p] of Object.entries(not)) assert.ok(!at(r, p).some(([c]) => c === 'checkout-pushed'), `${k}: not clean and pushed`);
    assert.deepEqual([at(r, oldJ), at(r, oldT), at(r, newJ)], [[['cache-tool-old', true]], [['cache-tool-old', true]], []]);

    const a = F.prune(['--apply']);
    assert.ok(!fs.existsSync(oldJ) && !fs.existsSync(oldT), 'set aside');
    for (const p of [path.join(pushed, '.env'), run, ...Object.values(not), newJ, jest, tsx]) assert.ok(fs.existsSync(p), `${p} kept`);
    assert.ok(!a.findings.some((f) => f.safe && /checkout/.test(f.class)));
  } finally { F.done(); }
});
