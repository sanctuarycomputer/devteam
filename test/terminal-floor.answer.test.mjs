import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { until, write } from './lib/kit.mjs';
import { keysBody, keysTo, pause, termFixture, tokenOf } from './lib/terminal-server-fixture.mjs';
import { menuPane } from './lib/pane-question-fixture.mjs';
import { SCREEN, floorOf, lockFile, runDirOf, send, setFloor, setReadable, sup, tm, unsetOpt } from './lib/kit-1205-terminal-floor.mjs';

process.env.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';

test('terminal A7b and A7d: paneAnswer holds the lock from its look to its Enter, answers whatever the floor, and lets go before pane answered', async () => {
  const T = termFixture('floor-a7b-answer');
  after(() => T.done());
  const m = menuPane(T.F, 'menu:move,menu2:move,menu:move,input', T.root);
  const pane = tm(T, ['display', '-p', '-t', `=${m.target}`, '#{pane_id}']).stdout.trim();
  write(path.join(runDirOf(T), 'supervisor-pane'), `${pane}\n`);
  write(path.join(runDirOf(T), 'supervisor-pane-role'), `${pane}\n`);
  // the moment between paneAnswer's last look and its digit, inside its hold
  const { port } = await T.dashboard([], { DEVTEAM_HELLO_MS: '1000', DEVTEAM_PANE_ANSWER_DELAY_MS: '1500' });
  const tok = await tokenOf(T, port);
  const question = (not) => until(async () => { const r = await T.req(port, 'GET', '/api/threads', { headers: { 'sec-fetch-site': 'same-origin' } }); const q = r.json?.supervisor?.question; return q && q.kind === 'menu' && q.digest !== not ? q : null; }, 'the question');
  const answer = (q, option) => T.post(port, '/api/pane-answer', { digest: q.digest, option, token: q.token }, { 'sec-fetch-site': 'same-origin' });
  // a key post inside the hold lands after the Enter, never between the digit and it
  const q1 = await question();
  const answered = answer(q1, 2);
  // posted only once paneAnswer holds the lock (its look runs a child first, which a loaded box
  // slows), and once its digit is in, so the post lands between the digit and its Enter, with the
  // rest of the hold well inside the key post's 2 s wait
  await until(() => fs.existsSync(lockFile(T, pane)), "paneAnswer's hold");
  for (const t = Date.now(); m.typed() === ''; await pause(10)) assert.ok(Date.now() - t < 30000, "paneAnswer's digit");
  const k = await keysTo(T, port, 'supervisor', keysBody(tok, pane, 1, { data: '7a' }));
  const a1 = await answered;
  assert.equal(a1.status, 200, a1.text);
  assert.equal(k.status, 200, k.text);
  assert.equal(m.typed(), '2\rz', 'the key post waited for the answer\'s Enter');
  // whatever the floor says: the owner's own press on a card
  setFloor(T, pane, 'open', 0);
  const q2 = await question(q1.digest);
  const a2 = await answer(q2, 2);
  assert.equal(a2.status, 200, a2.text);
  assert.equal(m.typed(), '2\rz2\r');
  // a line held while it asks, typed by pane answered's flush: the lock was let go before it ran
  unsetOpt(T, pane, '@devteam-owner-floor');
  const q3 = await question(q2.digest);
  const h = send(T, 'held while it asked');
  assert.equal(h.status, 0, h.err);
  const a3 = await answer(q3, 2);
  assert.equal(a3.status, 200, a3.text);
  // timed from the answer's reply: pane answered replies before its flush starts (kit-618), and a lock
  // still held makes the flush wait up to typeLock's 10 s (kit-1529)
  const t0 = Date.now();
  await until(() => m.typed().includes('held while it asked'), 'the held line');
  assert.ok(Date.now() - t0 < 8000, `pane answered's flush took no wait on a held lock (${Date.now() - t0} ms after the answer's reply)`);
});

test('terminal A7d: a done floor is released by dialog or limit after the 3 s settle; an open one is not; Escape keeps it', async () => {
  const T = termFixture('floor-a7d-settle');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  setReadable(T, s.pane);
  const { port } = await T.dashboard();
  const tok = await tokenOf(T, port);
  let seq = 0;
  const key = async (hexData) => { const r = await keysTo(T, port, 'supervisor', keysBody(tok, s.pane, ++seq, { data: hexData })); assert.equal(r.status, 200, r.text); return r; };
  const look = () => { const r = send(T, `look ${seq}`); assert.equal(r.status, 0, r.err); };
  // an Enter: done; a dialog comes up; inside the settle it holds, after it the dialog releases it
  await key('0d');
  assert.match(floorOf(T, s.pane), /^\d{13} done$/, 'the keys route records a done floor');
  await s.show(SCREEN.dialog);
  look();
  assert.match(floorOf(T, s.pane), /done$/, 'held inside the 3 s settle');
  await pause(3200);
  look();
  assert.equal(floorOf(T, s.pane), '', 'a done floor, released by the dialog after the settle');
  // Ctrl+C: done; a limit banner releases it after the settle
  await s.show(SCREEN.ready);
  await key('03');
  assert.match(floorOf(T, s.pane), /^\d{13} done$/, 'Ctrl+C records a done floor');
  await s.show(SCREEN.limit);
  await pause(3200);
  look();
  assert.equal(floorOf(T, s.pane), '', 'a done floor, released by a limit after the settle');
  // a key: open; a dialog and then a limit banner keep it
  await s.show(SCREEN.ready);
  await key('78');
  assert.match(floorOf(T, s.pane), /^\d{13} open$/, 'the keys route records an open floor');
  await s.show(SCREEN.dialog);
  await pause(3200);
  look();
  assert.match(floorOf(T, s.pane), /open$/, 'the owner\'s words come back when the menu closes');
  await s.show(SCREEN.limit);
  look();
  assert.match(floorOf(T, s.pane), /open$/, 'nor a limit');
  // Escape doesn't end a line
  unsetOpt(T, s.pane, '@devteam-owner-floor');
  await s.show(SCREEN.typing);
  await key('1b');
  assert.match(floorOf(T, s.pane), /^\d{13} open$/, 'Escape records an open floor');
  await pause(3200);
  look();
  assert.match(floorOf(T, s.pane), /open$/, 'held while the words are there');
  // a paste, even one ending in a newline: open
  unsetOpt(T, s.pane, '@devteam-owner-floor');
  const pasted = await keysTo(T, port, 'supervisor', keysBody(tok, s.pane, ++seq, { data: undefined, paste: 'two lines\npasted\n' }));
  assert.equal(pasted.status, 200, pasted.text);
  assert.match(floorOf(T, s.pane), /^\d{13} open$/, 'a paste records an open floor');
});
