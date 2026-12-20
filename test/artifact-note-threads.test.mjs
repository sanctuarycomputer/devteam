// Notes threads (kit-1507, log.schema.json@artifact-notes-3): from the owner's first note on an artifact
// page, their notes are one thread (notes: true) whose spots are its pins, each with its own state
// (open, with, to check, resolved) from its own hand-over (handed.pins), marks (an addressed message's
// pin), withdrawals (unready.pin), accepts (accepted) and last word (its turn, its on turns, reopens).
// The fake is test/fixtures/artifact-note-threads/: one folder per case (log/ and the expected.json its
// view must equal), cases.json and actions.json; build.mjs there writes them. Each test is named by its
// check in the spec. No tmux and no Chrome: nothing here types into a pane or takes a picture.
// Run: env -u TMUX node --test test/artifact-note-threads.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { dashboardOnFreePort, fleetFixture, testDir, threadsFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// the fixture's end stops its own tmux server with the parent's environment: never inside another's
if (process.env.TMUX) throw new Error('run with TMUX unset (env -u TMUX)');

const FAKE = path.join(testDir, 'fixtures', 'artifact-note-threads');
const CASES = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FAKE, 'cases.json'), 'utf8')).cases;
const ACTIONS = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FAKE, 'actions.json'), 'utf8'));
const KIT = path.join(testDir, '..', 'docs', 'devteam');
const SCHEMA = JSON.parse(cliRead(fs.readFileSync, fs, path.join(KIT, 'schema', 'log.schema.json'), 'utf8'));
const SRC = cliRead(fs.readFileSync, fs, path.join(KIT, 'scripts', 'devteam.mjs'), 'utf8');
const expected = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FAKE, f, 'expected.json'), 'utf8'));
const MIN = 60000;
const PIN2_SOURCE = { at: 'main', slug: 'pricing-mock' };
const PIN_KEYS = ['n', 'turn', 'spot', 'frame', 'said', 'state', 'handed', 'addressed', 'check', 'shot', 'unready', 'source'];

const F = threadsFixture('note-threads');
after(() => F.done());
// plan-pricing is a live draft (its worktree stands); plan-gone's never existed, so it is gone
fs.mkdirSync(path.join(F.old, '.worktrees', 'plan-pricing'), { recursive: true });
// pricing-mock is on main (origin's, which the kit reads as main), so a pin to check has a copy to show (its mark's draft has none here)
fs.mkdirSync(path.join(F.old, 'docs/devteam/project/artifacts/pricing-mock'), { recursive: true });
fs.writeFileSync(path.join(F.old, 'docs/devteam/project/artifacts/pricing-mock/index.html'), '<!doctype html><title>Pricing</title><p>Pricing</p>\n');
for (const args of [['add', 'docs/devteam/project/artifacts/pricing-mock'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'pricing-mock'], ['push', '-q', 'origin', 'HEAD:main']]) assert.equal(spawnSync('git', args, { cwd: F.old }).status, 0, `git ${args.join(' ')}`);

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
// a top-level function of the kit, by itself, from its source text
const fnText = (name) => { const i = SRC.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, `devteam.mjs has function ${name}`); return SRC.slice(i, SRC.indexOf('\n}\n', i) + 3); };
const constText = (name) => { const m = new RegExp(`\\nconst ${name} = [^\\n]*;\\n`).exec(SRC); assert.ok(m, `devteam.mjs has const ${name}`); return m[0]; };

test('T0: build.mjs writes exactly the committed fake', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'note-threads-build-'));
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

test("S1: the schema carries artifact-notes-3's fields, each with its writer", () => {
  const T = SCHEMA.$defs.types;
  const fields = [
    ['thread.notes', T.thread.properties.notes, ['owner']],
    ['thread.accepted', T.thread.properties.accepted, ['owner']],
    ['thread.handed.pins', T.thread.properties.handed.properties.pins, ['owner']],
    ['thread.unready.pin', T.thread.properties.unready.properties.pin, ['supervisor']],
    ['turn.on', T.turn.properties.on, ['owner']],
    ['turn.frame', T.turn.properties.frame, ['owner']],
    ['message.pin', T.message.properties.pin, ['supervisor', 'planner', 'ticket', 'responder']],
  ];
  for (const [name, p, who] of fields) {
    assert.ok(p, `${name} is in the schema`);
    assert.match(p.description, /^artifact-notes-3\. /, `${name}'s description starts 'artifact-notes-3.'`);
    assert.deepEqual(p['x-authority'], who, `${name} is written by ${who.join(', ')}`);
  }
  assert.equal(T.thread.properties.notes.const, true);
  for (const p of [T.thread.properties.unready.properties.pin, T.turn.properties.on, T.message.properties.pin, T.thread.properties.accepted.properties.pin, T.thread.properties.handed.properties.pins.items]) assert.deepEqual([p.type, p.minimum], ['integer', 1]);
  const pins = T.thread.properties.handed.properties.pins;
  assert.deepEqual([pins.type, pins.minItems, pins.maxItems, pins.uniqueItems], ['array', 1, 500, true]);
  assert.deepEqual(T.thread.properties.accepted.required, ['pin', 'at']);
  const shape = ({ description, 'x-tip': tip, 'x-authority': who, ...s }) => s;
  assert.deepEqual(shape(T.turn.properties.frame), shape(T.thread.properties.frame), "a turn's frame has a thread's frame's shape");
  assert.ok(T.thread['x-set-only'].includes('accepted') && !T.thread['x-set-only'].includes('notes'), 'accepted is set later; notes is on the new line');
  const set = SCHEMA['x-authority'].set.thread;
  assert.ok(set.owner.includes('accepted'), 'the owner sets accepted');
  for (const [cls, keys] of Object.entries(set)) { if (cls !== 'owner') assert.ok(!keys.includes('accepted'), `${cls} does not set accepted`); assert.ok(!keys.includes('notes'), `${cls} does not set notes`); }
  assert.match(T.thread.description, /artifact-notes-3/);
});

test('S2: log-check accepts every case, setting none of it aside', fresh(() => {
  for (const f of CASES) withCases([f], () => {
    const r = F.run(F.old, ['log-check']);
    const said = `${r.out}\n${r.err}`;
    assert.equal(r.status, 0, `${f}: ${said}`);
    assert.doesNotMatch(said, /newer kit|ignored:/i, `${f}: ${said}`);
  });
}));

test("S3: log-check refuses a notes field from the wrong writer, a turn with both spot and on, and a spot or pin its thread lacks", fresh(() => {
  const T = expected('n01-three-pins').thread;
  const artifact = { kind: 'artifact', slug: 'pricing-mock', at: 'main', path: 'index.html', anchor: { selector: '#x', text: 'X' } };
  const spot = { ...artifact, anchor: { selector: '#y', text: 'Y' } };
  const frame = { w: 1400, h: 860, hash: '' };
  withCases(['n01-three-pins'], () => {
    for (const [why, by, line] of [
      [/notes is on the owner's own thread only/, 'supervisor', { type: 'thread', title: 'Notes', subject: artifact, notes: true }],
      [/on is on the owner's own turn only/, 'supervisor', { type: 'turn', thread: T, text: 'On pin 1.', on: 1 }],
      [/frame on a turn is on the owner's own turn only/, 'supervisor', { type: 'turn', thread: T, text: 'Framed.', frame }],
      [/supervisor may not set thread\.handed/, 'supervisor', { id: T, type: 'thread', op: 'set', handed: { to: 'responder', at: '2026-12-11T11:00:00.000Z', pins: [1] } }],
      [/supervisor may not set thread\.accepted/, 'supervisor', { id: T, type: 'thread', op: 'set', accepted: { pin: 1, at: '2026-12-11T11:00:00.000Z' } }],
      [/owner may not set thread\.notes/, 'owner', { id: T, type: 'thread', op: 'set', notes: true }],
      [/thread\.accepted is set later, not at creation/, 'owner', { type: 'thread', title: 'Notes', subject: artifact, notes: true, accepted: { pin: 1, at: '2026-12-11T11:00:00.000Z' } }],
      [/a turn carries spot or on, never both/, 'owner', { type: 'turn', thread: T, text: 'Both.', spot, on: 1 }],
      [/turn\.frame goes with turn\.spot/, 'owner', { type: 'turn', thread: T, text: 'Framed.', frame }],
      [/turn\.frame\.hash is one line of at most 200 bytes/, 'owner', { type: 'turn', thread: T, text: 'Spot 4.', spot, frame: { ...frame, hash: '#a\nb' } }],
      [/turn\.frame\.hash is one line of at most 200 bytes/, 'owner', { type: 'turn', thread: T, text: 'Spot 4.', spot, frame: { ...frame, hash: `#${'a'.repeat(200)}` } }],
      [/thread\.accepted\.at is an ISO timestamp/, 'owner', { id: T, type: 'thread', op: 'set', accepted: { pin: 1, at: 'yesterday' } }],
      [/turn\.on names spot 4, and thread t-\S+ has 3 spots/, 'owner', { type: 'turn', thread: T, text: 'On 4.', on: 4 }],
      [/thread\.unready\.pin names pin 4, and thread t-\S+ has 3 pins/, 'supervisor', { id: T, type: 'thread', op: 'set', ready: null, unready: { at: '2026-12-11T11:00:00.000Z', reason: 'The mark is not on the page.', pin: 4 } }],
      [/thread\.handed\.pins names pin 4, and thread t-\S+ has 3 pins/, 'owner', { id: T, type: 'thread', op: 'set', handed: { to: 'responder', at: '2026-12-11T11:00:00.000Z', pins: [2, 4] } }],
      [/thread\.accepted\.pin names pin 4, and thread t-\S+ has 3 pins/, 'owner', { id: T, type: 'thread', op: 'set', accepted: { pin: 4, at: '2026-12-11T11:00:00.000Z' } }],
      [/message\.pin names pin 4, and thread t-\S+ has 3 pins/, 'supervisor', { id: 'm-20261211-110000000-supervisor', type: 'message', to: 'owner', kind: 'addressed', thread: T, pin: 4, text: 'Spot 4 fixed.' }],
      [/pin is on an addressed message/, 'supervisor', { id: 'm-20261211-110000000-supervisor', type: 'message', to: 'owner', kind: 'info', thread: T, pin: 1, text: 'About pin 1.', re: null }],
      [/thread\.notes is on a thread about an artifact page's element/, 'owner', { type: 'thread', title: 'Notes', subject: { kind: 'item', ref: 'goal:g-1' }, notes: true }],
      [/thread\.notes is on a thread about an artifact page's element/, 'owner', { type: 'thread', title: 'Notes', subject: { ...artifact, anchor: { node: 'n1' } }, notes: true }],
    ]) {
      const r = F.checkWith([by, line]);
      assert.equal(r.status, 1, `${why}: ${r.said}`);
      assert.match(r.said, why);
    }
    // and each of those shapes, from the right writer naming a pin the thread has, is accepted
    for (const [by, line] of [
      ['owner', { type: 'turn', thread: T, text: 'On 3.', on: 3 }],
      ['owner', { type: 'turn', thread: T, text: 'Spot 4.', spot, frame }],
      ['owner', { id: T, type: 'thread', op: 'set', handed: { to: 'responder', at: '2026-12-11T11:00:00.000Z', pins: [1, 3] } }],
      ['supervisor', { id: T, type: 'thread', op: 'set', ready: null, unready: { at: '2026-12-11T11:00:00.000Z', reason: 'The mark is not on the page.', pin: 3 } }],
      ['owner', { type: 'turn', thread: T, text: 'Spot 4, at 200 bytes.', spot, frame: { ...frame, hash: `#${'a'.repeat(199)}` } }],
      // a thread the log lacks: left to the views, which ignore the line
      ['supervisor', { id: 'm-20261211-110000000-supervisor', type: 'message', to: 'owner', kind: 'addressed', thread: 't-20261211-090000000-owner', pin: 5, text: 'Spot 5 fixed.' }],
    ]) { const r = F.checkWith([by, line]); assert.equal(r.status, 0, `${JSON.stringify(line)}: ${r.said}`); }
  });
  // a thread that isn't a notes thread has no pins (a legacy note's own number is kit-938's pin, never these)
  withCases(['n15-legacy-beside'], () => {
    const L = expected('n15-legacy-beside').legacy[0].thread;
    for (const [why, by, line] of [
      [/message\.pin names pin 1, and thread t-\S+ has 0 pins/, 'supervisor', { id: 'm-20261211-110000000-supervisor', type: 'message', to: 'owner', kind: 'addressed', thread: L, pin: 1, text: 'Spot 9 fixed.' }],
      [/thread\.handed\.pins names pin 1, and thread t-\S+ has 0 pins/, 'owner', { id: L, type: 'thread', op: 'set', handed: { to: 'responder', at: '2026-12-11T11:00:00.000Z', pins: [1] } }],
    ]) {
      const r = F.checkWith([by, line]);
      assert.equal(r.status, 1, `${why}: ${r.said}`);
      assert.match(r.said, why);
    }
    // its spots are still spots: an owner's on naming its subject's spot is accepted
    const r = F.checkWith(['owner', { type: 'turn', thread: L, text: 'Not yet.', on: 1 }]);
    assert.equal(r.status, 0, r.said);
  });
  // counted as the thread stood at the line's own time: an on: 3 written between spot 2's turn and spot 3's
  withCases(['n01-three-pins'], () => {
    fs.appendFileSync(path.join(F.logDir, 'owner-2026-12.jsonl'), early(T));
    const r = F.run(F.old, ['log-check']);
    assert.equal(r.status, 1, `${r.out}\n${r.err}`);
    assert.match(`${r.out}\n${r.err}`, /turn\.on names spot 3, and thread t-\S+ has 2 spots/);
  });
}));

// an owner's on: 3 on n01's thread, dated after spot 2's turn (10:02:01) and before spot 3's (10:03:01)
const early = (T) => `${JSON.stringify({ v: 1, id: 'u-20261211-100230000-owner', type: 'turn', op: 'new', thread: T, text: 'Before spot 3.', on: 3, at: '2026-12-11T10:02:30.000Z', by: 'owner', channel: 'cli' })}\n`;

// a case's notes thread as the views give it, against its expected.json
const sameView = (f, v) => {
  const e = expected(f);
  assert.ok(v, `${f}: ${e.thread} is listed`);
  assert.equal(v.notes, true, `${f}: a notes thread`);
  assert.deepEqual({ waiting: v.waiting, with: v.with ?? null, handed: v.handed, pickup: v.pickup }, e.view, `${f}: ${e.about}`);
  assert.deepEqual(v.pins.map((p) => ({ n: p.n, state: p.state, handed: p.handed, addressed: p.addressed && { by: p.addressed.by, at: p.addressed.at }, unready: p.unready?.at ?? null })), e.pins, `${f}: its pins (${e.about})`);
  for (const k of ['addressed', 'check', 'shot', 'ready', 'round']) assert.equal(v[k], null, `${f}: the thread's own ${k} is null`);
};

test("V1: each case's notes thread, its pins and any legacy note beside it, by thread list", fresh(() => {
  // every case at once: their ids are their own, and each notes thread reads by its own lines
  withCases(CASES.filter((f) => f !== 'n16-gathering'), () => {
    const vs = views();
    for (const f of CASES.filter((x) => x !== 'n16-gathering')) {
      sameView(f, vs.find((x) => x.id === expected(f).thread));
      for (const l of expected(f).legacy) {
        const v = vs.find((x) => x.id === l.thread);
        assert.deepEqual([v.round, v.pin, v.notes, v.pins], [l.round, l.pin, undefined, undefined], `${f}: the legacy note keeps kit-938's round and pin`);
      }
    }
  });
}));

test('V2: a pin carries its turn, spot, frame, words and mark; a turn carries the pin it answers', fresh(() => {
  const read = (f) => withCases([f], () => JSON.parse(F.owner(['thread', 'show', expected(f).thread, '--json'])));
  const v = read('n04-pin-two-marked');
  sameView('n04-pin-two-marked', v);
  const owner = v.turns.filter((u) => u.by === 'owner');
  assert.deepEqual(v.pins.map((p) => p.turn), owner.map((u) => u.id), 'pin n is brought by the owner\'s n-th turn');
  assert.deepEqual(v.pins.map((p) => p.said), owner.map((u) => u.text));
  assert.deepEqual(v.pins[0].spot, v.subject, 'pin 1 is the subject');
  assert.deepEqual(v.pins.slice(1).map((p) => p.spot), owner.slice(1).map((u) => u.spot), 'pins 2 and 3 are their turns\' spots');
  assert.deepEqual(v.pins.map((p) => p.frame), [v.frame, { w: 390, h: 844, hash: '#annual' }, { w: 390, h: 844, hash: '#annual' }], "each pin's frame: the thread's, then its turn's");
  assert.deepEqual(v.pins.map((p) => p.check), [null, 'addressed', null]);
  assert.deepEqual(v.pins[1].addressed, { by: 'responder', at: v.pins[1].addressed.at, note: 'Spot 2 fixed: the button is green now.', sha: '3f7c2a9e1b0d4c5f6a7b8c9d0e1f2a3b4c5d6e7f', draft: 'chore-artifact-pricing-mock' });
  assert.deepEqual(v.pins.map((p) => p.source), [null, PIN2_SOURCE, null], "a pin to check says where its mark shows now; the others none");
  const on = read('n05-on-two').turns.filter((u) => 'on' in u);
  assert.deepEqual(on.map((u) => [u.by, u.on, u.text]), [['owner', 2, 'Not yet: make it green too.']], 'the reply turn names the pin it answers');
  const ahead = withCases(['n01-three-pins'], () => { fs.appendFileSync(path.join(F.logDir, 'owner-2026-12.jsonl'), early(expected('n01-three-pins').thread)); return JSON.parse(F.owner(['thread', 'show', expected('n01-three-pins').thread, '--json'])); });
  assert.deepEqual(ahead.turns.filter((u) => u.text === 'Before spot 3.').map((u) => u.on), [undefined], 'an on naming a spot the thread did not have yet at that turn is not shown');
  const unready = read('n07-unready-pin-three').pins[2].unready;
  assert.deepEqual(unready, { at: expected('n07-unready-pin-three').pins[2].unready, reason: 'The mark no longer matches the page.' });
}));

test('V3: a notes thread\'s view holds nothing that reads a clock: its keys are the contract\'s, and two reads are equal', fresh(async () => {
  withCases(CASES, () => {
    const a = views().filter((v) => v.notes);
    const want = CASES.filter((c) => c !== 'n16-gathering').map((c) => expected(c).thread);
    assert.deepEqual(a.map((v) => v.id).filter((id) => want.includes(id)).sort(), [...want].sort(), 'every case\'s thread reads as a notes thread');
    for (const v of a) {
      assert.deepEqual(Object.keys(v).filter((k) => !['with', 'planner_held', 'answering'].includes(k)).sort(), ['activity_at', 'addressed', 'check', 'created_at', 'first_reply_ms', 'first_subject', 'frame', 'handed', 'id', 'made', 'noshot', 'notes', 'outcome', 'pickup', 'pins', 'questions', 'ready', 'resolved_at', 'round', 'shot', 'source', 'started_by', 'status', 'subject', 'title', 'turns', 'unready', 'waiting'], `${v.id}: the view's keys`);
      for (const p of v.pins) assert.deepEqual(Object.keys(p), PIN_KEYS, `${v.id} pin ${p.n}: its keys`);
    }
    spawnSync('sleep', ['1.1']);
    assert.deepEqual(views().filter((v) => v.notes), a, 'a second read a second later gives the same views');
  });
}));

test('V4: a hand-edited handed line naming no pin the thread has hides no hand-over', fresh(() => {
  // n02 (handed, not picked up), then an owner set line no writer can append (pins [0]), as a hand edit
  // leaves it: the views read it, and it is no pin's hand-over, so n02's thread reads as it did
  withCases(['n02-handed-no-pickup'], () => {
    const T = expected('n02-handed-no-pickup').thread;
    fs.appendFileSync(path.join(F.logDir, 'owner-2026-12.jsonl'), `${JSON.stringify({ v: 1, id: T, type: 'thread', op: 'set', handed: { to: 'plan-pricing', at: '2026-12-11T10:12:02.000Z', pins: [0] }, at: '2026-12-11T10:12:02.000Z', by: 'owner', channel: 'cli' })}\n`);
    sameView('n02-handed-no-pickup', views().find((x) => x.id === T));
  });
}));

test("C1: hello's thread counts count a notes thread once", fresh(() => {
  for (const f of CASES) withCases([f], () => assert.deepEqual(JSON.parse(F.owner(['hello', '--json'])).threads, expected(f).counts, `${f}: ${expected(f).about}`));
}));

test('L1: pickupLate is the reader\'s clock on the view: late 2 minutes after a hand-over not picked up', fresh(() => {
  const { pickupLate } = vm.runInContext(`${fnText('pickupLate')};({ pickupLate })`, vm.createContext({}));
  withCases(['n02-handed-no-pickup', 'n03-picked-up', 'n12-handed-to-the-supervisor', 'n15-legacy-beside'], () => {
    const vs = views();
    const v = (f) => vs.find((x) => x.id === expected(f).thread);
    const handed = Date.parse(v('n02-handed-no-pickup').handed.at);
    assert.equal(pickupLate(v('n02-handed-no-pickup'), handed + 1 * MIN), false, '1 minute on: not late');
    assert.equal(pickupLate(v('n02-handed-no-pickup'), handed + 2 * MIN), true, '2 minutes on: late');
    assert.equal(pickupLate(v('n12-handed-to-the-supervisor'), Date.parse(v('n12-handed-to-the-supervisor').handed.at) + 2 * MIN), true, 'handed to the supervisor, 2 minutes on: late');
    assert.equal(pickupLate(v('n03-picked-up'), handed + 10 * MIN), false, 'picked up: never late');
    const legacy = vs.find((x) => x.id === expected('n15-legacy-beside').legacy[0].thread);
    assert.ok(legacy.handed, 'the legacy note is handed');
    assert.equal(pickupLate(legacy, Date.parse(legacy.handed.at) + 10 * MIN), false, 'a legacy note is never late here');
  });
}));

test("G1: gatheringThread is the newest open notes thread of the version never handed over", fresh(() => {
  const ctx = vm.createContext({ threadViews: () => assert.fail('views are given'), threadLog: () => assert.fail('views are given'), noteDraftsLive: () => assert.fail('live is given') });
  const { gatheringThread } = vm.runInContext(`${constText('WT_NAME')}${fnText('noteVersion')}${fnText('gatheringThread')};({ gatheringThread })`, ctx);
  const e = expected('n16-gathering');
  withCases(['n16-gathering'], () => {
    const vs = views();
    const live = (n) => n === 'plan-pricing';
    for (const g of e.gathering) assert.equal(gatheringThread(g.slug, g.version, vs, live)?.id ?? null, g.thread, `${g.slug} at ${g.version}`);
  });
}));

test('A1: /api/threads carries notes, pins and pickup', fresh(async () => {
  place(['n04-pin-two-marked', 'n14-handed-to-a-planner-one-open']);
  const started = await dashboardOnFreePort(F.old, F.env({}));
  try {
    const r = await fetch(`http://127.0.0.1:${started.port}/api/threads`);
    assert.equal(r.status, 200);
    const threads = (await r.json()).threads;
    for (const f of ['n04-pin-two-marked', 'n14-handed-to-a-planner-one-open']) sameView(f, threads.find((x) => x.id === expected(f).thread));
  } finally { await started.dash.stop(); }
}));

test("D1: supervisor.md states the notes thread, the gathering thread, the pins' states, the pickup, the counts, the release rule and the actions", () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(KIT, 'process', 'supervisor.md'), 'utf8');
  const sec = doc.split('### Artifact notes')[1].split(/^## /m)[0];
  for (const s of ['log.schema.json@artifact-notes-3', '**Notes threads.**', '`notes: true`', 'gathering thread', '`gatheringThread(slug, version)`', 'The pin number is the spot number', '`on: n`', 'never together with `spot`', '`handed: {to, at, pins}`', 'the newest `handed` line that lists it', "A pin's live mark", '`accepted: {pin, at}`', 'resolves nothing', 'resolved; to check; with <session>; open', 'A reopen counts as a last word', '`pickup`', '`pickupLate(view, now)`', '2 or more minutes', 'count a notes thread once', 'kit-1507 is in a kit release before kit-1508 or kit-1509 merges', 'canvas', '`thread-new`', '`thread-say`', '`thread-accept-addressed`', '`artifact-handoff`', "typing: 'started'"])
    assert.ok(sec.includes(s), `the section names ${s}`);
  const labelled = (label) => { const m = new RegExp(`^\`\`\`json ${label}\\n([\\s\\S]*?)^\`\`\`$`, 'm').exec(sec); assert.ok(m, `a block labelled ${label}`); return JSON.parse(m[1]); };
  const view = labelled('notes-view');
  assert.ok(view, "a block gives a notes thread's view");
  for (const p of view.pins) assert.deepEqual(Object.keys(p), PIN_KEYS, "the doc's pin has the view's keys");
  assert.deepEqual(labelled('notes-actions'), ACTIONS, "the doc's actions block is the fixture's actions.json");
});

test("X1: log-sync and check-pr never refuse a pin for a thread line another file holds back", () => {
  // the owner's file stays behind (an invalid line in it) with the turn that brought spot 3, while the
  // responder's mark on pin 3 lands: the log PR's check reads only the landed log, which has 2 spots
  const X = fleetFixture('note-threads-sync');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  try {
    const t0 = Date.now() - 10 * MIN;
    const at = (s) => new Date(t0 + s * 1000).toISOString();
    const id = (p, s, by) => `${p}-${at(s).slice(0, 10).replace(/-/g, '')}-${at(s).slice(11, 23).replace(/[:.]/g, '')}-${by}`;
    const live = path.join(X.old, 'docs/devteam/run/log');
    const owner = path.join(live, `owner-${at(0).slice(0, 7)}.jsonl`);
    fs.mkdirSync(live, { recursive: true });
    const put = (file, o) => fs.appendFileSync(file, `${JSON.stringify({ v: 1, ...o })}\n`);
    const T = id('t', 0, 'owner');
    const spot = (k) => ({ kind: 'artifact', slug: 'pricing-mock', at: 'main', path: 'index.html', anchor: { selector: `#spot-${k}`, text: `Spot ${k}` } });
    const mine = (s, o) => put(owner, { op: 'new', ...o, at: at(s), by: 'owner', channel: 'cli' });
    mine(0, { id: T, type: 'thread', title: 'Notes on pricing-mock', subject: spot(1), notes: true });
    mine(0, { id: id('u', 0, 'owner'), type: 'turn', thread: T, text: 'Spot 1.' });
    mine(60, { id: id('u', 60, 'owner'), type: 'turn', thread: T, text: 'Spot 2.', spot: spot(2) });
    const first = X.run(X.old, ['log-sync'], SUP);
    assert.equal(first.status, 0, first.err || first.out);
    mine(120, { id: id('u', 120, 'owner'), type: 'turn', thread: T, text: 'Spot 3.', spot: spot(3) });
    mine(130, { id: id('u', 130, 'owner'), type: 'turn', thread: T, text: 'Both.', spot: spot(4), on: 1 });
    put(path.join(live, 'responder.jsonl'), { id: id('m', 180, 'responder'), type: 'message', op: 'new', to: 'owner', kind: 'addressed', thread: T, pin: 3, text: 'Spot 3 fixed.', sha: '3f7c2a9e1b0d4c5f6a7b8c9d0e1f2a3b4c5d6e7f', draft: 'chore-artifact-pricing-mock', at: at(180), by: 'responder' });
    const sync = X.run(X.old, ['log-sync'], SUP);
    assert.equal(sync.status, 0, sync.err || sync.out);
    assert.match(`${sync.err}\n${sync.out}`, /owner-\S+ not synced: .*a turn carries spot or on, never both/, 'the owner file stays behind');
    assert.doesNotMatch(`${sync.err}\n${sync.out}`, /responder\.jsonl not synced/, "the responder's file lands");
    const landed = (f) => X.g(['show', `chore-log:docs/devteam/project/log/${f}`], X.old);
    assert.match(landed('responder.jsonl'), /"pin":3/);
    assert.doesNotMatch(landed(path.basename(owner)), /Spot 3\./, "spot 3's turn is not on the log branch");
    // the check merge runs on the log PR, as a forge's CI runs it: in a clone at the PR's head, which
    // has the landed log alone (a worktree would still read the box's live log)
    const wt = path.join(X.base, 'ci-clone');
    X.g(['clone', '-q', '--no-local', X.old, wt], X.base);
    X.g(['checkout', '-q', '--detach', X.g(['rev-parse', 'chore-log'], X.old)], wt);
    assert.ok(!fs.existsSync(path.join(wt, 'docs/devteam/run/log')), 'the clone has no live log');
    const body = path.join(X.base, 'body.md');
    fs.writeFileSync(body, '## One-way doors\n\nNone.\n');
    const c = X.run(wt, ['check-pr', '--head-ref', 'chore-log', '--sha', X.g(['rev-parse', 'chore-log'], X.old), '--title', 'chore-log: log', '--body-file', body]);
    assert.equal(c.status, 0, c.err || c.out);
    assert.doesNotMatch(`${c.out}\n${c.err}`, /names pin/);
  } finally { X.done(); }
});
