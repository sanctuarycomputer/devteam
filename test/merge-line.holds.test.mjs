// The merge line: a linked repo's own line, and merge holds.
// Its fleet and helpers are in ./lib/merge-line-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, review, write } from './lib/kit.mjs';
import { homeRecords, readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { kitFns } from './lib/kit-code.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { MIN, F, old, ok, g, SUP, sup, first, stamp, origin, G, RUN, LOG, sv, add, world, movesNow, move, metrics, said, statusOf, SEVEN, H } from './lib/merge-line-fixture.mjs';

test('records in home: a code fix since its finals, answered with info, is in line; a final with no Records line keeps it out', () => {
  for (const withRecords of [true, false]) {
    const L = recordsFixture(`merge-line-fix-${withRecords}`);
    try {
      const id = 'console-01-a';
      const t = readyInHome(L, id);
      if (!withRecords) homeRecords(L, id, { 'reviews/final-1.md': review('reviewer-b', t.code) });
      L.okIn(L.old, ['phase', 'awaiting-word'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
      write(path.join(t.w, 'src/main.js'), 'fixed\n');
      L.g(['commit', '-qam', 'fix'], t.w);
      L.g(['push', '-q', 'origin', `ticket/${id}`], t.w);
      const log = path.join(L.old, 'docs/devteam/run/log');
      const sup = fs.readdirSync(log).find((f) => f.startsWith('supervisor'));
      const put1 = (file, o) => fs.appendFileSync(path.join(log, file), `${JSON.stringify({ v: 1, op: 'new', type: 'message', at: new Date().toISOString(), text: 'a line', sha: null, ...o })}\n`);
      const mid = `m-${stamp(Date.now())}-${id}`;
      put1(`${id}.jsonl`, { id: mid, by: id, to: 'supervisor', kind: 'info', re: null, ticket: null });
      put1(sup, { id: `m-${stamp(Date.now() + 1)}-supervisor`, by: 'supervisor', to: id, kind: 'info', re: mid, ticket: id });
      const mv = json(L.okIn(L.old, ['moves', '--json'], SUP)).moves.find((m) => m.subject === `ticket:${id}`);
      if (withRecords) assert.match(mv.words, /^Confirm its fixes since its final reviews approved it/, JSON.stringify(mv));
      // the ruling copied into the home records: its records verdict no longer holds (check-ticket's
      // verdictHolds: only newly added review records), for merge too, so out of line, as check-ticket says
      if (withRecords) {
        homeRecords(L, id, { 'spec.md': '# spec\n\n## Rulings\n\n- fix the Minor now\n' });
        const again = json(L.okIn(L.old, ['moves', '--json'], SUP)).moves.find((m) => m.subject === `ticket:${id}`);
        assert.equal(again.move, 'give-word', JSON.stringify(again));
      }
      else assert.equal(mv.move, 'give-word', 'no Records line');
    } finally { L.done(); }
  }
});

test('a linked repo has its own line and clock; records in home count there, and void it when they change', () => {
  const L = recordsFixture('merge-line-link');
  try {
    const id = 'console-01-a';
    const t = readyInHome(L, id);
    L.okIn(L.old, ['phase', 'awaiting-word'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
    const mv = () => json(L.okIn(L.old, ['moves', '--json'], SUP)).moves.find((m) => m.subject === `ticket:${id}`);
    assert.equal(mv().move, 'merge-it', JSON.stringify(mv()));
    write(path.join(t.rw, 'docs/devteam/project/tickets', id, 'plan.md'), '# another plan\n');
    L.g(['commit', '-qam', 'plan changed'], t.rw);
    assert.equal(mv().move, 'give-word', 'its records changed since the review');
  } finally { L.done(); }
});

// A merge hold (merge hold <repo>): the supervisor holds a repo's merges on purpose, such as a freeze
// of main for a scheduled run. Its line reads HELD with the reason and end, not STALLED, raises
// nothing, and merge waits; released or ended, a stuck line reads STALLED again. Only the supervisor holds.
test('a merge hold reads HELD, not STALLED, and raises nothing; merge waits; released or ended it is STALLED again; only the supervisor holds', () => {
  const three = SEVEN.slice(0, 3);
  world(three, 15 * H);
  assert.match(statusOf('ch-02-b'), /WAITING TO MERGE: 2 of 3, last landing 15 h ago, STALLED\]/);
  assert.match(sup(['merge', 'hold', 'merge-line', '--reason', 'main frozen for the nightly run', '--until', '6h']), /^held merges in home until .*Z: main frozen for the nightly run$/);
  const line = statusOf('ch-02-b');
  assert.match(line, /WAITING TO MERGE: 2 of 3, last landing 15 h ago, HELD: main frozen for the nightly run \(until \d{4}-\d\d-\d\dT\d\d:\d\dZ\)\]/);
  assert.doesNotMatch(line, /STALLED/);
  assert.match(ok(old, ['status'], SUP), /^merge hold\s+home\s+\[HELD: main frozen for the nightly run/m);
  const ms = movesNow();
  assert.deepEqual(three.map((t) => [move(t.id, ms).move, move(t.id, ms).flag]), three.map(() => ['merge-held', 'waiting']));
  assert.match(move('ch-01-a', ms).words, /^Held from merging in merge-line: main frozen for the nightly run, until /);
  assert.equal(ms.get(`goal:${G}`).flag, 'waiting');
  const m = metrics();
  assert.deepEqual(said(m), [], 'no move-stalled while held');
  assert.deepEqual(m.merge_holds.map((h) => [h.repo, h.reason, h.ended]), [['home', 'main frozen for the nightly run', false]]);
  const r = F.run(old, ['merge', 'ch-01-a'], SUP);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /home's merges are held until .*: main frozen for the nightly run\. Merge once it ends, or lift it first: merge release home/);
  // only the supervisor holds or releases
  for (const role of [{ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-01-a' }, { DEVTEAM_ROLE: 'operator' }]) {
    for (const args of [['merge', 'hold', 'home', '--reason', 'mine'], ['merge', 'release', 'home']]) {
      const x = F.run(old, args, role);
      assert.notEqual(x.status, 0, `${role.DEVTEAM_ROLE}: ${args.join(' ')}`);
      assert.match(x.err, role.DEVTEAM_ROLE === 'worker' ? /the supervisor does this/ : /the operator only reads/);
    }
  }
  // refusals: no reason, past the 48 h cap, an end gone by, no such repo
  assert.match(F.run(old, ['merge', 'hold', 'home'], SUP).err, /merge hold needs --reason/);
  assert.match(F.run(old, ['merge', 'hold', 'home', '--reason', 'x', '--until', '49h'], SUP).err, /a merge hold lasts at most 48 h/);
  assert.match(F.run(old, ['merge', 'hold', 'home', '--reason', 'x', '--until', '2020-01-01T00:00Z'], SUP).err, /has gone by/);
  assert.match(F.run(old, ['merge', 'hold', 'nowhere', '--reason', 'x'], SUP).err, /nowhere is not home or a repo link/);
  // released: the stuck line reads STALLED again
  assert.match(sup(['merge', 'release', 'home', '--reason', 'the run is done']), /^released the merge hold on home$/);
  assert.match(statusOf('ch-02-b'), /, STALLED\]/);
  assert.deepEqual(said(), ['move-stalled ticket:ch-01-a merge-line:']);
  assert.match(F.run(old, ['merge', 'release', 'home'], SUP).err, /home's merges are not held/);

  // ended: a hold whose end has gone by, never released, hides nothing
  world(three, 15 * H);
  add(sv, { id: `a-${stamp(Date.now() - 50 * H)}-supervisor`, type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held merges', refs: [], reversible: true, merge_hold: { reason: 'forgotten freeze', until: new Date(Date.now() - 2 * H).toISOString() } }, 50 * H);
  assert.match(statusOf('ch-02-b'), /, STALLED \(its merge hold ended at .*Z \(forgotten freeze\): merge release home\)\]/);
  assert.match(ok(old, ['status'], SUP), /^merge hold\s+home\s+\[its merge hold ended at/m);
  const m2 = metrics();
  assert.deepEqual(said(m2), ['move-stalled ticket:ch-01-a merge-line:']);
  assert.match(m2.findings.find((x) => x.kind === 'move-stalled').detail, /its merge hold ended at .*forgotten freeze/);
  assert.equal(m2.merge_holds[0].ended, true);
});

// PR #1537 review: a hold keeps tickets aged past next_move_stall_hours in line; the 48 h cap holds on
// read; an --until with no zone is refused; renewals back to back are one run, raised past 48 h.
test('a merge hold keeps old approvals in line, caps itself on read, wants a zone, and counts renewals as one run', () => {
  const old3 = SEVEN.slice(0, 3).map((t, i) => ({ ...t, ago: (30 + i) * H }));
  world(old3, 40 * H);
  assert.equal(move('ch-01-a').move, 'give-word', 'aged out of line with no hold');
  sup(['merge', 'hold', 'home', '--reason', 'frozen', '--until', '40h']);
  const ms = movesNow();
  assert.deepEqual(old3.map((t) => [move(t.id, ms).move, move(t.id, ms).flag]), old3.map(() => ['merge-held', 'waiting']));
  assert.deepEqual(said(), [], 'no move-stalled, no waiting-on-supervisor');
  assert.match(statusOf('ch-02-b'), /HELD: frozen \(until /);
  assert.doesNotMatch(statusOf('ch-02-b'), /WAITING ON SUPERVISOR|STALLED/);

  assert.match(F.run(old, ['merge', 'hold', 'home', '--reason', 'x', '--until', '2099-01-01T09:00'], SUP).err, /names no zone/);

  // a line whose until is past the cap still ends 48 h after its act (once ended, aged tickets leave the line)
  world(SEVEN.slice(0, 3), 15 * H);
  const actAt = (ago) => `a-${stamp(Date.now() - ago)}-supervisor`;
  add(sv, { id: actAt(50 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'too long', until: new Date(Date.now() + 10 * H).toISOString() } }, 50 * H);
  assert.match(statusOf('ch-02-b'), /STALLED \(its merge hold ended at .*too long/);
  assert.equal(metrics().merge_holds[0].ended, true);
  const lc = F.run(old, ['log-check'], SUP);
  assert.match(`${lc.out}\n${lc.err}`, /merge_hold\.until is at most 48 h after the act/);

  // renewed back to back: one run since the first, raised past 48 h
  world(old3, 40 * H);
  add(sv, { id: actAt(50 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'first', until: new Date(Date.now() - 3 * H).toISOString() } }, 50 * H);
  add(sv, { id: actAt(4 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'renewed', until: new Date(Date.now() + 6 * H).toISOString() } }, 4 * H);
  assert.match(statusOf('ch-02-b'), /HELD: renewed \(until .*Z; held since .*Z, 2 d in all\)/);
  const m = metrics();
  assert.equal(m.merge_holds[0].held_since.slice(0, 13), new Date(Date.now() - 50 * H).toISOString().slice(0, 13));
  const f = m.findings.find((x) => x.kind === 'merge-hold-long');
  assert.ok(f, 'merge-hold-long raised');
  assert.equal(f.subject, 'home');
  // a gap between holds starts a new run
  world(old3, 40 * H);
  add(sv, { id: actAt(50 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'first', until: new Date(Date.now() - 10 * H).toISOString() } }, 50 * H);
  add(sv, { id: actAt(4 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'later', until: new Date(Date.now() + 6 * H).toISOString() } }, 4 * H);
  assert.doesNotMatch(statusOf('ch-02-b'), /held since/);
  assert.ok(!metrics().findings.some((x) => x.kind === 'merge-hold-long'));
});

// PR #1537 review 2: a release or an end and a new hold soon after carry the run on (no landing
// between); a real gap or a ticket landing starts a new one. --dry-run writes nothing.
test('a merge hold run survives release-then-hold and end-then-hold, resets on a gap or a landing; --dry-run writes nothing', () => {
  const three = SEVEN.slice(0, 3);
  const actAt = (ago) => `a-${stamp(Date.now() - ago)}-supervisor`;
  const iso = (ms) => new Date(Date.now() + ms).toISOString();
  const hold = (ago, until, reason) => add(sv, { id: actAt(ago), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason, until: iso(until) } }, ago);
  const release = (ago) => add(sv, { id: actAt(ago), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'released', refs: [], reversible: true, merge_hold: null }, ago);
  const cases = {
    'released, then held an hour later': [() => { hold(50 * H, -2 * H, 'first'); release(5 * H); hold(4 * H, 6 * H, 'again'); }, true],
    'ended, then held minutes later': [() => { hold(50 * H, -3 * H, 'first'); hold(3 * H - 10 * MIN, 6 * H, 'again'); }, true],
    'a gap past 3 h': [() => { hold(50 * H, -10 * H, 'first'); hold(4 * H, 6 * H, 'later'); }, false],
    'a ticket landed between': [() => { hold(50 * H, -3 * H, 'first'); add(sv, { id: actAt(150 * MIN), type: 'act', by: 'supervisor', class: 'merge-word', what: `merged ticket/ch-90-done at ${'a'.repeat(40)}`, refs: ['ch-90-done'], reversible: false }, 150 * MIN); hold(2 * H, 6 * H, 'later'); }, false],
  };
  for (const [why, [fn, carried]] of Object.entries(cases)) {
    world(three, 15 * H);
    fn();
    const m = metrics();
    assert.equal(m.merge_holds[0].ended, false, why);
    assert.equal(m.merge_holds[0].held_since.slice(0, 13) === new Date(Date.now() - 50 * H).toISOString().slice(0, 13), carried, `${why}: held_since ${m.merge_holds[0].held_since}`);
    assert.equal(m.findings.some((x) => x.kind === 'merge-hold-long'), carried, `${why}: merge-hold-long`);
    if (carried) assert.match(statusOf('ch-02-b'), /held since .*Z, 2 d in all/, why);
  }

  // --dry-run: says what it would do, writes nothing
  world(three, 15 * H);
  assert.match(sup(['merge', 'hold', 'home', '--reason', 'frozen', '--until', '6h', '--dry-run']), /^dry run: would hold merges in home until .*Z: frozen; nothing written$/);
  assert.match(statusOf('ch-02-b'), /, STALLED\]/);
  assert.equal(metrics().merge_holds, undefined);
  sup(['merge', 'hold', 'home', '--reason', 'frozen', '--until', '6h']);
  assert.match(sup(['merge', 'release', 'home', '--dry-run']), /^dry run: would release the merge hold on home \(frozen\); nothing written$/);
  assert.match(statusOf('ch-02-b'), /HELD: frozen/);
});

// PR #1537 review 3: a cached merge-held move stalls at its hold's end, not 48 h on; a corrected old
// hold still counts towards the run.
test('a cached merge-held move stalls at its until; a corrected hold still counts towards the run', () => {
  const { moveFlag } = kitFns(path.join(old, 'docs/devteam'), ['moveFlag'], { Date }, ['MERGE_LINE_STOPPED_MS', 'MERGE_HOLD_CAP_MS']);
  const three = SEVEN.slice(0, 3);
  world(three, 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'an hour', '--until', '1h']);
  metrics();
  const cached = json(cliRead(fs.readFileSync, fs, path.join(RUN, 'cache/next-moves.json'), 'utf8')).moves;
  assert.ok(Math.abs(Date.parse(move('ch-01-a').until) - (Date.now() + H)) < 10 * MIN, 'the ticket move carries its until');
  for (const subject of [`goal:${G}`]) {
    const m = cached.find((x) => x.subject === subject);
    assert.equal(m.move, 'merge-held', subject);
    assert.ok(Math.abs(Date.parse(m.until) - (Date.now() + H)) < 10 * MIN, `${subject}: until ${m.until}`);
    assert.equal(moveFlag(m).flag, 'waiting', subject);
    assert.equal(moveFlag({ ...m, until: new Date(Date.now() - MIN).toISOString() }).flag, 'stalled', `${subject}: past its until`);
  }
  assert.ok(!cached.some((x) => x.move !== 'merge-held' && 'until' in x), 'until is on merge-held moves only');

  // an old hold corrected at a retro still held the repo: the run is not reset
  world(three, 15 * H);
  const actAt = (ago) => `a-${stamp(Date.now() - ago)}-supervisor`;
  const first = actAt(50 * H);
  add(sv, { id: first, type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'first', until: new Date(Date.now() - 3 * H).toISOString() } }, 50 * H);
  add(sv, { id: actAt(4 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'renewed', until: new Date(Date.now() + 6 * H).toISOString() } }, 4 * H);
  ok(old, ['correct', first, '--retro', '--reason', 'held too long'], SUP);
  const m = metrics();
  assert.equal(m.merge_holds[0].held_since.slice(0, 13), new Date(Date.now() - 50 * H).toISOString().slice(0, 13));
  assert.ok(m.findings.some((x) => x.kind === 'merge-hold-long'), 'merge-hold-long still raised');
});

// PR #1537 review 4: the hold in force is the newest uncorrected act; a copy as another move drops
// until, and a wait behind a held root stalls when that root's hold ends, cached or not.
test('a corrected release or renewal leaves the hold before it; dependents and goals behind a held ticket stall when the hold ends', () => {
  const three = SEVEN.slice(0, 3);
  const lastAct = () => cliRead(fs.readFileSync, fs, path.join(LOG, sv), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.type === 'act' && l.class === 'merge-hold').at(-1).id;
  world(three, 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'first', '--until', '6h']);
  sup(['merge', 'release', 'home']);
  assert.match(statusOf('ch-02-b'), /, STALLED\]/);
  ok(old, ['correct', lastAct(), '--retro', '--reason', 'released by mistake'], SUP);
  assert.match(statusOf('ch-02-b'), /HELD: first/, 'a corrected release brings the hold back');
  world(three, 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'first', '--until', '6h']);
  sup(['merge', 'hold', 'home', '--reason', 'renewed', '--until', '8h']);
  ok(old, ['correct', lastAct(), '--retro', '--reason', 'renewed by mistake'], SUP);
  assert.match(statusOf('ch-02-b'), /HELD: first/, 'a corrected renewal keeps the earlier hold');

  // a dependent and the goal behind a held ticket
  const { moveFlag } = kitFns(path.join(old, 'docs/devteam'), ['moveFlag'], { Date }, ['MERGE_LINE_STOPPED_MS', 'MERGE_HOLD_CAP_MS']);
  const dep = { id: 'ch-09-dep', ago: 2 * H, final: false, phase: 'blocked', ticket: { depends_on: ['ch-01-a'] } };
  world([...three, dep], 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'an hour', '--until', '1h']);
  const d = move('ch-09-dep');
  assert.equal(d.move, 'waits-for-ticket', JSON.stringify(d));
  assert.equal(d.flag, 'waiting');
  assert.ok(!('until' in d), 'a copy as another move has no until');
  const root = d.chain.roots.find((r) => r.id === 'ch-01-a');
  assert.equal(root.move, 'merge-held');
  assert.ok(Date.parse(root.until) > Date.now(), 'its held root carries its until');
  assert.equal(moveFlag(d).flag, 'waiting');
  const past = (m) => ({ ...m, chain: { ...m.chain, roots: m.chain.roots.map((r) => (r.until ? { ...r, until: new Date(Date.now() - MIN).toISOString() } : r)) } });
  assert.equal(moveFlag(past(d)).flag, 'stalled', 'read back past the root\'s hold, the wait is stalled');
  metrics();
  for (const g of json(cliRead(fs.readFileSync, fs, path.join(RUN, 'cache/next-moves.json'), 'utf8')).moves) {
    if (g.move !== 'merge-held') assert.ok(!('until' in g), `${g.subject} ${g.move}: no until`);
    else assert.equal(moveFlag({ ...g, until: new Date(Date.now() - MIN).toISOString() }).flag, 'stalled');
    if (g.chain) assert.equal(moveFlag(past(g)).flag, 'stalled', `${g.subject}: stalled past the root's hold`);
  }
  // the hold ended, never released: the dependent is stalled behind the stuck line
  world([...three, dep], 15 * H);
  add(sv, { id: `a-${stamp(Date.now() - 10 * H)}-supervisor`, type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'gone', until: new Date(Date.now() - H).toISOString() } }, 10 * H);
  const ms = movesNow();
  assert.equal(move('ch-09-dep', ms).flag, 'stalled', JSON.stringify(move('ch-09-dep', ms)));
  assert.equal(ms.get(`goal:${G}`).flag, 'stalled');
});

// G10's waits-for-goal copies only a draft goal's move (planAfterBlockers), and a draft goal's move is
// never a ticket's (G5 to G11): so no waits-for-goal ever copies a merge hold. A goal planned after a
// held, ready goal is not held up by it at all; the line stays the held goal's.
test('a goal planned after a held goal never copies the hold (waits-for-goal follows only drafts)', () => {
  world(SEVEN.slice(0, 3), 15 * H);
  const G2 = first(sup(['goal', 'add', '--title', 'After the line', '--outcome', 'it follows', '--measure', 'the owner says it follows', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it follow?', '--non-goals', 'none', '--preconditions', 'one', '--priority', '2', '--from', origin]));
  sup(['goal', 'set', G2, '--plan-after', G, '--reason', 'it builds on the line']);
  sup(['merge', 'hold', 'home', '--reason', 'an hour', '--until', '1h']);
  const ms = movesNow();
  assert.equal(ms.get(`goal:${G}`).move, 'merge-held');
  const w = ms.get(`goal:${G2}`);
  assert.notEqual(w.move, 'waits-for-goal', JSON.stringify(w));
  assert.ok(!('until' in w) && !w.chain, 'nothing of the hold reaches it');
  assert.ok(![...ms.values()].some((m) => m.move === 'waits-for-goal' && m.until), 'no waits-for-goal carries a hold');
});
