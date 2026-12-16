// kit-1417: where outside lines live (outside@1). An outside writer's lines go in log/outside/<writer>.jsonl,
// which no fold reads; log-sync, the log rule, the fleet's landed check and its rebuild carry the folder;
// outsideLog reads it, keeping each file's parse; logGet, log-check and log-unsynced know it. The kit's
// functions run inside a fixture project's own kit: a copy whose dispatch evaluates a snippet in its scope.
// Each test names its checks (C1…) in kit-1417's acceptance table.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, line, write } from './lib/kit.mjs';

const ACME = 'outside-acme-m202612', NEXT = 'outside-acme-m202612-2', NOTES = 'outside-notes-m202612';
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const LOG = 'docs/devteam/project/log', RUN = 'docs/devteam/run', SCRIPTS = 'docs/devteam/scripts';
const fixtures = [];
after(() => fixtures.forEach((F) => F.done()));

// the tests' shared project, as it began: no log line, live or landed, and no cache
let shared = null;
function project() {
  shared ??= makeProject('outside-files');
  for (const d of ['log', 'cache']) fs.rmSync(path.join(shared.old, RUN, d), { recursive: true, force: true });
  shared.g(['reset', '-q', '--hard', shared.start], shared.old);
  shared.g(['clean', '-qfd', LOG], shared.old);
  shared.g(['push', '-qf', 'origin', `${shared.start}:main`], shared.old);
  return shared;
}
// a project with the probe beside its kit, ignored by git
function makeProject(name) {
  const F = fleetFixture(name, { home: true });
  fixtures.push(F);
  F.start = F.g(['rev-parse', 'HEAD'], F.old);
  const src = fs.readFileSync(path.join(F.old, SCRIPTS, 'devteam.mjs'), 'utf8');
  const a = src.indexOf('/* dispatch start */'), b = src.indexOf('/* dispatch end */');
  assert.ok(a > 0 && b > a, 'the dispatch region in devteam.mjs');
  // `reads`: every file opened or read whole by path, and how many bytes came out of it
  F.probeText = `${src.slice(0, a)}/* dispatch start */\n{
  const reads = [], fds = new Map();
  const { readFileSync, openSync, readSync } = fs;
  fs.readFileSync = (p, ...x) => { const r = readFileSync(p, ...x); if (typeof p === 'string') reads.push([p, Buffer.byteLength(r)]); return r; };
  fs.openSync = (p, ...x) => { const fd = openSync(p, ...x); fds.set(fd, p); return fd; };
  fs.readSync = (fd, ...x) => { const n = readSync(fd, ...x); reads.push([fds.get(fd), n]); return n; };
  const outsideReads = () => reads.filter(([p]) => String(p).includes('/log/outside/'));
  out(JSON.stringify(eval(readFileSync(process.env.OUTSIDE_SNIPPET, 'utf8')) ?? null));
}\n${src.slice(b)}`;
  fs.writeFileSync(path.join(F.old, SCRIPTS, 'probe.mjs'), F.probeText);
  fs.appendFileSync(path.join(F.old, '.git/info/exclude'), `${SCRIPTS}/probe*.mjs\n`);
  F.live = (f) => path.join(F.old, RUN, 'log', f);
  F.landed = (f) => path.join(F.old, LOG, f);
  F.cli = (args, role = SUP) => F.run(F.old, args, role);
  F.probe = (snippet, role = SUP) => {
    const file = path.join(F.base, 'snippet.js');
    fs.writeFileSync(file, snippet);
    const r = spawnSync(process.execPath, [path.join(F.old, SCRIPTS, 'probe.mjs')], { cwd: F.old, env: { ...F.env(role), DEVTEAM_OWN_KIT: '1', OUTSIDE_SNIPPET: file }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL', maxBuffer: 1 << 28 });
    assert.equal(r.status, 0, `the probe ran: ${r.stderr}`);
    return JSON.parse(r.stdout.trim().split('\n').pop()); // after what the kit itself prints
  };
  // main's project/log is these files ({ name: text }), pushed; this checkout has them too, unless behind
  F.onMain = (files, { behind = false } = {}) => {
    for (const [f, text] of Object.entries(files)) write(F.landed(f), text);
    F.g(['add', '-A', LOG], F.old);
    F.g(['commit', '-qm', 'chore-log: log'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    if (behind) F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
  };
  return F;
}

// an outside writer's line, its i-th: written i seconds into 2026-12-15 10:00, about a thing i hours into 2026-12-01
const stamp = (i, ms = 0) => new Date(Date.UTC(2026, 11, 15, 10, 0, i, ms)).toISOString();
const idOf = (by, i) => `o-20261215-${stamp(i).slice(11, 23).replace(/[:.]/g, '')}-${by}`;
const obs = (by, i, more = {}) => ({ id: idOf(by, i), type: 'observation', op: 'new', at: stamp(i), by, source: 'outside', source_channel: 'mail', observed_at: new Date(Date.UTC(2026, 11, 1, i)).toISOString(), subject: `Thing ${i}`, kind: 'fyi', detail: 'What was said.', source_key: `mail.thing-${i}`, ...more });
const set = (by, i, id, more) => ({ id, type: 'observation', op: 'set', at: stamp(i), by, ...more });
const row = (by, i, system, id, more = {}) => obs(by, i, { imported: { system, id }, ...more });
const text = (...ls) => ls.map(line).join('');
const file = (by) => `outside/${by}.jsonl`;
// a file of at least `bytes`, its lines a writer's own
const big = (by, bytes) => { const ls = []; for (let i = 0, n = 0; n < bytes; i++) { const l = line(obs(by, i, { detail: 'x'.repeat(3600) })); ls.push(l); n += l.length; } return ls.join(''); };
const read = (f) => fs.readFileSync(f, 'utf8');

test('C1-C3 appendLog writes an outside writer\'s line in outside/, after what main has', () => {
  const F = project();
  const add = (key) => F.probe(`const { fields } = outsideFields({ source_channel: 'mail', observed_at: '2026-12-01T09:00:00Z', subject: 'A thing', detail: 'Said.', source_key: '${key}' }, { by: '${ACME}', live: true }); dieThrows = true; (() => { try { return appendLog(fields, '${ACME}'); } catch (e) { return { refused: e.message }; } })()`);
  const off = F.probe(`dieThrows = true; (() => { try { return appendLog({ type: 'observation', source: 'outside', subject: 'x', kind: 'fyi', detail: 'x' }, '${ACME}'); } catch (e) { return { refused: e.message }; } })()`);
  assert.match(off.refused ?? '', /^log line refused: an outside observation's source_channel is required/, 'C1: a line off the contract');
  assert.ok(!fs.existsSync(F.live('outside')), 'C1: a refused line makes no folder');
  const first = add('mail.a');
  assert.equal(first.refused, undefined, 'C1: the line is taken, its folder made');
  assert.ok(fs.existsSync(F.live(file(ACME))), 'C1: the folder and the file are made');
  assert.deepEqual([JSON.parse(read(F.live(file(ACME)))), fs.readdirSync(F.live('outside'))], [first, [`${ACME}.jsonl`]], 'C1: the line alone is there, and the lock is gone');
  assert.ok(!fs.readdirSync(F.live('.')).some((f) => f.startsWith('outside-')), 'C1: nothing at the top level');
  const month = new Date().toISOString().slice(0, 7);
  assert.deepEqual(F.probe(`[['owner'], ['supervisor'], ['plan-x', 'ticket'], ['plan-x', 'message'], ['outside-12-fix', 'observation'], ['responder']].map(([by, t]) => logFileFor(by, t))`),
    [`owner-${month}.jsonl`, `supervisor-${month}.jsonl`, 'plan-x.jsonl', `plan-x-${month}.jsonl`, 'outside-12-fix.jsonl', 'responder.jsonl'], 'C2: every other writer\'s file is as it was');
  // main has three more lines than the live file, and this checkout hasn't pulled them
  const main = read(F.live(file(ACME))) + text(obs(ACME, 1), obs(ACME, 2), obs(ACME, 3));
  F.onMain({ [file(ACME)]: main }, { behind: true });
  const next = add('mail.b');
  assert.equal(read(F.live(file(ACME))), `${main}${JSON.stringify(next)}\n`, 'C3: main\'s lines, then the new one');
});

test('C4-C5 no fold reads outside/, and the log\'s key doesn\'t see it', () => {
  const F = project();
  F.cli(['problem', 'add', '--title', 'a thing', '--severity', '1']);
  const seen = () => F.probe('const l = readLog(), t = threadLog(); ({ outside: outsideReads(), objects: [...l.objects], lines: l.lines.length, threads: [...t.objects], read: reads.length })');
  const before = seen();
  assert.ok(before.read > 0 && before.objects.length > 0, 'the spy sees the fold\'s reads');
  const key = () => F.probe('logKey()');
  const keyBefore = key();
  write(F.live(file(ACME)), big(ACME, 20 * 1024 * 1024));
  assert.equal(key(), keyBefore, 'C5: a new outside file');
  const now = seen();
  assert.deepEqual(now.outside, [], 'C4: the fold opens nothing under outside/');
  assert.deepEqual([now.objects, now.lines, now.threads], [before.objects, before.lines, before.threads], 'C4: the same objects');
  fs.appendFileSync(F.live(file(ACME)), text(obs(ACME, 9000)));
  write(F.landed(file(NOTES)), text(obs(NOTES, 1)));
  assert.equal(key(), keyBefore, 'C5: an outside file that changed, and one in this checkout');
});

test('C25-C26 no session writes as an outside writer, whatever its line and its command', () => {
  const F = project();
  // a kit whose every line by an outside writer is whole and valid, so only who writes can refuse it
  const src = read(path.join(F.old, SCRIPTS, 'devteam.mjs')), head = 'function logLineFor(fields, by, id, at = nowIso()) {\n';
  assert.equal(src.split(head).length, 2, 'logLineFor in devteam.mjs');
  const { v, id, at, by: _, ...whole } = obs(ACME, 1);
  fs.writeFileSync(path.join(F.old, SCRIPTS, 'probe-whole.mjs'), src.replace(head, () => `${head}  if (writerClass(by) === 'outside') return { v: 1, id: \`o-\${at.slice(0, 10).replace(/-/g, '')}-\${at.slice(11, 23).replace(/[:.]/g, '')}-\${by}\`, at, by, ...${JSON.stringify(whole)} };\n`));
  const run = (args, role) => spawnSync(process.execPath, [path.join(F.old, SCRIPTS, 'probe-whole.mjs'), ...args], { cwd: F.old, env: { ...F.env(role), DEVTEAM_OWN_KIT: '1' }, encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL' });
  const logged = () => (fs.existsSync(F.live('.')) ? fs.readdirSync(F.live('.'), { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')).sort().map((f) => [f, read(F.live(f))]) : []);
  const REFUSED = /log line refused: an outside writer's lines belong in outside\/outside-acme-m202612\.jsonl/;
  for (const args of [
    ['observe', '--subject', 'app', '--kind', 'fyi', '--detail', 'x'],
    ['send', 'supervisor', 'hello', '--kind', 'info'],
    ['phase', 'build'],
    ['gate', 'lint', '--', 'true'],
  ]) {
    const before = logged();
    const r = run(args, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ACME });
    assert.ok(r.status !== 0 && REFUSED.test(r.stderr), `C25: ${args[0]}: exit ${r.status}: ${r.stderr}`);
    assert.deepEqual(logged(), before, `C25: ${args[0]} writes no line`);
    // the same command from a ticket's session does append, so it was the writer that was refused
    const ok = run(args, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'app-12-fix' });
    assert.equal(ok.status, 0, `${args[0]} runs for a ticket: ${ok.stderr}`);
    assert.notDeepEqual(logged(), before, `${args[0]} appends for a ticket`);
  }
  // nor as anyone else such a session names; nor does another session as an outside writer it names
  const append = (fields, as, role) => F.probe(`dieThrows = true; (() => { try { return appendLog(${JSON.stringify(fields)}, '${as}').by; } catch (e) { return e.message; } })()`, role);
  const note = { type: 'observation', source: 'supervisor', subject: 'x', kind: 'note', detail: 'x' };
  const { op, ...mine } = whole;
  assert.match(append(note, 'supervisor', { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ACME }), REFUSED, 'C26: such a session, naming the supervisor');
  const cursor = path.join(F.old, RUN, 'owner-cursor.json'); // made by the supervisor's first line where there is none
  fs.rmSync(cursor, { force: true });
  assert.match(append({ ...note, type: 'nothing' }, 'supervisor', { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ACME }), REFUSED, 'C26: who writes comes before what the line is');
  assert.ok(!fs.existsSync(cursor), 'C26: and before anything is written');
  assert.match(append(mine, ACME, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'app-12-fix' }), REFUSED, 'C26: a ticket\'s session, naming an outside writer');
  for (const [who, role] of [
    ['a planner', { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'signups' }],
    ['a thread\'s session', { DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: 't-20261215-100000000-owner' }],
    ['the responder', { DEVTEAM_ROLE: 'responder' }],
  ]) assert.match(append(mine, ACME, role), REFUSED, `C26: ${who}, naming an outside writer`);
  assert.equal(append(mine, ACME, SUP), ACME, 'C26: the supervisor, naming one, as the outside path does');
  assert.equal(append(mine, ACME, {}), ACME, 'C26: the supervisor with no role set, by its checkout');
  F.g(['checkout', '-q', '-b', `ticket/${ACME}`], F.old);
  const onBranch = append(note, 'supervisor', {});
  F.g(['checkout', '-q', 'main'], F.old);
  F.g(['branch', '-qD', `ticket/${ACME}`], F.old);
  assert.match(onBranch, REFUSED, 'C26: a session named by its branch');
});
