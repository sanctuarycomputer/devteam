// kit-108: the supervisor starts its own thread about a question or goal (thread new --subject, run as
// the supervisor), with its own cap of 20 open; and a supervisor's or responder's turn nothing asked for
// (no owed owner turn, no open handoff, no --re to its own pending turn) names what it is about, on the
// thread's subject, or is refused. The dashboard labels such a thread as from the supervisor.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1208: supervisor-thread-new.responder: A14, A15, A15b, A16, A20; split from test/supervisor-thread-new.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { threadsFixture } from './lib/kit.mjs';
import { logLines, lineOf, RESPONDER, askQ, supThread } from './lib/kit-1208-supervisor-thread-new.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INCIDENT = path.join(HERE, 'fixtures/supervisor-thread/incident.jsonl');

test('kit-108 A14: the incident\'s shape: a turn right after the supervisor\'s pending turn, with no --re and no refs, is refused (u-20261114-205805044-supervisor)', () => {
  const F = threadsFixture('sup-thread-a14');
  try {
    const rows = cliRead(fs.readFileSync, fs, INCIDENT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    // the thread, the owner's turn and the pending reply, as they were; the fourth is the incident's turn
    rows.slice(0, 3).forEach((r, i) => F.hand(r.by, r.line, 600000 - i * 60000));
    const incident = rows[3].line;
    assert.equal(incident.id, 'u-20261114-205805044-supervisor');
    const said = F.fails(['thread', 'reply', incident.thread, incident.text], F.SUP);
    assert.match(said, /is waiting on you/);
    assert.ok(!logLines(F).some((o) => o.type === 'turn' && o.text === incident.text), 'not written');
    // its follow-up, named, passes
    assert.match(F.sup(['thread', 'reply', incident.thread, 'The planner has started.', '--re', rows[2].line.id]).split('\n')[0], /^u-/);
  } finally { F.done(); }
});

test('kit-108 A15: the responder\'s turns keep the same rules: its --re follow-up passes, its unsolicited turn with no refs is refused', () => {
  const F = threadsFixture('sup-thread-a15');
  try {
    // the thread's first turn goes to the supervisor (no responder runs here), which answers it; the
    // owner's next turn is hand-written routed to the responder (kit-104), so the responder is asked
    const T = F.owner(['thread', 'new', 'What is open?', '--title', 'Open']).split('\n')[0];
    F.sup(['thread', 'reply', T, 'Asking the responder.']);
    F.hand('owner', { type: 'turn', thread: T, text: 'And the tickets?', routed_to: 'responder', delivered: 'typed' }, 0);
    const r1 = F.run(F.old, ['thread', 'reply', T, 'Looking now', '--pending'], RESPONDER);
    assert.equal(r1.status, 0, r1.err);
    const P = r1.out.split('\n')[0];
    // the promise asks for its follow-up, held to the thread's subject as a --re one is (task-3 F1)
    for (const extra of [[], ['--re', P]]) {
      const off = F.run(F.old, ['thread', 'reply', T, 'About the goal.', '--refs', `goal:${F.goal}`, ...extra], RESPONDER);
      assert.notEqual(off.status, 0, `refused: ${extra.join(' ') || 'no --re'}`);
      assert.match(off.err, /off this thread's subject: a follow-up/);
    }
    const r2 = F.run(F.old, ['thread', 'reply', T, 'Two tickets are open.', '--re', P], RESPONDER);
    assert.equal(r2.status, 0, r2.err);
    const r3 = F.run(F.old, ['thread', 'reply', T, 'Something else.'], RESPONDER);
    assert.notEqual(r3.status, 0);
    assert.match(r3.err, /is waiting on you/);
    // a follow-up its promise asked for, sent without --re, is written as one: shown, and never followed up twice (task-3-2 F2-1)
    F.hand('owner', { type: 'turn', thread: T, text: 'And the PRs?', routed_to: 'responder', delivered: 'typed' }, 0);
    const p2 = F.run(F.old, ['thread', 'reply', T, 'Looking again', '--pending'], RESPONDER);
    assert.equal(p2.status, 0, p2.err);
    const P2 = p2.out.split('\n')[0];
    const d2 = F.run(F.old, ['thread', 'reply', T, 'One PR is open.'], RESPONDER);
    assert.equal(d2.status, 0, d2.err);
    const D2 = d2.out.split('\n')[0];
    assert.equal(lineOf(F, D2).re, P2, 'the implied --re is kept on the turn');
    assert.match(F.sup(['thread', 'show', T]), new RegExp(`\\(${D2}\\) \\(following up ${P2}\\)`));
    const again = F.run(F.old, ['thread', 'reply', T, 'Two now.', '--re', P2], RESPONDER);
    assert.notEqual(again.status, 0, 'a second follow-up of the same turn');
    assert.match(again.err, /already followed up/);
    // --re names the writer's own pending turn: neither follows up the other's promise (final-1 F2)
    const T3 = F.owner(['thread', 'new', 'Whose turn?', '--title', 'Whose']).split('\n')[0];
    F.sup(['thread', 'reply', T3, 'Asking the responder.']);
    F.hand('owner', { type: 'turn', thread: T3, text: 'And the builds?', routed_to: 'responder', delivered: 'typed' }, 0);
    const rp = F.run(F.old, ['thread', 'reply', T3, 'Checking the builds', '--pending'], RESPONDER);
    assert.equal(rp.status, 0, rp.err);
    const RP = rp.out.split('\n')[0];
    assert.match(F.fails(['thread', 'reply', T3, 'Builds are green.', '--re', RP], F.SUP), new RegExp(`--re ${RP}: not your pending turn in this thread`));
    F.owner(['thread', 'say', T3, 'And the deploy?']);
    const SP = F.sup(['thread', 'reply', T3, 'Looking at the deploy', '--pending']).split('\n')[0];
    const cross = F.run(F.old, ['thread', 'reply', T3, 'Deploy is done.', '--anyway', '--re', SP], RESPONDER);
    assert.notEqual(cross.status, 0, 'the responder follows up the supervisor\'s pending turn');
    assert.match(cross.err, new RegExp(`--re ${SP}: not your pending turn in this thread`));
    assert.match(F.sup(['thread', 'reply', T3, 'Deploy is done.', '--re', SP]).split('\n')[0], /^u-/, 'the supervisor follows up its own');
  } finally { F.done(); }
});

test('kit-108 A15b: the responder\'s open promise asks for the supervisor\'s turn: its take-over is written and says so, and the next one is refused', () => {
  const F = threadsFixture('sup-thread-a15b');
  try {
    // ruling a-20261123-141139876: kit-104's open promise (pendingOpen) is the supervisor's to take over
    const T = F.owner(['thread', 'new', 'What is open?', '--title', 'Open']).split('\n')[0];
    F.sup(['thread', 'reply', T, 'Asking the responder.']);
    F.hand('owner', { type: 'turn', thread: T, text: 'And the tickets?', routed_to: 'responder', delivered: 'typed' }, 0);
    const r1 = F.run(F.old, ['thread', 'reply', T, 'Looking now', '--pending'], RESPONDER);
    assert.equal(r1.status, 0, r1.err);
    const P = r1.out.split('\n')[0];
    const SUPER = { DEVTEAM_ROLE: 'supervisor' };
    const s1 = F.run(F.old, ['thread', 'reply', T, 'I have it from here.'], SUPER);
    assert.equal(s1.status, 0, `the take-over is asked for: ${s1.err}`);
    assert.match(s1.err, new RegExp(`^taking over ${P}`, 'm'), s1.err);
    const s2 = F.run(F.old, ['thread', 'reply', T, 'And one more thing.'], SUPER);
    assert.notEqual(s2.status, 0, 'the promise is settled: nothing asks for a second');
    assert.match(s2.err, /is waiting on you/);
  } finally { F.done(); }
});

test('kit-108 A16: supervisor.md says how to start a thread, follow up a pending reply, and propose resolving its own (§6), and the responder\'s follow-up (§13)', () => {
  const md = cliRead(fs.readFileSync, fs, path.join(HERE, '../docs/devteam/process/supervisor.md'), 'utf8');
  const section = (h) => { const i = md.indexOf(h); assert.ok(i >= 0, h); const j = md.indexOf('\n## ', i + 1); return md.slice(i, j < 0 ? undefined : j); };
  const s6 = section('## 6. Questions to the owner');
  assert.match(s6, /belongs to no open thread[^\n]*`DEVTEAM_ROLE=supervisor devteam\.mjs thread new --subject/);
  assert.match(s6, /never post it into an unrelated thread/i);
  assert.match(s6, /`--pending`[^\n]*`--re <that turn>`/);
  // and Reply first's own example follows the rule (task-5 F1)
  assert.match(s6, /\*\*Reply first\.\*\*[^\n]*"On it: opening a ticket" --pending`[^\n]*"Done: …" --re <u-id>/);
  assert.match(s6, /propose resolving[^\n]*own thread/i);
  const s13 = section('## 13. The responder');
  assert.match(s13, /follow-up[^\n]*`--re <that turn>`/);
  // the responder's own prompt says it too
  const F = threadsFixture('sup-thread-a16');
  try { assert.match(F.owner(['prompt', 'responder']), /reply again when it is done, with --re </); } finally { F.done(); }
});

test('kit-108 A20: owner-thread provenance needs the owner\'s thread: the supervisor\'s own is refused as the owner\'s words, the owner\'s is accepted', () => {
  const F = threadsFixture('sup-thread-a20');
  try {
    const Q = askQ(F, 'Keep daily sales totals?');
    const S = supThread(F, Q, 'I decided we keep them.');
    const obs = (ref) => ['observe', '--subject', 'sales', '--kind', 'note', '--detail', 'keep the totals', '--source', 'owner-thread', '--ref', ref];
    assert.match(F.fails(obs(S), F.SUP), /observe --source owner-thread needs --ref <id> naming where the owner said it/);
    const O = F.owner(['thread', 'new', 'Keep the totals', '--title', 'Totals']).split('\n')[0];
    assert.match(F.sup(obs(O)), /^o-/);
    // the supervisor's thread with the owner's turn in it: the turn is where they said it
    const u = F.owner(['thread', 'say', S, 'Yes, keep them']).split('\n')[0];
    assert.match(F.sup(obs(u)), /^o-/);
  } finally { F.done(); }
});
