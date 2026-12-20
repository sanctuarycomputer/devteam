// devteam.mjs browser (kit-64): the supervisor's own Chrome, one private profile per project. Each
// check is the spec's (docs/devteam/project/tickets/kit-64-browser-command/spec.md, home), named by
// its id. The CLI runs async, never through a blocking call: the fixture site and the test's own
// server live in this process and must keep answering Chrome.
// This file: the refusals and the daemon (T2); browser.page.test.mjs the mask, open and snapshot (T4);
// browser.verbs.test.mjs the verbs (T5) and J2 (kit-1207). Their setup is test/lib/kit-1207-browser.mjs,
// whose after hook here first runs J2's sweep over this file's verbs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { canDrive, chromePath } from './lib/chrome.mjs';
import { until, tmuxShim } from './lib/kit.mjs';
import { validate } from './fixtures/browser/check.mjs';
import { tmp, newHome, site, project, cli, warmSockets, e, a, setup, alive, devWindows, readState, statusJson, browserFile } from './lib/kit-1207-browser.mjs';
import { cliRead } from './lib/cli-source.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
browserFile({ sweep: true });

const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{12}$/;

test('E1 a worker is refused', opts, async () => {
  for (const r of ['worker', 'planner']) {
    for (const verb of [['start'], ['open', `${site.origin}/`], ['snapshot']]) {
      const res = await cli(e, verb, { DEVTEAM_ROLE: r });
      assert.equal(res.status, 1, `${r} ${verb[0]}: ${res.err}`);
      assert.match(res.err, /workers ask the supervisor/, `${r} ${verb[0]}`);
      assert.equal(fs.existsSync(e.state), false, `${r} ${verb[0]}: no state.json`);
    }
  }
  // a worker shell that lost its role: no DEVTEAM_ROLE, but a ticket's writer
  const res = await cli(e, ['start'], { DEVTEAM_ROLE: undefined, DEVTEAM_TICKET: 'kit-1-x' });
  assert.equal(res.status, 1, res.err);
  assert.match(res.err, /workers ask the supervisor/);
  assert.equal(fs.existsSync(e.state), false);
});

test('E2 Node before 22 is refused', opts, async () => {
  const res = await cli(e, ['start'], { DEVTEAM_TEST_BROWSER_NODE: '20' });
  assert.equal(res.status, 1, res.err);
  assert.match(res.err, /Node 22/);
  // the hook is read only under DEVTEAM_TEST
  const off = await cli(e, ['profiles'], { DEVTEAM_TEST: undefined, DEVTEAM_TEST_BROWSER_NODE: '20' });
  assert.equal(off.status, 0, off.err);
});

test('E3 no Chrome names CHROME_PATH', opts, async () => {
  const bad = path.join(tmp, 'no-chrome');
  const one = await cli(e, ['start'], { CHROME_PATH: bad });
  assert.equal(one.status, 1, one.err);
  assert.match(one.err, /CHROME_PATH/);
  assert.ok(one.err.includes(bad), `names the CHROME_PATH it was given: ${one.err}`);
  const two = await cli(e, ['start'], { CHROME_PATH: undefined, PATH: `${path.dirname(process.execPath)}${path.delimiter}${tmuxShim}` });
  assert.equal(two.status, 1, two.err);
  assert.match(two.err, /CHROME_PATH/);
  assert.match(two.err, /chromium/);
  assert.equal(fs.existsSync(e.state), false);
});

test('D5 profiles lists both and marks a gone root (planted)', opts, async () => {
  const base = path.join(e.home, '.devteam', 'browser');
  const other = path.join(base, 'old-site-0a1b2c3d4e5f');
  fs.mkdirSync(e.profile, { recursive: true });
  fs.writeFileSync(path.join(e.profile, 'root.json'), JSON.stringify({ root: fs.realpathSync(e.old) }));
  fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(other, 'root.json'), JSON.stringify({ root: path.join(tmp, 'gone') }));
  fs.mkdirSync(path.join(base, 'Not-A-Key'), { recursive: true }); // not listed
  try {
    const res = await cli(e, ['profiles']);
    assert.equal(res.status, 0, res.err);
    const p = JSON.parse(res.out);
    assert.deepEqual(validate('profiles', p), []);
    assert.deepEqual(p.profiles.map((x) => x.key).sort(), [e.key, 'old-site-0a1b2c3d4e5f'].sort());
    const mine = p.profiles.find((x) => x.key === e.key), theirs = p.profiles.find((x) => x.key !== e.key);
    assert.ok(KEY.test(e.key), e.key);
    assert.deepEqual(mine, { key: e.key, root: fs.realpathSync(e.old), root_gone: false, current: true });
    assert.deepEqual(theirs, { key: 'old-site-0a1b2c3d4e5f', root: path.join(tmp, 'gone'), root_gone: true, current: false });
  } finally {
    fs.rmSync(other, { recursive: true, force: true });
    fs.rmSync(path.join(base, 'Not-A-Key'), { recursive: true, force: true });
  }
});

test('Review Focus 1: forget --profile builds no path from a bad key', opts, async () => {
  const sibling = path.join(e.home, '.devteam', 'evil-000000000000');
  fs.mkdirSync(sibling, { recursive: true });
  fs.writeFileSync(path.join(sibling, 'keep'), 'x');
  const res = await cli(e, ['forget', '--profile', '../evil-000000000000']);
  assert.equal(res.status, 1, res.err);
  assert.match(res.err, /isn't a profile key/);
  assert.ok(fs.existsSync(path.join(sibling, 'keep')), 'the sibling folder survives');
});

test('forget --profile removes another profile, refusing while a process carries it', opts, async () => {
  const key = 'gone-site-00aa11bb22cc';
  const dir = path.join(e.home, '.devteam', 'browser', key);
  fs.mkdirSync(path.join(dir, 'Default'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'root.json'), JSON.stringify({ root: path.join(tmp, 'gone') }));
  // a key that matches but has no folder
  const none = await cli(e, ['forget', '--profile', 'nothing-here-000000000000']);
  assert.equal(none.status, 1, none.err);
  // a process carrying the profile holds it
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', `--user-data-dir=${dir}`], { stdio: 'ignore' });
  try {
    await until(() => fs.existsSync(`/proc/${holder.pid}/cmdline`) && cliRead(fs.readFileSync, fs, `/proc/${holder.pid}/cmdline`, 'utf8').includes(dir), 'the holder');
    const held = await cli(e, ['forget', '--profile', key]);
    assert.equal(held.status, 1, held.err);
    assert.match(held.err, new RegExp(String(holder.pid)));
    assert.ok(fs.existsSync(path.join(dir, 'root.json')), 'kept while held');
  } finally { holder.kill('SIGKILL'); }
  await new Promise((r) => (holder.exitCode !== null || holder.signalCode !== null ? r() : holder.once('exit', r)));
  const res = await cli(e, ['forget', '--profile', key]);
  assert.equal(res.status, 0, res.err);
  assert.equal(res.out, `forgot profile ${key}: every site in it is signed out`);
  assert.equal(fs.existsSync(dir), false);
});

test('S4a a process of another uid doesn\'t hold a profile', opts, async () => {
  const key = 'other-uid-00aa11bb22cc';
  const dir = path.join(e.home, '.devteam', 'browser', key);
  fs.mkdirSync(path.join(dir, 'Default'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'root.json'), JSON.stringify({ root: path.join(tmp, 'gone') }));
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', `--user-data-dir=${dir}`], { stdio: 'ignore' });
  try {
    await until(() => fs.existsSync(`/proc/${holder.pid}/cmdline`) && cliRead(fs.readFileSync, fs, `/proc/${holder.pid}/cmdline`, 'utf8').includes(dir), 'the holder');
    const res = await cli(e, ['forget', '--profile', key], { DEVTEAM_TEST_BROWSER_UID: String(process.getuid() + 1) });
    assert.equal(res.status, 0, res.err);
    assert.equal(fs.existsSync(dir), false, 'the folder is gone');
  } finally {
    holder.kill('SIGKILL');
    fs.rmSync(dir, { recursive: true, force: true });
  }
  await new Promise((r) => (holder.exitCode !== null || holder.signalCode !== null ? r() : holder.once('exit', r)));
});

test('unknown verbs print the usage line', opts, async () => {
  for (const args of [[], ['frobnicate']]) {
    const res = await cli(e, args);
    assert.equal(res.status, 1, res.err);
    assert.match(res.err, /browser start/);
  }
  const serve = await cli(e, ['serve']);
  assert.equal(serve.status, 1);
  assert.match(serve.err, /internal/);
});

// ----- the daemon, start, stop, status (T2) -----

const ppid = (pid) => { try { const st = cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8'); return Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]); } catch { return 0; } };
const previewRec = (P, name) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(P.old, 'docs', 'devteam', 'run', 'previews', `${name}.json`), 'utf8'));
const cmdline = (pid) => cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
// Starts run one at a time across the file: T3's two chains run at once, and two projects' daemons
// starting together can pick the same free view port before either binds it. ms is the start's own.
let starting = Promise.resolve();
function startCli(P, extra) {
  const run = starting.then(async () => { const t0 = Date.now(); const r = await cli(P, ['start'], extra); return { ...r, ms: Date.now() - t0 }; });
  starting = run.catch(() => {});
  return run;
}
async function started(P, extra) {
  const r = await startCli(P, extra);
  assert.equal(r.status, 0, `start: ${r.err || r.out}`);
  assert.match(r.out, /browser running \(preview [a-z]+-[a-z]+(-\d+)?, profile /);
  return r;
}
// B1 starts a; B2, S2, Review Focus 2 and E4 read the browser it left running. Each calls liveA first,
// which starts a when it isn't running (B1's start failed), so one failed start is one red test, never
// four more reading a state.json that isn't there (kit-347). It tries that once per file: after a failed
// try, each later call fails at once with that try's error, so a runner still too slow for a start
// costs one more start, not four, inside the file's watchdog.
let liveAFailed = null;
async function liveA() {
  let s = null;
  try { s = readState(a); } catch {}
  if (s && alive(s.daemon_pid) && alive(s.chrome_pid)) return;
  if (liveAFailed) throw liveAFailed;
  try { await started(a); } catch (err) { liveAFailed = err; throw err; }
}
async function stopped(P) {
  const before = fs.existsSync(P.state) ? readState(P) : null;
  const r = await cli(P, ['stop']);
  assert.equal(r.status, 0, r.err);
  if (before) await until(() => !alive(before.chrome_pid) && !alive(before.daemon_pid), 'the stopped browser gone');
}
// A POST to the daemon's control port with the headers given: the status code.
function controlPost(port, headers, body = JSON.stringify({ verb: 'status', args: {} }), { method = 'POST', route = '/' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: route, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...headers } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end(body);
  });
}

// kit-1023: each warm-up Chrome is SIGKILLed, so its temp folders must be in its profile and go with it, never
// loose in the temp folder. (A warm-up with no launch that answered is B1's to report.)
test('W1 the warm-up\'s Chromes keep their temp folders in their profiles, removed with them', opts, async () => {
  await setup;
  assert.deepEqual(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('org.chromium.')), [], 'the killed warm-up Chromes left nothing loose in the temp folder');
  for (const { profile, sock } of warmSockets) {
    assert.ok(sock.startsWith(path.join(profile, 't') + path.sep), `the warm-up Chrome's temp folder is t/ in its profile (${profile}/t), not ${path.dirname(sock)}`);
    assert.equal(fs.existsSync(profile), false, `the warm-up profile ${profile} is removed with its Chrome`);
  }
});

test('B1 Chrome runs in the preview window; D1 the profile folder; status while running', opts, async () => {
  await started(a);
  const st = fs.statSync(a.state);
  assert.equal(st.mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(a.state)).mode & 0o777, 0o700);
  const s = readState(a);
  assert.deepEqual(validate('state', s), []);
  const rec = previewRec(a, s.preview);
  assert.equal(rec.label, 'browser');
  const w = devWindows(a).find((x) => x.name === `dev~${s.preview}`);
  assert.ok(w, `a dev~${s.preview} window: ${JSON.stringify(devWindows(a))}`);
  let p = s.chrome_pid;
  for (let i = 0; i < 20 && p > 1 && p !== w.pid; i++) p = ppid(p);
  assert.equal(p, w.pid, 'Chrome descends from the pane');
  // D1
  assert.equal(fs.statSync(a.profile).mode & 0o777, 0o700);
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(a.profile, 'root.json'), 'utf8')).root, fs.realpathSync(a.old));
  const sj = await statusJson(a);
  assert.equal(sj.running, true);
  assert.equal(sj.held, null);
  assert.equal(sj.tabs, 1);
  assert.equal(sj.url, 'about:blank');
  assert.equal(sj.instance, a.key);
  assert.equal(sj.preview, s.preview);
  const plain = await cli(a, ['status']);
  assert.equal(plain.status, 0, plain.err);
  assert.match(plain.out, /running/);
});

test('B2 Chrome\'s flags', opts, async () => {
  await liveA();
  const s = readState(a);
  const args = cmdline(s.chrome_pid);
  for (const f of [`--proxy-server=127.0.0.1:${s.guard_port}`, '--proxy-bypass-list=<-loopback>', '--webrtc-ip-handling-policy=disable_non_proxied_udp', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-features=WebRtcHideLocalIpsWithMdns,MediaRouter', '--disable-quic', `--user-data-dir=${a.profile}`]) assert.ok(args.includes(f), `${f} in ${args.join(' ')}`);
  // kit-913: every wall of the kit's one list, read from its source, and its features in the one --disable-features
  const src = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8');
  const line = (decl) => src.slice(src.indexOf(`\n${decl}`) + 1, src.indexOf('\n', src.indexOf(`\n${decl}`) + 1));
  const walls = new Function(`${line('const CHROME_WALL_FLAGS =')}\n${line('const CHROME_WALL_FEATURES =')}\nreturn { flags: CHROME_WALL_FLAGS, features: CHROME_WALL_FEATURES };`)();
  for (const f of walls.flags) assert.ok(args.includes(f), `the wall ${f} in ${args.join(' ')}`);
  assert.deepEqual(args.filter((x) => x.startsWith('--disable-features=')).map((x) => x.slice(19).split(',')).map((l) => walls.features.filter((f) => !l.includes(f))), [[]], `every wall feature in one --disable-features: ${args.join(' ')}`);
  // no later flag undoes a wall (Chrome keeps a switch's last value)
  for (const f of walls.flags) { const sw = f.split('=')[0]; assert.deepEqual(args.filter((x) => x === sw || x.startsWith(`${sw}=`)), [f], `${sw} once, as the wall: ${args.join(' ')}`); }
  assert.ok(!args.includes('--enable-quic') && !args.filter((x) => x.startsWith('--enable-features=')).flatMap((x) => x.slice(18).split(',')).some((f) => walls.features.includes(f)), `nothing turns a wall back on: ${args.join(' ')}`);
  const ua = args.find((x) => x.startsWith('--user-agent='));
  assert.ok(ua && ua.includes('Chrome/') && !ua.includes('Headless'), ua);
  assert.ok(!args.some((x) => x.startsWith('--remote-allow-origins')));
  // S2 (kit-316): DevTools over a pipe, never a port
  assert.ok(args.includes('--remote-debugging-pipe'), `--remote-debugging-pipe in ${args.join(' ')}`);
  assert.ok(!args.some((x) => x.startsWith('--remote-debugging-port') || x.startsWith('--remote-debugging-address')), 'no DevTools port or address flag');
});

// The pids of Chrome's process group: every /proc/<n> whose stat pgid is Chrome's pid.
function groupOf(leader) {
  const pids = [];
  for (const d of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    try { const st = cliRead(fs.readFileSync, fs, `/proc/${d}/stat`, 'utf8'); if (Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[2]) === leader) pids.push(Number(d)); } catch {}
  }
  return pids;
}
// The socket inodes of pid's open fds (what can't be read is skipped): fd -> inode.
function socketsOf(pid) {
  const out = new Map();
  let fds = [];
  try { fds = fs.readdirSync(`/proc/${pid}/fd`); } catch { return out; }
  for (const fd of fds) {
    let l; try { l = fs.readlinkSync(`/proc/${pid}/fd/${fd}`); } catch { continue; }
    const m = /^socket:\[(\d+)\]$/.exec(l);
    if (m) out.set(fd, m[1]);
  }
  return out;
}
const procNet = (f) => { try { return cliRead(fs.readFileSync, fs, `/proc/net/${f}`, 'utf8').split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c.length > 1); } catch { return []; } };

test('S2 no DevTools port', opts, async () => {
  await liveA();
  const s = readState(a);
  // P2: nothing in Chrome's group listens on TCP, on any address
  const group = groupOf(s.chrome_pid);
  assert.ok(group.includes(s.chrome_pid), "Chrome leads its group");
  const inodes = new Set(group.flatMap((pid) => [...socketsOf(pid).values()]));
  for (const f of ['tcp', 'tcp6']) {
    const listening = procNet(f).filter((c) => c[3] === '0A' && inodes.has(c[9]));
    assert.deepEqual(listening.map((c) => c[1]), [], `a listening ${f} socket in Chrome's group`);
  }
  // Chrome's DevTools ends, fds 3 and 4: unnamed sockets, held by nothing outside its group
  const chromeFds = socketsOf(s.chrome_pid);
  const ends = ['3', '4'].map((fd) => { assert.ok(chromeFds.has(fd), `Chrome's fd ${fd} is a socket`); return chromeFds.get(fd); });
  const named = procNet('unix').filter((c) => ends.includes(c[6]) && c[7]);
  assert.deepEqual(named.map((c) => c[7]), [], 'a DevTools end is a named socket');
  const inGroup = new Set(group);
  const holders = [];
  for (const d of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    const pid = Number(d);
    if (inGroup.has(pid)) continue;
    for (const ino of socketsOf(pid).values()) if (ends.includes(ino)) holders.push(pid);
  }
  assert.deepEqual(holders, [], "a pid outside Chrome's group holds a DevTools end");
  assert.equal(fs.existsSync(path.join(a.profile, 'DevToolsActivePort')), false, 'no DevToolsActivePort in the profile');
  // P3
  const st = readState(a);
  assert.equal('cdp_port' in st, false, 'state.json has no cdp_port');
  assert.deepEqual(validate('state', st), []);
});

// The UDP sockets bound to 5353 (mDNS) that Chrome's group holds.
function mdnsSockets(leader) {
  const held = new Set(groupOf(leader).flatMap((pid) => [...socketsOf(pid).values()]));
  // its own connections to the guard, held by its network process, not its leader
  assert.ok(['tcp', 'tcp6'].flatMap(procNet).some((c) => held.has(c[9])), "the sockets of Chrome's network process can be read");
  return ['udp', 'udp6'].flatMap(procNet).filter((c) => c[1].endsWith(':14E9') && held.has(c[9])).length;
}
// kit-805: what a page's WebRTC sends round the guard, by this machine's Chrome and the daemon's own
// flags. Only STUN counts (its magic cookie): a port scanner on the machine can reach a new listener.
// The names a page makes up are read from Chrome's net log: a look-up is a job or task there.
test('kit-805 a page\'s WebRTC sends nothing round the guard', opts, async () => {
  const COOKIE = Buffer.from([0x21, 0x12, 0xa4, 0x42]);
  const out = { udp: 0, tcp: 0 };
  const udp = dgram.createSocket('udp4'), tcp = net.createServer((c) => { c.on('error', () => {}); c.on('data', (b) => { if (b.includes(COOKIE)) out.tcp++; }); });
  udp.on('message', (b) => { if (b.includes(COOKIE)) out.udp++; });
  await new Promise((r) => udp.bind(0, '127.0.0.1', r));
  await new Promise((r) => tcp.listen(0, '127.0.0.1', r));
  const up = udp.address().port, tp = tcp.address().port;
  let done = null;
  // the page offers to a peer of its own, then adds candidates of the test's; it reports 3 s later, its
  // packets and look-ups long sent (the first go within a second)
  const page = `<!doctype html><title>RTC</title><script>(async () => {
    const turn = (urls) => ({ urls, username: 'u', credential: 'c' });
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${up}' }, { urls: 'stun:rtc-stun.invalid:3478' }, turn('turn:127.0.0.1:${up}'), turn('turn:rtc-turn.invalid:3478'), turn('turn:127.0.0.1:${tp}?transport=tcp'), turn('turn:rtc-turntcp.invalid:3478?transport=tcp'), turn('turns:rtc-turntls.invalid'), turn('turn:rtc-turn.local:3478?transport=tcp')] });
    pc.createDataChannel('x');
    await pc.setLocalDescription(await pc.createOffer());
    const peer = new RTCPeerConnection();
    await peer.setRemoteDescription(pc.localDescription);
    await peer.setLocalDescription(await peer.createAnswer());
    await pc.setRemoteDescription(peer.localDescription);
    let added = 0;
    for (const c of ['udp 2122260223 127.0.0.1 ${up} typ host', 'tcp 2122260222 127.0.0.1 ${tp} typ host tcptype passive', 'udp 2122260221 rtc-ice.local 9 typ host', 'udp 2122260220 rtc-ice.invalid 9 typ host']) { await pc.addIceCandidate({ candidate: 'candidate:1 1 ' + c, sdpMid: '0' }); added++; }
    await new Promise((r) => setTimeout(r, 3000));
    const shown = [...(await pc.getStats()).values()].filter((x) => x.type === 'local-candidate' && x.address && x.address !== '0.0.0.0' && x.address !== '::').map((x) => x.address);
    fetch('/done?' + added + ' ' + pc.localDescription.sdp.split('\\n').filter((l) => l.startsWith('a=candidate')).length + ' ' + shown);
  })().catch((e) => fetch('/done?' + e));</script>`;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/done') done = decodeURIComponent(u.search.slice(1));
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(u.pathname === '/blank' ? 'blank' : page);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const netLog = path.join(tmp, 'rtc-net.json'), wrap = path.join(tmp, 'rtc-chrome.sh');
  fs.writeFileSync(wrap, `#!/bin/sh\nexec '${chromePath}' "$@" '--log-net-log=${netLog}'\n`, { mode: 0o755 });
  const P = project('brw-rtc', newHome());
  const env = { CHROME_PATH: wrap, DEVTEAM_TEST_BROWSER_ALLOW: String(server.address().port) };
  try {
    await started(P, env);
    // a name still goes to the guard, which answers for it: Chrome needs no look-up of its own
    const named = await cli(P, ['open', `http://localhost:${server.address().port}/`], env);
    assert.match(named.out + named.err, /the browser's guard refused localhost:\d+: .*own name/);
    const o = await cli(P, ['open', `http://127.0.0.1:${server.address().port}/`], env);
    assert.equal(o.status, 0, o.err || o.out);
    await until(() => done !== null, 'the page is done with WebRTC');
    const [added, candidates, shown = ''] = done.split(' '); // a URL drops a space at its end
    assert.equal(added, '4', `the page offered, and added its four candidates: ${done}`);
    Object.assign(out, { candidates: Number(candidates), shown }); // the offer's, and the addresses the page was shown
    const pid = readState(P).chrome_pid;
    out.mdns = fs.existsSync('/proc/net/udp') ? mdnsSockets(pid) : 0;
    // the page gone, Chrome ends at once
    assert.equal((await cli(P, ['open', `http://127.0.0.1:${server.address().port}/blank`], env)).status, 0);
    assert.equal((await cli(P, ['stop'], env)).status, 0);
    await until(() => !alive(pid), 'Chrome gone, its net log written');
    const text = cliRead(fs.readFileSync, fs, netLog, 'utf8');
    let log; // one event a line; a Chrome that was killed leaves the list open, its last line cut
    try { log = JSON.parse(text); } catch { log = JSON.parse(`${text.slice(0, text.lastIndexOf('\n')).replace(/,$/, '')}]}`); }
    const jobs = new Set(Object.entries(log.constants.logEventTypes).filter(([k]) => /HOST_RESOLVER.*(JOB|TASK)|DNS_TRANSACTION/.test(k)).map(([, v]) => v));
    assert.ok(jobs.size, 'the net log names look-ups');
    assert.ok(JSON.stringify(log.events).includes('rtc-turntcp.invalid'), 'the net log saw the page try a name');
    out.names = [...new Set(log.events.filter((x) => jobs.has(x.type)).flatMap((x) => JSON.stringify(x.params ?? {}).match(/rtc-[a-z]+\.invalid/g) ?? []))];
    assert.deepEqual(out, { udp: 0, tcp: 0, candidates: 0, shown: '', mdns: 0, names: [] });
  } finally {
    await cli(P, ['stop'], env);
    udp.close();
    tcp.close();
    server.closeAllConnections();
    server.close();
  }
});

test('Review Focus 2: the control port answers only its own client', opts, async () => {
  await liveA();
  const s = readState(a);
  assert.equal(await controlPost(s.control_port, { host: `127.0.0.1:${s.control_port}`, 'x-devteam-browser': '0'.repeat(64) }), 403);
  assert.equal(await controlPost(s.control_port, { host: 'evil.example', 'x-devteam-browser': s.control_secret }), 403);
  // T2-5: the right secret and Host, but not JSON, or not POST /, gets 403 too
  const right = { host: `127.0.0.1:${s.control_port}`, 'x-devteam-browser': s.control_secret };
  assert.equal(await controlPost(s.control_port, { ...right, 'content-type': 'text/plain' }), 403, 'text/plain');
  assert.equal(await controlPost(s.control_port, right, '', { method: 'GET' }), 403, 'GET /');
  assert.equal(await controlPost(s.control_port, right, undefined, { route: '/x' }), 403, 'POST /x');
  assert.equal(await controlPost(s.control_port, { host: `127.0.0.1:${s.control_port}`, 'x-devteam-browser': s.control_secret }), 200, 'the control: the right request answers');
  const sj = await statusJson(a);
  assert.equal(sj.running, true);
  assert.equal(sj.tabs, 1);
});

test('E4 refuses only a cold start: a live browser keeps answering over the ceiling', opts, async () => {
  const mem = path.join(tmp, 'meminfo-full');
  fs.writeFileSync(mem, 'MemTotal: 1000000 kB\nMemAvailable: 50000 kB\n');
  const full = { DEVTEAM_MEMINFO: mem, DEVTEAM_CGROUP: path.join(tmp, 'no-cgroup') };
  await liveA();
  const before = readState(a);
  const r = await cli(a, ['start'], full);
  assert.equal(r.status, 0, r.err);
  assert.equal(readState(a).daemon_pid, before.daemon_pid);
});

test('E6 run/browser is known to fleet status', opts, async () => {
  assert.ok(fs.existsSync(path.dirname(a.state)));
  const loose = () => {
    const r = a.run(a.old, ['fleet', 'status', '--json', '--no-fetch'], { HOME: a.home, DEVTEAM_ROLE: 'supervisor' });
    assert.equal(r.status, 0, r.err);
    return JSON.parse(r.out).blockers.filter((b) => b.includes("files in run/ the kit didn't make")).join('\n');
  };
  assert.doesNotMatch(loose(), /browser/);
  const stray = path.join(a.old, 'docs', 'devteam', 'run', 'stray');
  fs.writeFileSync(stray, 'x');
  try { assert.match(loose(), /stray/); } finally { fs.rmSync(stray, { force: true }); }
});

test('E4 over the memory ceiling', opts, async () => {
  const mem = path.join(tmp, 'meminfo-full');
  fs.writeFileSync(mem, 'MemTotal: 1000000 kB\nMemAvailable: 50000 kB\n');
  const r = await cli(e, ['start'], { DEVTEAM_MEMINFO: mem, DEVTEAM_CGROUP: path.join(tmp, 'no-cgroup') });
  assert.equal(r.status, 1, r.out);
  assert.match(r.err, /ceiling/);
  assert.deepEqual(devWindows(e), []);
  assert.equal(fs.existsSync(e.state), false);
});

test('D4 a copied checkout is refused', opts, async () => {
  const rj = path.join(e.profile, 'root.json');
  fs.mkdirSync(e.profile, { recursive: true });
  const had = fs.existsSync(rj) ? cliRead(fs.readFileSync, fs, rj) : null;
  try {
    fs.writeFileSync(rj, '{"root":"/elsewhere/x"}');
    const r = await cli(e, ['start']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.err, /elsewhere\/x/);
    assert.match(r.err, /copied or moved checkout/);
    assert.deepEqual(devWindows(e), []);
    // T1-2: an unparsable root.json refuses the same way, naming the file, and is left as it was
    fs.writeFileSync(rj, '{');
    const bad = await cli(e, ['start']);
    assert.equal(bad.status, 1, bad.out);
    assert.match(bad.err, /copied or moved checkout/);
    assert.ok(bad.err.includes(rj), bad.err);
    assert.equal(cliRead(fs.readFileSync, fs, rj, 'utf8'), '{');
    assert.deepEqual(devWindows(e), []);
  } finally { if (had) fs.writeFileSync(rj, had); else fs.rmSync(rj, { force: true }); }
});

// kit-811: on a box every shell has DEVTEAM_PUBLIC_URL and the gateway's port as PORT, and the daemon's
// window has its own view port as PORT.
const GATEWAY = 'box.example.test';
const onBox = (port, extra = {}) => ({ DEVTEAM_PUBLIC_URL: `https://${GATEWAY}`, PORT: String(port), ...extra });
// A listener on 127.0.0.1 standing in for the gateway: it holds its port, so nothing else binds it.
function gatewayPort() {
  const server = http.createServer((req, res) => res.end('gateway'));
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) })));
}
// A browser preview record of P's supervisor on port, as browserEnsure writes it.
function plantRecord(P, name, port) {
  const dir = path.join(P.old, 'docs', 'devteam', 'run', 'previews');
  fs.mkdirSync(dir, { recursive: true });
  const at = new Date().toISOString();
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ v: 1, name, project: P.name, session: 'supervisor', label: 'browser', port, cwd: P.old, run: { cmd: 'node devteam.mjs browser serve', window: null, env: {} }, at, expires: new Date(Date.now() + 86400000).toISOString() }));
}

test('kit-811 a box: the daemon finds its own record, and its guard refuses the gateway', opts, async () => {
  const P = project('brw-box', newHome());
  const box = onBox(8080);
  try {
    await started(P, box);
    const s = readState(P);
    const env = fs.existsSync('/proc') ? cliRead(fs.readFileSync, fs, `/proc/${s.daemon_pid}/environ`, 'utf8').split('\0') : null;
    if (env) {
      assert.ok(env.includes(`DEVTEAM_PUBLIC_URL=${box.DEVTEAM_PUBLIC_URL}`), 'the daemon has the box\'s address');
      assert.ok(env.includes(`PORT=${s.view_port}`), 'the daemon\'s PORT is its view port');
    }
    assert.equal(previewRec(P, s.preview).port, s.view_port);
    const r = await cli(P, ['open', `http://${GATEWAY}/`], box);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out + r.err, /the browser's guard refused box\.example\.test/);
  } finally { await cli(P, ['stop'], box); }
});

test('kit-811 outside the daemon a record on the gateway\'s port is refused, whatever the flag says', opts, async () => {
  const P = project('brw-own', newHome());
  // 4450 is a port the daemon could have: only not being the daemon refuses it
  plantRecord(P, 'amber-fox', 4450);
  const list = async (port, extra) => { const r = await cli(P, ['list'], onBox(port, extra), P.old, { command: 'preview' }); assert.equal(r.status, 0, r.err); return r.out; };
  assert.match(await list(8080), /amber-fox/, 'the control: the record holds together');
  assert.doesNotMatch(await list(4450), /amber-fox/);
  assert.doesNotMatch(await list(4450, { DEVTEAM_BROWSER_SERVE: '1' }), /amber-fox/, 'the flag alone');
});

test('kit-811 browser serve run by hand on the gateway\'s port finds no record', opts, async () => {
  const P = project('brw-hand', newHome());
  const gw = await gatewayPort();
  try {
    assert.ok(gw.port < 4400 || gw.port > 4499, `${gw.port} is outside the view ports`);
    plantRecord(P, 'amber-fox', gw.port);
    const r = await cli(P, ['serve'], onBox(gw.port, { DEVTEAM_BROWSER_SERVE: '1' }));
    assert.equal(r.status, 1, r.out);
    assert.match(r.err, new RegExp(`no browser preview record on port ${gw.port}\\b`));
    assert.equal(fs.existsSync(P.profile), false, 'no profile made');
  } finally { await gw.close(); }
});

test('T1-5 verbs that talk to a daemon make no profile', opts, async () => {
  const P = project('brw-n', newHome());
  for (const verb of [['status'], ['stop']]) {
    const r = await cli(P, verb);
    assert.equal(r.status, 0, `${verb[0]}: ${r.err}`);
  }
  assert.equal(fs.existsSync(path.join(P.home, '.devteam')), false, 'no ~/.devteam');
});
