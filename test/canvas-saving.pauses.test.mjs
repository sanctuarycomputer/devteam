// kit-657: saving pauses while the canvas's branch is moved, staged, midway or gone, and while canvas.json is
// someone else's, and welcome says so; only the canvas reaches origin; a page within its rate stays open when
// the server stood still; a git that never answers holds up no page; a long name is one trailer; the fake says
// welcome.paused as the server does. On a real dashboard, a real chore worktree and a bare remote; the helpers
// in lib/canvas-saving-fixture.mjs, the rest of the saving in canvas-saving.test.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { request, shapeErrors, startCanvasFake } from './lib/canvas-fake.mjs';
import { ART, WAIT, board as shared, check, client, closeAll, draw, heard, join, person, project, sleep, until } from './lib/canvas-saving-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const board = () => shared('canvas-saving-pauses');
// the code a page is closed with, or 'open' if it is still open after `ms` (kit-1447: a limit taken away fails
// its own assertion, not the test's timeout)
const closedWithin = (c, ms = WAIT) => { let t; return Promise.race([c.closed, new Promise((r) => { t = setTimeout(() => r('open'), ms); })]).finally(() => clearTimeout(t)); };

check('saving pauses, and welcome says so, while something else is staged, the worktree is gone or canvas.json is someone else\'s; the edits outlive the last page', async () => {
  const B = await board();
  await B.make('waits');
  const page = JSON.parse(B.text('waits')).pages[0].id;
  const wt = B.wt('waits');
  const file = path.join(B.dir('waits'), 'canvas.json');
  let c = await join(B.url, 'waits', person('p-ana', 'Ana'));
  assert.ok(!c.messages[0].paused, 'welcome while saving: no paused');
  // another git at work for a moment (a checkout midway): nothing is written, and nobody is told of a pause
  const busy = path.join(B.F.old, '.git/worktrees/chore-canvas-waits/index.lock');
  write(busy, '');
  const brief = await draw(c, page, 'Meanwhile');
  await sleep(1000);
  assert.ok(!B.text('waits').includes('Meanwhile'), 'nothing written while a git holds the index');
  fs.rmSync(busy);
  await heard(c, 'saved', (s) => s.rev === brief.rev);
  assert.ok(!c.messages.some((m) => m.t === 'paused'), 'no pause for a moment\'s wait');
  const cases = [
    ['index-dirty', () => write(busy, ''), async () => { assert.match((await B.ok(['canvas', 'show', 'waits'])).out, /index\.lock .*left by one that stopped; delete \.git\/worktrees\/chore-canvas-waits\/index\.lock/, 'show names the lock, and the way out'); fs.rmSync(busy); }],
    ['index-dirty', () => { B.g(['config', 'remote.planted.promisor', 'true'], B.F.old); fs.utimesSync(path.join(path.dirname(busy), 'index'), new Date(), new Date()); }, () => B.g(['config', '--unset', 'remote.planted.promisor'], B.F.old)],
    ['index-dirty', () => { write(path.join(wt, 'other.txt'), 'x\n'); B.g(['add', 'other.txt'], wt); }, () => { B.g(['reset', '-q', '--', 'other.txt'], wt); fs.rmSync(path.join(wt, 'other.txt')); }],
    ['index-dirty', () => write(path.join(B.F.old, '.git/worktrees/chore-canvas-waits/MERGE_HEAD'), `${B.tip('waits')}\n`), () => fs.rmSync(path.join(B.F.old, '.git/worktrees/chore-canvas-waits/MERGE_HEAD'))],
    ['worktree-gone', () => fs.renameSync(wt, `${wt}-aside`), () => fs.renameSync(`${wt}-aside`, wt)],
    ['branch-moved', () => { const d = JSON.parse(B.text('waits')); d.pages[0].name = 'By hand'; fs.writeFileSync(file, JSON.stringify(d)); }, () => B.g(['checkout', '-q', '--', `${ART}/waits/canvas.json`], wt)],
    // committed there by someone else: putting the file back gives their text again, so it is deleted
    ['branch-moved', () => { const d = JSON.parse(B.text('waits')); d.pages[0].name = 'By hand'; fs.writeFileSync(file, JSON.stringify(d)); B.g(['commit', '-qam', 'by hand'], wt); }, () => fs.rmSync(file)],
  ];
  for (const [i, [why, upset, mend]] of cases.entries()) {
    const first = await draw(c, page, `Before ${why} ${i}.`);
    await heard(c, 'saved', (s) => s.rev >= first.rev);
    await until(() => B.body(B.tip('waits')).startsWith(`canvas waits: rev ${first.rev}`), `${why}: committed first`);
    await B.settled('waits');
    upset();
    const m = await draw(c, page, `During ${why} ${i}.`);
    assert.equal((await heard(c, 'paused')).why, why);
    // another canvas goes on saving and committing while this one is paused
    if (i === 3) {
      await B.make('other');
      const o = await join(B.url, 'other', person('p-bo', 'Bo'));
      const om = await draw(o, JSON.parse(B.text('other')).pages[0].id, 'Elsewhere');
      await until(() => B.body(B.tip('other')) === `canvas other: rev ${om.rev}\n\nEdited-by: Bo`, 'another canvas commits while this one is paused');
      o.close(1000);
      await o.closed;
    }
    assert.ok(!B.text('waits').includes(`During ${why} ${i}.`), `${why}: not written`);
    if (why === 'branch-moved') assert.equal(JSON.parse(B.text('waits')).pages[0].name, 'By hand', 'someone else\'s canvas.json is not written over');
    // the last page leaves, and another opens: the edit is still there, and welcome says saving is paused
    c.close(1000);
    await c.closed;
    await sleep(300);
    c = await join(B.url, 'waits', person('p-ana', 'Ana'));
    assert.deepEqual([c.messages[0].rev, c.messages[0].paused], [m.rev, { why }], `${why}: welcome`);
    assert.deepEqual(shapeErrors('welcome', c.messages[0]), []);
    await mend();
    await heard(c, 'resumed');
    await until(() => B.text('waits').includes(`During ${why} ${i}.`), `${why}: written once it is put right`);
    await until(() => B.body(B.tip('waits')) === `canvas waits: rev ${m.rev}\n\nEdited-by: Ana`, `${why}: and committed`);
    assert.ok(!(await join(B.url, 'waits')).messages[0].paused, `${why}: a page that connects now isn't told paused`);
  }
});

check('only the canvas reaches origin: no commit or file outside it, no hook or push url of the repository\'s; a push that failed is tried again', async () => {
  const B = await board();
  await B.make('pushes');
  const page = JSON.parse(B.text('pushes')).pages[0].id;
  const wt = B.wt('pushes');
  const ran = path.join(B.F.base, 'hook-ran');
  for (const h of ['pre-commit', 'post-commit', 'pre-push', 'reference-transaction', 'post-index-change']) { write(path.join(B.F.old, '.git/hooks', h), `#!/bin/sh\necho ${h} >> '${ran}'\n`); fs.chmodSync(path.join(B.F.old, '.git/hooks', h), 0o755); }
  write(path.join(B.dir('pushes'), 'notes.txt'), 'not the canvas\'s\n');
  const c = await join(B.url, 'pushes', person('p-ana', 'Ana'));
  const committed = async (value) => { const m = await draw(c, page, value); await until(() => B.body(B.tip('pushes')).startsWith(`canvas pushes: rev ${m.rev}`), `${value}: committed`); return B.tip('pushes'); };
  const one = await committed('One');
  await until(() => B.orgTip('pushes') === one, 'pushed');
  assert.ok(!fs.existsSync(ran), 'no hook ran');
  assert.ok(!B.g(['ls-tree', '-r', '--name-only', one, '--', `${ART}/pushes/`], B.F.old).includes('notes.txt'), 'a file the canvas doesn\'t know is not committed');
  for (const h of fs.readdirSync(path.join(B.F.old, '.git/hooks'))) if (!h.endsWith('.sample')) fs.rmSync(path.join(B.F.old, '.git/hooks', h));
  // another push url: committed, not pushed to either, said by show; taken away, pushed
  const evil = path.join(B.F.base, 'evil.git');
  B.g(['init', '-q', '--bare', evil], B.F.base);
  B.g(['config', 'remote.origin.pushurl', evil], B.F.old);
  const two = await committed('Two');
  const failed = () => B.ok(['canvas', 'show', 'pushes', '--json']).then((r) => JSON.parse(r.out).session?.commit?.error);
  await until(async () => /pushurl/.test(await failed() ?? ''), 'show says why it isn\'t pushed');
  assert.deepEqual([B.orgTip('pushes'), B.g(['for-each-ref'], evil)], [one, ''], 'pushed nowhere');
  B.g(['config', '--unset', 'remote.origin.pushurl'], B.F.old);
  await until(() => B.orgTip('pushes') === two, 'pushed later, with no new edit');
  // a commit on origin's branch that this one lacks
  const theirs = B.g(['-c', 'user.name=x', '-c', 'user.email=x@example.com', 'commit-tree', `${two}^{tree}`, '-p', two, '-m', 'theirs'], B.F.org);
  B.g(['update-ref', 'refs/heads/chore-canvas-pushes', theirs], B.F.org);
  await committed('Over theirs');
  await until(async () => /which .* lacks/.test(await failed() ?? ''), 'show says origin has more');
  assert.equal(B.orgTip('pushes'), theirs, 'a commit on origin is never pushed over');
  B.g(['update-ref', 'refs/heads/chore-canvas-pushes', two], B.F.org);
  const three = B.tip('pushes');
  await until(() => B.orgTip('pushes') === three, 'pushed once it is gone');
  // a session's own commit on the branch, outside the folder
  await B.settled('pushes');
  write(path.join(wt, 'secret.txt'), 'x\n');
  B.g(['add', 'secret.txt'], wt);
  B.g(['commit', '-qm', 'not the canvas'], wt);
  await committed('Three');
  await until(async () => /outside .*secret\.txt/.test(await failed() ?? ''), 'show says what stops the push');
  assert.equal(B.orgTip('pushes'), three, 'the commit outside the folder never reaches origin');
});

check('a checkout while canvas save is at work leaves that checkout\'s index and page alone; the commit stands on the branch', async () => {
  // canvas save held for 5 s just after its commit, while the worktree moves to another branch
  const P = project('canvas-save-hold', { DEVTEAM_CANVAS_COMMIT_MS: '1500', DEVTEAM_TEST: '1', DEVTEAM_TEST_CANVAS_SAVE_HOLD_MS: '5000' });
  let dash = null;
  try {
    await P.make('held');
    const D = await P.start();
    dash = D.dash;
    const wt = P.wt('held');
    const pageFile = path.join(P.dir('held'), 'index.html');
    const before = cliRead(fs.readFileSync, fs, pageFile, 'utf8');
    const c = await join(D.url, 'held', person('p-ana', 'Ana'));
    const was = P.tip('held');
    const m = await draw(c, JSON.parse(P.text('held')).pages[0].id, 'Mid-save');
    await until(() => P.tip('held') !== was, 'committed on the branch');
    // someone checks out another branch, at the commit before (its index and page are the old ones)
    P.g(['checkout', '-q', '-f', '-b', 'side', was], wt);
    await until(async () => JSON.parse((await P.ok(['canvas', 'show', 'held', '--json'])).out).session?.commit?.head === P.tip('held'), 'canvas save done');
    assert.equal(P.body(P.tip('held')), `canvas held: rev ${m.rev}\n\nEdited-by: Ana`, 'the commit stands on the branch');
    assert.equal(P.g(['diff-index', '--cached', '--name-only', 'HEAD'], wt), '', 'nothing staged in the other branch\'s index');
    assert.equal(cliRead(fs.readFileSync, fs, pageFile, 'utf8'), before, 'the page in that checkout not written');
  } finally { await closeAll(); await dash?.stop(); P.F.done(); }
});

check('a page within its rate stays open when the server stood still; one over it is closed', async () => {
  const B = await board();
  await B.make('stall');
  const page = JSON.parse(B.text('stall')).pages[0].id;
  const c = await join(B.url, 'stall', person('p-ana', 'Ana'));
  await draw(c, page, 'Before');
  const as = client();
  // 10 edits a second for 4 s, while the dashboard is stopped
  process.kill(B.dash.p.pid, 'SIGSTOP');
  try { for (let seq = 1; seq <= 40; seq++) { c.send({ t: 'edit', client: as, seq, ops: [{ op: 'set', id: page, prop: 'name', value: `Drag ${seq}` }] }); await sleep(100); } } finally { process.kill(B.dash.p.pid, 'SIGCONT'); }
  const end = await Promise.race([c.next((m) => m.ack?.client === as && m.ack.seq === 40, WAIT), c.closed]);
  assert.equal(end?.ack?.seq, 40, `every edit applied, the page still open (${JSON.stringify(end)})`);
  await sleep(6500); // what the stall allowed has run out
  c.raw(Buffer.concat(Array.from({ length: 120 }, () => c.build(Buffer.from('{"t":"x"}')))));
  assert.equal(await closedWithin(c), 1008, '120 at once, with no stall');
  // a stall with the page silent: what it allowed is spent by a burst, and not given again the next second
  const d = await join(B.url, 'stall', person('p-ana', 'Ana'));
  process.kill(B.dash.p.pid, 'SIGSTOP');
  try { await sleep(4000); } finally { process.kill(B.dash.p.pid, 'SIGCONT'); }
  const burst = (n) => d.raw(Buffer.concat(Array.from({ length: n }, () => d.build(Buffer.from('{"t":"x"}')))));
  burst(110);
  assert.equal(await Promise.race([d.closed, sleep(1200).then(() => 'open')]), 'open', '110 at once, just after the stall');
  burst(120);
  assert.equal(await closedWithin(d), 1008, '120 more a second later: the stall\'s share was spent');
});

check('a page open long before a short stall is owed the stall, not its time open', async () => {
  // kit-1447: a page's share is the stall's, however long the page was open before it
  const B = await board();
  await B.make('short');
  const c = await join(B.url, 'short', person('p-ana', 'Ana'));
  await sleep(6000);
  process.kill(B.dash.p.pid, 'SIGSTOP');
  try { await sleep(500); } finally { process.kill(B.dash.p.pid, 'SIGCONT'); }
  c.raw(Buffer.concat(Array.from({ length: 120 }, () => c.build(Buffer.from('{"t":"x"}')))));
  assert.equal(await closedWithin(c), 1008, '120 at once after half a second\'s stall, from a page open 6 s');
});

check('a git that never answers holds up no page\'s document', async () => {
  const F = project('canvas-slow-git', { DEVTEAM_GH_TIMEOUT_MS: '1000' });
  let dash = null;
  try {
    await F.make('demo');
    const real = process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'git')).find((f) => fs.existsSync(f));
    write(path.join(F.F.base, 'bin', 'git'), `#!/bin/sh\n[ "$1 $2 $3" = "config --get remote.origin.url" ] && [ -e '${F.F.base}/hang' ] && exec sleep 100\nexec '${real}' "$@"\n`);
    fs.chmodSync(path.join(F.F.base, 'bin', 'git'), 0o755);
    const D = await F.start({ PATH: `${path.join(F.F.base, 'bin')}${path.delimiter}${process.env.PATH}` });
    dash = D.dash;
    write(path.join(F.F.base, 'hang'), '');
    const got = await Promise.race([request(`${D.url}/api/canvas/doc?slug=demo`), sleep(30000)]);
    assert.deepEqual([got?.status, got?.json?.repo], [200, { name: null, public: null }]);
  } finally { await dash?.stop(); F.F.done(); }
});

check('a long name is one trailer, whole', async () => {
  const B = await board();
  await B.make('named');
  const c = await join(B.url, 'named', person('p-long', '\u270f'.repeat(40)));
  const m = await draw(c, JSON.parse(B.text('named')).pages[0].id, 'Named');
  await until(() => B.body(B.tip('named')).startsWith(`canvas named: rev ${m.rev}`), 'committed');
  // 80 bytes of JSON, as the session cuts a name: one line, no character split
  assert.equal(B.body(B.tip('named')), `canvas named: rev ${m.rev}\n\nEdited-by: ${'\u270f'.repeat(26)}`);
});

check('the fake says welcome.paused as the server does', async () => {
  const doc = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p1', name: 'Page 1', children: [] }], nodes: {} };
  const fake = await startCanvasFake({ canvases: { demo: doc } });
  try {
    assert.ok(!('paused' in (await join(fake.url, 'demo')).messages[0]), 'saving: no key');
    fake.pause('demo', 'index-dirty');
    const w = (await join(fake.url, 'demo')).messages[0];
    assert.deepEqual([w.paused, shapeErrors('welcome', w)], [{ why: 'index-dirty' }, []]);
    assert.notDeepEqual(shapeErrors('welcome', { ...w, paused: { why: 'tired' } }), [], 'a why the contract doesn\'t have');
    assert.deepEqual(shapeErrors('welcome', { ...w, paused: null }), [], 'null reads as not paused');
    fake.resume('demo');
    assert.ok(!('paused' in (await join(fake.url, 'demo')).messages[0]), 'resumed: no key');
  } finally { await closeAll(); await fake.close(); }
});
