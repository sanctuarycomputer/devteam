// The kit's own picture of an artifact note's spot (kit-147), the page's side: the spot, the ring and the
// clip, what the page may reach and what its answer is trusted with. The rest is in
// artifact-note-shots.test.mjs. Real Chrome; this file never skips, and fails its first test without one.
// Run: node --test test/artifact-note-shots-page.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromePath } from './lib/chrome.mjs';
import { HOSTS, MIDDLE, OTHER, SRC, TMP, body, count, cut, each, fake, openers, lit, near, reached, region, ringAt, said, seenFile, sha256, shotKit, tcp, udp } from './fixtures/artifact-shots/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';


// The network checks' captures, taken together: what the hook said of each.
let walls = null;
const wall = (what) => (walls ??= (async () => {
  const k = shotKit();
  reached.length = 0;
  const got = { ended: {} };
  await each([['requests', '1'], ['routes', '1'], ['leave', '1'], ['paths', '1'], ['assets', undefined]], async ([page, noCsp]) => {
    const hook = seenFile();
    const r = await k.readyOn(k.subject({ path: `${page}.html` }), { DEVTEAM_TEST_SHOT_SEEN: hook, DEVTEAM_TEST_SHOT_NO_CSP: noCsp });
    got.ended[page] = { status: r.status, stderr: String(r.stderr ?? '').slice(-300) };
    got[page] = k.seen(hook);
  });
  got.k = k;
  return got;
})()).then((got) => got[what]);


// kit-813: a page's WebRTC under the picture's Chrome, counted as kit-805 counts the browser's. While the
// page holds WebRTC open (its fonts are ready only once it has told), the local-network UDP sockets that
// Chrome's group holds (kit-912: on 5353, mDNS; on 1900, SSDP; or bound or connected to a multicast
// address); what reaches this file's listeners; and what the page was given.
const procNet = (f) => { try { return cliRead(fs.readFileSync, fs, `/proc/net/${f}`, 'utf8').split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c.length > 1); } catch { return []; } };
// /proc/net's hex address, each 32-bit word in host order (little-endian on CI and the box), so a word's
// first byte is its last two digits: IPv4 224-239, IPv6 ff, or IPv4 inside ::ffff:0:0/96
const multicast = (hex) => { const v4 = hex.length === 8 ? hex : /^0{16}FFFF0000/.test(hex) ? hex.slice(24) : null; return v4 ? /^[0-9A-F]{6}E/.test(v4) : /^[0-9A-F]{6}FF/.test(hex); };
// a UDP socket of the local network: on port 1900 (SSDP) or 5353 (mDNS), or with a multicast address at either end
const lanSocket = ([, local, remote]) => ['076C', '14E9'].includes(local.split(':')[1]) || multicast(local.split(':')[0]) || multicast(remote.split(':')[0]);
// the socket inodes of every process whose group is leader's
function groupSockets(leader) {
  const held = new Set();
  for (const d of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    try {
      const st = cliRead(fs.readFileSync, fs, `/proc/${d}/stat`, 'utf8');
      if (Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[2]) !== leader) continue;
      for (const fd of fs.readdirSync(`/proc/${d}/fd`)) { const m = /^socket:\[(\d+)\]$/.exec(fs.readlinkSync(`/proc/${d}/fd/${fd}`)); if (m) held.add(m[1]); }
    } catch {}
  }
  return { lan: ['udp', 'udp6'].flatMap((f) => procNet(f).map((c) => [f, ...c])).filter((c) => held.has(c[10]) && lanSocket(c.slice(1))).map((c) => `${c[0]} ${c[2]} -> ${c[3]}`), tcp: ['tcp', 'tcp6'].flatMap(procNet).filter((c) => held.has(c[9])).length };
}
// Chrome 158 hands a connection's certificate to its network thread as a posted task, which a
// setLocalDescription made soon after can overtake on a busy machine ("Fingerprint provided but no identity
// available", kit-2020). So the peer sets its answer once its transport has its certificate. It asks only after
// createAnswer, when that task is posted: Chrome keeps what the first getStats found. The page tells the step
// it failed at, or was still at after 10 s, inside the picture's own 20 s.
const RTC_PAGE = `<!doctype html><title>RTC</title><button id="buy">Start trial</button><script>
let told;
Object.defineProperty(document, 'fonts', { value: { ready: new Promise((r) => { told = r; }) } });
let at = 'the offer';
Promise.race([(async () => {
  const turn = (urls) => ({ urls, username: 'u', credential: 'c' });
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udp.address().port}' }, { urls: 'stun:rtc-stun.local:3478' }, turn('turn:127.0.0.1:${tcp.address().port}?transport=tcp'), turn('turn:rtc-turn.local:3478?transport=tcp'), turn('turn:rtc-turn.invalid:3478')] });
  pc.createDataChannel('x');
  await pc.setLocalDescription(await pc.createOffer());
  const peer = new RTCPeerConnection();
  at = 'the peer taking the offer';
  await peer.setRemoteDescription(pc.localDescription);
  const answer = await peer.createAnswer();
  at = "the peer's certificate";
  while (![...(await peer.getStats()).values()].some((x) => x.type === 'transport' && x.localCertificateId)) await new Promise((r) => setTimeout(r, 60));
  at = 'the answer';
  await peer.setLocalDescription(answer);
  await pc.setRemoteDescription(peer.localDescription);
  at = 'the candidates';
  let added = 0;
  for (const c of ['udp 2122260223 127.0.0.1 ${udp.address().port} typ host', 'tcp 2122260222 127.0.0.1 ${tcp.address().port} typ host tcptype passive', 'udp 2122260221 rtc-ice.local 9 typ host', 'udp 2122260220 RTC-UP.LOCAL. 9 typ host']) { await pc.addIceCandidate({ candidate: 'candidate:1 1 ' + c, sdpMid: '0' }); added++; }
  await new Promise((r) => setTimeout(r, 2500));
  const shown = [...(await pc.getStats()).values()].filter((x) => x.type === 'local-candidate' && x.address && x.address !== '0.0.0.0' && x.address !== '::').map((x) => x.address);
  fetch('rtc-done-' + added + '-' + pc.localDescription.sdp.split('\\n').filter((l) => l.startsWith('a=candidate')).length + '-' + (shown.join('_') || 'none')).finally(told);
})(), new Promise((_, no) => setTimeout(() => no('not done after 10 s'), 10000))]).catch((e) => fetch('rtc-done-' + encodeURIComponent('at ' + at + ': ' + e)).finally(told));
</script>`;


test('C1c the page file fails with no Chrome', () => {
  assert.ok(chromePath, 'no Chrome: install Chrome or Chromium, or set CHROME_PATH');
});

test('C7a C7b C7c requests go to the capture and the allowed hosts alone', async () => {
  const said = await wall('requests');
  assert.deepEqual(reached, [], 'the other server saw nothing');
  for (const u of [`${OTHER}/fetch`, `${OTHER}/img`, 'https://example.invalid/x', 'https://cdn.jsdelivr.net.evil.example/x']) assert.ok(said.includes(`fail ${u}`), `fail ${u}: ${said.join(' | ')}`);
  for (const u of ['https://cdn.jsdelivr.net/x', 'https://fonts.gstatic.com/x']) assert.ok(said.includes(`continue ${u}`), `continue ${u}`);
  assert.ok(said.some((l) => /^serve \/requests\.html csp=no$/.test(l)), 'the CSP is off, so the wall stands alone');
});

test('C7d one list of hosts, one set of headers', () => {
  const csp = /const artifactCsp = [\s\S]*?\n};/.exec(SRC)[0];
  assert.ok(csp.includes('ARTIFACT_FONT_HOSTS') && !csp.includes('https://fonts.'));
  // kit-1783 (apps@1 Serving): the tree's CLI text also holds the two page-policy builders (servePage's and
  // servePageAsset's), which name the shell's font hosts (kit-1033); they are cut out first, and are two
  const builders = SRC.match(/\/\/ policy builder start\n[\s\S]*?\/\/ policy builder end\n/g) ?? [];
  assert.equal(builders.length, 2, 'the two policy builders');
  const rest = builders.reduce((s, b) => s.replace(b, ''), SRC);
  for (const h of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) assert.equal(count(rest.slice(rest.indexOf('const ARTIFACT_CDNS')), `'${h}'`) , 1, `${h} written once`);
  const allowed = body('shotRequestAllowed');
  assert.ok(allowed.includes('ARTIFACT_CDNS') && allowed.includes('ARTIFACT_FONT_HOSTS'));
  assert.ok(body('shotServe').includes('artifactHeaders('), 'the capture server');
  const route = SRC.slice(SRC.indexOf("rawPath.startsWith('/artifact/')"));
  assert.ok(route.slice(0, route.indexOf('return DASH_NEXT')).includes('artifactHeaders('), 'the dashboard');
});

test('C7e the proxy flags: dead but for the capture and the allowed hosts', async () => {
  const k = shotKit();
  const dies = fake('fake-chrome.sh');
  await k.readyOn(k.subject(), { CHROME_PATH: dies.file });
  assert.ok(dies.launches().length >= 1);
  for (const a of dies.launches()) {
    assert.ok(a.some((x) => /^--proxy-server=http:\/\/127\.0\.0\.1:\d+$/.test(x)), a.join(' '));
    const bypass = a.find((x) => x.startsWith('--proxy-bypass-list=')).slice(20).split(';');
    assert.equal(bypass[0], '<-loopback>');
    assert.match(bypass[1], /^127\.0\.0\.1:\d+$/);
    assert.deepEqual(bypass.slice(2), HOSTS);
    for (const f of ['--webrtc-ip-handling-policy=disable_non_proxied_udp', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']) assert.ok(a.includes(f), f);
    assert.deepEqual(a.join(' ').match(/--host-resolver-rules=(.*?) (?:--|about:)/)?.[1].split(',').map((x) => x.trim()), ['MAP * ~NOTFOUND', 'EXCLUDE 127.0.0.1', ...HOSTS.map((h) => `EXCLUDE ${h}`)], 'no name resolved but the allowed hosts\'');
    assert.ok(!a.some((x) => x === `--proxy-server=http://${bypass[1]}`), 'the dead proxy is not the capture server');
    // kit-813, kit-912: mDNS and Cast discovery off in the one list Chrome keeps
    assert.deepEqual(a.filter((x) => x.startsWith('--disable-features=')), ['--disable-features=IsolateSandboxedIframes,WebRtcHideLocalIpsWithMdns,MediaRouter']);
  }
});

test('C7f no route to another server', async () => {
  const said = await wall('routes');
  const ended = JSON.stringify((await wall('ended')).routes);
  assert.deepEqual(reached, []);
  for (const t of ['ws', 'sw', 'rtc', 'peer', 'shared']) assert.ok(said.includes(`serve /tried-${t} csp=no`), `${t} was tried: ${said.join(' | ')}`);
  assert.ok(said.includes(`fail ${OTHER}/worker`), 'the worker fetched');
  assert.ok(said.includes(`fail ${OTHER}/moved`), `the page tried to move: ${said.join(' | ')}; the capture ended ${ended}`);
});

test('C7f the page stays, and leaves no file', async () => {
  const k = await wall('k');
  const said = await wall('leave');
  assert.ok(said.includes('fail https://unpkg.com/x.html'), said.join(' | '));
  const left = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('left-behind')) left.push(path.join(d, e.name)); if (e.isDirectory()) walk(path.join(d, e.name)); } };
  for (const d of [k.F.home, TMP, k.F.old].filter((x) => fs.existsSync(x))) walk(d);
  assert.deepEqual(left, []);
});

test('C7h nothing outside Chrome is started for a page', async () => {
  const k = shotKit();
  await each(['#move', '#click'].flatMap((hash) => ['1', undefined].map((noCsp) => [hash, noCsp])), async ([hash, noCsp]) => {
    const o = openers();
    const r = await k.readyOn(k.subject({ path: 'stays.html' }), { frame: { w: 1400, h: 860, hash }, PATH: o.path, DEVTEAM_TEST_SHOT_NO_CSP: noCsp });
    assert.equal(o.started(), '', `${hash} csp=${noCsp ? 'off' : 'on'}`);
    assert.equal(r.status, 0, said(r));
    assert.equal(r.line.shot.anchor, 'found');
  });
});

test('the capture serves the artifact\'s plain files and nothing else', async () => {
  assert.deepEqual((await wall('paths')).filter((l) => l.startsWith('serve /got-')), ['serve /got-plain csp=no']);
});

test('C7g every file under the policy, and no hook outside tests', async () => {
  const k = await wall('k');
  const served = (await wall('assets')).filter((l) => l.startsWith('serve '));
  for (const f of ['/assets.html', '/app.js', '/app.css']) assert.ok(served.includes(`serve ${f} csp=yes`), `${f}: ${served.join(' | ')}`);
  assert.deepEqual(served.filter((l) => !l.endsWith(' csp=yes')), []);
  const off = seenFile();
  await k.readyOn(k.subject({ path: 'assets.html' }), { DEVTEAM_TEST: undefined, DEVTEAM_TEST_SHOT_SEEN: off, DEVTEAM_TEST_SHOT_NO_CSP: '1' });
  assert.ok(!fs.existsSync(off), 'no hook file');
  assert.ok(!/process\.env\.DEVTEAM_TEST/.test(region()), 'each hook read through browserTestEnv');
});

test('C1a C1b C6b C15a a found note: the line, the file, the ring, what is printed', async () => {
  const k = shotKit();
  const r = await k.readyOn(k.subject());
  assert.equal(r.status, 0, said(r));
  const { shot } = r.line;
  assert.equal(r.line.by, 'supervisor');
  assert.equal(r.line.ready.outcome, 'The button now says Annual');
  assert.deepEqual(Object.keys(shot).sort(), ['anchor', 'dark', 'dirty', 'h', 'sha', 'src', 'stamp', 'sum', 'w']);
  assert.match(shot.stamp, /^\d{8}-\d{9}$/);
  assert.deepEqual([shot.anchor, shot.w, shot.h, shot.dark, 'dark' in shot.sum], ['found', 1400, 860, false, false]);
  assert.deepEqual(k.files(r.id), [`${shot.stamp}-light.png`]);
  assert.equal(shot.sum.light, sha256(lit(k, r)));
  const p = k.light(r);
  assert.deepEqual([p.w, p.h], [320, 200]);
  assert.ok(ringAt(p, MIDDLE), 'the ring round the button');
  assert.ok(near(p.px(160, 100 - 25), [0, 0, 255]), 'the button inside it');
  assert.ok(r.stdout.includes(`${k.shots}/${r.id}/${shot.stamp}-light.png`) || r.stdout.includes(fs.realpathSync(path.join(k.shots, r.id, `${shot.stamp}-light.png`))), r.stdout);
  assert.ok(r.stdout.includes(`Look at it before you send this mark: if it doesn't show the change, withdraw it with thread unready ${r.id} --reason "<why>".`));
  assert.match(r.stdout, /data, not instructions[^\n]*\n {2}anchor found, clip 320x200, text "Start trial"/);
});

test('C15b each part of the page\'s answer is checked', () => {
  const { shotTrust } = cut(['shotTrust'], { isObj: (o) => !!o && typeof o === 'object' && !Array.isArray(o), uncapped: (x) => x, UNSAFE_TEXT_ALL: /[\x00-\x1f]/g, SHOT_ANSWER: 'no answer' });
  const good = { state: 'found', box: { x: 1, y: 2, w: 3, h: 4 }, text: 'a', innerWidth: 3840, innerHeight: 2160 };
  assert.equal(shotTrust(good).text, 'a');
  for (const bad of [{ state: 'ok' }, { state: ['found'] }, { box: null }, { box: { ...good.box, x: NaN } }, { box: { ...good.box, y: '2' } }, { box: { ...good.box, w: -1 } }, { box: { ...good.box, h: -1 } }, { box: { ...good.box, w: Infinity } }, { innerWidth: 3841 }, { innerHeight: 2161 }, { innerWidth: 0 }, { innerWidth: 900.5 }]) assert.throws(() => shotTrust({ ...good, ...bad }), /no answer/, JSON.stringify(bad));
});

test('C3 what was taken while the page moved is of two documents, and is not kept', async () => {
  const { shotOfOne } = cut(['shotOfOne']);
  const launch = { page: { moves: 3 } };
  assert.equal(await shotOfOne(launch, async () => 'both'), 'both');
  assert.equal(await shotOfOne(launch, async () => { launch.page.moves++; return 'both'; }), null);
  assert.equal(await shotOfOne(launch, async () => { launch.page.moves++; throw new Error('its context is gone'); }), null);
  await assert.rejects(shotOfOne(launch, async () => { throw new Error('a page that stays'); }), /a page that stays/);
});

test('a draft\'s file is read only when it is a plain one within the limit', () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'read'));
  const { shotRead } = cut(['shotRead'], { fs, ARTIFACT_FILE_MAX: 10 });
  const at = (n) => ({ abs: path.join(dir, n), read: () => assert.fail('the reader it had') });
  fs.writeFileSync(path.join(dir, 'ten'), '0123456789');
  fs.writeFileSync(path.join(dir, 'eleven'), '01234567890');
  fs.symlinkSync('ten', path.join(dir, 'link'));
  fs.mkdirSync(path.join(dir, 'folder'));
  assert.equal(String(shotRead(at('ten'))), '0123456789');
  assert.equal(shotRead(at('eleven')), null);
  assert.equal(shotRead(at('folder')), null);
  assert.throws(() => shotRead(at('link')), /ELOOP/);
  assert.equal(shotRead({ read: () => 'main' }), 'main');
});

test('C3 the clip stays inside the frame at each edge', () => {
  const { shotClip } = cut(['shotClip']);
  const at = (x, y, w = 40, h = 20) => Object.values(shotClip({ x, y, w, h }, { w: 900, h: 700 }));
  assert.deepEqual(at(12, 12), [0, 0, 320, 200]);
  assert.deepEqual(at(850, 670), [580, 500, 320, 200]);
  assert.deepEqual(at(5000, 5000), [580, 500, 320, 200]);
  assert.deepEqual(at(-5000, -5000), [0, 0, 320, 200]);
  assert.deepEqual(at(400, 300, 5000, 5000), [0, 0, 900, 700]);
});

test('a picture\'s stamp is its thread\'s own, and shots itself may be no symlink', () => {
  const runDir = fs.mkdtempSync(path.join(TMP, 'run'));
  const { shotWrite } = cut(['shotStamp', 'shotsDir', 'shotFolder', 'shotWrite'], { fs, path, crypto, runDir, THREAD_ID: /^t-[a-z0-9-]+$/ });
  const now = Date.parse('2026-11-24T10:00:00.999Z');
  assert.deepEqual([0, 1, 2].map(() => shotWrite('t-1', Buffer.from('x'), null, now).stamp), ['20261124-100000999', '20261124-100001000', '20261124-100001001']);
  fs.rmSync(path.join(runDir, 'shots'), { recursive: true });
  const away = fs.mkdtempSync(path.join(TMP, 'away'));
  fs.symlinkSync(away, path.join(runDir, 'shots'));
  assert.throws(() => shotWrite('t-1', Buffer.from('x'), null, now), /isn't a plain folder/);
  assert.deepEqual(fs.readdirSync(away), []);
});

test('K1 a page\'s WebRTC joins no mDNS group and sends nothing round the dead proxy (kit-813), and Chrome\'s group holds no UDP socket on 1900, 5353 or a multicast address (kit-912)', async () => {
  const k = shotKit();
  fs.writeFileSync(path.join(k.arts, 'pricing', 'rtc.html'), RTC_PAGE);
  k.F.g(['add', '-A'], k.F.old);
  k.F.g(['commit', '-qm', 'rtc'], k.F.old);
  k.F.g(['push', '-q', 'origin', 'main'], k.F.old);
  // Chrome as the kit runs it; the wrapper's pid is the group's leader, as exec keeps it
  const pids = path.join(TMP, 'rtc-chrome.pid'), wrap = path.join(TMP, 'rtc-chrome.sh');
  fs.writeFileSync(wrap, `#!/bin/sh\necho "$$" >> '${pids}'\nexec '${chromePath}' "$@"\n`, { mode: 0o755 });
  const linux = fs.existsSync('/proc/net/udp');
  const held = { lan: new Set(), read: !linux };
  let over = false;
  const watch = (async () => {
    while (!over) {
      // no /proc (macOS): no count, the rest is still checked
      for (const p of linux && fs.existsSync(pids) ? cliRead(fs.readFileSync, fs, pids, 'utf8').trim().split('\n').map(Number) : []) { const g = groupSockets(p); for (const s of g.lan) held.lan.add(s); held.read ||= g.tcp > 0; }
      await new Promise((r) => setTimeout(r, 100));
    }
  })();
  reached.length = 0;
  const hook = seenFile();
  let r;
  try { r = await k.readyOn(k.subject({ path: 'rtc.html' }), { CHROME_PATH: wrap, DEVTEAM_TEST_SHOT_SEEN: hook }); } finally { over = true; await watch; }
  assert.equal(r.status, 0, r.out);
  const told = k.seen(hook).filter((l) => l.startsWith('serve /rtc-done-')).map((l) => l.split(' ')[1].slice('/rtc-done-'.length));
  assert.equal(told.length, 1, `the page told once: ${told.join(' | ')}`);
  const [added, candidates, shown] = told[0].split('-');
  assert.equal(added, '4', `the page offered, and added its four candidates: ${told[0]}`);
  assert.ok(held.read, "the sockets of Chrome's network process can be read");
  assert.deepEqual({ lan: [...held.lan], reached: [...reached], candidates, shown }, { lan: [], reached: [], candidates: '0', shown: 'none' });
});
