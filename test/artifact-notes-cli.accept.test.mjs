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
import { spawnSync } from 'node:child_process';
import { chromePath } from './lib/chrome.mjs';
import { threadsFixture, write } from './lib/kit.mjs';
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
const refused = (r, re) => { assert.equal(r.status, 1, said(r)); assert.match(r.err, re); };
const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const bytes = () => JSON.stringify([...F.snapLog()].map(([f, b]) => [f, String(b)]).sort());
// a case on its own log: what it wrote is taken out again, and the lines held for a window of its name
const fresh = (fn) => async (t) => { const snap = F.snapLog(); try { await fn(t); } finally { F.restoreLog(snap); for (const f of ['undelivered-turns.json', 'held']) fs.rmSync(path.join(F.old, 'docs/devteam/run', f), { recursive: true, force: true }); } };
// refused, with nothing written
const refusedQuietly = (run, re) => { const was = bytes(); refused(run(), re); assert.equal(bytes(), was, 'nothing written'); };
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
const show = (id) => JSON.parse(ok(cli(['thread', 'show', id, '--json'])));
const ownerMessages = () => lines().filter((l) => l.type === 'message' && l.by === 'owner');
const handoff = (...a) => ['artifact', 'handoff', 'pricing', ...a];


// ---- kit-860: a handed-over note whose session's worktree is gone comes back to the supervisor
const gonePlace = (name) => { const root = worktree(name, `plan/${name.slice(5)}`, 'GONE COPY'); return () => F.g(['worktree', 'remove', '--force', root], F.old); };

// ---- Task 6: accepting a mark, and a session's notes
test('C5a C5b C5c the owner accepts the mark they read', fresh(() => {
  const id = note('plan-pricing'); handed(id, 'plan-pricing');
  mark(id, 'plan-pricing', 'The older mark of the two', 2 * MIN);
  const old = show(id).addressed.at;
  mark(id, 'plan-pricing', NOTE, MIN);
  const now = show(id).addressed.at;
  const accept = (...a) => cli(['thread', 'resolve', id, '--accept-addressed', ...a]);
  refusedQuietly(() => accept(), /--accept-addressed needs --at/);
  // the mark the owner read stands no more: withdrawn, or the owner wrote since
  const gone = note('plan-pricing'); handed(gone, 'plan-pricing'); mark(gone, 'plan-pricing');
  const was = show(gone).addressed.at;
  ok(cli(['thread', 'unready', gone, '--reason', 'the button is still grey'], F.SUP));
  refusedQuietly(() => cli(['thread', 'resolve', gone, '--accept-addressed', '--at', was]), /The note changed; read it again/);
  const again = note('plan-pricing'); handed(again, 'plan-pricing'); mark(again, 'plan-pricing', NOTE, 2 * MIN);
  const first = show(again).addressed.at;
  handed(again, 'plan-pricing', MIN);
  refusedQuietly(() => cli(['thread', 'resolve', again, '--accept-addressed', '--at', first]), /The note changed; read it again/);
  const wrote = note('plan-pricing'); handed(wrote, 'plan-pricing'); mark(wrote, 'plan-pricing', NOTE, 2 * MIN);
  const then = show(wrote).addressed.at;
  F.hand('owner', { type: 'turn', thread: wrote, text: 'Wait, green' }, MIN);
  refusedQuietly(() => cli(['thread', 'resolve', wrote, '--accept-addressed', '--at', then]), /The note changed; read it again/);
  refusedQuietly(() => accept('--at', old), /The note changed; read it again/);
  refusedQuietly(() => accept('--accept', '--at', now), /--accept/);
  refusedQuietly(() => cli(['thread', 'resolve', id, '--accept-addressed', '--at', now], F.SUP), /owner/);
  const bare = note('plan-pricing');
  refusedQuietly(() => cli(['thread', 'resolve', bare, '--accept-addressed', '--at', now]), /has no addressed note to accept/);
  ok(accept('--at', now));
  assert.deepEqual([show(id).status, show(id).outcome], ['resolved', NOTE]);
}));

test("C10a C10b list --with: the notes a session has, and no others", fresh(() => {
  const ids = { open: note('main'), before: note('main'), after: note('main'), other: note('main'), check: note('main'), done: note('main') };
  handed(ids.after, 'supervisor', 4 * MIN); F.hand('supervisor', { type: 'turn', thread: ids.after, text: 'On it.' }, 3 * MIN);
  handed(ids.before, 'supervisor', 3.5 * MIN);
  handed(ids.other, 'plan-other'); handed(ids.check, 'supervisor'); mark(ids.check, 'supervisor');
  handed(ids.done, 'supervisor'); F.hand('owner', { id: ids.done, type: 'thread', op: 'set', status: 'resolved', outcome: null }, MIN);
  const got = ok(cli(['thread', 'list', '--with', 'supervisor'])).split('\n').map((l) => l.split(' ')[0]);
  assert.deepEqual(got, [ids.after, ids.before]);
  assert.deepEqual(JSON.parse(ok(cli(['thread', 'list', '--with', 'supervisor', '--json']))).map((x) => x.id), [ids.after, ids.before]);
  assert.match(ok(cli(['thread', 'list', '--with', 'supervisor'])).split('\n')[0], / · at main$/);
  assert.equal(ok(cli(['thread', 'list', '--with', 'plan-pricing'])), 'no notes are with plan-pricing');
  for (const a of [['owner'], []]) refused(cli(['thread', 'list', '--with', ...a]), /--with/);
  // the responder takes main's notes while it can (artifactRecipient), so it has a list of its own
  assert.equal(ok(cli(['thread', 'list', '--with', 'responder'])), 'no notes are with responder');
  for (const f of ['--waiting', '--all', '--responder', '--open']) refused(cli(['thread', 'list', '--with', 'supervisor', f]), /--with/);
  for (const text of [cli(['thread']).err, cli(['help']).out]) for (const s of ['--accept-addressed --at', 'thread list [--waiting [--responder] | --with <session>']) assert.ok(text.includes(s), s);
  for (const s of ['artifact handoff <slug>', 'artifact notes <slug>', 'artifact addressed <t-id>']) assert.ok(cli(['help']).out.includes(s), s);
}));

test('G1a a hand-over whose worktree went after the press is with the supervisor, and not with the session', fresh(() => {
  const remove = gonePlace('plan-went');
  try {
    const id = note('plan-went');
    assert.equal(JSON.parse(ok(cli(handoff('--at', 'plan-went', '--json')))).to, 'plan-went', 'setup: handed to the standing worktree');
    remove();
    const tk = note('x-02-gone'); handed(tk, 'x-02-gone', 20 * MIN);
    assert.deepEqual(ok(cli(['thread', 'list', '--with', 'supervisor'])).split('\n').map((l) => l.split(' ')[0]), [tk, id]);
    assert.equal(ok(cli(['thread', 'list', '--with', 'plan-went'])), 'no notes are with plan-went');
    const v = show(id);
    assert.deepEqual([v.handed.to, v.with, v.waiting], ['plan-went', 'supervisor', 'supervisor']);
    assert.ok(JSON.parse(ok(cli(['thread', 'list', '--waiting', '--json']))).some((x) => x.id === id), 'the supervisor owes it, as a note handed to it');
    // a worktree made again under that name takes its note back: nothing was written
    fs.mkdirSync(path.join(F.old, '.worktrees', 'plan-went'));
    assert.deepEqual([show(id).with, show(id).waiting], ['plan-went', 'session']);
    fs.rmdirSync(path.join(F.old, '.worktrees', 'plan-went'));
  } finally {
    // whatever a failure left: the folder made again, the worktree's record, its branch
    fs.rmSync(path.join(F.old, '.worktrees', 'plan-went'), { recursive: true, force: true });
    F.g(['worktree', 'prune'], F.old);
    try { F.g(['branch', '-D', 'plan/went'], F.old); } catch {}
  }
}));

test('G1c a note that came back waits on the supervisor: thread-waiting times it, and the gone session\'s own turn doesn\'t end that', fresh(() => {
  const id = note('plan-gone', { ago: 40 * MIN }); handed(id, 'plan-gone', 30 * MIN);
  F.hand('plan-gone', { type: 'turn', thread: id, text: 'Looking.' }, 25 * MIN);
  assert.deepEqual([show(id).with, show(id).waiting], ['supervisor', 'supervisor']);
  const found = JSON.parse(ok(cli(['metrics', '--json'], F.SUP))).findings.filter((f) => f.subject === id).map((f) => f.kind);
  assert.ok(found.includes('thread-waiting'), `thread-waiting names it: ${found}`);
  // the supervisor's reply after the hand-over ends its wait, as for a note handed to it
  F.hand('supervisor', { type: 'turn', thread: id, text: 'On it.' }, 20 * MIN);
  assert.deepEqual([show(id).with, show(id).waiting], ['supervisor', 'session'], "the supervisor's reply: the owner's move");
}));

test('G1b a second Hand over sends it again, to the supervisor; a third sends nothing', fresh(() => {
  const id = note('plan-gone'); handed(id, 'plan-gone');
  const was = ownerMessages().length;
  assert.deepEqual(JSON.parse(ok(cli(handoff('--json')))), { to: 'supervisor', typed: false, count: 1, nobody: false });
  assert.deepEqual([show(id).handed.to, show(id).with], ['supervisor', 'supervisor']);
  const sent = ownerMessages();
  assert.equal(sent.length, was + 1);
  assert.equal(sent.pop().to, 'supervisor');
  assert.deepEqual(JSON.parse(ok(cli(handoff('--json')))), { to: 'supervisor', typed: false, count: 0, nobody: false });
  // at the gone place itself, too
  const two = note('plan-gone'); handed(two, 'plan-gone');
  // a gone draft is main's version: its hand-over hands main's set and says so (artifact-notes-2)
  assert.deepEqual(JSON.parse(ok(cli(handoff('--at', 'plan-gone', '--json')))), { to: 'supervisor', typed: false, count: 1, nobody: false, whole: 'main' });
  assert.equal(show(two).handed.to, 'supervisor');
}));

test("G3 a live session's note is never moved: a standing worktree with no pane, a mark, a resolve", fresh(() => {
  const live = note('plan-pricing'); handed(live, 'plan-pricing');
  const tk = note('x-01-y'); handed(tk, 'x-01-y');
  const marked = note('plan-gone'); handed(marked, 'plan-gone'); mark(marked, 'plan-gone');
  const done = note('plan-gone'); handed(done, 'plan-gone'); F.hand('owner', { id: done, type: 'thread', op: 'set', status: 'resolved', outcome: null }, MIN);
  // a worktree folder the kit won't use (a link to somewhere else) is there, not gone: only a missing one is
  const link = path.join(F.old, '.worktrees', 'plan-elsewhere');
  fs.symlinkSync(fs.mkdtempSync(path.join(F.base, 'elsewhere-')), link);
  try {
    const odd = note('plan-elsewhere'); handed(odd, 'plan-elsewhere');
    assert.deepEqual([show(live).with, show(live).waiting, show(tk).with], ['plan-pricing', 'session', 'x-01-y']);
    assert.deepEqual([show(marked).check, show(marked).with ?? null, show(done).status], ['addressed', null, 'resolved']);
    assert.equal(ok(cli(['thread', 'list', '--with', 'supervisor'])), 'no notes are with supervisor');
    for (const at of ['plan-pricing', 'x-01-y', 'main', 'plan-gone']) assert.equal(JSON.parse(ok(cli(handoff('--at', at, '--json')))).count, 0, at);
    assert.deepEqual([show(live).handed.to, show(tk).handed.to], ['plan-pricing', 'x-01-y']);
    assert.deepEqual([show(odd).with, show(odd).waiting], ['plan-elsewhere', 'session']);
    // a worktree the kit can't look up (lstat fails with no ENOENT; here ENAMETOOLONG) is not gone either (final-1 F2)
    const long = `plan-${'x'.repeat(300)}`;
    const far = note('plan-pricing'); handed(far, long);
    assert.deepEqual([show(far).handed.to, show(far).with, show(far).waiting], [long, long, 'session'], 'an lstat error other than ENOENT');
  } finally { fs.rmSync(link, { force: true }); }
}));

test("G2c the press's reply says when nobody's pane took it", fresh(() => {
  note('plan-pricing');
  assert.deepEqual(JSON.parse(ok(cli(handoff('--at', 'plan-pricing', '--json')))), { to: 'plan-pricing', typed: false, count: 1, nobody: true });
}));

test("G2a a hand-over nobody's pane took is said so to the owner", fresh(() => {
  note('plan-pricing');
  assert.equal(ok(cli(handoff('--at', 'plan-pricing'))), "handed 1 note on artifact pricing to plan-pricing\nnot typed: neither plan-pricing nor the supervisor has a pane; it stays in plan-pricing's messages and the supervisor's unread, and nobody works it until one of them is back");
}));
