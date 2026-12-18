// kit-1419: observe --source outside --system <s> writes a ported job's line (outside@1), behind the door
// (outside-door@1, faked: lib/outside-door-fake.mjs), under the one lock of every outside write: the
// vocabulary, scrubbed text, gitleaks before and after the fit, dedup on source_key across every outside
// line, --seen-again, --dry-run, the writer's roll past 16 MB. Each test names its checks (C1…) in kit-1419's
// acceptance table. Every call is the supervisor's, on a fixture project whose origin GitHub calls private
// and whose owner said Yes to outside:google-meet and outside:stacksbot-notion, unless a test says otherwise.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fleetFixture } from './lib/kit.mjs';
import { outsideDoorFake } from './lib/outside-door-fake.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const YN = JSON.stringify([{ label: 'Yes' }, { label: 'No' }]);
const MONTH = () => new Date().toISOString().slice(0, 7).replace('-', '');
const MEET = () => `outside-google-meet-m${MONTH()}`;
const T = '2026-12-03T09:30:00Z';
// what scrubText marks (a GitHub token, an email) and what only gitleaks finds (the fake's secret)
const TOKEN = `ghp_${'a1B2c3D4e5'.repeat(4)}`;
const SECRET = 'zq7fixturesecretk9wv';
const D = `Ana (ana@acme.example) pasted ${TOKEN} into the notes`;

let F, old, fake, LOG, OUT, KIT, BASELOG;
before(() => {
  F = fleetFixture('outside-observe');
  old = F.old;
  F.g(['remote', 'set-url', 'origin', 'git@github.com:acme-co/widgets.git'], old);
  fake = outsideDoorFake(path.join(F.base, 'fake'));
  LOG = path.join(old, 'docs/devteam/run/log');
  OUT = path.join(LOG, 'outside');
  KIT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  // the owner's Yes to each system's door, then the log as each test starts it
  for (const ask of ['May this project keep outside:google-meet observations, names and meeting text, in its log?', 'Can the one-time import of outside:stacksbot-notion history land in git for good, people included?']) {
    const q = F.ok(old, ['ask', '--question', ask, '--stake', '1', '--urgency', '1', '--kind', 'one-way-door', '--choices', YN, '--recommendation', 'Yes'], SUP).split('\n')[0].trim();
    F.ok(old, ['answer', q, '--choice', 'Yes']);
  }
  BASELOG = path.join(F.base, 'log-with-doors');
  fs.cpSync(LOG, BASELOG, { recursive: true });
});
after(() => F?.done());

const fresh = () => {
  fs.rmSync(LOG, { recursive: true, force: true });
  fs.cpSync(BASELOG, LOG, { recursive: true });
  fs.rmSync(path.join(old, 'docs/devteam/run/cache'), { recursive: true, force: true });
  fake.visibility('PRIVATE');
  fake.gitleaks(true);
  fake.secrets([]);
  fake.scanMode('ok');
};
const env = (role = SUP) => fake.env(F.env(role));
const args = (key, more = [], system = 'google-meet') => ['observe', '--source', 'outside', '--system', system, '--source-channel', 'google-meet', '--observed-at', T, '--subject', 'Weekly sync', '--kind', 'lead', '--salience', 'high', '--detail', D, '--key', key, ...more];
// a call's --observed-at given another time: ms from now, as an ISO time to the second
const atFromNow = (ms) => new Date(Date.now() + ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
// the most an --observed-at may be ahead of now (spec step 5a), and a minute either side of it
const SKEW_MS = 24 * 3600000;
const observedAt = (a, at) => a.map((x, i) => (a[i - 1] === '--observed-at' ? at : x));
const run = (a, role = SUP) => { const r = spawnSync(process.execPath, [KIT, ...a], { cwd: old, env: env(role), encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' }); return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() }; };
const ok = (a, label, role) => { const r = run(a, role); assert.equal(r.status, 0, `${label}: ${r.err || r.out}`); return r.out; };
// calls at once, each its own process
const both = (...calls) => Promise.all(calls.map((x) => new Promise((resolve) => {
  const c = spawn(process.execPath, [KIT, ...x], { cwd: old, env: env(), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { err += d; });
  c.on('close', (status) => resolve({ status, out: out.trim(), err: err.trim() }));
})));
const lines = (file) => { try { return fs.readFileSync(path.join(OUT, file), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const jsonl = () => (fs.existsSync(OUT) ? fs.readdirSync(OUT).filter((f) => f.endsWith('.jsonl')).sort() : []);
const outsideLines = () => jsonl().flatMap(lines);
// every file under run/, as text, to look for what must never be written
const runFiles = (dir = path.join(old, 'docs/devteam/run')) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? runFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const topLines = () => fs.readdirSync(LOG).filter((f) => f.endsWith('.jsonl')).map((f) => fs.readFileSync(path.join(LOG, f), 'utf8')).join('');

test('C1 a ported job\'s line: one line by its writer, in run/log/outside/, scrubbed, its salience as severity', () => {
  fresh();
  const before = topLines();
  const id = ok(args('meet-0001'), 'C1');
  assert.match(id, new RegExp(`^o-\\d{8}-\\d{9}-${MEET()}$`), 'C1: it prints the line\'s id');
  assert.deepEqual(jsonl(), [`${MEET()}.jsonl`], 'C1: one file, the writer\'s of this month');
  const [l] = lines(`${MEET()}.jsonl`);
  assert.equal(lines(`${MEET()}.jsonl`).length, 1, 'C1: one line');
  assert.deepEqual([l.id, l.by, l.type, l.op, l.source, l.source_channel, l.observed_at, l.kind, l.severity, l.subject, l.source_key], [id, MEET(), 'observation', 'new', 'outside', 'google-meet', '2026-12-03T09:30:00.000Z', 'lead', 3, 'Weekly sync', 'meet-0001'], 'C1: the line');
  assert.equal(l.detail, 'Ana ([email]) pasted [key] into the notes', 'C1: detail scrubbed');
  assert.equal(topLines(), before, 'C1: nothing at the top of the log');
  assert.ok(!fs.existsSync(path.join(OUT, '.lock')), 'C1: the lock is let go');
});

test('C2-C4 a key any outside line has writes nothing; --seen-again counts it; across systems too', () => {
  fresh();
  const id = ok(args('meet-0002'), 'C2');
  const file = path.join(OUT, `${MEET()}.jsonl`);
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(ok(args('meet-0002'), 'C2: again'), `exists ${id} (google-meet)`, 'C2: exists, and its system');
  assert.equal(fs.readFileSync(file, 'utf8'), text, 'C2: nothing written');
  assert.equal(ok(args('meet-0002', ['--observed-at', '2026-12-04T10:00:00Z', '--seen-again']), 'C3'), `exists ${id} (google-meet)`, 'C3: exists');
  let sets = outsideLines().filter((x) => x.op === 'set');
  assert.deepEqual(sets.map((s) => [s.id, s.sightings, s.last_seen_at]), [[id, 2, '2026-12-04T10:00:00.000Z']], 'C3: a set of sightings 2');
  ok(args('meet-0002', ['--observed-at', '2026-12-04T08:00:00Z', '--seen-again']), 'C3: a third');
  sets = outsideLines().filter((x) => x.op === 'set');
  assert.deepEqual(sets.map((s) => [s.sightings, s.last_seen_at]), [[2, '2026-12-04T10:00:00.000Z'], [3, '2026-12-04T10:00:00.000Z']], 'C3: then 3, last seen the later');
  const before = outsideLines().length;
  assert.equal(ok(args('meet-0002', [], 'stacksbot-notion'), 'C4'), `exists ${id} (google-meet)`, 'C4: another system finds it');
  assert.equal(outsideLines().length, before, 'C4: and writes nothing');
  assert.deepEqual(jsonl(), [`${MEET()}.jsonl`], 'C4: no file of its own');
  ok(args('meet-0002', ['--seen-again'], 'stacksbot-notion'), 'C4: seen again');
  const [s] = lines(`outside-stacksbot-notion-m${MONTH()}.jsonl`);
  assert.deepEqual([s?.op, s?.id, s?.sightings], ['set', id, 4], 'C4: its writer counts the sighting');
});

test('C5 --dry-run prints the line it would write and writes nothing, also when the key exists', () => {
  fresh();
  const out = ok(args('meet-0003', ['--dry-run']), 'C5');
  assert.ok(!fs.existsSync(OUT), 'C5: nothing written, no folder made');
  let l = null;
  try { l = JSON.parse(out); } catch {}
  assert.deepEqual([l?.by, l?.source, l?.severity, l?.detail, l?.source_key], [MEET(), 'outside', 3, 'Ana ([email]) pasted [key] into the notes', 'meet-0003'], 'C5: the line');
  assert.match(l.id, new RegExp(`^o-\\d{8}-\\d{9}-${MEET()}$`), 'C5: an id of the shape');
  const id = ok(args('meet-0003'), 'C5: written');
  const text = fs.readFileSync(path.join(OUT, `${MEET()}.jsonl`), 'utf8');
  assert.equal(ok(args('meet-0003', ['--dry-run']), 'C5: exists'), `exists ${id} (google-meet)`, 'C5: exists');
  const [said, set] = ok(args('meet-0003', ['--dry-run', '--seen-again']), 'C5').split('\n');
  assert.equal(said, `exists ${id} (google-meet)`, 'C5: exists, seen again');
  assert.deepEqual([JSON.parse(set).op, JSON.parse(set).sightings], ['set', 2], 'C5: the set it would write');
  assert.equal(fs.readFileSync(path.join(OUT, `${MEET()}.jsonl`), 'utf8'), text, 'C5: nothing written');
});

test('C6 a secret only gitleaks finds, across the cut: redacted on the whole line, fitted, scanned again', () => {
  fresh();
  fake.secrets([{ rule: 'generic-api-key', secret: SECRET }]);
  // the secret starts where the fit would cut detail, so a scan of the fitted line alone would see half of it
  const probe = JSON.parse(ok(args('meet-0004', ['--detail', 'x'.repeat(6000), '--dry-run']), 'C6: probe'));
  const at = probe.detail.length - 10;
  const detail = `${'x'.repeat(at)}${SECRET}${'y'.repeat(2000)}`;
  const calls = fake.gitleaksCalls().length;
  ok(args('meet-0004', ['--detail', detail]), 'C6');
  const text = fs.readFileSync(path.join(OUT, `${MEET()}.jsonl`), 'utf8');
  const [l] = lines(`${MEET()}.jsonl`);
  assert.ok(Buffer.byteLength(text) <= 4096, `C6: at most 4,096 bytes (${Buffer.byteLength(text)})`);
  assert.ok(l.detail.includes('[secret]') && !text.includes(SECRET.slice(0, 8)), 'C6: [secret] in its place, none of it left');
  assert.equal(l.detail_cut, detail.length, 'C6: cut, and its length said (as given, before the redaction)');
  const scans = fake.gitleaksCalls().slice(calls).filter((c) => c.args[0] === 'stdin');
  assert.equal(scans.length, 2, 'C6: scanned twice');
  assert.ok(scans[0].input.includes(SECRET) && !scans[1].input.includes(SECRET.slice(0, 8)), 'C6: whole first, then the fitted line');
  const leaked = runFiles().filter((f) => { try { return fs.readFileSync(f, 'latin1').includes(SECRET.slice(0, 8)); } catch { return false; } });
  assert.deepEqual(leaked, [], 'C6: the secret is in no file under run/');
  // a length as given with a digit more than the redacted one (10,005, then 9,993): the line is fitted with it
  const long = `${'x'.repeat(10000 - SECRET.length + 5)}${SECRET}`;
  ok(args('meet-0014', ['--detail', long]), 'C6: a length with a digit more');
  const all = fs.readFileSync(path.join(OUT, `${MEET()}.jsonl`), 'utf8').split('\n').filter(Boolean);
  assert.ok(Buffer.byteLength(`${all.at(-1)}\n`) <= 4096, `C6: that line at most 4,096 bytes too (${Buffer.byteLength(`${all.at(-1)}\n`)})`);
  assert.equal(JSON.parse(all.at(-1)).detail_cut, 10005, 'C6: and its length as given');
});

test('C7 refusals: each says why, exits 1 and writes nothing', () => {
  fresh();
  const before = topLines();
  const refused = (r, re, label) => {
    assert.equal(r.status, 1, `${label}: exit 1 (${r.out})`);
    assert.match(r.err, re, `${label}: says why`);
    assert.deepEqual(jsonl(), [], `${label}: nothing written`);
  };
  fake.visibility('PUBLIC');
  refused(run(args('k1')), /outside:google-meet is shut: .*public/, 'C7: the door shut');
  fake.visibility('PRIVATE');
  refused(run(args('k1'), { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-1-x' }), /the supervisor's own process's to write .*not kit-1-x's/, 'C7: a worker');
  refused(run(args('k1'), { DEVTEAM_FEATURE: 'observation-mirror' }), /not plan-observation-mirror's/, 'C7: a planner');
  refused(run([...args('k1'), '--owner']), /not the owner's/, 'C7: the owner');
  // final-2b F2: a session's role, or a thread, ticket or feature set, refuses whatever the checkout makes of it
  for (const [role, re] of [[{ DEVTEAM_ROLE: 'worker' }, /DEVTEAM_ROLE is "worker"/], [{ DEVTEAM_ROLE: 'planner' }, /DEVTEAM_ROLE is "planner"/], [{ DEVTEAM_ROLE: 'reviewer' }, /DEVTEAM_ROLE is "reviewer"/], [{ DEVTEAM_THREAD: 't-20261218-000000000-x' }, /DEVTEAM_THREAD is set/], [{ DEVTEAM_ROLE: 'supervisor', DEVTEAM_THREAD: 't-20261218-000000000-x' }, /DEVTEAM_THREAD is set/], [{ DEVTEAM_ROLE: 'supervisor', DEVTEAM_TICKET: '' }, /DEVTEAM_TICKET is set/], [{ DEVTEAM_ROLE: 'supervisor', DEVTEAM_FEATURE: '' }, /DEVTEAM_FEATURE is set/]]) {
    refused(run(args('k1'), role), new RegExp(`the supervisor's own process's to write \\(its ported job\\), not a session's: ${re.source}`), `C7s: ${Object.entries(role).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  }
  // final-2 F3: last_seen_at never goes back, so a time ahead would pin it: more than a day ahead is refused
  refused(run(observedAt(args('k1'), atFromNow(SKEW_MS + 60000))), /--observed-at is more than 24 hours ahead of now/, 'C7o: an observation a day and a minute ahead');
  refused(run(observedAt(args('k1', ['--seen-again']), atFromNow(2 * SKEW_MS))), /--observed-at is more than 24 hours ahead of now/, 'C7o: a sighting dated two days ahead');
  for (const [s, re] of [['outside-', /a slug/], ['acme--meet', /a slug/], ['acme-m202612', /a writer's month/], ['a'.repeat(41), /at most 40/], ['acme-2026', /reads as a ticket id/], ['a-b-c-d-e', /at most 4 segments/]]) refused(run(args('k1', [], s)), re, `C7: --system ${s.slice(0, 12)}`);
  refused(run(args('k1', ['--kind', 'Lead'])), /--kind must be one of lead, risk/, 'C7: a kind off the vocabulary');
  refused(run(args('k1', ['--salience', 'urgent'])), /--salience must be one of/, 'C7: a salience word off it');
  refused(run(args('k1', ['--valence', 'great'])), /--valence must be one of/, 'C7: a valence word off it');
  const without = (a, flag) => { const i = a.indexOf(flag); return [...a.slice(0, i), ...a.slice(i + 2)]; };
  for (const f of ['--source-channel', '--observed-at', '--key']) refused(run(without(args('k1'), f)), new RegExp(`${f} is required`), `C7: no ${f}`);
  refused(run(args('k1 k2')), /--key must be a slug/, 'C7: a key not a slug');
  refused(run(args('a/b')), /--key must be a slug/, 'C7: a key with a slash');
  refused(run(args('k1', ['--detail', 'é'.repeat(8193)])), /--detail is at most 16 KB \(16386 bytes\)/, 'C7: a detail over 16 KB');
  refused(run(args('k1', ['--severity', '3'])), /--severity has no place on an outside line/, 'C7: --severity');
  refused(run(args('k1', ['--props', '{"a":1}'])), /--props has no place on an outside line/, 'C7: a flag an outside line hasn\'t');
  // a well-named system the owner said no Yes for: its own door is asked, not another's
  refused(run(args('k1', [], 'zoom')), /outside:zoom is shut/, 'C7: a system without its Yes');
  // a ref is written as given, so one the scrub would change is refused, naming what it would hide and never the value (final-1 I1)
  for (const [ref, re] of [['https://bob:Fixture-pw-123@meet.example/x', /credentials/], ['https://meet.example/x?password=hunter2fixture', /redacted/], ['mailto ana@acme.example', /email/], [`https://meet.example/${'ghp_'}${'a1B2c3D4e5F6g7H8i9J0k1L2'}`, /key/]]) {
    const r = run(args('k1', ['--ref', ref]));
    refused(r, new RegExp(`--ref holds what the scrub would hide \\(.*${re.source}.*\\): give a link without it`), `C7r: a ref with ${re.source} in it`);
    assert.ok(!r.err.includes(ref) && !/Fixture-pw|hunter2|ana@|a1B2c3/.test(r.err + r.out), `C7r: the ref's value is not said (${re.source})`);
  }
  fake.secrets([{ rule: 'generic-api-key', secret: 'k1sekrit' }]);
  refused(run(args('k1sekrit')), /gitleaks, on the line with its detail whole: generic-api-key: the secret is not inside one redactable value/, 'C7: a line outsideScan calls a problem');
  // a redaction that makes a new hit: the fitted line's scan finds what the first didn't
  fake.secrets([{ rule: 'generic-api-key', secret: 'Q7Q7' }, { rule: 'made-by-redaction', secret: 'z[secret]z' }]);
  refused(run(args('k1', ['--detail', 'see zQ7Q7z here'])), /gitleaks still finds a secret on the line once it is redacted and fitted/, 'C7: a hit the redaction makes');
  fake.secrets([]);
  fake.scanMode('fail');
  refused(run(args('k1')), /gitleaks failed/, 'C7: gitleaks fails');
  fake.scanMode('ok');
  refused(run(args('k1').filter((x, i, a) => !(x === '--source' || a[i - 1] === '--source'))), /--system is for --source outside/, 'C7: --system without --source outside');
  fake.visibility('PUBLIC');
  refused(run(args('k1', ['--kind', 'Lead'])), /--kind must be one of/, 'C7: a bad row is said before the door');
  fake.visibility('PRIVATE');
  assert.equal(topLines(), before, 'C7: nothing anywhere in the log');
});

test('C8-C9 at once: one line for one new key across two systems; every sighting counted', async () => {
  fresh();
  // four at once, two from each system, so that without the lock two of them would both find the key new
  const first = await both(...['google-meet', 'stacksbot-notion', 'google-meet', 'stacksbot-notion'].map((sys) => args('meet-0005', [], sys)));
  assert.deepEqual(first.map((r) => r.status), [0, 0, 0, 0], `C8: all exit 0: ${first.map((r) => r.err).join(' ')}`);
  const news = outsideLines().filter((x) => x.op === 'new');
  assert.equal(news.length, 1, 'C8: one line');
  const system = news[0].by === MEET() ? 'google-meet' : 'stacksbot-notion';
  assert.deepEqual(first.map((r) => r.out).sort(), [`exists ${news[0].id} (${system})`, `exists ${news[0].id} (${system})`, `exists ${news[0].id} (${system})`, news[0].id].sort(), 'C8: one writes, the others find it');
  // four at once, so that without the lock two of them would read the same count
  const seen = await both(...[1, 2, 3, 4].map(() => args('meet-0005', ['--seen-again'])));
  assert.deepEqual(seen.map((r) => r.status), [0, 0, 0, 0], `C9: all exit 0: ${seen.map((r) => r.err).join(' ')}`);
  assert.deepEqual(outsideLines().filter((x) => x.op === 'set').map((s) => s.sightings).sort(), [2, 3, 4, 5], 'C9: sightings 2, then 3, 4 and 5');
});

test('C10-C11 the lock: a dead holder\'s is broken; a live one\'s waits 15 s, then refuses', () => {
  fresh();
  fs.mkdirSync(OUT, { recursive: true });
  const lock = path.join(OUT, '.lock');
  const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' });
  const deadPid = Number(gone.stdout.trim());
  fs.writeFileSync(lock, JSON.stringify({ pid: deadPid, start: null, at: new Date().toISOString(), token: 'x' }));
  const id = ok(args('meet-0006'), 'C10: a dead holder');
  assert.equal(outsideLines()[0]?.id, id, 'C10: written');
  assert.ok(!fs.existsSync(lock), 'C10: and let go');
  const ticks = (pid) => { const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 2).split(' ')[19]; };
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, start: '1', at: new Date().toISOString(), token: 'y' }));
  ok(args('meet-0007'), 'C10: a pid reused, its start another');
  assert.equal(outsideLines().length, 2, 'C10: written past a reused pid');
  const held = JSON.stringify({ pid: process.pid, start: ticks(process.pid), at: new Date().toISOString(), token: 'z' });
  fs.writeFileSync(lock, held);
  const t0 = Date.now();
  const r = run(args('meet-0008'));
  const waited = Date.now() - t0;
  assert.equal(r.status, 75, 'C11: refused, busy (75), not a refusal of the line');
  assert.match(r.err, new RegExp(`held for 15 s by pid ${process.pid}, still running`), 'C11: names the holder');
  assert.ok(waited >= 15000, `C11: after 15 s (${waited} ms)`);
  assert.equal(outsideLines().length, 2, 'C11: nothing written');
  assert.equal(fs.existsSync(lock) ? fs.readFileSync(lock, 'utf8') : null, held, 'C11: the holder\'s lock stands');
  fs.rmSync(lock);
});

test('C12 past 16 MB the writer rolls to its next part', () => {
  fresh();
  const at = new Date(Date.now() - 3600000).toISOString().slice(0, 10).replace(/-/g, '');
  fs.mkdirSync(OUT, { recursive: true });
  // a part with room left takes the line
  const small = { v: 1, type: 'observation', op: 'new', by: MEET(), source: 'outside', source_channel: 'google-meet', observed_at: '2026-12-01T00:00:00.000Z', subject: 's', kind: 'fyi', detail: 'd' };
  const mk = (i, detail) => `${JSON.stringify({ ...small, id: `o-${at}-${String(i).padStart(9, '0')}-${MEET()}`, at: `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6)}T00:00:00.000Z`, detail, source_key: `old-${i}` })}\n`;
  fs.writeFileSync(path.join(OUT, `${MEET()}.jsonl`), mk(0, 'd'));
  ok(args('meet-0009'), 'C12: room left');
  assert.deepEqual(jsonl(), [`${MEET()}.jsonl`], 'C12: the part with room takes it');
  // a full part: 16 MiB less one whole line, and less one byte
  const full = 16 * 1024 * 1024 - 4096 + 1;
  const parts = [];
  for (let i = 1, n = 0; n < full; i++) { parts.push(mk(i, 'x'.repeat(3700))); n += Buffer.byteLength(parts.at(-1)); }
  fs.writeFileSync(path.join(OUT, `${MEET()}.jsonl`), parts.join(''));
  const id = ok(args('meet-0010'), 'C12: full');
  assert.equal(id.endsWith(`${MEET()}-2`), true, `C12: by ${MEET()}-2 (${id})`);
  assert.deepEqual(lines(`${MEET()}-2.jsonl`).map((l) => l.id), [id], 'C12: in its own file');
  ok(args('meet-0011'), 'C12: and the next');
  assert.equal(lines(`${MEET()}-2.jsonl`).length, 2, 'C12: stays on -2');
  // the last part takes the line, though an earlier part has room
  fs.writeFileSync(path.join(OUT, `${MEET()}.jsonl`), mk(0, 'd'));
  ok(args('meet-0012'), 'C12: an earlier part with room');
  assert.equal(lines(`${MEET()}-2.jsonl`).length, 3, 'C12: the last part takes it');
});

test('C17 a detail keeps its new lines and tabs, and loses other control and bidi characters; a clean ref is written as given', () => {
  fresh();
  ok(args('meet-0017', ['--detail', 'red \u001b[31malert\u001b[0m\r\nline two\there \u202eX\u0007 end', '--ref', 'https://meet.example/notes/17']), 'C17');
  const [l] = lines(`${MEET()}.jsonl`);
  assert.equal(l.detail, 'red [31malert[0m\nline two\there X end', 'C17: detail without control or bidi characters, its new line and tab kept');
  assert.equal(l.source_ref, 'https://meet.example/notes/17', 'C17: a ref the scrub leaves alone is written as given');
});

test('C18 an observation up to a day ahead is written (clocks differ); a process with no role is the supervisor\'s', () => {
  fresh();
  ok(observedAt(args('meet-0018'), atFromNow(3600000)), 'C18: an hour ahead');
  ok(observedAt(args('meet-0020'), atFromNow(SKEW_MS - 60000)), 'C18: a day less a minute ahead');
  ok(args('meet-0019'), 'C18: no DEVTEAM_ROLE', {});
  assert.equal(outsideLines().length, 3, 'C18: three lines');
});

test('C13 observe without --source outside appends every time, as before (OD3)', () => {
  fresh();
  const a = F.ok(old, ['observe', '--subject', 'app', '--kind', 'fyi', '--detail', 'd', '--key', 'k-same'], SUP);
  const b = F.ok(old, ['observe', '--subject', 'app', '--kind', 'fyi', '--detail', 'd', '--key', 'k-same'], SUP);
  assert.notEqual(a, b, 'C13: two ids');
  const mine = topLines().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.source_key === 'k-same');
  assert.equal(mine.length, 2, 'C13: two lines');
  assert.deepEqual(jsonl(), [], 'C13: none outside');
});

test('C16 an outside writer\'s session giving another source is told its own words', () => {
  fresh();
  const r = F.run(old, ['observe', '--subject', 'app', '--kind', 'fyi', '--detail', 'd', '--source', 'worker'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: MEET() });
  assert.equal(r.status, 1, 'C16: refused');
  assert.match(r.err, /an outside writer's observation is from outside/, 'C16: in its words');
  const s = F.run(old, ['observe', '--subject', 'app', '--kind', 'fyi', '--detail', 'd', '--source', 'outside'], SUP);
  assert.match(s.err, /a supervisor's observation is from .*\(an outside system's line names it: observe --source outside --system <s>\)/, 'C16: the supervisor is told where its outside lines go');
});
