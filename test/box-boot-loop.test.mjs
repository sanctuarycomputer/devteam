// A box that restarts again and again says so: the boot ledger and the sampler's last readings word
// the operator's restart notice (machine boot-notice, BOOT LOOP at 3 in an hour on one deploy);
// box-status shows /tmp against the platform's limit; box-events reads the platform's events, and
// says in one line when there is no key; the image's sampler records its readings, and its /tmp
// guard stops what fills /tmp and moves it aside. 2026-12-18: 137 evictions in 12 hours, /tmp past
// Render's 2 GB, and an operator that restored the box each time and never saw the loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { kit, testDir } from './lib/kit.mjs';
import { kitEntry } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

const KIT = path.join(kit, 'scripts', 'devteam.mjs');
const src = cliRead(fs.readFileSync, fs, KIT, 'utf8');
const df = cliRead(fs.readFileSync, fs, path.join(testDir, '..', 'cloud', 'Dockerfile'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return src.slice(i, j); };
const fns = vm.runInContext(`${cut('/* box-boots start */', '/* box-boots end */')}\n;({ bootNotice, tmpWords, renderEventLine, spanWords })`, vm.createContext({}));
// the kit's command as this checkout's image runs it: the kit's script, and in the package the link to its entry
const IMAGE_KIT = `/usr/local/bin/node /opt/devteam/${path.basename(kitEntry(kit)) === 'cli.mjs' ? 'cli.mjs' : 'kit/scripts/devteam.mjs'}`;
const script = (name) => {
  const m = new RegExp(`COPY --chmod=755 <<'EOF' /usr/local/bin/${name}\\n([\\s\\S]*?)\\nEOF\\n`).exec(df);
  assert.ok(m, `the image has ${name}`);
  return `${m[1]}\n`;
};

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'box-boot-loop-')));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
function box() {
  const home = path.join(root, `home-${++n}`);
  fs.mkdirSync(path.join(home, '.box'), { recursive: true });
  fs.mkdirSync(path.join(home, 'tmp'), { recursive: true });
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin);
  // box-alert and box-tell, recorded; tmux and gh that answer nothing, so no test reaches a live server
  for (const [f, body] of [['box-alert', 'printf "%s\\n" "$*" >> "$HOME/alerts"'], ['box-tell', 'printf "%s\\n" "$*" >> "$HOME/tells"'], ['tmux', 'exit 1'], ['gh', 'exit 1']]) {
    fs.writeFileSync(path.join(bin, f), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  }
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: home, LANG: 'C.UTF-8', DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: '4977' };
  const read = (f) => { try { return cliRead(fs.readFileSync, fs, path.join(home, f), 'utf8'); } catch { return ''; } };
  return { home, bin, env, read };
}
const kitRun = (B, args, env = {}) => spawnSync(process.execPath, [KIT, ...args], { cwd: B.home, encoding: 'utf8', env: { ...B.env, ...env }, timeout: 60000 });
const SHA = '84de491683f85745e71cef34d175f9645e8ebeed';
const ledger = (rows) => rows.map(([at, deploy = SHA]) => `at=${at} instance=srv-x-${at.slice(14, 16)} service=srv-x deploy=${deploy}`).join('\n') + '\n';

test('three boots in an hour on one deploy: the notice opens with BOOT LOOP and says what the last boot read', () => {
  const L = ledger([['2026-12-18T18:30:00Z'], ['2026-12-18T18:36:16Z'], ['2026-12-18T18:42:51Z']]);
  const R = 'at=2026-12-18T18:41:05Z boot=2026-12-18T18:36:16Z tmp_mb=1990 mem_mb=14500 oom_kill=0\n';
  const r = fns.bootNotice(L, R);
  assert.equal(r.loop, true);
  assert.equal(r.text, 'BOOT LOOP: the box restarted 3 times in the last hour on the same deploy (84de491). The previous boot lived 5m; its last readings: /tmp 1990 MB of the 2048 MB limit (HIGH), memory 14.2 GB, 0 oom kills (as of 2026-12-18T18:41:05Z). Diagnose before restoring further: run box-events first, then follow Boot loop in your instructions, and write a diagnosis line in NOTES.md for this restart.');
  assert.doesNotMatch(r.text, /'/, 'nothing that breaks the single quotes it is typed in');
});

test('two boots in an hour, or three across a deploy, or three spread over hours: no loop, and the facts are said', () => {
  const two = fns.bootNotice(ledger([['2026-12-18T10:00:00Z'], ['2026-12-18T18:36:16Z'], ['2026-12-18T18:42:51Z']]), 'at=2026-12-18T18:42:00Z boot=2026-12-18T18:36:16Z tmp_mb=12 mem_mb=2048 oom_kill=3\n');
  assert.equal(two.loop, false);
  assert.equal(two.text, 'The box restarted (boot 2 in the last hour; the previous boot lived 6m; its last readings: /tmp 12 MB of the 2048 MB limit, memory 2.0 GB, 3 oom kills (as of 2026-12-18T18:42:00Z); same deploy 84de491).');
  const deploy = fns.bootNotice(ledger([['2026-12-18T18:30:00Z', 'aaaaaaaaaaaaaaaa'], ['2026-12-18T18:36:16Z', 'aaaaaaaaaaaaaaaa'], ['2026-12-18T18:42:51Z', 'v0.125.0']]), '');
  assert.equal(deploy.loop, false, 'a deploy restarts the box: not a loop');
  assert.match(deploy.text, /^The box restarted \(boot 3 in the last hour; the previous boot lived at most 7m; it left no readings; a new deploy, aaaaaaa to v0\.125\.0\)\.$/);
  const spread = fns.bootNotice(ledger([['2026-12-18T10:00:00Z'], ['2026-12-18T14:00:00Z'], ['2026-12-18T18:00:00Z']]), '');
  assert.equal(spread.loop, false);
  assert.match(spread.text, /boot 1 in the last hour; the previous boot lived at most 4h 0m/);
  // readings from an older boot are not the previous boot's
  assert.match(fns.bootNotice(ledger([['2026-12-18T18:30:00Z'], ['2026-12-18T18:42:51Z']]), 'at=2026-12-18T18:00:00Z boot=2026-12-18T17:00:00Z tmp_mb=5 mem_mb=1 oom_kill=0\n').text, /it left no readings/);
});

test('no ledger, one boot, or a line it cannot read: still one plain sentence', () => {
  assert.deepEqual({ ...fns.bootNotice('', '') }, { text: 'The box restarted.', loop: false });
  assert.equal(fns.bootNotice('garbage\n', 'x').text, 'The box restarted.');
  assert.equal(fns.bootNotice(ledger([['2026-12-18T18:30:00Z']]), '').text, 'The box restarted (its first recorded boot, deploy 84de491).');
  const odd = fns.bootNotice("at=2026-12-18T18:30:00Z deploy=it's$(x)\nat=2026-12-18T18:31:00Z deploy=it's$(x)\nat=2026-12-18T18:32:00Z deploy=it's$(x)\n", '');
  assert.equal(odd.loop, true);
  assert.doesNotMatch(odd.text, /'|\$|itsx\(/, 'a deploy name is cut to plain characters');
});

test('machine boot-notice reads the ledger and the previous readings from ~/.box', () => {
  const B = box();
  fs.writeFileSync(path.join(B.home, '.box/boot-ledger'), ledger([['2026-12-18T18:30:00Z'], ['2026-12-18T18:36:16Z'], ['2026-12-18T18:42:51Z']]));
  fs.writeFileSync(path.join(B.home, '.box/last-readings.prev'), 'at=2026-12-18T18:41:05Z boot=2026-12-18T18:36:16Z tmp_mb=1990 mem_mb=14500 oom_kill=0\n');
  const r = kitRun(B, ['machine', 'boot-notice'], { DEVTEAM_TMP_LIMIT_MB: '4096' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^BOOT LOOP: the box restarted 3 times .*\/tmp 1990 MB of the 4096 MB limit \(HIGH\)/, 'the limit from DEVTEAM_TMP_LIMIT_MB');
  const none = kitRun(box(), ['machine', 'boot-notice']);
  assert.equal(none.status, 0, none.stderr);
  assert.equal(none.stdout, 'The box restarted.\n');
});

test('box-status: the machine line shows /tmp against the limit, flagged HIGH past the warning', () => {
  const B = box();
  const t = path.join(B.home, 'faketmp');
  fs.mkdirSync(path.join(t, 'big'), { recursive: true });
  fs.writeFileSync(path.join(t, 'big', 'f'), Buffer.alloc(3 * 1048576, 1));
  // a box by its address (previewBox); on a laptop the line has no /tmp
  const st = (env) => kitRun(B, ['machine', 'status', '--in', path.join(B.home, 'code')], { DEVTEAM_TMP_DIR: t, DEVTEAM_STATUS_SECONDS: '0', DEVTEAM_PUBLIC_URL: 'https://box.example.com', ...env });
  const laptop = st({ DEVTEAM_PUBLIC_URL: '' });
  assert.match(laptop.stdout, /^machine: disk \S+ free of \S+[^;]*; memory /m, laptop.stderr);
  assert.doesNotMatch(laptop.stdout, /\/tmp/, 'not on a laptop');
  const hi = st({ DEVTEAM_TMP_WARN_MB: '1' });
  assert.match(hi.stdout, /^machine: disk \S+ free of \S+.*; \/tmp \d+ MB of 2048 MB HIGH; memory .*; load [\d.]+ [\d.]+ [\d.]+/m, hi.stderr);
  assert.match(st({ DEVTEAM_TMP_LIMIT_MB: '500' }).stdout, /; \/tmp \d+ MB of 500 MB; memory /m);
  assert.equal(fns.tmpWords(NaN), '/tmp ? MB', 'a /tmp du cannot read');
  assert.equal(fns.tmpWords(1025), '/tmp 1025 MB of 2048 MB HIGH');
});

test('box-events: no key says so in one line; with one, the key goes only in the header and each event is a line', async () => {
  const B = box();
  const none = kitRun(B, ['machine', 'events']);
  assert.equal(none.status, 0, none.stderr);
  assert.equal(none.stdout.split('\n').filter(Boolean).length, 1);
  assert.match(none.stdout, /^box-events: no Render API key\. The owner adds one: .* first line of \S+\/\.box\/render-api-key, then chmod 600 it\.$/m);
  assert.match(script('box-events').replaceAll(IMAGE_KIT, 'KIT'), /^exec KIT machine events "\$@"$/m);

  let seen = null;
  const events = [
    { event: { id: 'evt-1', serviceId: 'srv-x', timestamp: '2026-12-18T18:46:55.391303Z', type: 'server_available', details: {} }, cursor: 'a' },
    { event: { id: 'evt-2', serviceId: 'srv-x', timestamp: '2026-12-18T18:46:37.478993Z', type: 'server_failed', details: { instanceID: 'srv-x-97qdc', reason: { evicted: true, evictionReason: 'Size of temporary storage volume /tmp exceeded the limit of 2GB' } } }, cursor: 'b' },
    { event: { id: 'evt-3', timestamp: '2026-12-18T17:00:00Z', type: 'deploy_ended', details: { deployId: 'dep-1', deployStatus: 'succeeded\u001b[2J' } } },
    { event: { id: 'evt-4', timestamp: '2026-12-18T16:00:00Z', type: 'deploy_started', details: { trigger: { commitId: 'abc', manual: true, reason: 'invalid' } } } },
    // a reply that echoes the key: shown as ***
    { event: { id: 'evt-5', timestamp: '2026-12-18T15:00:00Z', type: 'odd', details: { note: 'token rnd_secretKEY123 seen' } } },
  ];
  const server = http.createServer((req, res) => { seen = { url: req.url, auth: req.headers.authorization }; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(events)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const api = `http://127.0.0.1:${server.address().port}/v1`;
    fs.writeFileSync(path.join(B.home, '.box/render-api-key'), 'rnd_secretKEY123\n', { mode: 0o600 });
    fs.writeFileSync(path.join(B.home, '.box/boot-ledger'), 'at=2026-12-18T18:30:00Z instance=srv-ledger-a service=srv-ledger deploy=x\n');
    const r = await new Promise((resolve) => {
      const c = spawn(process.execPath, [KIT, 'machine', 'events', '4'], { cwd: B.home, env: { ...B.env, DEVTEAM_RENDER_API: api } });
      let o = '', e = '';
      c.stdout.on('data', (d) => { o += d; });
      c.stderr.on('data', (d) => { e += d; });
      c.on('close', (code) => resolve({ code, o, e }));
    });
    assert.equal(r.code, 0, r.e);
    assert.equal(seen.url, '/v1/services/srv-ledger/events?limit=4', 'the service the ledger noted, when the platform says none');
    assert.equal(seen.auth, 'Bearer rnd_secretKEY123');
    assert.doesNotMatch(r.o + r.e, /secretKEY/, 'the key is never printed');
    assert.deepEqual(r.o.trim().split('\n'), [
      '2026-12-18T18:46:55Z server_available',
      '2026-12-18T18:46:37Z server_failed evicted: Size of temporary storage volume /tmp exceeded the limit of 2GB',
      '2026-12-18T17:00:00Z deploy_ended deployStatus=succeeded?[2J',
      '2026-12-18T16:00:00Z deploy_started trigger: manual=true reason=invalid',
      '2026-12-18T15:00:00Z odd note=token *** seen',
    ]);
    for (const elsewhere of ['http://example.com/v1', 'https://example.com/v1', 'https://api.render.com.example.com/v1']) {
      const bad = kitRun(B, ['machine', 'events', '3'], { DEVTEAM_RENDER_API: elsewhere });
      assert.equal(bad.status, 1, `the key goes to Render or loopback only, never ${elsewhere}`);
      assert.match(bad.stderr, /must be https:\/\/api\.render\.com or loopback/);
    }
    assert.equal(kitRun(B, ['machine', 'events', '0']).status, 2);
  } finally { server.close(); }
});

test('the boot writes a ledger line, keeps the last readings, words the notice and starts the sampler', () => {
  const block = /# boot-ledger start\n([\s\S]*?)# boot-ledger end/.exec(df)?.[1];
  assert.ok(block, 'the boot-ledger block');
  assert.ok(df.indexOf('# boot-ledger end') < df.indexOf('\nstart_operator boot'), 'before the operator is told');
  assert.match(df, /\*\) why=\$\{boot_notice:-The box restarted\.\} ;;/, 'the notice is what the operator is told at a boot');
  assert.match(df, /case \$why in 'BOOT LOOP:'\*\) ask="\$why \$ask" ;; esac/, 'a loop is said even to a new conversation');
  const B = box();
  fs.writeFileSync(path.join(B.bin, 'box-healthwatch'), '#!/bin/sh\necho "$BOX_BOOT_AT" > "$HOME/sampler"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(B.home, '.box/boot-ledger'), ledger([['2000-01-01T00:00:00Z']]));
  fs.writeFileSync(path.join(B.home, '.box/last-readings'), 'at=2000-01-01T00:10:00Z boot=2000-01-01T00:00:00Z tmp_mb=7 mem_mb=1024 oom_kill=0\n');
  const sh = block.replaceAll(IMAGE_KIT, () => `${JSON.stringify(process.execPath)} ${JSON.stringify(KIT)}`);
  const r = spawnSync('sh', ['-c', `note() { echo "$*" >> "$HOME/notes"; }\n${sh}\nwait\necho "$boot_notice" > "$HOME/said"`], { cwd: B.home, encoding: 'utf8', env: { ...B.env, RENDER_INSTANCE_ID: 'srv-x-abc', RENDER_SERVICE_ID: 'srv-x', RENDER_GIT_COMMIT: 'cafe' } });
  assert.equal(r.status, 0, r.stderr);
  const lines = B.read('.box/boot-ledger').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^at=\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ instance=srv-x-abc service=srv-x deploy=cafe$/);
  assert.equal(B.read('.box/last-readings'), '', 'moved aside before the new sampler writes');
  assert.match(B.read('.box/last-readings.prev'), /tmp_mb=7/);
  assert.match(B.read('said'), /^The box restarted \(boot 1 in the last hour; the previous boot lived 10m; its last readings: \/tmp 7 MB .*a new deploy, 84de491 to cafe\)\.$/m);
  assert.match(B.read('notes'), /^boot: The box restarted/m);
  assert.equal(B.read('sampler').trim(), lines[1].slice(3, 23), 'the sampler knows its boot');
});

const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

test('the sampler records /tmp, memory and oom kills each tick, and alerts once past the warning', async () => {
  const B = box();
  const cg = path.join(B.home, 'cg');
  fs.mkdirSync(cg);
  fs.writeFileSync(path.join(cg, 'memory.current'), String(3 * 1048576 * 1024));
  fs.writeFileSync(path.join(cg, 'memory.events'), 'low 0\noom 2\noom_kill 2\n');
  const t = path.join(B.home, 'faketmp');
  fs.mkdirSync(path.join(t, 'bigdir'), { recursive: true });
  fs.writeFileSync(path.join(t, 'bigdir', 'f'), Buffer.alloc(3 * 1048576, 1));
  const f = path.join(B.bin, 'box-healthwatch');
  fs.writeFileSync(f, script('box-healthwatch'), { mode: 0o755 });
  const c = spawn('sh', [f], { cwd: B.home, detached: true, stdio: 'ignore', env: { ...B.env, BOX_BOOT_AT: '2026-12-18T18:00:00Z', DEVTEAM_CGROUP: cg, DEVTEAM_TMP_DIR: t, DEVTEAM_SAMPLE_SECONDS: '1', DEVTEAM_TMP_WARN_MB: '1', DEVTEAM_TMP_GUARD_MB: '100000' } });
  try {
    assert.ok(await until(() => /tmp_mb=\d+ /.test(B.read('.box/last-readings')) && B.read('alerts')), `readings: ${B.read('.box/last-readings')}`);
    assert.match(B.read('.box/last-readings'), /^at=\S+Z boot=2026-12-18T18:00:00Z tmp_mb=\d+ mem_mb=3072 oom_kill=2\n$/);
    assert.match(B.read('alerts'), /^\/tmp is at \d+ MB of the platform's 2048 MB limit .*Biggest: \S+\/faketmp\/bigdir \(\d+ MB\)\./);
    await new Promise((r) => setTimeout(r, 2500));
    assert.equal(B.read('alerts').trim().split('\n').length, 1, 'once in 30 minutes');
    const second = spawnSync('sh', [f], { env: { ...B.env, DEVTEAM_TMP_DIR: t }, timeout: 5000 });
    assert.equal(second.status, 0, 'one sampler at a time: a second leaves at once');
  } finally { try { process.kill(-c.pid, 'SIGKILL'); } catch {} }
});

test('the /tmp guard stops what writes the biggest folder and its loop, moves it aside, and tells the owner and the repo', async () => {
  const B = box();
  const t = path.join(B.home, 'faketmp');
  const big = path.join(t, 'copy-of-data');
  fs.mkdirSync(big, { recursive: true });
  fs.writeFileSync(path.join(big, 'f'), Buffer.alloc(3 * 1048576, 1));
  fs.mkdirSync(path.join(t, 'tmux-1000'));
  const repo = path.join(B.home, 'code', 'acme', '.worktrees', 'x');
  fs.mkdirSync(repo, { recursive: true });
  // a loop in a repo's worktree that holds a file in the folder open, as a copy would
  const writer = spawn('sh', ['-c', `exec 3>>"${big}/f"; cd "${repo}"; while :; do sleep 1; done`], { detached: true, stdio: 'ignore' });
  const guard = path.join(B.bin, 'box-tmpguard');
  fs.writeFileSync(guard, script('box-tmpguard'), { mode: 0o755 });
  try {
    assert.ok(await until(() => { try { return fs.readlinkSync(`/proc/${writer.pid}/cwd`) === repo; } catch { return false; } }));
    const r = spawnSync('sh', [guard], { cwd: B.home, encoding: 'utf8', env: { ...B.env, DEVTEAM_TMP_DIR: t, DEVTEAM_TMP_GUARD_MB: '1' }, timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(await until(() => { try { process.kill(writer.pid, 0); return false; } catch { return true; } }, 5000) || writer.exitCode !== null || writer.signalCode !== null, 'the writer is stopped');
    assert.ok(!fs.existsSync(big), 'moved out of /tmp');
    const moved = fs.readdirSync(path.join(B.home, 'tmp')).filter((d) => d.startsWith('tmpguard-'));
    assert.equal(moved.length, 1);
    assert.ok(fs.existsSync(path.join(B.home, 'tmp', moved[0], 'copy-of-data', 'f')), 'nothing deleted');
    assert.ok(fs.existsSync(path.join(t, 'tmux-1000')), 'the socket folder untouched');
    assert.match(B.read('.box/tmpguard.log'), new RegExp(`stop pid=${writer.pid} comm=sh`));
    assert.match(B.read('alerts'), /^\/tmp reached \d+ MB of the platform's 2048 MB limit\. I stopped what wrote \S+copy-of-data \(repo acme, pids [\d ]+\) and moved it to /);
    assert.match(B.read('tells'), /^acme From the box: \/tmp reached \d+ MB/);
  } finally { try { process.kill(-writer.pid, 'SIGKILL'); } catch {} }
});

test('the /tmp guard leaves a socket folder alone, and does nothing under its threshold', () => {
  const B = box();
  const t = path.join(B.home, 'faketmp');
  fs.mkdirSync(path.join(t, 'tmux-1000'), { recursive: true });
  fs.writeFileSync(path.join(t, 'tmux-1000', 'f'), Buffer.alloc(2 * 1048576, 1));
  const guard = path.join(B.bin, 'box-tmpguard');
  fs.writeFileSync(guard, script('box-tmpguard'), { mode: 0o755 });
  const run = (mb) => spawnSync('sh', [guard], { cwd: B.home, encoding: 'utf8', env: { ...B.env, DEVTEAM_TMP_DIR: t, DEVTEAM_TMP_GUARD_MB: mb }, timeout: 30000 });
  assert.equal(run('100').status, 0);
  assert.equal(B.read('.box/tmpguard.log'), '', 'under the threshold: nothing');
  assert.equal(run('1').status, 0);
  assert.match(B.read('.box/tmpguard.log'), /left \S+tmux-1000 \(\d+ MB\) alone for 24 hours: it is a socket folder/);
  assert.ok(fs.existsSync(path.join(t, 'tmux-1000', 'f')));
  assert.match(B.read('alerts'), /left \S+tmux-1000 \(\d+ MB\) alone: it is a socket folder/);
  assert.equal(run('1').status, 0);
  assert.equal(B.read('alerts').trim().split('\n').length, 1, 'then at most an alert an hour');
});

// a /tmp of the test's own, a guard over 1 MB, and a stand-in for a process: a script whose name is
// its comm (claude, to be spared), in the background
function guardBox() {
  const B = box();
  const t = path.join(B.home, 'faketmp');
  fs.mkdirSync(t);
  const guard = path.join(B.bin, 'box-tmpguard');
  fs.writeFileSync(guard, script('box-tmpguard'), { mode: 0o755 });
  const entry = (name, mb) => { const d = path.join(t, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'f'), Buffer.alloc(mb * 1048576, 1)); return d; };
  const run = (env = {}) => spawnSync('sh', [guard], { cwd: B.home, encoding: 'utf8', env: { ...B.env, DEVTEAM_TMP_DIR: t, DEVTEAM_TMP_GUARD_MB: '1', ...env }, timeout: 60000 });
  const procs = [];
  const start = (file, body, opts = {}) => { fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 }); const c = spawn(file, [], { detached: true, stdio: 'ignore', ...opts }); procs.push(c); return c; };
  const alive = (pid) => { try { process.kill(pid, 0); return !/^State:\s+Z/m.test(cliRead(fs.readFileSync, fs, `/proc/${pid}/status`, 'utf8')); } catch { return false; } };
  const moved = () => fs.readdirSync(path.join(B.home, 'tmp')).filter((d) => d.startsWith('tmpguard-'));
  const holding = (pid, dir) => { try { return fs.readdirSync(`/proc/${pid}/fd`).some((f) => { try { return fs.readlinkSync(`/proc/${pid}/fd/${f}`).startsWith(dir); } catch { return false; } }); } catch { return false; } };
  // writable again, so the test's folders can be removed
  const done = () => { for (const c of procs) { try { process.kill(-c.pid, 'SIGKILL'); } catch {} } spawnSync('chmod', ['-R', 'u+rwX', B.home]); };
  return { ...B, t, entry, run, start, alive, moved, holding, done };
}

test('the /tmp guard: a spared writer holds the biggest entry: nothing stopped or moved, and it never goes down the list', async () => {
  const G = guardBox();
  try {
    const big = G.entry('pg-data', 3);
    G.entry('small', 2);
    const claude = G.start(path.join(G.bin, 'claude'), `exec 3>>"${big}/f"\nwhile :; do sleep 1; done`);
    assert.ok(await until(() => G.holding(claude.pid, big)));
    assert.equal(G.run().status, 0);
    assert.ok(G.alive(claude.pid), 'the session is never stopped');
    assert.ok(fs.existsSync(path.join(big, 'f')), 'and its folder not moved');
    assert.match(G.read('.box/tmpguard.log'), /left \S+pg-data \(\d+ MB\) alone for 24 hours: pid \d+ \(claude\) writes there, and the box never stops it/);
    assert.doesNotMatch(G.read('alerts'), /stopped/i);
    // backed off: the next runs do nothing, and never take the next entry
    assert.equal(G.run().status, 0);
    assert.equal(G.run().status, 0);
    assert.ok(fs.existsSync(path.join(G.t, 'small', 'f')), 'never down the list');
    assert.deepEqual(G.moved(), []);
    assert.equal(G.read('alerts').trim().split('\n').length, 1, 'one alert, at most hourly after');
  } finally { G.done(); }
});

test("the /tmp guard: a claude session's tool shell that writes is stopped, the session never", async () => {
  const G = guardBox();
  try {
    const big = G.entry('build', 3);
    const pidFile = path.join(G.home, 'tool-pid');
    const claude = G.start(path.join(G.bin, 'claude'), `bash -c 'echo $$ > "${pidFile}"; exec 3>>"${big}/f"; while :; do sleep 1; done' &\nwhile :; do sleep 1; done`);
    assert.ok(await until(() => { const p = Number(G.read('tool-pid')); return p > 0 && G.holding(p, big); }));
    const tool = Number(G.read('tool-pid'));
    assert.equal(G.run().status, 0);
    assert.ok(await until(() => !G.alive(tool), 5000), 'the tool shell is stopped');
    assert.ok(G.alive(claude.pid), 'the session is not');
    assert.ok(!fs.existsSync(big));
    assert.equal(G.moved().length, 1);
    assert.match(G.read('alerts'), new RegExp(`I stopped what wrote \\S+build \\(repo unknown, pids ${tool}( \\d+)*\\)`));
  } finally { G.done(); }
});

test('the /tmp guard: no entry holds half of /tmp, or the biggest holds a live socket: nothing moved; a long name is fine', async () => {
  const G = guardBox();
  try {
    for (const n of ['a', 'b', 'c']) G.entry(n, 2);
    assert.equal(G.run().status, 0);
    assert.match(G.read('.box/tmpguard.log'), /left \S+ \(\d+ MB\) for now: no single entry holds half of \/tmp/);
    assert.equal(G.run().status, 0);
    for (const n of ['a', 'b', 'c']) assert.ok(fs.existsSync(path.join(G.t, n, 'f')), `${n} untouched`);
    assert.deepEqual(G.moved(), []);
    assert.equal(G.read('alerts').trim().split('\n').length, 1, 'one alert an hour for the box');
    // a passing state marks no entry: once one grows to half of /tmp, it is acted on at once
    fs.writeFileSync(path.join(G.t, 'b', 'g'), Buffer.alloc(6 * 1048576, 1));
    assert.equal(G.run().status, 0);
    assert.ok(!fs.existsSync(path.join(G.t, 'b')), 'the entry that filled /tmp is moved, not muted');
    assert.equal(G.moved().length, 1);
  } finally { G.done(); }
  const S = guardBox();
  const srv = net.createServer();
  try {
    const big = S.entry('x'.repeat(240), 3);
    // a socket path is at most 108 bytes: made from inside the folder
    const cwd = process.cwd();
    process.chdir(big);
    try { await new Promise((r, j) => { srv.once('error', j); srv.listen('s', r); }); } finally { process.chdir(cwd); }
    assert.ok(fs.statSync(path.join(big, 's')).isSocket());
    const r = S.run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(S.read('.box/tmpguard.log'), /alone for 24 hours: it holds a live socket/);
    assert.ok(fs.existsSync(path.join(big, 's')), 'the socket is where it was');
    assert.equal(fs.readdirSync(path.join(S.home, '.box', 'tmpguard-backoff')).filter((f) => /^\d+$/.test(f)).length, 1, 'a marker by checksum, whatever the name\'s length');
  } finally { srv.close(); S.done(); }
});

test('the /tmp guard: a read-only folder is moved whole; a failed copy, read-only too, leaves /tmp as it was and no partial copy, and backs off', async () => {
  const G = guardBox();
  try {
    // a module cache: 0555 folders, 0444 files
    const ro = G.entry('gomod', 3);
    fs.chmodSync(path.join(ro, 'f'), 0o444);
    fs.chmodSync(ro, 0o555);
    const r = G.run();
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(ro), 'removed from /tmp');
    assert.deepEqual(fs.readdirSync(G.t), [], 'no quarantine left');
    assert.equal(G.moved().length, 1);
    assert.ok(fs.existsSync(path.join(G.home, 'tmp', G.moved()[0], 'gomod', 'f')), 'the whole copy');
  } finally { G.done(); }
  const F = guardBox();
  try {
    const big = F.entry('cache', 3);
    const reader = F.start(path.join(F.bin, 'reader'), `exec 3<"${big}/f"\ncd "${F.home}"\nwhile :; do sleep 1; done`);
    assert.ok(await until(() => { try { return fs.readlinkSync(`/proc/${reader.pid}/cwd`) === F.home; } catch { return false; } }));
    assert.equal(F.run({ DEVTEAM_TMP_GUARD_MB: '100' }).status, 0);
    assert.equal(F.read('.box/tmpguard.log'), '', 'under its mark: nothing, whoever runs it');
    // a file it can't read, in a read-only folder: the copy fails, and cp leaves its copy read-only
    const locked = path.join(big, 'locked');
    fs.writeFileSync(locked, 'x');
    fs.chmodSync(locked, 0);
    fs.chmodSync(big, 0o555);
    assert.equal(F.run().status, 0);
    assert.ok(F.alive(reader.pid), 'a reader is not a writer');
    assert.ok(fs.existsSync(path.join(big, 'f')), 'put back where it was');
    assert.deepEqual(fs.readdirSync(F.t), ['cache'], 'no quarantine left');
    assert.deepEqual(F.moved().flatMap((d) => fs.readdirSync(path.join(F.home, 'tmp', d))), [], 'the partial copy is removed');
    assert.match(F.read('.box/tmpguard.log'), /the copy to \S+ failed, so nothing was removed/);
    // backed off: a second run doesn't copy it again
    fs.chmodSync(big, 0o755);
    fs.chmodSync(locked, 0o644);
    const before = F.read('.box/tmpguard.log');
    assert.equal(F.run().status, 0);
    assert.equal(F.read('.box/tmpguard.log'), before, 'nothing done');
    assert.ok(fs.existsSync(path.join(big, 'f')));
  } finally { F.done(); }
});

test('the /tmp guard: a name with a newline is never taken for the name before it', async () => {
  const G = guardBox();
  try {
    const odd = G.entry('foo\nbar', 3);
    const foo = G.entry('foo', 1);
    const w = G.start(path.join(G.bin, 'writer'), `cd "${foo}"\nexec 3>>"${foo}/f"\nwhile :; do sleep 1; done`);
    assert.ok(await until(() => G.holding(w.pid, foo)));
    const r = G.run();
    assert.equal(r.status, 0, r.stderr);
    assert.ok(G.alive(w.pid), 'nothing writing foo is stopped');
    assert.ok(fs.existsSync(path.join(foo, 'f')) && fs.existsSync(path.join(odd, 'f')), 'neither moved');
    assert.deepEqual(G.moved(), []);
    assert.match(G.read('.box/tmpguard.log'), /alone for 24 hours: its name has control characters/);
  } finally { G.done(); }
});

test('the /tmp guard: a write during the copy puts the folder back and keeps the copy', () => {
  const G = guardBox();
  try {
    const big = G.entry('busy', 3);
    // a writer the scan can't see, standing in as a cp that something writes beside: a file in the
    // source changes after the copy began
    fs.writeFileSync(path.join(G.bin, 'cp'), '#!/bin/sh\n/bin/cp "$@"; rc=$?\nsleep 0.1\necho late >> "$2/f"\nexit $rc\n', { mode: 0o755 });
    const r = G.run();
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(big, 'f')), 'put back where it was');
    assert.match(cliRead(fs.readFileSync, fs, path.join(big, 'f'), 'utf8').slice(-5), /late\n$/, 'with the late write');
    assert.deepEqual(fs.readdirSync(G.t), ['busy'], 'no quarantine left');
    assert.equal(G.moved().length, 1);
    assert.ok(fs.existsSync(path.join(G.home, 'tmp', G.moved()[0], 'busy', 'f')), 'the copy is kept');
    assert.match(G.read('.box/tmpguard.log'), /alone for 24 hours: something still writes there \(files changed during the copy\); the copy is kept in /);
  } finally { G.done(); }
});

test('the scripts the image adds are plain POSIX sh, and the boot keeps what the guard moved', () => {
  for (const s of ['box-healthwatch', 'box-tmpguard', 'box-events']) assert.match(script(s), /^#!\/bin\/sh\n/);
  assert.match(df, /find "\$HOME\/tmp" -mindepth 1 -maxdepth 1 ! -name 'tmpguard-\*' -mtime \+1 -exec rm -rf \{\} \+/);
  assert.equal(fns.spanWords(3 * 3600000 + 12 * 60000), '3h 12m');
});
