import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, hasTmux, until } from './lib/kit.mjs';
import { FAKE } from './lib/kit-1205-turn-authority.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('turn authority (part 3 of 4: correct A14 and A16)', async (t) => {
  const F = threadsFixture('turn-authority');
  try {
    // the fake's lines, written as their writers' files for their month
    const writeLines = (lines) => {
      for (const l of lines) fs.appendFileSync(path.join(F.logDir, `${l.by}-${l.at.slice(0, 7)}.jsonl`), `${JSON.stringify(l)}\n`);
    };
    const logCheck = () => { const r = F.run(F.old, ['log-check']); return { status: r.status, said: `${r.out}\n${r.err}` }; };
    // every log file, as bytes: a refused command leaves each exactly as it was, and adds none
    const logBytes = () => new Map(fs.readdirSync(F.logDir).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(F.logDir, f))]));
    const refused = (args, why, role = F.SUP) => {
      const before = logBytes();
      const said = F.fails(args, role);
      assert.match(said, why, args.join(' '));
      const after = logBytes();
      assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort(), `${args.join(' ')}: no log file is added`);
      for (const [f, b] of before) assert.ok(b.equals(after.get(f)), `${args.join(' ')}: ${f} is unchanged`);
      return said;
    };
    // the raw lines for a record, as written
    const raw = (id) => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.id === id).sort((a, b) => a.at.localeCompare(b.at));
    const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
    const say = (T, words) => F.owner(['thread', 'say', T, '--', words]).split('\n')[0];
    const q = (words) => ['--question', words, '--recommendation', 'Yes', '--goal', F.goal, '--stake', '1', '--urgency', '1'];
    const askAbout = (T, U, words, more = []) => F.sup(['thread', 'ask', T, '--turn', U, ...q(words), ...more]);
    const answer = (Q, U, said, more = []) => ['answer', Q, 'Yes', '--from-turn', U, '--said', said, ...more];
    await t.test('correct --from-turn and --from-chat: the owner\'s correction, recorded by the supervisor from their words (A14-A18)', async () => {
      let n = 0;
      // a call of the supervisor's, written as the kit would (its id given: hand mints none for a decision)
      const call = (type, more = {}) => { const id = `${type === 'decision' ? 'd' : 'a'}-20261118-0000000${String(++n).padStart(2, '0')}-supervisor`; F.hand('supervisor', { id, type, class: 'release-scope', what: `call ${n}`, ...(type === 'decision' ? { authority: 'rung', rung: 2 } : {}), ...more }, 3600000 - n); return id; };
      const on = (ref, words) => { const T = F.owner(['thread', 'new', '--title', ref, '--subject', JSON.stringify({ kind: 'item', ref }), '--', words]).split('\n')[0]; return { T, U: show(T).turns[0].id }; };
      const set = (id) => raw(id).filter((l) => l.op === 'set' && l.corrected).pop();
      const ok = () => { const r = logCheck(); assert.equal(r.status, 0, r.said); };
      const rung = (cls) => JSON.parse(F.owner(['trust', '--json'])).find((r) => r.class === cls)?.rung;
      // A14: a decision corrected from a clause of a turn in its thread
      const D = call('decision');
      const words = 'That was the wrong call: the PR needed review. Do better.';
      const { T, U } = on(`decision:${D}`, words);
      const P = hasTmux ? F.standIn() : null;
      const said = F.sup(['correct', D, '--from-turn', U, '--said', 'That was the wrong call: the PR needed review.'], P ? { DEVTEAM_SUPERVISOR: P.target } : {});
      assert.match(said, /release-scope drops to rung 1/);
      const l = set(D);
      assert.deepEqual([l.type, l.by, l.channel, l.corrected], ['decision', 'owner', 'thread', { reason: 'That was the wrong call: the PR needed review.', said: 'That was the wrong call: the PR needed review.', said_at: [0, 46], turn: U }]);
      ok();
      assert.equal(rung('release-scope'), 1);
      if (P) {
        // a later owner turn reaches the pane: anything the correction typed would be there before it
        const W = say(T, 'ping');
        F.owner(['thread', 'say', T, '--', 'pong'], { DEVTEAM_SUPERVISOR: P.target });
        await until(() => P.typed().includes('pong'), 'the owner turn after it, in the pane');
        assert.doesNotMatch(P.typed(), /correction/, `the supervisor wrote it; no pane is nudged (${W})`);
      }
      // A16: the refusals, each leaving the log as it was
      const D9 = call('decision');
      refused(['correct', D9, '--from-turn', U, '--said', 'Do better.'], new RegExp(`that thread is about decision:${D}, not ${D9}`));
      refused(['correct', D, '--from-turn', U, '--said', 'Do better.'], /already corrected/);
      const { T: T9, U: U9 } = on(`decision:${D9}`, 'Wrong. Ship it. Wait.');
      const S9 = F.sup(['thread', 'reply', T9, 'Noted.']);
      refused(['correct', D9, '--from-turn', S9, '--said', 'Noted.'], /that turn is the supervisor's/);
      refused(['correct', D9, '--from-turn', U9, '--said', 'Ship'], /part of a clause/);
      refused(['correct', D9, '--from-turn', U9, '--said', 'it. Wait.'], /part of a clause/);
      for (const extra of [['--severity', '2'], ['--impact', '2'], ['--reason', 'x'], ['--retro'], ['--from-chat']]) refused(['correct', D9, '--from-turn', U9, '--said', 'Wrong.', ...extra], new RegExp(`--${extra[0].slice(2) === 'from-chat' ? 'from-turn or --from-chat' : extra[0].slice(2)}`));
      refused(['correct', D9, '--from-chat', '--said', 'Wrong.', '--reason', 'x'], /--reason/);
      refused(['correct', D9, '--from-turn', U9, '--said', 'Wrong.'], /supervisor records/, {});
      refused(['correct', D9, '--from-turn', U9], /--said/);
      // a clause already bound by an answer on the same turn
      const Qa = askAbout(T9, U9, 'Ship it now?', ['--off-subject', 'a question on the message after a note']);
      F.sup(answer(Qa, U9, 'Ship it.'));
      refused(['correct', D9, '--from-turn', U9, '--said', 'Ship it.'], /overlap what already settled/);
      F.sup(['correct', D9, '--from-turn', U9, '--said', 'Wrong.']);
      assert.deepEqual(set(D9).corrected.said_at, [0, 6]);
      // the correction binds its clause for answers too, and the turn for a whole-turn answer (task-3 T3-1)
      refused(answer(askAbout(T9, U9, 'Was it wrong?', ['--off-subject', 'a third question on the same message']), U9, 'Wrong.'), new RegExp(`overlap what already corrected ${D9}`));
      refused(['answer', F.sup(['thread', 'ask', T9, ...q('Whole turn?'), '--off-subject', 'a whole-turn question beside the clause ones']), 'Yes', '--from-turn', U9], /already settled/);
      // a turn that carries only a correction takes no whole-turn answer either (task-3-2 R3-1)
      const D7 = call('decision');
      const { T: T7, U: U7 } = on(`decision:${D7}`, 'Wrong. Fine otherwise.');
      F.sup(['correct', D7, '--from-turn', U7, '--said', 'Wrong.']);
      refused(['answer', F.sup(['thread', 'ask', T7, ...q('Anything else to fix?')]), 'Yes', '--from-turn', U7], new RegExp(`already settled ${D7}`));
    });

    await t.test('metrics: thread-answer-unbound flags each of the fake\'s unbound lines for its reason, and nothing the writers wrote (A19)', () => {
      const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((x) => x.kind === 'thread-answer-unbound');
      assert.deepEqual(unbound(), [], 'every binding the writers made in this file is sound');
      const snap = F.snapLog();
      try {
        writeLines(FAKE.log);
        const found = unbound();
        assert.deepEqual(found.map((x) => x.subject).sort(), FAKE.unbound.map((x) => x.subject).sort(), JSON.stringify(found.map((x) => [x.subject, x.detail])));
        for (const { subject, why } of FAKE.unbound) assert.match(found.find((x) => x.subject === subject).detail, new RegExp(why), subject);
        assert.ok(found.every((x) => x.severity === 'medium'));
        // as strict as the writers, beyond the fake (task-5 T5-2, T5-3): a correction dated before the
        // turn it cites, and one on an act that carried out a decision
        const at = (t) => `2026-01-10T${t}Z`;
        const id = (p, t, by) => `${p}-20260110-${t.replace(/[:.]/g, '')}-${by}`;
        const D0 = id('d', '12:00:00.000', 'supervisor');
        const A0 = id('a', '12:01:00.000', 'supervisor');
        const T0 = id('t', '12:02:00.000', 'owner');
        const U0 = id('u', '12:02:00.001', 'owner');
        const T1 = id('t', '12:03:00.000', 'owner');
        const U1 = id('u', '12:10:00.000', 'owner');
        writeLines([
          { v: 1, id: D0, at: at('12:00:00.000'), by: 'supervisor', type: 'decision', class: 'release-scope', what: 'Slipped the sync story', authority: 'rung', op: 'new' },
          { v: 1, id: A0, at: at('12:01:00.000'), by: 'supervisor', type: 'act', class: 'release-scope', what: 'Moved the sync story', decision: D0, op: 'new' },
          { v: 1, id: T0, at: at('12:02:00.000'), by: 'owner', channel: 'cli', type: 'thread', title: 'Correct', subject: { kind: 'item', ref: `act:${A0}` }, op: 'new' },
          { v: 1, id: U0, at: at('12:02:00.001'), by: 'owner', channel: 'cli', type: 'turn', thread: T0, text: 'No.', op: 'new' },
          { v: 1, id: A0, at: at('12:02:30.000'), by: 'owner', channel: 'thread', type: 'act', corrected: { reason: 'No.', said: 'No.', said_at: [0, 3], turn: U0 }, op: 'set' },
          { v: 1, id: T1, at: at('12:03:00.000'), by: 'owner', channel: 'cli', type: 'thread', title: 'Correct', subject: { kind: 'item', ref: `decision:${D0}` }, op: 'new' },
          { v: 1, id: D0, at: at('12:05:00.000'), by: 'owner', channel: 'thread', type: 'decision', corrected: { reason: 'Bad.', said: 'Bad.', said_at: [0, 4], turn: U1 }, op: 'set' },
          { v: 1, id: U1, at: at('12:10:00.000'), by: 'owner', channel: 'cli', type: 'turn', thread: T1, text: 'Bad.', op: 'new' },
        ]);
        const more = unbound();
        assert.match(more.find((x) => x.subject === A0)?.detail ?? '', new RegExp(`carried out ${D0}`));
        assert.match(more.find((x) => x.subject === D0)?.detail ?? '', /written after it/);
        // a span past the turn's end, its words still right, since slice clamps (final-1b F2)
        const T2x = id('t', '12:20:00.000', 'owner');
        const U2x = id('u', '12:20:00.001', 'owner');
        const Q2x = id('q', '12:21:00.000', 'supervisor');
        writeLines([
          { v: 1, id: T2x, at: at('12:20:00.000'), by: 'owner', channel: 'cli', type: 'thread', title: 'Past the end', op: 'new' },
          { v: 1, id: U2x, at: at('12:20:00.001'), by: 'owner', channel: 'cli', type: 'turn', thread: T2x, text: 'Ship it.', op: 'new' },
          { v: 1, id: Q2x, at: at('12:21:00.000'), by: 'supervisor', type: 'question', kind: 'owner-decision', question: 'Ship?', thread: T2x, about_turn: U2x, seen: U2x, recommendation: 'Yes', stake: 1, urgency: 1, op: 'new' },
          { v: 1, id: Q2x, at: at('12:22:00.000'), by: 'owner', channel: 'thread', type: 'question', answer: 'Yes', said: 'Ship it.', turn: U2x, said_at: [0, 9999], answer_seen: U2x, op: 'set' },
        ]);
        assert.match(unbound().find((x) => x.subject === Q2x)?.detail ?? '', /aren't what the turn says/);
      } finally { F.restoreLog(snap); }
    });
  } finally { F.done(); }
});

test('turn authority (part 4 of 4: --owner-said, correct A15 to A18, and the metrics)', async (t) => {
  const F = threadsFixture('turn-authority');
  try {
    // the fake's lines, written as their writers' files for their month
    const writeLines = (lines) => {
      for (const l of lines) fs.appendFileSync(path.join(F.logDir, `${l.by}-${l.at.slice(0, 7)}.jsonl`), `${JSON.stringify(l)}\n`);
    };
    const logCheck = () => { const r = F.run(F.old, ['log-check']); return { status: r.status, said: `${r.out}\n${r.err}` }; };
    // every log file, as bytes: a refused command leaves each exactly as it was, and adds none
    const logBytes = () => new Map(fs.readdirSync(F.logDir).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(F.logDir, f))]));
    const refused = (args, why, role = F.SUP) => {
      const before = logBytes();
      const said = F.fails(args, role);
      assert.match(said, why, args.join(' '));
      const after = logBytes();
      assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort(), `${args.join(' ')}: no log file is added`);
      for (const [f, b] of before) assert.ok(b.equals(after.get(f)), `${args.join(' ')}: ${f} is unchanged`);
      return said;
    };
    // the raw lines for a record, as written
    const raw = (id) => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.id === id).sort((a, b) => a.at.localeCompare(b.at));
    const logGet = (id) => raw(id)[0];
    const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
    const thread = (title, words) => { const T = F.owner(['thread', 'new', '--title', title, '--', words]).split('\n')[0]; return { T, U: show(T).turns[0].id }; };
    const say = (T, words) => F.owner(['thread', 'say', T, '--', words]).split('\n')[0];
    const q = (words) => ['--question', words, '--recommendation', 'Yes', '--goal', F.goal, '--stake', '1', '--urgency', '1'];
    // the held remediation A13 lifts, answered in the answers' subtest (A13, A24)
    let held = null;

    await t.test('thread ask --turn --owner-said: a held remediation, lifted only by a whole clause said after the no (A13)', () => {
      const sf = path.join(F.old, 'docs/devteam/project/settings.md');
      fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"resume_command":', `"remediations": { "restart-web": { "kind": "restart", "script": "project/remediations/restart.mjs", "sha": "${'a'.repeat(40)}" } }, "resume_command":`));
      F.g(['add', '-A'], F.old);
      F.g(['commit', '-qm', 'a remediation'], F.old);
      F.g(['push', '-q', 'origin', 'main'], F.old);
      const rem = ['--class', 'production-remediation', '--blocks', 'remediation:restart-web', '--recommendation', 'restart it'];
      const { T, U: before } = thread('Restart', 'Restart it.');
      const Qno = F.sup(['ask', '--question', 'Restart web?', ...rem]);
      F.owner(['answer', Qno, 'no']);
      const words = 'Restart it now, the fix is in. Then tell me.';
      const U = say(T, words);
      const ask = (turn, said, more = []) => ['thread', 'ask', T, '--turn', turn, '--question', 'Restart web again?', ...rem, '--owner-said', said, ...more];
      // the turn before the no lifts nothing; a part clause, words not in the turn, or another class are refused
      refused(ask(before, 'Restart it.', ['--seen-turn', U]), /older than the owner's no/);
      refused(ask(U, 'Restart it now'), /part of a clause/);
      refused(ask(U, 'the fix is in. Then tell me.'), /part of a clause/);
      refused(ask(U, 'Restart it later.'), /isn't in the turn/);
      refused(['thread', 'ask', T, '--turn', U, ...q('Tell them?'), '--owner-said', 'Then tell me.'], /--owner-said .* production-remediation/);
      refused(['thread', 'ask', T, '--turn', U, '--kind', 'trust', '--question', 'Trust restarts?', ...rem, '--owner-said', 'Then tell me.'], /not a trust or proposal/);
      // still held without it
      refused(['thread', 'ask', T, '--turn', U, '--question', 'Restart web again?', ...rem], /stays held/);
      const Q = F.sup(ask(U, 'Restart it  now, the fix\nis in.'));
      const [line] = raw(Q);
      assert.deepEqual([line.owner_said, line.owner_said_turn, line.owner_said_at, line.about_turn], ['Restart it now, the fix is in.', U, [0, 30], U]);
      assert.match(line.context, /The owner said: Restart it now, the fix is in\./);
      const v = JSON.parse(F.owner(['questions', '--id', Q, '--json']))[0];
      assert.deepEqual([v.owner_said_turn, v.owner_said_at, v.about_turn, v.seen], [U, [0, 30], U, U], 'questions --json carries them (task-3 T3-3)');
      held = { T, U, Q };
    });

    await t.test('correct --from-turn and --from-chat: the owner\'s correction, recorded by the supervisor from their words (A14-A18)', async () => {
      let n = 0;
      // a call of the supervisor's, written as the kit would (its id given: hand mints none for a decision)
      const call = (type, more = {}) => { const id = `${type === 'decision' ? 'd' : 'a'}-20261118-0000000${String(++n).padStart(2, '0')}-supervisor`; F.hand('supervisor', { id, type, class: 'release-scope', what: `call ${n}`, ...(type === 'decision' ? { authority: 'rung', rung: 2 } : {}), ...more }, 3600000 - n); return id; };
      const on = (ref, words) => { const T = F.owner(['thread', 'new', '--title', ref, '--subject', JSON.stringify({ kind: 'item', ref }), '--', words]).split('\n')[0]; return { T, U: show(T).turns[0].id }; };
      const set = (id) => raw(id).filter((l) => l.op === 'set' && l.corrected).pop();
      const ok = () => { const r = logCheck(); assert.equal(r.status, 0, r.said); };
      const rung = (cls) => JSON.parse(F.owner(['trust', '--json'])).find((r) => r.class === cls)?.rung;
      // A15: the act that carried a decision out; a standalone act from a turn, and another from chat
      const D2 = call('decision');
      const A = call('act', { decision: D2 });
      const { T: TA, U: UA } = on(`act:${A}`, 'That act came from a bad call.');
      F.sup(['correct', D2, '--from-turn', UA, '--said', 'That act came from a bad call.']);
      assert.equal(set(D2).type, 'decision');
      refused(['correct', A, '--from-turn', UA, '--said', 'That act came from a bad call.'], new RegExp(`carried out ${D2}`));
      ok();
      const A2 = call('act');
      const { T: TA2, U: UA2 } = on(`act:${A2}`, 'Undo that.');
      F.sup(['correct', A2, '--from-turn', UA2, '--said', 'Undo that']);
      assert.deepEqual([set(A2).type, set(A2).corrected], ['act', { reason: 'Undo that', said: 'Undo that', said_at: [0, 9], turn: UA2 }]);
      ok();
      // an act's thread corrects only the decision that act carried out, and a standalone act's only itself (task-4 T4-1)
      const D5 = call('decision');
      // each act's first thread resolved: an act with an open thread takes no second one (kit-97)
      for (const T of [TA, TA2]) F.owner(['thread', 'resolve', T]);
      const { U: UA5 } = on(`act:${A}`, 'Wrong call.');
      refused(['correct', D5, '--from-turn', UA5, '--said', 'Wrong call.'], new RegExp(`that thread is about act:${A}, not ${D5}`));
      const { U: UA6 } = on(`act:${A2}`, 'Wrong call.');
      refused(['correct', D5, '--from-turn', UA6, '--said', 'Wrong call.'], new RegExp(`that thread is about act:${A2}, not ${D5}`));
      refused(['correct', D5, '--from-chat', '--said', 'Wrong call.', '--at', '0'], /--at goes with --from-turn/);
      const X = call('act');
      F.sup(['correct', X, '--from-chat', '--said', '  never again  ']);
      assert.deepEqual([set(X).type, set(X).channel, set(X).corrected], ['act', 'chat', { reason: 'never again', said: 'never again' }]);
      ok();
      // A17: after the supervisor's retro and its repair, the owner's correction is taken, and clears the repair
      const D3 = call('decision');
      F.sup(['correct', D3, '--retro', '--reason', 'r']);
      F.sup(['repair', D3, '--how', 'none']);
      const { U: U3 } = on(`decision:${D3}`, 'It was worse than that.');
      F.sup(['correct', D3, '--from-turn', U3, '--said', 'It was worse than that.']);
      const row = JSON.parse(F.owner(['decisions', '--json', '--corrected'])).find((r) => r.id === D3 && r.kind === 'correction');
      assert.deepEqual([row.who, row.under.repaired], ['owner', null]);
      refused(['correct', D3, '--from-chat', '--said', 'again'], /already corrected/);
      F.sup(['repair', D3, '--how', 'undo']);
      // the owner's own correct after a retro is taken too; a second retro is refused (task-4 T4-2)
      const D6 = call('decision');
      F.sup(['correct', D6, '--retro', '--reason', 'r']);
      refused(['correct', D6, '--retro', '--reason', 'again'], /already corrected/);
      F.owner(['correct', D6, '--reason', 'it was worse']);
      assert.deepEqual([set(D6).by, set(D6).corrected.reason], ['owner', 'it was worse']);
      refused(['correct', D6, '--from-chat', '--said', 'and again'], /already corrected/);
      // A18: from chat
      const D4 = call('decision');
      F.sup(['correct', D4, '--from-chat', '--said', 'wrong call, roll it back']);
      assert.deepEqual([set(D4).by, set(D4).channel, set(D4).corrected], ['owner', 'chat', { reason: 'wrong call, roll it back', said: 'wrong call, roll it back' }]);
      ok();
    });

    await t.test('metrics: chat-quote-not-found reads the owner\'s chat corrections, and leaves a hold lifted from a turn to its turn (A20)', () => {
      const findings = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((x) => x.kind === 'chat-quote-not-found');
      const sf = path.join(F.old, 'docs/devteam/project/settings.md');
      const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
      assert.match(was, /"resume_command": "true"/);
      fs.writeFileSync(sf, was.replace('"resume_command": "true"', '"resume_command": "claude --continue"'));
      F.g(['add', '-A'], F.old);
      F.g(['commit', '-qm', 'a claude supervisor'], F.old);
      F.g(['push', '-q', 'origin', 'main'], F.old);
      // a decision corrected from chat, words the owner never typed (task-5 T5-1)
      const Dc = 'd-20261118-000000099-supervisor';
      F.hand('supervisor', { id: Dc, type: 'decision', class: 'release-scope', what: 'slip the import story', authority: 'rung', rung: 2 }, 600000);
      F.sup(['correct', Dc, '--from-chat', '--said', 'pull the import story back in']);
      // the owner typed one of the chat corrections (A18's), and never the lifted hold's words
      const dir = path.join(F.home, 'claude', 'projects', fs.realpathSync(F.old).replace(/[^a-zA-Z0-9]/g, '-'));
      const ts = new Date(Date.now() - 2 * 3600000).toISOString();
      const entry = (text) => `${JSON.stringify({ type: 'user', userType: 'external', timestamp: ts, message: { role: 'user', content: text } })}\n`;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'session.jsonl'), entry('You are the supervisor for this repository.') + entry('ok: wrong call, roll it back'));
      const found = findings();
      const X = found.map((x) => x.subject);
      assert.equal(found.length, 2, JSON.stringify(found));
      assert.ok(X.includes(Dc), 'the decision corrected from chat, its subject the decision');
      assert.match(found.find((x) => x.subject === Dc).detail, /pull the import story back in/);
      const act = found.find((x) => x.subject !== Dc);
      assert.equal(logGet(act.subject).type, 'act', 'the standalone act corrected from chat');
      assert.match(act.detail, /never again/);
      assert.ok(!X.includes(held.Q), 'a hold lifted from a turn is checked against its turn');
      fs.appendFileSync(path.join(dir, 'session.jsonl'), entry('and never again, please') + entry('no: pull the import story back in'));
      assert.deepEqual(findings(), [], 'typed, it clears');
    });

    await t.test('metrics: thread-answer-unbound flags each of the fake\'s unbound lines for its reason, and nothing the writers wrote (A19)', () => {
      const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((x) => x.kind === 'thread-answer-unbound');
      assert.deepEqual(unbound(), [], 'every binding the writers made in this file is sound');
      const snap = F.snapLog();
      try {
        writeLines(FAKE.log);
        const found = unbound();
        assert.deepEqual(found.map((x) => x.subject).sort(), FAKE.unbound.map((x) => x.subject).sort(), JSON.stringify(found.map((x) => [x.subject, x.detail])));
        for (const { subject, why } of FAKE.unbound) assert.match(found.find((x) => x.subject === subject).detail, new RegExp(why), subject);
        assert.ok(found.every((x) => x.severity === 'medium'));
        // as strict as the writers, beyond the fake (task-5 T5-2, T5-3): a correction dated before the
        // turn it cites, and one on an act that carried out a decision
        const at = (t) => `2026-01-10T${t}Z`;
        const id = (p, t, by) => `${p}-20260110-${t.replace(/[:.]/g, '')}-${by}`;
        const D0 = id('d', '12:00:00.000', 'supervisor');
        const A0 = id('a', '12:01:00.000', 'supervisor');
        const T0 = id('t', '12:02:00.000', 'owner');
        const U0 = id('u', '12:02:00.001', 'owner');
        const T1 = id('t', '12:03:00.000', 'owner');
        const U1 = id('u', '12:10:00.000', 'owner');
        writeLines([
          { v: 1, id: D0, at: at('12:00:00.000'), by: 'supervisor', type: 'decision', class: 'release-scope', what: 'Slipped the sync story', authority: 'rung', op: 'new' },
          { v: 1, id: A0, at: at('12:01:00.000'), by: 'supervisor', type: 'act', class: 'release-scope', what: 'Moved the sync story', decision: D0, op: 'new' },
          { v: 1, id: T0, at: at('12:02:00.000'), by: 'owner', channel: 'cli', type: 'thread', title: 'Correct', subject: { kind: 'item', ref: `act:${A0}` }, op: 'new' },
          { v: 1, id: U0, at: at('12:02:00.001'), by: 'owner', channel: 'cli', type: 'turn', thread: T0, text: 'No.', op: 'new' },
          { v: 1, id: A0, at: at('12:02:30.000'), by: 'owner', channel: 'thread', type: 'act', corrected: { reason: 'No.', said: 'No.', said_at: [0, 3], turn: U0 }, op: 'set' },
          { v: 1, id: T1, at: at('12:03:00.000'), by: 'owner', channel: 'cli', type: 'thread', title: 'Correct', subject: { kind: 'item', ref: `decision:${D0}` }, op: 'new' },
          { v: 1, id: D0, at: at('12:05:00.000'), by: 'owner', channel: 'thread', type: 'decision', corrected: { reason: 'Bad.', said: 'Bad.', said_at: [0, 4], turn: U1 }, op: 'set' },
          { v: 1, id: U1, at: at('12:10:00.000'), by: 'owner', channel: 'cli', type: 'turn', thread: T1, text: 'Bad.', op: 'new' },
        ]);
        const more = unbound();
        assert.match(more.find((x) => x.subject === A0)?.detail ?? '', new RegExp(`carried out ${D0}`));
        assert.match(more.find((x) => x.subject === D0)?.detail ?? '', /written after it/);
        // a span past the turn's end, its words still right, since slice clamps (final-1b F2)
        const T2x = id('t', '12:20:00.000', 'owner');
        const U2x = id('u', '12:20:00.001', 'owner');
        const Q2x = id('q', '12:21:00.000', 'supervisor');
        writeLines([
          { v: 1, id: T2x, at: at('12:20:00.000'), by: 'owner', channel: 'cli', type: 'thread', title: 'Past the end', op: 'new' },
          { v: 1, id: U2x, at: at('12:20:00.001'), by: 'owner', channel: 'cli', type: 'turn', thread: T2x, text: 'Ship it.', op: 'new' },
          { v: 1, id: Q2x, at: at('12:21:00.000'), by: 'supervisor', type: 'question', kind: 'owner-decision', question: 'Ship?', thread: T2x, about_turn: U2x, seen: U2x, recommendation: 'Yes', stake: 1, urgency: 1, op: 'new' },
          { v: 1, id: Q2x, at: at('12:22:00.000'), by: 'owner', channel: 'thread', type: 'question', answer: 'Yes', said: 'Ship it.', turn: U2x, said_at: [0, 9999], answer_seen: U2x, op: 'set' },
        ]);
        assert.match(unbound().find((x) => x.subject === Q2x)?.detail ?? '', /aren't what the turn says/);
      } finally { F.restoreLog(snap); }
    });
  } finally { F.done(); }
});
