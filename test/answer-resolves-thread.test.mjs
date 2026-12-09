// Answering a question resolves its thread (kit-720, question-threads D2): the thread whose subject
// is the question ("Ask about this") ends with the answer, on every path where the answer is the
// owner's own; the supervisor's record of the owner's turn in that thread proposes it instead; chat,
// a default, a withdrawal and a review sent back leave it open; and a thread the log would refuse to
// resolve leaves the answer standing, with a warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP, TEXTS, YN } from './lib/answer-words-fixture.mjs';
import { freePort, pastDeadline, startDashboard, threadsFixture, until, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const OUTCOME_MAX = 300;
const LEFT_MAX = 20;

// The fixture removed, or an error naming the folder that failed and what was left in it (at most
// LEFT_MAX entries), rather than a bare ENOTEMPTY. F.done() removes its tmux folder, outside the
// fixture, first: a failure there names that folder.
function remove(F) {
  try { F.done(); } catch (e) {
    const at = e.path ?? F.base;
    const inBase = at === F.base || at.startsWith(`${F.base}${path.sep}`);
    const root = inBase ? F.base : at;
    const left = [];
    const walk = (dir, rel) => {
      for (const x of fs.readdirSync(dir, { withFileTypes: true })) {
        if (left.length > LEFT_MAX) return;
        const r = rel ? `${rel}/${x.name}` : x.name;
        left.push(x.isDirectory() ? `${r}/` : r);
        if (x.isDirectory()) walk(path.join(dir, x.name), r);
      }
    };
    try { walk(root, ''); } catch {}
    const shown = left.length > LEFT_MAX ? [...left.slice(0, LEFT_MAX), '…'] : left;
    const what = inBase ? `the fixture ${F.base} (${e.code ?? e.message}${at === F.base ? '' : ` on ${path.relative(F.base, at)}`})` : `${at} (${e.code ?? e.message})`;
    throw new Error(`could not remove ${what}; left in it: ${shown.join(', ') || 'nothing'}`, { cause: e });
  }
}

function fixture(t, name) {
  const F = threadsFixture(name);
  // One cleanup, in order: every process the test started is stopped (a dashboard and what it runs
  // write into the fixture until they are gone), and only then is the folder removed. Hooks run in
  // the order they are registered and a failing one skips those after it, so a removal registered
  // before a stop would leave the dashboard running and the file waiting out its time limit.
  const stops = [];
  t.after(async () => {
    for (const stop of stops.splice(0).reverse()) await stop();
    remove(F);
  });
  // a dashboard on the fixture, stopped before the fixture is removed
  const dashboard = (args) => { const d = startDashboard(F.old, F.env({}), args); stops.push(() => d.stop()); return d; };
  let n = 0;
  // a plain Inbox question, its words distinct (the kit refuses a re-ask)
  const ask = (extra = []) => firstId(F.sup(['ask', '--question', `${TEXTS[n++]} (${name} ${n})`, '--choices', YN, '--recommendation', 'Yes', ...RATE, ...extra]));
  // the owner's "Ask about this": a thread whose subject is the question
  const about = (q, words = 'Tell me more about this') => F.owner(['thread', 'new', words, '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]).split('\n')[0];
  const show = (id) => JSON.parse(F.owner(['thread', 'show', id, '--json']));
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).sort((a, b) => a.at.localeCompare(b.at));
  const answerLine = (q) => lines().filter((l) => l.id === q && l.op === 'set' && l.by === 'owner' && l.answer !== undefined).pop();
  const setsOn = (id) => lines().filter((l) => l.id === id && l.op === 'set');
  const resolvedObs = (id) => lines().filter((l) => l.type === 'observation' && l.kind === 'thread-resolved' && l.subject === `thread:${id}`);
  // resolved by the owner, after the answer line, with this outcome and its observation
  const resolvedBy = (T, q, outcome, channel = 'cli') => {
    const v = show(T);
    assert.deepEqual([v.status, v.outcome], ['resolved', outcome], `${T} resolved with the answer`);
    const set = setsOn(T).filter((l) => l.status !== undefined);
    assert.equal(set.length, 1, 'one status line');
    assert.deepEqual([set[0].by, set[0].channel, set[0].status, set[0].outcome], ['owner', channel, 'resolved', outcome], 'the owner\'s thread set');
    const a = answerLine(q);
    assert.ok(a, `${q} has the owner's answer`);
    assert.ok(set[0].at > a.at, 'the thread set is written after the answer line');
    const o = resolvedObs(T);
    assert.equal(o.length, 1, 'one thread-resolved observation');
    assert.deepEqual([o[0].by, o[0].source, o[0].detail, o[0].refs], ['owner', 'owner', outcome, [T, q]]);
  };
  const stillOpen = (T, why) => {
    const v = show(T);
    assert.deepEqual([v.status, v.ready], ['open', null], `${T} left open, with no proposal: ${why}`);
    assert.equal(setsOn(T).length, 0, `no thread line on ${T}: ${why}`);
    assert.equal(resolvedObs(T).length, 0, `no thread-resolved observation for ${T}: ${why}`);
  };
  return { F, dashboard, ask, about, show, lines, answerLine, setsOn, resolvedObs, resolvedBy, stillOpen };
}

// A ready goal read from a repo check that meets its target (as answer-words.answer-line.test.mjs's).
function readyGoal(F) {
  write(path.join(F.old, 'gaps.txt'), '0\n');
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'gaps'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const O = F.ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
  const G = F.ok(F.old, ['goal', 'add', '--title', 'Floor repo', '--outcome', 'the floor holds', '--measure', 'floor gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'repo', '--check', 'cat gaps.txt', '--non-goals', 'none', '--preconditions', 'a', 'b', '--from', O], SUP);
  F.ok(F.old, ['goal', 'decide', G, 'approve', '--force']);
  F.ok(F.old, ['goal', 'reading', G, '--run'], SUP);
  return G;
}

test('answer resolves its thread: the owner\'s answer on every path resolves the open thread about the question, with the answer as its outcome', async (t) => {
  const X = fixture(t, 'resolves');
  const { F } = X;

  // the CLI: one line, the answer's words flattened
  const Q = X.ask();
  const T = X.about(Q);
  const said = F.owner(['answer', Q, 'Yes,\tship it\n  now']);
  X.resolvedBy(T, Q, 'Answered: Yes, ship it now');
  assert.match(said, new RegExp(`resolved ${T}: Answered: Yes, ship it now`), 'the command says so');

  // a long answer is cut to OUTCOME_MAX bytes, with "…", never mid-character
  const Ql = X.ask();
  const Tl = X.about(Ql);
  F.owner(['answer', Ql, `Yes ${'é'.repeat(400)}`]);
  const cut = `Answered: Yes ${'é'.repeat(Math.floor((OUTCOME_MAX - 3 - Buffer.byteLength('Answered: Yes ')) / 2))}…`;
  assert.ok(Buffer.byteLength(cut) <= OUTCOME_MAX);
  X.resolvedBy(Tl, Ql, cut);

  // goal decide on a goal-approval
  const A = F.approval();
  const Ta = X.about(A.question);
  const Tag = F.owner(['thread', 'new', 'The design?', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${A.goal}` })]).split('\n')[0];
  F.owner(['goal', 'decide', A.goal, 'approve', '--notes', 'go\nahead']);
  X.resolvedBy(Ta, A.question, 'Answered: Approve — go ahead');
  X.stillOpen(Tag, 'the goal\'s own thread is another subject');

  // goal status met on a goal-met question
  const G = readyGoal(F);
  const Qm = F.ok(F.old, ['ask', '--class', 'goal-met', '--goal', G, '--recommendation', 'yes'], SUP).split('\n')[0];
  const Tm = X.about(Qm);
  F.owner(['goal', 'status', G, 'met']);
  X.resolvedBy(Tm, Qm, 'Answered: Yes');

  // secret post, once complete: a partial post leaves it open
  write(path.join(F.old, '.gitignore'), 'secrets/\n');
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'ignore secrets'], F.old);
  const Qs = firstId(F.sup(['ask', '--kind', 'owner-action', '--question', 'Post the two API keys', '--secrets', JSON.stringify([{ name: 'KEY', sink: 'file:secrets/key.txt' }, { name: 'KEY2', sink: 'file:secrets/key2.txt' }]), ...RATE]));
  const Ts = X.about(Qs);
  F.ok(F.old, ['secret', 'post', Qs, '--json'], {}, JSON.stringify({ KEY: 'one' }));
  X.stillOpen(Ts, 'one secret of two posted');
  F.ok(F.old, ['secret', 'post', Qs, '--json'], {}, JSON.stringify({ KEY2: 'two' }));
  X.resolvedBy(Ts, Qs, 'Answered: Posted 2 secrets');

  // the dashboard: POST /api/answer, and a review approved through POST /api/review-answer
  write(path.join(F.old, 'review/page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head><body><p>Look.</p></body></html>\n');
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'review page'], F.old);
  const Qr = firstId(F.sup(['ask', '--kind', 'review', '--question', 'Does the page look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]));
  const Tr = X.about(Qr);
  const Qd = X.ask();
  const Td = X.about(Qd);
  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = X.dashboard(['--port', String(port)]);
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  const post = (name, body) => fetch(`${B}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
  let r = await post('answer', { id: Qd, answer: 'Yes from the page' });
  assert.equal(r.status, 200, await r.clone().text());
  X.resolvedBy(Td, Qd, 'Answered: Yes from the page', 'dashboard');
  const page = JSON.parse(F.owner(['questions', '--id', Qr, '--json']))[0].review.page.sha256;
  const result = { v: 1, question: Qr, review_sha256: page };
  const text = JSON.stringify(result);
  r = await post('review-answer', { id: Qr, result, sha256: crypto.createHash('sha256').update(text).digest('hex') });
  assert.equal(r.status, 200, await r.clone().text());
  // a review's answer line already says Answered: the outcome doesn't say it twice
  const ra = X.answerLine(Qr).answer;
  assert.match(ra, /^Answered: \d+ bytes, sha256 [0-9a-f]{12}$/);
  X.resolvedBy(Tr, Qr, ra, 'dashboard');
});

test('answer from the thread: the supervisor\'s record of the owner\'s turn in the question\'s thread proposes resolving it, in the owner\'s words, and the owner\'s Accept resolves it', (t) => {
  const X = fixture(t, 'from-turn');
  const { F } = X;
  const supLines = (T) => X.setsOn(T).filter((l) => l.by !== 'owner');
  const proposes = (T, q, owner) => {
    const v = X.show(T);
    const want = `Answered in thread: ${owner}`;
    assert.ok(!supLines(T).some((l) => l.status !== undefined), 'no line by the supervisor sets the thread\'s status');
    assert.ok(!String(v.ready?.outcome).includes('SUPWORDS'), 'none of the supervisor\'s own answer words');
    assert.deepEqual([v.status, v.ready?.outcome], ['open', want], `${T} open, with the supervisor's proposal in the owner's words`);
    assert.equal(X.resolvedObs(T).length, 0, 'not resolved, so no observation yet');
    assert.equal(X.answerLine(q).channel, 'thread', 'the answer is recorded from the turn');
    // the owner's Accept resolves it with that outcome
    F.owner(['thread', 'resolve', T, '--accept', '--at', v.ready.at]);
    assert.deepEqual([X.show(T).status, X.show(T).outcome], ['resolved', want]);
  };

  // answer --from-turn
  const Q = X.ask();
  const T = X.about(Q, 'Why this one?');
  F.sup(['thread', 'reply', T, 'Because it blocks the launch. Ship it?', '--refs', `question:${Q}`]);
  const U = F.owner(['thread', 'say', T, 'Yes,\n go ahead']).split('\n')[0];
  F.sup(['answer', Q, 'SUPWORDS Yes', '--from-turn', U]);
  proposes(T, Q, 'Yes, go ahead');

  // goal decide --from-turn
  const A = F.approval();
  const Ta = X.about(A.question, 'Is the design sound?');
  F.sup(['thread', 'reply', Ta, 'It is. Approve it?', '--refs', `question:${A.question}`]);
  const Ua = F.owner(['thread', 'say', Ta, 'Approve it, then']).split('\n')[0];
  F.sup(['goal', 'decide', A.goal, 'approve', '--from-turn', Ua]);
  proposes(Ta, A.question, 'Approve it, then');

  // a long turn is cut to OUTCOME_MAX bytes with "…"
  const Ql = X.ask();
  const Tl = X.about(Ql, 'Long one');
  F.sup(['thread', 'reply', Tl, 'Yes or no?', '--refs', `question:${Ql}`]);
  const Ul = F.owner(['thread', 'say', Tl, `Yes ${'x'.repeat(600)}`]).split('\n')[0];
  F.sup(['answer', Ql, 'Yes', '--from-turn', Ul]);
  const o = X.show(Tl).ready.outcome;
  assert.equal(o, `Answered in thread: Yes ${'x'.repeat(OUTCOME_MAX - 3 - Buffer.byteLength('Answered in thread: Yes '))}…`);
});

test('answer leaves threads: chat, a default, a turn in another thread, a withdrawal, a review sent back and an answer that isn\'t the owner\'s leave the thread open', (t) => {
  const X = fixture(t, 'leaves');
  const { F } = X;

  // a thread on another question, or on another subject, is untouched by an answer
  const Qx = X.ask();
  const Tx = X.about(Qx);
  const Qo = X.ask();
  const To = X.about(Qo);
  const Tg = F.owner(['thread', 'new', 'And the goal?', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]).split('\n')[0];
  F.owner(['answer', Qx, 'Yes']);
  assert.equal(X.show(Tx).status, 'resolved', 'the question\'s own thread resolves');
  X.stillOpen(Tg, 'a thread on another subject');
  X.stillOpen(To, 'a thread on another question');

  // a thread the owner already resolved by hand keeps the owner's outcome: only open threads are
  // resolved, so the answer resolves the second thread they opened on it and no other
  const Qh = X.ask();
  const Th = X.about(Qh, 'First go');
  F.owner(['thread', 'resolve', Th, '--outcome', 'settled it myself']);
  const Th2 = X.about(Qh, 'Second go');
  F.owner(['answer', Qh, 'Yes']);
  assert.deepEqual([X.setsOn(Th).filter((l) => l.status !== undefined).map((l) => l.outcome), X.resolvedObs(Th).length], [['settled it myself'], 1], 'the thread resolved by hand is untouched');
  assert.deepEqual([X.show(Th2).status, X.show(Th2).outcome], ['resolved', 'Answered: Yes']);

  // --defaulted
  const Qd = X.ask(['--default', 'No']);
  const Td = X.about(Qd);
  pastDeadline(F.old, Qd);
  F.sup(['answer', Qd, '--defaulted']);
  X.stillOpen(Td, '--defaulted');

  // answer --from-chat
  const Qc = X.ask();
  const Tc = X.about(Qc);
  F.sup(['answer', Qc, 'Yes', '--from-chat', '--said', 'yes do it']);
  assert.equal(X.answerLine(Qc).channel, 'chat');
  X.stillOpen(Tc, 'answer --from-chat');

  // goal decide --from-chat
  const A = F.approval();
  const Ta = X.about(A.question);
  F.sup(['goal', 'decide', A.goal, 'approve', '--from-chat', '--said', 'approve it']);
  assert.equal(X.answerLine(A.question).channel, 'chat');
  X.stillOpen(Ta, 'goal decide --from-chat');

  // --from-turn with the turn in another thread (where the supervisor named the question)
  const Qt = X.ask();
  const Tt = X.about(Qt);
  const Other = F.owner(['thread', 'new', 'Something else', '--subject', JSON.stringify({ kind: 'item', ref: 'ticket:elsewhere-1' })]).split('\n')[0];
  F.sup(['thread', 'reply', Other, 'While here: ship it?', '--refs', `question:${Qt}`]);
  const Ut = F.owner(['thread', 'say', Other, 'Yes']).split('\n')[0];
  F.sup(['answer', Qt, 'Yes', '--from-turn', Ut]);
  X.stillOpen(Tt, '--from-turn in another thread');
  X.stillOpen(Other, 'the other thread is another subject');

  // a withdrawn question
  const Qw = X.ask();
  const Tw = X.about(Qw);
  F.sup(['withdraw', Qw, '--reason', 'moot']);
  X.stillOpen(Tw, 'withdrawn');

  // a review sent back
  write(path.join(F.old, 'review/page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head><body><p>Look.</p></body></html>\n');
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'review page'], F.old);
  const Qr = firstId(F.sup(['ask', '--kind', 'review', '--question', 'Does the page look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]));
  const Tr = X.about(Qr);
  F.owner(['answer', Qr, 'the header is wrong', '--decline']);
  X.stillOpen(Tr, 'a review sent back');

  // an answer by the supervisor or the responder: refused, and resolves nothing
  const Qs = X.ask();
  const Ts = X.about(Qs);
  F.fails(['answer', Qs, 'Yes'], SUP);
  F.fails(['answer', Qs, 'Yes'], { DEVTEAM_ROLE: 'responder' });
  X.stillOpen(Ts, 'an answer by the supervisor or the responder');

  // a secret post that doesn't complete the question, with the supervisor's record of the owner's
  // words landing while its sink runs: the post resolves nothing. The sink is a command that runs
  // the supervisor's command as given in a file.
  const during = path.join(F.base, 'during.mjs');
  const given = path.join(F.base, 'during.json');
  write(during, `import fs from 'node:fs';\nimport { spawnSync } from 'node:child_process';\nfs.readFileSync(0);\nconst r = spawnSync(process.execPath, ['${path.join(F.old, 'docs/devteam/scripts/devteam.mjs')}', ...JSON.parse(fs.readFileSync('${given}', 'utf8'))], { cwd: '${F.old}', env: { ...process.env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8' });\nprocess.stdout.write(r.stdout + r.stderr);\nprocess.exit(r.status ?? 1);\n`);
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const sink = `${process.execPath} ${during}`;
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"gates": {}', `"gates": {}, "secret_commands": [${JSON.stringify(sink)}]`));
  write(path.join(F.old, '.gitignore'), `${cliRead(fs.readFileSync, fs, path.join(F.old, '.gitignore'), 'utf8')}secrets/\n`);
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'a sink that answers'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const posts = (words) => firstId(F.sup(['ask', '--kind', 'owner-action', '--question', words, '--secrets', JSON.stringify([{ name: 'SLOW', sink: `stdin:${sink}` }, { name: 'LATER', sink: 'file:secrets/later.txt' }]), ...RATE]));
  const post = (q, args, values) => { write(given, JSON.stringify(args)); return F.ok(F.old, ['secret', 'post', q, '--json'], {}, JSON.stringify(values)); };
  const Qp = posts('Post the keys for the mail server');
  const Tp = X.about(Qp);
  assert.doesNotMatch(post(Qp, ['answer', Qp, 'SUPWORDS skip them', '--from-chat', '--said', 'skip them'], { SLOW: 'one' }), /is answered/);
  assert.equal(X.answerLine(Qp).channel, 'chat', 'the chat answer landed during the post');
  X.stillOpen(Tp, 'a chat answer during a partial post');

  const Qq = posts('Hand over the tokens for the search index');
  const Tq = X.about(Qq, 'Do we need these?');
  F.sup(['thread', 'reply', Tq, 'No. Skip them?', '--refs', `question:${Qq}`]);
  const Uq = F.owner(['thread', 'say', Tq, 'Skip them']).split('\n')[0];
  post(Qq, ['answer', Qq, 'SUPWORDS skip', '--from-turn', Uq], { SLOW: 'one' });
  assert.equal(X.answerLine(Qq).channel, 'thread', 'the answer from the turn landed during the post');
  assert.deepEqual([X.show(Tq).status, X.show(Tq).ready?.outcome], ['open', 'Answered in thread: Skip them'], 'proposed by the answer, not resolved by the post');
  assert.equal(X.resolvedObs(Tq).length, 0, 'no observation from the post');

  // the same, but the post completes the question: it resolves, with the post's own words
  const Qv = posts('Share the passwords of the staging database');
  const Tv = X.about(Qv);
  post(Qv, ['answer', Qv, 'SUPWORDS skip them', '--from-chat', '--said', 'skip them'], { SLOW: 'one', LATER: 'two' });
  X.resolvedBy(Tv, Qv, 'Answered: Posted 2 secrets');
});

test('answer stands: a thread whose lines the log would refuse stays open with a warning, the answer recorded and the command exiting 0', (t) => {
  const X = fixture(t, 'stands');
  const { F } = X;
  const Q = X.ask();
  const good = X.about(Q);
  // a second open thread on the question, written by hand (thread new takes one per subject), whose
  // id is long enough that its thread-resolved observation (its id twice) is over the log's 4,096 bytes
  const bad = F.hand('owner', { type: 'thread', id: `t-20261101-000000000-${'a'.repeat(2000)}-owner`, title: 'By hand', subject: { kind: 'item', ref: `question:${Q}` } }, 60000);
  const r = F.run(F.old, ['answer', Q, 'Yes']);
  assert.equal(r.status, 0, r.err || r.out);
  assert.match(r.err, new RegExp(`warning: ${bad} stays open \\(`), 'a warning naming the thread');
  assert.equal(JSON.parse(F.owner(['questions', '--id', Q, '--json']))[0].status, 'answered', 'the answer is recorded');
  X.stillOpen(bad, 'its lines refused');
  X.resolvedBy(good, Q, 'Answered: Yes');

  // a thrown file error while writing (the supervisor's file read-only, so its proposal can't be
  // appended) is a warning too: the answer is recorded and the command exits 0
  const Q2 = X.ask();
  const T2 = X.about(Q2, 'Why?');
  F.sup(['thread', 'reply', T2, 'Because. Ship it?', '--refs', `question:${Q2}`]);
  const U2 = F.owner(['thread', 'say', T2, 'Yes']).split('\n')[0];
  const sup = fs.readdirSync(F.logDir).filter((f) => /^supervisor-\d{4}-\d{2}\.jsonl$/.test(f)).map((f) => path.join(F.logDir, f));
  for (const f of sup) fs.chmodSync(f, 0o444);
  let r2;
  try { r2 = F.run(F.old, ['answer', Q2, 'Yes', '--from-turn', U2], SUP); } finally { for (const f of sup) fs.chmodSync(f, 0o644); }
  assert.equal(r2.status, 0, r2.err || r2.out);
  assert.match(r2.err, new RegExp(`warning: ${T2}: its lines were not all written \\(EACCES\\)`), 'a warning naming the thread and the error');
  assert.equal(JSON.parse(F.owner(['questions', '--id', Q2, '--json']))[0].status, 'answered', 'the answer is recorded');
  assert.deepEqual([X.show(T2).status, X.show(T2).ready], ['open', null], 'no proposal written');

  // a claim link's token is redacted before the cut: cut inside the token, the log's own redaction
  // would make the outcome longer than it may be, and refuse it after the answer
  const Q3 = X.ask();
  const T3 = X.about(Q3);
  const lead = `${'x'.repeat(273)} /auth/claim#`;
  const r3 = F.run(F.old, ['answer', Q3, `${lead}tokentokentoken`]);
  assert.equal(r3.status, 0, r3.err || r3.out);
  X.resolvedBy(T3, Q3, `Answered: ${lead}…`);
  assert.doesNotMatch(r3.out, /token/, 'the link\'s token is not printed either');

  // and a cut that leaves a "%23" of the link's query as its fragment, which matches again: redacted
  // again, so the line fits, the thread resolves, and nothing of the link is past it
  const Q4 = X.ask();
  const T4 = X.about(Q4);
  const r4 = F.run(F.old, ['answer', Q4, `${'x'.repeat(258)} /auth/claim?next=%2Fhome%23top#tokentokentoken tail`]);
  assert.equal(r4.status, 0, r4.err || r4.out);
  assert.equal(X.show(T4).status, 'resolved', 'the thread resolves with a link cut in its query');
  X.resolvedBy(T4, Q4, X.show(T4).outcome);
  assert.ok(r4.out.split('\n').includes(`resolved ${T4}: ${X.show(T4).outcome}`), 'the outcome printed is the one logged');
  assert.match(X.show(T4).outcome, /^Answered: x{258} \/auth\/claim\?next=%2F[^#]*…$/);
  assert.doesNotMatch(X.show(T4).outcome, /token/);

  // the supervisor's proposal too is written after the answer line
  const Q5 = X.ask();
  const T5 = X.about(Q5, 'Why?');
  F.sup(['thread', 'reply', T5, 'Because. Ship it?', '--refs', `question:${Q5}`]);
  const U5 = F.owner(['thread', 'say', T5, 'Yes']).split('\n')[0];
  F.sup(['answer', Q5, 'Yes', '--from-turn', U5]);
  const ready = X.setsOn(T5).filter((l) => l.ready !== undefined);
  assert.equal(ready.length, 1, 'one proposal');
  assert.ok(ready[0].at > X.answerLine(Q5).at, 'the proposal is written after the answer line');

  // a link the redaction doesn't settle in (each ")" ends one more token, two bytes longer each time):
  // the pre-check reads the line as the log would redact it, so the thread stays open with a warning
  const Q6 = X.ask();
  const T6 = X.about(Q6);
  const r6 = F.run(F.old, ['answer', Q6, `${'x'.repeat(158)} /auth/claim?${'%23a)'.repeat(20)}`]);
  assert.equal(r6.status, 0, r6.err || r6.out);
  assert.match(r6.err, new RegExp(`warning: ${T6} stays open \\(.*outcome`), 'a warning naming the thread whose link does not settle');
  X.stillOpen(T6, 'a line the log would refuse once redacted');
});
