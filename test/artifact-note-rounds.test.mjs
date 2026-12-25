// Artifact note rounds (kit-938, log.schema.json@artifact-notes-2): one Hand over makes its notes one
// round (thread.round, the hand-over message's id, written by the owner's artifact handoff), each note
// numbered in it (pin), and a round counts once (hello's thread counts). The fake is
// test/fixtures/artifact-note-rounds/: one folder per case (log/ and the expected.json its view must
// equal) and cases.json; build.mjs there writes them. Each test is named by its check in the spec.
// No tmux and no Chrome: nothing here types into a pane or takes a picture.
// Run: env -u TMUX node --test test/artifact-note-rounds.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { dashboardOnFreePort, testDir, threadsFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// the fixture's end stops its own tmux server with the parent's environment: never inside another's
if (process.env.TMUX) throw new Error('run with TMUX unset (env -u TMUX)');

const FAKE = path.join(testDir, 'fixtures', 'artifact-note-rounds');
const CASES = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FAKE, 'cases.json'), 'utf8'));
const SCHEMA = JSON.parse(cliRead(fs.readFileSync, fs, path.join(testDir, '..', 'docs', 'devteam', 'schema', 'log.schema.json'), 'utf8'));
const expected = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FAKE, f, 'expected.json'), 'utf8'));
const MIN = 60000;
const SLUG = 'pricing-mock';
// the supervisor's pane is never one on this machine: a hand-over's nudge goes nowhere
const NOPANE = { DEVTEAM_SUPERVISOR: 'no-such-session:0' };

const F = threadsFixture('note-rounds');
after(() => F.done());
// plan-pricing is a live draft (its worktree stands); plan-gone's never existed, so it is gone
fs.mkdirSync(path.join(F.old, '.worktrees', 'plan-pricing'), { recursive: true });

const filesOf = (root) => {
  const m = new Map();
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else m.set(path.relative(root, p), cliRead(fs.readFileSync, fs, p, 'utf8')); } };
  walk(root);
  return m;
};
const place = (folders) => { for (const f of folders) for (const n of fs.readdirSync(path.join(FAKE, f, 'log'))) fs.appendFileSync(path.join(F.logDir, n), cliRead(fs.readFileSync, fs, path.join(FAKE, f, 'log', n))); };
// fn runs on the live log with the cases' lines in it, which is put back after
const withCases = (folders, fn) => { const snap = F.snapLog(); try { place(folders); return fn(); } finally { F.restoreLog(snap); } };
const fresh = (fn) => async () => { const snap = F.snapLog(); try { await fn(); } finally { F.restoreLog(snap); } };
const views = () => JSON.parse(F.owner(['thread', 'list', '--all', '--json']));
const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const ownerLines = () => fs.readdirSync(F.logDir).filter((f) => f.startsWith('owner-')).sort().flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));

test('R0: build.mjs writes exactly the committed fake', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'note-rounds-build-'));
  try {
    const r = spawnSync(process.execPath, [path.join(FAKE, 'build.mjs'), out], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    const built = filesOf(out);
    const committed = filesOf(FAKE);
    committed.delete('build.mjs');
    assert.deepEqual([...built.keys()].sort(), [...committed.keys()].sort(), 'the same files');
    for (const [p, text] of built) assert.equal(committed.get(p), text, `${p} is as build.mjs writes it`);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});

test('R1a: the schema carries thread.round, artifact-notes-2, the owner\'s alone and set later', () => {
  const th = SCHEMA.$defs.types.thread;
  const p = th.properties.round;
  assert.ok(p, 'thread.round is in the schema');
  assert.match(p.description, /^artifact-notes-2\. /, "its description starts 'artifact-notes-2.'");
  assert.equal(p.type, 'string');
  assert.match(p.pattern, /^\^m-/, 'its pattern starts ^m-');
  assert.ok(th['x-set-only'].includes('round'), 'round is set later, never on the new line');
  const set = SCHEMA['x-authority'].set.thread;
  assert.ok(set.owner.includes('round'), 'the owner sets it');
  for (const [cls, keys] of Object.entries(set)) if (cls !== 'owner') assert.ok(!keys.includes('round'), `${cls} does not`);
  assert.match(th.description, /artifact-notes-2/);
});

test('R1b: log-check accepts every case but the read-only ones, and refuses a round that is not the owner\'s or not a message id', fresh(() => {
  const check = () => { const r = F.run(F.old, ['log-check']); return { status: r.status, said: `${r.out}\n${r.err}` }; };
  for (const f of CASES.cases.filter((x) => !CASES.readOnly.includes(x))) withCases([f], () => {
    const r = check();
    assert.equal(r.status, 0, `${f}: ${r.said}`);
    assert.doesNotMatch(r.said, /newer kit/i, `${f}: ${r.said}`);
  });
  for (const f of CASES.readOnly) withCases([f], () => assert.match(check().said, /supervisor may not set thread\.round/, f));
  const T = expected('r01-three-then-two').notes[0].thread;
  const M = expected('r01-three-then-two').notes[0].round;
  withCases(['r01-three-then-two'], () => {
    for (const [why, by, line] of [
      [/supervisor may not set thread\.round/, 'supervisor', { id: T, type: 'thread', op: 'set', round: M }],
      [/planner may not change thread lines/, 'plan-pricing', { id: T, type: 'thread', op: 'set', round: M }],
      [/thread\.round "q-1" does not match/, 'owner', { id: T, type: 'thread', op: 'set', round: 'q-1' }],
      [/thread\.round must be string/, 'owner', { id: T, type: 'thread', op: 'set', round: null }],
      [/thread\.round is set later, not at creation/, 'owner', { type: 'thread', title: 'New', round: M }],
    ]) {
      const r = F.checkWith([by, line]);
      assert.equal(r.status, 1, `${why}: ${r.said}`);
      assert.match(r.said, why);
    }
  });
}));

test('R2: each case\'s round and pin, by thread list and thread show', fresh(() => {
  for (const f of CASES.cases) withCases([f], () => {
    const e = expected(f);
    const vs = views();
    for (const n of e.notes) {
      const v = vs.find((x) => x.id === n.thread);
      assert.ok(v, `${f}: ${n.thread} is listed`);
      if (n.pin === null) { assert.ok(!('round' in v) && !('pin' in v), `${f}: ${n.thread} is no artifact note: no round, no pin`); continue; }
      assert.deepEqual([v.round, v.pin], [n.round, n.pin], `${f}: ${n.thread} (${e.about})`);
    }
    const first = e.notes[0];
    const shown = JSON.parse(F.owner(['thread', 'show', first.thread, '--json']));
    assert.deepEqual([shown.round, shown.pin], [first.round, first.pin], `${f}: thread show --json`);
  });
  // a round-only line is no activity, carrying the person who pressed Hand over too (the dashboard's press)
  withCases(['r03-resolved-joins-the-round'], () => {
    const [r] = expected('r03-resolved-joins-the-round').notes;
    const at = () => views().find((x) => x.id === r.thread).activity_at;
    const was = at();
    F.hand('owner', { id: r.thread, type: 'thread', op: 'set', round: r.round, person: { id: 'p-annannannann', name: 'Ann Member' } }, MIN);
    assert.equal(at(), was, "a round-only line with a person keeps the note's place in the lists");
  });
}));

test("R3: hello's thread counts count a round once", fresh(() => {
  for (const f of CASES.cases) withCases([f], () => {
    assert.deepEqual(JSON.parse(F.owner(['hello', '--json'])).threads, expected(f).counts, `${f}: ${expected(f).about}`);
  });
  // two rounds of five notes count 2, whichever cases they are
  withCases(['r01-three-then-two', 'r10-round-all-resolved'], () => assert.deepEqual(JSON.parse(F.owner(['hello', '--json'])).threads, { you: 1, waiting: 0, ready: 0, with: 1 }));
}));

test('R4: /api/threads carries round and pin', fresh(async () => {
  place(['r06-handed-before-rounds', 'r11-handed-to-the-supervisor']);
  const started = await dashboardOnFreePort(F.old, F.env({}));
  try {
    const r = await fetch(`http://127.0.0.1:${started.port}/api/threads`);
    assert.equal(r.status, 200);
    const threads = (await r.json()).threads;
    for (const f of ['r06-handed-before-rounds', 'r11-handed-to-the-supervisor']) for (const n of expected(f).notes) {
      const v = threads.find((x) => x.id === n.thread);
      assert.ok(v, `${f}: ${n.thread} is in /api/threads`);
      assert.deepEqual([v.round, v.pin], [n.round, n.pin], `${f}: ${n.thread}`);
    }
  } finally { await started.dash.stop(); }
}));

// ---- the hand-over and artifact notes, on lines written as the kit would have agoMs back
let k = 0;
const note = (at, agoMs, slug = SLUG) => {
  const T = F.hand('owner', { type: 'thread', title: `Note ${++k}`, subject: { kind: 'artifact', slug, at, path: 'index.html', anchor: { selector: `#n${k}`, text: `N ${k}` } } }, agoMs);
  F.hand('owner', { type: 'turn', thread: T, text: `Fix spot ${k}.` }, agoMs - 1);
  return T;
};
const iso = (agoMs) => new Date(Date.now() - agoMs).toISOString();
const handoff = (at = 'plan-pricing', ...a) => F.owner(['artifact', 'handoff', SLUG, '--at', at, ...a], NOPANE);
const viewOf = (id) => views().find((x) => x.id === id);
const TEXT = (n) => `${n} note${n === 1 ? '' : 's'} on artifact ${SLUG} ${n === 1 ? 'is' : 'are'} yours: \`devteam.mjs artifact notes ${SLUG} --at plan-pricing\`. Mark each with \`devteam.mjs artifact addressed <thread> --note "what changed"\`.`;
// a note handed before kit-938, sent back by the owner's reply; never handed; resolved; made to check
function setup() {
  const a = note('plan-pricing', 10 * MIN);
  const r = note('plan-pricing', 9 * MIN);
  F.hand('owner', { id: r, type: 'thread', op: 'set', status: 'resolved', outcome: null }, 8 * MIN);
  const c = note('plan-pricing', 7 * MIN);
  F.hand('supervisor', { id: c, type: 'thread', op: 'set', ready: { outcome: 'The spot is fixed.', at: iso(6 * MIN) }, noshot: 'no-change' }, 6 * MIN);
  const b = note('plan-pricing', 5.5 * MIN);
  F.hand('owner', { id: b, type: 'thread', op: 'set', handed: { to: 'plan-pricing', at: iso(5 * MIN) } }, 5 * MIN);
  F.hand('owner', { type: 'turn', thread: b, text: 'Not yet.' }, 4 * MIN);
  const d = note('plan-pricing', 3 * MIN);
  const x = note('plan-pricing', 2.5 * MIN, 'other-mock');
  const y = note('main', 2 * MIN);
  return { a, r, c, b, d, x, y };
}

test('H1 H2: the hand-over logs its message first, then round with handed on the open notes and round alone on the rest of the open round; a later hand-over writes no round', fresh(() => {
  const { a, r, c, b, d, x, y } = setup();
  const quiet = [r, c].map((id) => viewOf(id).activity_at);
  const before = ownerLines().length;
  assert.match(handoff(), /^handed 3 notes on artifact pricing-mock to plan-pricing\n/);
  const wrote = ownerLines().slice(before);
  const [m, ...sets] = wrote;
  assert.deepEqual([m.type, m.to, m.kind, m.kit, m.text], ['message', 'plan-pricing', 'info', true, TEXT(3)], 'the message first, its text as before');
  const M = m.id;
  assert.ok(sets.every((s) => s.type === 'thread' && s.op === 'set' && s.at >= m.at), 'then the set lines, none before the message');
  const by = Object.fromEntries(sets.map((s) => [s.id, Object.keys(s).filter((key) => ['handed', 'round', 'status', 'ready'].includes(key)).map((key) => (key === 'round' ? `round=${s.round === M ? 'M' : s.round}` : key)).join(' ')]));
  assert.deepEqual(by, { [a]: 'handed round=M', [d]: 'handed round=M', [b]: 'handed', [r]: 'round=M', [c]: 'round=M' }, 'each note its own line: handed with round on never-handed ones, handed alone on a before note, round alone on the resolved and to-check ones, nothing on another slug or another version');
  assert.equal(sets.length, 5);
  const got = (id) => { const v = viewOf(id); return [v.round, v.pin]; };
  assert.deepEqual([a, r, c, d, b, x, y].map(got), [[M, 1], [M, 2], [M, 3], [M, 4], ['before', 1], ['open', 1], ['open', 1]]);
  assert.deepEqual([r, c].map((id) => viewOf(id).activity_at), quiet, 'a round-only line is no activity: the resolved and to-check notes keep their place in the lists');
  // H2: a reply sends a back; the next hand-over hands it again and writes no round on it
  F.hand('owner', { type: 'turn', thread: a, text: 'Not yet: greener.' }, 0);
  const again = ownerLines().length;
  handoff();
  const [m2, ...sets2] = ownerLines().slice(again);
  assert.deepEqual([m2.type, m2.text], ['message', TEXT(1)]);
  assert.deepEqual(sets2.map((s) => [s.id, 'handed' in s, 'round' in s]), [[a, true, false]], 'handed again, no round');
  assert.deepEqual(got(a), [M, 1], 'a keeps its round and pin');
}));

// a message id for a line written by hand agoMs back, as the kit names one
const mid = (agoMs) => `m-${new Date(Date.now() - agoMs).toISOString().replace(/[-:TZ.]/g, '').replace(/^(\d{8})(\d{9})$/, '$1-$2')}-owner`;

test('H4: a hand-over cut short after its message and one line, run again, gives no note two rounds and loses none', fresh(() => {
  const a = note('plan-pricing', 10 * MIN);
  const d = note('plan-pricing', 9 * MIN);
  const r = note('plan-pricing', 8 * MIN);
  F.hand('owner', { id: r, type: 'thread', op: 'set', status: 'resolved', outcome: null }, 7 * MIN);
  const M0 = mid(6 * MIN);
  F.hand('owner', { id: M0, type: 'message', to: 'plan-pricing', kind: 'info', kit: true, text: TEXT(2) }, 6 * MIN);
  F.hand('owner', { id: a, type: 'thread', op: 'set', handed: { to: 'plan-pricing', at: iso(6 * MIN) }, round: M0 }, 6 * MIN - 1);
  const before = ownerLines().length;
  assert.match(handoff(), /^handed 1 note on artifact pricing-mock to plan-pricing\n/, 'the re-run hands what the cut-short one did not');
  const [m, ...sets] = ownerLines().slice(before);
  assert.equal(m.type, 'message');
  const M = m.id;
  assert.notEqual(M, M0);
  assert.deepEqual(sets.map((x) => [x.id, 'handed' in x, x.round === M]), [[d, true, true], [r, false, true]], 'the unhanded note gets handed and the new round; the resolved one the round; the handed one nothing');
  const got = (id) => { const v = viewOf(id); return [v.round, v.pin, v.handed ? v.handed.to : null]; };
  assert.deepEqual([a, d, r].map(got), [[M0, 1, 'plan-pricing'], [M, 1, 'plan-pricing'], [M, 2, null]], 'each note one round, every note in one');
}));

test('R5: a malformed round is ignored and hides no good one', fresh(() => {
  const a = note('plan-pricing', 10 * MIN);
  const e = note('plan-pricing', 9 * MIN);
  const M = mid(8 * MIN);
  F.hand('owner', { id: a, type: 'thread', op: 'set', round: 'q-20261120-100000000-owner' }, 8.5 * MIN);
  F.hand('owner', { id: a, type: 'thread', op: 'set', handed: { to: 'plan-pricing', at: iso(8 * MIN) }, round: M }, 8 * MIN);
  F.hand('owner', { id: e, type: 'thread', op: 'set', round: `${M}\nx` }, 7 * MIN);
  assert.deepEqual([viewOf(a).round, viewOf(a).pin], [M, 1], 'the good round after a malformed one');
  assert.deepEqual([viewOf(e).round, viewOf(e).pin], ['open', 1], 'a note with only a malformed round is in the open round');
}));

test("H3: a hand-over at a gone draft or a tree hands main's whole set, as --at main does, says so, and main's pins don't shift; an origin: note is its own round", fresh(() => {
  const g = note('plan-gone', 6 * MIN);
  const m = note('main', 5 * MIN);
  const t = note(`tree:${'a'.repeat(40)}`, 4 * MIN);
  const o = note('origin:plan/pricing', 3 * MIN);
  const m2 = note('main', 2 * MIN);
  const got = (id) => { const v = viewOf(id); return [v.round, v.pin]; };
  assert.deepEqual([g, m, t, m2].map(got), [['open', 1], ['open', 2], ['open', 3], ['open', 4]], "main's open round: the gone draft's, main's and the tree's notes");
  assert.deepEqual(got(o), ['open', 1], 'the origin note: its own open round');
  const before = ownerLines().length;
  assert.deepEqual(JSON.parse(F.owner(['artifact', 'handoff', SLUG, '--at', 'plan-gone', '--json'], NOPANE)), { to: 'supervisor', typed: false, count: 4, nobody: false, whole: 'main' }, "the reply says it handed main's whole set, and its count");
  const [msg] = ownerLines().slice(before);
  assert.match(msg.text, /^4 notes on artifact pricing-mock are yours: `devteam\.mjs artifact notes pricing-mock --at main`\./);
  assert.deepEqual([g, m, t, m2].map(got), [[msg.id, 1], [msg.id, 2], [msg.id, 3], [msg.id, 4]], 'one round, the same numbers');
  assert.deepEqual([...got(o), viewOf(o).handed], ['open', 1, null], 'the origin note is not handed');
  // a published tree's press: main's whole set again, said in the text reply with its count
  const tree = `tree:${'b'.repeat(40)}`;
  const t2 = note(tree, MIN);
  const m3 = note('main', 0);
  const at2 = ownerLines().length;
  assert.match(F.owner(['artifact', 'handoff', SLUG, '--at', tree], NOPANE), new RegExp(`^handed 2 notes on artifact pricing-mock to supervisor: main's whole set \\(${tree} is main's version\\)$`, 'm'));
  const [msg2] = ownerLines().slice(at2);
  assert.match(msg2.text, /--at main`\./);
  assert.deepEqual([t2, m3].map(got), [[msg2.id, 1], [msg2.id, 2]], "the tree's and main's new notes: one round");
  assert.deepEqual(got(m), [msg.id, 2], 'the first round keeps its numbers');
  assert.deepEqual(JSON.parse(F.owner(['artifact', 'handoff', SLUG, '--at', tree, '--json'], NOPANE)), { to: 'supervisor', typed: false, count: 0, nobody: false, whole: 'main' });
  assert.deepEqual(JSON.parse(F.owner(['artifact', 'handoff', SLUG, '--json'], NOPANE)), { to: 'supervisor', typed: false, count: 0, nobody: false }, 'at main itself: no whole');
}));

test('N1 N2: artifact notes groups by round, newest first, each headed by its id and time, each note as pin <n>; --json adds round and pin', fresh(() => {
  const { a, c, b, d } = setup();
  handoff();
  const M = ownerLines().filter((l) => l.type === 'message').pop();
  const notes = () => F.owner(['artifact', 'notes', SLUG, '--at', 'plan-pricing']).split('\n');
  const heads = (out) => out.filter((l) => l.startsWith('round '));
  const pins = (out) => out.filter((l) => l.startsWith('pin '));
  let out = notes();
  assert.deepEqual(heads(out), [`round ${M.id} · handed over ${M.at}`, 'round before · handed over before rounds']);
  assert.deepEqual(pins(out), [`pin 1 · ${a} · with plan-pricing`, `pin 3 · ${c} · to check`, `pin 4 · ${d} · with plan-pricing`, `pin 1 · ${b} · with plan-pricing`]);
  assert.ok(out.indexOf(heads(out)[1]) > out.indexOf(pins(out)[2]), 'each round\'s notes under its head');
  const e = note('plan-pricing', 1000);
  out = notes();
  assert.deepEqual(heads(out)[0], 'round open · not handed over yet', 'the open round first');
  assert.deepEqual(pins(out)[0], `pin 1 · ${e} · open`);
  // N2: a newer round comes before an older one
  handoff();
  const M3 = ownerLines().filter((l) => l.type === 'message').pop();
  out = notes();
  assert.deepEqual(heads(out), [`round ${M3.id} · handed over ${M3.at}`, `round ${M.id} · handed over ${M.at}`, 'round before · handed over before rounds']);
  const json = JSON.parse(F.owner(['artifact', 'notes', SLUG, '--at', 'plan-pricing', '--json']));
  assert.deepEqual(json.map((n) => [n.id, n.round, n.pin]), [[e, M3.id, 1], [a, M.id, 1], [c, M.id, 3], [d, M.id, 4], [b, 'before', 1]]);
}));

test('D1: supervisor.md states the round, the set, the numbering and the count', () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(testDir, '..', 'docs', 'devteam', 'process', 'supervisor.md'), 'utf8');
  const sec = doc.split('### Artifact notes')[1].split(/^## /m)[0];
  for (const s of ['log.schema.json@artifact-notes-2', '- `round`:', '- `pin`:', "`'open'`", "`'before'`", 'round alone', 'first round', 'counts once', 'newest first', '`origin:<branch>`) is itself', "hands main's whole set", '`"whole": "main"`', "is main's version): nothing handed over", '`created_at`, then its id', 'is ignored and hides no good one', "A round's time is its id's", 'is no activity: `activity_at` leaves it out', '`round open · not handed over yet`', '`round before · handed over before rounds`', '`round <m-id> · handed over <its time>`', "so a hand-over's round never renumbers. An `'open'` or `'before'` round can", "if any is the owner's move"])
    assert.ok(sec.includes(s), `the section names ${s}`);
  const blocks = [...sec.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map((x) => JSON.parse(x[1]));
  assert.ok('round' in blocks[0] && 'pin' in blocks[0], "the view's block has round and pin");
  assert.deepEqual(Object.keys(blocks[1][0]).slice(-2), ['round', 'pin'], 'artifact notes --json ends with round and pin');
});
