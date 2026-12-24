// Writes the artifact-notes-3 fake (kit-1507): one folder per case, each a log/ of hand-written lines
// and the expected.json its view must equal: the notes thread's waiting, with, handed and pickup, each
// pin's state, hand-over, live mark and withdrawal, any legacy note's round and pin, and hello's
// thread counts; and actions.json, one example of each dashboard action's request and answer.
// Every expected value is written out here by hand from the contract's rules
// (docs/devteam/process/supervisor.md, ### Artifact notes, Notes threads), never read back from the
// kit's own view. Run it after changing a case, and commit what it writes:
//   node test/fixtures/artifact-note-threads/build.mjs [<dir>]
// (into <dir> instead of beside this file: the test builds a copy there and compares it with what is
// committed). Times are fixed (2026-12-11, 10:MM:NN, NN the case number), so every id is unique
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
const FRAME = { w: 1400, h: 860, hash: '' };
const NARROW = { w: 390, h: 844, hash: '#annual' };
const PREFIX = { thread: 't', turn: 'u', message: 'm' };
// the owner, the supervisor and a planner's turns and messages write monthly files; the responder its one
const file = (by) => (by === 'responder' ? 'responder.jsonl' : `${by}-2026-12.jsonl`);

const two = (n) => String(n).padStart(2, '0');
const at = (n, mm) => `2026-12-11T10:${two(mm)}:${two(n)}.000Z`;
const idAt = (type, n, mm, by) => `${PREFIX[type]}-20261211-10${two(mm)}${two(n)}000-${by}`;
const spotOf = (k, place, slug = SLUG) => ({ kind: 'artifact', slug, at: place, path: k % 2 ? 'index.html' : 'plans.html', anchor: { selector: `#spot-${k}`, text: `Spot ${k}` } });

// One case: its lines in order, each at its own minute.
function lines(n) {
  const out = [];
  const env = (by, mm, o) => ({ v: 1, ...o, at: at(n, mm), by, ...(by === 'owner' ? { channel: 'cli' } : {}) });
  const s = {
    out,
    // a notes thread made at minute mm on the slug at place: its new line (notes, frame) and first turn; pin 1
    notes(mm, place = 'plan-pricing', { slug = SLUG } = {}) {
      const T = idAt('thread', n, mm, 'owner');
      out.push(env('owner', mm, { id: T, type: 'thread', op: 'new', title: `Notes on ${slug}`, subject: spotOf(1, place, slug), frame: FRAME, notes: true }));
      out.push(env('owner', mm, { id: idAt('turn', n, mm, 'owner'), type: 'turn', op: 'new', thread: T, text: 'Make the trial button primary.' }));
      return T;
    },
    // the owner's next note in it: a turn with its own spot and the frame it was placed in (pin k)
    pin(T, mm, k, place = 'plan-pricing') { out.push(env('owner', mm, { id: idAt('turn', n, mm, 'owner'), type: 'turn', op: 'new', thread: T, text: `Fix spot ${k}.`, spot: spotOf(k, place), frame: NARROW })); },
    // the owner's reply on pin k: its not yet
    on(T, mm, k) { out.push(env('owner', mm, { id: idAt('turn', n, mm, 'owner'), type: 'turn', op: 'new', thread: T, text: 'Not yet: make it green too.', on: k })); },
    turn(T, by, mm, text = 'On it: 3 notes.') { out.push(env(by, mm, { id: idAt('turn', n, mm, by), type: 'turn', op: 'new', thread: T, text })); },
    set(T, by, mm, fields) { out.push(env(by, mm, { id: T, type: 'thread', op: 'set', ...fields })); },
    // a hand-over: the owner's handed line listing its pins, then the message to the recipient naming the thread
    hand(T, mm, to, pins, place = 'plan-pricing') {
      s.set(T, 'owner', mm, { handed: { to, at: at(n, mm), pins } });
      out.push(env('owner', mm, { id: idAt('message', n, mm, 'owner'), type: 'message', op: 'new', to, kind: 'info', thread: T, text: `${pins.length} notes in thread ${T} on artifact ${SLUG} are yours: \`devteam.mjs artifact notes ${SLUG} --at ${place}\`.`, re: null, sha: null, ticket: null, kit: true }));
    },
    // a session's mark on pin k (the responder's always from its draft)
    mark(T, by, mm, k) { out.push(env(by, mm, { id: idAt('message', n, mm, by), type: 'message', op: 'new', to: 'owner', kind: 'addressed', thread: T, pin: k, text: `Spot ${k} fixed: the button is green now.`, sha: SHA, draft: by === 'responder' ? `chore-artifact-${SLUG}` : by === 'supervisor' ? undefined : by })); },
    accept(T, mm, k, markMm) { s.set(T, 'owner', mm, { accepted: { pin: k, at: at(n, markMm) } }); },
    unready(T, mm, k) { s.set(T, 'supervisor', mm, { ready: null, unready: { at: at(n, mm), reason: 'The mark no longer matches the page.', pin: k } }); },
    resolve(T, mm) { s.set(T, 'owner', mm, { status: 'resolved', outcome: null }); },
    reopen(T, mm) { s.set(T, 'owner', mm, { status: 'open' }); },
    // a legacy per-note thread (kit-938) on the same slug and place, handed in a round
    legacy(mm, to, place = 'plan-pricing') {
      const T = idAt('thread', n, mm, 'owner');
      out.push(env('owner', mm, { id: T, type: 'thread', op: 'new', title: 'Spot 9', subject: spotOf(9, place) }));
      out.push(env('owner', mm, { id: idAt('turn', n, mm, 'owner'), type: 'turn', op: 'new', thread: T, text: 'Fix spot 9.' }));
      const M = idAt('message', n, mm + 1, 'owner');
      out.push(env('owner', mm + 1, { id: M, type: 'message', op: 'new', to, kind: 'info', text: `1 note on artifact ${SLUG} is yours: \`devteam.mjs artifact notes ${SLUG} --at ${place}\`. Mark each with \`devteam.mjs artifact addressed <thread> --note "what changed"\`.`, re: null, sha: null, ticket: null, kit: true }));
      s.set(T, 'owner', mm + 1, { handed: { to, at: at(n, mm + 1) }, round: M });
      return { T, M };
    },
  };
  return s;
}

const CASES = [];
const counts = (o = {}) => { const c = { you: 0, waiting: 0, ready: 0, ...o }; if (!c.with) delete c.with; return c; };
// pin: [n, state, hand-over [to, minute] or null, live mark [by, minute] or null, withdrawn (its minute) or null]
const P = (n, state, hand = null, mark = null, unready = null) => ({ n, state, hand, mark, unready });
// add: the case, its notes thread's expected view ({ waiting, with, handed: [to, minute], pickup: [by, minute] }),
// its pins, any legacy note ([thread, round, pin]), and hello's counts
const add = (n, name, about, s, T, thread, pins, counted, legacy = []) => CASES.push({ n, name, about, s, T, thread, pins, counts: counted, legacy });
const R = 'responder';
const PP = 'plan-pricing';
// the usual start: three pins at main (1 the subject, 2 and 3 turns), handed to the responder at 10
const three = (n, place = 'main') => { const s = lines(n); const T = s.notes(1, place); s.pin(T, 2, 2, place); s.pin(T, 3, 3, place); return { s, T }; };

{ const { s, T } = three(1, PP);
  add(1, 'n01-three-pins', 'three notes are one notes thread with pins 1 to 3, all open: the owner\'s move', s, T, { waiting: 'owner' }, [P(1, 'open'), P(2, 'open'), P(3, 'open')], counts({ you: 1 })); }
{ const { s, T } = three(2); s.hand(T, 10, R, [1, 2, 3], 'main');
  add(2, 'n02-handed-no-pickup', 'a hand-over of pins 1 to 3, not yet picked up: with the responder, handed set, no pickup', s, T, { waiting: 'session', with: R, handed: [R, 10] }, [1, 2, 3].map((k) => P(k, 'with', [R, 10])), counts({ with: 1 })); }
{ const { s, T } = three(3); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11);
  add(3, 'n03-picked-up', "the responder's first turn after the hand-over is the pickup", s, T, { waiting: 'session', with: R, handed: [R, 10], pickup: [R, 11] }, [1, 2, 3].map((k) => P(k, 'with', [R, 10])), counts({ with: 1 })); }
{ const { s, T } = three(4); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 2);
  add(4, 'n04-pin-two-marked', 'a mark on pin 2 only: pin 2 to check, pins 1 and 3 with the session; picked up with a pin to check, the owner\'s move', s, T, { waiting: 'owner', handed: [R, 10], pickup: [R, 11] }, [P(1, 'with', [R, 10]), P(2, 'to check', [R, 10], [R, 12]), P(3, 'with', [R, 10])], counts({ ready: 1 })); }
{ const { s, T } = three(5); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 2); s.on(T, 13, 2);
  add(5, 'n05-on-two', 'a reply on pin 2 after its mark makes pin 2 open; pins 1 and 3 are unchanged', s, T, { waiting: 'owner', handed: [R, 10], pickup: [R, 11] }, [P(1, 'with', [R, 10]), P(2, 'open', [R, 10]), P(3, 'with', [R, 10])], counts({ you: 1 })); }
{ const { s, T } = three(6); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); [1, 2, 3].forEach((k) => s.mark(T, R, 11 + k, k)); s.accept(T, 15, 2, 13); s.accept(T, 16, 1, 12); s.accept(T, 17, 3, 14);
  add(6, 'n06-all-accepted', 'accepts on pin 2, then 1 and 3: every pin resolved, the thread still open (the owner\'s to resolve)', s, T, { waiting: 'owner', pickup: [R, 11] }, [1, 2, 3].map((k) => P(k, 'resolved', [R, 10])), counts({ you: 1 })); }
{ const { s, T } = three(7); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 3); s.unready(T, 13, 3);
  add(7, 'n07-unready-pin-three', "the supervisor withdraws pin 3's mark: pin 3 is with the session again, its withdrawal shown", s, T, { waiting: 'session', with: R, handed: [R, 10], pickup: [R, 11] }, [P(1, 'with', [R, 10]), P(2, 'with', [R, 10]), P(3, 'with', [R, 10], null, 13)], counts({ with: 1 })); }
{ const { s, T } = three(8); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.mark(T, R, 13, 3); s.mark(T, R, 14, 2); s.on(T, 15, 2); s.hand(T, 16, R, [2], 'main');
  add(8, 'n08-second-hand-over', 'a second hand-over of pin 2 alone, after pins 1 and 3 were marked: they stay to check; pin 2 is with the session, not yet picked up again', s, T, { waiting: 'session', with: R, handed: [R, 16] }, [P(1, 'to check', [R, 10], [R, 12]), P(2, 'with', [R, 16]), P(3, 'to check', [R, 10], [R, 13])], counts({ ready: 1 })); }
{ const { s, T } = three(9, PP); s.hand(T, 10, 'supervisor', [1, 2, 3]); s.turn(T, 'supervisor', 11); s.mark(T, PP, 12, 2);
  add(9, 'n09-mark-from-another-session', 'a mark on pin 2 by a session it was not handed to is ignored', s, T, { waiting: 'session', with: 'supervisor', handed: ['supervisor', 10], pickup: ['supervisor', 11] }, [1, 2, 3].map((k) => P(k, 'with', ['supervisor', 10])), counts({ with: 1 })); }
{ const { s, T } = three(10); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.mark(T, R, 13, 1); s.accept(T, 14, 1, 12); s.mark(T, R, 15, 2); s.accept(T, 16, 2, 15);
  add(10, 'n10-stale-accept', "an accept of pin 1's replaced mark resolves nothing (its newer mark stands); an accept of pin 2's live mark resolves it", s, T, { waiting: 'owner', handed: [R, 10], pickup: [R, 11] }, [P(1, 'to check', [R, 10], [R, 13]), P(2, 'resolved', [R, 10]), P(3, 'with', [R, 10])], counts({ ready: 1 })); }
{ const { s, T } = three(11); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); [1, 2, 3].forEach((k) => s.mark(T, R, 11 + k, k)); s.accept(T, 15, 1, 12); s.resolve(T, 16); s.reopen(T, 17);
  add(11, 'n11-reopen', 'a reopen after a resolve: the accepted pin stays resolved, the others turn open', s, T, { waiting: 'owner', pickup: [R, 11] }, [P(1, 'resolved', [R, 10]), P(2, 'open', [R, 10]), P(3, 'open', [R, 10])], counts({ you: 1 })); }
{ const { s, T } = three(12); s.hand(T, 10, 'supervisor', [1, 2, 3], 'main');
  add(12, 'n12-handed-to-the-supervisor', 'handed to the supervisor, before its first turn: waiting on it', s, T, { waiting: 'supervisor', with: 'supervisor', handed: ['supervisor', 10] }, [1, 2, 3].map((k) => P(k, 'with', ['supervisor', 10])), counts({ waiting: 1 })); }
{ const { s, T } = three(13); s.hand(T, 10, 'supervisor', [1, 2, 3], 'main'); s.turn(T, 'supervisor', 11);
  add(13, 'n13-supervisor-picked-up', "the supervisor's first turn is its pickup: with it, as with any session", s, T, { waiting: 'session', with: 'supervisor', handed: ['supervisor', 10], pickup: ['supervisor', 11] }, [1, 2, 3].map((k) => P(k, 'with', ['supervisor', 10])), counts({ with: 1 })); }
{ const s = lines(14); const T = s.notes(1, PP); s.pin(T, 2, 2); s.hand(T, 10, PP, [1, 2]); s.pin(T, 11, 3);
  add(14, 'n14-handed-to-a-planner-one-open', 'right after a hand-over to a planner, not picked up: waiting on the session even while a pin is open; counted as yours', s, T, { waiting: 'session', with: PP, handed: [PP, 10] }, [P(1, 'with', [PP, 10]), P(2, 'with', [PP, 10]), P(3, 'open')], counts({ you: 1 })); }
{ const s = lines(15); const T = s.notes(1, PP); s.pin(T, 2, 2); const L = s.legacy(5, PP);
  add(15, 'n15-legacy-beside', "a legacy per-note thread in a round beside a notes thread on the same artifact: each read by its own rules, counted apart", s, T, { waiting: 'owner' }, [P(1, 'open'), P(2, 'open')], counts({ you: 1, with: 1 }), [[L.T, L.M, 1]]); }
{ const { s, T } = three(17); s.hand(T, 10, R, [1, 2], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.on(T, 13, 2);
  add(17, 'n17-to-check-and-open', 'one pin to check and one open (pin 3 never handed): counted once, as ready', s, T, { waiting: 'owner', pickup: [R, 11] }, [P(1, 'to check', [R, 10], [R, 12]), P(2, 'open', [R, 10]), P(3, 'open')], counts({ ready: 1 })); }
{ const { s, T } = three(18); s.hand(T, 10, 'supervisor', [1]); s.hand(T, 11, R, [2, 3], 'main'); s.turn(T, R, 12); s.mark(T, R, 13, 2); s.mark(T, R, 14, 3); s.accept(T, 15, 2, 13); s.accept(T, 16, 3, 14);
  add(18, 'n18-supervisor-pin-not-picked-up', "pin 1 handed to the supervisor, pins 2 and 3 to the responder, marked and accepted: the newest hand-over has nothing with it, and pin 1 waits on the supervisor until its first turn", s, T, { waiting: 'supervisor', with: 'supervisor', pickup: [R, 12] }, [P(1, 'with', ['supervisor', 10]), P(2, 'resolved', [R, 11]), P(3, 'resolved', [R, 11])], counts({ waiting: 1 })); }
{ const { s, T } = three(19, 'plan-gone'); s.hand(T, 10, 'plan-gone', [1, 2, 3], 'plan-gone');
  add(19, 'n19-handed-to-a-gone-session', "handed to a planner whose worktree is gone, never picked up: its pins stay with it, and the thread waits on the supervisor, as a note does", s, T, { waiting: 'supervisor', with: 'supervisor', handed: ['plan-gone', 10] }, [1, 2, 3].map((k) => P(k, 'with', ['plan-gone', 10])), counts({ waiting: 1 })); }
{ const { s, T } = three(20); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.accept(T, 13, 1, 12); s.on(T, 14, 1);
  add(20, 'n20-on-an-accepted-pin', 'a reply on pin 1 after the owner accepted it changes nothing: an accepted pin stays resolved (a new note is a new pin)', s, T, { waiting: 'session', with: R, handed: [R, 10], pickup: [R, 11] }, [P(1, 'resolved', [R, 10]), P(2, 'with', [R, 10]), P(3, 'with', [R, 10])], counts({ with: 1 })); }
{ const { s, T } = three(21); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, 'supervisor', 12, 2);
  add(21, 'n21-supervisor-mark', "the supervisor marks pin 2, handed to the responder: a live mark (the hand-over's session's or the supervisor's)", s, T, { waiting: 'owner', handed: [R, 10], pickup: [R, 11] }, [P(1, 'with', [R, 10]), P(2, 'to check', [R, 10], ['supervisor', 12]), P(3, 'with', [R, 10])], counts({ ready: 1 })); }
{ const { s, T } = three(22); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.resolve(T, 13);
  add(22, 'n22-resolved-thread', 'the owner resolves the thread with pin 1 to check and pins 2 and 3 with the responder: every pin is resolved', s, T, { waiting: 'owner', pickup: [R, 11] }, [1, 2, 3].map((k) => P(k, 'resolved', [R, 10])), counts()); }
{ const { s, T } = three(23); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 3); s.unready(T, 13, 3); s.on(T, 14, 3);
  add(23, 'n23-on-after-withdrawal', "the supervisor withdraws pin 3's mark, then the owner replies on pin 3: it is open, and the withdrawal, older than its last word, no longer shows", s, T, { waiting: 'owner', handed: [R, 10], pickup: [R, 11] }, [P(1, 'with', [R, 10]), P(2, 'with', [R, 10]), P(3, 'open', [R, 10])], counts({ you: 1 })); }
{ const { s, T } = three(24); s.hand(T, 10, PP, [1], 'plan-pricing'); s.hand(T, 11, R, [2, 3], 'main'); s.turn(T, R, 12); s.turn(T, PP, 13);
  add(24, 'n24-two-sessions', 'pin 1 with a planner, pins 2 and 3 with the responder, both picked up: the thread is with the newest hand-over\'s session', s, T, { waiting: 'session', with: R, handed: [R, 11], pickup: [R, 12] }, [P(1, 'with', [PP, 10]), P(2, 'with', [R, 11]), P(3, 'with', [R, 11])], counts({ with: 1 })); }
{ const { s, T } = three(25, 'plan-gone'); s.hand(T, 10, 'plan-gone', [1, 2, 3], 'plan-gone'); s.turn(T, R, 11, 'I can take these: the planner is gone.');
  add(25, 'n25-gone-session-answered', "handed to a planner whose worktree is gone, then another session's turn after the hand-over: the thread waits on the supervisor until its own turn", s, T, { waiting: 'supervisor', with: 'supervisor', handed: ['plan-gone', 10] }, [1, 2, 3].map((k) => P(k, 'with', ['plan-gone', 10])), counts({ waiting: 1 })); }
{ const { s, T } = three(26, 'plan-gone'); s.hand(T, 10, 'plan-gone', [1, 2, 3], 'plan-gone'); s.turn(T, 'plan-gone', 11);
  add(26, 'n26-gone-session-picked-up', "a planner picks the pins up, then its worktree is gone: its own turn doesn't count, so the thread waits on the supervisor", s, T, { waiting: 'supervisor', with: 'supervisor', handed: ['plan-gone', 10], pickup: ['plan-gone', 11] }, [1, 2, 3].map((k) => P(k, 'with', ['plan-gone', 10])), counts({ waiting: 1 })); }
{ const { s, T } = three(27, 'plan-gone'); s.hand(T, 10, 'plan-gone', [1], 'plan-gone'); s.turn(T, R, 11, 'Looking at pin 1.'); s.hand(T, 12, 'plan-gone', [2, 3], 'plan-gone'); s.turn(T, 'plan-gone', 13);
  add(27, 'n27-gone-session-two-hand-overs', "two hand-overs to a gone planner, another session's turn between them: only turns after the newest count, so the thread waits on the supervisor", s, T, { waiting: 'supervisor', with: 'supervisor', handed: ['plan-gone', 12], pickup: ['plan-gone', 13] }, [P(1, 'with', ['plan-gone', 10]), P(2, 'with', ['plan-gone', 12]), P(3, 'with', ['plan-gone', 12])], counts({ waiting: 1 })); }
{ const { s, T } = three(28); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.accept(T, 13, 1, 12); s.mark(T, R, 14, 1);
  add(28, 'n28-mark-after-accept', 'a second mark on pin 1 after the owner accepted the first: the accept stands (it named the live mark at its time), and pin 1 stays resolved', s, T, { waiting: 'session', with: R, handed: [R, 10], pickup: [R, 11] }, [P(1, 'resolved', [R, 10]), P(2, 'with', [R, 10]), P(3, 'with', [R, 10])], counts({ with: 1 })); }
{ const { s, T } = three(29); s.set(T, 'owner', 10, { handed: { to: R, at: at(29, 10) } }); s.turn(T, R, 11);
  add(29, 'n29-handed-without-pins', "an older kit's hand-over (handed without pins) on a notes thread hands no pin: all open, the owner's move", s, T, { waiting: 'owner' }, [P(1, 'open'), P(2, 'open'), P(3, 'open')], counts({ you: 1 })); }
{ const { s, T } = three(30); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 2); s.turn(T, 'owner', 13, 'Thanks, looking now.');
  add(30, 'n30-whole-thread-turn', "an owner turn about the whole thread (no spot, no on) after pin 2's mark is no pin's last word: pin 2 stays to check, pins 1 and 3 with the responder", s, T, { waiting: 'owner', handed: [R, 10], pickup: [R, 11] }, [P(1, 'with', [R, 10]), P(2, 'to check', [R, 10], [R, 12]), P(3, 'with', [R, 10])], counts({ ready: 1 })); }
{ const { s, T } = three(31); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 3); s.unready(T, 13, 3); s.mark(T, R, 14, 3);
  add(31, 'n31-mark-after-withdrawal', "a new mark on pin 3 after the supervisor withdrew the first: to check again, and the withdrawal no longer shows", s, T, { waiting: 'owner', handed: [R, 10], pickup: [R, 11] }, [P(1, 'with', [R, 10]), P(2, 'with', [R, 10]), P(3, 'to check', [R, 10], [R, 14])], counts({ ready: 1 })); }
{ const { s, T } = three(32); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.hand(T, 13, R, [1], 'main');
  add(32, 'n32-re-handed-without-a-reply', "pin 1 is handed over again after its mark, with no reply: the mark is older than its hand-over, so pin 1 is with the responder, not yet picked up again", s, T, { waiting: 'session', with: R, handed: [R, 13] }, [P(1, 'with', [R, 13]), P(2, 'with', [R, 10]), P(3, 'with', [R, 10])], counts({ with: 1 })); }
{ const { s, T } = three(33); s.hand(T, 10, R, [1, 2, 3], 'main'); s.turn(T, R, 11); s.mark(T, R, 12, 1); s.accept(T, 13, 1, 12); s.hand(T, 14, R, [1], 'main'); s.unready(T, 15, 1);
  add(33, 'n33-re-handed-and-withdrawn-after-accept', "pin 1 accepted, then handed over again and its mark withdrawn: the accept named the live mark at its time, so pin 1 stays resolved", s, T, { waiting: 'session', with: R }, [P(1, 'resolved', [R, 14]), P(2, 'with', [R, 10]), P(3, 'with', [R, 10])], counts({ with: 1 })); }
{ const { s, T } = three(34); s.hand(T, 10, R, [2], 'main'); s.on(T, 11, 2);
  add(34, 'n34-reply-before-pickup', "pin 2 handed, then the owner's reply on it before any pickup: no pin is with anyone, so the thread's handed is null and it is the owner's move", s, T, { waiting: 'owner' }, [P(1, 'open'), P(2, 'open', [R, 10]), P(3, 'open')], counts({ you: 1 })); }
{ const { s, T } = three(35); s.turn(T, 'supervisor', 9, 'Seen.'); s.hand(T, 10, 'supervisor', [1]); s.hand(T, 11, R, [2, 3], 'main'); s.turn(T, R, 12); s.mark(T, R, 13, 2); s.mark(T, R, 14, 3); s.accept(T, 15, 2, 13); s.accept(T, 16, 3, 14);
  add(35, 'n35-supervisor-turn-before-its-hand-over', "as n18, with a supervisor turn before pin 1 was handed to it: only its turns after the hand-over count, so pin 1 still waits on it", s, T, { waiting: 'supervisor', with: 'supervisor', pickup: [R, 12] }, [P(1, 'with', ['supervisor', 10]), P(2, 'resolved', [R, 11]), P(3, 'resolved', [R, 11])], counts({ waiting: 1 })); }
{ const { s, T } = three(36, 'plan-gone'); s.hand(T, 10, 'plan-gone', [1], 'plan-gone'); s.hand(T, 11, R, [2], 'main'); s.turn(T, R, 12); s.mark(T, R, 13, 2); s.accept(T, 14, 2, 13); s.hand(T, 15, R, [3], 'main'); s.mark(T, R, 16, 3); s.accept(T, 17, 3, 16);
  add(36, 'n36-gone-beside-a-live-session', "pin 1 with a gone planner, pins 2 and 3 handed to the responder later and accepted: the responder's turn after pin 1's hand-over isn't the supervisor's, so the thread waits on the supervisor", s, T, { waiting: 'supervisor', with: 'supervisor' }, [P(1, 'with', ['plan-gone', 10]), P(2, 'resolved', [R, 11]), P(3, 'resolved', [R, 15])], counts({ waiting: 1 })); }
// the gathering thread (gatheringThread): on pricing-mock at plan-pricing the newest open, never handed
// notes thread (b, not the handed c nor the resolved d); at main the gone draft's (f, newer than e); none
// on other-mock
{ const s = lines(16); const a = s.notes(1, PP); const b = s.notes(5, PP); const c = s.notes(6, PP); s.hand(c, 7, PP, [1]); const d = s.notes(8, PP); s.resolve(d, 9); const e = s.notes(10, 'main'); const f = s.notes(11, 'plan-gone');
  add(16, 'n16-gathering', 'the gathering thread of each version: the newest open notes thread there never handed over', s, b, { waiting: 'owner' }, [P(1, 'open')], counts({ you: 4, with: 1 }));
  CASES.at(-1).gathering = [[SLUG, PP, b], [SLUG, 'main', f], ['other-mock', 'main', null]]; void a; void e; }

// The dashboard's actions on notes threads (kit-1508 and kit-1509 build them; kit-1510 reads them): one
// example request and answer each
const T0 = idAt('thread', 1, 1, 'owner');
const ACTIONS = {
  'thread-new': { request: { title: 'Notes on pricing-mock', subject: spotOf(1, PP), frame: FRAME, text: 'Make the trial button primary.' }, answer: { thread: T0, pin: 1 } },
  'thread-say': { request: { id: T0, text: 'Not yet: make it green too.', on: 2 }, answer: { ok: true } },
  'thread-accept-addressed': { request: { id: T0, at: at(4, 12), pin: 2 }, answer: { ok: true } },
  'artifact-handoff': { request: { slug: SLUG, at: PP }, answer: { to: PP, threads: [{ id: T0, pins: [1, 2, 3] }], typing: 'started' } },
};

const rmdir = (d) => fs.rmSync(d, { recursive: true, force: true });
for (const c of CASES) {
  const dir = path.join(HERE, c.name, 'log');
  rmdir(path.join(HERE, c.name));
  fs.mkdirSync(dir, { recursive: true });
  const byFile = new Map();
  for (const l of c.s.out) { const f = file(l.by); byFile.set(f, `${byFile.get(f) ?? ''}${JSON.stringify(l)}\n`); }
  for (const [f, text] of byFile) fs.writeFileSync(path.join(dir, f), text);
  const pair = (x) => (x ? { by: x[0], at: at(c.n, x[1]) } : null);
  const expected = {
    about: c.about,
    thread: c.T,
    view: { waiting: c.thread.waiting, with: c.thread.with ?? null, handed: c.thread.handed ? { to: c.thread.handed[0], at: at(c.n, c.thread.handed[1]) } : null, pickup: pair(c.thread.pickup) },
    pins: c.pins.map((p) => ({ n: p.n, state: p.state, handed: p.hand ? { to: p.hand[0], at: at(c.n, p.hand[1]) } : null, addressed: pair(p.mark), unready: p.unready ? at(c.n, p.unready) : null })),
    legacy: c.legacy.map(([thread, round, pin]) => ({ thread, round, pin })),
    ...(c.gathering ? { gathering: c.gathering.map(([slug, version, thread]) => ({ slug, version, thread })) } : {}),
    counts: c.counts,
  };
  fs.writeFileSync(path.join(HERE, c.name, 'expected.json'), `${JSON.stringify(expected, null, 1)}\n`);
}
fs.writeFileSync(path.join(HERE, 'actions.json'), `${JSON.stringify(ACTIONS, null, 1)}\n`);
fs.writeFileSync(path.join(HERE, 'cases.json'), `${JSON.stringify({ cases: CASES.map((c) => c.name) }, null, 1)}\n`);
