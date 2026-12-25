// kit-1848: GET /api/canvas/doc and GET /api/canvas/export (canvas@1 §8) while a canvas's newest edits are held
// elsewhere: kept by a stopped dashboard and unreadable (run/canvas/<slug>.held), or held by another dashboard
// (run/canvas/<slug>.lock, a live process's). Each answers 503 with why, never the worktree's older file; a canvas
// nobody holds is served as before. And the command's rule for a link at the worktree's canvas.json, the routes'.
// A real dashboard and real worktrees (test/lib/canvas-saving-fixture.mjs). The page's words are in
// test/canvas-held-edits.page.test.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ART, board, check as saving, closeAll, draw, heard, join, person, project, until } from './lib/canvas-saving-fixture.mjs';
import { request, shapeErrors } from './lib/canvas-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

// what a check left in run/canvas/ goes with it: the next one may use its canvas
const check = (name, fn) => saving(`held edits: ${name}`, async () => {
  try { await fn(); } finally { const B = await board(); for (const slug of ['lock', 'free', 'gone']) for (const x of ['held', 'lock', 'landed']) fs.rmSync(`${B.run(slug)}.${x}`, { force: true }); }
});
// a route's answer for a canvas: its status, the refusal's body, and the first page's name in what it served
const ROUTES = {
  doc: { ask: (url, slug, q = '') => request(`${url}/api/canvas/doc?slug=${slug}${q}`), names: (r) => r.json?.doc?.pages?.[0]?.name },
  export: { ask: (url, slug, q = '') => request(`${url}/api/canvas/export?slug=${slug}&target=web${q}`), names: (r) => /<title>([^<]*)<\/title>/.exec(r.json?.files?.find((f) => f.name.endsWith('.html'))?.text ?? '')?.[1] },
};
const refused = (r, why, what) => {
  assert.deepEqual([r.status, r.json], [503, { why }], `${what}: 503 with why, and no document`);
  assert.deepEqual(shapeErrors('error-response', r.json), [], `${what}: an error-response`);
};
const fileOf = (B, slug) => path.join(B.dir(slug), 'canvas.json');
const docOf = (B, slug) => JSON.parse(cliRead(fs.readFileSync, fs, fileOf(B, slug), 'utf8'));
// the canvas's document with its first page named, a rev on
const newer = (B, slug, name) => { const d = docOf(B, slug); d.rev += 1; d.pages[0].name = name; return d; };
// run/canvas/<slug>.held as a dashboard writes it, its document `doc`
const keptText = (doc) => JSON.stringify({ doc, images: [], folderBytes: 0, saved: 0, disk: 'none', known: [] });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
// a lock as a dashboard's live process (this one) holds it
const LIVE = JSON.stringify({ pid: process.pid, id: 'f00df00df00df00d' });

for (const [route, { ask, names }] of Object.entries(ROUTES)) {
  check(`the ${route} route refuses kept edits that can't be read, and serves them once they can`, async () => {
    const B = await board();
    const slug = `kept-${route}`;
    await B.make(slug);
    const kept = `${B.run(slug)}.held`;
    for (const [what, text] of [['not JSON', '{'], ['not a valid canvas', keptText({ canvas: 1 })]]) {
      put(kept, text);
      refused(await ask(B.url, slug), 'kept', `${route}, kept edits ${what}`);
      assert.equal(cliRead(fs.readFileSync, fs, kept, 'utf8'), text, 'what was kept stays as it was');
      assert.ok(!fs.existsSync(`${B.run(slug)}.lock`), 'and the canvas is left unlocked');
    }
    put(kept, keptText(newer(B, slug, 'Kept over a crash')));
    const r = await ask(B.url, slug);
    assert.equal(r.status, 200, 'kept edits that can be read');
    assert.equal(names(r), 'Kept over a crash', 'are what it serves');
  });

  check(`the ${route} route refuses a canvas another dashboard holds, and serves it once it is let go`, async () => {
    const B = await board();
    const slug = 'lock';
    await B.make(slug);
    const lock = `${B.run(slug)}.lock`;
    put(lock, LIVE);
    refused(await ask(B.url, slug), 'held', `${route}, a live dashboard's lock`);
    // with edits it kept beside it, readable or not: it has the canvas
    for (const text of ['{', keptText(newer(B, slug, 'Theirs'))]) {
      put(`${B.run(slug)}.held`, text);
      refused(await ask(B.url, slug), 'held', `${route}, its lock and what it kept`);
    }
    fs.rmSync(`${B.run(slug)}.held`);
    fs.writeFileSync(fileOf(B, slug), `${JSON.stringify(newer(B, slug, 'Written by the other'), null, 2)}\n`);
    fs.rmSync(lock);
    const r = await ask(B.url, slug);
    assert.deepEqual([r.status, names(r)], [200, 'Written by the other'], 'let go: the file it wrote');
  });

  check(`the ${route} route serves the file of a canvas no dashboard holds, as before`, async () => {
    const B = await board();
    const slug = 'free';
    await B.make(slug);
    fs.writeFileSync(fileOf(B, slug), `${JSON.stringify(newer(B, slug, 'In the file'), null, 2)}\n`);
    const lock = `${B.run(slug)}.lock`;
    // a process that has ended, for a lock a dead dashboard left
    const gone = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
    await new Promise((r) => { gone.on('close', r); });
    for (const [what, text] of [['no lock', null], ["a dead dashboard's lock", JSON.stringify({ pid: gone.pid, start: '1', id: 'f00df00df00df00d' })], ["a canvas command's lock", JSON.stringify({ pid: process.pid, id: 'cli-f00d' })], ['a lock that is not JSON', '{']]) {
      if (text === null) fs.rmSync(lock, { force: true }); else put(lock, text);
      const r = await ask(B.url, slug);
      assert.deepEqual([r.status, names(r)], [200, 'In the file'], what);
    }
    // a command holding it keeps this dashboard from taking kept edits: still never the older file
    put(lock, JSON.stringify({ pid: process.pid, id: 'cli-f00d' }));
    put(`${B.run(slug)}.held`, keptText(newer(B, slug, 'Kept')));
    refused(await ask(B.url, slug), 'kept', "kept edits under a canvas command's lock");
    fs.rmSync(`${B.run(slug)}.held`);
    fs.rmSync(lock);
  });

  check(`the ${route} route says so with the worktree gone too, and not for a landed canvas, another slug or main's`, async () => {
    const B = await board();
    const slug = 'gone';
    await B.make(slug);
    put(`${B.run(slug)}.held`, '{');
    fs.renameSync(B.wt(slug), `${B.wt(slug)}-aside`);
    try {
      refused(await ask(B.url, slug), 'kept', 'no worktree');
      put(`${B.run(slug)}.lock`, LIVE);
      refused(await ask(B.url, slug), 'held', 'no worktree, held');
    } finally { fs.renameSync(`${B.wt(slug)}-aside`, B.wt(slug)); }
    // before the mark below, which a slug off the rule would reach by the same path as the lock
    assert.equal((await ask(B.url, `..%2Fcanvas%2F${slug}`)).status, 404, 'a slug off the slug rule: 404');
    assert.equal((await ask(B.url, slug, '&at=main')).status, 404, "main's: not on main, whoever holds it");
    put(`${B.run(slug)}.landed`, '{}\n');
    assert.deepEqual([(await ask(B.url, slug)).status, (await ask(B.url, slug)).json ?? null], [404, null], 'landed: 404');
    assert.equal((await ask(B.url, 'nosuch')).status, 404, 'a slug that is no canvas: 404');
  });
}

check('two real dashboards: the second says the first holds the canvas, and serves its edits once it has stopped', async () => {
  // a gh that says it was asked, then answers once `go` is there (20 s at most)
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-held-edits-gh-'));
  const [asked, go] = ['asked', 'go'].map((f) => path.join(bin, f));
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n: > '${asked}'\ni=0\nwhile [ ! -e '${go}' ] && [ $i -lt 200 ]; do sleep 0.1; i=$((i + 1)); done\necho PRIVATE\n`, { mode: 0o755 });
  const P = project('canvas-held-edits', { PATH: `${bin}${path.delimiter}${process.env.PATH}`, DEVTEAM_GH_TIMEOUT_MS: '30000' });
  const dashes = [];
  try {
    await P.make('demo');
    const one = await P.start();
    dashes.push(one.dash);
    // another dashboard opens the canvas while the doc route waits for gh: judged again after the wait
    const origin = P.g(['config', '--get', 'remote.origin.url'], P.F.old);
    P.g(['config', 'remote.origin.url', 'https://github.com/acme/site.git'], P.F.old);
    const waited = ROUTES.doc.ask(one.url, 'demo');
    await until(() => fs.existsSync(asked), 'gh asked');
    put(`${P.run('demo')}.lock`, LIVE);
    fs.writeFileSync(go, '');
    refused(await waited, 'held', 'a canvas opened elsewhere while the route waited');
    fs.rmSync(`${P.run('demo')}.lock`);
    P.g(['config', 'remote.origin.url', origin], P.F.old);
    // saving paused (another file staged), so an edit drawn is in the first dashboard alone
    fs.writeFileSync(path.join(P.wt('demo'), 'other.txt'), 'x\n');
    P.g(['add', 'other.txt'], P.wt('demo'));
    const ana = await join(one.url, 'demo', person('p-ana', 'Ana'));
    await draw(ana, docOf(P, 'demo').pages[0].id, 'Drawn in the first');
    await heard(ana, 'paused');
    assert.ok(!P.text('demo').includes('Drawn in the first'), 'the file is behind it');
    const two = await P.start();
    dashes.push(two.dash);
    for (const [route, { ask, names }] of Object.entries(ROUTES)) {
      assert.equal(names(await ask(one.url, 'demo')), 'Drawn in the first', `${route}: the first serves its session's`);
      refused(await ask(two.url, 'demo'), 'held', `${route}: the second`);
    }
    await until(() => fs.existsSync(`${P.run('demo')}.held`), 'kept in run/');
    await closeAll();
    process.kill(one.dash.p.pid, 'SIGKILL');
    await one.dash.stop();
    for (const [route, { ask, names }] of Object.entries(ROUTES)) {
      const r = await ask(two.url, 'demo');
      assert.deepEqual([r.status, names(r)], [200, 'Drawn in the first'], `${route}: the second, once the first has stopped`);
    }
  } finally { await closeAll(); for (const d of dashes) await d.stop(); P.F.done(); fs.rmSync(bin, { recursive: true, force: true }); }
});

check("canvas show and canvas export read the worktree's canvas.json as the routes do, never through a link", async () => {
  const B = await board();
  await B.make('linked');
  const file = fileOf(B, 'linked');
  const plain = cliRead(fs.readFileSync, fs, file, 'utf8');
  const aside = path.join(B.F.old, 'linked-aside.json');
  fs.renameSync(file, aside);
  const dir = B.dir('linked');
  const dirAside = path.join(B.F.old, 'linked-aside');
  const cases = [
    ['a link to a canvas', () => fs.symlinkSync(aside, file)],
    ['a link to nothing', () => fs.symlinkSync(path.join(B.F.old, 'nowhere.json'), file)],
    ['a folder', () => fs.mkdirSync(file)],
    // the canvas's folder a link to one with a plain file in it
    ['its folder a link', () => { fs.renameSync(dir, dirAside); fs.copyFileSync(aside, path.join(dirAside, 'canvas.json')); fs.symlinkSync(dirAside, dir); }, () => { fs.rmSync(dir); fs.rmSync(path.join(dirAside, 'canvas.json')); fs.renameSync(dirAside, dir); }],
  ];
  for (const [what, place, undo = () => fs.rmSync(file, { recursive: true })] of cases) {
    place();
    for (const [args, nothing] of [[['show', 'linked', '--json'], 'nothing is shown'], [['export', 'linked', '--web'], 'nothing exported']]) {
      const r = await B.cli(['canvas', ...args]);
      assert.equal(r.status, 1, `canvas ${args[0]}, ${what}: refused\n${r.text}`);
      assert.equal(r.out, '', `canvas ${args[0]}, ${what}: prints no canvas`);
      assert.ok(r.text.includes(`canvas linked: .worktrees/chore-canvas-linked/${ART}/linked/canvas.json is a link, or reached by one, or not a plain file, so it isn't read: put the canvas's own file there; ${nothing}`), `canvas ${args[0]}, ${what}: says why\n${r.text}`);
    }
    for (const { ask } of Object.values(ROUTES)) assert.equal((await ask(B.url, 'linked')).status, 404, `${what}: the routes don't read it either`);
    undo();
  }
  fs.writeFileSync(file, plain);
  assert.equal(JSON.parse((await B.ok(['canvas', 'show', 'linked', '--json'])).out).at, 'worktree', 'a plain file: shown');
  assert.match((await B.ok(['canvas', 'export', 'linked', '--web'])).text, /document: the worktree's file/, 'a plain file: exported');
  // no folder at all is nothing to refuse: main's is looked for, as before
  fs.renameSync(dir, dirAside);
  const none = await B.cli(['canvas', 'show', 'linked']);
  assert.equal(none.status, 3, `no folder: main's looked for\n${none.text}`);
  assert.match(none.text, /no canvas linked: not in \.worktrees\/chore-canvas-linked and not on main/, 'no folder: says so');
  fs.renameSync(dirAside, dir);
  // .worktrees itself a link, as on a machine that keeps them on another disk: read, by the command as by the routes
  const trees = path.join(B.F.old, '.worktrees');
  const treesAside = path.join(B.F.old, 'worktrees-aside');
  fs.renameSync(trees, treesAside);
  fs.symlinkSync(treesAside, trees);
  try {
    assert.equal(JSON.parse((await B.ok(['canvas', 'show', 'linked', '--json'])).out).at, 'worktree', '.worktrees a link: shown');
    assert.match((await B.ok(['canvas', 'export', 'linked', '--web'])).text, /document: the worktree's file/, '.worktrees a link: exported');
    for (const { ask } of Object.values(ROUTES)) assert.equal((await ask(B.url, 'linked')).status, 200, '.worktrees a link: the routes serve it');
  } finally { fs.rmSync(trees); fs.renameSync(treesAside, trees); }
});
