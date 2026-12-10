// kit-657: the canvas saves (canvas@1 §5, §8; the design's "Where a canvas lives, who commits it"), on a real
// dashboard, a real chore worktree and a bare remote. An edit is in canvas.json within 1 s, committed on
// chore-canvas-<slug> with a trailer per editor and pushed within a minute; a restart reads back what was saved;
// canvas land and canvas show reach the open session through POST /api/canvas/local. The clock is real: waits
// are for a condition, with a deadline. Pauses, origin's guards, the rate and the gh lookup are in
// canvas-saving.pauses.test.mjs; the helpers in lib/canvas-saving-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startDashboard, write } from './lib/kit.mjs';
import { LIMITS, openCanvas, request } from './lib/canvas-fake.mjs';
import { ART, board, check, closeAll, draw, heard, join, person, project, sleep, until } from './lib/canvas-saving-fixture.mjs';

test('canvas A6: an edit is on disk within 1 s and committed and pushed within a minute with each editor\'s name; saving pauses while the branch is moved; canvas land closes the session; a landed, merged and tidied canvas opens again', { timeout: 280000 }, async () => {
  const P = project('canvas-a6');
  let dash = null;
  try {
    await P.make('demo');
    const D = await P.start();
    dash = D.dash;
    const page = JSON.parse(P.text('demo')).pages[0].id;
    const ana = await join(D.url, 'demo', person('p-ana', 'Ana\nEdited-by: Mallory\u0007\u2028x'));
    const ben = await join(D.url, 'demo', person('p-ben', 'Ben'));
    const ben2 = await join(D.url, 'demo', person('p-ben2', 'Ben'));
    const bell = await join(D.url, 'demo', person('p-bell', '\u0007'));
    const view = await join(D.url, 'demo', person('p-vi', 'Vi', 'view'));
    // on disk within 1 s: tried again on a box too loaded to show it, never at a longer bound
    let n = 0;
    const ino = () => fs.statSync(path.join(P.dir('demo'), 'canvas.json')).ino;
    await until(async () => {
      const was = ino();
      const m = await draw(ana, page, `Ana ${++n}`);
      const at = performance.now();
      while (!P.text('demo').includes(`"Ana ${n}"`) && performance.now() - at < 5000) { if (P.text('demo')) JSON.parse(P.text('demo')); await sleep(10); }
      await heard(view, 'saved', (s) => s.rev >= m.rev);
      assert.notEqual(ino(), was, 'a new file renamed over canvas.json, never the old one written in place');
      return performance.now() - at <= 1000;
    }, 'an edit in canvas.json within 1 s');
    assert.deepEqual(fs.readdirSync(P.dir('demo')).sort(), ['artifact.json', 'canvas.json', 'index.html'], 'nothing left beside it');
    const before = P.tip('demo');
    await draw(ben2, page, 'Other Ben');
    await draw(bell, page, 'Bell');
    const last = await draw(ben, page, 'Ben');
    const from = performance.now();
    await until(() => P.tip('demo') !== before && P.g(['show', `${P.tip('demo')}:${ART}/demo/canvas.json`], P.F.old).includes('"Ben"'), 'the commit');
    assert.ok(performance.now() - from > 20000, 'people still drawing are left to it, not committed at each edit');
    assert.ok(performance.now() - from <= 60000, 'committed within a minute');
    const made = P.tip('demo');
    assert.equal(P.body(made), `canvas demo: rev ${last.rev}\n\nEdited-by: Ana Edited-by: Mallory x\nEdited-by: Ben\nEdited-by: p-bell\nEdited-by: Ben`, 'one trailer per editor, control characters removed; none for the View person');
    assert.equal(P.g(['log', '-1', '--format=%an', made], P.F.old), 'devteam canvas');
    await until(() => P.orgTip('demo') === made, 'pushed to the bare remote');
    await P.settled('demo');
    assert.equal(P.g(['status', '--porcelain'], P.wt('demo')), '', 'the worktree is clean at the commit, its page made again');

    // the branch moved: paused, nothing written there, the edits kept; put back: resumed, and written
    P.g(['checkout', '-q', '-b', 'elsewhere'], P.wt('demo'));
    await draw(ana, page, 'While away');
    assert.equal((await heard(ben, 'paused')).why, 'branch-moved');
    await sleep(1200);
    assert.ok(!P.text('demo').includes('While away'), 'nothing written on another branch');
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    await heard(ben, 'resumed');
    await heard(ben, 'saved', (m) => m.rev > last.rev);
    assert.ok(P.text('demo').includes('While away'), 'written once the branch is back');

    for (const how of ['merge', 'squash']) {
      const c = how === 'merge' ? ben : await join(D.url, 'demo', person('p-cy', 'Cy'));
      await draw(c, page, `Last, then ${how}`);
      write(path.join(P.dir('demo'), '.canvas-0123456789abcdef.tmp'), 'left by a crash');
      const landed = P.cli(['canvas', 'land', 'demo']);
      assert.equal((await heard(c, 'closed')).why, 'landed', `${how}: the page is told`);
      assert.equal(await c.closed, 1000, `${how}: and closed`);
      const r = await landed;
      assert.equal(r.status, 0, `canvas land\n${r.text}`);
      assert.equal((await openCanvas(D.url, { slug: 'demo' })).status, 404, `${how}: no page opens it`);
      const tip = P.orgTip('demo');
      assert.ok(P.g(['show', `${tip}:${ART}/demo/canvas.json`], P.F.org).includes(`Last, then ${how}`), `${how}: the last edit landed`);
      assert.match(P.body(tip, P.F.org), how === 'merge' ? /^Edited-by: Ben$/m : /^Edited-by: Cy$/m, `${how}: with its editor's name`);
      P.g(['fetch', '-q', 'origin'], P.F.old);
      if (how === 'merge') P.g(['merge', '-q', '--no-ff', '-m', 'Merge', 'origin/chore-canvas-demo'], P.F.old);
      else { P.g(['merge', '-q', '--squash', 'origin/chore-canvas-demo'], P.F.old); P.g(['commit', '-qm', 'squashed'], P.F.old); }
      P.g(['push', '-q', 'origin', 'main'], P.F.old);
      P.g(['worktree', 'remove', '--force', P.wt('demo')], P.F.old);
      await P.ok(['canvas', 'edit', 'demo']);
      const again = await join(D.url, 'demo');
      const m = await draw(again, page, `Open again after a ${how}`);
      await heard(again, 'saved', (s) => s.rev >= m.rev);
      again.close(1000);
      await again.closed;
      await until(() => P.orgTip('demo') === P.tip('demo') && P.body(P.tip('demo')).startsWith(`canvas demo: rev ${m.rev}`), `${how}: the last page leaving commits and pushes`);
    }
  } finally { await closeAll(); await dash?.stop(); P.F.done(); }
});

// a project whose commit timer never fires, so a commit seen is the last page's leaving or a start's
check('the last page leaving commits; a second dashboard takes nothing from the first; a restart reads back the last saved rev under a new session id, and commits what the last one wrote, with its editor\'s name', async () => {
  const P = project('canvas-restart', { DEVTEAM_CANVAS_COMMIT_MS: '3000000' });
  let dash = null, other = null;
  try {
    await P.make('demo');
    const D = await P.start();
    dash = D.dash;
    const page = JSON.parse(P.text('demo')).pages[0].id;
    const leaves = async (value) => {
      const was = P.tip('demo');
      const c = await join(D.url, 'demo', person('p-ana', 'Ana'));
      const m = await draw(c, page, value);
      c.close(1000);
      await until(() => P.tip('demo') !== was, `${value}: the last page leaving commits`);
      assert.equal(P.body(P.tip('demo')), `canvas demo: rev ${m.rev}\n\nEdited-by: Ana`);
      await until(() => !fs.existsSync(`${P.run('demo')}.lock`), `${value}: and lets the canvas go`);
    };
    await leaves('One');
    // a start on the port in use: it exits, and the first goes on committing and answering
    const key = P.token();
    other = startDashboard(P.F.old, P.F.env({ DEVTEAM_HUB_PORT: String(P.hub) }), ['--port', String(D.port)]);
    await until(() => other.p.exitCode !== null, 'a dashboard on a port in use exits');
    assert.match(other.out(), /EADDRINUSE/);
    assert.equal(P.token(), key, 'the token is the one the first dashboard has');
    await leaves('Two');
    const a = await join(D.url, 'demo', person('p-ana', 'Ana'));
    assert.ok(JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).session?.id, 'canvas show still reaches it');
    // one on a port of its own: the canvas is the first's while a page is on it
    const E = await P.start();
    other = E.dash;
    assert.equal((await openCanvas(E.url, { slug: 'demo' })).status, 503, 'a second dashboard doesn\'t open what the first holds');
    await other.stop();
    const m = await draw(a, page, 'Saved');
    await heard(a, 'saved', (x) => x.rev === m.rev);
    const was = P.tip('demo');
    process.kill(dash.p.pid, 'SIGKILL');
    await dash.stop();
    assert.equal(P.tip('demo'), was, 'stopped before its commit');
    // no dashboard running, its lock left behind: canvas show reads the disk, as with none ever started
    assert.ok(fs.existsSync(`${P.run('demo')}.lock`), 'the dead dashboard\'s lock is still there');
    assert.equal(JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).session, null, 'canvas show with no dashboard: no session');
    const G = await P.start();
    dash = G.dash;
    const doc = (await request(`${G.url}/api/canvas/doc?slug=demo`)).json;
    const b = await join(G.url, 'demo');
    assert.deepEqual([b.messages[0].rev, doc.rev, doc.doc.pages[0].name], [m.rev, m.rev, 'Saved'], 'the last saved rev and document');
    assert.equal(b.messages[0].session, doc.session, 'GET /api/canvas/doc and welcome carry one session id');
    assert.notEqual(b.messages[0].session, a.messages[0].session, 'a new one');
    await until(() => P.tip('demo') !== was, 'the new dashboard commits it');
    assert.equal(P.body(P.tip('demo')), `canvas demo: rev ${m.rev}\n\nEdited-by: Ana`);

    // paused, the page gone, then a crash: the edits are kept, and written once the branch is back
    await P.settled('demo');
    P.g(['checkout', '-q', '--detach', 'origin/main'], P.wt('demo'));
    const held = await draw(b, page, 'Held over a crash');
    await heard(b, 'paused');
    assert.equal(JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).doc.pages[0].name, 'Held over a crash', 'canvas show has it with no canvas in the worktree');
    const late = await join(G.url, 'demo');
    assert.deepEqual([late.messages[0].rev, late.messages[0].paused], [held.rev, { why: 'branch-moved' }], 'and so does a page that opens then');
    await until(() => fs.existsSync(`${P.run('demo')}.held`), 'kept in run/');
    await closeAll();
    process.kill(dash.p.pid, 'SIGKILL');
    await dash.stop();
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    assert.match((await P.cli(['canvas', 'land', 'demo'])).text, /edits kept in .*demo\.held are not in/, 'no landing without them');
    P.g(['checkout', '-q', '--detach', 'origin/main'], P.wt('demo'));
    const H = await P.start();
    dash = H.dash;
    const back = await join(H.url, 'demo');
    assert.equal(back.messages[0].rev, held.rev, 'the next dashboard has them');
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    await until(() => P.text('demo').includes('Held over a crash'), 'written once the branch is back');
    // saved and not committed, then thrown away in the worktree, and a crash: not lost
    const thrown = await draw(back, page, 'Saved, then thrown away');
    await heard(back, 'saved', (x) => x.rev === thrown.rev);
    process.kill(dash.p.pid, 'SIGKILL');
    await dash.stop();
    P.g(['checkout', '-q', '--', '.'], P.wt('demo'));
    const I = await P.start();
    dash = I.dash;
    const kept = await join(I.url, 'demo');
    assert.equal(kept.messages[0].rev, thrown.rev, 'the next dashboard has what was saved');
    await until(() => P.text('demo').includes('Saved, then thrown away'), 'and writes it again');
    kept.close(1000);
    await until(() => !fs.existsSync(`${P.run('demo')}.lock`), 'committed and let go');
    assert.ok(!fs.existsSync(`${P.run('demo')}.held`), 'and no longer kept');

    // a canvas isn't opened from another branch's checkout
    P.g(['checkout', '-q', '--detach'], P.wt('demo'));
    assert.equal((await openCanvas(I.url, { slug: 'demo' })).status, 503, 'off its branch: not opened');
    assert.equal((await request(`${I.url}/api/canvas/doc?slug=demo`)).status, 503, 'nor read');
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    assert.equal((await join(I.url, 'demo')).messages[0].rev, thrown.rev, 'back on it: opened');

    // stopped the usual way (SIGTERM) after a save: the next start commits it, with its editor's name
    const last = await join(I.url, 'demo', person('p-ana', 'Ana'));
    const stopped = await draw(last, page, 'Saved, then stopped');
    await heard(last, 'saved', (x) => x.rev === stopped.rev);
    const before = P.tip('demo');
    await dash.stop();
    const J = await P.start();
    dash = J.dash;
    await join(J.url, 'demo');
    await until(() => P.tip('demo') !== before, 'the next start commits what a stopped one saved');
    assert.equal(P.body(P.tip('demo')), `canvas demo: rev ${stopped.rev}\n\nEdited-by: Ana`);
  } finally { await closeAll(); await other?.stop(); await dash?.stop(); P.F.done(); }
});

check('people who never stop drawing are committed all the same', async () => {
  const B = await board();
  await B.make('shown');
  const page = JSON.parse(B.text('shown')).pages[0].id;
  const c = await join(B.url, 'shown', person('p-ana', 'Ana'));
  const was = B.tip('shown');
  let n = 0;
  await until(async () => { await draw(c, page, `On and on ${++n}`); await sleep(200); return B.tip('shown') !== was; }, 'a commit while the edits go on', 20000);
});

check('pages that come and go at once leave the dashboard serving', async () => {
  const B = await board();
  await B.make('local');
  for (let i = 0; i < 20; i++) { (await join(B.url, 'local')).destroy(); await until(() => !fs.existsSync(`${B.run('local')}.lock`), 'let go'); }
  assert.equal(B.dash.p.exitCode, null, 'still running');
  assert.equal((await request(`${B.url}/api/canvas/doc?slug=local`)).status, 200);
});

// POST /api/canvas/local: one test for each thing it refuses, beside the same request taken
const localAsk = (B, headers = {}, over = {}) => request(`${B.url}/api/canvas/local?slug=${over.slug ?? 'local'}`, { method: over.method ?? 'POST', headers: { 'x-devteam-canvas-token': B.token(), 'Content-Type': 'application/json', ...headers }, body: over.body ?? { by: 'supervisor', do: 'show' } });
const localBoard = async () => { const B = await board(); await B.make('local'); await join(B.url, 'local'); return B; };
for (const [what, headers] of [
  ['Origin', (B) => ({ Origin: B.url })],
  ['Sec-Fetch-Site', () => ({ 'Sec-Fetch-Site': 'same-origin' })],
  ['x-devteam-relay', () => ({ 'x-devteam-relay': '1' })],
  ['x-devteam-person', () => ({ 'x-devteam-person': 'p-a;name=A' })],
  ['x-devteam-level', () => ({ 'x-devteam-level': 'full' })],
]) {
  check(`the local route refuses a request carrying ${what}`, async () => {
    const B = await localBoard();
    assert.equal((await localAsk(B)).status, 200, 'without it: taken');
    assert.equal((await localAsk(B, headers(B))).status, 403, `with ${what}: 403`);
    assert.equal((await localAsk(B, { [what]: '' })).status, 403, `with an empty ${what}: 403`);
  });
}
check('the local route refuses a request without the token in run/canvas-token, which only its owner can read', async () => {
  const B = await localBoard();
  assert.equal((await localAsk(B)).status, 200, 'with it: taken');
  assert.equal(fs.statSync(path.join(B.F.old, 'docs/devteam/run/canvas-token')).mode & 0o777, 0o600);
  for (const t of [null, '', 'x', `${B.token()}0`, [B.token(), B.token()]]) assert.equal((await localAsk(B, { 'x-devteam-canvas-token': t })).status, 403, `${JSON.stringify(t)?.length}: 403`);
});
check('the local route takes POST alone, and its other statuses are the contract\'s', async () => {
  const B = await localBoard();
  for (const method of ['GET', 'PUT', 'DELETE', 'OPTIONS']) assert.equal((await localAsk(B, {}, { method })).status, 404, method);
  await B.make('quiet');
  const none = await localAsk(B, {}, { slug: 'quiet' });
  assert.deepEqual([none.status, none.json], [503, { why: 'no-session' }], 'no page open');
  assert.equal((await localAsk(B, {}, { slug: 'nosuch' })).status, 404);
  assert.equal((await localAsk(B, {}, { slug: '..%2Flocal' })).status, 404);
  write(`${B.run('gone')}.held`, '{}');
  assert.match((await B.cli(['canvas', 'new', 'gone', '--title', 'G', '--summary', 'S'])).text, /edits to an earlier canvas gone are kept/);
  fs.rmSync(`${B.run('gone')}.held`);
  write(`${B.run('quiet')}.landed`, '{}\n');
  const closed = await localAsk(B, {}, { slug: 'quiet' });
  assert.deepEqual([closed.status, closed.json], [423, { why: 'closed' }], 'landed');
  for (const body of ['{', [], { by: 'supervisor' }, { by: 'a b', do: 'show' }, { by: 'supervisor', do: 'delete' }, { by: 'supervisor', do: 'show', x: 1 }]) assert.equal((await localAsk(B, {}, { body })).status, 400, JSON.stringify(body));
  assert.equal((await request(`${B.url}/api/canvas/local?slug=local`, { method: 'POST', headers: { 'x-devteam-canvas-token': B.token() }, body: '', contentLength: LIMITS.localBodyBytes + 1 })).status, 413);
});

check('canvas show --json reaches the open session: its rev, document, people and whether saving is paused', async () => {
  const B = await board();
  await B.make('shown');
  const page = JSON.parse(B.text('shown')).pages[0].id;
  // no page open: the page of an earlier check on 'shown' (people who never stop drawing) has left, and the commit
  // its leaving starts has let the session go (kit-1449: waited for, as that commit can still be running here)
  await until(async () => JSON.parse((await B.ok(['canvas', 'show', 'shown', '--json'])).out).session === null, 'shown: no page open');
  const c = await join(B.url, 'shown', person('p-ana', 'Ana'));
  B.g(['checkout', '-q', '--detach'], B.wt('shown'));
  const m = await draw(c, page, 'Held in memory');
  await heard(c, 'paused');
  const r = JSON.parse((await B.ok(['canvas', 'show', 'shown', '--json'])).out);
  assert.deepEqual([r.rev, r.doc.pages[0].name, r.session?.id, r.session?.paused, r.session?.saved < m.rev], [m.rev, 'Held in memory', c.messages[0].session, { why: 'branch-moved' }, true]);
  assert.deepEqual(r.session.people, [{ id: 'p-ana', name: 'Ana', ids: [] }]);
  assert.match((await B.ok(['canvas', 'show', 'shown'])).out, /1 person on it, .*saving is paused/);
  // land refuses rather than leave the edit behind
  const land = await B.cli(['canvas', 'land', 'shown']);
  assert.notEqual(land.status, 0);
  assert.match(land.text, /saving is paused/);
  B.g(['checkout', '-q', 'chore-canvas-shown'], B.wt('shown'));
  await heard(c, 'resumed');
});

check('canvas land refused by its own checks leaves the pages open', async () => {
  const B = await board();
  await B.make('refused');
  const page = JSON.parse(B.text('refused')).pages[0].id;
  const c = await join(B.url, 'refused', person('p-ana', 'Ana'));
  await draw(c, page, 'Before');
  write(path.join(B.wt('refused'), 'stray.txt'), 'not the canvas\n');
  const r = await B.cli(['canvas', 'land', 'refused']);
  assert.notEqual(r.status, 0);
  assert.match(r.text, /has changes outside .*stray\.txt/);
  fs.rmSync(path.join(B.wt('refused'), 'stray.txt'));
  const m = await draw(c, page, 'After');
  await heard(c, 'saved', (s) => s.rev >= m.rev);
  assert.ok(!c.messages.some((x) => x.t === 'closed'), 'no page was closed');
});

check('canvas land checks again once the session is closed: a file put outside the folder meanwhile is refused, and the canvas opens again', async () => {
  const B = await board();
  await B.make('late');
  const page = JSON.parse(B.text('late')).pages[0].id;
  const c = await join(B.url, 'late', person('p-ana', 'Ana'));
  await draw(c, page, 'Before');
  // land's own git, which puts the file there once the canvas is marked landed
  const real = process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'git')).find((f) => fs.existsSync(f));
  const bin = path.join(B.F.base, 'late-bin');
  write(path.join(bin, 'git'), `#!/bin/sh\n[ -e '${B.run('late')}.landed' ] && : > '${B.wt('late')}/late.txt'\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  const r = await B.cli(['canvas', 'land', 'late'], { PATH: `${bin}${path.delimiter}${process.env.PATH}` });
  assert.notEqual(r.status, 0, r.text);
  assert.match(r.text, /has changes outside .*late\.txt.*Nothing landed/);
  assert.equal((await heard(c, 'closed')).why, 'landed', 'the session was closed by then');
  assert.ok(!fs.existsSync(`${B.run('late')}.landed`), 'the mark is taken away');
  assert.ok(!B.g(['log', '--format=%s', 'refs/heads/chore-canvas-late'], B.F.org).includes('chore-canvas-late:'), 'no landing reached origin');
  fs.rmSync(path.join(B.wt('late'), 'late.txt'));
  const again = await join(B.url, 'late');
  assert.equal(again.messages[0].rev, JSON.parse(B.text('late')).rev, 'a page opens it again, nothing lost');
});
