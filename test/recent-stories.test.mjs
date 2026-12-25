// Stories on GET /api/recent (kit-817): the recorded steps of an incident's fix, joined into one row
// by the dashboard's own reader. One real dashboard on a project of its own; each test writes the log
// lines a story needs and asks over HTTP. A preload in the dashboard notes what the route does: any
// child process it starts, and any read made under readLog (by the names on the stack).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const PROBE = `
const fs = require('node:fs');
const cp = require('node:child_process');
const note = fs.appendFileSync, out = process.env.RECENT_PROBE;
const stack = () => { const n = Error.stackTraceLimit; Error.stackTraceLimit = 80; const s = new Error().stack; Error.stackTraceLimit = n; return s; };
const say = (o) => note(out, JSON.stringify(o) + '\\n');
const { readFileSync, readSync } = fs;
// readLog keeps its fold for the process, so only its first call reads (before() makes that one see
// a line): those reads go to a file no test clears, and A4 asks it whatever test made the call
const log = (s) => s.includes('dashRoutesReads') && /\\bat readLog\\b/.test(s);
const sayLog = (o) => note(out + '.readlog', JSON.stringify(o) + '\\n');
fs.readFileSync = (p, ...a) => { const s = stack(); if (log(s)) sayLog({ readLog: String(p) }); return readFileSync(p, ...a); };
fs.readSync = (fd, ...a) => { const s = stack(); if (log(s)) sayLog({ readLog: fd }); return readSync(fd, ...a); };
for (const k of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) { const f = cp[k]; cp[k] = Object.assign((...a) => { if (stack().includes('dashRoutesReads')) say({ child: k }); return f(...a); }, f); }
require('node:module').syncBuiltinESMExports();
`;

let base, root, live, main, probe, dash, at;
before(async () => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-stories-'));
  probe = path.join(base, 'probe.jsonl');
  fs.writeFileSync(path.join(base, 'probe.cjs'), PROBE);
  const env = { ...process.env, HOME: base, CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') || ['TMUX', 'TMUX_PANE'].includes(k)) delete env[k];
  // the hub's port is named as an image hub's, so this dashboard starts none
  Object.assign(env, { DEVTEAM_HUB_PORT: String(PORTS + 4), DEVTEAM_IMAGE_HUB: String(PORTS + 4), DEVTEAM_PORT_BASE: String(PORTS + 5), RECENT_PROBE: probe, NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require ${path.join(base, 'probe.cjs')}`].filter(Boolean).join(' ') });
  root = bareProject(base, 'stories');
  for (const a of [['add', '-A'], ['commit', '-q', '-m', 'init']]) execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root });
  live = path.join(root, 'docs/devteam/run/log');
  main = path.join(root, 'docs/devteam/project/log');
  const d = await dashboardOnFreePort(root, env);
  dash = d.dash;
  at = `http://127.0.0.1:${d.port}`;
  // the dashboard's first ask reads a line, so a readLog called on the story path reads a file then
  fs.mkdirSync(live, { recursive: true });
  fs.writeFileSync(path.join(live, SUP), text([problem(0)]));
  await recent();
});
after(async () => { await dash?.stop(); if (base) fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
beforeEach(async () => {
  for (const d of [live, main]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
  await clear();
  fs.writeFileSync(probe, '');
});

const recentBody = async () => { const r = await fetch(`${at}/api/recent`); const b = await r.text(); assert.equal(r.status, 200, b); return b; };
const recent = async () => JSON.parse(await recentBody()).events;
const clear = async () => { for (const d of [live, main]) for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f)); assert.deepEqual(await recent(), [], 'files that went give nothing'); };
const stories = async () => (await recent()).filter((e) => e.kind === 'story');
// a story by its ticket
const storyOf = async (t, p = P) => (await stories()).find((e) => e.id === `${p}@${t}`);
const did = () => { const l = cliRead(fs.readFileSync, fs, probe, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)); fs.writeFileSync(probe, ''); return l; };

const T0 = Date.parse('2026-11-20T10:00:00.000Z');
const iso = (min) => new Date(T0 + min * 60000).toISOString();
const idAt = (prefix, time, by) => `${prefix}-${time.slice(0, 10).replace(/-/g, '')}-${time.slice(11, 23).replace(/[:.]/g, '')}-${by}`;
const PREFIX = { act: 'a', phase: 'h', problem: 'p', decision: 'd', observation: 'o' };
const line = (type, by, min, body) => ({ v: 1, id: idAt(PREFIX[type], iso(min), by), type, op: 'new', at: iso(min), by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), ...body });
const SUP = 'supervisor-2026-11.jsonl', OWN = 'owner-2026-11.jsonl';
const text = (lines) => lines.map((l) => `${JSON.stringify(l)}\n`).join('');
const fileOf = (l) => (['supervisor', 'owner'].includes(l.by) ? `${l.by}-2026-11.jsonl` : `${l.by}.jsonl`);
// each line appended to its writer's file, in the order given
const append = (...lines) => { for (const l of lines.flat()) fs.appendFileSync(path.join(live, fileOf(l)), text([l])); };

const TITLE = 'Checkout crashes on an empty cart';
const problem = (min, title = TITLE) => line('problem', 'supervisor', min, { title, severity: 2, realized: true, status: 'open', threatens: [], fingerprints: ['sentry:e1f2'], sensor: 'sentry' });
const P = idAt('p', iso(0), 'supervisor');
const P2 = idAt('p', iso(100), 'supervisor');
const T = 'app-40-empty-cart', T2 = 'app-41-empty-cart-again';
const decide = (min, refs, authority = 'rung', more = {}) => line('decision', 'supervisor', min, { class: 'incident-fix', scope: 'sev:low', what: 'fix the empty cart in lib/cart.js:12', rationale: 'stack frame lib/cart.js:12', refs, reversible: true, rung: 3, ceiling: 3, authority, ...(['answer', 'default'].includes(authority) ? { approved_by: 'q-20261120-095000000-supervisor' } : authority === 'standing-rule' ? { approved_by: 'k-20261120-095000000-owner' } : {}), ...more });
const D = (min) => idAt('d', iso(min), 'supervisor');
const ticket = (min, id = T, kind = 'fix', title = 'Guard the empty cart') => ({ v: 1, id, type: 'ticket', op: 'new', at: iso(min), by: 'supervisor', title, kind, size: 'S', risk: 'normal', touches: ['lib/cart.js'], done_when: ['a test'] });
const supersede = (min, from, to) => ({ v: 1, id: from, type: 'ticket', op: 'set', at: iso(min), by: 'supervisor', superseded_by: to });
const merged = (min, id = T) => line('act', 'supervisor', min, { class: 'merge-word', what: `merged ticket/${id} at abc1234`, refs: [id], reversible: true });
const started = (min, id = T) => line('phase', id, min, { from: null, to: 'starting' });
const obs = (min, kind, body) => line('observation', 'supervisor', min, { source: 'sentry', subject: P, detector: 'sensor', kind, detail: 'production text: TypeError at frame cart.js', severity: 0, valence: 0, ...body });
const deploy = (min, version = 'v1.2.0') => obs(min, 'deploy', { subject: 'sensor:sentry', detail: `sentry: release ${version} (commit 1111111) at ${iso(min)}`, source_key: `sensor:sentry:deploy:${version}` });
const O = (min) => idAt('o', iso(min), 'supervisor');
const SHA = 'abc1234def5678abc1234def5678abc1234def56';
const fixDeployed = (min, { p = P, t = T, dep = null, sha = SHA } = {}) => obs(min, 'fix-deployed', { subject: p, refs: [p, t, ...(dep ? [dep] : [])], source_key: `sensor:fix-deployed:${p}:${sha}` });
const outcome = (min, { p = P, t = T, d = null, dep = null, valence = 1 } = {}) => obs(min, 'outcome', { subject: p, valence, refs: [...(d ? [d] : []), t, ...(dep ? [dep] : []), p], source_key: `sensor:verified:${p}:${SHA}:${min}` });
const regressed = (min, { p = P, t = T } = {}) => obs(min, 'fix-regressed', { subject: p, valence: -2, severity: 3, refs: [p, t], source_key: `sensor:fix-regressed:${p}:${SHA}:${min}` });
const recurred = (min, { p = P } = {}) => obs(min, 'recurred', { subject: idAt('p', iso(min), 'supervisor'), valence: -1, refs: [p, idAt('p', iso(min), 'supervisor')], source_key: `sensor:recurred:${p}:${min}` });
const setProblem = (min, body, by = 'supervisor', p = P) => ({ v: 1, id: p, type: 'problem', op: 'set', at: iso(min), by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), ...body });
const correct = (min, d, by) => ({ v: 1, id: d, type: 'decision', op: 'set', at: iso(min), by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), corrected: { reason: 'wrong call' } });

const step = (s, min, type, id, words) => ({ step: s, at: iso(min), ref: { type, id }, text: words });
// the opening steps: spotted at 0, decided at 1, ticket at 2
const opening = [step('spotted', 0, 'problem', P, 'in sentry'), step('decided', 1, 'decision', D(1), 'to fix it'), step('ticket', 2, 'ticket', T, 'Guard the empty cart')];

test('stories A1: each state, each step only once its line is there, and no story without a fix ticket', async () => {
  const want = (words, steps, more = {}) => ({ id: `${P}@${T}`, at: steps.at(-1).at, kind: 'story', ref: { type: 'ticket', id: T }, text: TITLE, story: { words, mark: 'Started on its own', ...more, steps } });
  append(problem(0));
  assert.deepEqual(await stories(), [], 'only spotted: no story');
  append(decide(1, [P, T]));
  assert.deepEqual(await stories(), [], "decided, its ticket not made yet: no story");
  append(ticket(2));
  assert.deepEqual(await stories(), [want('Not fixed yet', opening)], 'its ticket exists: the story begins');
  const m = step('merged', 3, 'act', idAt('a', iso(3), 'supervisor'), 'Guard the empty cart');
  append(merged(3));
  assert.deepEqual(await stories(), [want('Fixed, not confirmed yet', [...opening, m])], 'merged');
  append(deploy(4));
  assert.deepEqual(await stories(), [want('Fixed, not confirmed yet', [...opening, m])], 'a deploy is no step of its own');
  const r = step('released', 5, 'observation', O(5), 'v1.2.0');
  append(fixDeployed(5, { dep: O(4) }));
  assert.deepEqual(await stories(), [want('Fixed, not confirmed yet', [...opening, m, r])], 'released, its version from the deploy it names');
  append(setProblem(5, { status: 'verifying', verify: { commit: SHA, from: iso(4), until: iso(1444), assumed: false } }));
  assert.deepEqual(await stories(), [want('Fixed, not confirmed yet', [...opening, m, r], { until: iso(1444) })], 'verifying: watched until');
  append(setProblem(1445, { status: 'resolved', verify: { commit: SHA, from: iso(4), until: iso(1444), assumed: false, unverified: false } }));
  assert.deepEqual(await stories(), [want('Fixed, not confirmed yet', [...opening, m, r])], 'resolved with no outcome yet: never confirmed');
  const c = step('checked', 1446, 'observation', O(1446), 'Confirmed: quiet since the fix');
  append(outcome(1446, { d: D(1), dep: O(4) }));
  assert.deepEqual(await stories(), [want('Fixed and confirmed', [...opening, m, r, c])], 'its outcome: confirmed');

  // lines that aren't a story's give no step: a worker's outcome, one not from a sensor, a valence
  // outside 0 and 1; and a ticket dated over a minute ahead gives no story
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), merged(3));
  const plain = await stories();
  append({ ...outcome(4), by: T, id: idAt('o', iso(4), T) }, { ...outcome(5), detector: 'self' }, outcome(6, { valence: 2 }));
  assert.deepEqual(await stories(), plain, "a worker's outcome, one not a sensor's, and valence 2 join no story");
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(Math.ceil((Date.now() - T0) / 60000) + 60));
  assert.deepEqual(await stories(), [], 'a ticket dated an hour ahead: no story');

  // no story: a decision whose ticket doesn't exist, or isn't kind fix; a fix ticket no decision names
  for (const [why, lines] of [
    ['no decision', [problem(0), ticket(2)]],
    ['a decision naming no ticket that exists', [problem(0), decide(1, [P, T])]],
    ['a chore ticket', [problem(0), ticket(2, T, 'chore'), decide(3, [P, T])]],
    ['a build ticket', [problem(0), ticket(2, T, 'build'), decide(3, [P, T])]],
    ['a decision of another class', [problem(0), ticket(2), decide(3, [P, T], 'rung', { class: 'production-remediation' })]],
    ['a problem with no fingerprints', [{ ...problem(0), fingerprints: [] }, ticket(2), decide(3, [P, T])]],
    ['a decision written by a session', [problem(0), ticket(2), { ...decide(3, [P, T]), by: 'app-12-login', id: idAt('d', iso(3), 'app-12-login') }]],
  ]) {
    await clear();
    append(lines);
    assert.deepEqual(await stories(), [], why);
  }
});

test('stories A2: the mark is the recorded authority, corrections mark their own, and each ending reads as the design says', async () => {
  const markOf = async (lines) => { await clear(); append(lines); return (await storyOf(T))?.story.mark; };
  for (const [authority, mark] of [['rung', 'Started on its own'], ['standing-rule', 'Started on its own'], ['default', 'Went ahead with no answer'], ['answer', 'You answered']]) {
    // no ladder and no question in this project: the recorded authority is read as written, never judged now
    assert.equal(await markOf([problem(0), decide(1, [P, T], authority), ticket(2)]), mark, authority);
  }
  assert.equal(await markOf([problem(0), decide(1, [P, T]), ticket(2), correct(3, D(1), 'owner')]), 'You corrected this', "the owner's correction");
  assert.equal(await markOf([problem(0), decide(1, [P, T]), ticket(2), correct(3, D(1), 'supervisor')]), 'Corrected', "the supervisor's correction");
  // a corrected decision's other story keeps its own mark
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), decide(3, [P, T2], 'default'), ticket(4, T2), correct(5, D(1), 'owner'));
  assert.equal((await storyOf(T)).story.mark, 'You corrected this');
  assert.equal((await storyOf(T2)).story.mark, 'Went ahead with no answer', "the other decision's story keeps its mark");

  const fixed = [problem(0), decide(1, [P, T]), ticket(2), merged(3)];
  const ending = async (lines) => { await clear(); append(fixed, lines); const s = await storyOf(T); return { words: s.story.words, steps: s.story.steps.slice(4).map((x) => `${x.step}: ${x.text}`) }; };
  assert.deepEqual(await ending([fixDeployed(5), outcome(6, { valence: 1 })]), { words: 'Fixed and confirmed', steps: ['released: Assumed released', 'checked: Confirmed: quiet since the fix'] }, 'assumed released, then confirmed');
  assert.deepEqual(await ending([deploy(4), fixDeployed(5), outcome(6, { dep: O(4) })]), { words: 'Fixed and confirmed', steps: ['released: v1.2.0', 'checked: Confirmed: quiet since the fix'] }, "the version from the outcome's deploy");
  assert.deepEqual(await ending([fixDeployed(5), outcome(6, { valence: 0 })]), { words: "Fixed, can't be sure", steps: ['released: Assumed released', 'checked: Quiet, but seen too rarely to be sure'] }, 'unverified');
  assert.deepEqual(await ending([fixDeployed(5), regressed(6)]), { words: 'Came back', steps: ['released: Assumed released', 'checked: Came back after the release'] }, 'regressed');
  assert.deepEqual(await ending([fixDeployed(5), outcome(6), recurred(7)]), { words: 'Came back', steps: ['released: Assumed released', 'checked: Confirmed: quiet since the fix', 'came-back: Came back later'] }, 'an assumed release that came back: still assumed released');
  assert.deepEqual(await ending([fixDeployed(5), recurred(6)]), { words: 'Fixed, not confirmed yet', steps: ['released: Assumed released'] }, 'a recurrence with no outcome before it is no step');
  assert.deepEqual(await ending([recurred(5), fixDeployed(6), outcome(7)]), { words: 'Fixed and confirmed', steps: ['released: Assumed released', 'checked: Confirmed: quiet since the fix'] }, 'a recurrence before the outcome is no step');
  await clear();
  append(fixed, fixDeployed(4), outcome(5), decide(10, [P, T2]), ticket(11, T2), merged(12, T2), fixDeployed(13, { t: T2 }), outcome(14, { t: T2 }), recurred(15));
  assert.equal((await storyOf(T2)).story.words, 'Came back', 'the newest story with an outcome came back');
  assert.equal((await storyOf(T)).story.words, 'Fixed and confirmed', 'an older story with an outcome keeps its words');
});

test('stories A3: one story per problem and followed ticket, joined on what the observations name; the latest line wins', async () => {
  // two decisions leading to one ticket (decided again at a new severity): one story, the first mark that applies
  append(problem(0), decide(1, [P, T]), ticket(2), decide(3, [P, T], 'default', { scope: 'sev:high' }));
  let s = await stories();
  assert.equal(s.length, 1, 'one story');
  assert.equal(s[0].story.mark, 'Went ahead with no answer', 'Went ahead with no answer comes before Started on its own');
  assert.deepEqual(s[0].story.steps.filter((x) => x.step === 'decided').map((x) => x.ref.id), [D(1), D(3)], 'both decisions are steps');
  // final-1 F2: across two decisions of one story, the owner's correction comes before the supervisor's
  append(correct(5, D(1), 'supervisor'), correct(6, D(3), 'owner'));
  assert.equal((await storyOf(T)).story.mark, 'You corrected this', "the owner's correction of one decision before the supervisor's of the other");
  // a superseded ticket is followed: its decision and its successor's share the successor's story
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), started(2, T), ticket(3, T2), supersede(4, T, T2), merged(5, T2));
  assert.deepEqual((await recent()).filter((e) => e.ref.id === T), [], "the superseded ticket's own rows go too");
  s = await stories();
  assert.deepEqual(s.map((e) => e.id), [`${P}@${T2}`], 'one story, on the ticket followed to');
  assert.equal(s[0].story.words, 'Fixed, not confirmed yet', "the followed ticket's merge");
  // a second decision's own ticket is its own story; its outcome never confirms the first
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), merged(3), decide(10, [P, T2]), ticket(11, T2), merged(12, T2), fixDeployed(13, { t: T2 }), outcome(14, { t: T2 }));
  assert.equal((await storyOf(T2)).story.words, 'Fixed and confirmed');
  assert.equal((await storyOf(T)).story.words, 'Fixed, not confirmed yet', "the second fix's outcome doesn't confirm the first");
  // nor does another problem's outcome that names the same ticket
  await clear();
  append(problem(0), problem(100, 'Payment page times out'), ticket(101), decide(102, [P, T]), decide(103, [P2, T]), merged(104), fixDeployed(105, { p: P2 }), outcome(106, { p: P2 }));
  assert.equal((await storyOf(T, P2)).story.words, 'Fixed and confirmed');
  assert.equal((await storyOf(T, P)).story.words, 'Fixed, not confirmed yet', "another problem's outcome doesn't confirm it");
  // an owner's line on the problem moves only its newest story
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), merged(3), decide(10, [P, T2]), ticket(11, T2), setProblem(20, { status: 'resolved' }, 'owner'));
  assert.equal((await storyOf(T2)).story.words, 'You closed it', 'the newest story');
  assert.equal((await storyOf(T)).story.words, 'Fixed, not confirmed yet', 'the older story keeps its words');
  // a close written before the newer story's ticket existed stays the older story's
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), merged(3), setProblem(5, { status: 'resolved' }, 'owner'), decide(10, [P, T2]), ticket(11, T2));
  assert.equal((await storyOf(T)).story.words, 'You closed it', 'the story that was newest when the owner closed it');
  assert.equal((await storyOf(T2)).story.words, 'Not fixed yet', 'a story begun after the close');
  // the latest line wins, each added in turn
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), merged(3), fixDeployed(4));
  for (const [l, words] of [
    [outcome(5), 'Fixed and confirmed'],
    [setProblem(6, { status: 'resolved' }, 'owner'), 'You closed it'],
    [setProblem(7, { status: 'open' }, 'owner'), 'You reopened it'],
    [recurred(8), 'Came back'],
    [setProblem(9, { status: 'resolved' }, 'owner'), 'You closed it'],
    [regressed(10), 'Came back'],
    [outcome(11, { valence: 0 }), "Fixed, can't be sure"],
  ]) {
    append(l);
    assert.equal((await storyOf(T)).story.words, words, `${l.kind ?? l.status}`);
  }
  // until: only while the problem is verifying and verify.commit is the commit in this story's fix-deployed
  const untilOf = async (lines) => { await clear(); append(problem(0), decide(1, [P, T]), ticket(2), merged(3), lines); return (await storyOf(T)).story.until; };
  const v = (commit, status = 'verifying') => setProblem(5, { status, verify: { commit, from: iso(4), until: iso(1444), assumed: true } });
  assert.equal(await untilOf([fixDeployed(4), v(SHA)]), iso(1444), 'verifying, its commit');
  assert.equal(await untilOf([fixDeployed(4), v('9999999999999999999999999999999999999999')]), undefined, 'another commit');
  assert.equal(await untilOf([fixDeployed(4), v(SHA, 'mitigating')]), undefined, 'not verifying');
  assert.equal(await untilOf([v(SHA)]), undefined, 'no fix-deployed of its own');
  const OTHER = '9999999999999999999999999999999999999999';
  await clear();
  append(problem(0), decide(1, [P, T]), ticket(2), merged(3), fixDeployed(4, { sha: OTHER }), decide(10, [P, T2]), ticket(11, T2), merged(12, T2), fixDeployed(13, { t: T2 }), v(SHA));
  assert.equal((await storyOf(T2)).story.until, iso(1444), "the story whose fix-deployed is verify.commit's");
  assert.equal((await storyOf(T)).story.until, undefined, "another story of the problem, its own fix-deployed another commit's");
});

test('stories A4: /api/recent carries the story in place of its ticket rows, in the design shape, with nothing private, and no child process or readLog', async () => {
  // 199 characters, then an astral one across the cut (two UTF-16 units)
  const long = `${'Ünïcode title '.repeat(13)}${'x'.repeat(199 - 13 * 14)}🚀 and more`;
  append(problem(0, long), decide(1, [P, T]), started(2, T), ticket(2), merged(3), deploy(4), fixDeployed(5, { dep: O(4) }), merged(6, 'app-50-other'));
  // a first ask reads the files; the next one, after a line is added, is the one watched
  await recent();
  did();
  append(outcome(7, { d: D(1), dep: O(4) }));
  const body = await recentBody();
  const l = did();
  assert.deepEqual(l.filter((x) => x.child), [], 'no child process');
  assert.equal(fs.existsSync(`${probe}.readlog`) ? cliRead(fs.readFileSync, fs, `${probe}.readlog`, 'utf8') : '', '', 'no read under readLog, in this test or any before it');
  // no fingerprint, frame, decision words, template or event text
  for (const secret of ['sentry:e1f2', 'lib/cart.js', 'TypeError', 'frame']) assert.ok(!body.includes(secret), `no ${secret} in the body`);
  assert.equal(JSON.parse(body).events.find((e) => e.kind === 'story')?.text, [...long].slice(0, 200).join(''), 'the title is 200 characters, the astral one whole');
  const events = JSON.parse(body).events;
  assert.deepEqual(events.map((e) => `${e.kind} ${e.ref.id}`), [`story ${T}`, 'merged app-50-other'], "the story at its latest step's time, and none of its ticket's own rows");
  assert.deepEqual(events[0], {
    id: `${P}@${T}`, at: iso(7), kind: 'story', ref: { type: 'ticket', id: T }, text: [...long].slice(0, 200).join(''),
    story: {
      words: 'Fixed and confirmed', mark: 'Started on its own',
      steps: [
        step('spotted', 0, 'problem', P, 'in sentry'), step('decided', 1, 'decision', D(1), 'to fix it'), step('ticket', 2, 'ticket', T, 'Guard the empty cart'),
        step('merged', 3, 'act', idAt('a', iso(3), 'supervisor'), 'Guard the empty cart'), step('released', 5, 'observation', O(5), 'v1.2.0'), step('checked', 7, 'observation', O(7), 'Confirmed: quiet since the fix'),
      ],
    },
  }, "the design's shape, the title cut at 200 characters");
});

test("stories A4: a sensor's name is cut at 60 characters and a version at 80", async () => {
  const sensor = `s${'n'.repeat(70)}`, version = `v${'9'.repeat(90)}`;
  append({ ...problem(0), sensor }, decide(1, [P, T]), ticket(2), deploy(3, version), fixDeployed(4, { dep: O(3) }));
  const steps = (await storyOf(T)).story.steps;
  assert.equal(steps[0].text, `in ${sensor.slice(0, 60)}`, 'the sensor at 60');
  assert.equal(steps.at(-1).text, version.slice(0, 80), 'the version at 80');
});

test('stories A4: the rows a story stands in for go before the list is cut to ten', async () => {
  // twelve other tickets started, then the story's own ticket's rows, newest of all
  const others = Array.from({ length: 12 }, (_, i) => `app-${60 + i}-other`);
  append(problem(0), decide(1, [P, T]), ticket(2), merged(3), others.map((id, i) => started(10 + i, id)), line('phase', T, 30, { from: 'build', to: 'blocked' }), line('phase', T, 31, { from: 'blocked', to: 'build' }));
  const events = await recent();
  assert.equal(events.length, 10, 'ten rows while older events exist');
  // the story's time is its merge, older than the others: neither it nor its ticket's rows are among the ten
  assert.deepEqual(events.map((e) => e.ref.id), others.slice(2).reverse(), 'the ten newest other rows');
});

// final-1 F1: the story path is linear. 2,500 incidents, each with a decision, a fix ticket, its
// merge, a deploy, its fix-deployed, a verifying line and an outcome: 20,000 story lines. An ask after a
// story line is appended folds and joins them all again; quadratic, half as many took 3 to 14 s an ask.
test('stories A4: an ask after a story line on a 20,000-line log stays under 3 s', async (t) => {
  const lines = [];
  for (let i = 0; i < 2500; i++) {
    const m = 8 * i, p = idAt('p', iso(m), 'supervisor'), t = `app-${1000 + i}-fix`, dep = idAt('o', iso(m + 4), 'supervisor');
    lines.push(
      { ...problem(m), id: p },
      decide(m + 1, [p, t]),
      ticket(m + 2, t),
      merged(m + 3, t),
      deploy(m + 4, `v${i}`),
      fixDeployed(m + 5, { p, t, dep }),
      setProblem(m + 6, { status: 'verifying', verify: { commit: SHA, from: iso(m + 4), until: iso(m + 7), assumed: false } }, 'supervisor', p),
      outcome(m + 7, { p, t, dep }),
    );
  }
  fs.writeFileSync(path.join(live, SUP), text(lines));
  assert.equal((await stories()).length, 10, 'the newest ten are stories');
  append(deploy(8 * 2500, 'v-last'));
  const t0 = performance.now();
  await recent();
  const ms = performance.now() - t0;
  t.diagnostic(`the ask after a story line: ${Math.round(ms)} ms`);
  assert.ok(ms < 3000, `an ask after a story line took ${Math.round(ms)} ms`);
});
