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
import { dashboardOnFreePort, threadsFixture, until, write } from './lib/kit.mjs';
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
const bytes = () => JSON.stringify([...F.snapLog()].map(([f, b]) => [f, String(b)]).sort());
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
const show = (id) => JSON.parse(ok(cli(['thread', 'show', id, '--json'])));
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
const h1 = { anchor: { selector: 'h1' } };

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


test('C3b C3c the page hands over, and reads where it went; a second press hands over nothing', fresh(async () => {
  const pane = F.standIn();
  const w = win('plan-pricing');
  try {
    await dashboard(pane.target, async ({ post }) => {
      const id = note('plan-pricing');
      const body = { slug: 'pricing', at: 'plan-pricing' };
      assert.deepEqual(await post('artifact-handoff', body), { status: 200, said: { to: 'plan-pricing', typed: true, count: 1, nobody: false } });
      assert.equal(lines().find((l) => l.id === id && l.handed).by, 'owner');
      const [sent] = ownerMessages();
      await until(() => w.typed().includes(`[devteam info ${sent.id} from owner] ${sent.text}`), 'its own line in the session');
      assert.deepEqual(await post('artifact-handoff', body), { status: 200, said: { to: 'plan-pricing', typed: false, count: 0, nobody: false } });
      assert.equal(ownerMessages().length, 1, 'a second press sends nothing');
      w.close();
      note('plan-pricing'); note('plan-pricing');
      assert.deepEqual(await post('artifact-handoff', body), { status: 200, said: { to: 'plan-pricing', typed: false, count: 2, nobody: false } });
      const m = ownerMessages().find((x) => x.text.startsWith('2 notes'));
      const typed = await until(() => pane.typed().includes(m.id) && pane.typed(), "the same line in the supervisor's pane");
      assert.ok(typed.includes(`[devteam info ${m.id} from owner] ${m.text}`), typed);
      for (const bad of [{ slug: 'Not A Slug', at: 'main' }, { slug: 'pricing' }, { slug: 'pricing', at: 'a/../b' }, { slug: ['pricing'], at: 'main' }, { slug: 'pricing', at: 7 }]) {
        const r = await post('artifact-handoff', bad);
        assert.equal(r.status, 400, JSON.stringify(bad));
        assert.equal(typeof r.said.error, 'string');
      }
      const was = bytes();
      note('plan-pricing');
      const now = bytes();
      assert.notEqual(now, was);
      assert.equal((await post('artifact-handoff', body, 'http://evil.example')).status, 403);
      assert.equal(bytes(), now, 'another origin hands over nothing');
    });
  } finally { w.close(); }
}));

test('C6a C6b the page accepts the mark it showed', fresh(async () => {
  await dashboard('no-such-session:0', async ({ post }) => {
    const id = note('plan-pricing'); handed(id, 'plan-pricing');
    const bare = note('plan-pricing');
    mark(id, 'plan-pricing', 'The older mark of the two', 2 * MIN);
    const old = show(id).addressed.at;
    mark(id, 'plan-pricing');
    const { at } = show(id).addressed;
    const go = (b, ...o) => post('thread-accept-addressed', b, ...o);
    assert.equal((await go({ id, at }, 'http://evil.example')).status, 403);
    for (const bad of [{ id }, { id, at: 'now' }, { id: 'x', at }, { id, at: [at] }]) assert.equal((await go(bad)).status, 400, JSON.stringify(bad));
    assert.deepEqual(await go({ id, at: old }), { status: 400, said: { error: 'The note changed; read it again' } });
    const r = await go({ id: bare, at });
    assert.equal(r.status, 400);
    assert.match(r.said.error, /has no addressed note to accept/);
    assert.deepEqual([show(id).status, show(bare).status], ['open', 'open']);
    assert.equal((await go({ id, at })).status, 200);
    assert.deepEqual([show(id).status, show(id).outcome], ['resolved', NOTE]);
  });
}));

test('C11a /api/threads carries the mark, as thread show does', fresh(async () => {
  const id = note('plan-pricing', h1); handed(id, 'plan-pricing');
  await dashboard('no-such-session:0', async ({ get }) => {
    const api = async () => (await get('/api/threads')).threads.find((x) => x.id === id);
    assert.equal((await api()).addressed, null);
    mark(id, 'plan-pricing', NOTE, MIN, { draft: 'plan-pricing' });
    const v = await api();
    assert.deepEqual([v.addressed?.by, v.check], ['plan-pricing', 'addressed']);
    const s = show(id);
    for (const k of ['addressed', 'check', 'shot', 'source', 'handed', 'waiting']) assert.deepEqual(v[k], s[k], k);
  });
}));
