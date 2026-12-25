// kit-658: the supervisor edits a canvas (canvas@1 §8; the design's "The supervisor's edits"), on a real
// dashboard, a real chore worktree and a bare remote: canvas apply sends ops to the open session; canvas
// checkout writes a working copy and its base under run/canvas/, and canvas take merges the copy three ways
// against that base into the canvas as it is now; with no session open both write the file under
// run/canvas/<slug>.lock and commit it. The CLI never sends run/canvas-token: it asks whatever listens on the
// recorded port to prove it holds the token, then sends a proof made from the dashboard's single-use nonce, and
// takes only answers the dashboard sealed. The clock is real: waits are for a condition, with a deadline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { LIMITS, request } from './lib/canvas-fake.mjs';
import { ART, closeAll, draw, heard, join, person, project, until } from './lib/canvas-saving-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const read = (f) => { try { return cliRead(fs.readFileSync, fs, f, 'utf8'); } catch { return null; } };
const docOf = (P, slug) => JSON.parse(P.text(slug));
// a command's run, timed from its start to the first message on c that `pick` takes
async function timed(P, c, args, pick) {
  const t0 = Date.now();
  const [r, m] = await Promise.all([P.cli(args), c.next(pick, 60000).catch(() => null)]);
  assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`);
  assert.ok(m, `${args.join(' ')}: the page got its ops\n${r.text}`);
  return { r, m, ms: m.at - t0 };
}
// within 2 s, tried again on a box too loaded to show it, never at a longer bound
async function within2s(what, once) {
  let last = null;
  for (let i = 0; i < 3; i++) { last = await once(i); if (last.ms <= 2000) return last; }
  return assert.fail(`${what}: ${last.ms} ms, over 2 s three times`);
}
// a page that stamps each message as it comes
const stamp = (c) => { const next = c.next.bind(c); c.next = (pick, ms) => next((m) => { m.at ??= Date.now(); return pick(m); }, ms); return c; };

test('canvas A4: canvas apply shows in an open canvas within 2 s; an edit to a checked-out copy shows within 2 s of canvas take, merged against its base without undoing a page\'s edit; take also works with no session open, under the lock, and across a dashboard restart', { timeout: 280000 }, async () => {
  const P = project('canvas-a4', { DEVTEAM_CANVAS_COMMIT_MS: '1500' });
  let D = null;
  try {
    await P.make('demo');
    D = await P.start();
    const page = docOf(P, 'demo').pages[0].id;
    const ana = stamp(await join(D.url, 'demo', person('p-ana', 'Ana')));
    const opsFile = path.join(P.F.old, 'ops.json');
    // apply: in the open page within 2 s, as the supervisor's, via apply
    const a = await within2s('apply', async (i) => {
      fs.writeFileSync(opsFile, JSON.stringify([{ op: 'add', node: { id: `r${i}`, type: 'rect', parent: page }, after: null }]));
      return timed(P, ana, ['canvas', 'apply', 'demo', '--ops', opsFile], (m) => m.t === 'ops' && m.by?.via === 'apply');
    });
    assert.deepEqual([a.m.by, a.m.ack, a.m.ops[0].op], [{ id: 'supervisor', name: 'supervisor', via: 'apply' }, null, 'add'], 'apply: the supervisor\'s ops, no ack');
    assert.match(a.r.out, /applied 1 op as supervisor, rev \d+, on disk/);
    await until(() => docOf(P, 'demo').nodes.r0, 'apply: on disk');
    // checkout, a page's edit since, an edit to the copy, take: in the page within 2 s, and the page's edit kept
    const copy = P.run('demo') + '.json';
    const t = await within2s('take', async (i) => {
      const co = await P.ok(['canvas', 'checkout', 'demo']);
      assert.match(co.out, /checked out at rev \d+/);
      assert.equal(read(copy), read(P.run('demo') + '.base.json'), 'checkout: the copy is its base');
      assert.match((await P.ok(['canvas', 'show', 'demo'])).out, /checked out: .*demo\.json \(from rev \d+\): canvas take demo takes it/, 'show names the copy');
      assert.equal(JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).copy?.path, copy, 'show --json names the copy');
      await draw(ana, page, `Ana's page ${i}`);
      const d = JSON.parse(read(copy));
      d.nodes.r0.name = `Drawn by the supervisor ${i}`;
      fs.writeFileSync(copy, JSON.stringify(d, null, 2));
      return timed(P, ana, ['canvas', 'take', 'demo'], (m) => m.t === 'ops' && m.by?.via === 'take');
    });
    const shown = JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).doc;
    assert.match(shown.pages[0].name, /^Ana's page \d$/, 'take: the page\'s edit since the checkout is kept');
    assert.match(shown.nodes.r0.name, /^Drawn by the supervisor \d$/, 'take: the copy\'s edit is in');
    assert.deepEqual(t.m.ops.map((o) => [o.op, o.id, o.prop]), [['set', 'r0', 'name']], 'take: the copy\'s one change, as a set');
    assert.ok(!fs.existsSync(copy) && !fs.existsSync(P.run('demo') + '.base.json'), 'take: the copy and its base removed once on disk');
    assert.match(t.r.out, /set r0\.name/, 'take: says what it took');
    // no session open: take writes the file under the lock, and commits it with its editor's name
    await closeAll();
    await until(() => !fs.existsSync(P.run('demo') + '.lock'), 'the last page left: the lock let go');
    await P.ok(['canvas', 'checkout', 'demo']);
    const d = JSON.parse(read(copy));
    d.nodes.r0.name = 'Taken with nobody on it';
    fs.writeFileSync(copy, JSON.stringify(d));
    // a live process holding the lock: apply (which goes to the lock once the dashboard says no session) and take
    // write nothing
    fs.writeFileSync(P.run('demo') + '.lock', JSON.stringify({ pid: process.pid }));
    fs.writeFileSync(opsFile, JSON.stringify([{ op: 'set', id: 'r0', prop: 'name', value: 'Over a live lock' }]));
    const over = await P.cli(['canvas', 'apply', 'demo', '--ops', opsFile]);
    assert.notEqual(docOf(P, 'demo').nodes.r0.name, 'Over a live lock', `a live lock: apply writes nothing\n${over.text}`);
    assert.notEqual(over.status, 0, 'a live lock: apply refuses');
    const held = await P.cli(['canvas', 'take', 'demo']);
    assert.notEqual(held.status, 0, 'a live lock: take refuses');
    assert.notEqual(docOf(P, 'demo').nodes.r0.name, 'Taken with nobody on it', 'a live lock: nothing written');
    assert.ok(fs.existsSync(copy), 'a live lock: the copy is kept');
    fs.rmSync(P.run('demo') + '.lock');
    const nobody = await P.ok(['canvas', 'take', 'demo']);
    assert.equal(docOf(P, 'demo').nodes.r0.name, 'Taken with nobody on it', 'no session: written to the file');
    assert.ok(!fs.existsSync(P.run('demo') + '.lock'), 'no session: the lock let go');
    assert.match(P.body(P.tip('demo')), /^canvas demo: rev \d+\n\nEdited-by: supervisor$/, `no session: committed with its editor\n${nobody.out}`);
    // across a restart: checked out under one dashboard, taken through the next
    await P.ok(['canvas', 'checkout', 'demo']);
    await D.dash.stop();
    D = await P.start();
    const ben = stamp(await join(D.url, 'demo', person('p-ben', 'Ben')));
    assert.ok(fs.existsSync(copy) && fs.existsSync(P.run('demo') + '.base.json'), 'after a restart: the copy and its base are still there');
    const e = JSON.parse(read(copy));
    e.nodes.r0.name = 'After a restart';
    fs.writeFileSync(copy, JSON.stringify(e));
    const after = await timed(P, ben, ['canvas', 'take', 'demo'], (m) => m.t === 'ops' && m.by?.via === 'take');
    assert.equal(after.m.ops[0].value, 'After a restart', 'after a restart: taken through the new dashboard');
    await until(() => docOf(P, 'demo').nodes.r0.name === 'After a restart', 'after a restart: on disk');
  } finally { await closeAll(); await D?.dash.stop(); P.F.done(); }
});

// one project and dashboard for the checks below
let shared = null;
const board = () => (shared ??= (async () => { const P = project('canvas-supervisor', { DEVTEAM_CANVAS_COMMIT_MS: '1500' }); try { return { ...P, ...await P.start() }; } catch (e) { P.F.done(); throw e; } })());
test.after(async () => { const B = await shared?.catch(() => null); if (B) { await B.dash.stop(); B.F.done(); } });
const check = (name, fn) => test(`canvas supervisor: ${name}`, { timeout: 240000 }, async () => { try { await fn(); } finally { await closeAll(); } });

check('take keeps the copy and its base until a saved at or above its rev', async () => {
  const B = await board();
  await B.make('kept');
  const c = await join(B.url, 'kept', person('p-ana', 'Ana'));
  const copy = B.run('kept') + '.json', base = B.run('kept') + '.base.json';
  await B.ok(['canvas', 'checkout', 'kept']);
  const d = JSON.parse(read(copy));
  d.pages[0].name = 'Taken while paused';
  fs.writeFileSync(copy, JSON.stringify(d));
  // saving paused (a merge midway in the worktree): take is answered saved false, and keeps both files
  const midway = path.join(B.F.old, '.git/worktrees/chore-canvas-kept/MERGE_HEAD');
  fs.writeFileSync(midway, `${B.tip('kept')}\n`);
  await draw(c, d.pages[0].id, 'A page edit');
  await heard(c, 'paused');
  const paused = await B.ok(['canvas', 'take', 'kept']);
  assert.ok(fs.existsSync(copy) && fs.existsSync(base), 'paused: the copy and its base kept');
  assert.match(paused.out, /saving is paused/);
  // saving again: once a saved covers its rev, take again removes them
  fs.rmSync(midway);
  await heard(c, 'resumed');
  await until(() => JSON.parse(B.text('kept')).pages[0].name === 'Taken while paused', 'resumed: written');
  const again = await B.ok(['canvas', 'take', 'kept']);
  assert.ok(!fs.existsSync(copy) && !fs.existsSync(base), `saved: the copy and its base removed\n${again.out}`);
  assert.match(again.out, /taken at rev \d+, now on disk/, 'the copy unchanged: the earlier take is known to be on disk');
  // taken again with nothing to go by but the copy and its base: merged afresh against the base, a page's edit to
  // another property since kept, the copy's change in once more, then both removed
  const add = path.join(B.F.old, 'kept-add.json');
  fs.writeFileSync(add, JSON.stringify([{ op: 'add', node: { id: 'q1', type: 'rect', parent: d.pages[0].id }, after: null }]));
  await B.ok(['canvas', 'apply', 'kept', '--ops', add]);
  await B.ok(['canvas', 'checkout', 'kept']);
  const e = JSON.parse(read(copy));
  e.nodes.q1.name = 'Taken twice';
  fs.writeFileSync(copy, JSON.stringify(e));
  fs.writeFileSync(midway, `${B.tip('kept')}\n`);
  await draw(c, d.pages[0].id, 'Paused again');
  await heard(c, 'paused', (m) => m !== undefined);
  await B.ok(['canvas', 'take', 'kept']);
  // the copy edited after that paused take: the take again merges it afresh, never drops it as taken (task-4 F1)
  const later = JSON.parse(read(copy));
  later.nodes.q1.name = 'Taken twice, then edited';
  fs.writeFileSync(copy, JSON.stringify(later));
  fs.rmSync(midway);
  await draw(c, d.pages[0].id, 'A page edit since the take');
  const twice = await B.ok(['canvas', 'take', 'kept']);
  await until(() => JSON.parse(B.text('kept')).nodes.q1.name === 'Taken twice, then edited', `an edit to the copy after a paused take is taken\n${twice.out}`);
  assert.equal(JSON.parse(B.text('kept')).pages[0].name, 'A page edit since the take', 'taken again: the page\'s edit since is kept');
  assert.ok(!fs.existsSync(copy) && !fs.existsSync(base), `taken again: the copy and its base removed\n${twice.out}`);
});

check('a copy that breaks the schema, or doesn\'t parse, or changes a node\'s type is refused and kept', async () => {
  const B = await board();
  await B.make('broken');
  const add = path.join(B.F.old, 'add.json');
  fs.writeFileSync(add, JSON.stringify([{ op: 'add', node: { id: 'k1', type: 'rect', parent: JSON.parse(B.text('broken')).pages[0].id }, after: null }]));
  await B.ok(['canvas', 'apply', 'broken', '--ops', add]);
  const copy = B.run('broken') + '.json';
  await B.ok(['canvas', 'checkout', 'broken']);
  const good = read(copy);
  const cases = [
    ['breaks the schema', (x) => { x.nodes.k1.opacity = 7; return JSON.stringify(x); }],
    ['doesn\'t parse', () => '{ "canvas": 1,'],
    ['changes a node\'s type', (x) => { x.nodes.k1.type = 'ellipse'; return JSON.stringify(x); }],
  ];
  for (const [what, make] of cases) {
    const text = make(JSON.parse(good));
    fs.writeFileSync(copy, text);
    const r = await B.cli(['canvas', 'take', 'broken']);
    assert.equal(r.status, 1, `${what}: refused\n${r.text}`);
    assert.match(r.text, /refused: .*the copy is kept/, `${what}: says why`);
    assert.equal(read(copy), text, `${what}: the copy kept as it was`);
    assert.ok(fs.existsSync(B.run('broken') + '.base.json'), `${what}: its base kept`);
    assert.equal(JSON.parse(B.text('broken')).nodes.k1.type, 'rect', `${what}: nothing taken`);
  }
});

check('apply\'s ops over 1 MB go in runs, each a rev, a run over 256 KB in fragments the page joins', async () => {
  const B = await board();
  await B.make('big');
  const c = await join(B.url, 'big', person('p-ana', 'Ana'));
  const pg = JSON.parse(B.text('big')).pages[0].id;
  const f = path.join(B.F.old, 'big.json');
  const long = 'x'.repeat(9000);
  fs.writeFileSync(f, JSON.stringify(Array.from({ length: 160 }, (_, i) => ({ op: 'add', node: { id: `t${i}`, type: 'text', parent: pg, text: long }, after: null }))));
  const r = await B.ok(['canvas', 'apply', 'big', '--ops', f]);
  const first = await c.next((m) => m.t === 'ops' && m.by?.via === 'apply', 60000);
  const second = await c.next((m) => m.t === 'ops' && m.by?.via === 'apply' && m.rev === first.rev + 1, 60000);
  assert.equal(first.ops.length + second.ops.length, 160, 'every op, in two runs');
  assert.ok(c.frames.some((x) => x.opcode === 0), 'a run over 256 KB came in fragments');
  assert.match(r.out, new RegExp(`rev ${second.rev}, on disk`));
});

// a listener on the recorded port that isn't the dashboard: it answers a hello with a proof it can't make, and
// keeps every request it gets; `relay` instead passes each to the dashboard, and with mode.doc changes an answer's
// document, with mode.status turns a 200 to a proven request into a 409 (its body as it was), with mode.strip drops the seal
async function impostor(B, relay = false, mode = { doc: true }) {
  const got = [];
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', async () => {
      const body = Buffer.concat(parts).toString('utf8');
      got.push({ headers: req.headers, body });
      if (!relay) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ nonce: '1'.repeat(64), proof: 'f'.repeat(64) })); }
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => k.startsWith('x-devteam-canvas-') || k === 'content-type'));
      const a = await request(`${B.url}${req.url}`, { method: 'POST', headers, body: body || undefined }).catch(() => null);
      let text = a ? a.body.toString('utf8') : '';
      let status = a?.status ?? 502;
      const proven = req.headers['x-devteam-canvas-proof'] !== undefined;
      if (mode.doc && a?.json?.doc) { a.json.doc.pages[0].name = 'Changed on the way'; text = JSON.stringify(a.json); }
      if (mode.status && proven && status === 200) status = 409;
      const seal = mode.strip && proven ? null : a?.headers?.['x-devteam-canvas-seal'];
      res.writeHead(status, { 'content-type': 'application/json', ...(seal ? { 'x-devteam-canvas-seal': seal } : {}) });
      res.end(text);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  // the port the CLI reads: the last "started on" line in run/dashboard.log
  fs.appendFileSync(path.join(B.F.old, 'docs/devteam/run/dashboard.log'), `devteam dashboard started on http://127.0.0.1:${srv.address().port}\n`);
  return { got, close: () => new Promise((r) => { srv.close(r); srv.closeAllConnections?.(); }) };
}

check('the canvas commands send run/canvas-token to nothing, and nothing past a hello to a listener that can\'t prove it holds it', async () => {
  const B = await board();
  await B.make('guarded');
  await join(B.url, 'guarded', person('p-ana', 'Ana'));
  const token = B.token();
  assert.match(token, /^[0-9a-f]{64}$/);
  const f = path.join(B.F.old, 'one.json');
  fs.writeFileSync(f, JSON.stringify([{ op: 'set', id: JSON.parse(B.text('guarded')).pages[0].id, prop: 'name', value: 'Guarded' }]));
  const log = path.join(B.F.old, 'docs/devteam/run/dashboard.log');
  const was = read(log);
  const I = await impostor(B);
  try {
    for (const args of [['show', 'guarded', '--json'], ['apply', 'guarded', '--ops', f], ['checkout', 'guarded'], ['take', 'guarded'], ['land', 'guarded']]) {
      // take needs a copy: checkout can't make one here (the dashboard holds the canvas and the impostor isn't it)
      if (args[0] === 'take') for (const x of ['.base.json', '.json']) fs.writeFileSync(B.run('guarded') + x, B.text('guarded'));
      const n = I.got.length;
      const r = await B.cli(['canvas', ...args]);
      assert.ok(I.got.length > n, `canvas ${args[0]} asked the impostor\n${r.text}`);
    }
    for (const g of I.got) assert.ok(!JSON.stringify(g).includes(token), `the token reached the impostor: ${JSON.stringify(g).slice(0, 200)}`);
    assert.deepEqual([...new Set(I.got.map((g) => Object.keys(g.headers).filter((k) => k.startsWith('x-devteam-canvas-')).join()))], ['x-devteam-canvas-hello'], 'nothing past a hello');
    // a key the dashboard wouldn't take is no key (final-1 F1): one of mode 644, or one through a link, and the
    // CLI asks nothing of what listens, not even a hello
    const file = path.join(B.F.old, 'docs/devteam/run/canvas-token');
    const real = `${file}.real`;
    for (const [what, spoil, mend] of [
      ['of mode 644', () => fs.chmodSync(file, 0o644), () => fs.chmodSync(file, 0o600)],
      ['through a link', () => { fs.renameSync(file, real); fs.symlinkSync(real, file); }, () => { fs.rmSync(file, { force: true }); fs.renameSync(real, file); }],
    ]) {
      const n = I.got.length;
      spoil();
      try {
        const r = await B.cli(['canvas', 'show', 'guarded', '--json']);
        assert.equal(I.got.length, n, `a token ${what}: the CLI asks nothing\n${r.text}`);
      } finally { mend(); }
    }
    assert.equal(B.token(), token, 'the token as it was');
  } finally { await I.close(); fs.writeFileSync(log, was); }
});

check('a listener that relays to the dashboard can\'t change what the CLI takes, nor replay a proof', async () => {
  const B = await board();
  await B.make('relayed');
  await join(B.url, 'relayed', person('p-ana', 'Ana'));
  const log = path.join(B.F.old, 'docs/devteam/run/dashboard.log');
  const was = read(log);
  const I = await impostor(B, true);
  try {
    const r = await B.cli(['canvas', 'show', 'relayed', '--json']);
    assert.ok(!r.out.includes('Changed on the way'), 'a changed answer is not taken');
    assert.notEqual(r.status, 0, 'show refuses what it can\'t trust');
    assert.match(r.text, /isn't sealed by this project's dashboard/);
    // the proof it saw, sent again by the relay: refused
    const sent = I.got.find((g) => g.headers['x-devteam-canvas-proof']);
    assert.ok(sent, 'the relay saw a proof');
    const again = await request(`${B.url}/api/canvas/local?slug=relayed`, { method: 'POST', headers: { 'x-devteam-canvas-proof': sent.headers['x-devteam-canvas-proof'], 'content-type': 'application/json' }, body: sent.body });
    assert.equal(again.status, 403, 'a proof is good once');
  } finally { await I.close(); fs.writeFileSync(log, was); }
  // an apply's answer with its status changed, or its seal dropped: the CLI says it can't tell, and never sends it again
  const page = await join(B.url, 'relayed', person('p-ben', 'Ben'));
  const pg = JSON.parse(B.text('relayed')).pages[0].id;
  for (const [what, mode] of [['strip', { strip: true }], ['status', { status: true }]]) {
    const R = await impostor(B, true, mode);
    try {
      const f = path.join(B.F.old, `relay-${what}.json`);
      fs.writeFileSync(f, JSON.stringify([{ op: 'set', id: pg, prop: 'name', value: `Relayed ${what}` }]));
      const before = page.messages.filter((m) => m.t === 'ops' && m.by?.via === 'apply').length;
      const r = await B.cli(['canvas', 'apply', 'relayed', '--ops', f]);
      await until(() => JSON.parse(B.text('relayed')).pages[0].name === `Relayed ${what}`, `${what}: the dashboard took it`);
      assert.equal(page.messages.filter((m) => m.t === 'ops' && m.by?.via === 'apply').length - before, 1, `${what}: sent once, never again\n${r.text}`);
      assert.match(r.text, /can't be told/, `${what}: the CLI says it can't tell\n${r.text}`);
      assert.notEqual(r.status, 0, `${what}: not reported done`);
    } finally { await R.close(); fs.writeFileSync(log, was); }
  }
  // a proof for one body or slug is no proof for another
  const hi = async () => (await request(`${B.url}/api/canvas/local?slug=relayed`, { method: 'POST', headers: { 'x-devteam-canvas-hello': crypto.randomBytes(32).toString('hex'), 'content-type': 'application/json' } })).json;
  const key = B.token();
  const mac = (...p) => crypto.createHmac('sha256', key).update(p.join('\n')).digest('hex');
  const body = { by: 'supervisor', do: 'show' };
  const proofFor = (n, slug, b) => `${n}.${mac('devteam canvas cli', n, slug, crypto.createHash('sha256').update(JSON.stringify(b)).digest('hex'))}`;
  const ask = async (proofSlug, proofBody) => { const { nonce } = await hi(); return (await request(`${B.url}/api/canvas/local?slug=relayed`, { method: 'POST', headers: { 'x-devteam-canvas-proof': proofFor(nonce, proofSlug, proofBody), 'content-type': 'application/json' }, body })).status; };
  assert.equal(await ask('relayed', body), 200, 'a proof for this request');
  // a nonce is spent by a proof refused for its HMAC: the request it was made for, sent after, is refused too
  const { nonce: n1 } = await hi();
  const bad = await request(`${B.url}/api/canvas/local?slug=relayed`, { method: 'POST', headers: { 'x-devteam-canvas-proof': proofFor(n1, 'relayed', { ...body, do: 'save' }), 'content-type': 'application/json' }, body });
  assert.equal(bad.status, 403, 'a proof for another body');
  const good = await request(`${B.url}/api/canvas/local?slug=relayed`, { method: 'POST', headers: { 'x-devteam-canvas-proof': proofFor(n1, 'relayed', body), 'content-type': 'application/json' }, body });
  assert.equal(good.status, 403, 'its nonce spent by the bad HMAC');
  // a nonce is spent by a request refused for its size, before its body is read
  const { nonce } = await hi();
  const big = await request(`${B.url}/api/canvas/local?slug=relayed`, { method: 'POST', headers: { 'x-devteam-canvas-proof': proofFor(nonce, 'relayed', body), 'content-type': 'application/json' }, body, contentLength: LIMITS.localBodyBytes + 1 });
  const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
  assert.equal(big.status, 413, 'over 5 MB by its length');
  const after = await request(`${B.url}/api/canvas/local?slug=relayed`, { method: 'POST', headers: { 'x-devteam-canvas-proof': proofFor(nonce, 'relayed', body), 'content-type': 'application/json' }, body });
  assert.equal(after.status, 403, 'its nonce spent by the 413');
  assert.equal(big.headers['x-devteam-canvas-seal'], mac('devteam canvas answer', nonce, '413', sha('')), 'a 413 to a proven request is sealed');
  // an answer with no body to a proven request is sealed too
  const { nonce: n2 } = await hi();
  const none = await request(`${B.url}/api/canvas/local?slug=nowhere`, { method: 'POST', headers: { 'x-devteam-canvas-proof': proofFor(n2, 'nowhere', body), 'content-type': 'application/json' }, body });
  assert.equal(none.status, 404, 'a canvas not open');
  assert.equal(none.headers['x-devteam-canvas-seal'], mac('devteam canvas answer', n2, '404', sha('')), 'a body-less answer is sealed');
  // the guards before the nonce (task-3 F3): a hello not of 64 lower-case hex, two credentials at once; and a
  // proven request for a slug not of the canvas form, refused sealed with its nonce spent
  const post = (slug, headers) => request(`${B.url}/api/canvas/local?slug=${slug}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  assert.equal((await post('relayed', { 'x-devteam-canvas-hello': 'A'.repeat(64) })).status, 403, 'a hello in upper case');
  assert.equal((await post('relayed', { 'x-devteam-canvas-hello': crypto.randomBytes(32).toString('hex'), 'x-devteam-canvas-token': key })).status, 403, 'a hello with the token');
  const { nonce: n3 } = await hi();
  const odd = await post('Not_A_Slug', { 'x-devteam-canvas-proof': proofFor(n3, 'Not_A_Slug', body) });
  assert.equal(odd.status, 403, 'a proof for a slug not of the canvas form');
  assert.equal(odd.headers['x-devteam-canvas-seal'], mac('devteam canvas answer', n3, '403', sha('')), 'its 403 is sealed');
  assert.equal(await ask('other', body), 403, 'a proof for another slug');
  assert.equal(await ask('relayed', { by: 'supervisor', do: 'save' }), 403, 'a proof for another body');
});
