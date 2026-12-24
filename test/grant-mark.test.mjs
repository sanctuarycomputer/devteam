// What a computer posts shows where it came from, and is never taken as the owner's ruling (kit-74;
// hub-grant@1 §11 and §12). The box's gateway marks a request made through a grant with
// x-devteam-grant (<grant id>;owner-act=<0|1>;label=<percent-encoded>); the dashboard checks it
// (400 when malformed, 403 on anything but thread-new and thread-say), hands it to the action's child
// as DEVTEAM_GRANT, as DEVTEAM_PERSON is, and the child's owner lines carry via, via_label and
// owner_act. A turn with owner_act false is the owner's words to talk with, never their decision:
// every path that records an owner answer, decision or correction from a turn or from chat refuses
// it; the pane line, thread show and the dashboard's thread name the computer.
// Each check is its own subtest, so one failing never hides the next.
// Run: node --test test/grant-mark.test.mjs (G4 needs tmux; G6 needs Chrome and Node 22).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { dashboardOnFreePort, hasTmux, threadsFixture, until } from './lib/kit.mjs';
import { fixture as routingFixture } from './lib/responder-routing.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { setup as recurringSetup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { DISK, raw, declined, ownerThread, threadAsk } from './fixtures/recurring-proposals/helpers.mjs';
import { cliRead } from './lib/cli-source.mjs';

const LABEL = "Alex's laptop";
const MARK0 = 'g-x;owner-act=0;label=Alex%27s%20laptop';
const MARK1 = 'g-x;owner-act=1;label=Alex%27s%20laptop';
// what the dashboard hands a thread-say's child, set here on the owner's own command as the child gets it
const grantEnv = (ownerAct, label = LABEL, id = 'g-x') => ({ DEVTEAM_GRANT: JSON.stringify({ id, label, owner_act: ownerAct }) });
const NOT_RULING = /a post from a computer is not the owner's ruling/;
const INBOX = /in the Inbox/;
const RATE = ['--stake', '1', '--urgency', '1'];
const DAY = 86400000;
const MALFORMED = "the request's computer (x-devteam-grant) is malformed";
const THREADS_ONLY = "a computer's sign-in only posts to a thread; nothing was done";

const linesOf = (F) => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).sort((a, b) => a.at.localeCompare(b.at));
const idOf = (out) => out.split('\n')[0].trim();
const qOf = (out) => out.match(/q-\d{8}-\d{9}-[a-z0-9-]+/)[0];
// 1 ms after the line that made id, for a hand-written turn (raw): newer than that line, and, as the owner's
// next command is a process started later, at no other owner turn's millisecond, which its id is made of. A
// time counted back from now can land on an earlier turn's, whose line is then read in its place (kit-1872).
const justAfter = (F, id) => Date.parse(linesOf(F).find((l) => l.id === id && l.op === 'new').at) + 1;
const lastTurn = (F, T) => linesOf(F).filter((l) => l.type === 'turn' && l.thread === T && l.op === 'new').pop();

// ---- G1, G5: the dashboard reads the mark, refuses a bad one, and its child writes it on the lines ----
test('G1 G5: a dashboard post through a grant is marked on its lines; a malformed mark is 400, a mark on another action 403', { timeout: 200000 }, async (t) => {
  const F = threadsFixture('grant-mark-dash');
  // a port lost to a race between freePort and the listen is tried again (task-1 F1)
  const { dash: d, port } = await dashboardOnFreePort(F.old, F.env({}));
  const B = `http://127.0.0.1:${port}`;
  t.after(async () => { await d.stop(); F.done(); });
  // headers as an object; a value that is a list is sent as that many header lines (two marks)
  const post = (name, body, headers = {}) => new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: `/api/${name}`, headers: { host: `127.0.0.1:${port}`, origin: B, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'content-length': data.length, ...headers } }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, json: j, body: b }); });
    });
    r.on('error', reject);
    r.end(data);
  });
  const turnsNow = () => linesOf(F).filter((l) => l.type === 'turn' && l.op === 'new').length;
  // headers as raw [name, value, …] pairs, sent as given (hub-grant@1's fixture: a second header in another case)
  const postRaw = (name, body, raw) => new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: `/api/${name}`, headers: ['host', `127.0.0.1:${port}`, 'origin', B, 'sec-fetch-site', 'same-origin', 'content-type', 'application/json', 'content-length', String(data.length), ...raw] }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, json: j, body: b }); });
    });
    r.on('error', reject);
    r.end(data);
  });
  // the thread every case posts to, opened with no mark
  let r = await post('thread-new', { title: 'From the box', text: 'Opened on the box' });
  assert.equal(r.status, 200, r.body);
  const T = idOf(r.json.out);

  await t.test('G1a thread-new through a grant: the thread and its turn carry via, via_label, owner_act false, beside the person', async () => {
    r = await post('thread-new', { title: 'From the laptop', text: 'Look at the pricing page' }, { 'x-devteam-grant': MARK0, 'x-devteam-person': `p-alex;name=${encodeURIComponent('Alex')}` });
    assert.equal(r.status, 200, r.body);
    const T2 = idOf(r.json.out);
    const tline = linesOf(F).find((l) => l.id === T2 && l.op === 'new');
    const first = lastTurn(F, T2);
    for (const [what, l] of [['the thread', tline], ['its first turn', first]]) {
      assert.deepEqual([l.by, l.via, l.via_label, l.owner_act], ['owner', 'grant:g-x', LABEL, false], `${what} carries the mark`);
      assert.deepEqual(l.person, { id: 'p-alex', name: 'Alex' }, `${what} keeps its person beside the mark`);
      assert.equal(l.channel, 'dashboard', `${what}: channel keeps its values`);
    }
  });
  await t.test('G1b thread-say through a grant carries the mark', async () => {
    r = await post('thread-say', { id: T, text: 'And the checkout' }, { 'x-devteam-grant': MARK0 });
    assert.equal(r.status, 200, r.body);
    const l = lastTurn(F, T);
    assert.deepEqual([l.text, l.via, l.via_label, l.owner_act], ['And the checkout', 'grant:g-x', LABEL, false]);
  });
  await t.test('G1c owner-act=1 is owner_act true', async () => {
    r = await post('thread-say', { id: T, text: 'Ship it' }, { 'x-devteam-grant': MARK1 });
    assert.equal(r.status, 200, r.body);
    assert.deepEqual([lastTurn(F, T).text, lastTurn(F, T).owner_act], ['Ship it', true]);
  });
  await t.test('G1d a post with no mark is written as today', async () => {
    r = await post('thread-say', { id: T, text: 'From the box itself' });
    assert.equal(r.status, 200, r.body);
    const l = lastTurn(F, T);
    assert.equal(l.text, 'From the box itself');
    assert.deepEqual(['via', 'via_label', 'owner_act'].filter((k) => k in l), []);
  });
  await t.test('G1g DEVTEAM_GRANT on any command but thread new or say dies before it writes anything', () => {
    const before = linesOf(F).length;
    // ['ticket', 'new'], ['goal', 'say']: the guard is both words, not new or say alone (each half of it, Task 7)
    for (const args of [['answer', 'q-20261210-000000000-supervisor', 'Yes'], ['thread', 'resolve', T], ['ticket', 'new'], ['goal', 'say'], ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'x', '--owner']]) {
      const out = F.run(F.old, args, grantEnv(true));
      assert.notEqual(out.status, 0, `${args.join(' ')} ran`);
      assert.match(out.err, /a computer's sign-in only posts to a thread/, args.join(' '));
    }
    assert.equal(linesOf(F).length, before, 'nothing written');
  });
  await t.test('G1e the lines validate against log.schema.json (log-check)', () => {
    assert.ok(linesOf(F).some((l) => l.owner_act === false), 'a marked line is in the log');
    const check = F.run(F.old, ['log-check']);
    assert.equal(check.status, 0, `log-check: ${check.err || check.out}`);
  });
  await t.test('G1f thread show --json (threadView) carries via_label on a grant turn and on no other', () => {
    const view = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    assert.deepEqual(view.turns.map((u) => [u.text, u.via_label ?? null]), [['Opened on the box', null], ['And the checkout', LABEL], ['Ship it', LABEL], ['From the box itself', null]]);
  });

  const bad = [
    [['g-x;owner-act=0;label=a', 'g-y;owner-act=1;label=b'], 'two headers'],
    ['g-x;owner-act=2;label=a', 'owner-act=2'],
    ['x-1;owner-act=0;label=a', 'a bad id'],
    ['g-;owner-act=0;label=a', 'an empty id'],
    [`g-${'a'.repeat(65)};owner-act=0;label=a`, 'an id of 65 characters'],
    [`g-x;owner-act=0;label=${'a'.repeat(41)}`, 'a label of 41 bytes'],
    ['g-x;owner-act=0;label=a%1Bb', 'a label holding ESC (Cc)'],
    ['g-x;owner-act=0;label=a%E2%80%AEb', 'a label holding U+202E (Cf)'],
    ['g-x;owner-act=0;label=a%E2%80%A8b', 'a label holding U+2028 (Zl)'],
    ['g-x;owner-act=0;label=a%E2%80%A9b', 'a label holding U+2029 (Zp)'],
    ['g-x;owner-act=0;label=a%5Bb', 'a label holding ['],
    ['g-x;owner-act=0;label=a%5D', 'a label holding ]'],
    ['g-x;owner-act=0;label=a%3Bb', 'a label holding ;'],
    ['g-x;owner-act=0;label=a%25b', 'a label holding %'],
    ["g-x;owner-act=0;label=Alex's laptop", 'a label not encoded'],
    ['g-x;owner-act=0;label=%C3', 'a label that is not UTF-8'],
    ['g-x;owner-act=0;label=', 'an empty label'],
    ['g-x;owner-act=0;label=%20a', 'a label starting with a space'],
    ['g-x;label=a;owner-act=0', 'the parts out of order'],
  ];
  for (const [mark, why] of bad) {
    await t.test(`G5a a malformed mark is 400 and writes nothing: ${why}`, async () => {
      const before = turnsNow();
      r = await post('thread-say', { id: T, text: `refused: ${why}` }, { 'x-devteam-grant': mark });
      assert.deepEqual([r.status, r.json?.error], [400, MALFORMED]);
      assert.equal(turnsNow(), before, 'nothing written');
    });
  }
  for (const label of ['é'.repeat(20), 'Alex\'s work laptop at the studio, desk 4']) {
    await t.test(`G5b a 40-byte label whose encoding is longer is good: ${label}`, async () => {
      assert.equal(Buffer.byteLength(label), 40);
      r = await post('thread-say', { id: T, text: `good: ${label}` }, { 'x-devteam-grant': `g-x;owner-act=0;label=${encodeURIComponent(label).replace(/'/g, '%27')}` });
      assert.equal(r.status, 200, r.body);
      assert.equal(lastTurn(F, T).via_label, label);
    });
  }
  const CASES = JSON.parse(cliRead(fs.readFileSync, fs, new URL('./fixtures/hub-grant/headers.json', import.meta.url), 'utf8')).cases;
  for (const c of CASES) {
    await t.test(`G5d hub-grant@1's header case: ${c.name}`, async () => {
      const before = turnsNow();
      const res = await postRaw('thread-say', { id: T, text: `case: ${c.name}` }, c.raw);
      if (c.expect === 'refused') {
        assert.deepEqual([res.status, res.json?.error], [400, MALFORMED]);
        assert.equal(turnsNow(), before, 'nothing written');
        return;
      }
      assert.equal(res.status, 200, res.body);
      const l = lastTurn(F, T);
      assert.equal(l.text, `case: ${c.name}`);
      if (c.expect === null) assert.deepEqual(['via', 'via_label', 'owner_act'].filter((k) => k in l), []);
      else assert.deepEqual([l.via, l.via_label, l.owner_act], [`grant:${c.expect.id}`, c.expect.label, c.expect.ownerAct]);
    });
  }
  await t.test('G5c a good mark on any other owner action is 403 and does nothing', async () => {
    r = await post('thread-resolve', { id: T }, { 'x-devteam-grant': MARK0 });
    assert.deepEqual([r.status, r.json?.error], [403, THREADS_ONLY], r.body);
    assert.equal(JSON.parse(F.owner(['thread', 'show', T, '--json'])).status, 'open', 'the thread is still open');
  });
  for (const name of ['pane-answer', 'owner-setting', 'secret', 'review-answer', 'review-draft', 'fleet-check', 'answer']) {
    await t.test(`G5c ${name} with a good mark is 403 before its body is read`, async () => {
      r = await post(name, {}, { 'x-devteam-grant': MARK1 });
      assert.deepEqual([r.status, r.json?.error], [403, THREADS_ONLY], r.body);
    });
  }
});

// ---- G2: every recording path refuses a grant turn without owner:act ----
test('G2: answer, goal decide, correct and thread ask refuse a grant turn and its words; owner-act=1 is accepted as today', { timeout: 200000 }, async (t) => {
  const F = threadsFixture('grant-mark-paths');
  t.after(() => F.done());
  const fails = (args) => F.fails(args, F.SUP);
  const ask = (words) => qOf(F.sup(['ask', '--question', words, '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--recommendation', 'Yes', ...RATE]));
  const about = (q) => idOf(F.owner(['thread', 'new', 'Tell me more about this', '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]));
  const say = (T, words, env) => idOf(F.owner(['thread', 'say', T, '--', words], env));
  const status = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0].status;

  const qa = ask('Ship the pricing page this week?');
  const Ta = about(qa);
  F.sup(['thread', 'reply', Ta, 'It is ready. Ship it?', '--refs', `question:${qa}`]);
  await t.test('G2a answer --from-turn refuses a grant turn, saying to ask in the Inbox', () => {
    const ua = say(Ta, 'Yes, ship it', grantEnv(false));
    const e = fails(['answer', qa, 'Yes', '--from-turn', ua]);
    assert.match(e, NOT_RULING);
    assert.match(e, INBOX);
    assert.equal(status(qa), 'open', 'nothing recorded');
  });
  await t.test('G2j a turn with via and no owner_act (written by hand) is refused too', () => {
    const q = ask('Ship the docs page too?');
    const T = about(q);
    const u = raw(F, 'owner', { type: 'turn', thread: T, text: 'Yes, the docs page too', via: 'grant:g-x', via_label: LABEL }, justAfter(F, q));
    assert.match(fails(['answer', q, 'Yes', '--from-turn', u]), NOT_RULING);
    assert.equal(status(q), 'open');
  });
  await t.test('G2l a turn with via_label alone (written by hand) is refused too, as thread show names it (final-1 1)', () => {
    const q = ask('Ship the help page too?');
    const T = about(q);
    const u = raw(F, 'owner', { type: 'turn', thread: T, text: 'Yes, the help page too', via_label: LABEL }, justAfter(F, q));
    assert.match(F.owner(['thread', 'show', T]), /owner via Alex's laptop, not a ruling/);
    assert.match(fails(['answer', q, 'Yes', '--from-turn', u]), NOT_RULING);
    assert.equal(status(q), 'open');
  });
  await t.test('G2a+ answer --from-turn takes the same turn with owner-act=1, as today', () => {
    F.sup(['answer', qa, 'Yes', '--from-turn', say(Ta, 'Yes, ship it now', grantEnv(true))]);
    assert.equal(status(qa), 'answered');
  });

  const A = F.approval();
  const Tg = about(A.question);
  F.sup(['thread', 'reply', Tg, 'It is sound. Approve it?', '--refs', `question:${A.question}`]);
  await t.test('G2b goal decide --from-turn refuses a grant turn', () => {
    assert.match(fails(['goal', 'decide', A.goal, 'approve', '--from-turn', say(Tg, 'Approve it, then', grantEnv(false))]), NOT_RULING);
    assert.equal(status(A.question), 'open');
  });
  await t.test('G2b+ goal decide --from-turn takes owner-act=1', () => {
    F.sup(['goal', 'decide', A.goal, 'approve', '--from-turn', say(Tg, 'Approve it, then, really', grantEnv(true))]);
    assert.equal(status(A.question), 'answered');
  });

  const decision = (what) => idOf(F.sup(['decide', '--class', 'rename-column', '--', what]));
  const corrected = (id) => linesOf(F).some((l) => l.id === id && l.corrected);
  const D = decision('renamed the Owner column to Who');
  const Td = idOf(F.owner(['thread', 'new', 'About that rename', '--subject', JSON.stringify({ kind: 'item', ref: `decision:${D}` })]));
  await t.test('G2c correct --from-turn refuses a grant turn', () => {
    const ud = say(Td, 'That was the wrong name: keep Owner', grantEnv(false));
    assert.match(fails(['correct', D, '--from-turn', ud, '--said', 'That was the wrong name: keep Owner']), NOT_RULING);
    assert.equal(corrected(D), false);
  });
  await t.test('G2c+ correct --from-turn takes owner-act=1, as today', () => {
    const ud1 = say(Td, 'Wrong name: keep Owner please', grantEnv(true));
    F.sup(['correct', D, '--from-turn', ud1, '--said', 'Wrong name: keep Owner please']);
    assert.equal(corrected(D), true);
  });

  // a production remediation the owner said no to: thread ask --turn --owner-said lifts the hold with
  // a whole clause of their later turn (as test/turn-authority.correct.test.mjs sets it up)
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"resume_command":', `"remediations": { "restart-web": { "kind": "restart", "script": "project/remediations/restart.mjs", "sha": "${'a'.repeat(40)}" } }, "resume_command":`));
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'a remediation'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const rem = ['--class', 'production-remediation', '--blocks', 'remediation:restart-web', '--recommendation', 'restart it'];
  const Tr = idOf(F.owner(['thread', 'new', '--title', 'Restart', '--', 'Restart it.']));
  F.owner(['answer', qOf(F.sup(['ask', '--question', 'Restart web?', ...rem])), 'no']);
  const lift = (u, said) => ['thread', 'ask', Tr, '--turn', u, '--question', 'Restart web again?', ...rem, '--owner-said', said];
  await t.test('G2d thread ask --turn <it> --owner-said refuses a grant turn', () => {
    const ur = say(Tr, 'Restart it now, the fix is in.', grantEnv(false));
    assert.match(fails(lift(ur, 'Restart it now, the fix is in.')), NOT_RULING);
  });
  await t.test('G2d+ thread ask --turn --owner-said takes owner-act=1, as today', () => {
    const ur1 = say(Tr, 'Restart it now, the fix is really in.', grantEnv(true));
    assert.match(F.sup(lift(ur1, 'Restart it now, the fix is really in.')), /q-\d{8}-\d{9}-/);
  });

  // a grant turn holding the words, its whitespace other than the quote's
  const chatWords = 'Ship it, the pricing page is fine';
  const Tc = idOf(F.owner(['thread', 'new', 'Chat words', '--', `I looked:  Ship it,\n  the pricing   page is fine by me`], grantEnv(false)));
  const qc = ask('Is the pricing page fine?');
  await t.test('G2e answer --from-chat refuses words contained (whitespace collapsed) in a recent grant turn, saying to ask in the Inbox', () => {
    const e = fails(['answer', qc, 'Yes', '--from-chat', '--said', chatWords]);
    assert.match(e, NOT_RULING);
    assert.match(e, INBOX);
    assert.equal(status(qc), 'open');
  });
  // a second goal up for approval, as the fixture's approval() makes one, at its own priority
  const B2 = (() => {
    const from = idOf(F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the second goal came from']));
    const g = idOf(F.sup(['goal', 'add', '--title', 'Self-serve invoices', '--outcome', 'admins invoice alone', '--measure', 'self-serve invoices', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'invoices work', 'prices defined', '--priority', '3', '--from', from]));
    F.sup(['goal', 'reading', g, '--run']);
    F.sup(['goal', 'set', g, '--milestones', JSON.stringify([{ title: 'Invoices on file', target: 40, by: '2027-01-31', preconditions: [1], tickets: 4 }, { title: 'Self-serve prices', target: 80, preconditions: [2], tickets: 6 }])]);
    const q = qOf(F.sup(['ask', '--kind', 'goal-approval', '--goal', g, '--question', 'Approve self-serve invoices, built as the design describes?', '--links', JSON.stringify([{ title: 'The approach', path: 'docs/devteam/project/designs/self-serve-billing.md', ref: 'main' }])]));
    return { goal: g, question: q };
  })();
  const D2 = decision('split kit-09 into two tickets');
  await t.test('G2e goal decide --from-chat refuses them', () => {
    const e = fails(['goal', 'decide', B2.goal, 'approve', '--from-chat', '--said', chatWords]);
    assert.match(e, NOT_RULING);
    assert.match(e, INBOX);
    assert.equal(status(B2.question), 'open', 'the goal is not decided (task-4 F4)');
  });
  await t.test('G2e correct --from-chat refuses them', () => {
    const e = fails(['correct', D2, '--from-chat', '--said', chatWords]);
    assert.match(e, NOT_RULING);
    assert.match(e, INBOX);
    assert.equal(corrected(D2), false);
  });
  await t.test('G2e ask --owner-said refuses them', () => {
    const e = fails(['ask', '--question', 'Roll back the release now?', '--owner-said', chatWords, ...RATE]);
    assert.match(e, NOT_RULING);
    assert.match(e, INBOX);
    assert.ok(!linesOf(F).some((l) => l.type === 'question' && l.question === 'Roll back the release now?'), 'no question is written (task-4 F4)');
  });
  await t.test('G2f words in no grant turn are accepted as today (answer, goal decide, correct --from-chat)', () => {
    F.sup(['answer', qc, 'Yes', '--from-chat', '--said', 'Yes, it is fine as it is']);
    F.sup(['goal', 'decide', B2.goal, 'approve', '--from-chat', '--said', 'go ahead with the invoices']);
    F.sup(['correct', D2, '--from-chat', '--said', 'That was the wrong name, sorry']);
    assert.deepEqual([status(qc), status(B2.question), corrected(D2)], ['answered', 'answered', true]);
  });
  await t.test('G2g the same words in an owner_act true turn, or an owner_act false one 8 days old, are accepted; 6 days old refuses', () => {
    const old = 'Roll the banner out to everyone';
    F.hand('owner', { type: 'turn', thread: Tc, text: old, via: 'grant:g-x', via_label: LABEL, owner_act: false }, 8 * DAY);
    const recent = 'Turn the dark mode on by default';
    F.hand('owner', { type: 'turn', thread: Tc, text: recent, via: 'grant:g-x', via_label: LABEL, owner_act: false }, 6 * DAY);
    say(Tc, 'Make the banner blue for everyone', grantEnv(true));
    const qo = ask('Roll the banner out?');
    F.sup(['answer', qo, 'Yes', '--from-chat', '--said', old]);
    const qb = ask('Make the banner blue?');
    F.sup(['answer', qb, 'Yes', '--from-chat', '--said', 'Make the banner blue for everyone']);
    assert.deepEqual([status(qo), status(qb)], ['answered', 'answered']);
    const qr = ask('Dark mode by default?');
    assert.match(fails(['answer', qr, 'Yes', '--from-chat', '--said', recent]), NOT_RULING);
  });
  await t.test('G2m a slip of punctuation or quotes at the ends of the quote is refused too (final-1b 1)', () => {
    say(Tc, 'Merge it now!', grantEnv(false));
    const q = ask('Merge it now?');
    for (const words of ['Merge it now.', '"Merge it now"', 'merge it now?!']) assert.match(fails(['answer', q, 'Yes', '--from-chat', '--said', words]), NOT_RULING, words);
    assert.equal(status(q), 'open');
  });
  await t.test('G2m a quote of an emoji or punctuation alone is matched as quoted, not trimmed to nothing (final-2b 1)', () => {
    say(Tc, '\u{1F44D}', grantEnv(false));
    say(Tc, 'Really?!', grantEnv(false));
    const q = ask('Go with the blue one?');
    for (const words of ['\u{1F44D}', '?!']) assert.match(fails(['answer', q, 'Yes', '--from-chat', '--said', words]), NOT_RULING, words);
    assert.equal(status(q), 'open');
  });
  await t.test('G2m the trim keeps a combining mark: the owner\'s "h\u0101n" (\u0939\u093e\u0901) is not the computer\'s "h\u0101 h\u0101" (final-2 1)', () => {
    say(Tc, '\u0939\u093e \u0939\u093e', grantEnv(false));
    const q = ask('Ship the Hindi page?');
    F.sup(['answer', q, 'Yes', '--from-chat', '--said', '\u0939\u093e\u0901']);
    assert.equal(status(q), 'answered');
  });
  await t.test('G2h the words as the pane shows them or as thread show does, case and curly quotes folded, are refused', () => {
    // U+200E between two words: a space in the pane line, nothing in thread show
    say(Tc, 'Merge\u200ethe billing branch; Don\u2019t wait for QA', grantEnv(false));
    const q = ask('Merge the billing branch?');
    for (const words of ['Merge the billing branch', 'Mergethe billing branch', "don't wait for qa"]) assert.match(fails(['answer', q, 'Yes', '--from-chat', '--said', words]), NOT_RULING, words);
    assert.equal(status(q), 'open');
    // U+200B, which neither the pane nor thread show changes: read as nothing
    say(Tc, 'Close\u200bthe old invoices', grantEnv(false));
    const q2 = ask('Close the old invoices?');
    assert.match(fails(['answer', q2, 'Yes', '--from-chat', '--said', 'Closethe old invoices']), NOT_RULING);
    // U+034F (a combining grapheme joiner, not Cf) between two words, and a decomposed letter quoted composed
    say(Tc, 'Archive\u034fthe caf\u0065\u0301 menu', grantEnv(false));
    const q3 = ask('Archive the menu?');
    assert.match(fails(['answer', q3, 'Yes', '--from-chat', '--said', 'Archivethe caf\u00e9 menu']), NOT_RULING);
    // spec-4 F1: U+034F between a letter and its accent; the quote has the letter composed
    say(Tc, 'Reprint the r\u0065\u034f\u0301sum\u0065\u0301 cards', grantEnv(false));
    const q4 = ask('Reprint the cards?');
    assert.match(fails(['answer', q4, 'Yes', '--from-chat', '--said', 'Reprint the r\u00e9sum\u00e9 cards']), NOT_RULING);
  });
  await t.test('G2i a match is by whole words: "ok" is not in "looked"', () => {
    const q = ask('Is that ok?');
    F.sup(['answer', q, 'Yes', '--from-chat', '--said', 'ok']);
    assert.equal(status(q), 'answered');
  });
  await t.test('G2i nor in "book" or "okay": a word boundary at each end (each half of it, Task 7)', () => {
    say(Tc, 'Read the book first', grantEnv(false));
    say(Tc, 'okay then', grantEnv(false));
    const q = ask('Is it ok now?');
    F.sup(['answer', q, 'Yes', '--from-chat', '--said', 'ok']);
    assert.equal(status(q), 'answered');
  });
});

// ---- G2k: a declined job's re-ask (task-3 review F1): a grant turn never lifts the owner's no ----
test("G2k: thread ask --turn on a declined recurring job refuses a grant turn; owner-act=1 lifts it, as today", { timeout: 120000 }, async (t) => {
  const T = recurringSetup('grant-mark-reask');
  t.after(() => T.done());
  declined(T, { recurring: { disk: DISK } });
  const { t: thread } = ownerThread(T);
  const turn = (ownerAct, ms) => raw(T, 'owner', { type: 'turn', thread, text: 'Ask me about the disk again', via: 'grant:g-x', via_label: LABEL, owner_act: ownerAct }, Date.now() + ms);
  await t.test('G2k a grant turn is refused, saying to ask in the Inbox', () => {
    const r = threadAsk(T, thread, { recurring: { disk: DISK } }, ['--turn', turn(false, 3000)]);
    refused(r, NOT_RULING);
    assert.match(r.text, INBOX);
  });
  await t.test('G2k+ the same turn with owner-act=1 lifts the no, as today', () => {
    passes(threadAsk(T, thread, { recurring: { disk: DISK } }, ['--turn', turn(true, 4000)]));
  });
});

// ---- G3: an answered detail question's --from-turn (detailReanswer) refuses a grant turn ----
test('G3: answer --from-turn on an answered detail question refuses a grant turn; owner-act=1 records it', { timeout: 120000 }, async (t) => {
  const F = threadsFixture('grant-mark-detail');
  t.after(() => F.done());
  F.sup(['ticket', 'add', 'web-01-save', '--json', JSON.stringify({ title: 'web-01-save', feature: 'chores', component: 'web', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/**'], done_when: ['its suite passes in CI'], notes: 'n' })]);
  const q = qOf(F.sup(['ask', '--detail', '--ticket', 'web-01-save', ...RATE, '--question', 'Should the save button read "Save" or "Store"?', '--recommendation', 'Save']));
  F.owner(['answer', q, '--choice', 'Save']);
  const T = idOf(F.owner(['thread', 'new', '--title', 'The save button', '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` }), '--', 'About the button']));
  const answers = () => linesOf(F).filter((l) => l.id === q && l.by === 'owner' && l.op === 'set').length;
  await t.test('G3a detailReanswer refuses a grant turn and writes no answer', () => {
    const n = answers();
    const u = idOf(F.owner(['thread', 'say', T, '--', 'Actually make it Store'], grantEnv(false)));
    assert.match(F.fails(['answer', q, 'Store', '--from-turn', u], F.SUP), NOT_RULING);
    assert.equal(answers(), n, 'no answer line written');
  });
  await t.test('G3b owner-act=1 records the new answer, as today', () => {
    const n = answers();
    const u1 = idOf(F.owner(['thread', 'say', T, '--', 'Actually make it Store, yes'], grantEnv(true)));
    F.sup(['answer', q, 'Store', '--from-turn', u1]);
    assert.equal(answers(), n + 1);
  });
});

// ---- G4: the pane line names the computer (the supervisor's and the responder's), flattened ----
test('G4: the pane line for a grant turn says via <computer>, not a ruling; a turn with no mark is typed as today', { skip: hasTmux ? false : 'no tmux', timeout: 200000 }, async (t) => {
  const R = routingFixture('grant-mark-pane');
  const { P } = R;
  t.after(() => { R.down(); R.done(); });
  const say = (T, words, env) => { const r = R.run(['thread', 'say', T, '--', words], env); assert.equal(r.status, 0, r.err); };
  const { T: T1, U: U1 } = R.thread('To the supervisor');
  const T2s = [];
  await t.test("G4a the supervisor's pane: [devteam thread <t> from owner via <computer>, not a ruling]", () => {
    say(T1, 'From the laptop', grantEnv(false));
    assert.ok(R.reaches(P.typed, new RegExp(`\\[devteam thread ${T1} from owner via Alex's laptop, not a ruling\\] From the laptop \\(whole\\) — devteam\\.mjs thread show ${T1}`)), P.typed());
  });
  await t.test("G4h a typed grant turn's typed_at stamp is written, and carries no mark", () => {
    const r = R.run(['thread', 'say', T1, '--', 'Stamp this one'], grantEnv(false));
    assert.equal(r.status, 0, r.err);
    const U = idOf(r.out);
    assert.ok(R.reaches(P.typed, /Stamp this one \(whole\)/), P.typed());
    let set;
    assert.ok(R.reaches(() => { set = R.raw(U).find((l) => l.op === 'set' && l.typed_at); return set ? 'y' : ''; }, /y/), 'no typed_at stamp was written');
    assert.deepEqual(['via', 'via_label', 'owner_act'].filter((k) => k in set), []);
  });
  await t.test('G4b owner-act=1: via <computer>, and no "not a ruling"', () => {
    say(T1, 'Ship it', grantEnv(true));
    assert.ok(R.reaches(P.typed, new RegExp(`\\[devteam thread ${T1} from owner via Alex's laptop\\] Ship it \\(whole\\)`)), P.typed());
  });
  await t.test('G4c no mark: typed exactly as today', () => {
    say(T1, 'From the box', {});
    assert.ok(R.reaches(P.typed, new RegExp(`\\[devteam thread ${T1} from owner\\] From the box \\(whole\\) — devteam\\.mjs thread show ${T1}`)), P.typed());
  });
  await t.test('G4d a label holding ESC and U+202E is typed flattened: no ESC, no bidi override', () => {
    say(T1, 'Odd label', grantEnv(false, 'Alex\u001b[2Jlaptop\u202e'));
    assert.ok(R.reaches(P.typed, new RegExp(`\\[devteam thread ${T1} from owner via Alex \\[2Jlaptop, not a ruling\\] Odd label`)), JSON.stringify(P.typed().slice(-300)));
    assert.ok(!P.typed().includes('\u001b') && !P.typed().includes('\u202e'), 'an ESC or a bidi override was typed');
  });
  await t.test('G4f thread show (plain) prints owner via <computer>, not a ruling, flattened', () => {
    const shown = R.owner(['thread', 'show', T1]);
    assert.match(shown, /owner via Alex's laptop, not a ruling \(u-/);
    assert.match(shown, /owner via Alex's laptop \(u-/, 'owner-act=1: via <computer> alone');
    assert.match(shown, /owner via Alex \[2Jlaptop, not a ruling \(u-/, 'the odd label flattened');
    assert.ok(!shown.includes('\u001b') && !shown.includes('\u202e'));
  });
  await t.test('G4i a turn with via and no via_label (written by hand) is named as a computer\'s, not a ruling (task-5 F2)', () => {
    raw(R, 'owner', { type: 'turn', thread: T1, text: 'Written by hand', via: 'grant:g-x', owner_act: false }, justAfter(R, U1));
    assert.match(R.owner(['thread', 'show', T1]), /owner via a computer, not a ruling \(u-[^)]*\)[^\n]*\n[^\n]*Written by hand/);
  });
  await t.test("G4e the responder's pane gets the same line", () => {
    R.up();
    // its first turn, so the responder is idle for it (a later one would queue behind the first)
    const made = R.run(['thread', 'new', '--title', 'To the responder', '--', 'From the laptop, again'], grantEnv(false));
    assert.equal(made.status, 0, made.err);
    const T2 = idOf(made.out);
    T2s.push(T2);
    assert.ok(R.reaches(R.typed, new RegExp(`\\[devteam thread ${T2} from owner via Alex's laptop, not a ruling\\] From the laptop, again`)), R.typed());
  });
  await t.test("G4g the responder's queue and a reply's answering lines name the computer", () => {
    const [T2] = T2s;
    // the responder is busy with T2's first turn, so this one waits in its queue
    say(T2, 'And one more thing', grantEnv(false));
    const resp = { DEVTEAM_ROLE: 'responder' };
    const q = R.run(['thread', 'list', '--waiting', '--responder'], resp);
    assert.equal(q.status, 0, q.err);
    assert.match(q.out, / via Alex's laptop, not a ruling "And one more thing"/);
    const r = R.run(['thread', 'reply', T2, 'On it'], resp);
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, /answering u-[^ ]+ \(owner via Alex's laptop, not a ruling\): "From the laptop, again"/);
  });
  await t.test('G4j artifact notes prints a note a computer posted as owner via <computer>, not a ruling (task-5 F1)', () => {
    const subject = { kind: 'artifact', slug: 'pricing', at: 'main', path: 'index.html', point: { x: 10, y: 10 } };
    const r = R.run(['thread', 'new', '--title', 'Button', '--subject', JSON.stringify(subject), '--', 'Make the button bold'], grantEnv(false));
    assert.equal(r.status, 0, r.err);
    const n = R.run(['artifact', 'notes', 'pricing']);
    assert.equal(n.status, 0, n.err);
    assert.match(n.out, /^owner via Alex's laptop, not a ruling \(u-[^)]*\) [^\n]*:\n  Make the button bold$/m);
  });
});

// ---- G6: the dashboard's thread draws <name> via <computer>, escaped ----
test('G6: the dashboard draws a grant turn\'s meta as <name> via <computer>, escaped; others as today', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const F = threadsFixture('grant-mark-draw');
  const T = idOf(F.owner(['thread', 'new', 'Drawn', '--', 'From the laptop'], grantEnv(false, '<b>Alex</b> laptop')));
  F.owner(['thread', 'say', T, '--', 'From the box']);
  F.owner(['thread', 'say', T, '--', 'Odd label'], grantEnv(false, 'Alex\u202elaptop'));
  // the dashboard listens before Chrome starts, so Chrome's own port can't take it (task-1 F1)
  const { dash: d, port } = await dashboardOnFreePort(F.old, F.env({}));
  const chrome = await openChrome();
  t.after(async () => { await chrome.close(); await d.stop(); F.done(); });
  const p = await chrome.newPage();
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#talk/${T}` });
  const got = await until(() => p.ev(`(() => { const m = [...document.querySelectorAll('.tl-turn.owner .meta')]; return m.length === 3 ? m.map((e) => ({ text: e.textContent, b: e.querySelectorAll('b').length })) : false; })()`).catch(() => false), 'the three turns');
  await t.test('G6a the grant turn reads "You via <computer>", the label as text', () => {
    assert.match(got[0].text, /^You via <b>Alex<\/b> laptop · /);
    assert.equal(got[0].b, 0, 'the label was drawn as markup');
  });
  await t.test('G6b a turn with no mark is drawn as today', () => {
    assert.match(got[1].text, /^You · /);
  });
  await t.test('G6c a label holding U+202E is drawn flattened: no bidi override on the page', () => {
    assert.match(got[2].text, /^You via Alex laptop · /);
    assert.ok(!got[2].text.includes('\u202e'));
  });
});

// ---- G7: supervisor.md says so ----
test('G7: supervisor.md §6 and §13 say a turn from a computer is never a ruling', async (t) => {
  const md = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/process/supervisor.md', import.meta.url), 'utf8');
  const section = (n) => md.split(/^## /m).find((s) => s.startsWith(`${n}. `)) ?? '';
  await t.test('G7a grep -c "not a ruling" is at least 2', () => {
    assert.ok(md.split('\n').filter((l) => l.includes('not a ruling')).length >= 2);
  });
  for (const n of [6, 13]) {
    await t.test(`G7b §${n} says a turn from a computer is not a ruling, and its answer is asked in the Inbox`, () => {
      assert.match(section(n), /from a computer[^\n]*not a ruling|not a ruling[^\n]*from a computer/);
      assert.match(section(n), /Inbox/);
    });
  }
});
