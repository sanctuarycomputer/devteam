// Writes the artifact-notes-2 fake (kit-938): one folder per case, each a log/ of hand-written lines
// and the expected.json its view must equal: each note's round and pin, and hello's thread counts.
// Every expected value is written out here by hand from the contract's rules
// (docs/devteam/process/supervisor.md, ### Artifact notes, Rounds), never read back from the kit's
// own view. Run it after changing a case, and commit what it writes:
//   node test/fixtures/artifact-note-rounds/build.mjs [<dir>]
// (into <dir> instead of beside this file: the test builds a copy there and compares it with what is
// committed). Times are fixed (2026-11-26, 10:MM:NN, NN the case number), so every id is unique
// across folders and folders can be combined into one log.
// Places: plan-pricing is a live draft (the test makes its worktree), plan-gone is a draft whose
// worktree is gone, main is main.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(HERE, { recursive: true });
const SLUG = 'pricing-mock';
const SHA = '3f7c2a9e1b0d4c5f6a7b8c9d0e1f2a3b4c5d6e7f';
const FILE = { owner: 'owner-2026-11.jsonl', supervisor: 'supervisor-2026-11.jsonl', 'plan-pricing': 'plan-pricing-2026-11.jsonl' };
const PREFIX = { thread: 't', turn: 'u', message: 'm' };

const two = (n) => String(n).padStart(2, '0');
const at = (n, mm) => `2026-11-26T10:${two(mm)}:${two(n)}.000Z`;
const idAt = (type, n, mm, by) => `${PREFIX[type]}-20261126-10${two(mm)}${two(n)}000-${by}`;

// One case: its lines in order. A note is made at minute k (its number, so notes sort by k); every
// later step names its own minute, 10 and on.
function lines(n) {
  const out = [];
  const env = (by, mm, o) => ({ v: 1, ...o, at: at(n, mm), by, ...(by === 'owner' ? { channel: 'cli' } : {}) });
  const s = {
    out,
    // the owner's note k on the slug at `place`, made at minute k: its thread line and first turn
    note(k, place = 'plan-pricing', { slug = SLUG } = {}) {
      const T = idAt('thread', n, k, 'owner');
      out.push(env('owner', k, { id: T, type: 'thread', op: 'new', title: `Note ${k}`, subject: { kind: 'artifact', slug, at: place, path: 'index.html', anchor: { selector: `#spot-${k}`, text: `Spot ${k}` } } }));
      out.push(env('owner', k, { id: idAt('turn', n, k, 'owner'), type: 'turn', op: 'new', thread: T, text: `Fix spot ${k}.` }));
      return T;
    },
    // a plain thread (no subject), its owner turn unanswered: waiting on the supervisor
    plain(k) {
      const T = idAt('thread', n, k, 'owner');
      out.push(env('owner', k, { id: T, type: 'thread', op: 'new', title: 'A question' }));
      out.push(env('owner', k, { id: idAt('turn', n, k, 'owner'), type: 'turn', op: 'new', thread: T, text: 'What next?' }));
      return T;
    },
    turn(T, by, mm, text = by === 'owner' ? 'Not yet: make it green too.' : 'On it.') { out.push(env(by, mm, { id: idAt('turn', n, mm, by), type: 'turn', op: 'new', thread: T, text })); },
    set(T, by, mm, fields) { out.push(env(by, mm, { id: T, type: 'thread', op: 'set', ...fields })); },
    resolve(T, mm) { s.set(T, 'owner', mm, { status: 'resolved', outcome: null }); },
    // artifact handoff as kit-938 writes it: the message, then handed and round on each open note,
    // and round alone on each never-handed note that left open without a hand-over
    handoff(mm, to, { hand = [], roundOnly = [], before = [], place = 'plan-pricing' } = {}) {
      const M = idAt('message', n, mm, 'owner');
      const count = hand.length + before.length;
      out.push(env('owner', mm, { id: M, type: 'message', op: 'new', to, kind: 'info', text: `${count} note${count === 1 ? '' : 's'} on artifact ${SLUG} ${count === 1 ? 'is' : 'are'} yours: \`devteam.mjs artifact notes ${SLUG} --at ${place}\`. Mark each with \`devteam.mjs artifact addressed <thread> --note "what changed"\`.`, re: null, sha: null, ticket: null, kit: true }));
      for (const T of hand) s.set(T, 'owner', mm, { handed: { to, at: at(n, mm) }, round: M });
      for (const T of before) s.set(T, 'owner', mm, { handed: { to, at: at(n, mm) } });
      for (const T of roundOnly) s.set(T, 'owner', mm, { round: M });
      return M;
    },
    // a hand-over before kit-938: handed alone, no round, no message needed
    oldHand(T, mm, to) { s.set(T, 'owner', mm, { handed: { to, at: at(n, mm) } }); },
    addressed(T, by, mm) { out.push(env(by, mm, { id: idAt('message', n, mm, by), type: 'message', op: 'new', to: 'owner', kind: 'addressed', thread: T, text: 'Spot fixed: the button is green now.', sha: SHA, draft: by })); },
    ready(T, mm) { s.set(T, 'supervisor', mm, { ready: { outcome: 'The spot is fixed.', at: at(n, mm) }, noshot: 'no-change' }); },
  };
  return s;
}

const CASES = [];
// notes: [thread, round, pin] (pin null: a thread that isn't an artifact note, which has neither key)
const add = (n, name, about, s, notes, counts) => CASES.push({ n, name, about, s, notes, counts });
const counts = (o = {}) => { const c = { you: 0, waiting: 0, ready: 0, ...o }; if (!c.with) delete c.with; return c; };

{ const s = lines(1); const t = [1, 2, 3].map((k) => s.note(k)); const M = s.handoff(10, 'plan-pricing', { hand: t }); const u = [s.note(11), s.note(12)];
  add(1, 'r01-three-then-two', 'three notes handed in one round, then two new ones: pins 1-3 in the round, 1-2 in the open round', s, [[t[0], M, 1], [t[1], M, 2], [t[2], M, 3], [u[0], 'open', 1], [u[1], 'open', 2]], counts({ you: 1, with: 1 })); }
{ const s = lines(2); const t = [1, 2, 3].map((k) => s.note(k)); s.resolve(t[0], 5);
  add(2, 'r02-resolved-before-hand-over', 'a note resolved before any hand-over is still numbered in the open round', s, [[t[0], 'open', 1], [t[1], 'open', 2], [t[2], 'open', 3]], counts({ you: 1 })); }
{ const s = lines(3); const t = [1, 2, 3].map((k) => s.note(k)); s.resolve(t[0], 5); const M = s.handoff(10, 'plan-pricing', { hand: [t[1], t[2]], roundOnly: [t[0]] }); const u = s.note(11);
  add(3, 'r03-resolved-joins-the-round', 'the hand-over makes the open round its round, the resolved note too (round alone): its pins carry over, and the next open round starts at 1', s, [[t[0], M, 1], [t[1], M, 2], [t[2], M, 3], [u, 'open', 1]], counts({ you: 1, with: 1 })); }
{ const s = lines(4); const g = s.note(1, 'plan-gone'); const m = s.note(2, 'main'); const p = s.note(3, 'plan-pricing');
  add(4, 'r04-gone-draft-joins-main', "a gone draft's open note and a main open note share main's open round; a live draft's has its own", s, [[g, 'open', 1], [m, 'open', 2], [p, 'open', 1]], counts({ you: 2 })); }
{ const s = lines(5); const t = [1, 2, 3].map((k) => s.note(k)); const M = s.handoff(10, 'plan-pricing', { hand: t }); s.turn(t[1], 'owner', 12);
  add(5, 'r05-reply-sends-one-back', "a reply on round 1's pin 2 sends it back to open and leaves it round 1 pin 2; the round counts once, as yours", s, [[t[0], M, 1], [t[1], M, 2], [t[2], M, 3]], counts({ you: 1 })); }
{ const s = lines(6); const t = [1, 2].map((k) => s.note(k)); s.oldHand(t[0], 10, 'plan-pricing'); s.oldHand(t[1], 10, 'plan-pricing'); const u = s.note(11);
  add(6, 'r06-handed-before-rounds', "notes handed before kit-938 (handed, no round) are round 'before', numbered by version; a never-handed one is open", s, [[t[0], 'before', 1], [t[1], 'before', 2], [u, 'open', 1]], counts({ you: 1, with: 1 })); }
{ const s = lines(7); const t = [1, 2].map((k) => s.note(k)); s.oldHand(t[0], 10, 'plan-pricing'); s.oldHand(t[1], 10, 'plan-pricing'); const u = s.note(11); s.turn(t[0], 'owner', 12); const M = s.handoff(15, 'plan-pricing', { hand: [u], before: [t[0]] });
  add(7, 'r07-before-sent-back-handed-again', "a note handed before rounds, sent back and handed again, keeps round 'before'", s, [[t[0], 'before', 1], [t[1], 'before', 2], [u, M, 1]], counts({ with: 2 })); }
{ const s = lines(8); const t = [1, 2].map((k) => s.note(k)); const M = s.handoff(10, 'plan-pricing', { hand: t }); s.turn(t[0], 'owner', 12); s.handoff(15, 'plan-pricing', { hand: [], before: [t[0]] }); s.set(t[0], 'owner', 16, { round: idAt('message', 8, 15, 'owner') });
  add(8, 'r08-first-round-kept', "a later round on a note (handed again, or a hand-written one) never changes it: the first stands", s, [[t[0], M, 1], [t[1], M, 2]], counts({ with: 1 })); }
{ const s = lines(9); const t = s.note(1); s.set(t, 'supervisor', 10, { round: idAt('message', 9, 9, 'owner') });
  add(9, 'r09-non-owner-round', "a supervisor's round is refused by the fold: the note stays in the open round", s, [[t, 'open', 1]], counts({ you: 1 })); }
{ const s = lines(10); const t = [1, 2, 3].map((k) => s.note(k)); const M = s.handoff(10, 'plan-pricing', { hand: t }); t.forEach((T, i) => s.resolve(T, 20 + i));
  add(10, 'r10-round-all-resolved', 'a round whose notes are all resolved counts nothing, and keeps its pins', s, [[t[0], M, 1], [t[1], M, 2], [t[2], M, 3]], counts()); }
{ const s = lines(11); const t = [1, 2].map((k) => s.note(k, 'main')); const M = s.handoff(10, 'supervisor', { hand: t, place: 'main' });
  add(11, 'r11-handed-to-the-supervisor', 'a round handed to the supervisor, before its first turn, counts once as waiting', s, [[t[0], M, 1], [t[1], M, 2]], counts({ waiting: 1 })); }
{ const s = lines(12); const t = [1, 2, 3].map((k) => s.note(k)); const M = s.handoff(10, 'plan-pricing', { hand: t }); s.addressed(t[1], 'plan-pricing', 12); const p = s.plain(13);
  add(12, 'r12-one-to-check-and-a-plain-thread', 'a round with one note to check counts once as ready; a plain thread counts as before (waiting), and has no round or pin', s, [[t[0], M, 1], [t[1], M, 2], [t[2], M, 3], [p, null, null]], counts({ waiting: 1, ready: 1 })); }
{ const s = lines(13); const c = s.note(1); const o = s.note(2); s.ready(c, 5); const M = s.handoff(10, 'plan-pricing', { hand: [o], roundOnly: [c] });
  add(13, 'r13-to-check-joins-the-round', "a never-handed note made to check by the supervisor's ready joins the hand-over's round (round alone)", s, [[c, M, 1], [o, M, 2]], counts({ ready: 1 })); }
{ const s = lines(14); const a = s.note(1); const b = s.note(2, 'plan-pricing', { slug: 'other-mock' });
  add(14, 'r14-other-slug', 'notes on two artifacts at one place are two open rounds, each numbered from 1', s, [[a, 'open', 1], [b, 'open', 1]], counts({ you: 2 })); }
// the count's order, each pair in one round (plan-1 F2): ready over you, waiting over with, you over waiting
{ const s = lines(15); const t = [1, 2, 3].map((k) => s.note(k)); const M = s.handoff(10, 'plan-pricing', { hand: t }); s.addressed(t[0], 'plan-pricing', 12); s.turn(t[1], 'owner', 13);
  add(15, 'r15-to-check-and-sent-back', 'a round with a note to check and one sent back counts once, as ready', s, [[t[0], M, 1], [t[1], M, 2], [t[2], M, 3]], counts({ ready: 1 })); }
{ const s = lines(16); const t = [1, 2].map((k) => s.note(k, 'main')); const M = s.handoff(10, 'supervisor', { hand: t, place: 'main' }); s.turn(t[0], 'supervisor', 12);
  add(16, 'r16-supervisor-at-work-on-one', "a round handed to the supervisor, one note answered (with it) and one not (waiting on it), counts once, as waiting", s, [[t[0], M, 1], [t[1], M, 2]], counts({ waiting: 1 })); }
{ const s = lines(17); const t = [1, 2].map((k) => s.note(k, 'main')); const M = s.handoff(10, 'supervisor', { hand: t, place: 'main' }); s.turn(t[0], 'owner', 12);
  add(17, 'r17-sent-back-and-waiting', "a round handed to the supervisor, one note sent back (yours) and one waiting on it, counts once, as yours", s, [[t[0], M, 1], [t[1], M, 2]], counts({ you: 1 })); }
// the version rule (ruling d-20261210-131814066-supervisor): an origin: note is its own version
{ const s = lines(18); const o = s.note(1, 'origin:plan/pricing'); const m = s.note(2, 'main');
  add(18, 'r18-origin-own-round', "a note on a branch fetched from origin is its own version's open round, never main's", s, [[o, 'open', 1], [m, 'open', 1]], counts({ you: 2 })); }
// and a tree's note is main's version, as is a gone draft's (contract-1 F1): on other-mock they are main's open
// round with main's own, 1-3; on pricing-mock, handed as one (artifact handoff --at tree:<id> writes them as
// --at main does), they are one round with the same numbers
{ const s = lines(19); const TREE = `tree:${'c'.repeat(40)}`;
  const t = [s.note(1, TREE), s.note(2, 'plan-gone'), s.note(3, 'main')]; const M = s.handoff(10, 'supervisor', { hand: t, place: 'main' });
  const o = [s.note(11, TREE, { slug: 'other-mock' }), s.note(12, 'plan-gone', { slug: 'other-mock' }), s.note(13, 'main', { slug: 'other-mock' })];
  add(19, 'r19-tree-and-gone-draft-are-main', "a tree's note and a gone draft's are main's version: numbered with main's in its open round, and handed with them as one round", s, [[t[0], M, 1], [t[1], M, 2], [t[2], M, 3], [o[0], 'open', 1], [o[1], 'open', 2], [o[2], 'open', 3]], counts({ you: 1, waiting: 1 })); }
const READ_ONLY = ['r09-non-owner-round'];

for (const c of CASES) {
  const dir = path.join(HERE, c.name, 'log');
  fs.rmSync(path.join(HERE, c.name), { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const byFile = new Map();
  for (const l of c.s.out) { const f = FILE[l.by]; byFile.set(f, `${byFile.get(f) ?? ''}${JSON.stringify(l)}\n`); }
  for (const [f, text] of byFile) fs.writeFileSync(path.join(dir, f), text);
  const expected = { about: c.about, notes: c.notes.map(([thread, round, pin]) => ({ thread, round, pin })), counts: c.counts };
  fs.writeFileSync(path.join(HERE, c.name, 'expected.json'), `${JSON.stringify(expected, null, 1)}\n`);
}
fs.writeFileSync(path.join(HERE, 'cases.json'), `${JSON.stringify({ readOnly: READ_ONLY, cases: CASES.map((c) => c.name) }, null, 1)}\n`);
