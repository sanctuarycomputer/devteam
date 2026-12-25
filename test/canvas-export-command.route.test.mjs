// kit-1496: GET /api/canvas/export (canvas@1 §8) on a real dashboard, whose exporter runs in a child process with
// a time limit, on the project of test/lib/canvas-export-fixture.mjs; the command's test is
// test/canvas-export-command.test.mjs. The clock is real: every wait is for a condition, with a deadline. The
// times it reads are the route's 30 s limit, given 29 to 50 s, and a fifth export's wait behind four that fill it;
// one check needs an export of seconds (slow) to outlast a single request for another document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { request, shapeErrors } from './lib/canvas-fake.mjs';
import { closeAll, draw, heard, join, person, sleep, until } from './lib/canvas-saving-fixture.mjs';
import { C, EXPORT_DOC, TARGETS, exportOf, filesIn, marked, setup } from './lib/canvas-export-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// the export children of this project's dashboard, by their command line (the canvas.mjs each loads is this
// project's): their pids
const exportChildren = (P) => fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).filter((d) => {
  try { const a = cliRead(fs.readFileSync, fs, `/proc/${d}/cmdline`, 'utf8').split('\0'); return a.includes('--input-type=module') && a.includes(path.join(P.F.old, 'docs/devteam/scripts/canvas.mjs')); } catch { return false; }
});
const alive = (pid) => fs.existsSync(`/proc/${pid}`);

test('canvas export: GET /api/canvas/export answers the open canvas\'s export and main\'s, in §8\'s order, the same files as the command, from a child the dashboard answers around and stops past its limit', { timeout: 280000 }, async () => {
  const S = await setup('canvas-export-route', { DEVTEAM_CANVAS_COMMIT_MS: '1500' });
  let D = null;
  try {
    const { P, ok } = S;
    // on main: a document that is no canvas, and one whose export takes 2 s; and one open for editing whose
    // worktree is on another branch, with no session
    S.onMain('invalid', { canvas: 1 });
    S.onMain('pair', marked('export-sleeps-2s'));
    for (const x of ['b', 'c', 'd', 'e']) S.onMain(`export-sleeps-${x}`, marked(`export-sleeps-${x}`));
    await ok(['canvas', 'new', 'strayed', '--title', 'Strayed', '--summary', 'A canvas']);
    P.g(['switch', '-q', '-c', 'elsewhere'], P.wt('strayed'));
    D = await P.start(S.H);
    const get = (q, headers = {}) => request(`${D.url}/api/canvas/export?${q}`, { headers });
    // exports that would take 120 s, under the route's own limit: two asks of one, which share a child, and three
    // more fill the 4 children a dashboard runs at once. A fifth waits its turn; each is answered past 30 s
    const t0 = performance.now();
    // (a failure: kept, so a check that fails first is the one reported, not these asks' close)
    const sleeper = (slug) => { const from = performance.now(); return get(`slug=${slug}&target=web&at=main`).then((r) => ({ r, ms: performance.now() - from }), (e) => ({ r: { status: e.message }, ms: performance.now() - from })); };
    const FOUR = ['export-sleeps', 'export-sleeps-b', 'export-sleeps-c', 'export-sleeps-d'];
    const sleepers = ['export-sleeps', ...FOUR].map(sleeper);
    await until(() => FOUR.every((m) => S.startsOf(m).length > 0), 'four sleeping exports\' children', 60000);
    sleepers.push(sleeper('export-sleeps-e'));
    await sleep(2000);
    assert.ok(S.startsOf('export-sleeps-e').length === 0 || performance.now() - t0 > 29000, 'a fifth export waits its turn while four run');
    // the open canvas: a page on it, saving paused (another file staged in its worktree), an edit drawn, so the
    // session's document is ahead of its file: the export is the session's, at its rev
    const ana = await join(D.url, 'demo', person('p-ana', 'Ana'));
    fs.writeFileSync(path.join(P.wt('demo'), 'other.txt'), 'x\n');
    P.g(['add', 'other.txt'], P.wt('demo'));
    await draw(ana, EXPORT_DOC.pages[0].id, 'Drawn in the session');
    assert.equal((await heard(ana, 'paused')).why, 'index-dirty');
    const session = JSON.parse((await ok(['canvas', 'show', 'demo', '--json'])).out).doc;
    assert.equal(session.pages[0].name, 'Drawn in the session');
    assert.ok(!P.text('demo').includes('Drawn in the session'), 'the file is behind the session');
    // a quick export asked while the four still run (15 s in, so it has that long after they are stopped): it
    // waits for a place, then is answered
    await sleep(Math.max(0, t0 + 15000 - performance.now()));
    const turn = await get('slug=shop&target=web&at=main');
    assert.equal(turn.status, 200, 'an export that waited its turn');
    assert.ok(performance.now() - t0 > 29000, 'it waited for one of the four to end');
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-export-route-'));
    const logBefore = S.logNow();
    let last = session;
    try {
      for (const target of TARGETS) {
        const r = await get(`slug=demo&target=${target}`);
        assert.equal(r.status, 200, `demo ${target}`);
        // the command's files for the same document: the same
        const out = path.join(scratch, `demo-${target}`);
        assert.equal(S.err(await ok(['canvas', 'export', 'demo', `--${target}`, '--out', out])).split('\n')[0], 'document: the open session\'s', `demo ${target}: the document used`);
        assert.deepEqual(Object.fromEntries(r.json.files.map((f) => [f.name, f.text])), Object.fromEntries(Object.entries(filesIn(out)).filter(([f]) => !f.startsWith('images/'))), `demo ${target}: the route's files are the command's`);
        assert.deepEqual(shapeErrors('export-response', r.json), [], `demo ${target}: an export-response`);
        const want = exportOf(target, session, 'demo');
        assert.deepEqual(r.json, { target, rev: session.rev, tree: null, files: want.files, report: want.report }, `demo ${target}: the session's document, tree null`);
        // main's, its tree the folder's on main
        const m = await get(`slug=shop&target=${target}&at=main`);
        const mout = path.join(scratch, `shop-${target}`);
        await ok(['canvas', 'export', 'shop', `--${target}`, '--at', 'main', '--out', mout]);
        assert.deepEqual(Object.fromEntries(m.json.files.map((f) => [f.name, f.text])), Object.fromEntries(Object.entries(filesIn(mout)).filter(([f]) => !f.startsWith('images/'))), `shop ${target}: the route's files are the command's`);
        const mainWant = exportOf(target, EXPORT_DOC, 'shop', S.shopV2);
        assert.deepEqual(m.json, { target, rev: EXPORT_DOC.rev, tree: S.shopV2, files: mainWant.files, report: mainWant.report }, `shop ${target} at main: main's document, tree set`);
      }
      // the document as it was asked for: an edit drawn while its export runs (2 s) is in neither its files nor rev
      await draw(ana, EXPORT_DOC.pages[0].id, 'export-sleeps-2s');
      const asked = JSON.parse((await ok(['canvas', 'show', 'demo', '--json'])).out).doc;
      const now = exportChildren(P);
      const pending = get('slug=demo&target=spec');
      await until(() => exportChildren(P).some((pid) => !now.includes(pid)), 'the export\'s child', 60000);
      await draw(ana, EXPORT_DOC.pages[0].id, 'Drawn while it ran');
      last = JSON.parse((await ok(['canvas', 'show', 'demo', '--json'])).out).doc;
      assert.equal(last.rev, asked.rev + 1, 'an edit made while the export ran');
      const p = await pending;
      const spec = C.exportSpec(asked, { slug: 'demo', tree: null });
      assert.deepEqual([p.status, p.json?.rev, p.json?.files], [200, asked.rev, spec.files], 'the export is of the document as asked, at its rev');
      // neither the route's nor the command's export of the session's document wrote a log line
      assert.deepEqual(S.logNow(), logBefore, 'exporting the open canvas writes no log line');
    } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
    P.g(['reset', '-q', '--', 'other.txt'], P.wt('demo'));
    fs.rmSync(path.join(P.wt('demo'), 'other.txt'));
    await heard(ana, 'resumed');
    await until(() => P.body(P.tip('demo')).startsWith(`canvas demo: rev ${last.rev}`), 'the session\'s edits committed');
    // §8's order: the guards, the target, the canvas, the cap; a View person reads it
    await P.settled('demo');
    const settled = { log: S.logNow(), demo: filesIn(P.dir('demo')) };
    assert.equal((await get('slug=demo&target=web', person('p-vi', 'Vi', 'view'))).status, 200, 'a View person reads exports');
    for (const [status, label, q, headers, body] of [
      [403, 'a foreign host, before a bad target', 'slug=nope&target=swiftui', { Host: `evil.example:${D.port}` }],
      [403, 'the relay mark, before a bad target', 'slug=nope&target=swiftui', { 'x-devteam-relay': '1' }],
      [400, 'no target', 'slug=demo', {}, { why: 'target' }],
      [400, 'swiftui', 'slug=demo&target=swiftui', {}, { why: 'target' }],
      [400, 'another word', 'slug=demo&target=Web', {}, { why: 'target' }],
      [400, 'the target before an unknown slug', 'slug=nope&target=html', {}, { why: 'target' }],
      [404, 'a slug neither open nor on main', 'slug=nope&target=web'],
      [404, 'a slug neither open nor on main, at main', 'slug=nope&target=web&at=main'],
      [404, 'a slug only on main, without at', 'slug=shop&target=web'],
      [404, 'another at', 'slug=demo&target=web&at=HEAD'],
      [413, 'an export past the cap', 'slug=over&target=web&at=main', {}, { why: 'limit' }],
      [200, 'that canvas\'s spec', 'slug=over&target=spec&at=main'],
      [503, 'a canvas whose worktree is on another branch, with no session', 'slug=strayed&target=web'],
      [500, 'a document on main that is no canvas', 'slug=invalid&target=web&at=main'],
      [500, 'a child that fails', 'slug=export-exits&target=web&at=main'],
    ]) {
      const r = await get(q, headers);
      assert.equal(r.status, status, label);
      if (body) assert.deepEqual([r.json, shapeErrors('error-response', r.json)], [body, []], `${label}: its body`);
      else if (status !== 200) assert.equal(r.json, undefined, `${label}: no body`);
    }
    // a run that ended is not kept: the failing export asked again starts a child of its own, and fails again
    assert.equal((await get('slug=export-exits&target=web&at=main')).status, 500, 'a child that fails, asked again');
    assert.equal(S.startsOf('export-exits').length, 2, 'an ended run is not kept: asked again, a new child');
    await until(() => D.dash.out().split('\n').filter((l) => l.includes('canvas export export-exits (web): its child failed (3)')).length === 2, 'why each child failed, in the dashboard\'s log', 10000);
    // two targets of one document asked together: a child each, and each its own files
    const pair = await Promise.all(['web', 'tokens'].map((t) => get(`slug=pair&target=${t}&at=main`)));
    assert.deepEqual(pair.map((r) => [r.status, r.json?.target, r.json?.files]), ['web', 'tokens'].map((t) => [200, t, exportOf(t, marked('export-sleeps-2s'), 'pair').files]), 'two targets asked together: each its own files');
    const post = await request(`${D.url}/api/canvas/export?slug=demo&target=web`, { method: 'POST', headers: { Origin: D.url, 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(post.status, 404, 'a POST past the owner-action guards: 404');
    // a large export runs in a child: the dashboard answers another request while it runs
    let answered = null;
    const slow = get('slug=slow&target=tokens&at=main').then((r) => { answered = r; return r; });
    await until(() => exportChildren(P).length > 0, 'the export\'s child process', 60000);
    const child = exportChildren(P)[0];
    const doc = await request(`${D.url}/api/canvas/doc?slug=shop&at=main`);
    assert.equal(doc.status, 200, 'another request, answered');
    assert.equal(answered, null, 'while the export had not answered');
    assert.ok(alive(child), 'and its child still ran');
    const big = await slow;
    assert.equal(big.status, 200, 'the large export');
    assert.ok(big.json.report.cut.length > 0, 'its web export reached the cap');
    assert.deepEqual(S.logNow(), settled.log, 'exporting writes no log line');
    assert.deepEqual(filesIn(P.dir('demo')), settled.demo, 'nor anything in the canvas\'s folder');
    // past its limit, 30 s from the ask, each sleeping export's child is stopped, 90 s before it would have ended:
    // 503 to every ask, the one that waited first too
    for (const { r, ms } of await Promise.all(sleepers)) {
      assert.equal(r.status, 503, 'the child past its limit: 503');
      assert.equal(r.json, undefined, 'with no body');
      assert.ok(ms > 29000 && ms < 50000, `at its limit, 30 s (${Math.round(ms)} ms)`);
    }
    // whenever each ran, the two asks began one child between them, and it is stopped
    const pids = S.startsOf('export-sleeps');
    for (const m of [...FOUR, 'export-sleeps-e']) assert.ok(S.startsOf(m).every((pid) => !alive(pid)), `${m}: its child is stopped`);
    assert.equal(pids.length, 1, 'two asks of one export, one child');
    assert.match(cliRead(fs.readFileSync, fs, S.starts, 'utf8'), /^export-sleeps \d+ 0$/m, 'the child has no environment');
    assert.ok(!alive(pids[0]), 'the child past its limit is stopped');
  } finally {
    await closeAll();
    await D?.dash.stop();
    S.done();
  }
});
