// The kit's own picture of an artifact note's spot (kit-147): what thread ready takes and records, who
// may withdraw a mark, the page's frame, the /api/shot/ route, and which copy of the artifact is pictured.
// Each test is named by its check in the ticket's spec. Real Chrome, over the kit's DevTools pipe: this
// file never skips, and fails its first test when the machine has none.
// Run: node --test test/artifact-note-shots.test.mjs
// kit-1206: split from test/artifact-note-shots.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import './lib/chrome.mjs';
import { dashboardOnFreePort, kit, write } from './lib/kit.mjs';
import { addressed, body, pageNote, said, sha256, shotKit, worktree } from './fixtures/artifact-shots/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';


// --- withdrawing a mark -------------------------------------------------------------------------------
const REASON = 'The picture shows the old button';
const unready = (k, id, reason = REASON, extra = { DEVTEAM_ROLE: 'supervisor' }) => k.run(['thread', 'unready', id, '--reason', reason], extra);
const toldOf = (k, id) => k.lines().filter((o) => o.type === 'message' && o.kind === 'info' && o.thread !== undefined && String(o.text).includes(id));


test('C11a C11d thread unready over a proposal, once', async () => {
  const k = shotKit();
  const { id, line } = await k.readyOn(k.subject());
  assert.ok(line);
  const r = await unready(k, id);
  assert.equal(r.status, 0, said(r));
  const w = k.last((o) => o.type === 'thread' && o.op === 'set' && o.id === id);
  assert.equal(w.by, 'supervisor');
  assert.equal(w.ready, null);
  assert.deepEqual(Object.keys(w.unready).sort(), ['at', 'reason']);
  assert.equal(w.unready.reason, REASON);
  const v = await k.show(id);
  assert.deepEqual([v.check, v.ready, v.source, v.unready.reason], [null, null, null, REASON]);
  const was = k.logBytes();
  const again = await unready(k, id);
  assert.equal(again.status, 1);
  assert.ok(again.out.includes(`${id} has nothing to check: no proposal or addressed mark stands`), said(again));
  assert.equal(k.logBytes(), was);
});

test('C11b the session whose mark is withdrawn is told; the supervisor is not', async () => {
  const k = shotKit();
  const theirs = await addressed(k, k.subject(), 'plan-pricing');
  const r = await unready(k, theirs);
  assert.equal(r.status, 0, said(r));
  const told = toldOf(k, theirs);
  assert.equal(told.length, 1);
  assert.deepEqual([told[0].by, told[0].to], ['supervisor', 'plan-pricing']);
  assert.equal(told[0].text, `Your mark on ${theirs} was withdrawn: ${REASON}. Fix it and mark it again: \`devteam.mjs artifact notes pricing --at ${k.subject().at}\`.`);
  assert.match(r.stdout, /plan-pricing/);
  assert.equal((await k.show(theirs)).check, null);
  const own = await addressed(k, k.subject(), 'supervisor');
  const r2 = await unready(k, own);
  assert.equal(r2.status, 0, said(r2));
  assert.ok(r2.stdout.includes(`withdrew your own mark on ${own}`), said(r2));
  assert.deepEqual(toldOf(k, own), []);
});

test('C11c each refusal of thread unready, and no line', async () => {
  const k = shotKit();
  const fresh = await k.note(k.subject());
  const { id } = await k.readyOn(k.subject());
  const was = k.logBytes();
  for (const [what, at, reason, env, want] of [
    ['nothing to check', fresh, REASON, undefined, /has nothing to check: no proposal or addressed mark stands/],
    ['11 bytes', id, 'Too short!!', undefined, /--reason is 12 to 300 bytes/],
    ['301 bytes', id, 'x'.repeat(301), undefined, /--reason is 12 to 300 bytes/],
    ['a newline', id, 'The picture\nshows the old one', undefined, /--reason is one line/],
    ['none', id, '', undefined, /--reason is 12 to 300 bytes/],
    ['a worker', id, REASON, { DEVTEAM_ROLE: 'worker' }, /thread unready: the supervisor does this/],
    ['a planner', id, REASON, { DEVTEAM_FEATURE: 'pricing' }, /thread unready: the supervisor does this/],
    ['no thread', 't-20990101-000000000-owner', REASON, undefined, /no thread/],
  ]) {
    const r = await unready(k, at, reason, env);
    assert.equal(r.status, 1, what);
    assert.match(r.out, want, what);
    assert.ok(!/usage:/.test(r.out), what);
    assert.equal(k.logBytes(), was, what);
  }
});

// --- the dashboard ------------------------------------------------------------------------------------
test('C12 the picture, the source and their freshness on the dashboard', async () => {
  const k = shotKit();
  const r = await k.readyOn(k.subject());
  const wt = worktree(k, 'chore-artifact-gone', 'gone', 'Chore');
  const landing = worktree(k, 'chore-artifact-landing', 'landing', 'Chore');
  const gone = await k.readyOn(pageNote(k, { slug: 'gone', at: 'chore-artifact-gone' }));
  const lands = await k.readyOn(pageNote(k, { slug: 'landing', at: 'chore-artifact-landing' }));
  for (const x of [r, gone, lands]) assert.equal(x.status, 0, said(x));
  const name = `${r.line.shot.stamp}-light.png`;
  const { dash, port } = await dashboardOnFreePort(k.F.old, k.childEnv());
  try {
    const at = `http://127.0.0.1:${port}`;
    const read = async (headers = {}) => { const a = await fetch(`${at}/api/threads`, { headers }); const b = a.status === 200 ? (await a.json()).threads : null; return { status: a.status, tag: a.headers.get('etag'), of: (id) => b.find((x) => x.id === id) }; };
    // C12a
    const first = await read();
    assert.deepEqual(first.of(r.id).source, { at: 'main', slug: 'pricing' });
    assert.deepEqual(first.of(r.id).shot, r.line.shot);
    assert.deepEqual(first.of(gone.id).source, { at: 'chore-artifact-gone', slug: 'gone' });
    // C12b
    const shot = (p, headers = {}) => new Promise((resolve, reject) => { const q = http.request({ host: '127.0.0.1', port, path: p, headers }, (res) => { const got = []; res.on('data', (b) => got.push(b)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(got) })); }); q.on('error', reject); q.end(); });
    const ok = await shot(`/api/shot/${r.id}/${name}`);
    assert.equal(ok.status, 200);
    assert.deepEqual([ok.headers['content-type'], ok.headers['cache-control'], ok.headers['x-content-type-options'], ok.headers['cross-origin-resource-policy']], ['image/png', 'no-store', 'nosniff', 'same-origin']);
    assert.equal(sha256(ok.body), r.line.shot.sum.light);
    // C12c
    for (const [site, want] of [['cross-site', 403], ['same-site', 403], ['none', 403], ['same-origin', 200]]) assert.equal((await shot(`/api/shot/${r.id}/${name}`, { 'sec-fetch-site': site })).status, want, site);
    // C12d
    const dir = path.join(k.shots, r.id);
    fs.symlinkSync(name, path.join(dir, '20990101-000000000-light.png'));
    const linked = await k.note(k.subject());
    fs.symlinkSync(dir, path.join(k.shots, linked));
    write(path.join(k.shots, 'x-1', name), 'x');
    write(path.join(dir, `${r.line.shot.stamp}-light.jpg`), 'x');
    for (const p of [`/api/shot/${r.id}/../x/${name}`, `/api/shot/${r.id}%2F${name}`, `/api/shot/${r.id}/..%2F${r.id}%2F${name}`, `/api/shot/${r.id}/${r.line.shot.stamp}-light.jpg`, `/api/shot/x-1/${name}`, `/api/shot/${r.id}/20990101-000000000-light.png`, `/api/shot/${linked}/${name}`, `/api/shot/${r.id}/${r.line.shot.stamp}-dark.png`, `/api/shot/${r.id}/`]) assert.equal((await shot(p)).status, 404, p);
    for (const f of [path.join(dir, '20990101-000000000-light.png'), path.join(k.shots, linked), path.join(dir, `${r.line.shot.stamp}-light.jpg`)]) fs.unlinkSync(f);
    // C12e: no log line is written from here on
    const was = k.logBytes();
    const held = await read();
    assert.equal((await read({ 'if-none-match': held.tag })).status, 304, 'nothing changed');
    wt.remove();
    const after = await read({ 'if-none-match': held.tag });
    assert.equal(after.status, 200, 'a removed worktree is seen');
    assert.equal(after.of(gone.id).source, null);
    fs.cpSync(landing.dir, path.join(k.arts, 'landing'), { recursive: true });
    k.F.g(['add', '-A'], k.F.old);
    k.F.g(['commit', '-qm', 'landing lands'], k.F.old);
    k.F.g(['push', '-q', 'origin', 'main'], k.F.old);
    assert.equal((await read()).of(lands.id).source.at, 'chore-artifact-landing');
    landing.remove();
    assert.deepEqual((await read({ 'if-none-match': after.tag })).of(lands.id).source, { at: 'main', slug: 'landing' });
    assert.equal(k.logBytes(), was);
    // main is asked again once it moves: gone's source read null above
    fs.cpSync(path.join(k.arts, 'landing'), path.join(k.arts, 'gone'), { recursive: true });
    k.F.g(['add', '-A'], k.F.old);
    k.F.g(['commit', '-qm', 'gone lands'], k.F.old);
    k.F.g(['push', '-q', 'origin', 'main'], k.F.old);
    assert.deepEqual((await read()).of(gone.id).source, { at: 'main', slug: 'gone' });
    // and a log line with no source changed is in the next read
    assert.equal((await k.run(['thread', 'say', linked, '--', 'One more word'])).status, 0);
    assert.ok(JSON.stringify((await read()).of(linked)).includes('One more word'));
  } finally { await dash.stop(); }
});

// --- retention ----------------------------------------------------------------------------------------
test('C13 the newest three and the live mark\'s are kept, and an old resolved thread\'s go', async () => {
  const k = shotKit();
  const day = 86400000;
  const plant = (id, stamp, ...names) => { for (const n of names.length ? names : [`${stamp}-light.png`]) write(path.join(k.shots, id, n), 'x'); };
  const resolved = async (days) => { const id = await k.note(k.subject()); k.F.hand('owner', { type: 'thread', op: 'set', id, status: 'resolved', outcome: null }, days * day); plant(id, '20261101-000000000'); return id; };
  const status = (id, to, days) => k.F.hand('owner', { type: 'thread', op: 'set', id, status: to, ...(to === 'resolved' ? { outcome: null } : {}) }, days * day);
  const [old, recent, open] = [await resolved(15), await resolved(13), await k.note(k.subject())];
  const reopened = await resolved(20);
  status(reopened, 'open', 19);
  const twice = await resolved(20);
  status(twice, 'open', 19);
  status(twice, 'resolved', 13);
  plant(open, '20250101-000000000');
  // folders and files that aren't the kit's to remove
  const stray = 't-20990101-000000000-nobody';
  plant(stray, '20250101-000000000');
  write(path.join(k.shots, 'notes', 'a.txt'), 'x');
  write(path.join(k.shots, 'notes.txt'), 'x');
  const id = await k.note(k.subject());
  plant(id, '', 'notes.txt');
  fs.mkdirSync(path.join(k.shots, id, '20250101-000000000-light.png'));
  const stamps = [];
  for (let i = 0; i < 4; i++) { const r = await k.ready(id); assert.equal(r.status, 0, said(r)); stamps.push(r.line.shot.stamp); }
  assert.deepEqual(k.files(id), ['20250101-000000000-light.png', ...stamps.slice(1).map((s) => `${s}-light.png`), 'notes.txt']);
  assert.ok(!fs.existsSync(path.join(k.shots, old)), 'resolved 15 days ago');
  assert.deepEqual(k.files(recent), ['20261101-000000000-light.png'], 'resolved 13 days ago');
  assert.deepEqual(k.files(reopened), ['20261101-000000000-light.png'], 'resolved long ago, reopened');
  assert.deepEqual(k.files(twice), ['20261101-000000000-light.png'], 'resolved again 13 days ago');
  assert.deepEqual(k.files(open), ['20250101-000000000-light.png'], 'an open thread');
  assert.deepEqual(k.files(stray), ['20250101-000000000-light.png'], 'not in the log');
  assert.ok(fs.existsSync(path.join(k.shots, 'notes', 'a.txt')) && fs.existsSync(path.join(k.shots, 'notes.txt')));
  // a mark's own picture stays, however old
  const shot = { stamp: '20250601-000000000', w: 1400, h: 860, src: 'main', sha: 'a'.repeat(40), dirty: false, anchor: 'found', dark: true, sum: { light: 'b'.repeat(64), dark: 'c'.repeat(64) } };
  const marked = await addressed(k, k.subject(), 'supervisor', { shot });
  plant(marked, '', `${shot.stamp}-light.png`, `${shot.stamp}-dark.png`, '20250501-000000000-light.png');
  for (let i = 0; i < 3; i++) assert.equal((await k.ready(marked)).status, 0);
  assert.deepEqual(k.files(marked).slice(0, 2), [`${shot.stamp}-dark.png`, `${shot.stamp}-light.png`]);
  assert.equal(k.files(marked).length, 5);
});

// --- what the supervisor reads -------------------------------------------------------------------------
test('C15c the supervisor\'s guide and the help name thread unready', async () => {
  const k = shotKit();
  const doc = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'supervisor.md'), 'utf8');
  const part = /\n### Artifact notes\n([\s\S]*?)\n## /.exec(doc)?.[1] ?? '';
  assert.ok(part.includes('thread unready <t-id> --reason'), 'the command');
  assert.match(part, /look at the picture `thread ready` prints/);
  assert.match(part, /`shot\.w` and `shot\.h` are the width and height the page laid out at/);
  assert.ok(!part.includes('writes none of them') && !part.includes('null in this kit'), 'no longer what it was before the pictures');
  assert.match((await k.run(['help', 'decide'])).stdout + (await k.run(['help'])).stdout, /thread unready <t-id> --reason "<line>"/);
});
