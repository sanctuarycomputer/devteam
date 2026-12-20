// Artifact notes from the command line and the dashboard's actions (kit-144): the owner hands the open
// notes to the session drawing the page, the session reads and marks each one, the owner accepts a mark;
// an owner turn on a note goes to nobody until then, and a mark awaits no reply. Each test is named by
// its check in the ticket's spec. Real tmux (the fixture's own server) and real Chrome: nothing here
// skips, and the first test fails when the machine has neither.
// Run: node --test test/artifact-notes-cli.test.mjs
// kit-1209: split from test/artifact-notes-cli.test.mjs (whole tests)
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { chromePath } from './lib/chrome.mjs';
import { dashboardOnFreePort, kit, threadsFixture, until, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// the fixture's end stops its own tmux server with the parent's environment: never inside another's
if (process.env.TMUX) throw new Error('run with TMUX unset (env -u TMUX)');

const ART = 'docs/devteam/project/artifacts/pricing';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kn'));
const MIN = 60000;
const NOTE = 'The Start trial button is the primary one now';
// Chrome's first start on a machine is slow: not inside a capture's 8 s
if (chromePath) { const at = fs.mkdtempSync(path.join(TMP, 'w')); spawnSync(chromePath, ['--headless=new', '--no-sandbox', `--user-data-dir=${at}`, '--dump-dom', 'about:blank'], { stdio: 'ignore', timeout: 60000, killSignal: 'SIGKILL', env: { ...process.env, HOME: TMP, TMPDIR: TMP } }); }

const F = threadsFixture('notes-cli');
after(() => { F.done(); fs.rmSync(TMP, { recursive: true, force: true }); });
const SHOT = { HOME: F.home, TMPDIR: TMP, CHROME_PATH: chromePath ?? '', DEVTEAM_CHROME_NO_SANDBOX: '1' };
const page = (h) => `<!doctype html><title>t</title><h1>${h}</h1>\n`;
// a session's worktree, on its own branch, with a committed copy of the artifact
function worktree(name, branch, h, { artifact = true } = {}) {
  const root = path.join(F.old, '.worktrees', name);
  F.g(['worktree', 'add', '-q', '-b', branch, root, 'main'], F.old);
  if (artifact) {
    write(path.join(root, ART, 'artifact.json'), '{"v":1,"title":"Pricing","summary":"Pricing","by":"supervisor","for":[]}\n');
    write(path.join(root, ART, 'index.html'), page(h));
    F.g(['add', '-A'], root);
    F.g(['commit', '-qm', `${name}: pricing`], root);
  }
  return root;
}
const ticket = (id) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'notes', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['NT-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes'] })]);
F.sup(['feature', 'add', 'notes', '--json', JSON.stringify({ title: 'Notes', goals: [F.goal], stories: [{ id: 'NT-S1', text: 'notes reach the session', release: 'v1.0.0' }] })]);
for (const id of ['x-01-y', 'x-02-gone', 'w-01-first']) ticket(id);
worktree('plan-pricing', 'plan/pricing', 'PLAN COPY');
worktree('plan-other', 'plan/other', 'OTHER COPY');
worktree('x-01-y', 'ticket/x-01-y', 'TICKET COPY');
worktree('chore-artifact-pricing', 'chore-artifact-pricing', 'CHORE COPY');
worktree('review-x', 'review-x', 'REVIEW COPY');
worktree('tmp-x', 'tmp-x', 'TMP COPY');
worktree('plan-bare', 'plan/bare', '', { artifact: false });
{ // the slug's folder there is a link to somewhere else
  const bare = path.join(F.old, '.worktrees', 'plan-bare', path.dirname(ART));
  fs.mkdirSync(bare, { recursive: true });
  const linked = worktree('plan-linked', 'plan/linked', '', { artifact: false });
  fs.mkdirSync(path.join(linked, path.dirname(ART)), { recursive: true });
  fs.symlinkSync(path.join(F.old, '.worktrees/plan-pricing', ART), path.join(linked, ART));
}
// run in the fixture's main checkout, as the owner unless a role says so
const cli = (args, role = {}) => F.run(F.old, args, { ...SHOT, ...role, ...('DEVTEAM_SUPERVISOR' in role ? {} : { DEVTEAM_SUPERVISOR: 'no-such-session:0' }) });
const said = (r) => `${r.status}: ${r.err}\n${r.out}`;
const ok = (r) => { assert.equal(r.status, 0, said(r)); return r.out; };
const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
// a case on its own log: what it wrote is taken out again, and the lines held for a window of its name
const fresh = (fn) => async (t) => { const snap = F.snapLog(); try { await fn(t); } finally { F.restoreLog(snap); for (const f of ['undelivered-turns.json', 'held']) fs.rmSync(path.join(F.old, 'docs/devteam/run', f), { recursive: true, force: true }); } };
let n = 0;
const subject = (at = 'plan-pricing', o = {}) => ({ kind: 'artifact', slug: 'pricing', at, path: 'index.html', point: { x: 10 + ++n, y: 10 }, ...o });
// a note as thread new leaves it, its lines written by hand, oldest first as they are made
let notes = 0;
function note(at, { title = 'Trial button', ago = 30 * MIN, ...o } = {}) {
  const back = ago - ++notes * 10;
  const id = F.hand('owner', { type: 'thread', title, subject: subject(at, o) }, back);
  F.hand('owner', { type: 'turn', thread: id, text: 'Make the trial button primary' }, back - 5);
  return id;
}
const handed = (id, to, ago = 5 * MIN) => F.hand('owner', { id, type: 'thread', op: 'set', handed: { to, at: new Date(Date.now() - ago).toISOString() } }, ago);
let marks = 0;
const mark = (id, by, text = NOTE, ago = MIN, extra = {}) => { const m = `m-20261120-${String(++marks).padStart(9, '0')}-${by}`; F.hand(by, { id: m, type: 'message', to: 'owner', kind: 'addressed', thread: id, text, ...extra }, ago); return m; };
// a stand-in agent in a window of the fleet's own session, on the fixture's tmux server
const SESSION = cli(['settings', '--get', 'tmux_session']).out;
function win(name) {
  const dir = fs.mkdtempSync(path.join(F.base, 'win-'));
  const agent = path.join(dir, 'agent.mjs');
  const keys = path.join(dir, 'keys.txt');
  write(agent, "import fs from 'node:fs';\nprocess.stdout.write('stand-in agent\\n');\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\n");
  const e = F.env({});
  const cmd = `${process.execPath} ${agent} ${keys}`;
  const tm = (a) => spawnSync('tmux', a, { env: e, encoding: 'utf8' });
  if (tm(['has-session', '-t', `=${SESSION}`]).status !== 0) tm(['new-session', '-d', '-x', '220', '-y', '50', '-s', SESSION, '-n', 'base', 'sleep 100000']);
  tm(['new-window', '-d', '-t', `=${SESSION}:`, '-n', name, cmd]);
  for (let i = 0; i < 300 && !/stand-in/.test(tm(['capture-pane', '-p', '-t', `=${SESSION}:${name}`]).stdout ?? ''); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  return { typed: () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : ''), close: () => tm(['kill-window', '-t', `=${SESSION}:${name}`]) };
}
const ownerMessages = () => lines().filter((l) => l.type === 'message' && l.by === 'owner');
const handoff = (...a) => ['artifact', 'handoff', 'pricing', ...a];


// ---- Task 7: the dashboard
const dashboard = async (supervisor, fn) => {
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({ ...SHOT, DEVTEAM_SUPERVISOR: supervisor }));
  const B = `http://127.0.0.1:${port}`;
  const post = async (name, body, origin = B) => {
    const r = await fetch(`${B}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', origin, 'sec-fetch-site': origin === B ? 'same-origin' : 'cross-site' }, body: JSON.stringify(body) });
    const text = await r.text();
    let said = text;
    try { said = JSON.parse(text); } catch {}
    return { status: r.status, said };
  };
  const get = async (p) => (await fetch(`${B}${p}`, { headers: { 'sec-fetch-site': 'same-origin' } })).json();
  try { await fn({ post, get }); } finally { await dash.stop(); }
};


// ---- Task 8: an owner turn on a note goes to nobody until Hand over
const KEPT = 'kept with the note: Hand over sends it to the session drawing it';
const undelivered = path.join(F.old, 'docs/devteam/run/undelivered-turns.json');
const undeliveredNow = () => (fs.existsSync(undelivered) ? cliRead(fs.readFileSync, fs, undelivered, 'utf8') : '');

// ---- Task 10: the docs
const doc = (f) => cliRead(fs.readFileSync, fs, path.join(kit, 'process', f), 'utf8');
// a section: from its heading to the next of its level or above
const section = (text, heading) => {
  const all = text.split('\n');
  const from = all.indexOf(heading);
  assert.notEqual(from, -1, heading);
  const level = heading.indexOf(' ');
  const len = all.slice(from + 1).findIndex((l) => { const m = /^(#+) /.exec(l); return m && m[1].length <= level; });
  return all.slice(from, len === -1 ? undefined : from + 1 + len).join('\n');
};
const has = (text, ...ss) => { for (const s of ss) assert.ok(text.includes(s), s); };

test('C11b C11c C11d C11e an owner turn on a note: typed nowhere, routed to nobody, owed by no one', fresh(async () => {
  const pane = F.standIn();
  const w = win('plan-pricing');
  try {
    const P = { DEVTEAM_SUPERVISOR: pane.target };
    const made = ok(cli(['thread', 'new', 'Make it bold', '--title', 'Price', '--subject', JSON.stringify(subject())], P)).split('\n');
    const [T] = made;
    const turns = [made, ok(cli(['thread', 'say', T, 'and green'], P)).split('\n'), ok(cli(['thread', 'say', T, 'and wide'])).split('\n')];
    assert.deepEqual(turns.map((x) => x[1]), [KEPT, KEPT, KEPT]);
    ok(cli(['thread', 'resolve', T], P));
    assert.equal(ok(cli(['thread', 'reopen', T, '--', 'once more'], P)).split('\n')[1], KEPT);
    await new Promise((r) => setTimeout(r, 500));
    assert.doesNotMatch(pane.typed(), new RegExp(`${T} from owner`), 'the supervisor is typed no turn');
    assert.equal(w.typed(), '', 'nor is the session');
    assert.ok(!undeliveredNow().includes(T), undeliveredNow());
    const mine = lines().filter((l) => l.type === 'turn' && l.thread === T);
    assert.equal(mine.length, 4);
    for (const l of mine) for (const k of ['routed_to', 'routed_session', 'delivered']) assert.ok(!(k in l), `${k} on ${l.id}`);
    assert.ok(!ok(cli(['thread', 'list', '--waiting', '--responder'], F.SUP)).includes(mine[0].id));
    assert.ok(!ok(cli(['thread', 'list', '--waiting'], F.SUP)).includes(T));
    const late = F.hand('owner', { type: 'thread', title: 'Old note', subject: subject() }, 11 * MIN);
    F.hand('owner', { type: 'turn', thread: late, text: 'bigger please' }, 11 * MIN - 1);
    const found = JSON.parse(ok(cli(['metrics', '--json'], F.SUP))).findings.filter((f) => [T, late].includes(f.subject)).map((f) => f.kind);
    assert.deepEqual(found.filter((k) => /^thread-/.test(k)), []);
    // a thread that is no note is delivered as before
    const [plain, saidPlain] = ok(cli(['thread', 'new', 'A plain thread'], P)).split('\n');
    assert.equal(saidPlain, "sent to the supervisor's pane");
    await until(() => pane.typed().includes(plain), 'the plain thread typed');
  } finally { w.close(); }
}));

test("C11f wait isn't woken by an owner turn on a note, and is by a hand-over to the supervisor", fresh(async () => {
  const T = note('main', { ago: MIN });
  const wait = async (act) => {
    await new Promise((r) => setTimeout(r, 50));
    fs.writeFileSync(path.join(F.old, 'docs/devteam/run/wait-since'), `${Date.now()}\n`);
    await new Promise((r) => setTimeout(r, 50));
    const p = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'wait', '--minutes', '1'], { cwd: F.old, env: F.env({ ...F.SUP, DEVTEAM_SUPERVISOR: 'no-such-session:0', DEVTEAM_TEST_WAIT_CYCLE_MS: '200' }), stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '';
    p.stdout.on('data', (b) => { o += b; });
    const ids = act();
    await new Promise((r) => p.on('close', r));
    return { ids, owner: o.split('\n').filter((l) => l.includes('new line(s) from the owner')).join('\n'), o };
  };
  // the plain thread after the note's lines is what wakes it, so the wait is over as soon as it has looked
  const a = await wait(() => {
    const kept = [ok(cli(['thread', 'say', T, 'one more thing'])).split('\n')[0], ok(cli(['thread', 'new', 'A new note', '--title', 'x', '--subject', JSON.stringify(subject('main'))])).split('\n')[0]];
    return { kept, plain: ok(cli(['thread', 'new', 'A plain thread'])).split('\n')[0] };
  });
  assert.ok(a.owner.includes(a.ids.plain), `woken by the plain thread: ${a.o}`);
  for (const id of a.ids.kept) assert.ok(!a.owner.includes(id), `not by ${id}: ${a.owner}`);
  const b = await wait(() => { ok(cli(handoff())); return ownerMessages().pop().id; });
  assert.ok(b.owner.includes(b.ids), `the hand-over wakes it: ${b.o}`);
}));

// ---- Task 9: a mark awaits no reply
test('C12a C12b C12c no reader of open messages counts a mark', fresh(async () => {
  const id = note('plan-pricing'); handed(id, 'plan-pricing', 120 * MIN);
  const m = mark(id, 'plan-pricing');
  assert.ok(!ok(cli(['messages', '--open', '--to', 'owner', '--json'], F.SUP)).includes(m), 'messages --open');
  const { still_open, expecting_reply } = JSON.parse(ok(cli(['metrics', '--json'], F.SUP))).messages;
  assert.equal(still_open, 0, 'still_open');
  assert.equal(expecting_reply, 0, 'expecting_reply');
  // a ticket blocked behind an unmerged dependency, its only message a mark
  F.sup(['ticket', 'add', 'w-03-behind', '--json', JSON.stringify({ title: 'w-03-behind', feature: 'notes', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['NT-S1'], depends_on: ['w-01-first'], touches: ['src/w-03/**'], done_when: ['its test passes'] })]);
  const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  const phase = (from, to, ago) => F.hand('w-03-behind', { id: `h-${stamp(new Date(Date.now() - ago))}-w-03-behind`, type: 'phase', from, to }, ago, 'w-03-behind.jsonl');
  phase(null, 'starting', 180 * MIN); phase('starting', 'blocked', 120 * MIN);
  F.hand('w-03-behind', { id: `m-${stamp(new Date(Date.now() - 90 * MIN))}-w-03-behind`, type: 'message', kind: 'addressed', to: 'owner', thread: id, text: NOTE }, 90 * MIN, 'w-03-behind.jsonl');
  const row = ok(cli(['status'], F.SUP)).split('\n').find((l) => /\sw-03-behind(\s|$)/.test(l)) ?? '';
  assert.match(row, /WAITING ON w-01-first TO MERGE/);
  assert.doesNotMatch(row, /SUPERVISOR/);
  await dashboard('no-such-session:0', async ({ get }) => {
    const d = await get('/api/data');
    assert.ok(Array.isArray(d.open_messages));
    assert.ok(!JSON.stringify(d.open_messages).includes(m), 'open_messages');
    const p = d.planners.find((x) => x.feature === 'pricing');
    assert.ok(p, 'the planner is listed');
    assert.deepEqual(p.waiting_on_supervisor, []);
  });
  // a mark is no request to the supervisor: a ticket that stops having sent only one is told so
  F.hand('x-01-y', { id: `m-${stamp(new Date(Date.now() - 80 * MIN))}-x-01-y`, type: 'message', kind: 'addressed', to: 'owner', thread: id, text: NOTE }, 80 * MIN, 'x-01-y.jsonl');
  const r = cli(['phase', 'blocked'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'x-01-y' });
  assert.match(r.err, /no open request to the supervisor/, said(r));
}));

test('C8 C9 C10b the docs say whose a note is, how it is worked, and what a mark says', () => {
  const sup = doc('supervisor.md');
  const notesDoc = section(sup, '### Artifact notes');
  has(notesDoc, 'what changed for that note', '`thread ready --outcome`', '`devteam.mjs chore start artifact-<slug>`', 'Show me', '`artifact notes <slug> --at <at>`', 'artifact addressed <t-id> --note', 'never "done"');
  has(notesDoc, 'waits on the owner until Hand over', '`unread ack`', 'no reply, relay or work', "A note handed to a session is that session's", 'A note handed to you is your work', 'its pane is gone', 'kept 7 days', 'Your own open question in a note', 'thread list --with supervisor');
  assert.ok(!/as it does today|kit-144 replaces this paragraph|until kit-144|none of them is a command to run/.test(notesDoc), 'the rule from before Hand over is gone');
  has(section(sup, '## 3. The tick').split('\n').find((l) => l.startsWith('5. ')), 'thread list --with supervisor');
  has(section(sup, '## 11. Recovery'), 'thread list --with supervisor');
  has(section(doc('worker.md'), '## 7. Talking to the supervisor'), 'artifact notes', 'artifact addressed', 'what changed', 'picture', 'withdrawn', 'thread list --with <');
  has(section(doc('planning.md'), '## 2. The design'), '### Artifact notes', 'artifact notes', 'thread list --with plan-<feature>');
});

test("G2b supervisor.md: a hand-over read in unread is worked as one typed, and nothing says to ack a note nobody will work", () => {
  const notesDoc = section(doc('supervisor.md'), '### Artifact notes');
  has(notesDoc, 'A hand-over typed to you or read in `unread` that names another session\'s place', "nobody's pane took", 'Hand over again', 'resume that session or mark the notes yourself, then ack', '`{to, typed, count, nobody}`');
  assert.ok(!notesDoc.includes("Ack the hand-over's own owner lines too."), 'no bare ack of a hand-over');
  has(notesDoc, '`with` is `supervisor`');
  // a returned note's wait: the gone session's own turn doesn't end it (final-1 F3)
  has(notesDoc, "a turn by the gone session itself doesn't end it");
  // how the supervisor tells a hand-over a pane took from one nobody's pane took (final-1b F2)
  has(notesDoc, "at once when that session's window is up");
});
