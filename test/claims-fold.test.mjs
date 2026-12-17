// kit-1686: claims@1's fold and its two writers (test/contracts/claims.md). No command calls them yet, so
// each check calls them in a probe of the fixture's kit (kit-code@1's kitProbe), at the source and in the package.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';
import { line, until } from './lib/kit.mjs';
import { kitProbe, kitDecl } from './lib/kit-code.mjs';

const A = 'web-01-a', B = 'web-02-b', FAR = 'web-03-far', DEP = 'web-04-dep', TOP = 'web-05-top';
const MIN = 60000;
let P, F, PROBE, RUN, TAKE, start;
const kids = new Set();

before(() => {
  P = orderProject('claims', { hi: 1 });
  F = P.F;
  const add = (id, touches, depends_on = []) => P.ticket(id, 'hi', touches, { serves: ['HI-S1'], depends_on });
  add(DEP, ['src/dep.js']);
  add(A, ['src/shared.js', 'src/a.js']);
  add(B, ['src/b.js', 'src/shared.js'], [A]); // an edge keeps ticket add's D4 quiet; dropped below
  add(FAR, ['src/far.js']);
  add(TOP, ['src/dep.js', 'src/top.js'], [DEP]);
  F.sup(['ticket', 'set', B, '--json', JSON.stringify({ depends_on: [] })]);
  RUN = path.join(F.old, 'docs/devteam/run');
  const kit = path.join(F.old, 'docs/devteam');
  // takeClaim's own text, read before the probe is there: at the source the probe is a second copy of the script
  TAKE = kitDecl(kit, 'takeClaim').text;
  // kit-code@1's probe: the kit started as its command starts it, at the source and in the package alike.
  // CLAIMS_CALLS: a list of [fn, ...args], run in order in one process; '$of' is the last claim's id;
  // another: a line some other process writes meanwhile.
  // CLAIMS_GATE: a folder where the process says it reached the claims lock (<me>.lock) and, in takeClaim, its
  // first write of the log (<me>.write), which waits there for go. Both are seen on fs, which every module shares:
  // withLock takes run/claims.lock with a mkdir, and appendLog makes the log's folder before its own lock. The
  // write waits whether or not the lock is held, so a take with no lock still races (no-lock is red on C3's count).
  PROBE = kitProbe(kit, 'claims-probe.mjs', {
    names: ['out', 'takeClaim', 'endClaim', 'claimsNow'],
    body: `  const gate = process.env.CLAIMS_GATE, me = process.env.CLAIMS_ME;
  const said = { locks: [] };
  const { mkdirSync, rmSync } = fs;
  const isLock = (p) => typeof p === 'string' && path.basename(p) === 'claims.lock';
  let asking = false, holding = false, taking = false, paused = false;
  fs.mkdirSync = (p, o, ...x) => {
    if (isLock(p) && !asking && !holding) { asking = true; said.locks.push(path.join(path.basename(path.dirname(p)), path.basename(p))); if (gate) fs.writeFileSync(path.join(gate, me + '.lock'), ''); }
    if (gate && taking && !paused && o?.recursive && path.basename(p) === 'log') {
      paused = true;
      fs.writeFileSync(path.join(gate, me + '.write'), '');
      for (const end = Date.now() + 90000; !fs.existsSync(path.join(gate, 'go')) && Date.now() < end;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
    const r = mkdirSync(p, o, ...x);
    if (isLock(p)) { asking = false; holding = true; }
    return r;
  };
  fs.rmSync = (p, ...x) => { if (isLock(p)) holding = false; return rmSync(p, ...x); };
  const take = (...a) => { taking = true; try { return takeClaim(...a); } finally { taking = false; } };
  const fns = { takeClaim: take, endClaim, claimsNow, another: (file, text) => fs.appendFileSync(file, text) };
  let last = null;
  const got = JSON.parse(process.env.CLAIMS_CALLS).map(([fn, ...args]) => {
    const r = fns[fn](...args.map((x) => (x === '$of' ? last : x))) ?? null;
    if (r?.claim) last = r.claim.id;
    return r;
  });
  out(JSON.stringify({ got, said }));`,
  });
  start = F.snapLog();
});
beforeEach(() => { F.restoreLog(start); fs.rmSync(path.join(RUN, 'starting'), { recursive: true, force: true }); });
after(() => { for (const k of kids) { try { process.kill(-k.pid, 'SIGKILL'); } catch {} } });

const envOf = (calls, more = {}) => ({ ...F.env(F.SUP), DEVTEAM_OWN_KIT: '1', CLAIMS_CALLS: JSON.stringify(calls), ...more });
const raw = (calls, more) => spawnSync(process.execPath, [PROBE], { cwd: F.old, env: envOf(calls, more), encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
// the probe's answer is its last line, after anything the kit itself prints
const answer = (o) => JSON.parse(o.trim().split('\n').pop());
const probe = (calls, more) => { const r = raw(calls, more); assert.equal(r.status, 0, `the probe ran: ${r.stderr}`); return answer(r.stdout); };
const call = (...c) => probe([c]).got[0];
const now = () => call('claimsNow');
const holders = () => now().map((c) => c.ticket);
const claimLines = () => P.lines().filter((l) => l.type === 'claim');
// lines as a writer would have left them, ago ms ago
let n = 0;
const claimId = (by) => `c-20261213-1200${String(++n).padStart(5, '0')}-${by}`;
const took = (ticket, ago, o = {}) => F.hand('supervisor', { type: 'claim', id: claimId('supervisor'), event: 'new', ticket, parts: ['src/x.js'], ...o }, ago);
const ends = (ticket, of, ago, cause = 'ended') => F.hand('supervisor', { type: 'claim', id: claimId('supervisor'), event: 'end', ticket, ...(of ? { of } : {}), cause }, ago);
const stack = (event, ago) => F.hand('supervisor', { type: 'stack', id: claimId('supervisor').replace(/^c/, 'b'), event, ticket: TOP, base: DEP, ...(event === 'new' ? { sha: 'a'.repeat(40) } : { cause: 'declined' }) }, ago);
const act = (what, refs, ago = MIN) => F.hand('supervisor', { type: 'act', id: claimId('supervisor').replace(/^c/, 'a'), class: 'worker-slots', what, why: 'test', reversible: true, refs }, ago);
const phases = (id, list, from = 30) => list.forEach((to, i) => P.phase(id, i ? list[i - 1] : null, to, (from - i) * MIN));
const marker = (id, pid) => { fs.mkdirSync(path.join(RUN, 'starting'), { recursive: true }); fs.writeFileSync(path.join(RUN, 'starting', `${id}.${pid}.json`), JSON.stringify({ name: id, role: 'worker', id, by: 'supervisor', at: new Date().toISOString(), pid })); return `run/starting/${id}.${pid}`; };
// a pid no process has: a child's, once it is gone
const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid;

test('C1: takeClaim writes one line under run/claims, gives a holder its claim back and writes nothing, and refuses an overlap with the holder and the parts', () => {
  const r = probe([['takeClaim', A], ['takeClaim', A], ['takeClaim', B], ['takeClaim', FAR]]);
  const [first, again, other, far] = r.got;
  assert.equal(first.taken, true);
  assert.deepEqual(again, { claim: first.claim, taken: false }, 'the claim it has, as it was');
  assert.deepEqual(other, { holder: A, parts: ['src/shared.js'] });
  assert.equal(far.taken, true, 'a ticket that shares nothing is not refused');
  assert.deepEqual(claimLines().map(({ type, op, event, ticket, parts, marker: m }) => ({ type, op, event, ticket, parts, m })), [
    { type: 'claim', op: 'new', event: 'new', ticket: A, parts: ['src/shared.js', 'src/a.js'], m: undefined },
    { type: 'claim', op: 'new', event: 'new', ticket: FAR, parts: ['src/far.js'], m: undefined },
  ]);
  assert.equal(first.claim.id, claimLines()[0].id);
  assert.deepEqual(r.said.locks, Array(4).fill('run/claims.lock'), 'each take asks for run/claims.lock');
  assert.match(TAKE, /withLock\(runPath\('claims'\), \(\) => \{[\s\S]*\n {4}\}, \{ staleMs: 120000, waitMs: 150000 \}\);\n/, 'the claims lock waits 150 s and takes a lock 120 s old');
  assert.equal(fs.existsSync(path.join(RUN, 'claims.lock')), false, 'the lock is let go');
});

test('C2: a marker is kept on the line; a ticket not in the log, superseded, or with no touches is refused in words with no line and no lock left', () => {
  const m = marker(A, process.pid);
  assert.equal(call('takeClaim', A, { marker: m }).taken, true);
  assert.equal(claimLines()[0].marker, m);
  F.restoreLog(start);
  F.sup(['ticket', 'set', FAR, '--json', JSON.stringify({ superseded_by: A })]);
  for (const id of ['web-99-none', FAR]) {
    const r = raw([['takeClaim', id]]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, new RegExp(`${id} is not an open ticket, so it takes no parts`));
    assert.equal(fs.existsSync(path.join(RUN, 'claims.lock')), false, 'the lock is let go');
  }
  // one with no touches left has nothing to take
  F.hand('supervisor', { type: 'ticket', op: 'set', id: A, touches: [] }, 0);
  const bare = raw([['takeClaim', A]]);
  assert.match(bare.stderr, /web-01-a names no touches, so it has no parts to take/);
  assert.equal(claimLines().length, 0);
});

// two processes at once, never more, each with the log read before it asks (as a command has): each in a process group of its own, under a timeout, killed whole
const child = (id, gate, me) => {
  const k = spawn(process.execPath, [PROBE], { cwd: F.old, env: envOf([['claimsNow'], ['takeClaim', id]], { CLAIMS_GATE: gate, CLAIMS_ME: me }), detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.add(k);
  assert.ok(kids.size <= 2, 'never more than two children at once');
  let o = '', e = '';
  k.stdout.on('data', (d) => { o += d; });
  k.stderr.on('data', (d) => { e += d; });
  const timer = setTimeout(() => { try { process.kill(-k.pid, 'SIGKILL'); } catch {} }, 120000);
  const done = new Promise((resolve, reject) => k.on('close', (code) => { clearTimeout(timer); kids.delete(k); if (code === 0) resolve(answer(o).got[1]); else reject(new Error(`${id}: exit ${code}: ${e}`)); }));
  return { pid: k.pid, done };
};
// a process group with no process left in it
const gone = (pid) => { try { process.kill(-pid, 0); return false; } catch (err) { return err.code === 'ESRCH'; } };
const race = async (broken, second = B) => {
  const gate = fs.mkdtempSync(path.join(F.base, 'gate-'));
  const there = (f) => until(() => fs.existsSync(path.join(gate, f)), f);
  const a = child(A, gate, 'a');
  await there('a.write'); // A has read, holds the lock, and has written nothing
  if (broken) fs.rmSync(path.join(RUN, 'claims.lock'), { recursive: true });
  const b = child(second, gate, 'b');
  await (broken ? there('b.write') : until(() => ['b.lock', 'b.write'].some((x) => fs.existsSync(path.join(gate, x))), 'b at the lock or its write'));
  fs.writeFileSync(path.join(gate, 'go'), '');
  try { return await Promise.all([a.done, b.done]); } finally {
    for (const k of [a, b]) { try { process.kill(-k.pid, 'SIGKILL'); } catch {} }
    await until(() => [a, b].every((k) => gone(k.pid)), 'both groups gone');
    assert.ok([a, b].every((k) => gone(k.pid)), "no process of either child's group is left");
  }
};
test('C3: two processes taking overlapping claims at once leave one: the second waits for the lock, and is refused', async () => {
  const [a, b] = await race(false);
  assert.deepEqual(claimLines().map((l) => l.event), ['new'], 'one claim line');
  assert.equal(a.taken, true);
  assert.deepEqual(b, { holder: A, parts: ['src/shared.js'] });
  assert.deepEqual(holders(), [A]);
});
test('C4: with the lock removed between them both write, and the later ends its own claim (lost-race) and is refused', async () => {
  const [a, b] = await race(true);
  const lines = claimLines().sort((x, y) => x.at.localeCompare(y.at));
  assert.deepEqual(lines.map((l) => [l.event, l.cause ?? null]), [['new', null], ['new', null], ['end', 'lost-race']], 'both wrote, and the later ended its own');
  const [first, second, end] = lines;
  assert.deepEqual([end.ticket, end.of, end.cause], [second.ticket, second.id, 'lost-race']);
  const res = { [A]: a, [B]: b };
  assert.equal(res[first.ticket].taken, true);
  assert.deepEqual(res[second.ticket], { holder: first.ticket, parts: ['src/shared.js'] });
  assert.deepEqual(holders(), [first.ticket]);
});
test('C4b: two launches of one ticket past a broken lock: the later ends its own line and is given the earlier', async () => {
  const both = await race(true, A);
  const lines = claimLines();
  assert.deepEqual(lines.map((l) => [l.event, l.cause ?? null]), [['new', null], ['new', null], ['end', 'lost-race']], 'both wrote, and the later ended its own');
  const [first, second, end] = lines;
  assert.equal(end.of, second.id);
  assert.deepEqual(both.map((r) => [r.claim.id, r.taken]).sort((x, y) => x[1] - y[1]), [[first.id, false], [first.id, true]]);
  assert.deepEqual(now().map((c) => c.id), [first.id]);
});

test('C5: endClaim writes one end naming its claim, then nothing; an end of an older claim leaves a newer one live', () => {
  const old = took(A, 9 * MIN);
  const [end, again, newer, stale, unknown, others] = probe([['endClaim', A, 'parked', old], ['endClaim', A, 'parked', old], ['takeClaim', A], ['endClaim', A, 'ended', old], ['endClaim', A, 'ended', 'c-20200101-000000000-supervisor'], ['endClaim', FAR, 'ended', '$of']]).got;
  assert.deepEqual([end.op, end.event, end.ticket, end.of, end.cause], ['new', 'end', A, old, 'parked']);
  assert.equal(again, null, 'already ended: nothing written');
  assert.equal(newer.taken, true);
  assert.equal(stale, null);
  assert.equal(unknown, null, 'no such claim');
  assert.equal(others, null, "another ticket's claim");
  assert.equal(claimLines().length, 3);
  assert.deepEqual(now().map((c) => c.id), [newer.claim.id]);
  // another process ends it after this one has read the log
  const at = new Date().toISOString();
  const text = line({ id: claimId('supervisor'), type: 'claim', op: 'new', at, by: 'supervisor', event: 'end', ticket: A, of: newer.claim.id, cause: 'ended' });
  const snap = F.snapLog();
  assert.equal(probe([['claimsNow'], ['another', path.join(F.logDir, `supervisor-${at.slice(0, 7)}.jsonl`), text], ['endClaim', A, 'parked', newer.claim.id]]).got[2], null, 'already ended by another');
  F.restoreLog(snap);
  ends(A, old, MIN); // a second end of the older one, by hand
  assert.deepEqual(now().map((c) => c.id), [newer.claim.id]);
});

test('C6: the backstops: a landed ticket holds nothing, nor a superseded one once its worker is not live; a ticket reopened after an end stays ended until it claims again', () => {
  took(FAR, 40 * MIN);
  took(A, 40 * MIN);
  assert.deepEqual(holders().sort(), [A, FAR]);
  phases(A, ['starting', 'build']);
  F.sup(['ticket', 'set', A, '--json', JSON.stringify({ superseded_by: FAR })]);
  assert.deepEqual(holders().sort(), [A, FAR], 'superseded, its worker still live');
  P.phase(A, 'build', 'parked', MIN);
  assert.deepEqual(holders(), [FAR], 'superseded, its worker parked');
  F.restoreLog(start);
  const c = took(A, 40 * MIN);
  phases(A, ['starting', 'build']);
  ends(A, c, MIN, 'superseded');
  F.sup(['ticket', 'set', A, '--json', JSON.stringify({ superseded_by: FAR })]);
  F.sup(['ticket', 'set', A, '--json', JSON.stringify({ superseded_by: null })]);
  assert.deepEqual(holders(), [], 'reopened with a live worker in build: still ended');
  assert.equal(call('takeClaim', A).taken, true);
  assert.deepEqual(holders(), [A]);
});

test('C7: a launch killed half way holds nothing; its process alive, or an act naming the claim, keeps it; a claim with no marker is never ended so', () => {
  const dead = deadPid();
  const c = took(A, 5 * MIN, { marker: marker(A, dead) });
  assert.deepEqual(holders(), [], 'its process is gone');
  took(FAR, 5 * MIN, { marker: `run/starting/${FAR}.${process.pid}` });
  assert.deepEqual(holders(), [], 'its marker file is gone, though a process has that pid');
  marker(FAR, process.pid);
  assert.deepEqual(holders(), [FAR], 'its process is alive');
  act(`started ${A}`, [`ticket:${A}`]);
  assert.deepEqual(holders(), [FAR], 'an act that does not name the claim');
  act(`started ${A}`, [A, c]);
  assert.deepEqual(holders(), [A, FAR], 'an act names the claim');
  took(DEP, 5 * MIN);
  assert.ok(holders().includes(DEP), 'no marker, no process: it stands');
});

test('C8: a live worker past its plan with no claim line holds an implicit claim; one planning ahead, parked, or waiting in its plan holds none', () => {
  const implicit = (id, list) => { F.restoreLog(start); phases(id, list); const c = now(); assert.ok(c.every((x) => x.ticket === id && x.explicit === false && x.id === null)); return c.length === 1; };
  for (const last of ['contract', 'build', 'verify', 'final-review', 'merging']) assert.equal(implicit(A, ['starting', 'spec', last]), true, last);
  for (const wait of ['awaiting-word', 'blocked']) {
    assert.equal(implicit(A, ['starting', 'build', wait]), true, `${wait} after build`);
    assert.equal(implicit(A, ['starting', 'plan', wait]), false, `${wait} after plan`);
    assert.equal(implicit(A, ['starting', 'build', 'parked', 'starting', 'plan', wait]), false, `${wait} after a later start's plan`);
  }
  assert.equal(implicit(A, ['starting', 'build', 'plan']), false, 'back in its plan after a build');
  // a fresh relaunch (worker --resume --replace-agent --fresh) and a resume onto a new worktree each log
  // phase starting and give nothing back: the run starts at the last parked or done (final-1 F1)
  for (const [how, before] of [['a fresh relaunch', ['starting', 'build']], ['a resume onto a new worktree', ['starting', 'plan', 'contract', 'verify']]]) {
    for (const wait of ['awaiting-word', 'blocked']) assert.equal(implicit(A, [...before, 'starting', wait]), true, `${how}, then ${wait}`);
    assert.equal(implicit(A, [...before, 'starting']), true, `${how}, just started`);
    assert.equal(implicit(A, [...before, 'starting', 'plan']), false, `${how}, back in its plan`);
  }
  for (const wait of ['awaiting-word', 'blocked']) assert.equal(implicit(A, ['starting', 'build', 'done', 'starting', wait]), false, `${wait} after a done and a new start`);
  for (const none of ['spec', 'plan', 'parked', 'done']) assert.equal(implicit(A, ['starting', none]), false, none);
  assert.equal(implicit(TOP, ['starting', 'build']), false, 'a dependency has not landed');
  // held, and refused to others; a take by its own ticket gives it back and writes nothing
  F.restoreLog(start);
  phases(A, ['starting', 'build']);
  F.sup(['ticket', 'hold', A, '--reason', 'later', '--for', FAR]);
  const [other, own] = probe([['takeClaim', B], ['takeClaim', A]]).got;
  assert.deepEqual(other, { holder: A, parts: ['src/shared.js'] });
  assert.deepEqual([own.taken, own.claim.explicit, own.claim.parts], [false, false, ['src/shared.js', 'src/a.js']]);
  assert.equal(claimLines().length, 0);
  // an end with no of ends it, once, and it stays ended
  const [end, again] = probe([['endClaim', A, 'ended', null], ['endClaim', A, 'ended', null]]).got;
  assert.deepEqual([end.event, 'of' in end, end.cause, again], ['end', false, 'ended', null]);
  assert.deepEqual(holders(), []);
  const c = took(A, 0);
  assert.equal(call('endClaim', A, 'ended', null), null, 'a claim with a line is live: an end with no of writes nothing');
  ends(A, null, 0);
  assert.deepEqual(now().map((x) => [x.id, x.explicit]), [[c, true]], 'and one written by hand ends nothing');
});

test('C9: a claim covers the touches as they are when read', () => {
  took(FAR, 5 * MIN);
  assert.equal(call('takeClaim', B).taken, true);
  F.restoreLog(start);
  took(FAR, 5 * MIN);
  F.sup(['ticket', 'set', FAR, '--json', JSON.stringify({ touches: ['src/far.js', 'src/b.js'] })]);
  assert.deepEqual(now()[0].parts, ['src/far.js', 'src/b.js']);
  assert.deepEqual(call('takeClaim', B), { holder: FAR, parts: ['src/b.js'] });
});

test('C10: no words and no tmux are read: an act saying the worker ended frees nothing, and a tmux that always fails changes nothing', () => {
  took(FAR, 5 * MIN);
  phases(A, ['starting', 'build']);
  const was = now();
  assert.equal(was.length, 2);
  act(`ended worker ${A}: its worktree removed`, [`ticket:${A}`]);
  act(`ended worker ${FAR}: its worktree removed`, [`ticket:${FAR}`]);
  assert.deepEqual(now(), was);
  const bin = fs.mkdtempSync(path.join(F.base, 'bin-'));
  fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\necho "$@" >> '${bin}/asked'\nexit 1\n`, { mode: 0o755 });
  assert.deepEqual(probe([['claimsNow']], { PATH: `${bin}${path.delimiter}${process.env.PATH}` }).got[0], was);
  assert.equal(fs.existsSync(path.join(bin, 'asked')), false, 'tmux was never asked');
});

test('C11: a stacked ticket and its base hold the same part together; with no open stack line the same overlap is refused', () => {
  const base = took(DEP, 20 * MIN);
  assert.deepEqual(call('takeClaim', TOP), { holder: DEP, parts: ['src/dep.js'] }, 'no stack line');
  stack('new', 10 * MIN);
  const top = call('takeClaim', TOP);
  assert.equal(top.taken, true);
  assert.deepEqual(now().map((c) => c.id), [base, top.claim.id], 'both stand');
  assert.equal(claimLines().some((l) => l.event === 'end'), false);
  // the base parks and comes back: its stacked ticket is not in its way either
  const back = probe([['endClaim', DEP, 'parked', base], ['takeClaim', DEP]]).got[1];
  assert.equal(back.taken, true);
  F.restoreLog(start);
  took(DEP, 20 * MIN);
  stack('new', 10 * MIN);
  stack('end', 5 * MIN);
  assert.deepEqual(call('takeClaim', TOP), { holder: DEP, parts: ['src/dep.js'] }, 'the stack ended');
  F.restoreLog(start);
  took(DEP, 20 * MIN);
  stack('new', 10 * MIN);
  F.sup(['ticket', 'set', TOP, '--json', JSON.stringify({ depends_on: [] })]);
  assert.deepEqual(call('takeClaim', TOP), { holder: DEP, parts: ['src/dep.js'] }, 'the base was dropped by hand');
});

test('C12: of two claims left overlapping the earlier stands, whatever order the log holds them in, until an act names the later', () => {
  const late = took(B, 5 * MIN);
  const early = took(A, 9 * MIN);
  assert.deepEqual(now().map((c) => c.id), [early]);
  const asks = { id: FAR, component: 'web', touches: ['src/b.js'] }; // a part B alone has
  assert.deepEqual(call('claimsNow', { against: asks }), [], 'no launch behind it: it keeps no one out');
  act(`started ${B} over ${A}`, [B, late]);
  assert.deepEqual(now().map((c) => c.id), [early, late]);
  // the same instant: the lower id stands
  F.restoreLog(start);
  const at = new Date(Date.now() - 5 * MIN).toISOString();
  const file = path.join(F.logDir, `supervisor-${at.slice(0, 7)}.jsonl`);
  for (const [id, ticket] of [['c-20261213-130000002-supervisor', A], ['c-20261213-130000001-supervisor', B]]) fs.appendFileSync(file, line({ id, type: 'claim', op: 'new', at, by: 'supervisor', event: 'new', ticket, parts: ['src/x.js'] }));
  assert.deepEqual(holders(), [B]);
});

test('C14: a claim over a held part: never ended as lost, with what it went over; until its act names it no holder, but in the way while its launch lives', () => {
  const held = took(FAR, 9 * MIN);
  F.sup(['ticket', 'set', FAR, '--json', JSON.stringify({ touches: ['src/far.js', 'src/b.js'] })]);
  const bare = raw([['takeClaim', B, { over: true }]]);
  assert.match(bare.stderr, /web-02-b takes parts over another's claim only from a launch, with its start marker/);
  assert.equal(claimLines().length, 1);
  const m = marker(B, process.pid);
  const r = call('takeClaim', B, { over: true, marker: m });
  assert.deepEqual([r.taken, r.over], [true, [{ holder: FAR, parts: ['src/b.js'] }]]);
  assert.deepEqual(claimLines().map((l) => l.event), ['new', 'new'], 'no lost-race end');
  assert.deepEqual(now().map((c) => c.id), [held], 'not a holder yet');
  // A shares src/shared.js with B alone: the gap before B's act
  assert.deepEqual(call('takeClaim', A), { holder: B, parts: ['src/shared.js'] });
  act(`started ${B} over ${FAR}`, [B, r.claim.id]);
  fs.rmSync(path.join(RUN, 'starting'), { recursive: true });
  assert.deepEqual(now().map((c) => c.id), [held, r.claim.id], 'its act names it: both hold');
  assert.deepEqual(call('takeClaim', A), { holder: B, parts: ['src/shared.js'] });
  assert.deepEqual(call('takeClaim', B), { claim: r.claim, taken: false }, 'its own phase build is given it back');
});
test('C15: a claim over a held part whose launch died before its act keeps no one out', () => {
  took(FAR, 9 * MIN);
  F.sup(['ticket', 'set', FAR, '--json', JSON.stringify({ touches: ['src/far.js', 'src/b.js'] })]);
  const m = marker(B, process.pid);
  assert.equal(call('takeClaim', B, { over: true, marker: m }).taken, true);
  fs.rmSync(path.join(RUN, 'starting'), { recursive: true });
  assert.equal(call('takeClaim', A).taken, true);
});

test('C16: the same paths in another repo are not in the way', () => {
  P.settings({ components: { web: {}, ops: { link: 'other' } }, links: { other: { kind: 'repo', title: 'Another repo', remote: F.org } } });
  P.ticket('ops-01-x', 'hi', ['src/shared.js'], { serves: ['HI-S1'], component: 'ops' });
  const [ops, a, b] = probe([['takeClaim', 'ops-01-x'], ['takeClaim', A], ['takeClaim', B]]).got;
  assert.deepEqual([ops.taken, a.taken], [true, true], 'the same path in another repo is no overlap');
  assert.deepEqual([ops.claim.repo, a.claim.repo], ['other', 'home']);
  assert.deepEqual(b, { holder: A, parts: ['src/shared.js'] });
});

test('C18: a holder\'s folder or glob touch is in the way of the files under it', () => {
  for (const wide of ['src/', 'src/*.js']) {
    F.restoreLog(start);
    took(FAR, 5 * MIN);
    F.sup(['ticket', 'set', FAR, '--json', JSON.stringify({ touches: [wide] })]);
    assert.deepEqual(call('takeClaim', B), { holder: FAR, parts: ['src/b.js', 'src/shared.js'] }, `${wide} holds what is under it`);
  }
});

// last: its landings are on origin, and no log restore takes them back
test('C13: a landed ticket holds nothing, though nothing ended its claim, and takes none', () => {
  took(FAR, 40 * MIN);
  phases(A, ['starting', 'build']);
  assert.deepEqual(holders().sort(), [A, FAR]);
  P.land(FAR);
  P.land(A);
  assert.deepEqual(holders(), []);
  // merge writes its end after the landing: the backstop already reads it ended, and the end is still written, once
  const of = claimLines()[0].id;
  const [end, again] = probe([['endClaim', FAR, 'merged', of], ['endClaim', FAR, 'merged', of]]).got;
  assert.deepEqual([end?.event, end?.of, end?.cause], ['end', of, 'merged'], 'the end after the landing is written');
  assert.equal(again, null, 'a second end of it writes nothing');
  const r = raw([['takeClaim', FAR]]);
  assert.match(r.stderr, /web-03-far is not an open ticket/);
});
