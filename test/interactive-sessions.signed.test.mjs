// IT-1 (interactive threads): the owner's own turns, signed. The box's gateway signs the owner's
// /api/thread-say and /api/thread-new (ownerTurnSignature, devteam-owner-turn-v1, the signer's role
// in the bytes; test/gateway-terminal.test.mjs holds the gateway's side), the dashboard puts the
// signature on thread say's stdin, and thread say keeps it on the turn line. thread ask --turn
// --paths binds such a turn and the exact paths it asked for; answer --from-turn on that question
// checks the signature again at the turn's own time, and refuses an unsigned turn (one any process
// ownerWriter lets through can write), a forged one and one off the box. validate takes proof on the
// owner's turn and refuses it on anyone else's line (interactive-sessions.roles.test.mjs). And
// merged-without-merge, widened: a commit pushed to main that no merge act landed is raised.
// IT-2: the gateway signs each turn's route (route:thread-say, -new, -reopen), so a press for one is
// refused as another. Run with TMUX unset: the last IT-2 subtest's sessions start where a tmux is found
// (kit.mjs's private server on CI) and fail to start where none is, and it asserts only what holds either way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, json, write, dashboardOnFreePort } from './lib/kit.mjs';
import { ownerTurnSignature, ownerSettingSignature } from '../cloud/gateway.mjs';
import { cliRead } from './lib/cli-source.mjs';

const RATE = ['--recommendation', 'Yes', '--stake', '1', '--urgency', '1'];

test('IT-1: signed owner turns, thread ask --turn --paths and answer --from-turn', async (t) => {
  const F = threadsFixture('it1-signed');
  t.after(() => F.done());
  const pair = crypto.generateKeyPairSync('ed25519');
  const priv = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pub = path.join(F.base, 'thread-key.pub');
  fs.writeFileSync(pub, pair.publicKey.export({ type: 'spki', format: 'pem' }));
  const other = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  // a HOME of its own: with DEVTEAM_BOX=off the kit then reads none of the machine's box files (run on
  // a box, its own gateway key among them), only the box this environment describes
  const home = path.join(F.base, 'home');
  fs.mkdirSync(home, { recursive: true });
  const BOX = { HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pub };
  // this checkout's dashboard port, as a dashboard started on it writes it
  const PORT = 45123;
  write(path.join(F.old, 'docs/devteam/run/dashboard-port'), `${PORT}\n`);
  // route: the post it was signed for, as the gateway signs it (IT-2), and as the kit keeps it on the line
  const proofOf = (body, { key = priv, port = PORT, ts = Date.now(), sign = ownerTurnSignature, route = 'thread-say' } = {}) => {
    const h = sign(key, port, Buffer.from(body), ts, undefined, [`route:${route}`]);
    return { port, ts: h['x-devteam-gateway-ts'], nonce: h['x-devteam-gateway-nonce'], sig: h['x-devteam-gateway-sig'], body: Buffer.from(body).toString('base64'), route };
  };
  // thread say exactly as the dashboard runs it for the press { id, text }, the signature on stdin
  const say = (T, text, proof, env = {}) => F.run(F.old, ['thread', 'say', T, '--', text], { ...BOX, ...env, ...(proof ? { DEVTEAM_TURN_PROOF: 'stdin' } : {}) }, proof ? JSON.stringify({ proof }) : undefined);
  const T = F.ok(F.old, ['thread', 'new', '--title', 'CI rules', '--', 'about the CI'], BOX).split('\n')[0];
  const WORDS = 'Change CODEOWNERS and the CI workflow, please.';
  const SUP = { ...BOX, ...F.SUP };
  const rawLines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const rawLine = (id) => rawLines().find((l) => l.id === id && l.op === 'new');
  // the owner's newest turn in T, which an answer from an older turn's clause has read (--seen-turn)
  const newestOwnerTurn = () => rawLines().filter((l) => l.type === 'turn' && l.thread === T && l.by === 'owner' && l.op === 'new').sort((a, b) => a.at.localeCompare(b.at)).pop().id;
  let signedU;

  await t.test('a signed turn: thread say checks the signature and keeps it on the turn line', () => {
    const body = JSON.stringify({ id: T, text: WORDS });
    const p = proofOf(body);
    const r = say(T, WORDS, p);
    assert.equal(r.status, 0, r.err);
    signedU = r.out.split('\n')[0];
    const line = rawLine(signedU);
    // kit-1611: the signature as the gateway made it, its press kept with the words cut out, which the line's own
    // text rebuilds to the bytes it signed
    const { body: signedBody, ...signedFields } = p;
    const { press, ...keptFields } = line.proof;
    assert.deepEqual(keptFields, signedFields, 'the signature as the gateway made it, on the turn line');
    assert.equal(JSON.stringify({ ...press, text: WORDS }), Buffer.from(signedBody, 'base64').toString('utf8'), "its press rebuilds the signed bytes from the line's words");
    // and log-check (validate) takes it
    const v = F.run(F.old, ['log-check']);
    assert.equal(v.status, 0, `${v.out}\n${v.err}`);
    // the same press again: taken already
    const again = say(T, WORDS, p);
    assert.notEqual(again.status, 0);
    assert.match(again.err, /that press was taken already/);
  });

  await t.test('IT-2: a turn with its spot is kept with its signature, or refused up front saying the spot is why: never kept unsigned', () => {
    // as the dashboard runs it for the press { id, text, spot }
    // a thread of its own, so the turns here are no other case's newest
    const T2 = F.ok(F.old, ['thread', 'new', '--title', 'Pointing', '--', 'about the viewer'], BOX).split('\n')[0];
    const sayAt = (text, spot, proof) => F.run(F.old, ['thread', 'say', T2, `--spot=${JSON.stringify(spot)}`, '--', text], { ...BOX, DEVTEAM_TURN_PROOF: 'stdin' }, JSON.stringify({ proof }));
    const small = { kind: 'artifact', slug: 'viewer-a', at: 'main', anchor: { selector: '#pin-me', tag: 'button', text: 'Pin me' } };
    const W1 = 'Make this one purple.';
    const ok1 = sayAt(W1, small, proofOf(JSON.stringify({ id: T2, text: W1, spot: small })));
    assert.equal(ok1.status, 0, ok1.err);
    const l1 = rawLine(ok1.out.split('\n')[0]);
    assert.deepEqual([l1.spot, typeof l1.proof?.sig], [small, 'string'], 'kept, with its spot and its signature');
    // the spot at its caps (its element's html near 1,024 bytes) and words the page takes: too long for one
    // log line twice over, so refused before anything is written, the spot named as the cause
    const big = { ...small, anchor: { ...small.anchor, text: 'p'.repeat(80), html: `<button id="pin-me">${'x'.repeat(980)}</button>` } };
    const W2 = 'Make this one much bigger, please. '.repeat(50).trim();
    const before = rawLines().length;
    const no = sayAt(W2, big, proofOf(JSON.stringify({ id: T2, text: W2, spot: big })));
    assert.notEqual(no.status, 0, no.out);
    assert.match(no.err, /too long to keep with the spot you pointed at and the gateway's signature: the spot's own parts .* take [\d,]+ bytes, kept twice\. Shorten your words by about [\d,]+ characters, or point at a smaller element\. Nothing was saved\./);
    assert.equal(rawLines().length, before, 'nothing written');
    assert.ok(!rawLines().some((l) => l.type === 'turn' && l.text === W2), 'no turn kept unsigned');
  });

  await t.test('thread say refuses a signature that is not the gateway\'s for this press', () => {
    const body = JSON.stringify({ id: T, text: 'Ship it.' });
    for (const [why, p, re] of [
      ['another key', proofOf(body, { key: other }), /not the gateway's/],
      ['another press', proofOf(JSON.stringify({ id: T, text: 'Ship it now.' })), /signed another press/],
      ['another dashboard', proofOf(body, { port: PORT + 1 }), /another dashboard/],
      ['too old', proofOf(body, { ts: Date.now() - 10 * 60000 }), /too old/],
      ['a Settings Save signature', proofOf(body, { sign: ownerSettingSignature }), /not the gateway's/],
    ]) {
      const r = say(T, 'Ship it.', p);
      assert.notEqual(r.status, 0, why);
      assert.match(r.err, re, why);
    }
  });

  await t.test('thread ask --turn --paths binds a signed turn and its paths; answer --from-turn --said settles it', () => {
    const q = F.ok(F.old, ['thread', 'ask', T, '--turn', signedU, '--paths', 'CODEOWNERS,.github/workflows/ci.yml', '--question', 'Change CODEOWNERS and the CI workflow as you asked?', '--goal', F.goal, ...RATE], SUP).split('\n')[0];
    assert.deepEqual(rawLine(q).paths, ['CODEOWNERS', '.github/workflows/ci.yml'], 'one list on the question line');
    // the whole turn won't do: a --paths question is settled by clauses of its turn
    const whole = F.run(F.old, ['answer', q, 'Yes', '--from-turn', signedU], SUP);
    assert.notEqual(whole.status, 0);
    assert.match(whole.err, /names paths .* with --said/);
    F.ok(F.old, ['answer', q, 'Yes', '--from-turn', signedU, '--said', WORDS], SUP);
    assert.equal(json(F.ok(F.old, ['questions', '--id', q, '--json'], SUP))[0].status, 'answered');
  });

  await t.test('--paths refuses a path outside the repo and an unsigned turn (one ownerWriter lets through); ask --paths alone is refused', () => {
    const bad = F.run(F.old, ['thread', 'ask', T, '--turn', signedU, '--paths', '../etc/passwd', '--question', 'That?', '--goal', F.goal, ...RATE], SUP);
    assert.match(bad.err, /--paths \.\.\/etc\/passwd: each is a path in the repo/);
    // the owner's terminal, or anything that passes ownerWriter: a turn with no signature
    const forged = say(T, 'Also change the lint config.', null);
    assert.equal(forged.status, 0, forged.err);
    const U = forged.out.split('\n')[0];
    const r = F.run(F.old, ['thread', 'ask', T, '--turn', U, '--paths', '.eslintrc.json', '--question', 'Change the lint config?', '--goal', F.goal, ...RATE], SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /only a turn the box's gateway signed for the owner binds paths, and this one doesn't hold \(it carries no signature/);
    assert.match(F.run(F.old, ['ask', '--paths', 'x', '--question', 'x?'], SUP).err, /ask --paths: the paths the owner asked for in a thread are bound in its thread/);
  });

  await t.test('answer --from-turn re-checks the turn: a forged, an unsigned, or an off-box turn is refused; one signed 10 minutes ago passes', () => {
    // a --paths question as thread ask writes one, on a signed turn: then copies of it bound to other turns
    const fresh = say(T, 'Change the deploy config too.', proofOf(JSON.stringify({ id: T, text: 'Change the deploy config too.' })));
    assert.equal(fresh.status, 0, fresh.err);
    const U0 = fresh.out.split('\n')[0];
    const q0 = F.ok(F.old, ['thread', 'ask', T, '--turn', U0, '--paths', 'render.yaml', '--question', 'Change the deploy config?', '--goal', F.goal, ...RATE], SUP).split('\n')[0];
    const qLine = rawLine(q0);
    // a turn written by hand with a proof, agoMs ago, then a copy of the question about it, asked after it
    let n = 0;
    // each with an id of its own: two written in one millisecond would share the one hand() makes
    const turnWith = (text, proof, agoMs) => { n += 1; return F.hand('owner', { id: `u-20261205-0000001${String(n).padStart(2, '0')}-owner`, type: 'turn', thread: T, text, ...(proof ? { proof } : {}) }, agoMs); };
    const questionAbout = (U) => {
      n += 1;
      const id = `q-20261205-0000000${String(n).padStart(2, '0')}-supervisor`;
      const { id: _, at, by, ...rest } = qLine;
      return F.hand('supervisor', { ...rest, id, about_turn: U, seen: U, question: `${qLine.question} (${n})` }, 1000 - n);
    };
    const said = (U, words) => F.run(F.old, ['answer', questionAbout(U), 'Yes', '--from-turn', U, '--said', words, '--seen-turn', newestOwnerTurn()], SUP);
    const W = 'Change render.yaml, please.';
    const body = JSON.stringify({ id: T, text: W });
    // signed 10 minutes ago, at the turn's own time: passes, though the signature is older than 2 minutes now
    const lateProof = proofOf(body, { ts: Date.now() - 10 * 60000 });
    const lateU = turnWith(W, lateProof, 10 * 60000);
    const late = said(lateU, W);
    assert.equal(late.status, 0, late.err);
    // forged: another key, words the gateway didn't sign, no proof at all, another thread, a nonce reused
    const cases = [
      ['another key', turnWith(W, proofOf(body, { key: other, ts: Date.now() - 5000 }), 5000), /not the gateway's/],
      ['other words', turnWith('Change everything, please.', proofOf(body, { ts: Date.now() - 5001 }), 5001), /other words than this turn's/],
      ['no proof', turnWith(W, null, 5002), /carries no signature/],
      ['another thread', turnWith(W, proofOf(JSON.stringify({ id: 't-20261205-000000000-owner', text: W }), { ts: Date.now() - 5003 }), 5003), /for another thread/],
      // IT-2: a spot the gateway signed that the turn doesn't carry
      ['another spot', turnWith(W, proofOf(JSON.stringify({ id: T, text: W, spot: { kind: 'artifact', slug: 'viewer-b', at: 'main', anchor: { selector: '#b' } } }), { ts: Date.now() - 5004 }), 5004), /another spot than this turn's/],
      ['a nonce reused', turnWith(W, lateProof, 10 * 60000 - 7), new RegExp(`its signature is ${lateU}'s too`)],
    ];
    for (const [why, U, re] of cases) {
      const words = why === 'other words' ? 'Change everything, please.' : W;
      const r = said(U, words);
      assert.notEqual(r.status, 0, why);
      assert.match(r.err, re, why);
      assert.match(r.err, /The owner answers it in the Inbox card/, why);
    }
    // off the box (no gateway): no turn is signed, so the owner's word falls back to the Inbox
    const U = turnWith(W, proofOf(body, { ts: Date.now() - 4000 }), 4000);
    const off = F.run(F.old, ['answer', questionAbout(U), 'Yes', '--from-turn', U, '--said', W, '--seen-turn', newestOwnerTurn()], { HOME: home, DEVTEAM_BOX: 'off', ...F.SUP });
    assert.notEqual(off.status, 0);
    assert.match(off.err, /runs off the box, with no gateway/);
  });

  // IT-2 (round 2): every owner turn to a thread's own session passes one gate at delivery, and keeps its
  // signature whole or is refused up front. Last here: it turns owner_sessions on for the rest of the file.
  await t.test('IT-2: a thread\'s own session is typed only signed owner turns; new, say and reopen keep the signature whole or are refused up front', () => {
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), owner_sessions: true, session_max_live: 8 }, null, 2)));
    F.g(['add', '-A', 'docs'], F.old); F.g(['commit', '-qm', 'sessions on'], F.old);
    const held = path.join(F.old, 'docs/devteam/run/held');
    const heldFor = (T) => (fs.existsSync(held) ? fs.readdirSync(held).filter((d) => d.includes(`session-${T}`)) : []);
    const signedEnv = { ...BOX, DEVTEAM_TURN_PROOF: 'stdin' };
    const newAt = (title, text, subject) => F.run(F.old, ['thread', 'new', `--title=${title}`, ...(subject ? [`--subject=${JSON.stringify(subject)}`] : []), '--', text], signedEnv, JSON.stringify({ proof: proofOf(JSON.stringify({ title, text, ...(subject ? { subject } : {}) }), { route: 'thread-new' }) }));
    const unchanged = (fn) => { const before = rawLines().length; const r = fn(); assert.equal(rawLines().length, before, `nothing written: ${r.out}`); return r; };
    const big = { kind: 'artifact', slug: 'viewer-a', at: 'main', anchor: { selector: '#pin-big', tag: 'button', text: 'p'.repeat(80), html: `<button id="pin-big">${'x'.repeat(980)}</button>` } };
    // thread new: one that fits keeps both lines signed, routed to the thread's own session
    const fit = newAt('Fits', 'Make this purple.', { ...big, anchor: { ...big.anchor, selector: '#pin-fit' } });
    assert.equal(fit.status, 0, fit.err);
    const T3 = fit.out.split('\n')[0];
    const u3 = rawLines().find((l) => l.type === 'turn' && l.thread === T3);
    assert.deepEqual([u3.routed_to, typeof u3.proof?.sig, typeof rawLine(T3).proof?.sig], ['session', 'string', 'string'], 'both lines signed');
    // with a spot (spot 1) at its caps and words the page takes: refused naming the spot, nothing written (kit-1611:
    // the words are kept once, so it takes 2,000 bytes of them, 3,000 as the line escapes them, beside the spot)
    const W9 = `${'"'.repeat(1000)}${'c'.repeat(1000)}`;
    const spotNo = unchanged(() => newAt('Too long', W9, big));
    assert.notEqual(spotNo.status, 0);
    assert.match(spotNo.err, /too long to keep with the spot you pointed at and the gateway's signature.*Nothing was saved\./);
    // with no spot: words the page takes that don't fit one line with the signature, refused the same way (kit-1611:
    // the words kept once, it takes them escaped near TURN_ENCODED_MAX, 1,800 quotation marks)
    const W19 = `${'"'.repeat(1800)}${'d'.repeat(200)}`;
    const plainNo = unchanged(() => newAt('Too long too', W19));
    assert.notEqual(plainNo.status, 0);
    assert.match(plainNo.err, /too long to keep with the gateway's signature, which a turn to this thread's agent always carries.*Nothing was saved\./);
    assert.ok(!rawLines().some((l) => [W9, W19].includes(l.text)), 'no turn kept unsigned');
    // say with no spot (fix 4's other half): the same refusal
    const sayNo = unchanged(() => say(T3, W19, proofOf(JSON.stringify({ id: T3, text: W19 }))));
    assert.notEqual(sayNo.status, 0);
    assert.match(sayNo.err, /too long to keep with the gateway's signature, which a turn to this thread's agent always carries/);
    // a direct unsigned owner turn (a terminal, the hub, MCP): kept in the thread, never typed or held for its session
    const direct = F.run(F.old, ['thread', 'say', T3, '--', 'Unsigned words.'], BOX);
    assert.equal(direct.status, 0, direct.err);
    assert.match(direct.out, /not delivered: this thread's agent is typed only the owner's turns the gateway signed, and this one isn't \(it carries no signature/);
    assert.ok(rawLines().some((l) => l.type === 'turn' && l.text === 'Unsigned words.'), 'kept in the thread');
    const heldBefore = heldFor(T3).flatMap((d) => fs.readdirSync(path.join(held, d)));
    assert.ok(!heldBefore.some((f) => cliRead(fs.readFileSync, fs, path.join(held, heldFor(T3)[0], f), 'utf8').includes('Unsigned words')), 'not held for its session');
    // reopen with words: the gateway signs it as it signs say; unsigned, it is never delivered to the session
    const reopenAt = (T, text, proof) => F.run(F.old, ['thread', 'reopen', T, '--', text], proof ? signedEnv : BOX, proof ? JSON.stringify({ proof }) : undefined);
    const close = (T) => { const r = F.run(F.old, ['thread', 'resolve', T], BOX); assert.equal(r.status, 0, r.err); };
    close(T3);
    // the route is in the signed bytes: a say's signature is never good for a reopen, nor a reopen's for a say
    const RX = 'Crossed routes.';
    const crossed = unchanged(() => reopenAt(T3, RX, proofOf(JSON.stringify({ id: T3, text: RX }))));
    assert.notEqual(crossed.status, 0);
    assert.match(crossed.err, /the gateway's signature on this turn doesn't hold: its signature is not the gateway's/);
    const R1 = 'Reopened: one more thing.';
    const ro = reopenAt(T3, R1, proofOf(JSON.stringify({ id: T3, text: R1 }), { route: 'thread-reopen' }));
    assert.equal(ro.status, 0, ro.err);
    const r1 = rawLines().find((l) => l.type === 'turn' && l.text === R1);
    assert.deepEqual([r1.routed_to, typeof r1.proof?.sig, r1.proof?.route], ['session', 'string', 'thread-reopen'], 'a reopen\'s words, signed for a reopen');
    // the gate's words only: where no tmux is found the session itself can't start
    assert.doesNotMatch(ro.out, /typed only the owner's turns/, ro.out);
    const sayX = unchanged(() => say(T3, RX, proofOf(JSON.stringify({ id: T3, text: RX }), { route: 'thread-reopen' })));
    assert.notEqual(sayX.status, 0);
    assert.match(sayX.err, /the gateway's signature on this turn doesn't hold: its signature is not the gateway's/);
    close(T3);
    const R2 = 'Reopened again, unsigned.';
    const ru = reopenAt(T3, R2, null);
    assert.equal(ru.status, 0, ru.err);
    assert.match(ru.out, /not delivered: this thread's agent is typed only the owner's turns the gateway signed/);
    close(T3);
    // and a reopen too long for its signature: refused, the thread left closed
    const roNo = unchanged(() => reopenAt(T3, W19, proofOf(JSON.stringify({ id: T3, text: W19 }), { route: 'thread-reopen' })));
    assert.notEqual(roNo.status, 0);
    assert.match(roNo.err, /too long to keep with the gateway's signature/);
    assert.equal(JSON.parse(F.ok(F.old, ['thread', 'show', T3, '--json'], BOX)).status, 'resolved', 'left closed');
  });
});

// IT-2: the dashboard's hop for a reopen (dashRoutesOwner): the gateway's headers on a /api/thread-reopen
// post go on thread reopen's stdin, and the reopened turn keeps the signature, named for its route; a
// say's signature posted as a reopen is refused there, nothing written
test('IT-2: the dashboard passes a reopen\'s signature on, and never a say\'s as one', async (t) => {
  const F = threadsFixture('it2-reopen-hop');
  const dashes = [];
  t.after(async () => { for (const d of dashes) await d.stop(); F.done(); });
  const pair = crypto.generateKeyPairSync('ed25519');
  const priv = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pub = path.join(F.base, 'thread-key.pub');
  fs.writeFileSync(pub, pair.publicKey.export({ type: 'spki', format: 'pem' }));
  const home = path.join(F.base, 'home');
  fs.mkdirSync(home, { recursive: true });
  const BOX = { HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pub };
  const T = F.ok(F.old, ['thread', 'new', '--title', 'The hop', '--', 'about the hop'], BOX).split('\n')[0];
  F.ok(F.old, ['thread', 'resolve', T], BOX);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env(BOX));
  dashes.push(dash);
  const B = `http://127.0.0.1:${port}`;
  const turns = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'turn' && l.thread === T && l.op === 'new');
  const post = async (text, route) => {
    const body = JSON.stringify({ id: T, text });
    const sig = ownerTurnSignature(priv, port, Buffer.from(body), Date.now(), undefined, [`route:${route}`]);
    const r = await fetch(`${B}/api/thread-reopen`, { signal: AbortSignal.timeout(60000), method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin', ...sig }, body });
    return { status: r.status, text: await r.text(), nonce: sig['x-devteam-gateway-nonce'] };
  };
  const n0 = turns().length;
  const crossed = await post('Signed as a say.', 'thread-say');
  assert.notEqual(crossed.status, 200, crossed.text);
  assert.match(crossed.text, /signature on this turn doesn't hold: its signature is not the gateway's/);
  assert.equal(turns().length, n0, 'nothing written');
  const ok = await post('Signed as a reopen.', 'thread-reopen');
  assert.equal(ok.status, 200, ok.text);
  const u = turns().find((l) => l.text === 'Signed as a reopen.');
  assert.deepEqual([u?.proof?.nonce, u?.proof?.port, u?.proof?.route], [ok.nonce, port, 'thread-reopen'], 'the turn keeps the signature the gateway made for a reopen');
});

test('IT-1: merged-without-merge, widened: a commit pushed to main that no merge act landed is raised', () => {
  const F = threadsFixture('it1-pushed-main');
  try {
    // three minutes on: past the grace a merge just made gets (kit-808)
    const LATE = { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + 180000;`)}` };
    // a process of its own, so it reads NODE_OPTIONS (as test/lib/kit.mjs's late does)
    const raised = () => {
      const r = spawnSync(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'metrics', '--json'], { cwd: F.old, env: { ...F.env({}), ...LATE }, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return json(r.stdout).findings.filter((x) => x.kind === 'merged-without-merge');
    };
    const before = new Set(raised().map((x) => x.subject));
    // in a later second than the commit that brought the check (commit times are whole seconds, and
    // one in the same second counts as the history before it)
    const tokenAt = Number(F.g(['log', '-1', '--format=%ct'], F.old));
    while (Math.floor(Date.now() / 1000) <= tokenAt) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    write(path.join(F.old, 'pushed.txt'), 'straight to main\n');
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'a push to main'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const sha = F.g(['rev-parse', 'HEAD'], F.old);
    const now = raised().filter((x) => !before.has(x.subject));
    assert.deepEqual(now.map((x) => x.subject), [`home:${sha.slice(0, 12)}`]);
    assert.match(now[0].detail, /main has commit [0-9a-f]{12}, no merge, that no merge act landed \(a push to main\)/);
  } finally { F.done(); }
});

test('IT-1: the owner-turn bytes take later fields after the role (IT-3\'s merge:), and with none are the v1 bytes', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const body = '{"thread":"t-20261205-000000000-x","words":"merge it"}';
  const hash = crypto.createHash('sha256').update(body).digest('hex');
  const ok = (h, msg) => crypto.verify(null, Buffer.from(msg), publicKey, Buffer.from(h['x-devteam-gateway-sig'], 'base64url'));
  const v1 = ownerTurnSignature(pem, 4999, body, 1000, 'n1');
  assert.ok(ok(v1, `devteam-owner-turn-v1\n4999\nowner\n1000\nn1\n${hash}`));
  const withMerge = ownerTurnSignature(pem, 4999, body, 1000, 'n1', ['merge:12 abcdef0']);
  assert.ok(ok(withMerge, `devteam-owner-turn-v1\n4999\nowner\nmerge:12 abcdef0\n1000\nn1\n${hash}`));
  assert.ok(!ok(withMerge, `devteam-owner-turn-v1\n4999\nowner\n1000\nn1\n${hash}`), 'a field changes the bytes');
});
