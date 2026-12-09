// The age ladder (kit-297; design every-goal-always-has-a-next-move, "The age ladder"). Rung 1: a
// supervisor move past next_move_owed_minutes raises the finding that covers it at high, in place of
// its own severity, and no move-owed beside it; owner-held and quiet moves never climb; wait wakes when
// a move turns owed. Rung 2: a stalled move (by age, a hold whose date went by among them) can't be set
// aside without the next step and a date (ack --next "<move>" --by <time>, at most 7 days ahead): the
// ack stores next and until, and lasts until then; acks before a move's since never count toward it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { elapse } from './lib/kit-1202-shared.mjs';
import { loadRuling } from './lib/kit-1202-ack-budget.mjs';
import { fleetFixture, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// fleetFixture's done() runs tmux kill-server under its own TMUX_TMPDIR: a TMUX inherited from a pane
// would point it at the box's server instead
delete process.env.TMUX;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const MIN = 60000;
const H = 60 * MIN;
const DAY = 24 * H;
const first = (s) => s.split('\n')[0].trim();
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

// A fleet with one goal, one feature and the tickets named, the settings given added to settings.md.
function project(name, settings, ids) {
  const F = fleetFixture(name);
  fixtures.push(F);
  const { old, ok, run, g } = F;
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  const extra = Object.entries(settings).map(([k, v]) => `, "${k}": ${JSON.stringify(v)}`).join('');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "git"${extra}`));
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const sup = (args) => ok(old, args, SUP);
  const fails = (args, role = SUP) => { const r = run(old, args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  const O = first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']));
  const goal = (title, feature, prio) => {
    const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', String(prio), '--from', O]));
    sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
    ok(old, ['goal', 'decide', G, 'approve', '--force']);
    sup(['feature', 'add', feature, '--json', JSON.stringify({ title: `Feature ${feature}`, goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: `${feature.slice(0, 2).toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]);
    return G;
  };
  const ticket = (id, feature) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })]);
  const G = goal('Building', 'building', 1);
  for (const id of ids) ticket(id, 'building');
  const phase = (id, to) => ok(old, ['phase', to], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
  const metrics = () => json(ok(old, ['metrics', '--json']));
  const finding = (kind, subject) => metrics().findings.find((x) => x.kind === kind && String(x.subject) === subject);
  const move = (subject) => json(ok(old, ['moves', '--json'])).moves.find((m) => m.subject === subject) ?? assert.fail(`${subject} has a move`);
  const ago = (ms) => elapse(old, ms);
  const ackLines = () => json(ok(old, ['log', '--json'])).filter((o) => o.type === 'observation' && o.kind === 'finding-ack');
  return { F, old, ok, run, g, sup, fails, O, G, goal, ticket, phase, metrics, finding, move, ago, ackLines };
}

// The dashboard's owner ack route, run on its own: dashboardActions' text() check and its ack entry, read
// from the fixture's devteam.mjs; it returns the command it would run, or null for a body it refuses
function ackRoute(old) {
  const src = cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'utf8');
  const at = src.indexOf('function dashboardActions()');
  const piece = (from) => { const i = src.indexOf(from, at); assert.ok(at >= 0 && i >= 0, from); return src.slice(i, src.indexOf('\n', i)); };
  const fn = vm.runInNewContext(`${piece('  const text = ')}\n({ ${piece('    ack: (b) =>').trim()} }).ack`);
  // out of the vm's realm, so deepEqual compares values
  return (b) => JSON.parse(JSON.stringify(fn(b)));
}
// owedCovers alone, from devteam.mjs (as loadMoveFindings loads moveFindings); its array copied out of
// the vm's realm, its items the very objects given
function loadOwedCovers() {
  const src = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8');
  const i = src.indexOf('\nfunction owedCovers(');
  assert.ok(i >= 0, 'devteam.mjs defines owedCovers');
  const fn = vm.runInContext(`${src.slice(i, src.indexOf('\n}\n', i) + 2)}\n;owedCovers`, vm.createContext({}));
  return (...a) => [...fn(...a)];
}
// An ISO time ms from now, and its date (YYYY-MM-DD)
const fromNow = (ms) => new Date(Date.now() + ms).toISOString();
const dateFromNow = (ms) => fromNow(ms).slice(0, 10);
// A ticket's held_until in the live log set to date, by hand: ticket hold refuses a date gone by
function heldUntil(old, id, date) {
  const dir = path.join(old, 'docs/devteam/run/log');
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const p = path.join(dir, f);
    const out = cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => {
      if (!l.includes(`"id":"${id}"`) || !l.includes('"held_until":"')) return l;
      n++;
      return l.replace(/"held_until":"[^"]+"/, `"held_until":"${date}"`);
    }).join('\n');
    fs.writeFileSync(p, out);
  }
  assert.ok(n > 0, `no held_until on ${id}`);
}
// Every finding-ack's until in the live log moved back by ms, as if that long had passed (elapse moves
// only the lines' own at).
function untilBack(old, ms) {
  const dir = path.join(old, 'docs/devteam/run/log');
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const p = path.join(dir, f);
    fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').replace(/"until":"([^"]+)"/g, (_, t) => { n++; return `"until":"${new Date(Date.parse(t) - ms).toISOString()}"`; }));
  }
  assert.ok(n > 0, 'untilBack moved no until');
}

// Rung 1's fleet: owed after 90 min, stalled only after 1000 h, the window an ack lasts the default.
let P1;
const p1 = () => (P1 ??= project('ladder-rung1', { next_move_owed_minutes: 90, next_move_stall_hours: 1000 }, ['ch-01-word', 'ch-02-asked', 'ch-04-stage', 'ch-05-other', 'ch-06-ruled']));

test('next-moves A20: an owed supervisor move raises its covering finding at high, and no move-owed; owner-held and quiet moves never climb; wait wakes when a move turns owed', async (t) => {
  await t.test('owedCovers picks only an owed supervisor move\'s own-subject covers', () => {
    const owedCovers = loadOwedCovers();
    const cover = { kind: 'waiting-on-supervisor', subject: 'ch-1' };
    const t5 = (o = {}) => ({ subject: 'ticket:ch-1', move: 'give-word', holder: 'supervisor', ref: null, covered_by: [cover], quiet: null, via: null, flag: 'owed', rung: 1, ...o });
    const one = { severity: 'medium', kind: 'waiting-on-supervisor', subject: 'ch-1' };
    const two = { severity: 'medium', kind: 'waiting-on-supervisor', subject: 'ch-2' };
    const got = owedCovers([t5()], [one, two]);
    assert.equal(got.length, 1, JSON.stringify(got));
    assert.equal(got[0], one, 'the very object raised, ch-1 alone');
    for (const flag of [null, 'stalled', 'waiting']) assert.deepEqual(owedCovers([t5({ flag })], [one, two]), [], `flag ${flag}`);
    assert.deepEqual(owedCovers([t5({ holder: 'owner' })], [one, two]), [], 'an owner-held move');
    assert.deepEqual(owedCovers([t5({ quiet: 'hold' })], [one, two]), [], 'a quiet move');
    assert.deepEqual(owedCovers([t5({ via: 'ticket:ch-9' })], [one, two]), [], 'a copied move');
    const idle = { severity: 'medium', kind: 'idle-capacity', subject: '2 ready' };
    assert.deepEqual(owedCovers([t5({ subject: 'ticket:ch-3', move: 'start-worker', covered_by: [{ kind: 'idle-capacity', subject: '*' }] })], [idle]), [], 'a * cover is never raised');
    const both = owedCovers([t5(), t5({ subject: 'goal:g-1', move: 'ask-goal-met' })], [one, two]);
    assert.equal(both.length, 1, 'two owed moves naming one cover return it once');
    assert.equal(both[0], one);
    // what an owner's ruling compares is the severity as raised (base), never rung 1's raise
    const { ackFacts, rulingHolds } = loadRuling(null);
    const x = { detail: 'the same words', severity: 'high' };
    Object.defineProperty(x, 'base', { value: { severity: 'medium' }, enumerable: false });
    assert.ok(rulingHolds({ facts: ackFacts('the same words'), severity: 'medium' }, x), 'a ruling at medium holds a cover raised high from medium');
  });
  const P = p1();
  P.phase('ch-01-word', 'awaiting-word');
  // one whose cover the owner sets aside from the Inbox before its move is owed
  P.phase('ch-06-ruled', 'awaiting-word');
  // the owner holds this one: an open question blocks it (T3), covered by blocked-on-owner
  P.sup(['ask', '--blocks', 'ch-02-asked', '--question', 'Which way for ch-02?', '--recommendation', 'left']);
  P.phase('ch-02-asked', 'awaiting-word');
  // a quiet one: its goal is parked (T2), its worker awaiting the word all the same
  const G2 = P.goal('Parked work', 'parked', 2);
  P.ticket('ch-03-quiet', 'parked');
  P.phase('ch-03-quiet', 'awaiting-word');
  P.ok(P.old, ['goal', 'hold', G2, 'park', '--owner', '--reason', 'not now']);
  P.ago(70 * MIN);
  // before the owe limit, the owner sets ch-06's cover aside from the Inbox (ask --acks, the owner's Yes)
  const ruled = P.sup(['ask', '--acks', 'waiting-on-supervisor ch-06-ruled', '--question', 'Set it aside?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'r']).split('\n').pop().trim();
  P.ok(P.old, ['answer', ruled, '--choice', 'Yes']);
  await t.test('under next_move_owed_minutes: the cover at its own severity (medium), the move at rung 0', () => {
    const m = P.move('ticket:ch-01-word');
    assert.equal(m.move, 'give-word');
    assert.equal(m.holder, 'supervisor');
    assert.deepEqual([m.flag, m.rung], [null, 0]);
    assert.equal(P.finding('waiting-on-supervisor', 'ch-01-word')?.severity, 'medium');
    assert.equal(P.finding('move-owed', 'ticket:ch-01-word give-word:'), undefined);
  });
  await t.test('wait wakes when the move turns owed, on its cover raised high, never on a move-owed', async () => {
    // the fixture's own standing high findings, set aside so only this one can wake it
    for (const x of P.metrics().findings.filter((f) => f.severity === 'high')) P.sup(['ack', x.kind, String(x.subject), '--reason', 'the fixture\'s']);
    const env = { ...P.F.env({ ...SUP, DEVTEAM_TEST_WAIT_CYCLE_MS: '300' }) };
    delete env.TMUX;
    const child = spawn(process.execPath, [path.join(P.old, 'docs/devteam/scripts/devteam.mjs'), 'wait', '--minutes', '2'], { cwd: P.old, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const done = new Promise((resolve) => child.on('close', resolve));
    const guard = setTimeout(() => child.kill('SIGKILL'), 170000);
    // 70 min old, then 30 more: past the 90 min a move may wait before it is owed
    P.ago(30 * MIN);
    await done;
    clearTimeout(guard);
    assert.match(out, /^high findings are open/m, out);
    assert.match(out, /waiting-on-supervisor ch-01-word: /, out);
    assert.doesNotMatch(out, /move-owed ticket:ch-01-word/, out);
  });
  await t.test('past next_move_owed_minutes: rung 1, the cover high, no move-owed', () => {
    const m = P.move('ticket:ch-01-word');
    assert.deepEqual([m.flag, m.rung], ['owed', 1]);
    const f = P.finding('waiting-on-supervisor', 'ch-01-word');
    assert.equal(f?.severity, 'high', JSON.stringify(f));
    assert.equal(P.finding('move-owed', 'ticket:ch-01-word give-word:'), undefined);
  });
  await t.test('asked while raised, the Inbox question records the cover\'s own severity', () => {
    const q = P.sup(['ask', '--acks', 'waiting-on-supervisor ch-01-word', '--question', 'Set it aside?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'r']).split('\n').pop().trim();
    assert.equal(json(P.ok(P.old, ['questions', '--id', q, '--json']))[0].acks.severity, 'medium', 'as raised, not rung 1\'s high');
    P.sup(['withdraw', q, '--reason', 'only to read what it records']);
  });
  await t.test('a cover the owner set aside from the Inbox stays set aside when its move turns owed', () => {
    assert.equal(P.move('ticket:ch-06-ruled').flag, 'owed');
    const m = P.metrics();
    assert.equal(m.findings.find((x) => x.kind === 'waiting-on-supervisor' && x.subject === 'ch-06-ruled'), undefined, 'not raised');
    assert.ok(m.acknowledged.some((x) => x.kind === 'waiting-on-supervisor' && x.subject === 'ch-06-ruled'), 'set aside');
    // the ack is on the cover, not on the move
    assert.ok(m.findings.some((x) => x.kind === 'move-owed' && x.subject === 'ticket:ch-06-ruled give-word:'), 'its move-owed is raised');
  });
  await t.test('an owner-held move never climbs: its cover stays medium', () => {
    const m = P.move('ticket:ch-02-asked');
    assert.equal(m.holder, 'owner');
    assert.deepEqual([m.flag, m.rung], ['waiting', 0]);
    assert.equal(P.finding('blocked-on-owner', 'ch-02-asked')?.severity, 'medium');
  });
  await t.test('a quiet move never climbs: a finding on it keeps its own severity', () => {
    const m = P.move('ticket:ch-03-quiet');
    assert.equal(m.quiet, 'hold');
    assert.deepEqual([m.flag, m.rung], [null, 0]);
    const f = P.finding('waiting-on-supervisor', 'ch-03-quiet');
    assert.notEqual(f?.severity, 'high', JSON.stringify(f));
  });
});

// Rung 2's fleet: stalled after nine seconds.
let P2;
const p2 = () => (P2 ??= project('ladder-rung2', { next_move_stall_hours: 0.0025 }, ['ch-11-ready', 'ch-12-held', 'ch-13-word', 'ch-14-again']));

test('next-moves A21: a stuck move\'s finding is set aside only with the next step and a date, at most 7 days ahead; acks before a move\'s since never count', async (t) => {
  const P = p2();
  // a worker awaiting the word: its give-word move is covered by waiting-on-supervisor once an hour old
  P.phase('ch-13-word', 'awaiting-word');
  // ready, with no worker: the supervisor's move to start one, stalled after nine seconds
  P.ago(9500);
  const m0 = P.move('ticket:ch-11-ready');
  const one = `${m0.subject} ${m0.move}:${m0.ref?.id ?? ''}`;
  await t.test('a stalled move carries rung 2', () => {
    const m = P.move('ticket:ch-11-ready');
    assert.equal(m.holder, 'supervisor');
    assert.deepEqual([m.flag, m.rung], ['stalled', 2]);
    assert.ok(P.finding('move-stalled', one), 'its move-stalled is raised');
  });
  await t.test('at rung 2, ack without --next and --by is refused, and says what it needs', () => {
    const err = P.fails(['ack', 'move-stalled', one, '--reason', 'looked at it']);
    assert.match(err, /--next "<move>" --by <time>/, err);
    assert.ok(P.finding('move-stalled', one), 'still open');
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'looked at it', '--next', 'nudge the worker']), /--by/);
  });
  await t.test('a --by more than 7 days ahead, or gone by, is refused', () => {
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', 'nudge the worker', '--by', fromNow(8 * DAY)]), /7 days/);
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', 'nudge the worker', '--by', fromNow(-H)]), /--by/);
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', 'nudge the worker', '--by', 'soon']), /--by/);
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', 'nudge the worker', '--by', '12/10/2099']), /--by/);
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', 'nudge the worker', '--by', '2026-12-10T12:00']), /--by/);
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', '  ', '--by', fromNow(DAY)]), /--next/);
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', 'x'.repeat(201), '--by', fromNow(DAY)]), /--next/);
    assert.match(P.fails(['ack', 'move-stalled', one, '--reason', 'r', '--next', 'one\ntwo', '--by', fromNow(DAY)]), /--next/);
    assert.equal(P.ackLines().length, 0, 'nothing written');
  });
  await t.test('with them, the ack stores next and until, and the finding stays quiet until then, past finding_ack_hours', () => {
    const by = fromNow(2 * DAY);
    P.sup(['ack', 'move-stalled', one, '--reason', 'the worker is on it', '--next', 'nudge the worker', '--by', by]);
    const [a] = P.ackLines();
    assert.equal(a.next, 'nudge the worker');
    assert.equal(a.until, by);
    assert.equal(P.finding('move-stalled', one), undefined, 'set aside');
    P.ago(25 * H);
    assert.equal(P.finding('move-stalled', one), undefined, 'still set aside a day later: until, not finding_ack_hours');
    const k = P.metrics().acknowledged.find((x) => x.kind === 'move-stalled' && x.subject === one);
    assert.equal(k?.ack?.until, by);
  });
  await t.test('once until goes by, the finding returns', () => {
    untilBack(P.old, 3 * DAY);
    assert.ok(P.finding('move-stalled', one), 'back');
  });
  await t.test('a bare --by date is read as 00:00 UTC; an until edited past 7 days counts only 7 days from the ack', () => {
    const day = dateFromNow(3 * DAY);
    P.sup(['ack', 'move-stalled', one, '--reason', 'the worker is on it', '--next', 'nudge the worker', '--by', day]);
    assert.equal(P.ackLines().at(-1).until, `${day}T00:00:00.000Z`);
    assert.equal(P.finding('move-stalled', one), undefined, 'set aside');
    untilBack(P.old, -30 * DAY);
    P.ago(8 * DAY);
    assert.ok(P.finding('move-stalled', one), 'back after 7 days, whatever its until says');
  });
  await t.test('a hold whose --until went by 12 days ago is stalled, and needs --next and --by to set aside', () => {
    // held on an open question until tomorrow (a past --until is refused), then that date moved 13 days
    // back in the log: the hold's date has gone by, so it is the supervisor's move (T2b's review-hold),
    // owed at once and stalled for 12 days
    const Q = first(P.sup(['ask', '--question', 'When does the vendor ship?', '--recommendation', 'next week']));
    P.sup(['ticket', 'hold', 'ch-12-held', '--reason', 'waiting on the vendor', '--for', Q, '--whole', 'all of it ships with the vendor', '--until', dateFromNow(DAY)]);
    heldUntil(P.old, 'ch-12-held', dateFromNow(-13 * DAY));
    const m = P.move('ticket:ch-12-held');
    assert.equal(m.move, 'review-hold');
    assert.deepEqual([m.flag, m.rung], ['stalled', 2]);
    const f = P.metrics().findings.find((x) => x.kind === 'move-stalled' && x.subject.startsWith('ticket:ch-12-held '));
    assert.ok(f, 'its move-stalled is raised');
    assert.match(P.fails(['ack', 'move-stalled', f.subject, '--reason', 'the vendor is late']), /--next "<move>" --by <time>/);
    P.sup(['ack', 'move-stalled', f.subject, '--reason', 'the vendor is late', '--next', 'release it', '--by', fromNow(DAY)]);
  });
  await t.test('the dashboard\'s ack route passes next and by through as --next= and --by=, both or neither', () => {
    const route = ackRoute(P.old);
    const by = fromNow(DAY);
    assert.deepEqual(route({ kind: 'move-stalled', subject: 's x:', reason: 'r' }), ['ack', 'move-stalled', 's x:', '--reason', 'r', '--owner']);
    assert.deepEqual(route({ kind: 'move-stalled', subject: 's x:', reason: 'r', next: '--give the word', by }), ['ack', 'move-stalled', 's x:', '--reason', 'r', '--next=--give the word', `--by=${by}`, '--owner']);
    assert.equal(route({ kind: 'x', subject: 's', reason: 'r', next: 'n' }), null, 'next without by');
    assert.equal(route({ kind: 'x', subject: 's', reason: 'r', by }), null, 'by without next');
    assert.equal(route({ kind: 'x', subject: 's', reason: 'r', next: 'n'.repeat(201), by }), null, 'next over 200');
  });
  await t.test('a stalled move\'s cover is set aside only with --next and --by too, the owner\'s dashboard ack included', () => {
    // its cover is raised once the worker has waited an hour for the word
    P.ago(70 * MIN);
    const m = P.move('ticket:ch-13-word');
    assert.equal(m.move, 'give-word');
    assert.deepEqual([m.flag, m.rung], ['stalled', 2]);
    assert.ok(P.finding('waiting-on-supervisor', 'ch-13-word'), 'its cover is raised');
    const err = P.fails(['ack', 'waiting-on-supervisor', 'ch-13-word', '--reason', 'the word is coming']);
    assert.match(err, /--next "<move>" --by <time>/, err);
    // what the dashboard's ack route builds, run as the owner: refused plain, written dated
    const route = ackRoute(P.old);
    const by = fromNow(DAY);
    const plain = route({ kind: 'waiting-on-supervisor', subject: 'ch-13-word', reason: 'the word is coming' });
    const dated = route({ kind: 'waiting-on-supervisor', subject: 'ch-13-word', reason: 'the word is coming', next: '--give the word', by });
    assert.match(P.fails(plain, {}), /--next "<move>" --by <time>/);
    P.ok(P.old, dated);
    const a = P.ackLines().at(-1);
    assert.deepEqual([a.subject, a.next, a.until, a.created_by], ['waiting-on-supervisor ch-13-word', '--give the word', by, 'owner']);
    assert.equal(P.finding('waiting-on-supervisor', 'ch-13-word'), undefined, 'set aside');
  });
  await t.test('a stalled move\'s cover set aside 5 days at a time still meets ack_budget: the fourth is refused', () => {
    for (let i = 2; i <= 3; i++) {
      untilBack(P.old, 30 * DAY);
      P.ago(5 * DAY);
      assert.ok(P.finding('waiting-on-supervisor', 'ch-13-word'), `back before ack ${i}`);
      P.sup(['ack', 'waiting-on-supervisor', 'ch-13-word', '--reason', `the word is coming, ${i}`, '--next', 'give the word', '--by', fromNow(5 * DAY)]);
    }
    untilBack(P.old, 30 * DAY);
    P.ago(5 * DAY);
    const err = P.fails(['ack', 'waiting-on-supervisor', 'ch-13-word', '--reason', 'the word is coming, 4', '--next', 'give the word', '--by', fromNow(5 * DAY)]);
    assert.match(err, /\(ack_budget\)/, err);
  });
  await t.test('a move\'s set-aside ends with the move: the next stage word\'s stuck move is raised again and needs its own --next and --by', () => {
    // awaiting the word for nine seconds, under the hour its cover waits: the move's own move-stalled
    P.phase('ch-14-again', 'awaiting-word');
    P.ago(9500);
    const a = P.move('ticket:ch-14-again');
    const s = `${a.subject} ${a.move}:${a.ref?.id ?? ''}`;
    assert.equal(s, 'ticket:ch-14-again give-word:');
    assert.ok(P.finding('move-stalled', s), 'move A\'s move-stalled is raised');
    P.sup(['ack', 'move-stalled', s, '--reason', 'the word is coming', '--next', 'give the word', '--by', fromNow(5 * DAY)]);
    assert.equal(P.finding('move-stalled', s), undefined, 'move A set aside');
    // the next stage word: a new move, with a later since, that stalls in turn
    P.phase('ch-14-again', 'build');
    P.phase('ch-14-again', 'awaiting-word');
    P.ago(9500);
    const b = P.move('ticket:ch-14-again');
    assert.equal(b.move, 'give-word');
    assert.ok(Date.parse(b.since) > Date.parse(a.since), 'a new move');
    assert.deepEqual([b.flag, b.rung], ['stalled', 2]);
    assert.ok(P.finding('move-stalled', s), 'move B\'s move-stalled is raised: move A\'s ack doesn\'t set it aside');
    const err = P.fails(['ack', 'move-stalled', s, '--reason', 'r']);
    assert.match(err, /--next "<move>" --by <time>/, err);
  });
});

test('next-moves A21: acks of a covering finding count toward rung 2 only from its move\'s since; the third puts it at rung 2', async (t) => {
  const P = p1();
  const id = 'ch-04-stage';
  P.phase(id, 'awaiting-word');
  // another ticket awaiting the word, for the refusal below: an ack of it can't touch ch-04's count
  P.phase('ch-05-other', 'awaiting-word');
  P.ago(100 * MIN);
  await t.test('--next and --by on a finding that isn\'t a stuck move\'s are refused', () => {
    assert.equal(P.move('ticket:ch-05-other').flag, 'owed');
    assert.match(P.fails(['ack', 'waiting-on-supervisor', 'ch-05-other', '--reason', 'r', '--next', 'give the word', '--by', fromNow(DAY)]), /isn't one/);
    assert.equal(P.ackLines().filter((a) => a.subject === 'waiting-on-supervisor ch-05-other').length, 0, 'nothing written');
  });
  await t.test('the third ack of waiting-on-supervisor at one stage word puts its move at rung 2', () => {
    for (let i = 0; i < 3; i++) {
      assert.ok(P.finding('waiting-on-supervisor', id), `ack ${i + 1}: raised`);
      assert.equal(P.move(`ticket:${id}`).rung, 1, `ack ${i + 1}: rung 1 before it`);
      P.sup(['ack', 'waiting-on-supervisor', id, '--reason', `the spec word is coming, ${i + 1}`]);
      P.ago(25 * H);
    }
    assert.equal(P.move(`ticket:${id}`).rung, 2);
  });
  await t.test('past ack_budget the next ack is refused, with --next and --by too', () => {
    const f = P.finding('waiting-on-supervisor', id);
    assert.equal(f?.ack_spent, true, JSON.stringify(f));
    const err = P.fails(['ack', 'waiting-on-supervisor', id, '--reason', 'the word is coming', '--next', 'give the spec word', '--by', fromNow(DAY)]);
    assert.match(err, /\(ack_budget\)/, err);
    assert.equal(P.ackLines().filter((a) => a.subject === `waiting-on-supervisor ${id}`).length, 3, 'nothing written');
  });
  await t.test('a new stage word is a new move: the acks before its since leave it below rung 2', () => {
    P.phase(id, 'build');
    P.phase(id, 'awaiting-word');
    P.ago(100 * MIN);
    const m = P.move(`ticket:${id}`);
    assert.equal(m.move, 'give-word');
    assert.deepEqual([m.flag, m.rung], ['owed', 1]);
  });
  await t.test('and the supervisor\'s ack of its cover is taken again: the budget counts from the new move\'s since', () => {
    const f = P.finding('waiting-on-supervisor', id);
    assert.ok(f && !f.ack_spent, JSON.stringify(f));
    P.sup(['ack', 'waiting-on-supervisor', id, '--reason', 'the plan word is coming']);
  });
});
