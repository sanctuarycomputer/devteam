// Every ask of the owner is an Inbox question (supervisor.md §6): a supervisor's or the responder's
// thread reply whose words ask the owner something no question holds is refused, saying to ask it
// with thread ask (the question and the thread then link to each other); a reply that shows its
// question (--refs question:<id>, or the q-… id in the line) goes through; --no-ask "<why>" lets
// through words that only read as an ask. The supervisor's own window gets the same check from its
// Stop hook (stop-ok): once per stop, an ask with no q-… id sends it back to ask it in the Inbox.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, YN } from './lib/answer-words-fixture.mjs';
import { runNode } from './lib/cli.mjs';
import { threadsFixture } from './lib/kit.mjs';

test('thread reply: an ask of the owner names its Inbox question', async (t) => {
  const F = threadsFixture('owner-asks');
  t.after(() => F.done());
  const subject = { kind: 'item', ref: `goal:${F.goal}` };
  const T = F.owner(['thread', 'new', 'Narrow this to the EU launch', '--subject', JSON.stringify(subject)]).split('\n')[0];

  await t.test('a question mark with no question is refused, naming the line and thread ask', () => {
    const said = F.fails(['thread', 'reply', T, 'That drops the measure to EU orders; want me to propose the change?', '--refs', `goal:${F.goal}`], { DEVTEAM_ROLE: 'supervisor' });
    assert.match(said, /asks the owner something no Inbox question holds/);
    assert.match(said, /- That drops the measure to EU orders; want me to propose the change\?/);
    assert.match(said, new RegExp(`thread ask ${T} --question`));
  });

  await t.test('a list under "Waiting on you:" is asks too, a question mark or not', () => {
    const words = 'Done with the copy.\n\nWaiting on you:\n- Substack: remove the test address.\n- Rotate the four proposal passwords.';
    const said = F.fails(['thread', 'reply', T, words, '--refs', `goal:${F.goal}`], { DEVTEAM_ROLE: 'supervisor' });
    assert.match(said, /asks the owner 2 things/);
    assert.match(said, /- Substack: remove the test address\./);
    assert.match(said, /- Rotate the four proposal passwords\./);
  });

  await t.test('asked with thread ask, the question links the thread, and a reply showing it passes', () => {
    const Q = firstId(F.sup(['thread', 'ask', T, '--question', 'Propose narrowing the measure to EU orders?', '--choices', YN, '--recommendation', 'Yes', ...RATE]));
    const q = JSON.parse(F.sup(['questions', '--all', '--json'])).find((x) => x.id === Q);
    assert.equal(q.thread, T, 'the Inbox question names its thread');
    assert.match(F.sup(['thread', 'reply', T, 'Shall I propose it?', '--refs', `question:${Q}`]), /^u-/, 'one ask, one question shown');
    assert.match(F.sup(['thread', 'reply', T, `Still open: ${Q}, the EU measure?`, '--refs', `goal:${F.goal}`]), /^u-/, 'the id in the line');
    const said = F.fails(['thread', 'reply', T, 'Shall I propose it?\nAnd drop the US banner?', '--refs', `question:${Q}`], { DEVTEAM_ROLE: 'supervisor' });
    assert.match(said, /- And drop the US banner\?/, 'one question shown covers one ask, not two');
  });

  await t.test('a q-… id counts only for a question in the log', () => {
    const said = F.fails(['thread', 'reply', T, 'Ship it (q-20260101-000000123)?', '--refs', `goal:${F.goal}`], { DEVTEAM_ROLE: 'supervisor' });
    assert.match(said, /- Ship it \(q-20260101-000000123\)\?/, 'a made-up id files nothing');
  });

  await t.test('a q-… id covers only the ask it is in, not one later in its line', () => {
    const Q = JSON.parse(F.sup(['questions', '--all', '--json'])).find((x) => x.thread === T).id;
    const said = F.fails(['thread', 'reply', T, `Merged it (${Q} answered). Should I also drop the US banner?`, '--refs', `goal:${F.goal}`], { DEVTEAM_ROLE: 'supervisor' });
    assert.match(said, /Should I also drop the US banner\?/, 'an id earlier in the line files no ask after it');
  });

  await t.test('--refs question:<id> counts only for a question open, or asked in this thread', () => {
    const elsewhere = firstId(F.sup(['ask', '--question', 'Should the receipts go out in French first?', '--recommendation', 'Yes', '--choices', YN, ...RATE]));
    F.sup(['withdraw', elsewhere, '--reason', 'moot']);
    const said = F.fails(['thread', 'reply', T, 'Ship the banner?', '--refs', `question:${elsewhere}`], { DEVTEAM_ROLE: 'supervisor' });
    assert.match(said, /- Ship the banner\?/, 'a closed question from elsewhere shows nothing asked');
  });

  await t.test('no question mark and no list: nothing to file; code and quotes are words, not asks', () => {
    assert.match(F.sup(['thread', 'reply', T, 'Done: the measure reads EU orders now.', '--refs', `goal:${F.goal}`]), /^u-/);
    assert.match(F.sup(['thread', 'reply', T, 'You asked:\n> why EU only?\nBecause the launch is EU first.\n```\ngrep -c "?" orders.csv\n```', '--refs', `goal:${F.goal}`]), /^u-/);
  });

  await t.test('--no-ask lets through words that only read as an ask, and needs its why', () => {
    assert.match(F.fails(['thread', 'reply', T, 'Anything else?', '--refs', `goal:${F.goal}`, '--no-ask', ' '], { DEVTEAM_ROLE: 'supervisor' }), /--no-ask "<why>": say why/);
    assert.match(F.sup(['thread', 'reply', T, 'Anything else?', '--refs', `goal:${F.goal}`, '--no-ask', 'a sign-off, nothing waits on it']), /^u-/);
    // its why is kept on the turn, where thread show prints it
    assert.match(F.sup(['thread', 'show', T]), /, no ask: .*a sign-off, nothing waits on it/);
  });

  await t.test("the supervisor's own thread: its first words ask nothing unfiled", () => {
    F.owner(['thread', 'resolve', T]);
    const said = F.fails(['thread', 'new', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` }), '--', 'Should this goal cover Canada too?'], { DEVTEAM_ROLE: 'supervisor' });
    assert.match(said, /first words ask the owner something no Inbox question holds/);
  });
});

test("stop-ok: the supervisor's window sends an unfiled ask back once", async (t) => {
  const F = threadsFixture('owner-asks-stop');
  t.after(() => F.done());
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const transcript = path.join(F.old, 'transcript.jsonl');
  const stop = (input, role = 'supervisor', { cwd = F.old, args = [], env: more = {} } = {}) => {
    const env = { ...F.env({ DEVTEAM_ROLE: role }), ...more };
    delete env.DEVTEAM_SUPERVISOR;
    const r = runNode(DT, ['stop-ok', ...args], { cwd, env, input: JSON.stringify(input) });
    return { status: r.status, err: r.stderr };
  };
  const Q = firstId(F.sup(['ask', '--question', 'Is the Identity machine goal met?', '--recommendation', 'Yes', '--choices', YN, ...RATE]));
  const asks = `Merged both.\n\nOpen questions for you:\n- SOPS copy: go for the updated draft?\n- Fourthwall: what should I do first?\n- ${Q}: is the Identity machine goal met?`;

  await t.test('sent back once, naming each ask; a line with its question\'s id is filed', () => {
    const r = stop({ last_assistant_message: asks, stop_hook_active: false });
    assert.equal(r.status, 2, 'sent back');
    assert.match(r.err, /asked the owner 2 things in your window with no Inbox question/);
    assert.match(r.err, /- SOPS copy: go for the updated draft\?/);
    assert.doesNotMatch(r.err, /Identity machine/, 'the line with its q-… id is filed');
    assert.equal(stop({ last_assistant_message: asks, stop_hook_active: true }).status, 0, 'the second stop goes through');
    assert.equal(stop({ last_assistant_message: 'Ticked: 3 merged, 2 workers started.' }).status, 0, 'nothing asked');
    assert.equal(stop({ last_assistant_message: asks }, 'responder').status, 0, 'only the supervisor\'s window');
  });

  await t.test('an id no question in the log has files nothing', () => {
    const r = stop({ last_assistant_message: 'Open questions for you:\n- q-20260101-000000123: is the banner live?' });
    assert.equal(r.status, 2);
    assert.match(r.err, /- q-20260101-000000123: is the banner live\?/);
  });

  // the supervisor cds into a ticket's worktree to review or merge; it is still the supervisor there
  const wt = path.join(F.old, '.worktrees', 'kit-999-x');
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'ticket/kit-999-x', wt], { cwd: F.old, stdio: 'ignore' });
  // a phase line an hour older than the worktree's last commit: the worker's check would send it back
  fs.appendFileSync(path.join(F.logDir, 'kit-999-x.jsonl'), `${JSON.stringify({ v: 1, id: 'h-20261101-000000001-kit-999-x', op: 'new', at: new Date(Date.now() - 3600000).toISOString(), by: 'kit-999-x', type: 'phase', from: null, to: 'build' })}\n`);

  await t.test('by its role, not its folder: the supervisor in a ticket\'s worktree', () => {
    const r = stop({ last_assistant_message: asks }, 'supervisor', { cwd: wt });
    assert.equal(r.status, 2, `its ask is checked there too: ${r.err}`);
    assert.match(r.err, /asked the owner 2 things/);
    assert.equal(stop({ last_assistant_message: 'Ticked.' }, 'supervisor', { cwd: wt }).status, 0, "and it never gets the worker's phase check");
    assert.equal(stop({ last_assistant_message: asks }, '', { cwd: wt, args: ['--supervisor'] }).status, 2, "its hook's --supervisor says whose window it is");
  });

  await t.test("the worker's check honours stop_hook_active: no stop is blocked twice", () => {
    const r = stop({ last_assistant_message: 'Done.' }, 'worker', { cwd: wt });
    assert.equal(r.status, 2, 'sent back once');
    assert.match(r.err, /your last commit is newer than your last phase line/);
    assert.equal(stop({ last_assistant_message: 'Done.', stop_hook_active: true }, 'worker', { cwd: wt }).status, 0, 'its second stop goes through');
  });

  await t.test('the transcript, when Claude Code gives no last_assistant_message: the newest assistant text', () => {
    fs.writeFileSync(transcript, [
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Ship the banner?' }] } },
      { type: 'user', message: { content: 'ok' } },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Waiting on you:\n- Rotate the proposal passwords.' }, { type: 'tool_use', name: 'Bash' }] } },
    ].map((e) => JSON.stringify(e)).join('\n'));
    const r = stop({ transcript_path: transcript });
    assert.equal(r.status, 2);
    assert.match(r.err, /- Rotate the proposal passwords\./);
    assert.doesNotMatch(r.err, /Ship the banner/, 'only the newest message');
  });

  // one entry of the session's transcript, as Claude Code writes it
  const said = (text) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  const silent = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: '' }] } });
  const MB = 1024 * 1024;
  // head, then a hole (no bytes on disk) up to `size`, then tail
  const sparse = (head, size, tail) => {
    fs.writeFileSync(transcript, head);
    fs.truncateSync(transcript, size);
    fs.appendFileSync(transcript, tail);
  };

  await t.test("a transcript over node's longest string: its newest words are read from its end", () => {
    sparse(`${said('Ship the banner?')}\n`, constants.MAX_STRING_LENGTH + MB, `\n${said('Rotate the passwords now?')}\n${silent}\n`);
    const st = fs.statSync(transcript);
    assert.ok(st.size > constants.MAX_STRING_LENGTH);
    assert.ok(st.blocks * 512 < 16 * MB, 'a sparse file: the test writes next to nothing');
    const r = stop({ transcript_path: transcript });
    assert.equal(r.status, 2, r.err.slice(0, 400));
    assert.match(r.err, /- Rotate the passwords now\?/);
  });

  await t.test('no words within 64 MB of the end: nothing is asked, and it looks no further back', () => {
    sparse(`${said('Ship the banner?')}\n`, 65 * MB, `\n${silent}\n`);
    const r = stop({ transcript_path: transcript });
    assert.deepEqual([r.status, r.err], [0, '']);
  });

  await t.test('lines longer than a chunk, characters cut by its edge, and a last line still being written', () => {
    const ask = 'Où est la clé 漢字 🗝, et qui la garde?';
    const text = `${said('Ship the banner?')}\n${said(`${'é漢🗝 '.repeat(20)}.\n${ask}`)}\n\n${silent}\n${said('Half an entry?').slice(0, -9)}`;
    fs.writeFileSync(transcript, text);
    for (const chunk of ['1', '2', '3', '7', '64', '']) {
      const r = stop({ transcript_path: transcript }, 'supervisor', { env: { DEVTEAM_TEST_READ_CHUNK: chunk } });
      assert.equal(r.status, 2, `chunk ${chunk}: ${r.err}`);
      assert.ok(r.err.includes(`- ${ask}\n`), `chunk ${chunk}: the words whole: ${r.err}`);
      assert.doesNotMatch(r.err, /Ship the banner|Half an entry/);
    }
    // the file's first line has no newline before it
    fs.writeFileSync(transcript, said(ask));
    assert.equal(stop({ transcript_path: transcript }, 'supervisor', { env: { DEVTEAM_TEST_READ_CHUNK: '7' } }).status, 2, 'the first line is read too');
  });

  await t.test('no transcript to read: no words, no error', () => {
    const locked = path.join(F.old, 'locked.jsonl');
    fs.writeFileSync(locked, said('Ship the banner?'), { mode: 0o000 });
    const none = [{}, { transcript_path: path.join(F.old, 'none.jsonl') }, { transcript_path: F.old }];
    // root reads any file, whatever its mode
    if (process.getuid?.() !== 0) none.push({ transcript_path: locked });
    for (const input of none) {
      const r = stop(input);
      assert.deepEqual([r.status, r.err], [0, '']);
    }
  });
});
