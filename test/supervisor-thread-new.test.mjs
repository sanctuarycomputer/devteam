// kit-108: the supervisor starts its own thread about a question or goal (thread new --subject, run as
// the supervisor), with its own cap of 20 open; and a supervisor's or responder's turn nothing asked for
// (no owed owner turn, no open handoff, no --re to its own pending turn) names what it is about, on the
// thread's subject, or is refused. The dashboard labels such a thread as from the supervisor.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1208: supervisor-thread-new: A1, A2, A3, A3b, A4; split from test/supervisor-thread-new.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, until } from './lib/kit.mjs';
import { T_ID, logLines, lineOf, subjectOf, view, askQ, supThread, RESPONDER, WORKER, PLANNER } from './lib/kit-1208-supervisor-thread-new.mjs';

test('kit-108 A1: the supervisor starts a thread about a question: a thread line and a first turn by supervisor, its subject as the ref, nothing typed, the id printed', () => {
  const F = threadsFixture('sup-thread-a1');
  try {
    const Q = askQ(F, 'Keep daily sales totals?');
    const pane = F.standIn();
    const out = F.sup(['thread', 'new', '--subject', subjectOf(`question:${Q}`), '--title', 't', '--', 'I recorded your answer on sales.'], { DEVTEAM_SUPERVISOR: pane.target });
    const T = out.split('\n')[0];
    assert.match(T, T_ID, `the id first: ${out}`);
    const th = lineOf(F, T);
    assert.equal(th.type, 'thread');
    assert.equal(th.by, 'supervisor');
    assert.deepEqual(th.subject, { kind: 'item', ref: `question:${Q}` });
    const turns = logLines(F).filter((o) => o.type === 'turn' && o.thread === T);
    assert.equal(turns.length, 1, 'one first turn');
    assert.equal(turns[0].by, 'supervisor');
    assert.deepEqual(turns[0].refs, [`question:${Q}`], 'the subject as its ref');
    assert.equal(pane.typed(), '', 'nothing typed into any pane');
    const v = view(F, T);
    assert.equal(v.started_by, 'supervisor');
    assert.equal(v.waiting, 'owner');
    const show = F.owner(['thread', 'show', T]);
    assert.match(show, /The supervisor started this thread about/);
    assert.doesNotMatch(show, /what the owner pointed at/);
    // an owner's thread is still the owner's
    const O = F.owner(['thread', 'new', 'Hello', '--title', 'Mine']).split('\n')[0];
    assert.equal(view(F, O).started_by, 'owner');
    assert.match(F.owner(['thread', 'show', O]), /what the owner pointed at/);
  } finally { F.done(); }
});

test('kit-108 A2: the supervisor\'s thread new refuses with no subject, a subject that is not a question or goal item, or one not in the log', () => {
  const F = threadsFixture('sup-thread-a2');
  try {
    const go = (subject) => F.fails(['thread', 'new', ...(subject === undefined ? [] : ['--subject', subject]), '--title', 't', '--', 'words'], F.SUP);
    assert.match(go(undefined), /needs --subject/);
    assert.match(go(JSON.stringify({ kind: 'page', view: '#goals', at: { x: 0.5, y: 0.5 } })), /about a question or a goal/);
    assert.match(go(subjectOf('ticket:demo-01-x')), /about a question or a goal/);
    assert.match(go(subjectOf('question:q-20260101-000000000-supervisor')), /no question q-20260101-000000000-supervisor/);
    assert.match(go(subjectOf('goal:g-20260101-000000000-supervisor')), /no goal g-20260101-000000000-supervisor/);
    assert.match(F.fails(['thread', 'new', '--subject', subjectOf(`goal:${F.goal}`), '--title', 't', '--files', '[]', '--', 'words'], F.SUP), /--files go with the owner's own turn/);
    assert.equal(logLines(F).filter((o) => o.type === 'thread').length, 0, 'no thread written');
    // the owner's new and reopen take no --re or --off-subject
    assert.match(F.fails(['thread', 'new', 'Mine', '--off-subject', 'x']), /--re goes with a reply/);
    assert.match(F.fails(['thread', 'new', 'Mine', '--re', 'u-20260101-000000000-supervisor']), /--re goes with a reply/);
    const R = F.owner(['thread', 'new', 'Resolved one', '--title', 'R']).split('\n')[0];
    F.owner(['thread', 'resolve', R]);
    assert.match(F.fails(['thread', 'reopen', R, '--re', 'u-20260101-000000000-supervisor']), /--re goes with a reply/);
    assert.match(F.fails(['thread', 'reopen', R, '--off-subject', 'x']), /--re goes with a reply/);
    // a goal that exists is a subject too
    assert.match(F.sup(['thread', 'new', '--subject', subjectOf(`goal:${F.goal}`), '--title', 'g', '--', 'About the goal.']).split('\n')[0], T_ID);
  } finally { F.done(); }
});

test('kit-108 A3: 20 open supervisor-started threads cap its thread new, naming the oldest; the owner\'s count ignores them; the owner reopens one past the cap', () => {
  const F = threadsFixture('sup-thread-a3');
  try {
    const Q = askQ(F, 'Which region?');
    // 20 open threads the supervisor started, hand-written oldest first; the first, reopened below, alone on its subject (kit-336)
    const ids = [];
    for (let i = 0; i < 20; i++) {
      const t = F.hand('supervisor', { type: 'thread', title: `mine ${i}`, subject: { kind: 'item', ref: i ? `question:${Q}` : `goal:${F.goal}` } }, 3600000 - i * 1000);
      F.hand('supervisor', { type: 'turn', thread: t, text: `note ${i}`, refs: [`question:${Q}`] }, 3600000 - i * 1000 - 1);
      ids.push(t);
    }
    const Q2 = askQ(F, 'Which currency?');
    const said = F.fails(['thread', 'new', '--subject', subjectOf(`question:${Q2}`), '--title', 't', '--', 'words'], F.SUP);
    assert.match(said, /20 threads you started are open/);
    assert.ok(said.includes(ids[0]), `names the oldest: ${said}`);
    // the owner's thread new is not crowded
    const O = F.owner(['thread', 'new', 'Mine', '--title', 'Mine']).split('\n')[0];
    assert.match(O, /^t-.*-owner$/);
    // the owner resolves one of the supervisor's, the supervisor starts one (19 + 1), then the owner reopens the first past the cap
    F.owner(['thread', 'resolve', ids[0]]);
    supThread(F, Q2);
    assert.match(F.owner(['thread', 'reopen', ids[0], 'Back to this']), /reopened/);
    assert.equal(view(F, ids[0]).status, 'open');
  } finally { F.done(); }
});

test('kit-108 A3c: a thread new that passed the cap, then waited while another took the last place, is refused as it writes', async () => {
  const F = threadsFixture('sup-thread-a3c');
  let child;
  try {
    const Q = askQ(F, 'Which region?');
    for (let i = 0; i < 19; i++) F.hand('supervisor', { type: 'thread', title: `mine ${i}`, subject: { kind: 'item', ref: `goal:${F.goal}` } }, 3600000 - i * 1000);
    // the lock every thread's first line is written under, held here; the hook says when the command asks for it
    const lock = path.join(path.dirname(F.logDir), 'thread-subject.lock');
    const asked = path.join(F.base, 'asked');
    const hook = path.join(F.base, 'hook.mjs');
    fs.writeFileSync(hook, `import fs from 'node:fs';\nconst mkdir = fs.mkdirSync;\nfs.mkdirSync = (p, ...a) => { if (String(p).endsWith('thread-subject.lock')) fs.writeFileSync(${JSON.stringify(asked)}, ''); return mkdir(p, ...a); };\n`);
    fs.mkdirSync(lock);
    child = spawn(process.execPath, ['--import', hook, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'new', '--subject', subjectOf(`question:${Q}`), '--title', 't', '--', 'words'], { cwd: F.old, env: F.env(F.SUP), stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    child.stdout.on('data', (d) => { said += d; });
    child.stderr.on('data', (d) => { said += d; });
    const closed = new Promise((resolve) => child.once('close', resolve));
    await until(() => fs.existsSync(asked) || child.exitCode !== null, 'the command at the lock');
    assert.equal(child.exitCode, null, `it waits for the lock: ${said}`);
    F.hand('supervisor', { type: 'thread', title: 'the 20th', subject: { kind: 'item', ref: `goal:${F.goal}` } }, 1000);
    fs.rmdirSync(lock);
    assert.notEqual(await closed, 0, `refused, not a 21st: ${said}`);
    assert.match(said, /20 threads you started are open/);
    assert.equal(logLines(F).filter((o) => o.type === 'thread' && o.op === 'new').length, 20, 'nothing written');
  } finally { child?.kill('SIGKILL'); F.done(); }
});

test('kit-108 A3b: THREAD_OPEN_MAX counts only the owner\'s threads: 200 open supervisor threads leave the owner\'s thread new and reopen alone', () => {
  const F = threadsFixture('sup-thread-a3b');
  try {
    const Q = askQ(F, 'Which region?');
    for (let i = 0; i < 200; i++) F.hand('supervisor', { type: 'thread', title: `mine ${i}`, subject: { kind: 'item', ref: `question:${Q}` } }, 3600000 - i * 1000);
    const O = F.owner(['thread', 'new', 'Mine', '--title', 'Mine']).split('\n')[0];
    assert.match(O, /^t-.*-owner$/);
    F.owner(['thread', 'resolve', O]);
    assert.match(F.owner(['thread', 'reopen', O]), /reopened/);
  } finally { F.done(); }
});

test('kit-108 A4: the responder, a worker and a planner can\'t start a thread', () => {
  const F = threadsFixture('sup-thread-a4');
  try {
    const Q = askQ(F, 'Which region?');
    for (const role of [RESPONDER, WORKER, PLANNER]) {
      const said = F.fails(['thread', 'new', '--subject', subjectOf(`question:${Q}`), '--title', 't', '--', 'words'], role);
      assert.match(said, /only the owner and the supervisor start threads/, `${role.DEVTEAM_ROLE}: ${said}`);
    }
    // and a worker's or planner's session that says it is the supervisor (final-1b F1)
    for (const env of [{ DEVTEAM_ROLE: 'supervisor', DEVTEAM_TICKET: 'demo-01-x' }, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_FEATURE: 'demo' }]) {
      const said = F.fails(['thread', 'new', '--subject', subjectOf(`question:${Q}`), '--title', 't', '--', 'words'], env);
      assert.match(said, /the supervisor does this/, `${JSON.stringify(env)}: ${said}`);
    }
    assert.equal(logLines(F).filter((o) => o.type === 'thread').length, 0);
  } finally { F.done(); }
});
