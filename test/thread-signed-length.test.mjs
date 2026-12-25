// kit-1611: an owner's signed thread turn the page allows is kept with the gateway's signature. The signature
// is kept on the turn line (IT-1) beside the words; it used to keep the whole signed press in base64, so the
// words were on the line about 2.3 times and a 2,000-byte turn (the page's cap, TURN_MAX) was refused as "too
// long to keep with the gateway's signature". The kept proof now holds the press with its words cut out, and a
// check rebuilds the signed bytes from the line's own text. Run with TMUX unset: the turns are routed to each
// thread's own session (owner_sessions on), which starts where a tmux is found and fails to start where none
// is; only what holds either way is asserted. S1 and S8 alone run with sessions on: the rest check the kept proof alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, write } from './lib/kit.mjs';
import { ownerTurnSignature } from '../cloud/gateway.mjs';
import { cliRead } from './lib/cli-source.mjs';

const LINE_MAX = 4096;
const RATE = ['--recommendation', 'Yes', '--stake', '1', '--urgency', '1'];
// 2,000 bytes of words full of quotation marks and line breaks (one in five characters), as the page takes them:
// within TURN_MAX bytes and within TURN_ENCODED_MAX (3,800) as the line escapes them
const WORDS = (mark) => {
  let s = `${mark} `;
  for (let i = 0; Buffer.byteLength(s) < 2000; i++) s += i % 5 === 4 ? (i % 10 === 4 ? '"' : '\n') : 'w';
  return `${s.slice(0, 1999)}.`;
};

function world(t, name, { sessions = false } = {}) {
  const F = threadsFixture(name);
  t.after(() => F.done());
  const pair = crypto.generateKeyPairSync('ed25519');
  const priv = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pub = path.join(F.base, 'thread-key.pub');
  fs.writeFileSync(pub, pair.publicKey.export({ type: 'spki', format: 'pem' }));
  const home = path.join(F.base, 'home');
  fs.mkdirSync(home, { recursive: true });
  const BOX = { HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pub };
  const PORT = 45161;
  write(path.join(F.old, 'docs/devteam/run/dashboard-port'), `${PORT}\n`);
  // S1: each owner turn to its thread's own session (routing rule 3), where only signed turns are typed
  if (sessions) {
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), owner_sessions: true, session_max_live: 8 }, null, 2)));
    F.g(['add', '-A', 'docs'], F.old); F.g(['commit', '-qm', 'sessions on'], F.old);
  }
  // the press as the gateway signs it (IT-2: its route in the bytes), handed to the command on stdin as the dashboard does
  const proofOf = (body, route) => {
    const h = ownerTurnSignature(priv, PORT, Buffer.from(body), Date.now(), undefined, [`route:${route}`]);
    return { port: PORT, ts: h['x-devteam-gateway-ts'], nonce: h['x-devteam-gateway-nonce'], sig: h['x-devteam-gateway-sig'], body: Buffer.from(body).toString('base64'), route };
  };
  const signed = (args, body, route) => F.run(F.old, args, { ...BOX, DEVTEAM_TURN_PROOF: 'stdin' }, JSON.stringify({ proof: proofOf(body, route) }));
  // the log's lines as written, each with its byte length
  const raw = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => ({ ...JSON.parse(l), bytes: Buffer.byteLength(`${l}\n`) })));
  const line = (id) => raw().find((l) => l.id === id && l.op === 'new');
  return { F, BOX, signed, raw, line, proofOf };
}
const SPOT = { kind: 'artifact', slug: 'viewer-a', at: 'main', anchor: { selector: '#pin-me', tag: 'button', text: 'Pin me' } };

test('signed length S1: a signed new thread, say and reopen at the page\'s 2,000 bytes, with a subject and a spot, are kept, each line within LINE_MAX', (t) => {
  const { F, BOX, signed, raw, line } = world(t, 'kit1611-s1', { sessions: true });
  // thread new about the goal (its subject), the words at the cap
  const W1 = WORDS('new');
  const GOAL = { kind: 'item', ref: `goal:${F.goal}` };
  const r1 = signed(['thread', 'new', '--title=Checkout', `--subject=${JSON.stringify(GOAL)}`, '--', W1], JSON.stringify({ title: 'Checkout', subject: GOAL, text: W1 }), 'thread-new');
  assert.equal(r1.status, 0, r1.err);
  const T = r1.out.split('\n')[0];
  const u1 = raw().find((l) => l.type === 'turn' && l.thread === T);
  assert.equal(u1.text, W1, 'the words kept whole');
  assert.deepEqual([u1.routed_to, typeof u1.proof?.sig, typeof line(T).proof?.sig], ['session', 'string', 'string'], 'both lines signed, the turn for its session');
  assert.ok(u1.bytes <= LINE_MAX && line(T).bytes <= LINE_MAX, `each line within LINE_MAX: ${u1.bytes}, ${line(T).bytes}`);
  const cut = (l) => [typeof l.proof?.press, 'body' in (l.proof ?? {})];
  assert.deepEqual([cut(line(T)), cut(u1)], [['object', false], ['object', false]], 'the thread line and its turn each keep the press cut, never the whole body');
  // thread new on a spot (a 301-byte subject), the same words: both lines hold the subject beside the proof's own
  // (its anchor's selector within its own 200-byte cap, the rest of the 301 in its text)
  const BIG = { ...SPOT, anchor: { ...SPOT.anchor, selector: `#pin-me${'x'.repeat(143)}`, text: '' } };
  BIG.anchor.text = 'p'.repeat(301 - Buffer.byteLength(JSON.stringify(BIG)));
  assert.equal(Buffer.byteLength(JSON.stringify(BIG)), 301);
  const W0 = WORDS('spot');
  const r0 = signed(['thread', 'new', '--title=Pin', `--subject=${JSON.stringify(BIG)}`, '--', W0], JSON.stringify({ title: 'Pin', subject: BIG, text: W0 }), 'thread-new');
  assert.equal(r0.status, 0, r0.err);
  const T0 = r0.out.split('\n')[0];
  const u0 = raw().find((l) => l.type === 'turn' && l.thread === T0);
  assert.deepEqual([u0.text, line(T0).subject, cut(line(T0)), cut(u0)], [W0, BIG, ['object', false], ['object', false]], 'kept on its spot, both lines signed and cut');
  assert.ok(u0.bytes <= LINE_MAX && line(T0).bytes <= LINE_MAX, `each line within LINE_MAX: ${u0.bytes}, ${line(T0).bytes}`);
  // thread say with a spot, the words at the cap, sent with a space before and a line break after (the page posts
  // them as typed; the dashboard trims them for the command, and the kept press holds what was trimmed)
  const W2 = WORDS('say');
  const r2 = signed(['thread', 'say', T, `--spot=${JSON.stringify(SPOT)}`, '--', W2], JSON.stringify({ id: T, text: ` ${W2}\n`, spot: SPOT }), 'thread-say');
  assert.equal(r2.status, 0, r2.err);
  const u2 = line(r2.out.split('\n')[0]);
  assert.deepEqual([u2.text, u2.spot, u2.routed_to, typeof u2.proof?.sig], [W2, SPOT, 'session', 'string'], 'kept with its spot and its signature');
  assert.deepEqual(u2.proof.press?.text, { lead: ' ', trail: '\n' }, 'the trimmed whitespace kept in the press, never the words');
  assert.ok(u2.bytes <= LINE_MAX, `within LINE_MAX: ${u2.bytes}`);
  // thread reopen with words, the same path
  assert.equal(F.run(F.old, ['thread', 'resolve', T], BOX).status, 0);
  const W3 = WORDS('reopen');
  const r3 = signed(['thread', 'reopen', T, '--', W3], JSON.stringify({ id: T, text: W3 }), 'thread-reopen');
  assert.equal(r3.status, 0, r3.err);
  const u3 = raw().find((l) => l.type === 'turn' && l.text === W3);
  assert.deepEqual([u3?.routed_to, typeof u3?.proof?.sig], ['session', 'string'], 'a reopen\'s words kept signed');
  assert.ok(u3.bytes <= LINE_MAX, `within LINE_MAX: ${u3.bytes}`);
  // and log-check takes every line
  const v = F.run(F.old, ['log-check']);
  assert.equal(v.status, 0, `${v.out}\n${v.err}`);
});

test('signed length S2: the kept signature still verifies and binds the turn\'s words by the line\'s own text, never a second copy', (t) => {
  const { F, BOX, signed, line } = world(t, 'kit1611-s2');
  const T = F.ok(F.old, ['thread', 'new', '--title', 'CI rules', '--', 'about the CI'], BOX).split('\n')[0];
  // words any kit keeps signed, with a mark no other field holds
  const MARK = 'zqxmarkzqx';
  const W = `Change CODEOWNERS, ${MARK}, and "the CI" workflow,\nplease. ${'More words here. '.repeat(30)}`.trim();
  const r = signed(['thread', 'say', T, '--', W], JSON.stringify({ id: T, text: W }), 'thread-say');
  assert.equal(r.status, 0, r.err);
  const U = r.out.split('\n')[0];
  const u = line(U);
  // no second copy: the proof holds the words neither as text nor in base64, and is far smaller than they are
  const kept = JSON.stringify(u.proof);
  const decoded = Object.values(u.proof).filter((x) => typeof x === 'string').map((x) => Buffer.from(x, 'base64').toString('utf8')).join('\n');
  assert.ok(!kept.includes(MARK) && !decoded.includes(MARK), `the proof holds the words again: ${kept.length} bytes`);
  assert.ok(Buffer.byteLength(kept) < Buffer.byteLength(W) / 2, `the proof is ${Buffer.byteLength(kept)} bytes beside ${Buffer.byteLength(W)} of words`);
  // it verifies against the gateway key and binds these words: thread ask --turn --paths takes only a turn the
  // gateway signed for its words (signedTurnProblem)
  const q = F.run(F.old, ['thread', 'ask', T, '--turn', U, '--paths', 'CODEOWNERS', '--question', 'Change CODEOWNERS as you asked?', '--goal', F.goal, ...RATE], { ...BOX, ...F.SUP });
  assert.equal(q.status, 0, `the kept signature binds: ${q.err}`);
});

// the ask a turn binds only when the gateway signed it for its words (thread ask --turn --paths runs signedTurnProblem)
const ask = (F, BOX, T, U, seen = U) => F.run(F.old, ['thread', 'ask', T, '--turn', U, '--seen-turn', seen, '--paths', 'CODEOWNERS', '--question', 'Change CODEOWNERS as you asked?', '--goal', F.goal, ...RATE], { ...BOX, ...F.SUP });

test('signed length S3: a turn whose words were changed after signing fails the check', (t) => {
  const { F, BOX, signed, line } = world(t, 'kit1611-s3');
  const T = F.ok(F.old, ['thread', 'new', '--title', 'CI rules', '--', 'about the CI'], BOX).split('\n')[0];
  const W = 'Change CODEOWNERS and the CI workflow, please.';
  const r = signed(['thread', 'say', T, '--', W], JSON.stringify({ id: T, text: W }), 'thread-say');
  assert.equal(r.status, 0, r.err);
  const U = r.out.split('\n')[0];
  const u = line(U);
  assert.equal(typeof u.proof?.press, 'object', 'kept with its words cut out');
  // the turn's words changed in place after signing (its line rewritten, the same id and nonce): the bytes rebuilt
  // from the line's text are not what the gateway signed
  const file = fs.readdirSync(F.logDir).map((f) => path.join(F.logDir, f)).find((f) => cliRead(fs.readFileSync, fs, f, 'utf8').includes(`"id":"${U}"`));
  fs.writeFileSync(file, cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').map((l) => (l.includes(`"id":"${U}"`) && JSON.parse(l).op === 'new' ? JSON.stringify({ ...JSON.parse(l), text: W.replace('CODEOWNERS', 'everything') }) : l)).join('\n'));
  const no = ask(F, BOX, T, U);
  assert.notEqual(no.status, 0, `changed words bind nothing: ${no.out}`);
  assert.match(no.err, /not the gateway's|other words than this turn's/);
});

test('signed length S4: a proof kept whole in base64, as every earlier kit kept it, still verifies; a press it can\'t read is refused', (t) => {
  const { F, BOX, proofOf } = world(t, 'kit1611-s4');
  const T = F.ok(F.old, ['thread', 'new', '--title', 'CI rules', '--', 'about the CI'], BOX).split('\n')[0];
  const W = 'Change CODEOWNERS for the CI, please.';
  // the turn line as an earlier kit wrote it: the press whole, in base64
  const p = proofOf(JSON.stringify({ id: T, text: W }), 'thread-say');
  const U = F.handAfter('owner', { type: 'turn', thread: T, text: W, proof: p });
  const q = ask(F, BOX, T, U);
  assert.equal(q.status, 0, `a base64 proof binds: ${q.err}`);
  // and a kept press that doesn't hold only whitespace where the words were cut is refused as unreadable
  const { body: _whole, ...rest } = proofOf(JSON.stringify({ id: T, text: W }), 'thread-say');
  const bad = F.hand('owner', { type: 'turn', thread: T, text: W, proof: { ...rest, press: { id: T, text: { lead: 'Change ' } } } }, 0);
  const no = ask(F, BOX, T, bad);
  assert.notEqual(no.status, 0, 'a press with words where they were cut binds nothing');
  assert.match(no.err, /its signed body can't be read/);
});

test('signed length S5: a press the line can\'t rebuild byte for byte keeps its body whole, and still verifies', (t) => {
  const { F, BOX, signed, line } = world(t, 'kit1611-s5');
  const T = F.ok(F.old, ['thread', 'new', '--title', 'CI rules', '--', 'about the CI'], BOX).split('\n')[0];
  const W = 'Change CODEOWNERS and the CI workflow, please.';
  // a body JSON.stringify wouldn't write (spaces after its colons): the same press, other bytes
  const body = `{"id": ${JSON.stringify(T)}, "text": ${JSON.stringify(W)}}`;
  const r = signed(['thread', 'say', T, '--', W], body, 'thread-say');
  assert.equal(r.status, 0, r.err);
  const U = r.out.split('\n')[0];
  const u = line(U);
  assert.deepEqual([typeof u.proof?.body, u.proof?.press], ['string', undefined], 'kept whole, in base64');
  assert.equal(Buffer.from(u.proof.body, 'base64').toString('utf8'), body, 'the bytes the gateway signed');
  const q = ask(F, BOX, T, U);
  assert.equal(q.status, 0, `it binds: ${q.err}`);
});

// ruling m-20261212-192850005: what is still refused (words the page takes, so full of quotation marks that they fit
// one line unsigned but not beside the signature) is refused up front, nothing written, saying in plain words to
// shorten the message
test('signed length S8: words that fit only unsigned are refused up front, nothing written, told to shorten', (t) => {
  const { F, BOX, signed, raw } = world(t, 'kit1611-s8', { sessions: true });
  const r0 = signed(['thread', 'new', '--title=Quotes', '--', 'About quoting.'], JSON.stringify({ title: 'Quotes', text: 'About quoting.' }), 'thread-new');
  assert.equal(r0.status, 0, r0.err);
  const T = r0.out.split('\n')[0];
  // 2,000 bytes, 3,650 as the line escapes them: within the page's TURN_MAX and TURN_ENCODED_MAX
  const W = `${'"'.repeat(1650)}${'q'.repeat(350)}`;
  const before = raw().length;
  const no = signed(['thread', 'say', T, '--', W], JSON.stringify({ id: T, text: W }), 'thread-say');
  assert.notEqual(no.status, 0, no.out);
  assert.equal(no.err, `devteam: That message is too long to keep with the gateway's signature, which a turn to this thread's agent always carries: shorten it by about ${no.err.match(/about ([\d,]+) characters/)?.[1]} characters. Nothing was saved.`);
  assert.equal(raw().length, before, 'nothing written');
  // the same words unsigned (a terminal's turn) fit one line: kept in the thread, as before
  const plain = F.run(F.old, ['thread', 'say', T, '--', W], BOX);
  assert.equal(plain.status, 0, plain.err);
  assert.ok(raw().some((l) => l.type === 'turn' && l.text === W && !l.proof), 'kept unsigned');
});

// final-1: every way a kept press, or the line beside it, can be changed after signing binds nothing. Each case
// rewrites the line in place (its id and nonce its own, so no reused-nonce check stands in for the one named).
test('signed length S9: a kept press forged after signing (title, subject, spot, time, whitespace, any proof field) binds nothing', (t) => {
  const { F, BOX, signed, line } = world(t, 'kit1611-s9');
  const GOAL = { kind: 'item', ref: `goal:${F.goal}` };
  const W = 'Change CODEOWNERS and the CI workflow, please.';
  const r1 = signed(['thread', 'new', '--title=CI rules', `--subject=${JSON.stringify(GOAL)}`, '--', W], JSON.stringify({ title: 'CI rules', subject: GOAL, text: W }), 'thread-new');
  assert.equal(r1.status, 0, r1.err);
  const T = r1.out.split('\n')[0];
  const snap = () => new Map(fs.readdirSync(F.logDir).map((f) => [path.join(F.logDir, f), cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8')]));
  const turnOf = (text) => [...snap().values()].join('\n').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.type === 'turn' && l.op === 'new' && l.text === text);
  const U = turnOf(W).id;
  const W2 = 'And CODEOWNERS for the docs, please.';
  const r2 = signed(['thread', 'say', T, `--spot=${JSON.stringify(SPOT)}`, '--', W2], JSON.stringify({ id: T, text: ` ${W2}\n`, spot: SPOT }), 'thread-say');
  assert.equal(r2.status, 0, r2.err);
  const V = r2.out.split('\n')[0];
  for (const id of [U, V]) assert.deepEqual([typeof line(id).proof?.press, line(id).proof?.body], ['object', undefined], 'a cut press');
  const before = snap();
  // the turn asked about after one line is changed, then the log put back: what the refusal says, or 'binds'
  const after = (turn, id, change) => {
    for (const [f, txt] of before) fs.writeFileSync(f, txt.split('\n').map((l) => {
      const o = l ? JSON.parse(l) : null;
      if (o?.id !== id || o.op !== 'new') return l;
      change(o);
      return JSON.stringify(o);
    }).join('\n'));
    const q = ask(F, BOX, T, turn, V);
    for (const f of fs.readdirSync(F.logDir)) if (!before.has(path.join(F.logDir, f))) fs.unlinkSync(path.join(F.logDir, f));
    for (const [f, txt] of before) fs.writeFileSync(f, txt);
    return q.status === 0 ? 'binds' : q.err.match(/doesn't hold \((.*?)\)/)?.[1] ?? q.err;
  };
  const NOT = "its signature is not the gateway's", BAD = 'its signature is malformed';
  const cases = [
    ['nothing changed: the first turn', U, U, () => {}, 'binds'],
    ['nothing changed: the say', V, V, () => {}, 'binds'],
    ['the title changed', U, T, (o) => { o.title = 'Other rules'; }, "the gateway signed another title than this thread's"],
    ['the subject changed', U, T, (o) => { o.subject = { kind: 'page', view: 'board' }; }, "the gateway signed another subject than this thread's"],
    ['the subject dropped', U, T, (o) => { delete o.subject; }, "the gateway signed another subject than this thread's"],
    ['the title changed in the press', U, U, (o) => { o.proof.press.title = 'Other rules'; }, NOT],
    ['the spot changed', V, V, (o) => { o.spot.anchor.text = 'Other'; }, "the gateway signed another spot than this turn's"],
    ['the spot dropped from the line and the press', V, V, (o) => { delete o.spot; delete o.proof.press.spot; }, NOT],
    ['the time moved an hour back', U, U, (o) => { o.at = new Date(Date.parse(o.at) - 3600000).toISOString(); }, 'its signature is too old'],
    ['the time moved an hour on', V, V, (o) => { o.at = new Date(Date.parse(o.at) + 3600000).toISOString(); }, 'its signature is too old'],
    ['a space moved from the press to the words', V, V, (o) => { o.text = ` ${o.text}`; delete o.proof.press.text.lead; }, "the gateway signed other words than this turn's"],
    ['a space added to the press', V, V, (o) => { o.proof.press.text.lead = '  '; }, NOT],
    ['the route changed', V, V, (o) => { o.proof.route = 'thread-new'; }, NOT],
    ['no route', V, V, (o) => { delete o.proof.route; }, NOT],
    ['no port', V, V, (o) => { delete o.proof.port; }, BAD],
    ['no ts', V, V, (o) => { delete o.proof.ts; }, BAD],
    ['no nonce', V, V, (o) => { delete o.proof.nonce; }, BAD],
    ['no sig', V, V, (o) => { delete o.proof.sig; }, BAD],
    ['no press', V, V, (o) => { delete o.proof.press; }, "its signed body can't be read"],
  ];
  assert.deepEqual(cases.map(([name, turn, id, change]) => [name, after(turn, id, change)]), cases.map(([name, , , , want]) => [name, want]));
});

// final-1: a box's capability (a live token for the owner's session) in a press's title, subject or spot is cut from
// the line's own fields; the kept press must not write it there in plain text. Such a proof keeps its body whole.
test('signed length S10: a box capability in a signed title, subject or spot is never written to the log in plain text', (t) => {
  const { F, BOX, signed, raw, line } = world(t, 'kit1611-s10');
  const cap = (c) => `/c/1789000000000.${c.repeat(16)}.${c.repeat(22)}`;
  const GONE = '[link removed]';
  const item = (quote) => ({ kind: 'item', ref: `goal:${F.goal}`, quote });
  const spot = (text) => ({ ...SPOT, anchor: { ...SPOT.anchor, text } });
  const W = 'Change CODEOWNERS and the CI workflow, please.';
  const kept = [];
  const start = (args, b) => {
    const r = signed(['thread', 'new', ...args, '--', W], JSON.stringify({ ...b, text: W }), 'thread-new');
    assert.equal(r.status, 0, r.err);
    const T = r.out.split('\n')[0];
    kept.push(line(T), raw().find((l) => l.type === 'turn' && l.thread === T));
    return T;
  };
  start([`--title=See ${GONE}`], { title: `See ${cap('a')}` });
  const T = start(['--title=Rules', `--subject=${JSON.stringify(item(GONE))}`], { title: 'Rules', subject: item(cap('b')) });
  const r = signed(['thread', 'say', T, `--spot=${JSON.stringify(spot(GONE))}`, '--', W], JSON.stringify({ id: T, text: W, spot: spot(cap('d')) }), 'thread-say');
  assert.equal(r.status, 0, r.err);
  kept.push(line(r.out.split('\n')[0]));
  const log = fs.readdirSync(F.logDir).map((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8')).join('\n');
  assert.deepEqual(['a', 'b', 'd'].filter((c) => log.includes(c.repeat(16))), [], 'capabilities in the log in plain text');
  assert.deepEqual(kept.map((l) => [typeof l.proof?.body, l.proof?.press]), kept.map(() => ['string', undefined]), 'each proof kept whole, in base64');
  // and the signature still verifies for the line as it was cut
  const q = ask(F, BOX, T, kept.at(-1).id);
  assert.equal(q.status, 0, `it binds: ${q.err}`);
});

// kit-1652: a link the title, subject and spot checks never see: in a field the kit ignores, nested past the depth
// uncapped walks (four deep), or used as a field's name (at the top or inside a field). Either keeps the press whole in base64, never in plain text.
test('signed length S11: a box capability nested four deep in an unknown field, or used as a field name, is never written to the log in plain text', (t) => {
  const { F, BOX, signed, raw, line } = world(t, 'kit1652-s11');
  const cap = (c) => `/c/1789000000000.${c.repeat(16)}.${c.repeat(22)}`;
  const W = 'Change CODEOWNERS and the CI workflow, please.';
  const kept = [];
  let T;
  for (const [title, extra] of [['Deep', { note: { a: { b: { c: cap('e') } } } }], ['Key', { [cap('f')]: 1, note: { [cap('h')]: 1 } }]]) {
    const r = signed(['thread', 'new', `--title=${title}`, '--', W], JSON.stringify({ title, ...extra, text: W }), 'thread-new');
    assert.equal(r.status, 0, r.err);
    T = r.out.split('\n')[0];
    const U = raw().find((l) => l.type === 'turn' && l.thread === T);
    kept.push(line(T), U);
    // the turn still verifies and binds its words
    const q = ask(F, BOX, T, U.id);
    assert.equal(q.status, 0, `it binds: ${q.err}`);
  }
  const log = fs.readdirSync(F.logDir).map((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8')).join('\n');
  assert.deepEqual(['e', 'f', 'h'].filter((c) => log.includes(c.repeat(16))), [], 'capabilities in the log in plain text');
  assert.deepEqual(kept.map((l) => [typeof l.proof?.body, l.proof?.press]), kept.map(() => ['string', undefined]), 'each proof kept whole, in base64');
  // a link typed in the words is the turn's own text, kept there once: the press is still kept cut, and binds
  const WL = `See ${cap('g')} for the CI, please.`;
  const r = signed(['thread', 'say', T, '--', WL], JSON.stringify({ id: T, text: WL }), 'thread-say');
  assert.equal(r.status, 0, r.err);
  const u = line(r.out.split('\n')[0]);
  assert.deepEqual([typeof u.proof?.press, 'body' in (u.proof ?? {})], ['object', false], 'a link in the words keeps the press cut');
  const q = ask(F, BOX, T, u.id, u.id);
  assert.equal(q.status, 0, `it binds: ${q.err}`);
});

// kit-1652 final-1 F1: a link escaped with five backslashes before each slash matches as a raw string, but not once
// JSON has doubled them; four deep, or as a key, it is caught on the raw key or value, and the press is kept whole too
test('signed length S12: a box capability escaped with five backslashes, nested four deep or used as a field name, is never written to the log in plain text', (t) => {
  const { F, BOX, signed, raw, line } = world(t, 'kit1652-s12');
  const B = '\\'.repeat(5);
  const cap = (c) => `${B}/c${B}/1789000000000.${c.repeat(16)}.${c.repeat(22)}`;
  const W = 'Change CODEOWNERS and the CI workflow, please.';
  const kept = [];
  for (const [title, extra] of [['Deep', { note: { a: { b: { c: cap('p') } } } }], ['Key', { note: { [cap('q')]: 1 } }]]) {
    const r = signed(['thread', 'new', `--title=${title}`, '--', W], JSON.stringify({ title, ...extra, text: W }), 'thread-new');
    assert.equal(r.status, 0, r.err);
    const T = r.out.split('\n')[0];
    const U = raw().find((l) => l.type === 'turn' && l.thread === T);
    kept.push(line(T), U);
    const q = ask(F, BOX, T, U.id);
    assert.equal(q.status, 0, `it binds: ${q.err}`);
  }
  const log = fs.readdirSync(F.logDir).map((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8')).join('\n');
  assert.deepEqual(['p', 'q'].filter((c) => log.includes(c.repeat(16))), [], 'escaped capabilities in the log in plain text');
  assert.deepEqual(kept.map((l) => [typeof l.proof?.body, l.proof?.press]), kept.map(() => ['string', undefined]), 'each proof kept whole, in base64');
});
