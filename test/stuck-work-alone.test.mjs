// The Stuck work list's rules on devteam.mjs's own functions, with no CLI (stuck-work-root.test.mjs
// drives them through it): what leaves an item off (stuckItems), the words of what it waits on
// (stuckRoot), and which unattended findings the owner's line leaves to the list (hiddenFromOwner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { H, SRC } from './lib/stuck-work.mjs';

// STUCK_CLASS through stuckItems, run with stand-ins for what it reads
const i = SRC.indexOf("\nconst STUCK_CLASS = 'stuck-work';");
const j = SRC.indexOf('\n}\n', SRC.indexOf('\nfunction stuckItems(', i));
assert.ok(i >= 0 && j > i, 'devteam.mjs defines STUCK_CLASS … stuckItems');
const now = Date.parse('2026-12-08T12:00:00Z');
const since = new Date(now - 60 * H).toISOString();
const iso = (h) => new Date(now + h * H).toISOString();
const move = (id, o = {}) => ({ subject: `ticket:${id}`, move: 'start-worker', ref: null, title: 'Print the label', words: 'Start a worker', holder: 'supervisor', since, flag: 'stalled', quiet: null, via: null, ...o });
function stuckFns({ obs = [], detail = 'A ticket: as asked', records = {} } = {}) {
  const ctx = vm.createContext({
    logObjects: () => obs, moveSetting: (k) => ({ next_move_stall_hours: 24 })[k],
    // the owner's ruling as asked: its facts; rulingHolds compares them with the finding's detail
    ownerRuling: (o) => (o.source === 'question' && o.created_by === 'owner' ? o.ruling ?? null : null), rulingHolds: (r, f) => !!r && r.facts === f.detail,
    moveFindings: (ms) => ms.map((x) => ({ kind: 'move-stalled', subject: `${x.subject} ${x.move}:${x.ref?.id ?? ''}`, detail })),
    waitCause: (ref) => { const [form, ...id] = ref.split(':'); return { form, id: id.join(':'), holder_subject: ref }; },
    logGet: (id) => records[id], tickets: () => new Map(), Date: { parse: Date.parse, now: () => now }, Map, Set,
  });
  return vm.runInContext(`${SRC.slice(i, j + 2)}\n;({ stuckItems })`, ctx);
}

test('stuckItems: only the owner\'s own Yes, given since the move began, to its own finding, takes a move off', () => {
  const m = move('ch-1-x', { title: 'A ticket', covered_by: [{ kind: 'stale-worker', subject: 'ch-1-x' }, { kind: 'idle-capacity', subject: '*' }] });
  const own = 'ticket:ch-1-x start-worker:';
  const items = (obs, detail) => stuckFns({ obs, detail }).stuckItems([m], now).map((x) => x.subject);
  const listed = ['ticket:ch-1-x'];
  assert.deepEqual(items([]), listed, 'nothing set aside: listed');
  // as ack writes it: 2 h ago, for a day
  const ack = (o) => ({ kind: 'finding-ack', source: 'ack', created_by: 'supervisor', subject: `move-stalled ${own}`, created_at: iso(-2), next: 'ask the carrier', until: iso(22), ...o });
  assert.deepEqual(items([ack()]), listed, 'the supervisor\'s ack');
  assert.deepEqual(items([ack({ created_by: 'owner' })]), listed, 'ack --owner, which a supervisor\'s shell can run');
  const yes = (o) => ack({ source: 'question', created_by: 'owner', created_at: iso(-30), next: undefined, until: undefined, ruling: { facts: 'A ticket: as asked' }, ...o });
  assert.deepEqual(items([yes()]), [], 'the owner\'s Yes, while it reads as asked');
  assert.deepEqual(items([ack(), yes()]), [], 'an ack beside it takes nothing away');
  assert.deepEqual(items([yes()], 'A ticket: reads otherwise'), listed, 'the finding changed since the Yes');
  assert.deepEqual(items([yes({ ruling: null })]), listed, 'a Yes no longer standing');
  assert.deepEqual(items([yes({ created_at: iso(-61) })]), listed, 'a Yes from before the move began');
  assert.deepEqual(items([yes({ created_by: 'supervisor' })]), listed, 'a question-sourced ack only the owner writes');
  for (const subject of [`move-owed ${own}`, 'stale-worker ch-1-x', 'move-stalled ticket:ch-1-x review-hold:']) assert.deepEqual(items([yes({ subject })]), listed, `a Yes to another finding: ${subject}`);
  // the threshold and what is never an item: under twice the stall hours, the owner's, copied, quiet, not stalled
  const off = (o) => stuckFns().stuckItems([move('ch-2-x', o)], now).length;
  assert.equal(off({ since: iso(-47) }), 0, 'under 48 h');
  assert.equal(off({ since: iso(-49) }), 1, 'past 48 h');
  for (const o of [{ holder: 'owner' }, { via: 'ticket:ch-1-x' }, { quiet: 'parked' }, { flag: 'waiting' }]) assert.equal(off(o), 0, JSON.stringify(o));
});

test('stuckRoot: each cause kind in the owner\'s words, by title, never a slug or run id', () => {
  const F = stuckFns({ records: { 'q-9': { question: 'Which vault?' }, 'g-1': { title: 'Ship labels' } } });
  const wait = { causes: ['chore:tidy-up', 'chore:named', 'run:web:123456', 'pr:web#12', 'ticket:ch-1-own', 'ticket:ch-9-gone', 'goal:g-1', 'goal:g-2', 'q:q-9', 'q:q-8', 'external:the carrier contract', 'mystery:x'].map((ref) => ({ ref, state: 'open', words: `raw ${ref}` })).concat([{ ref: 'q:q-9', state: 'closed' }]) };
  const moves = [move('ch-0-x', { wait }), move('ch-1-own', { title: 'Pick a vendor', holder: 'owner', words: 'Answer: which vendor?' }), { ...move('x'), subject: 'chore:named', title: 'Tidy the labels', holder: 'nobody', words: 'PR list unread', flag: null }];
  const [x] = F.stuckItems(moves, now);
  assert.equal(x.subject, 'ticket:ch-0-x');
  assert.equal(x.root, 'waits for a chore to merge; waits for "Tidy the labels" to merge: nobody\'s move, PR list unread; waits on a CI run; waits on PR #12; waits for "Pick a vendor" to merge: your move, answer: which vendor?; waits for another ticket to merge; waits on goal "Ship labels"; waits on another goal; waits on your answer to "Which vault?"; waits on your answer to a question; waits on the carrier contract; waits on something the kit can\'t read');
  assert.doesNotMatch(x.root, /raw |123456|ch-\d|q-\d|g-\d|tidy-up/, 'no slug or run id');
});

test('stuckRoot: the goals behind an item, two by name and the rest counted', () => {
  const F = stuckFns();
  const goals = (n, of) => Array.from({ length: n }, (_, k) => ({ ...move('g'), subject: `goal:g-${of}-${k}`, title: `Goal ${k} of ${of}`, via: `ticket:ch-${of}-x` }));
  const xs = F.stuckItems([move('ch-0-x', { title: 'Part 0' }), move('ch-1-x', { title: 'Part 1' }), move('ch-2-x', { title: 'Part 2' }), ...goals(13, 0), ...goals(2, 1), ...goals(1, 2)], now);
  const by = new Map(xs.map((x) => [x.title, x.root]));
  assert.deepEqual([...by.keys()].sort(), ['Part 0', 'Part 1', 'Part 2'], 'a goal copying its root is no item');
  assert.equal(by.get('Part 0'), '13 goals wait on it: "Goal 0 of 0", "Goal 1 of 0" and 11 more');
  assert.equal(by.get('Part 1'), '2 goals wait on it: "Goal 0 of 1", "Goal 1 of 1"');
  assert.equal(by.get('Part 2'), 'a goal waits on it: "Goal 0 of 2"');
});

test('hiddenFromOwner: only what every stalled move it belongs to is listed for, never a broken session or a whole repo', () => {
  const k = SRC.indexOf('\nfunction stuckMovesOf(');
  const h = SRC.indexOf('\nconst OWNER_ALWAYS_TOLD = ');
  assert.ok(k >= 0 && h >= 0, 'devteam.mjs defines stuckMovesOf and OWNER_ALWAYS_TOLD');
  const keyLine = /\nconst moveKeyOf = .*\n/.exec(SRC)[0];
  const ctx = vm.createContext({ Set });
  const hidden = vm.runInContext(`${keyLine}${SRC.slice(k, SRC.indexOf('\n}\n', k) + 3)}${SRC.slice(h, SRC.indexOf('\n}\n', h) + 3)}\n;hiddenFromOwner`, ctx);
  const covered_by = ['stale-worker', 'agent-exited', 'blocked-prompt', 'other-account'].map((kind) => ({ kind, subject: 'ch-1-x' }));
  const m = { ...move('ch-1-x'), move: 'build', rung: 2, covered_by };
  const listed = new Set(['ticket:ch-1-x build:']);
  const f = (kind, subject = 'ch-1-x') => hidden({ kind, subject }, [m], listed);
  assert.equal(f('move-stalled', 'ticket:ch-1-x build:'), true, 'its own move-stalled');
  assert.equal(f('stale-worker'), true, 'a stand-in on its own subject');
  for (const kind of ['agent-exited', 'blocked-prompt', 'other-account']) assert.equal(f(kind), false, `a broken session: ${kind}`);
  assert.equal(f('gate-red', 'unit'), false, 'another finding');
  assert.equal(hidden({ kind: 'stale-worker', subject: 'ch-1-x' }, [m], new Set()), false, 'a stalled move the list doesn\'t show');
  assert.equal(hidden({ kind: 'stale-worker', subject: 'ch-1-x' }, [{ ...m, rung: 1, flag: 'owed' }], listed), false, 'a move not stalled');
  // a finding that covers two moves: hidden only once both are listed, whichever comes first
  const two = (kind, subject) => ['ch-1-x', 'ch-2-x'].map((id) => ({ ...move(id), move: 'cant-start', rung: 2, covered_by: [{ kind, subject }] }));
  const keys = ['ticket:ch-1-x cant-start:', 'ticket:ch-2-x cant-start:'];
  for (const ms of [two('some-cover', 'both'), two('some-cover', 'both').reverse()]) {
    const g = (shown) => hidden({ kind: 'some-cover', subject: 'both' }, ms, new Set(shown));
    for (const one of keys) assert.equal(g([one]), false, `only ${one} is listed (${ms[0].subject} first)`);
    assert.equal(g(keys), true, 'both are listed');
  }
  // a whole repo that can't start work is never hidden, even when every ticket it stops is listed
  for (const kind of ['unowned-files', 'link-unreachable']) for (const ms of [two(kind, 'home'), two(kind, 'home').reverse()]) for (const shown of [[keys[0]], [keys[1]], keys]) assert.equal(hidden({ kind, subject: 'home' }, ms, new Set(shown)), false, `${kind}: ${shown}`);
});
