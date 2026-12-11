// next-move@1 (kit-287): the move shape, defined in the comment above nextMoves() in devteam.mjs, held
// here to a shape checker both ways; the fixtures in test/fixtures/next-moves/ checked against it, with
// one broken copy per rule so no rule goes unchecked; and its places on a fixture project with one goal,
// empty until the table's rows land: moves --json, /api/data's next_moves and goal views' next_move.
// The waits goal's additions (kit-570: its subjects, ref kinds o, t and a, a ticket move's wait) are in
// the same closed lists, and their fixture moves in test/fixtures/waits/ are held to the same checker.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json } from './lib/kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DT = path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');
const FIX = path.join(here, 'fixtures', 'next-moves');
const WAITS_FIX = path.join(here, 'fixtures', 'waits', 'moves.json');
const clone = (v) => JSON.parse(JSON.stringify(v));
const fixture = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));

import { ALWAYS, CHORE_KEYS, CHORE_OPTIONAL, DATE, FIELDS, FIRST_REF_KINDS, FIRST_SUBJECT_KINDS, FLAGS, HOLDERS, ISO, KEBAB, LISTS, QUIET, REF_KINDS, RUNGS, SUBJECT_KINDS, VIA_KINDS, WAIT_STATES, isIso, isObj, kindOf, moveErrors, nonEmpty, wrapperErrors } from './lib/next-move-check.mjs';

// The `//` lines directly above `function nextMoves(`, inside the one next-moves region.
function contractComment() {
  const src = fs.readFileSync(DT, 'utf8');
  const a = src.indexOf('/* next-moves start */'), b = src.indexOf('/* next-moves end */');
  assert.ok(a >= 0 && b > a, 'the next-moves region is in devteam.mjs');
  assert.equal(src.indexOf('/* next-moves start */', a + 1), -1, 'one next-moves region');
  const lines = src.slice(a, b).split('\n');
  const i = lines.findIndex((l) => l.startsWith('function nextMoves('));
  assert.ok(i > 0, 'nextMoves() is declared at the top level of the region');
  let j = i;
  while (j > 0 && lines[j - 1].startsWith('//')) j--;
  assert.ok(j < i, 'a comment sits directly above nextMoves()');
  return lines.slice(j, i).join('\n');
}
// Every rule moveErrors and wrapperErrors can report, read from their own source (each `no('<rule>', …)`
// and each literal '<rule>: …' they return), so a rule added there without a broken copy in 3.4 fails.
const RULES = [...new Set([...`${moveErrors}\n${wrapperErrors}`.matchAll(/no\('([a-z0-9-]+)'|\['([a-z0-9-]+): /g)].map((x) => x[1] ?? x[2]))];
// `// values <name>: a | b | …` lines, by name.
function valueLines(comment) {
  const m = new Map();
  for (const l of comment.split('\n')) {
    const x = l.match(/^\/\/ values ([\w.]+): (.*)$/);
    if (x) m.set(x[1], [...(m.get(x[1]) ?? []), x[2].split(' | ').map((v) => v.trim())]);
  }
  return m;
}

test('next-moves: the comment above nextMoves() defines next-move@1', () => {
  const c = contractComment();
  assert.match(c, /next-move@1/);
  // each field has its own definition line, `//   <field>  <what it is>`, besides the values line
  for (const f of FIELDS) assert.match(c, new RegExp(`^//   ${f} +\\S`, 'm'), `the comment defines the field ${f} on its own line`);
  for (const k of SUBJECT_KINDS) assert.ok(c.includes(k), `the comment names the subject kind ${k}`);
  for (const h of HOLDERS) assert.ok(c.includes(h), `the comment names the holder ${h}`);
  for (const k of REF_KINDS) assert.ok(c.includes(k), `the comment names the ref kind ${k}`);
  assert.ok(c.includes('{ kind, id, url }'), 'the comment gives ref as { kind, id, url }');
  for (const v of [...QUIET, ...FLAGS].filter(Boolean)) assert.ok(c.includes(v), `the comment names ${v}`);
  for (const k of CHORE_KEYS) assert.ok(c.includes(k), `the comment names the chore key ${k}`);
  assert.ok(c.split('\n').some((l) => /\bgoal\b/.test(l) && /\boptional\b/.test(l) && /\bupkeep\b/.test(l)), 'one line says chore.goal is optional, upkeep when no goal is named (kit-176)');
  assert.ok(c.split('\n').some((l) => /\bowed\b/.test(l) && /\bC4\b/.test(l) && /\bnever\b/.test(l)), 'one line says a C4 chore is never owed');
  // the five places
  assert.ok(c.includes('moves --json'), 'place 1: moves --json');
  assert.ok(c.includes('/api/data') && c.includes('next_moves'), 'place 2: /api/data next_moves');
  assert.ok(c.includes('ooda.goals') && /\bnext_move\b/.test(c) && c.includes('goal show'), "place 3: goal views' next_move (ooda.goals, goal show)");
  assert.ok(c.includes('run/cache/next-moves.json'), 'place 4: the hub cache');
  assert.ok(c.includes('pulse.next'), 'place 5: pulse.next');
});

test('next-moves: the comment and the shape checker list the same values', () => {
  const V = valueLines(contractComment());
  for (const [name, list] of Object.entries(LISTS)) {
    assert.equal(V.get(name)?.length, 1, `exactly one "// values ${name}: …" line`);
    assert.deepEqual([...V.get(name)[0]].sort(), list.map(String).sort(), `the comment's ${name} values are the checker's`);
  }
  assert.deepEqual([...V.keys()].sort(), Object.keys(LISTS).sort(), 'no value line the checker lacks');
});

// A landed plan whose ruling at the pass cap the owner corrected: the supervisor's re-review-plan move,
// on next-move@1's record:<act-id> (rulingMove in devteam.mjs; plan-cap-ruling.test.mjs makes the real one)
test('next-moves: a corrected ruling\'s re-review move fits the shape', () => {
  const f = fixture('ruling-corrected.json');
  assert.deepEqual(wrapperErrors('moves', f), []);
  for (const m of f.moves) assert.deepEqual(moveErrors(m), [], m.subject);
  assert.equal(kindOf(f.moves[0].subject), 'record');
});

test('next-moves: every fixture move fits the shape', () => {
  const moves = fixture('moves.json'), cache = fixture('cache.json'), pulse = fixture('pulse-next.json');
  assert.deepEqual(wrapperErrors('moves', moves), []);
  assert.deepEqual(wrapperErrors('cache', cache), []);
  assert.deepEqual(wrapperErrors('pulse', pulse), []);
  assert.ok(moves.moves.length > 0 && cache.moves.length > 0);
  assert.ok(moves.moves.some((m) => isObj(m.chore) && m.chore.goal === 'upkeep') && moves.moves.some((m) => isObj(m.chore) && /^g-/.test(m.chore.goal ?? '')), 'the fixture shows chore.goal: upkeep, and a goal from --for (kit-176)');
  for (const m of [...moves.moves, ...cache.moves, pulse]) assert.deepEqual(moveErrors(m), [], `${m.subject} ${m.move}`);
  const waits = JSON.parse(fs.readFileSync(WAITS_FIX, 'utf8'));
  assert.deepEqual(wrapperErrors('moves', waits), []);
  for (const m of waits.moves) assert.deepEqual(moveErrors(m), [], `${m.subject} ${m.move}`);
  assert.equal(kindOf(pulse.subject), 'goal', "pulse.next is a goal's move");
  assert.notEqual(pulse.flag, null, 'the pulse sample is flagged');
  assert.ok(cache.moves.some((m) => m.flag !== null), 'the cache holds a flagged move');
  // a copied move shows its source's holder, flag and rung, where its source is in the same file
  const by = new Map(moves.moves.map((m) => [m.subject, m]));
  const copies = moves.moves.filter((m) => m.via && by.has(m.via));
  assert.ok(copies.length > 0, 'a via move whose source is in moves.json');
  // a wait on tickets (chain) copies its lead root's holder; its flag is its line's (waiting or stalled)
  for (const m of copies) for (const k of m.chain ? ['holder'] : ['holder', 'flag', 'rung']) assert.equal(m[k], by.get(m.via)[k], `${m.subject} copies ${k} from ${m.via}`);
});

test('next-moves: the fixtures cover every holder, kind, quiet, flag, rung and ref', () => {
  const { moves } = fixture('moves.json');
  const set = (f) => [...new Set(moves.map(f))].map(String).sort();
  assert.deepEqual(set((m) => m.holder), [...HOLDERS].sort());
  assert.deepEqual(set((m) => `${kindOf(m.subject)}:`), [...FIRST_SUBJECT_KINDS].sort());
  // with the waits goal's fixtures, every subject kind and ref kind, and a ticket move's wait
  const all = [...moves, ...JSON.parse(fs.readFileSync(WAITS_FIX, 'utf8')).moves];
  assert.deepEqual([...new Set(all.map((m) => `${kindOf(m.subject)}:`))].sort(), [...SUBJECT_KINDS].sort());
  assert.deepEqual([...new Set(all.filter((m) => m.ref).map((m) => m.ref.kind))].sort(), [...REF_KINDS].sort());
  assert.ok(all.some((m) => m.wait), 'a ticket move with its wait');
  assert.deepEqual(set((m) => m.quiet), QUIET.map(String).sort());
  assert.deepEqual(set((m) => m.flag), FLAGS.map(String).sort());
  assert.deepEqual(set((m) => m.rung), RUNGS.map(String).sort());
  assert.deepEqual([...new Set(moves.filter((m) => m.ref).map((m) => m.ref.kind))].sort(), [...FIRST_REF_KINDS].sort());
  assert.ok(moves.some((m) => m.via), 'a via move');
  assert.ok(moves.some((m) => m.covered_by.some((c) => c.subject === '*')), 'a covered_by on any subject');
  assert.ok(moves.some((m) => m.covered_by.some((c) => c.subject !== '*')), 'a covered_by on a stated subject');
  assert.ok(moves.some((m) => m.chore && m.chore.pr && m.ref?.kind === 'pr' && m.ref.url), 'a chore move with its PR (C3)');
  assert.ok(moves.some((m) => m.chore && m.chore.pr === null && m.flag === 'stalled'), 'a chore move with no PR, stalled (C4)');
  assert.ok(moves.some((m) => m.flag === 'owed' && m.rung === 2), 'an owed move at rung 2');
});

test('next-moves: a broken copy fails the checker, one per rule', () => {
  const { moves } = fixture('moves.json');
  const cache = fixture('cache.json');
  const pick = (p) => clone(moves.find(p) ?? assert.fail('no fixture move for a broken copy'));
  const goal = () => pick((m) => m.subject.startsWith('goal:') && !m.quiet && !m.flag && m.ref);
  const pr = () => pick((m) => m.ref?.kind === 'pr');
  const c4 = () => pick((m) => m.chore && m.chore.pr === null);
  const quiet = () => pick((m) => m.quiet);
  const owed = () => pick((m) => m.flag === 'owed' && !m.chore);
  const stalled = () => pick((m) => m.flag === 'stalled');
  const none = () => pick((m) => m.flag === 'none');
  const set = (base, f) => () => { const m = base(); f(m); return m; };
  const waits = JSON.parse(fs.readFileSync(WAITS_FIX, 'utf8')).moves;
  const waiting = () => clone(waits.find((m) => m.wait) ?? assert.fail('no waits fixture move with a wait'));
  const CASES = [
    ...ALWAYS.map((f) => ['field-missing', set(goal, (m) => { delete m[f]; })]),
    ['field-unknown', set(goal, (m) => { m.extra = 1; })],
    ['subject', set(goal, (m) => { m.subject = 'feature:x'; })],
    ['move', set(goal, (m) => { m.move = ''; })],
    ['move', set(goal, (m) => { m.move = 'Ask_Goal'; })],
    ['words', set(goal, (m) => { m.words = ' '; })],
    ['holder', set(goal, (m) => { m.holder = 'you'; })],
    ['ref', set(goal, (m) => { m.ref = 'q-1'; })],
    ['ref-kind', set(goal, (m) => { m.ref.kind = 'thread'; })],
    ['ref-id', set(goal, (m) => { delete m.ref.id; })],
    ['ref-url', set(pr, (m) => { delete m.ref.url; })],
    ['ref-id', set(pr, (m) => { m.ref.id = String(m.ref.id); })],
    ['ref-url', set(goal, (m) => { m.ref.url = 'https://example.invalid/x'; })],
    ['title', set(goal, (m) => { m.title = ''; })],
    ['since', set(goal, (m) => { m.since = 'yesterday'; })],
    ['command', set(goal, (m) => { m.command = 3; })],
    ['covered-by', set(goal, (m) => { m.covered_by = {}; })],
    ['covered-by', set(goal, (m) => { m.covered_by = [{ kind: 'idle-planning' }]; })],
    ['covered-by', set(goal, (m) => { m.covered_by = [{ subject: '*' }]; })],
    ['quiet', set(goal, (m) => { m.quiet = 'nap'; })],
    ['via', set(goal, (m) => { m.via = 'feature:x'; })],
    ['via', set(goal, (m) => { m.via = 'thread:t-20261118-120000000-owner'; })],
    ['wait-extra', set(goal, (m) => { m.wait = waiting().wait; })],
    ['wait-shape', set(waiting, (m) => { m.wait.causes = []; })],
    ['wait-shape', set(waiting, (m) => { m.wait.until = 'next week'; })],
    ['wait-shape', set(waiting, (m) => { delete m.wait.until; })],
    ['wait-shape', set(waiting, (m) => { m.wait = ['kit-1-x']; })],
    ['wait-cause', set(waiting, (m) => { m.wait.causes[0].state = 'done'; })],
    ['wait-cause', set(waiting, (m) => { delete m.wait.causes[0].words; })],
    ['wait-cause', set(waiting, (m) => { m.wait.causes[0].extra = 1; })],
    ['flag', set(goal, (m) => { m.flag = 'late'; })],
    ['rung', set(goal, (m) => { m.rung = 3; })],
    ['rung', set(goal, (m) => { m.rung = '1'; })],
    ['quiet-flag', set(quiet, (m) => { m.flag = 'stalled'; m.rung = 2; })],
    ['quiet-rung', set(quiet, (m) => { m.rung = 1; })],
    ['owed-holder', set(owed, (m) => { m.holder = 'owner'; })],
    ['owed-rung', set(owed, (m) => { m.rung = 0; })],
    ['owed-c4', set(c4, (m) => { m.flag = 'owed'; m.rung = 1; })],
    ['stalled-rung', set(stalled, (m) => { m.rung = 1; })],
    ['none-holder', set(none, (m) => { m.holder = 'supervisor'; })],
    ['chore-missing', set(c4, (m) => { delete m.chore; })],
    ['chore-extra', set(goal, (m) => { m.chore = { branch: 'chore-x', ahead: 1, pr: null, for: [] }; })],
    ['chore-keys', set(c4, (m) => { m.chore.extra = 1; })],
    ['chore-branch', set(c4, (m) => { m.chore.branch = 'chore-other'; })],
    ['chore-ahead', set(c4, (m) => { m.chore.ahead = -1; })],
    ['chore-ahead', set(c4, (m) => { m.chore.ahead = 1.5; })],
    ['chore-pr', set(pr, (m) => { delete m.chore.pr.number; })],
    ['chore-pr', set(pr, (m) => { delete m.chore.pr.url; })],
    ['chore-for', set(c4, (m) => { m.chore.for = 'g-1'; })],
    ['chore-goal', set(c4, (m) => { m.chore.goal = ''; })],
    ['chore-goal', set(c4, (m) => { m.chore.goal = 7; })],
    ['chore-keys', set(c4, (m) => { delete m.chore.for; })],
  ];
  const WRAPS = [
    ['wrap-version', 'moves', () => ({ next_move: 2, moves: [] })],
    ['wrap-version', 'moves', () => ({ moves: [] })],
    ['wrap-moves', 'moves', () => ({ next_move: 1, moves: {} })],
    ['wrap-keys', 'moves', () => ({ next_move: 1, moves: [], at: cache.at })],
    ['cache-at', 'cache', () => ({ ...clone(cache), at: 'now' })],
    ['cache-goal', 'cache', () => ({ ...clone(cache), moves: [...clone(cache.moves), pick((m) => m.subject.startsWith('ticket:'))] })],
    ['pulse-one', 'pulse', () => [clone(cache.moves[0])]],
  ];
  // chore.goal is optional (kit-176): a chore move without it, as an older kit wrote it, still fits
  assert.deepEqual(moveErrors(set(c4, (m) => { delete m.chore.goal; })()), [], 'a chore move without goal fits');
  // C2 with no PR, owed (kit-176): not C4, so owed is allowed
  assert.deepEqual(moveErrors(set(c4, (m) => { Object.assign(m, { move: 'land-or-close', words: 'Land it or close it', ref: { kind: 't', id: 't-20261118-120000000-owner' }, flag: 'owed', rung: 1 }); })()), [], 'an owed C2 with no PR fits');
  for (const move of ['apply-drop', 'ask-idle']) assert.deepEqual(moveErrors(set(c4, (m) => { Object.assign(m, { move, flag: 'owed', rung: 1 }); })()), [], `an owed ${move} with no PR fits (kit-177)`);
  for (const [rule, make] of CASES) {
    const m = make();
    assert.ok(moveErrors(m).some((x) => x.startsWith(`${rule}: `)), `${rule} is reported for ${JSON.stringify(m)}: ${moveErrors(m).join('; ')}`);
  }
  for (const [rule, kind, make] of WRAPS) {
    assert.ok(wrapperErrors(kind, make()).some((x) => x.startsWith(`${rule}: `)), `${rule} is reported for a ${kind} wrapper`);
  }
  const broken = new Set([...CASES.map(([r]) => r), ...WRAPS.map(([r]) => r)]);
  assert.ok(RULES.length >= 30 && RULES.includes('owed-c4') && RULES.includes('pulse-one'), `the rules are read from the checkers: ${RULES.join(' ')}`);
  assert.deepEqual(RULES.filter((r) => !broken.has(r)), [], 'every rule has a broken copy');
});

// One fixture project for the CLI checks: one goal, no tickets, so the table has nothing to say yet.
let P = null;
const project = () => {
  if (P) return P;
  const F = fleetFixture('next-moves');
  const origin = F.ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from'], { DEVTEAM_ROLE: 'supervisor' }).split('\n')[0].trim();
  const goal = F.ok(F.old, ['goal', 'add', '--title', 'A goal to point at', '--from', origin], { DEVTEAM_ROLE: 'supervisor' }).split('\n')[0].trim();
  // let go, so no row gives it a move (G1, kit-288) and the table stays empty here
  F.ok(F.old, ['goal', 'decide', goal, 'let-go']);
  P = { F, goal };
  return P;
};
after(() => P?.F.done());
const logState = (F) => {
  const dir = path.join(F.old, 'docs/devteam/run/log');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort();
  return { files, bytes: files.map((f) => fs.readFileSync(path.join(dir, f)).toString('base64')) };
};

test('next-moves: moves --json prints the empty wrapper', () => {
  const { F } = project();
  assert.equal(F.ok(F.old, ['moves', '--json']), '{"next_move":1,"moves":[]}');
});

test('next-moves: moves text and --holder', () => {
  const { F } = project();
  assert.equal(F.ok(F.old, ['moves']), 'No next moves.');
  assert.equal(F.ok(F.old, ['moves', '--holder', 'supervisor', '--json']), '{"next_move":1,"moves":[]}');
  assert.equal(F.ok(F.old, ['moves', '--holder', 'owner']), 'No next moves.');
  for (const args of [['moves', '--holder', 'nobodyy'], ['moves', '--holder'], ['moves', '--json', '--holder']]) {
    const r = F.run(F.old, args);
    assert.notEqual(r.status, 0, `${args.join(' ')} is refused`);
    for (const h of ['owner', 'supervisor', 'planner', 'worker', 'nobody']) assert.match(r.err, new RegExp(`\\b${h}\\b`), `${args.join(' ')} names ${h}`);
  }
});

test('next-moves: /api/data and goal views carry the empty move', () => {
  const { F, goal } = project();
  const d = json(F.ok(F.old, ['dashboard-data']));
  assert.ok('next_moves' in d, '/api/data has next_moves');
  assert.deepEqual(d.next_moves, []);
  assert.ok(d.ooda.goals.length >= 1, 'the fixture goal is in ooda.goals');
  assert.ok(d.ooda.goals.some((g) => g.id === goal));
  for (const g of d.ooda.goals) {
    assert.ok('next_move' in g, `${g.id} has next_move`);
    assert.equal(g.next_move, null);
  }
  const shown = json(F.ok(F.old, ['goal', 'show', goal]));
  assert.ok('next_move' in shown, 'goal show has next_move');
  assert.equal(shown.next_move, null);
});

test('next-moves: moves writes nothing', () => {
  const { F } = project();
  const before = logState(F);
  F.ok(F.old, ['moves']);
  F.ok(F.old, ['moves', '--json']);
  F.ok(F.old, ['moves', '--holder', 'worker']);
  assert.deepEqual(logState(F), before);
});

test('next-moves: operators may read moves, and help lists it', () => {
  const { F } = project();
  assert.equal(F.ok(F.old, ['moves', '--json'], { DEVTEAM_ROLE: 'operator' }), '{"next_move":1,"moves":[]}');
  assert.match(F.ok(F.old, ['help']), /^ {2}moves \[--json\] \[--holder /m);
});
