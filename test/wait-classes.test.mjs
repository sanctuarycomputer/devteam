// kit-1684: waitsOf and `waits` (wait-class@1, test/contracts/wait-class.md). One project, read three
// times: R1 as built, R2 after a depends_why, R3 after the owner parks goal lo. One test per check.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { orderProject } from './lib/graph-order.mjs';
import { cliRead } from './lib/cli-source.mjs';

const YN = JSON.stringify([{ label: 'Yes' }, { label: 'No' }]);
const RATE = ['--stake', '1', '--urgency', '1'];
const firstId = (s) => s.split('\n')[0].trim();
const iso = (x) => new Date(x).toISOString();
const DONE = 'its work is done';

let P, F, R1, R2, R3, text, q0, q1, q2, q3, qd;
const at = {};
const read = () => { const r = P.raw(['waits', '--json']); assert.equal(r.status, 0, r.err); return JSON.parse(r.out); };
const row = (R, id) => R.tickets.find((x) => x.id === id);
const only = (R, id) => { const x = row(R, id); assert.ok(x, `${id} is listed`); assert.equal(x.waits.length, 1, `${id} has one wait: ${JSON.stringify(x.waits)}`); return x.waits[0]; };
const on = (R, id, ref) => { const x = row(R, id); assert.ok(x, `${id} is listed`); const w = x.waits.filter((y) => y.ref === ref); assert.equal(w.length, 1, `${id} has one wait on ${ref}: ${JSON.stringify(x.waits)}`); return w[0]; };
// the at of the last log line matching p
const lineAt = (p) => { const l = P.lines().filter(p).sort((a, b) => a.at.localeCompare(b.at)).at(-1); assert.ok(l, 'the line is in the log'); return iso(l.at); };
const landedAt = (id) => { const r = spawnSync('git', ['log', 'origin/main', '--format=%cI', `--grep=^${id}: landed`], { cwd: F.old, encoding: 'utf8' }); return iso(r.stdout.trim().split('\n')[0]); };

before(() => {
  P = orderProject('wc', { hi: 1, mid: 3, four: 4, lo: 5 });
  F = P.F;
  const add = (id, goal, file, depends_on = []) => P.ticket(id, goal, [`src/${file}.js`], { serves: [`${goal.toUpperCase()}-S1`], depends_on });
  // a ticket line written two hours ago (ticketAt stubs Date.now, but a line is stamped by new Date())
  const old = (id, goal, file) => F.hand('supervisor', { type: 'ticket', id, title: id, feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [`${goal.toUpperCase()}-S1`], depends_on: [], touches: [`src/${file}.js`], done_when: ['its test passes in CI'] }, 2 * 3600000);
  const hold = (id, cause, more = []) => P.sup(['ticket', 'hold', id, '--reason', DONE, '--for', cause, ...more]);
  // 1. base
  add('web-01-base', 'hi', 'base');
  add('web-03-open', 'hi', 'open');
  // 2. holds that resolve later: the supervisor's and the owner's on the same cause, then it lands
  add('web-20-hres', 'hi', 'hres');
  P.sup(['ticket', 'hold', 'web-20-hres', '--reason', `${DONE} elsewhere`, '--for', 'web-01-base']);
  add('web-21-howner', 'hi', 'howner');
  F.hand('owner', { type: 'ticket', op: 'set', id: 'web-21-howner', held: DONE, held_for: ['web-01-base'] }, 0);
  // 3. dependencies: an edge added by a later line; a dependency whose sibling landed after its edge
  add('web-02-dep', 'hi', 'd');
  P.sup(['ticket', 'set', 'web-02-dep', '--json', JSON.stringify({ depends_on: ['web-03-open'] })]);
  add('web-38-twodeps', 'hi', 't', ['web-01-base', 'web-03-open']);
  add('web-47-landedlast', 'hi', 'c', ['web-01-base']); // overlaps web-04-holder; its dependency lands last
  P.land('web-01-base', 0.01);
  // 4. claims: each claimed ticket made two hours ago, before its holder started
  old('web-05-claimed', 'hi', 'c');
  add('web-04-holder', 'hi', 'c');
  P.run('web-04-holder', 'build');
  add('web-31-buildahead', 'hi', 'h', ['web-03-open']);
  P.phase('web-31-buildahead', null, 'starting', 90000);
  P.phase('web-31-buildahead', 'starting', 'plan', 60000);
  P.phase('web-31-buildahead', 'plan', 'build', 30000);
  old('web-32-behindbuild', 'hi', 'h');
  add('web-33-specready', 'hi', 'k');
  P.run('web-33-specready', 'spec');
  old('web-34-behindspec', 'hi', 'k');
  add('web-06-planahead', 'hi', 'g', ['web-03-open']);
  P.run('web-06-planahead', 'plan');
  old('web-07-guess', 'hi', 'g');
  // 5. the owner
  add('web-08-asked', 'hi', 'asked');
  q0 = firstId(P.sup(['ask', '--question', 'Ship the asked one?', '--ticket', 'web-08-asked', '--choices', YN, '--recommendation', 'Yes', ...RATE]));
  // 6. order edges: inverted (5 vs 1), not (3 vs 1), the boundary (4 vs 1); same feature; mixed
  add('web-10-lodep', 'lo', 'o');
  add('web-11-order', 'hi', 'o', ['web-10-lodep']);
  add('web-12-middep', 'mid', 'm');
  add('web-13-order3', 'hi', 'm', ['web-12-middep']);
  add('web-35-fourdep', 'four', 'q');
  add('web-36-order4', 'hi', 'q', ['web-35-fourdep']);
  add('web-15-samedep', 'hi', 'p');
  add('web-14-samefeat', 'hi', 'p', ['web-15-samedep']);
  add('web-27-mixed', 'hi', 'o', ['web-10-lodep', 'web-03-open']);
  // 7. broken edges (web-24 is held on web-16-super before it is superseded)
  add('web-16-super', 'hi', 'super');
  add('web-17-new', 'hi', 'new');
  add('web-18-onsuper', 'hi', 'onsuper', ['web-16-super']);
  add('web-24-hfail', 'hi', 'hfail');
  hold('web-24-hfail', 'web-16-super');
  P.sup(['ticket', 'set', 'web-16-super', '--json', JSON.stringify({ superseded_by: 'web-17-new' })]);
  add('web-19-missing', 'hi', 'missing');
  P.sup(['ticket', 'set', 'web-19-missing', '--json', JSON.stringify({ depends_on: ['zz-99-gone'] })]);
  // 8. the other holds, every reason "done"
  q1 = firstId(P.sup(['ask', '--question', 'Go on with the first?', '--choices', YN, '--recommendation', 'Yes', ...RATE]));
  add('web-22-hq', 'hi', 'hq');
  hold('web-22-hq', q1, ['--whole', 'it all waits on the answer']);
  F.owner(['answer', q1, 'Yes']);
  q2 = firstId(P.sup(['ask', '--question', 'Go on with the second?', '--choices', YN, '--recommendation', 'Yes', '--default', 'Yes', ...RATE]));
  add('web-23-hqd', 'hi', 'hqd');
  hold('web-23-hqd', q2, ['--whole', 'it all waits on the answer']);
  F.hand('supervisor', { type: 'question', op: 'set', id: q2, status: 'defaulted' }, 0);
  add('web-25-hext', 'hi', 'hext');
  hold('web-25-hext', 'external:vendor', ['--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]);
  add('web-26-hnone', 'hi', 'hnone');
  F.hand('supervisor', { type: 'ticket', op: 'set', id: 'web-26-hnone', held: DONE }, 0);
  const act = (ago) => F.hand('supervisor', { type: 'act', id: `a-2026121${ago < 0 ? 4 : 2}-120000000-supervisor`, class: 'merge-chore', what: `merged chore-tidy at ${'b'.repeat(40)}`, refs: ['chore-tidy'], reversible: false }, ago);
  act(60000);
  add('web-37-hchore', 'hi', 'hchore');
  hold('web-37-hchore', 'chore:tidy');
  act(-1000);
  // 9. parked: listed with its dependency
  add('web-28-parked', 'hi', 'z', ['web-03-open']);
  P.phase('web-28-parked', null, 'starting', 90000);
  P.phase('web-28-parked', 'starting', 'spec', 60000);
  P.phase('web-28-parked', 'spec', 'parked', 30000);
  // 10. C9's pieces: a planner with its branch and worktree; a ticket just starting and one behind it
  F.g(['branch', 'plan/f-hi'], F.old);
  F.g(['worktree', 'add', '-q', `${F.old}/.worktrees/plan-f-hi`, 'plan/f-hi'], F.old);
  P.planner('hi', ['observe', '--subject', 'x', '--kind', 'note', '--detail', 'd']);
  add('web-29-starting', 'hi', 's');
  P.phase('web-29-starting', null, 'starting', 30000);
  old('web-30-afterstart', 'hi', 's');

  // 11. parts are read only once every dependency has landed: these overlap a builder and a planner
  add('web-39-behinddep', 'hi', 'c', ['web-03-open']);
  add('web-40-behindguess', 'hi', 'g', ['web-03-open']);
  // 12. a question on a real dependency shows on the ticket behind it too; a detail question on nobody
  add('web-41-askeddep', 'hi', 'askeddep');
  add('web-42-onasked', 'hi', 'onasked', ['web-41-askeddep']);
  q3 = firstId(P.sup(['ask', '--question', 'Ship the asked dependency?', '--ticket', 'web-41-askeddep', '--choices', YN, '--recommendation', 'Yes', ...RATE]));
  add('web-43-detail', 'hi', 'detail');
  qd = firstId(P.sup(['ask', '--detail', '--ticket', 'web-43-detail', '--question', 'Should the button read Save?', '--recommendation', 'Save']));
  // 13. made after its dependency landed and its holder started
  add('web-44-olddep', 'hi', 'olddep');
  P.land('web-44-olddep', -3);
  add('web-45-lateclaim', 'hi', 'c', ['web-44-olddep']);
  add('web-46-lateguess', 'hi', 'g', ['web-44-olddep']);

  R1 = read();
  const t = P.raw(['waits']);
  text = { status: t.status, out: t.out, one: P.raw(['waits', 'web-04-holder']) };
  P.sup(['ticket', 'set', 'web-13-order3', '--json', JSON.stringify({ depends_why: { 'web-12-middep': 'uses its API' } })]);
  R2 = read();
  const park = P.raw(['goal', 'hold', P.G.lo, 'park', '--reason', 'later', '--owner'], { role: {} });
  assert.equal(park.status, 0, park.err);
  R3 = read();
  // the times C6 expects, read from the log and git
  at.edge02 = lineAt((l) => l.type === 'ticket' && l.op === 'set' && l.id === 'web-02-dep' && Array.isArray(l.depends_on));
  at.base = landedAt('web-01-base');
  at.super = lineAt((l) => l.type === 'ticket' && l.id === 'web-16-super' && l.superseded_by);
  at.edge19 = lineAt((l) => l.type === 'ticket' && l.op === 'set' && l.id === 'web-19-missing' && Array.isArray(l.depends_on));
  at.q0 = lineAt((l) => l.type === 'question' && l.op === 'new' && l.id === q0);
  at.start04 = lineAt((l) => l.type === 'phase' && l.by === 'web-04-holder' && l.to === 'starting');
  for (const id of ['web-45-lateclaim', 'web-46-lateguess']) at[id] = lineAt((l) => l.type === 'ticket' && l.op === 'new' && l.id === id);
  at.park = lineAt((l) => l.type === 'goal' && l.id === P.G.lo && l.hold);
  for (const id of ['web-21-howner', 'web-22-hq', 'web-23-hqd', 'web-24-hfail', 'web-25-hext', 'web-26-hnone', 'web-37-hchore']) at[id] = lineAt((l) => l.type === 'ticket' && l.id === id && typeof l.held === 'string');
});

test('C1: waits --json lists every open ticket that is not building, parked included, each wait {class, kind, ref, clear, since, words}', () => {
  const ids = R1.tickets.map((x) => x.id);
  for (const id of ['web-28-parked', 'web-06-planahead', 'web-02-dep', 'web-05-claimed', 'web-07-guess', 'web-08-asked', 'web-11-order', 'web-18-onsuper', 'web-19-missing', 'web-20-hres', 'web-26-hnone']) assert.ok(ids.includes(id), `${id} is listed`);
  for (const id of ['web-04-holder', 'web-31-buildahead', 'web-33-specready', 'web-29-starting', 'web-01-base', 'web-16-super']) assert.ok(!ids.includes(id), `${id} is not listed (building, landed or superseded)`);
  assert.deepEqual(ids, [...ids].sort(), 'sorted by id');
  const kinds = new Set(R1.tickets.flatMap((x) => x.waits.map((w) => `${w.class} ${w.kind}`)));
  for (const k of ['real dependency', 'real claim', 'real owner', 'real hold', 'artificial order-edge', 'artificial superseded-edge', 'artificial missing-edge', 'artificial footprint-guess', 'artificial resolved-hold']) assert.ok(kinds.has(k), `a ${k} is read`);
  for (const w of R1.tickets.flatMap((x) => x.waits)) {
    assert.deepEqual(Object.keys(w).filter((k) => !['inverted', 'paused'].includes(k)), ['class', 'kind', 'ref', 'clear', 'since', 'words']);
    assert.ok(typeof w.words === 'string' && w.words.length > 0);
  }
  assert.equal(on(R1, 'web-28-parked', 'web-03-open').kind, 'dependency');
  assert.equal(on(R1, 'web-06-planahead', 'web-03-open').kind, 'dependency');
  assert.equal(text.status, 0);
  assert.match(text.out, /^web-11-order {2}artificial$/m);
  assert.match(text.out, /^ {2}real claim web-04-holder since /m);
  assert.match(text.one.out, /web-04-holder is building: it has no waits/);
});

test('C2: each kind with its class and who clears it', () => {
  const is = (w, cls, kind, ref, clear) => assert.deepEqual([w.class, w.kind, w.ref, w.clear], [cls, kind, ref, clear]);
  is(on(R1, 'web-02-dep', 'web-03-open'), 'real', 'dependency', 'web-03-open', null);
  is(only(R1, 'web-05-claimed'), 'real', 'claim', 'web-04-holder', null);
  is(only(R1, 'web-32-behindbuild'), 'real', 'claim', 'web-31-buildahead', null);
  is(only(R1, 'web-34-behindspec'), 'real', 'claim', 'web-33-specready', null);
  is(only(R1, 'web-07-guess'), 'artificial', 'footprint-guess', 'web-06-planahead', 'kit');
  is(only(R1, 'web-08-asked'), 'real', 'owner', q0, null);
  is(only(R1, 'web-11-order'), 'artificial', 'order-edge', 'web-10-lodep', 'supervisor');
  is(only(R1, 'web-18-onsuper'), 'artificial', 'superseded-edge', 'web-16-super', 'supervisor');
  is(only(R1, 'web-19-missing'), 'artificial', 'missing-edge', 'zz-99-gone', 'supervisor');
  is(only(R1, 'web-20-hres'), 'artificial', 'resolved-hold', 'web-20-hres', 'kit');
  // behind a dependency, an overlap with a builder or a planner is no wait yet
  is(only(R1, 'web-39-behinddep'), 'real', 'dependency', 'web-03-open', null);
  is(only(R1, 'web-40-behindguess'), 'real', 'dependency', 'web-03-open', null);
  // the dependency's open question is the dependent's wait too
  is(only(R1, 'web-41-askeddep'), 'real', 'owner', q3, null);
  assert.deepEqual(row(R1, 'web-42-onasked').waits.map((w) => [w.class, w.kind, w.ref]), [['real', 'dependency', 'web-41-askeddep'], ['real', 'owner', q3]]);
  // a detail question, open on its ticket, is no wait
  assert.ok(P.lines().some((l) => l.type === 'question' && l.id === qd && l.detail === true && l.ticket === 'web-43-detail'), 'the detail question is in the log');
  assert.deepEqual(row(R1, 'web-43-detail').waits, []);
});

test('C3: a cross-feature collision edge with no why is an order-edge; with a depends_why, or within a feature, a real dependency', () => {
  assert.equal(only(R1, 'web-13-order3').kind, 'order-edge');
  assert.deepEqual([only(R2, 'web-13-order3').class, only(R2, 'web-13-order3').kind], ['real', 'dependency']);
  assert.deepEqual(only(R2, 'web-11-order'), only(R1, 'web-11-order'), 'the why is read for its own edge only');
  assert.deepEqual([only(R1, 'web-14-samefeat').class, only(R1, 'web-14-samefeat').kind], ['real', 'dependency']);
});

test('C4: inverted when the dependency\'s priority is 3 or more worse, paused when its goal is not running, in the one entry', () => {
  assert.equal(only(R1, 'web-11-order').inverted, true, '5 vs 1');
  assert.equal(only(R1, 'web-13-order3').inverted, undefined, '3 vs 1');
  assert.equal(only(R1, 'web-36-order4').inverted, true, '4 vs 1');
  for (const id of ['web-11-order', 'web-13-order3', 'web-36-order4']) assert.equal(only(R1, id).paused, undefined, `${id} not paused while lo runs`);
  const w = only(R3, 'web-11-order');
  assert.deepEqual([w.kind, w.inverted, w.paused], ['order-edge', true, true]);
});

test('C5: a hold is resolved only when the supervisor wrote it and every cause is done; seven others stay real', () => {
  assert.equal(only(R1, 'web-20-hres').kind, 'resolved-hold');
  for (const id of ['web-21-howner', 'web-22-hq', 'web-23-hqd', 'web-24-hfail', 'web-25-hext', 'web-26-hnone', 'web-37-hchore']) {
    const w = only(R1, id);
    assert.deepEqual([w.class, w.kind, w.ref, w.clear], ['real', 'hold', id, null], id);
  }
});

test('C6: since is the time of the structured line or landing that began the wait', () => {
  assert.equal(on(R1, 'web-02-dep', 'web-03-open').since, at.edge02, 'the edge added by a later line');
  assert.equal(on(R1, 'web-38-twodeps', 'web-03-open').since, at.base, 'its other dependency landed after the edge');
  assert.equal(only(R1, 'web-20-hres').since, at.base, 'the cause landed after the hold');
  assert.equal(only(R1, 'web-18-onsuper').since, at.super);
  assert.equal(only(R1, 'web-19-missing').since, at.edge19);
  assert.equal(only(R1, 'web-08-asked').since, at.q0);
  // claim and footprint-guess: the latest of the holder's start, the ticket's creation and the landings
  assert.equal(only(R1, 'web-05-claimed').since, at.start04, 'the holder started last');
  assert.equal(only(R1, 'web-45-lateclaim').since, at['web-45-lateclaim'], 'the ticket was made last (claim)');
  assert.equal(only(R1, 'web-46-lateguess').since, at['web-46-lateguess'], 'the ticket was made last (footprint-guess)');
  assert.equal(only(R1, 'web-47-landedlast').since, at.base, 'its dependency landed last');
  for (const id of ['web-21-howner', 'web-22-hq', 'web-23-hqd', 'web-24-hfail', 'web-25-hext', 'web-26-hnone', 'web-37-hchore']) assert.equal(only(R1, id).since, at[id], id);
  const g = only(R3, 'web-10-lodep');
  assert.deepEqual([g.class, g.kind, g.ref, g.since], ['real', 'hold', `goal:${P.G.lo}`, at.park]);
});

test('C7: a ticket is artificial only when every wait is', () => {
  for (const id of ['web-11-order', 'web-07-guess', 'web-20-hres', 'web-19-missing']) assert.equal(row(R1, id).artificial, true, id);
  for (const id of ['web-27-mixed', 'web-05-claimed', 'web-21-howner']) assert.equal(row(R1, id).artificial, false, id);
  assert.deepEqual(row(R1, 'web-27-mixed').waits.map((w) => w.class).sort(), ['artificial', 'real']);
});

test('C9: no tmux is asked: a stand-in tmux that logs each call and fails sees none, and the read is the same', () => {
  const dir = fs.mkdtempSync(path.join(F.base, 'tmux-'));
  const calls = path.join(dir, 'calls');
  fs.writeFileSync(path.join(dir, 'tmux'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${calls}"\nexit 1\n`, { mode: 0o755 });
  const was = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${was}`;
  try {
    // the stand-in is reached: a command that asks tmux (a planner's pane) logs a call
    P.raw(['moves', '--json']);
    assert.ok(fs.existsSync(calls), 'moves asks the stand-in, so the stand-in is on PATH');
    fs.rmSync(calls);
    const R = read();
    assert.equal(fs.existsSync(calls), false, `waits asked tmux: ${fs.existsSync(calls) ? cliRead(fs.readFileSync, fs, calls, 'utf8') : ''}`);
    assert.deepEqual(R, R3);
  } finally {
    process.env.PATH = was;
  }
  const w = only(R3, 'web-30-afterstart');
  assert.deepEqual([w.class, w.kind, w.ref], ['real', 'claim', 'web-29-starting'], 'a worker only starting holds its parts');
});

test('C8: no words decide a class: every reason, question, act and message text rewritten, the read is the same', () => {
  const dir = path.join(F.old, 'docs/devteam/run/log');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl'));
  const was = new Map(files.map((f) => [f, cliRead(fs.readFileSync, fs, path.join(dir, f))]));
  let n = 0;
  try {
    for (const f of files) {
      const out = String(was.get(f)).split('\n').map((l) => {
        if (!l.trim()) return l;
        const o = JSON.parse(l);
        for (const k of ['held', 'reason', 'question', 'what', 'text', 'detail', 'title']) if (typeof o[k] === 'string' && o[k].trim()) o[k] = `rewritten ${++n}`;
        return JSON.stringify(o);
      });
      fs.writeFileSync(path.join(dir, f), out.join('\n'));
    }
    assert.ok(n > 20, `texts rewritten: ${n}`);
    const R4 = read();
    // the whole read, words included: they are made from ids and files, never from a line's text
    assert.deepEqual(read(), R3);
  } finally {
    for (const [f, b] of was) fs.writeFileSync(path.join(dir, f), b);
  }
});
