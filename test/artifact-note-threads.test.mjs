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

// the fixture's end stops its own tmux server with the parent's environment: never inside another's
if (process.env.TMUX) throw new Error('run with TMUX unset (env -u TMUX)');

const FAKE = path.join(testDir, 'fixtures', 'artifact-note-threads');
const CASES = JSON.parse(fs.readFileSync(path.join(FAKE, 'cases.json'), 'utf8')).cases;
const ACTIONS = JSON.parse(fs.readFileSync(path.join(FAKE, 'actions.json'), 'utf8'));
const KIT = path.join(testDir, '..', 'docs', 'devteam');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(KIT, 'schema', 'log.schema.json'), 'utf8'));
const SRC = fs.readFileSync(path.join(KIT, 'scripts', 'devteam.mjs'), 'utf8');
const expected = (f) => JSON.parse(fs.readFileSync(path.join(FAKE, f, 'expected.json'), 'utf8'));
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
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else m.set(path.relative(root, p), fs.readFileSync(p, 'utf8')); } };
  walk(root);
  return m;
};
const place = (folders) => { for (const f of folders) for (const n of fs.readdirSync(path.join(FAKE, f, 'log'))) fs.appendFileSync(path.join(F.logDir, n), fs.readFileSync(path.join(FAKE, f, 'log', n))); };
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

test("D1: supervisor.md states the notes thread, the gathering thread, the pins' states, the pickup, the counts, the release rule and the actions", () => {
  const doc = fs.readFileSync(path.join(KIT, 'process', 'supervisor.md'), 'utf8');
  const sec = doc.split('### Artifact notes')[1].split(/^## /m)[0];
  for (const s of ['log.schema.json@artifact-notes-3', '**Notes threads.**', '`notes: true`', 'gathering thread', '`gatheringThread(slug, version)`', 'The pin number is the spot number', '`on: n`', 'never together with `spot`', '`handed: {to, at, pins}`', 'the newest `handed` line that lists it', "A pin's live mark", '`accepted: {pin, at}`', 'resolves nothing', 'resolved; to check; with <session>; open', 'A reopen counts as a last word', '`pickup`', '`pickupLate(view, now)`', '2 or more minutes', 'count a notes thread once', 'kit-1507 is in a kit release before kit-1508 or kit-1509 merges', 'canvas', '`thread-new`', '`thread-say`', '`thread-accept-addressed`', '`artifact-handoff`', "typing: 'started'"])
    assert.ok(sec.includes(s), `the section names ${s}`);
  const labelled = (label) => { const m = new RegExp(`^\`\`\`json ${label}\\n([\\s\\S]*?)^\`\`\`$`, 'm').exec(sec); assert.ok(m, `a block labelled ${label}`); return JSON.parse(m[1]); };
  const view = labelled('notes-view');
  assert.ok(view, "a block gives a notes thread's view");
  for (const p of view.pins) assert.deepEqual(Object.keys(p), PIN_KEYS, "the doc's pin has the view's keys");
  assert.deepEqual(labelled('notes-actions'), ACTIONS, "the doc's actions block is the fixture's actions.json");
});
