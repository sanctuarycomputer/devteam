// kit-761, the edges of test/thread-made-subject.test.mjs (split for time, ruling d-20261210-100906830): a
// --made reply racing at the subject lock (kit-336), a reply in parts (kit-797), a ticket subject's routing
// (kit-109), the card in Chrome at 1440 and 390 px, and a signed first turn (IT-1) after the move. The helpers
// are that file's own. Ports: lib/kit.mjs's own; the Chrome part a free one (dashboardOnFreePort). Run with TMUX unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { ownerTurnSignature } from '../cloud/gateway.mjs';
import { threadsFixture, dashboardOnFreePort, write } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST } from './lib/dashboard-page.mjs';
import { fixture as sessionFixture, NO_TMUX, WORKER } from './lib/kit-1208-session-threads.mjs';
import { cliRead } from './lib/cli-source.mjs';

const RATE = ['--stake', '1', '--urgency', '1'];
const idOf = (out) => out.split('\n')[0].trim();
const item = (ref) => ({ kind: 'item', ref });
const PAGE = { kind: 'page', view: 'goals', quote: 'Goals' };
const goalArgs = (title) => ['goal', 'add', '--title', title, '--outcome', 'teams share plans', '--measure', 'shared plans', '--target', '10', '--unit', 'plans', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'plans exist', '--priority', '3', '--from', FROM];
let FROM = null;

// the owner's thread, their turn, then what the supervisor makes: back { T, made }
function made(F, kind, { subject = null, title = 'Make it so' } = {}) {
  const T = idOf(F.owner(['thread', 'new', ...(subject ? ['--subject', JSON.stringify(subject)] : []), '--title', title, '--', `Please make a ${kind} for this`]));
  return { T, id: make(F, kind) };
}
let n = 0;
function make(F, kind) {
  n++;
  if (kind === 'goal') return idOf(F.sup(goalArgs(`Shared plans ${n}`)));
  if (kind === 'ticket') { const id = `web-${String(n).padStart(2, '0')}-made`; F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Made ticket ${n}`, feature: 'made', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['MD-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]); return id; }
  return idOf(F.sup(['ask', '--question', `Which plan, ${n}?`, '--recommendation', 'Left', '--choices', '[{"label":"Left"},{"label":"Right"}]', ...RATE]));
}
const show = (F, T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
const reply = (F, T, ref, words = 'Done: I made it.', role = {}) => F.sup(['thread', 'reply', T, words, '--made', ref], role);
function world() {
  const F = threadsFixture('thread-made-subject');
  FROM = idOf(F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the made goals came from']));
  F.sup(['feature', 'add', 'made', '--json', JSON.stringify({ title: 'Made', goals: [F.goal], stories: [{ id: 'MD-S1', text: 'a story', release: 'v1.0.0' }] })]);
  return F;
}

// task-3 F1: a reply in parts (kit-797) refused at the subject lock keeps its parts, as any refused --after-parts does
test('A6d: an --after-parts --made refused under the lock keeps the partial, and a corrected rerun writes it', () => {
  const F = world();
  try {
    const { T, id } = made(F, 'goal', { subject: PAGE });
    const O = idOf(F.owner(['thread', 'new', '--subject', JSON.stringify(item(`goal:${id}`)), '--', 'about that goal']));
    const file = path.join(F.old, 'docs/devteam/run/thread-working.json');
    const partial = () => (fs.existsSync(file) ? JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'))[T]?.partial : undefined);
    F.owner(['thread', 'reply', T, '--part', '1', 'p1'], F.SUP);
    assert.equal(partial(), 'p1');
    const before = F.snapLog();
    assert.match(F.fails(['thread', 'reply', T, '--after-parts', 'made it', '--made', `goal:${id}`], F.SUP), new RegExp(`${O} is already open on this subject`));
    assert.deepEqual(F.snapLog(), before, 'nothing written');
    assert.equal(partial(), 'p1', 'the partial stays');
    F.owner(['thread', 'resolve', O, '--outcome', 'done']);
    F.sup(['thread', 'reply', T, '--after-parts', 'made it', '--made', `goal:${id}`]);
    const v = show(F, T);
    assert.deepEqual([v.turns.at(-1).text, v.subject], ['p1\n\nmade it', item(`goal:${id}`)]);
  } finally { F.done(); }
});

// plan-1 F3: guards 1.3-1.7 run again under the subject lock. A preload stops the --made reply just before it takes
// the lock, past every check it makes before; the owner writes meanwhile; then it goes on, and is refused, writing nothing.
const GATE = `const fs = require('node:fs');
const path = require('node:path');
const mk = fs.mkdirSync;
let held = false;
fs.mkdirSync = function (p, ...a) {
  if (!held && path.basename(String(p)) === 'thread-subject.lock') {
    held = true;
    fs.writeFileSync(process.env.DT_TEST_GATE + '-at', '');
    while (!fs.existsSync(process.env.DT_TEST_GATE + '-go')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  return mk.call(this, p, ...a);
};
`;
// plan-2 F4: subject_was is the subject read under the lock. A second --made reply waits at the lock while a first
// moves the subject; then it goes on, and its move names the subject the first gave, so the fold takes it.
test('A6c: a --made reply that waits at the lock while another moves the subject moves it from where that one left it', async () => {
  const F = world();
  try {
    const { T, id } = made(F, 'goal', { subject: PAGE });
    const id2 = make(F, 'ticket');
    const dir = fs.mkdtempSync(path.join(F.base, 'gate-'));
    const gate = path.join(dir, 'gate.cjs');
    fs.writeFileSync(gate, GATE);
    const at = path.join(dir, 'g');
    const p = spawn(process.execPath, ['--require', gate, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'reply', T, 'And a ticket.', '--made', `ticket:${id2}`], { cwd: F.old, env: { ...F.env(F.SUP), DT_TEST_GATE: at }, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    const done = new Promise((res) => p.on('close', res));
    const end = Date.now() + 120000;
    while (!fs.existsSync(`${at}-at`)) { assert.ok(Date.now() < end, 'the reply reaches the lock'); await new Promise((res) => setTimeout(res, 25)); }
    F.sup(['thread', 'reply', T, 'Made a goal.', '--made', `goal:${id}`]);
    assert.deepEqual(show(F, T).subject, item(`goal:${id}`), 'the first moved it');
    fs.writeFileSync(`${at}-go`, '');
    assert.equal(await done, 0, err);
    const v = show(F, T);
    assert.deepEqual([v.subject, v.first_subject], [item(`ticket:${id2}`), PAGE], 'the second moved it on, and the first subject stays the page');
  } finally { F.done(); }
});

test('A6b: the owner writing while a --made reply waits for the lock: it is refused under the lock, and writes nothing', async () => {
  const F = world();
  try {
    const { T, id } = made(F, 'goal', { subject: PAGE });
    const dir = fs.mkdtempSync(path.join(F.base, 'gate-'));
    const gate = path.join(dir, 'gate.cjs');
    fs.writeFileSync(gate, GATE);
    const at = path.join(dir, 'g');
    const p = spawn(process.execPath, ['--require', gate, path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'reply', T, 'Done.', '--made', `goal:${id}`], { cwd: F.old, env: { ...F.env(F.SUP), DT_TEST_GATE: at }, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    const done = new Promise((res) => p.on('close', res));
    const end = Date.now() + 120000;
    while (!fs.existsSync(`${at}-at`)) { assert.ok(Date.now() < end, 'the reply reaches the lock'); await new Promise((res) => setTimeout(res, 25)); }
    F.owner(['thread', 'say', T, '--', 'Wait, one more thing']);
    const before = F.snapLog();
    fs.writeFileSync(`${at}-go`, '');
    const status = await done;
    assert.notEqual(status, 0, 'refused');
    assert.match(err, /made before the owner's newest turn/, err);
    assert.deepEqual(F.snapLog(), before, 'nothing written');
    assert.deepEqual(show(F, T).subject, PAGE);
  } finally { F.done(); }
});

test('A8: a ticket subject binds the thread to its worker as kit-109 binds them', { skip: NO_TMUX, timeout: 240000 }, () => {
  const F = sessionFixture('thread-made-ticket-route');
  try {
    FROM = idOf(F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the made goals came from']));
    F.sup(['feature', 'add', 'made', '--json', JSON.stringify({ title: 'Made', goals: [F.goal], stories: [{ id: 'MD-S1', text: 'a story', release: 'v1.0.0' }] })]);
    const T = idOf(F.owner(['thread', 'new', '--title', 'make one', '--', 'Please make a ticket'], F.OWN));
    const id = 'web-31-made';
    F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: 'Made ticket', feature: 'made', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['MD-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    // before: the ticket's worker may not reply here
    F.fails(['thread', 'reply', T, 'mine?'], WORKER(id));
    reply(F, T, `ticket:${id}`);
    F.phase(id, 'build');
    const wp = F.pane(id);
    const U = F.say(T, 'and make it quick');
    assert.deepEqual([F.lineOf(U).routed_to, F.lineOf(U).routed_session], ['session', id], 'routed to the ticket\'s live session');
    assert.match(wp.typed(), new RegExp(`\\[devteam thread ${T} from owner on ticket ${id}\\]`));
    F.ok(F.old, ['thread', 'reply', T, 'On it.'], WORKER(id));
  } finally { F.done(); }
});

test('A10: in Chrome, the card shows the new subject, what it was first about, and the resolve side, at 1440 and 390 px', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const later = cleanup(t);
  const F = world();
  later(() => F.done());
  const { T, id } = made(F, 'ticket', { subject: PAGE, title: 'Pricing page' });
  reply(F, T, `ticket:${id}`, 'I made a ticket for it.');
  // task-4 F2: a page subject with no quote says its view
  const { T: T2, id: id2 } = made(F, 'ticket', { subject: { kind: 'page', view: 'goals', quote: '' }, title: 'Goals page' });
  reply(F, T2, `ticket:${id2}`, 'I made a ticket for it.');
  // final-1b 2: markup in the first subject's quote shows as text, never as an element
  const MARK = '<img src=x id=pwn1>Goals';
  const { T: T3, id: id3 } = made(F, 'ticket', { subject: { kind: 'page', view: 'goals', quote: MARK }, title: 'Marked page' });
  reply(F, T3, `ticket:${id3}`, 'I made a ticket for it.');
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const shots = process.env.DT_SHOTS;
  for (const [w, h, mobile] of [[1440, 900, false], [390, 844, true]]) {
    const p = await chrome.newPage();
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?t=${T}` });
    const soon = soonIn(p);
    // a thread on a ticket floats beside the page (tlInPanel: an item with a home), the panel closed: on screen at both widths
    await soon(`TL.open === '${T}' && !document.getElementById('tl-card').hidden && !!document.getElementById('tl-c-ctx')`, `${w}: the card open`);
    await soon(`(() => { const r = document.getElementById('tl-c-ctx').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight; })()`, `${w}: the card's head on screen`);
    await soon(`/${id}|Made ticket/.test(document.getElementById('tl-c-ctx').textContent)`, `${w}: the head shows the ticket`);
    const head = await p.ev(`document.getElementById('tl-c-ctx').textContent`);
    assert.match(head, /First about/, `${w}: what it was first about`);
    // task-4 F1: the thread's title is the old subject's, so the new one isn't "changed since"
    assert.doesNotMatch(head, /changed since/, `${w}: nothing changed since: ${head}`);
    await soon(`document.getElementById('tl-c-bar').classList.contains('res') && !!document.querySelector('#tl-c-ready [data-tl-accept]')`, `${w}: the resolve side, with Accept`);
    if (shots) { fs.mkdirSync(shots, { recursive: true }); const { data } = await p.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, `card-${w}.png`), Buffer.from(data, 'base64')); }
    await p.close();
  }
  const p = await chrome.newPage();
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?t=${T2}` });
  await soonIn(p)(`TL.open === '${T2}' && /First about/.test(document.getElementById('tl-c-ctx')?.textContent ?? '')`, 'the second card open');
  assert.match(await p.ev(`document.querySelector('#tl-c-ctx .tl-ctx-was').textContent`), /^First about: goals$/, 'an empty quote: the view');
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?t=${T3}` });
  await soonIn(p)(`TL.open === '${T3}' && /First about/.test(document.getElementById('tl-c-ctx')?.textContent ?? '')`, 'the third card open');
  assert.equal(await p.ev(`document.querySelector('#tl-c-ctx .tl-ctx-was').textContent`), `First about: ${MARK}`, 'the markup as text');
  assert.equal(await p.ev(`!!document.getElementById('pwn1')`), false, 'no element from the markup');
  await p.close();
});

// plan-1 F6: a signed first turn (IT-1) still binds after the move: the gateway signed the subject the thread was
// started on, which is what signedTurnProblem checks it against, not the one it moved to
test('A11: after a move, the signed first turn still binds (thread ask --turn --paths)', () => {
  const F = world();
  try {
    const pair = crypto.generateKeyPairSync('ed25519');
    const pub = path.join(F.base, 'thread-key.pub');
    fs.writeFileSync(pub, pair.publicKey.export({ type: 'spki', format: 'pem' }));
    const home = path.join(F.base, 'home');
    fs.mkdirSync(home, { recursive: true });
    const BOX = { HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pub };
    const PORT = 45124;
    write(path.join(F.old, 'docs/devteam/run/dashboard-port'), `${PORT}\n`);
    const text = 'Change CODEOWNERS for this page, and make a goal of it.';
    const body = JSON.stringify({ title: 'CODEOWNERS', subject: PAGE, text });
    // signed for its route, as the gateway signs a new thread (IT-2)
    const h = ownerTurnSignature(pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), PORT, Buffer.from(body), Date.now(), undefined, ['route:thread-new']);
    const proof = { port: PORT, ts: h['x-devteam-gateway-ts'], nonce: h['x-devteam-gateway-nonce'], sig: h['x-devteam-gateway-sig'], body: Buffer.from(body).toString('base64') };
    const r = F.run(F.old, ['thread', 'new', '--title=CODEOWNERS', `--subject=${JSON.stringify(PAGE)}`, '--', text], { ...BOX, DEVTEAM_TURN_PROOF: 'stdin' }, JSON.stringify({ proof }));
    assert.equal(r.status, 0, r.err);
    const T = idOf(r.out);
    const U = show(F, T).turns[0].id;
    // a stray set line with made_in and subject_was but no subject moves nothing, so it isn't the first move
    F.hand('supervisor', { type: 'thread', op: 'set', id: T, made_in: U, subject_was: item(`goal:${F.goal}`) }, 0);
    const g = make(F, 'goal');
    F.ok(F.old, ['thread', 'reply', T, 'I made a goal of it.', '--made', `goal:${g}`], { ...BOX, ...F.SUP });
    assert.deepEqual(show(F, T).subject, item(`goal:${g}`));
    const q = F.run(F.old, ['thread', 'ask', T, '--turn', U, '--paths', 'CODEOWNERS', '--question', 'Change CODEOWNERS as you asked?', '--goal', g, ...RATE, '--recommendation', 'Yes'], { ...BOX, ...F.SUP });
    assert.equal(q.status, 0, `the signed first turn binds: ${q.err}`);
  } finally { F.done(); }
});
