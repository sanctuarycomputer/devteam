// The stuck-work question's three rules (stuck-work-root.test.mjs's header) on devteam.mjs's own
// functions, with no CLI: what explains a wait, the words, and what was raised over simulated months.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { H, SRC, digestAlone, stuckMove } from './lib/stuck-work.mjs';

// stuckItems alone: its own text from devteam.mjs (STUCK_CLASS through stuckItems), run with
// stand-ins for what it reads, so each condition of rule 1 is driven directly.
test('rule 1, alone: what explains a stalled move and what doesn\'t', () => {
  const i = SRC.indexOf("\nconst STUCK_CLASS = 'stuck-work';");
  const j = SRC.indexOf('\n}\n', SRC.indexOf('\nfunction stuckItems(', i));
  assert.ok(i >= 0 && j > i, 'devteam.mjs defines STUCK_CLASS … stuckItems');
  const now = Date.parse('2026-12-08T12:00:00Z');
  const since = new Date(now - 60 * H).toISOString();
  const m = { subject: 'ticket:ch-1-x', move: 'start-worker', ref: null, title: 'A ticket', words: 'Start a worker', holder: 'supervisor', since, flag: 'stalled', quiet: null, via: null, covered_by: [{ kind: 'stale-worker', subject: 'ch-1-x' }, { kind: 'idle-capacity', subject: '*' }] };
  const own = 'ticket:ch-1-x start-worker:';
  const items = (obs, detail = 'A ticket: as asked', from = since, o = {}) => {
    const ctx = vm.createContext({
      memo: (k, fn) => fn(), logObjects: () => obs, byTime: (a, b) => a.created_at.localeCompare(b.created_at),
      writerClass: (by) => (['supervisor', 'owner'].includes(by) ? by : 'ticket'),
      moveSetting: (k) => ({ ack_budget: 3, next_move_stall_hours: 24 })[k], ACK_BY_MAX_DAYS: 7, DAY: 24 * H,
      // the owner's ruling as asked: its facts; rulingHolds compares them with the finding's detail
      ownerRuling: (o) => o.ruling ?? null, rulingHolds: (r, f) => !!r && r.facts === f.detail,
      moveFindings: (ms) => ms.map((x) => ({ kind: 'move-stalled', subject: `${x.subject} ${x.move}:${x.ref?.id ?? ''}`, detail })),
      waitCause: () => null, tickets: () => new Map(), Date: { parse: Date.parse, now: () => now }, Map, Set,
    });
    const fn = vm.runInContext(`${SRC.slice(i, j + 2)}\n;stuckItems`, ctx);
    return fn([{ ...m, ...o, since: from }], now).map((x) => x.subject);
  };
  const iso = (h) => new Date(now + h * H).toISOString();
  // as ack writes it: 2 h ago, for a day
  const ack = (o) => ({ kind: 'finding-ack', source: 'ack', created_by: 'supervisor', subject: `move-stalled ${own}`, created_at: iso(-2), next: 'ask the carrier', until: iso(22), ...o });
  const listed = ['ticket:ch-1-x'];
  assert.deepEqual(items([]), listed, 'nothing set aside: listed');
  assert.deepEqual(items([ack()]), [], 'the supervisor\'s ack, until its date');
  assert.deepEqual(items([ack({ created_by: 'owner' })]), [], 'the owner\'s ack --owner');
  assert.deepEqual(items([ack({ until: iso(-1) })]), listed, 'past its date');
  assert.deepEqual(items([ack({ created_at: iso(-61) })]), listed, 'from before the move began');
  assert.deepEqual(items([ack({ subject: 'stale-worker ch-1-x' })]), listed, 'a covering finding\'s ack does not set the move aside');
  // what the ack command can't have written
  for (const [o, why] of [
    [{ until: undefined, next: undefined }, 'no next step and no date: observe --source ack, as an older kit took it'],
    [{ until: undefined }, 'no date'], [{ next: undefined }, 'no next step'], [{ until: 'soon' }, 'a date that can\'t be read'],
    [{ until: iso(24 * 7) }, 'a date more than 7 days on'],
    [{ created_at: iso(24 * 300), until: iso(24 * 301) }, 'written in the future'],
    [{ source: 'supervisor' }, 'observe\'s own source'], [{ created_by: 'ch-1-x' }, 'a worker\'s'],
    [{ subject: `move-owed ${own}` }, 'another finding: a stuck move\'s is move-stalled'],
  ]) assert.deepEqual(items([ack(o)]), listed, why);
  // the budget, as ack counts it: every finding-ack since the move began, whoever wrote it
  const spent = (n, o = {}) => Array.from({ length: n }, (_, k) => ack({ created_at: iso(-50 + k), until: iso(-40), ...o }));
  assert.deepEqual(items([...spent(2), ack()]), [], 'the third');
  assert.deepEqual(items([ack(), ...spent(3)]), listed, 'a fourth, whatever the order of the lines');
  assert.deepEqual(items([...spent(3, { created_by: 'ch-1-x', source: 'worker' }), ack()]), listed, 'after three of a worker\'s');
  assert.deepEqual(items([...spent(3, { created_at: iso(-70) }), ack()]), [], 'an earlier move\'s spend nothing');
  assert.deepEqual(items([...spent(3), ack({ created_by: 'owner' })]), [], 'the owner\'s has no budget');
  // a chore's landing is one move: the PR list going unread doesn't undo its ack
  const chore = { subject: 'chore:tidy', move: 'open-or-merge-pr' };
  assert.deepEqual(items([ack({ subject: 'move-stalled chore:tidy merge-chore:12' })], undefined, since, chore), []);
  assert.deepEqual(items([ack({ subject: 'move-stalled chore:tidy land-or-close:t-1' })], undefined, since, chore), ['chore:tidy'], 'another move of the chore');
  const yes = (o) => ack({ source: 'question', created_by: 'owner', created_at: iso(-30), next: undefined, until: undefined, ruling: { facts: 'A ticket: as asked' }, ...o });
  assert.deepEqual(items([yes()]), [], 'the owner\'s Yes, past finding_ack_hours, while it reads as asked');
  assert.deepEqual(items([yes()], 'A ticket: reads otherwise'), ['ticket:ch-1-x'], 'the finding changed since the Yes');
  assert.deepEqual(items([yes({ ruling: null })]), ['ticket:ch-1-x'], 'a Yes no longer standing');
  assert.deepEqual(items([yes({ created_by: 'supervisor' })]), ['ticket:ch-1-x'], 'a question-sourced ack only the owner writes');
  assert.deepEqual(items([yes({ subject: `move-owed ${own}` })]), ['ticket:ch-1-x'], 'a Yes to another finding of the move');
});

test('rule 2, alone: the owner is "you", and no slug or run id is read to them', () => {
  const D = digestAlone();
  D.S.records['q-9'] = { question: 'Which vault?' };
  const t0 = D.S.now - 60 * H;
  const wait = { causes: ['chore:tidy-up', 'chore:named', 'run:web:123456', 'pr:web#12', 'ticket:ch-1-own', 'ticket:ch-9-gone', 'goal:g-1', 'q:q-9', 'q:q-8'].map((ref) => ({ ref, state: 'open', words: `raw ${ref}` })) };
  D.run([stuckMove('ch-0-x', t0, { wait }), stuckMove('ch-1-own', t0, { title: 'Pick a vendor', holder: 'owner', words: 'Answer: which vendor?' }), { ...stuckMove('x', t0), subject: 'chore:named', title: 'Tidy the labels', holder: 'nobody', words: 'PR list unread', flag: null }]);
  const text = D.open()[0].context.split('\n\n')[0];
  assert.equal(text, '- Print the label: Start a worker (next move: the supervisor\'s, unchanged for 2 d); waits for a chore to merge; waits for "Tidy the labels" to merge: nobody\'s move, PR list unread; waits on a CI run; waits on PR #12; waits for "Pick a vendor" to merge: your move, answer: which vendor?; waits for another ticket to merge; waits on another goal; waits on your answer to "Which vault?"; waits on your answer to a question');
  assert.doesNotMatch(D.open()[0].context, /recorded why/);
});

test('rule 3, alone: wording flips and flaps of one item ask at most once a day; a new item asks at once', () => {
  const D = digestAlone();
  const t0 = D.S.now - 60 * H;
  // ten days, a run every 30 min: its words and title flip each run, and the list empties for 1 run in 4
  for (let k = 0; k < 480; k++, D.S.now += H / 2) D.run(k % 4 === 3 ? [] : [stuckMove('ch-1-x', t0, { title: `Post it ${k % 2}`, words: k % 2 ? 'Merge it' : 'Open or merge its PR' })]);
  const at = D.S.qs.map((q) => q.at);
  assert.equal(at.length, 10, 'one a day');
  assert.ok(at.every((t, k) => !k || t - at[k - 1] >= 24 * H));
  // words alone, the item always there: one ask, ever
  const W = digestAlone();
  for (let k = 0; k < 480; k++, W.S.now += H / 2) W.run([stuckMove('ch-1-x', t0, { words: `words ${k % 3}` })]);
  assert.equal(W.S.qs.length, 1);
  // withdrawn an hour ago: another item, a same-title one among them, is new and asked about at once, with the whole list
  const N = digestAlone();
  N.run([stuckMove('ch-1-x', t0)]); N.S.now += H; N.run([]);
  N.run([stuckMove('ch-1-x', t0)]);
  assert.equal(N.open().length, 0, 'the old one waits');
  N.run([stuckMove('ch-1-x', t0), stuckMove('ch-2-x', t0)]);
  assert.deepEqual([...N.open()[0].stuck_items], ['ticket:ch-2-x start-worker:', 'ticket:ch-1-x start-worker:'], 'the one never named first');
  // an open one that covers none of what is stuck now goes, though what is stuck only waits
  const O = digestAlone();
  O.run([stuckMove('ch-1-x', t0)]); O.S.now += H; O.run([]);
  O.run([stuckMove('ch-2-x', t0)]); O.S.now += H;
  O.run([stuckMove('ch-1-x', t0)]);
  assert.deepEqual(O.S.qs.map((q) => q.status), ['withdrawn', 'withdrawn']);
  // a long finding_ack_hours never makes the wait longer than a day
  const C = digestAlone();
  C.S.settings.finding_ack_hours = 500;
  C.run([stuckMove('ch-1-x', t0)]); C.run([]); C.S.now += 24 * H; C.run([stuckMove('ch-1-x', t0)]);
  assert.equal(C.open().length, 1);
});

test('rule 3, alone: a digest from an older kit, with no members recorded', () => {
  const from = (status, n = 1) => {
    const D = digestAlone();
    D.S.qs.push({ id: 'q-old', class: 'stuck-work', status, question: `Stuck work in shop: ${n} item${n === 1 ? '' : 's'} waiting more than 48 h`, context: '', at: D.S.now, updates: [] });
    return { D, a: stuckMove('ch-1-x', D.S.now - 60 * H), b: stuckMove('ch-2-x', D.S.now - 60 * H), late: stuckMove('ch-3-x', D.S.now - 40 * H) };
  };
  const ids = (D) => D.open().map((q) => q.id);
  let { D, a, b, late } = from('open');
  D.S.now += 30 * H; D.run([a]);
  assert.deepEqual(ids(D), ['q-old'], 'open: it stands');
  D.run([late]);
  assert.deepEqual(ids(D), ['q-1'], 'something not yet stuck when it was asked');
  ({ D, a, b } = from('open'));
  D.S.now += 30 * H; D.run([a, b]);
  assert.deepEqual(ids(D), ['q-1'], 'more than it counted');
  ({ D, a } = from('open'));
  D.S.now += 7 * 24 * H; D.run([a]);
  assert.deepEqual(ids(D), ['q-1'], 'a week old: never for good');
  for (const status of ['answered', 'withdrawn']) {
    ({ D, a } = from(status));
    D.S.now += 3 * H; D.run([a]);
    assert.deepEqual(ids(D), [], `${status}: standing_high_hours first`);
    D.S.now += H; D.run([a]);
    assert.deepEqual(ids(D), ['q-1'], `${status}: it raises nothing`);
    D.S.now += 900 * H; D.run([a]);
    assert.deepEqual(ids(D), ['q-1'], 'asked once');
  }
});

test('rule 3, alone: a digest from this one\'s early builds recorded bare subjects: its items are asked about once more', () => {
  for (const status of ['open', 'answered', 'withdrawn']) {
    const D = digestAlone();
    const a = stuckMove('ch-1-x', D.S.now - 60 * H);
    D.S.qs.push({ id: 'q-old', class: 'stuck-work', status, question: 'Stuck work in shop: 1 item waiting more than 48 h', context: '', at: D.S.now, updates: [], stuck_items: ['ticket:ch-1-x'] });
    D.S.now += 4 * H;
    for (let k = 0; k < 50; k++, D.S.now += 24 * H) D.run([a]);
    assert.deepEqual(D.S.qs.map((q) => q.status), [status === 'open' ? 'withdrawn' : status, 'open'], status);
  }
});

test('rule 3, alone: what was raised is the item and its move', () => {
  const t0 = digestAlone().S.now - 60 * H;
  const chore = (o) => ({ ...stuckMove('x', t0), subject: 'chore:tidy', ...o });
  const asks = (moves, between = () => {}) => { const D = digestAlone(); for (const m of moves) { D.run([m]); between(D); D.S.now += 5 * H; } return D.S.qs.length; };
  const answer = (D) => { for (const q of D.open()) q.status = 'answered'; };
  const landing = [chore({ move: 'merge-chore', ref: { kind: 'pr', id: 12 } }), chore({ move: 'open-or-merge-pr' }), chore({ move: 'open-pr' }), chore({ move: 'merge-chore', ref: { kind: 'pr', id: 12 } })];
  assert.deepEqual([asks(landing), asks(landing, answer)], [1, 1], 'a chore\'s landing is one move');
  assert.equal(asks([landing[0], chore({ move: 'land-or-close', ref: { kind: 't', id: 't-1' } })], answer), 2, 'landing or closing it is another');
  const dep = (id) => stuckMove('ch-1-x', t0, { move: 'fix-dependency', ref: { kind: 'ticket', id } });
  assert.equal(asks([dep('ch-8-x'), dep('ch-9-x')], answer), 2, 'another broken dependency is another move');
  // two moves that swap every run: one is always in front of the owner, and each is asked at most daily
  const D = digestAlone();
  for (let k = 0; k < 240; k++, D.S.now += H) { D.run([k % 2 ? dep('ch-8-x') : stuckMove('ch-1-x', t0)]); assert.equal(D.open().length, 1, `run ${k}`); }
  assert.ok(D.S.qs.length <= 20, `${D.S.qs.length} asked in 10 days`);
  // two open at once (two logs merged): the older goes unless it alone covers something stuck
  for (const [older, left] of [['ch-1-x', 1], ['ch-2-x', 2]]) {
    const M = digestAlone();
    M.run([stuckMove('ch-1-x', t0)]);
    M.S.qs.unshift({ ...M.S.qs[0], id: 'q-other', at: M.S.now - H, updates: [], stuck_items: [`ticket:${older} start-worker:`] });
    M.run([stuckMove('ch-1-x', t0), stuckMove('ch-2-x', t0)].slice(0, left));
    assert.equal(M.open().length, left);
  }
});

test('rule 2, alone: long roots never cost an item its name', () => {
  const D = digestAlone();
  const t0 = D.S.now - 60 * H;
  const all = Array.from({ length: 9 }, (_, k) => stuckMove(`ch-${k}-x`, t0, { title: `Part ${k}` }));
  // thirteen goals behind each of two items (review f F2)
  const goals = (n, of) => Array.from({ length: n }, (_, k) => ({ ...stuckMove('g', t0, { title: `Goal ${k} of ${of}: ${'a long title '.repeat(5)}` }), subject: `goal:g-${of}-${k}`, via: `ticket:ch-${of}-x` }));
  D.run([...all, ...goals(13, 0), ...goals(12, 1), ...goals(2, 2)]);
  const text = D.open()[0].context.split('\n\n')[0];
  assert.equal(text.match(/^- Part \d: /gm).length, 9, text);
  assert.match(text, /^- Part 0: .*; 13 goals wait on it: "Goal 0 of 0[^"]*", "Goal 1 of 0[^"]*" and 11 more$/m);
  assert.match(text, /^- Part 2: .*; 2 goals wait on it: "Goal 0 of 2[^"]*", "Goal 1 of 2[^"]*"$/m);
  // causes too long for the line: the last items lose theirs, none its name
  const L = digestAlone();
  const wait = { causes: [{ ref: `external:${'the carrier '.repeat(60)}`, state: 'open' }] };
  const run = 'of the long label run '.repeat(5);
  L.run(all.map((m) => ({ ...m, title: `${m.title}: ${run}`, wait })));
  const long = L.open()[0].context.split('\n\n')[0];
  assert.equal(long.match(/^- Part \d: /gm).length, 9, long);
  assert.match(long, /^- Part 0: .*waits on the carrier/m);
  assert.doesNotMatch(long, /^- Part 8: .*waits on/m);
  assert.ok(long.includes(`- Part 8: ${run}: Start a worker (`), 'and its title is whole');
});

// the parts (Part <k>:) a digest's text names
const parts = (q) => [...q.context.matchAll(/^- Part (\d+):/gm)].map((x) => Number(x[1]));
const many = (D, n, o = {}) => Array.from({ length: n }, (_, k) => stuckMove(`ch-${k + 100}-x`, D.S.now - 60 * H + k, { title: `Part ${k}`, ...o }));

test('rule 3, alone: an answer settles only the items the question named; the rest are named once it is answered, never by replacing it', () => {
  // twelve, answered; the ten named move on, and later another sticks (review g P1)
  const G = digestAlone();
  const all = many(G, 12);
  G.run(all);
  assert.deepEqual(parts(G.S.qs[0]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(G.S.qs[0].stuck_items.length, 10, 'only what it names is recorded');
  assert.match(G.S.qs[0].context, /Your answer covers only the items named here/);
  G.S.qs[0].status = 'answered';
  for (let k = 0; k < 23; k++) { G.S.now += H; G.run(all); }
  assert.equal(G.S.qs.length, 1, 'those only counted wait a day');
  G.S.now += H; G.run(all);
  assert.deepEqual([G.S.qs.length, parts(G.S.qs[1])], [2, [10, 11]]);
  assert.match(G.S.qs[1].context, / 10 more items you have already answered about are still stuck/);
  // a new item doesn't wait the day, and brings those only counted with it
  const N = digestAlone();
  N.run(all); N.S.qs[0].status = 'answered'; N.S.now += 5 * H;
  N.run([...all, stuckMove('ch-900-x', N.S.now - 49 * H, { title: 'Part 99' })]);
  assert.deepEqual(N.S.qs.slice(1).map(parts), [[10, 11, 99]]);
  // a list that empties for a run doesn't bring them early
  const F = digestAlone();
  F.run(all); F.S.now += 5 * H; F.run([]); F.S.now += H; F.run(all);
  assert.equal(F.S.qs.length, 1);
  // thirty, answered as they come: three questions name each one once, then none
  const A = digestAlone();
  const thirty = many(A, 30);
  for (let k = 0; k < 24 * 20; k++, A.S.now += H) { A.run(thirty); for (const q of A.open()) q.status = 'answered'; }
  assert.deepEqual(A.S.qs.flatMap(parts), thirty.map((_, k) => k));
  // thirty, never answered: the one question stands (reviews i and j), a list that shrinks included
  const U = digestAlone();
  for (let k = 0; k < 24 * 30; k++, U.S.now += H) U.run(thirty.slice(k < 400 ? 0 : 5));
  assert.deepEqual(U.S.qs.map((q) => q.status), ['open']);
  // something newly stuck replaces it, and what no question has named comes first
  U.run([...thirty, stuckMove('ch-900-x', U.S.now - 49 * H, { title: 'Part 99' })]);
  assert.deepEqual([U.S.qs[0].status, parts(U.S.qs[1])], ['withdrawn', [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]]);
  // all it named moves on: it goes, and the rest are named
  const M = digestAlone();
  M.run(all); M.S.now += 30 * H; M.run(all.slice(10)); M.S.now += H; M.run(all.slice(10));
  assert.deepEqual(M.S.qs.map((q) => [q.status, parts(q).length]), [['withdrawn', 10], ['open', 2]]);
});

test('rule 3, alone: an answer from chat or a thread settles what one from the Inbox does', () => {
  for (const channel of ['chat', 'thread', 'dashboard']) {
    const D = digestAlone();
    const all = many(D, 12);
    // each question answered as it comes, for 30 days (review i F1)
    for (let k = 0; k < 24 * 30; k++, D.S.now += H) { D.run(all); for (const q of D.open()) Object.assign(q, { status: 'answered', channel }); }
    assert.deepEqual(D.S.qs.map(parts), [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [10, 11]], channel);
    D.run([...all, stuckMove('ch-900-x', D.S.now - 49 * H, { title: 'Part 99' })]);
    assert.deepEqual(parts(D.S.qs[2]), [99], channel);
    assert.match(D.S.qs[2].context, / 12 more items you have already answered about/);
  }
});

// Every list is written: the line is measured as it will be written, stuck_items and the claim-link
// redaction (which can lengthen it) included (review h F1). appendLog here refuses what the log would.
test('a long list is always written, whatever its titles, and names ten', () => {
  let n = 0;
  const D = digestAlone();
  for (const [what, ch] of [['ascii', 'x'], ['two bytes', 'é'], ['three bytes', '漢'], ['a pair', '😀'], ['escaped', '"'], ['six bytes', '\u0001'], ['a claim link', ' /auth/claim#k']]) {
    for (const count of [1, 2, 8, 9, 10, 11, 30]) {
      const wide = Buffer.byteLength(JSON.stringify(ch)) - 2;
      // one title a byte or so longer each time, across the point where that many just fill the line
      const full = Math.floor(3000 / Math.min(count, 10) / wide);
      for (const len of [0, 1, 5000, ...Array.from({ length: 8 }, (_, k) => Math.max(1, full - 60) + k * 15)]) {
        for (const extra of len > 1 && len < 5000 ? [0, 7, 14, 21, 28] : [0]) {
          D.S.qs.length = 0;
          D.run(many(D, count).map((m, k) => ({ ...m, title: `Part ${k}: ${ch.repeat(len)}${k ? '' : 'y'.repeat(extra)}` })));
          const [q] = D.S.qs;
          assert.ok(q, `${what}, ${count} items, ${len} long: not asked`);
          assert.deepEqual([parts(q).length, q.stuck_items.length], [Math.min(count, 10), Math.min(count, 10)], `${what}, ${count} items, ${len} long`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 1500, `${n}`);
  // a move keeps twice the length a title does: what has to happen next stays whole beside long titles
  const W = digestAlone();
  const words = 'Its hold date passed on 2026-12-08: release it, or hold it again with a date and what it waits on';
  W.run(many(W, 10).map((m, k) => ({ ...m, title: `Part ${k}: ${'x'.repeat(600)}`, words })));
  assert.equal(W.S.qs[0].context.split(`…: ${words} (`).length, 11, W.S.qs[0].context);
  // subjects too long for ten: fewer named, the rest counted
  const S = digestAlone();
  S.run(many(S, 12).map((m, k) => ({ ...m, subject: `ticket:ch-${k}-${'long-'.repeat(90)}x` })));
  const named = parts(S.S.qs[0]).length;
  assert.ok(named > 0 && named < 10 && S.S.qs[0].stuck_items.length === named && S.S.qs[0].context.includes(`- +${12 - named} more`), `${named} named`);
});

// Two invariants, over 45 simulated days a seed, whatever the supervisor, the owner and the work do:
// - never untold: an item stuck on one move and unexplained without a break for longer than the gap (a
//   day) is named in a digest open or answered, asked since that move began. With over
//   ten stuck it may be behind an open one's "+N more", but once those before it are answered it is named;
// - never asked twice: a digest asked counts exactly what is stuck, unexplained and not yet answered, so
//   there is always something the owner hasn't answered, and nothing they have. An answer
//   counts the same from chat as from the Inbox.
// Items change move as the kit's do: to one that began now, before, or even before the last one did. The
// test keeps its own truth of who is stuck on what, and reads what each digest named from its text.
test('rule 3, simulated: nothing stuck is ever missing from the owner\'s question for over a day, and nothing answered is asked again', () => {
  const GAP = 24 * H;
  const STEP = H;
  const n = { checked: 0, asks: 0, withdrawn: 0, answered: 0, big: 0, older: 0, spared: 0, heard: 0, behind: 0 };
  // [move, ref id, which move the owner would say it is]
  const TICKET = [['start-worker', null, 'start'], ['review-hold', null, 'hold'], ['fix-dependency', 'ch-8-x', 'dep 8'], ['fix-dependency', 'ch-9-x', 'dep 9']];
  const CHORE = [['merge-chore', 12, 'land'], ['open-or-merge-pr', null, 'land'], ['open-pr', null, 'land'], ['land-or-close', 't-1', 'close']];
  for (let seed = 1; seed <= 12; seed++) {
    let r = seed * 7919;
    const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 2 ** 32; };
    const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
    const D = digestAlone();
    const { S } = D;
    const start = S.now;
    // few items (the list often empties) or many (most behind "+N more"); titles shared, or one beginning another
    const count = [1, 2, 4, 16, 30][seed % 5];
    const busy = count > 10 ? 0.004 : 0.02;
    const items = Array.from({ length: count }, (_, k) => { const kinds = k % 3 === 1 ? CHORE : TICKET; return { subject: `${kinds === CHORE ? 'chore' : 'ticket'}:ch-${k + 10}-x`, kinds, kind: kinds[0], title: ['Print the label', 'Print the label', 'Print the label: on the new printer', `Part ${k}`][k % 4], since: start - 60 * H * rnd(), blocked: false, away: 0, acks: [], from: null }; });
    const on = (it) => `${it.subject} ${it.kind[2]}`;
    const covered = (it, counts) => S.qs.some((q) => q.at >= it.since && q.context.includes(`<${on(it)}>`) && counts(q));
    const settled = (q) => q.status === 'answered';
    const stands = (q) => q.status !== 'withdrawn';
    for (; S.now < start + 45 * 24 * H; S.now += STEP) {
      for (const it of items) {
        if (rnd() < busy / 2) Object.assign(it, { since: S.now - 50 * H * rnd() * (rnd() < 0.3), blocked: false }); // moved on, stuck again later (now and then on a move that began before)
        if (rnd() < busy / 2) { // another move: begun as the last one, or before it
          const was = it.kind[2];
          it.kind = pick(it.kinds);
          if (rnd() < 0.5) it.since -= 100 * H * rnd();
          if (it.kind[2] !== was) n.older++;
        }
        if (rnd() < (it.blocked ? 0.2 : busy)) it.blocked = !it.blocked; // a --blocks question asked, then withdrawn: the same since
        if (rnd() < busy) it.away = S.now + STEP * Math.ceil(3 * rnd()); // a failed read, for a run or three
        if (it.acks.filter((a) => a.on === on(it) && a.at >= it.since).length < 3 && rnd() < busy) { // acked, until a date up to a week on
          const until = S.now + Math.ceil(rnd() * (rnd() < 0.5 ? 12 : 168)) * H;
          it.acks.push({ at: S.now, until, on: on(it) });
          S.acks.push({ kind: 'finding-ack', source: 'ack', created_by: 'supervisor', subject: `move-stalled ${it.subject} ${it.kind[0]}:${it.kind[1] ?? ''}`, created_at: new Date(S.now).toISOString(), next: 'ask', until: new Date(until).toISOString() });
        }
      }
      if (rnd() < 0.02) for (const q of D.open()) { Object.assign(q, { status: 'answered', channel: rnd() < 0.3 ? 'chat' : 'dashboard' }); n.answered++; if (q.channel === 'chat') n.heard++; }
      // the third of a move's acks holds, a later one (its since went back over older acks) doesn't
      const explained = (it) => it.acks.filter((a) => a.on === on(it) && a.at >= it.since).slice(0, 3).some((a) => S.now < a.until);
      const due = items.filter((it) => !it.blocked && S.now >= it.away && S.now - it.since > 48 * H && !explained(it));
      if (due.length > 10) n.big++;
      const unanswered = due.filter((it) => !covered(it, settled));
      if (due.length > unanswered.length) n.spared++;
      const before = S.qs.length;
      D.run(items.filter((it) => S.now >= it.away).map((it) => stuckMove('x', it.since, { subject: it.subject, move: it.kind[0], ref: it.kind[1] === null ? null : { id: it.kind[1] }, title: it.title, words: `${rnd() < 0.5 ? 'Merge it' : 'Open or merge its PR'} <${on(it)}>`, holder: it.blocked ? 'owner' : 'supervisor', flag: it.blocked ? 'waiting' : 'stalled' })));
      const where = `seed ${seed} at +${(S.now - start) / H} h`;
      if (S.qs.length > before) {
        assert.ok(unanswered.length, `${where}: asked again, and the owner has answered about all of it`);
        assert.ok(S.qs.at(-1).question.includes(`: ${unanswered.length} item`), `${where}: ${S.qs.at(-1).question}, ${unanswered.length} not answered`);
        for (const it of items) if (!unanswered.includes(it)) assert.ok(!S.qs.at(-1).context.includes(`<${on(it)}>`), `${where}: ${on(it)} is named, though answered or not due`);
      }
      for (const it of items) {
        if (!due.includes(it)) { it.from = null; continue; }
        if (it.from === null || it.was.on !== on(it) || it.since > it.was.since) Object.assign(it, { from: S.now, shut: 0 });
        it.was = { on: on(it), since: it.since };
        if (!D.open().length) it.shut += STEP; // how long it has been stuck with no question open
        if (S.now - it.from <= GAP) continue;
        n.checked++;
        // ten to a question, so at most three to name thirty, each a day after the last
        if (count > 10 && !covered(it, stands)) { n.behind++; assert.ok(D.open().length ? /^- \+\d+ more$/m.test(D.open()[0].context) : it.shut <= 3 * GAP, `${where}: ${on(it)}, stuck since +${(it.from - start) / H} h, not named`); continue; }
        assert.ok(covered(it, stands), `${where}: ${on(it)}, stuck since +${(it.from - start) / H} h, is in no open or answered digest`);
      }
      assert.ok(D.open().length <= 1, 'one open at a time');
    }
    n.asks += S.qs.length;
    n.withdrawn += S.qs.filter((q) => q.status === 'withdrawn').length;
  }
  console.log(`simulated 12 x 45 days: ${JSON.stringify(n)}`);
  assert.ok(n.checked > 10000 && n.withdrawn > 50 && n.answered > 50 && n.big > 500 && n.older > 100 && n.spared > 1000 && n.heard > 10 && n.behind > 100, `the simulation reaches what it is for: ${JSON.stringify(n)}`);
});
