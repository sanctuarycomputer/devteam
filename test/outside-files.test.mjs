// kit-1417: where outside lines live (outside@1). An outside writer's lines go in log/outside/<writer>.jsonl,
// which no fold reads; log-sync, the log rule, the fleet's landed check and its rebuild carry the folder;
// outsideLog reads it, keeping each file's parse; logGet, log-check and log-unsynced know it. The kit's
// functions run inside a fixture project's own kit: a probe (kitProbe) that evaluates a snippet with the kit's
// functions in scope, at the source and in the package alike.
// Each test names its checks (C1…) in kit-1417's acceptance table.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, line, write, REAL_GIT } from './lib/kit.mjs';
import { kitProbe, kitDecl } from './lib/kit-code.mjs';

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
  const kit = path.join(F.old, 'docs/devteam');
  // the script that holds logLineFor (C25), found before the probe is there: at the source the probe is a second copy
  F.lineFor = path.join(kit, kitDecl(kit, 'logLineFor').file);
  // the kit's git calls go through a git of the test's, ahead of the real one on PATH: while the file
  // OUTSIDE_GIT_FAIL names holds a rule, the calls it names fail, as a git that can't list or read would.
  // tree: gitTreeIds' ls-tree; batch: gitBatch's cat-file --batch; show: every show; show-outside: a show
  // of a file under log/outside/; show-again <end>: a show of a path ending so, after its first
  F.gitFail = path.join(F.base, 'git-fail');
  write(path.join(F.base, 'git-shim', 'git'), `#!/bin/sh
f="$OUTSIDE_GIT_FAIL"
if [ -n "$f" ] && [ -f "$f" ]; then
  while IFS= read -r rule; do
    case "$rule:$1" in
      tree:ls-tree) case " $* " in *" -z --full-tree "*) exit 128 ;; esac ;;
      batch:cat-file) if [ "$2" = --batch ]; then exit 128; fi ;;
      show:show) exit 128 ;;
      show-outside:show) case "$2" in */log/outside/*) exit 128 ;; esac ;;
      "show-again "*:show) case "$2" in *"\${rule#show-again }") n=$(cat "$f.n" 2>/dev/null || echo 0); echo $((n + 1)) > "$f.n"; if [ "$n" -gt 0 ]; then exit 128; fi ;; esac ;;
    esac
  done < "$f"
fi
exec "${REAL_GIT}" "$@"
`);
  fs.chmodSync(path.join(F.base, 'git-shim', 'git'), 0o755);
  // `reads`: every file opened or read whole by path, and how many bytes came out of it.
  // breakGit(...rules) and mendGit() set and clear the rules. refusing(fn): fn's result, or { refused } with
  // what the kit died saying (die's exit taken as a throw, as dieThrows would, which a module's importer can't set),
  // or with the message of what fn threw
  F.probePath = kitProbe(kit, 'probe.mjs', {
    names: ['out', 'readLog', 'threadLog', 'logKey', 'outsideLog', 'outsideFields', 'appendLog', 'logFileFor', 'logObjects', 'logGet', 'provenanceOf', 'ownerRefHolds', 'mainSha', 'logRule', 'fleetUndo', 'logUnsynced'],
    body: `  const reads = [], fds = new Map();
  const { readFileSync, openSync, readSync } = fs;
  fs.readFileSync = (p, ...x) => { const r = readFileSync(p, ...x); if (typeof p === 'string') reads.push([p, Buffer.byteLength(r)]); return r; };
  fs.openSync = (p, ...x) => { const fd = openSync(p, ...x); fds.set(fd, p); return fd; };
  fs.readSync = (fd, ...x) => { const n = readSync(fd, ...x); reads.push([fds.get(fd), n]); return n; };
  const outsideReads = () => reads.filter(([p]) => String(p).includes('/log/outside/'));
  const breakGit = (...rules) => fs.writeFileSync(process.env.OUTSIDE_GIT_FAIL, rules.map((r) => r + '\\n').join(''));
  const mendGit = () => { for (const f of [process.env.OUTSIDE_GIT_FAIL, process.env.OUTSIDE_GIT_FAIL + '.n']) fs.rmSync(f, { force: true }); };
  const refusing = (fn) => {
    const { exit } = process, write = process.stderr.write, said = [];
    process.stderr.write = (s) => { said.push(String(s)); return true; };
    process.exit = () => { throw Object.assign(new Error('exit'), { died: true }); };
    try { return fn(); } catch (e) {
      // a throw of its own is a refusal too, by its message, as the snippets' catch took it before
      if (!e?.died) return { refused: e?.message ?? String(e) };
      const m = said.filter((s) => s.startsWith('devteam: ') && !s.startsWith('devteam: warning: ')).pop() ?? '';
      return { refused: m.slice('devteam: '.length).replace(/\\n$/, '') };
    } finally { process.exit = exit; process.stderr.write = write; }
  };
  out(JSON.stringify(eval(readFileSync(process.env.OUTSIDE_SNIPPET, 'utf8')) ?? null));`,
  });
  fs.appendFileSync(path.join(F.old, '.git/info/exclude'), `${SCRIPTS}/probe*.mjs\n`);
  F.live = (f) => path.join(F.old, RUN, 'log', f);
  F.landed = (f) => path.join(F.old, LOG, f);
  F.cli = (args, role = SUP) => F.run(F.old, args, role);
  F.probe = (snippet, role = SUP) => {
    const file = path.join(F.base, 'snippet.js');
    fs.writeFileSync(file, snippet);
    const env = F.env(role);
    const r = spawnSync(process.execPath, [F.probePath], { cwd: F.old, env: { ...env, PATH: `${path.join(F.base, 'git-shim')}${path.delimiter}${env.PATH}`, OUTSIDE_GIT_FAIL: F.gitFail, DEVTEAM_OWN_KIT: '1', OUTSIDE_SNIPPET: file }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL', maxBuffer: 1 << 28 });
    for (const f of [F.gitFail, `${F.gitFail}.n`]) fs.rmSync(f, { force: true });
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
  const add = (key) => F.probe(`const { fields } = outsideFields({ source_channel: 'mail', observed_at: '2026-12-01T09:00:00Z', subject: 'A thing', detail: 'Said.', source_key: '${key}' }, { by: '${ACME}', live: true }); refusing(() => appendLog(fields, '${ACME}'))`);
  const off = F.probe(`refusing(() => appendLog({ type: 'observation', source: 'outside', subject: 'x', kind: 'fyi', detail: 'x' }, '${ACME}'))`);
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

test('C6-C9 outsideLog: each line once, sets applied, by when it happened, and what is wrong', () => {
  const F = project();
  assert.deepEqual(F.probe('const { observations, errors, files } = outsideLog(); ({ observations, errors, files })'), { observations: [], errors: [], files: [] }, 'C6: no outside line yet');
  write(F.live('outside'), 'x');
  assert.equal(F.probe('(() => { try { return outsideLog().files; } catch (e) { return e.code; } })()'), 'ENOTDIR', 'C6: a folder that can\'t be read is never taken for empty');
  fs.rmSync(F.live('outside'));
  const old = [obs(ACME, 1, { observed_at: '2026-12-09T00:00:00.000Z' }), obs(ACME, 2)], later = [obs(ACME, 3, { observed_at: '2026-11-01T00:00:00.000Z' })];
  F.onMain({ [file(NOTES)]: text(row(NOTES, 4, 'notes', 'n-1', { sightings: 2 }), row(NOTES, 5, 'notes', 'n-2')) }, { behind: true });
  F.g(['pull', '-q', 'origin', 'main'], F.old);
  F.onMain({ [file('outside-mail-m202611')]: text(obs('outside-mail-m202611', 6)) }, { behind: true });
  // a file only this checkout has; a live file that holds what the checkout's copy has and one line more; a set dated before the line it is on
  write(F.landed(file('outside-mail-m202610')), text(obs('outside-mail-m202610', 10)));
  write(F.landed(file(ACME)), text(...old));
  // and an older set, in a file read after the newer one's
  write(F.live(file(ACME)), text(...old, ...later, set(ACME, 5, idOf(NOTES, 4), { sightings: 2, last_seen_at: '2026-12-01T00:00:00.000Z' })));
  write(F.live(file(NEXT)), text(set(NEXT, 0, idOf(NOTES, 5), { sightings: 2, last_seen_at: '2026-12-02T00:00:00.000Z' }), set(NEXT, 7, idOf(NOTES, 4), { sightings: 3 }), set(NEXT, 8, idOf(NOTES, 4), { sightings: 4, last_seen_at: '2026-12-03T00:00:00.000Z' })));
  const all = F.probe('const { observations, errors } = outsideLog(); ({ observations, errors })');
  assert.deepEqual(all.errors, [], 'C6: nothing wrong');
  assert.deepEqual(all.observations.map((o) => o.id), [idOf(ACME, 3), idOf(ACME, 2), idOf(NOTES, 4), idOf(NOTES, 5), idOf('outside-mail-m202611', 6), idOf('outside-mail-m202610', 10), idOf(ACME, 1)], 'C6: each line once, from every copy, main\'s unpulled file too, by observed_at');
  const at = (id) => all.observations.find((o) => o.id === id);
  assert.deepEqual([[4, 'last_seen_at'], [5, 'last_seen_at']].map(([i, k]) => [at(idOf(NOTES, i)).sightings, at(idOf(NOTES, i))[k]]), [[4, '2026-12-03T00:00:00.000Z'], [2, '2026-12-02T00:00:00.000Z']], 'C7: the latest set counts, and one dated before its line');
  const { id, at: created_at, by: created_by, op, ...body } = old[1];
  assert.deepEqual(at(id), { id, ...body, created_at, created_by, updates: [] }, 'C7: shaped as the fold shapes a record');
  const { at: was, by: whose, op: _, ...seen } = row(NOTES, 4, 'notes', 'n-1');
  assert.deepEqual(at(seen.id), { ...seen, created_at: was, created_by: whose, sightings: 4, last_seen_at: '2026-12-03T00:00:00.000Z', updates: [
    { at: stamp(5), by: ACME, sightings: 2, last_seen_at: '2026-12-01T00:00:00.000Z' },
    { at: stamp(7), by: NEXT, sightings: 3 },
    { at: stamp(8), by: NEXT, sightings: 4, last_seen_at: '2026-12-03T00:00:00.000Z' },
  ] }, 'C7: a set changes the two fields and is listed, nothing more');

  // what is wrong, each on its own line of one file
  write(F.live(file(NEXT)), text(
    row(NEXT, 11, 'acme', 'r-1'), row(NEXT, 12, 'acme', 'r-1'), row(NEXT, 13, 'acme', 'r-2'),
    set(NEXT, 14, idOf(ACME, 59), { sightings: 2 }), set(NEXT, 15, 'o-20261215-100000000-supervisor', { sightings: 2 }),
    { ...row(NEXT, 13, 'acme', 'r-3'), at: stamp(16) }, { ...obs(NEXT, 17), by: ACME }));
  write(F.live(file(ACME)), text(...old, ...later, row(ACME, 18, 'acme', 'r-2')));
  write(F.live(file('outside-notes-m202612-2')), text(row('outside-notes-m202612-2', 19, 'notes', 'r-1')));
  const bad = F.probe(`const { observations, objects, errors } = outsideLog(); ({ ids: observations.map((o) => o.id), errors, twice: objects.get('${idOf(NEXT, 13)}').imported.id })`);
  assert.deepEqual([...bad.errors].sort(), [
    `${file(ACME)}:4: acme's row "r-2" is already imported, at ${file(NEXT)}:3`,
    `${file(NEXT)}:2: acme's row "r-1" is already imported, at ${file(NEXT)}:1`,
    `${file(NEXT)}:4: a set on ${idOf(ACME, 59)}, which is no outside observation here`,
    `${file(NEXT)}:5: an outside writer sets outside observations only`,
    `${file(NEXT)}:6: a second line with the id ${idOf(NEXT, 13)}`,
    `${file(NEXT)}:7: by "${ACME}" does not match the file's writer "${NEXT}"`,
  ].sort(), 'C8: each error names its line, and another system\'s row of the same id is none');
  assert.equal(bad.twice, 'r-2', 'C8: of two lines with one id, the first stands');
  assert.ok([11, 12, 13].every((i) => bad.ids.includes(idOf(NEXT, i))) && bad.ids.length === 12, 'C9: both lines of one row stay, so neither is hidden');
});

test('C10-C11 outsideLog keeps each file\'s parse across processes', () => {
  const F = project();
  write(F.live(file(ACME)), text(obs(ACME, 1), obs(ACME, 2)));
  F.onMain({ [file(NOTES)]: text(obs(NOTES, 3)) });
  const store = path.join(F.old, RUN, 'cache/outside-lines.json');
  const look = (role) => F.probe('const a = outsideLog(), n = outsideLog.parsed ?? 0, b = outsideLog(); ({ parsed: n, again: (outsideLog.parsed ?? 0) - n, same: a === b, reads: outsideReads().length, observations: a.observations, errors: a.errors })', role);
  const operator = look({ DEVTEAM_ROLE: 'operator' });
  assert.ok(operator.parsed === 2 && !fs.existsSync(store), 'C11: the box operator reads, and keeps nothing');
  const first = look();
  assert.deepEqual([first.parsed, first.again, first.same, first.observations.length], [2, 0, true, 3], 'C10: each file parsed once in a process');
  const second = look();
  assert.deepEqual([second.parsed, second.reads], [0, 0], 'C10: a second process parses no file, and opens none');
  assert.deepEqual(second.observations, first.observations, 'C10: the same observations');
  // what makes an entry stale: its live copy, its checkout copy, main's copy, the store itself
  fs.appendFileSync(F.live(file(ACME)), text(obs(ACME, 4)));
  const grown = look();
  assert.deepEqual([grown.parsed, grown.observations.length], [1, 4], 'C11: a line written since is read');
  F.onMain({ [file(NOTES)]: text(obs(NOTES, 3), obs(NOTES, 5)) }, { behind: true });
  assert.equal(look().observations.length, 5, 'C11: a line landed on main since is read');
  const j = JSON.parse(read(store));
  fs.writeFileSync(store, JSON.stringify({ ...j, kit: 'another kit' }));
  assert.equal(look().parsed, 2, 'C11: another kit\'s parse is not this one\'s');
  for (const bad of ['{', JSON.stringify({ ...j, files: { [file(ACME)]: { ...j.files[file(ACME)], lines: 3 } } })]) {
    fs.writeFileSync(store, bad);
    assert.equal(look().observations.length, 5, 'C11: a store that can\'t be read costs a parse, never an error');
  }
  const MAIL = 'outside-mail-m202612';
  write(F.landed(file(MAIL)), text(obs(MAIL, 7)));
  assert.equal(look().observations.length, 6, 'a file only this checkout has');
  fs.appendFileSync(F.landed(file(MAIL)), text(obs(MAIL, 8)));
  assert.equal(look().observations.length, 7, 'C11: a line new in the checkout\'s copy is read');
  assert.deepEqual(F.probe(`const a = outsideLog().observations.length; fs.appendFileSync(${JSON.stringify(F.live(file(ACME)))}, ${JSON.stringify(text(obs(ACME, 9)))}); [a, outsideLog().observations.length]`), [7, 8], 'C11: a line written between two reads of one process is read');
  fs.rmSync(store);
  assert.ok(F.probe('breakGit(\'tree\'); const n = outsideLog().observations.length; mendGit(); n') >= 6, 'main can\'t be listed: the two folders are read');
  assert.ok(!fs.existsSync(store), 'C11: with main unlisted, nothing is kept');
  const lost = F.probe(`mainSha(); breakGit('show', 'batch');
    const a = outsideLog().observations.length, kept = fs.existsSync(${JSON.stringify(store)}); mendGit(); [a, kept, outsideLog().observations.length]`);
  assert.deepEqual(lost, [7, false, 8], 'C11: main lists a file it can\'t give the text of: what is here is read, none of it is kept, and the next read has it all');
  assert.equal(look().observations.length, 8, 'C11: and so has the next process');
  // git that comes and goes: the batch fails, and main's file is given once, then no more
  fs.rmSync(store);
  const once = F.probe(`mainSha(); breakGit('batch', 'show-again ${file(NOTES)}');
    outsideLog(); const kept = fs.existsSync(${JSON.stringify(store)}); mendGit(); [kept, outsideLog().observations.length]`);
  assert.deepEqual(once, [false, 8], 'C11: a parse is kept only with the text it was made from');
});

test('C12-C13 logGet finds an outside line by its id, and reads the folder for no other', () => {
  const F = project();
  F.cli(['observe', '--subject', 'kit', '--kind', 'note', '--detail', 'mine']);
  const mine = F.probe("logObjects('observation').at(-1).id");
  write(F.live(file(ACME)), text(obs(ACME, 1), set(ACME, 2, idOf(ACME, 1), { sightings: 2 })));
  const [got, from, refs, missing] = F.probe(`const o = logGet('${idOf(ACME, 1)}'); [o, provenanceOf(o), ['owner-answer', 'owner-thread', 'owner-chat'].map((w) => ownerRefHolds(w, o?.id)), logGet('${idOf(ACME, 9)}')]`);
  assert.deepEqual([got?.id, got?.subject, got?.sightings, got?.created_by], [idOf(ACME, 1), 'Thing 1', 2, ACME], 'C12: the line, with its sightings');
  assert.deepEqual([from, refs, missing], [{ from: 'outside', ref: 'mail' }, [false, false, false], null], 'C12: of provenance outside, holding none of the owner\'s words; null for one that isn\'t there');
  const ids = [mine, 'o-20261215-100000000-supervisor', 'o-20261215-100000000-outside-12-fix', 'o-20261215-100000000-owner', `k-20261215-100000000-${ACME}`, `x${idOf(ACME, 1)}`, ACME, 'kit-12-fix', 'q-20261215-100000000-supervisor', '', null];
  assert.deepEqual(F.probe(`const got = ${JSON.stringify(ids)}.concat(undefined).map((id) => logGet(id)?.id ?? null); [got.filter(Boolean), outsideLog.calls ?? 0, outsideReads()]`), [[mine], 0, []], 'C13: no other id asks outsideLog');
});

test('C14-C16 log-sync lands outside/ on chore-log, and the log rule holds the folder', () => {
  const F = makeProject('outside-land');
  write(F.live(file(ACME)), text(obs(ACME, 1), obs(ACME, 2)));
  const sync = () => F.cli(['log-sync']);
  const onChore = (f) => spawnSync('git', ['show', `origin/chore-log:${LOG}/${f}`], { cwd: F.old, encoding: 'utf8' });
  const alone = sync();
  assert.match(alone.out, /^synced 1 file\(s\) to chore-log/, `C14: an outside file alone is something to sync: ${alone.err}`);
  F.cli(['problem', 'add', '--title', 'a thing', '--severity', '1']);
  fs.appendFileSync(F.live(file(ACME)), text(obs(ACME, 3)));
  // a file with a line no reader takes stays behind, and the rest land
  write(F.live(file(NOTES)), text(obs(NOTES, 1), { ...obs(NOTES, 2), source_channel: 'No Slug' }));
  write(F.live('outside/.lock'), '1\n');
  // a file in the folder that is no outside writer's, with no line to stop it: the rule would refuse it on chore-log
  write(F.live('outside/junk.jsonl'), '\n');
  const r = sync();
  assert.match(r.out, /^synced 2 file\(s\) to chore-log/, 'C14: beside the top-level file');
  assert.match(r.err, new RegExp(`run/log/${file(NOTES)} not synced: ${file(NOTES)}:2: `), 'C14: and one with a bad line is named');
  assert.match(r.err, /run\/log\/outside\/junk\.jsonl not synced: outside\/ holds only an outside writer's files/, 'C14: and one that is no outside writer\'s is named');
  assert.equal(onChore(file(ACME)).stdout, read(F.live(file(ACME))), 'C14: byte for byte');
  assert.deepEqual(F.g(['ls-tree', '--name-only', `origin/chore-log:${LOG}/outside`], F.old), `${ACME}.jsonl`, 'C14: and nothing else from the folder');

  // the rule: each case is one commit on main, judged as the head of a branch
  F.g(['fetch', '-q', 'origin'], F.old);
  const judge = (cases) => {
    const shas = cases.map(([, , files]) => {
      F.g(['checkout', '-q', '--detach', 'origin/main'], F.old);
      for (const [f, t] of Object.entries(files)) {
        // '' is project/log itself: what was there (a folder, its files) goes first
        if (t !== null) fs.rmSync(F.landed(f), { recursive: true, force: true });
        if (t === null) fs.rmSync(F.landed(f));
        else if (typeof t === 'object') { fs.mkdirSync(path.dirname(F.landed(f)), { recursive: true }); fs.symlinkSync(t.link, F.landed(f)); }
        else write(F.landed(f), t);
      }
      F.g(['add', '-A', LOG], F.old);
      F.g(['commit', '-qm', 'x'], F.old);
      return F.g(['rev-parse', 'HEAD'], F.old);
    });
    F.g(['checkout', '-q', 'main'], F.old);
    return F.probe(`${JSON.stringify(cases.map(([, b], i) => [b, shas[i]]))}.map(([b, sha]) => logRule(b, sha))`);
  };
  const good = { [file(ACME)]: text(obs(ACME, 1)) };
  assert.equal(F.g(['ls-tree', '--name-only', 'origin/main', LOG], F.old), '', 'C15: main has no log landed yet');
  const folder = /(^|\n)project\/log: the log is a folder, not mode /;
  const cases = [
    ['an outside writer\'s file', 'chore-log', good, null],
    ['from a ticket', 'ticket/app-12-fix', good, /outside\/outside-acme-m202612\.jsonl: this PR may not change it \(only chore-log/],
    ['from a plan', 'plan/acme', good, /this PR may not change it/],
    ['from another chore', 'chore-notes', good, /this PR may not change it/],
    ['a ticket\'s file in outside/', 'chore-log', { 'outside/app-12-fix.jsonl': text(obs(ACME, 1)) }, /outside\/app-12-fix\.jsonl: outside\/ holds only an outside writer's files/],
    ['the supervisor\'s file in outside/', 'chore-log', { 'outside/supervisor-2026-12.jsonl': text(obs(ACME, 1)) }, /outside\/ holds only an outside writer's files/],
    ['a plan\'s file in outside/', 'plan/acme', { 'outside/plan-acme.jsonl': text(obs(ACME, 1)) }, /outside\/ holds only an outside writer's files/],
    ['a deeper path', 'chore-log', { [`outside/more/${ACME}.jsonl`]: text(obs(ACME, 1)) }, /outside\/more\/outside-acme-m202612\.jsonl: the log holds only <writer>\.jsonl files, and outside\//],
    ['another folder', 'chore-log', { [`inside/${ACME}.jsonl`]: text(obs(ACME, 1)) }, /the log holds only <writer>\.jsonl files, and outside\//],
    ['a file of another kind', 'chore-log', { 'outside/notes.md': 'x\n' }, /the log holds only <writer>\.jsonl files, and outside\//],
    ['a name git quotes', 'chore-log', { 'outside/é.jsonl': text(obs(ACME, 1)) }, /outside\/é\.jsonl: outside\/ holds only an outside writer's files/],
    ['a ticket\'s id that starts as an outside writer\'s', 'chore-log', { 'outside/outside-12-fix.jsonl': text(obs(ACME, 1)) }, /outside\/outside-12-fix\.jsonl: outside\/ holds only an outside writer's files/],
    ['a month that isn\'t one', 'chore-log', { 'outside/outside-acme-m202613.jsonl': text(obs(ACME, 1)) }, /outside\/outside-acme-m202613\.jsonl: outside\/ holds only an outside writer's files/],
    ['a roll number that isn\'t one', 'chore-log', { 'outside/outside-acme-m202612-1.jsonl': text(obs(ACME, 1)) }, /outside\/outside-acme-m202612-1\.jsonl: outside\/ holds only an outside writer's files/],
    ['an outside writer\'s name in capitals', 'chore-log', { 'outside/Outside-acme-m202612.jsonl': text(obs(ACME, 1)) }, /outside\/Outside-acme-m202612\.jsonl: outside\/ holds only an outside writer's files/],
    // git shows a link as its target, here a whole line, so only its mode can refuse it
    ['a link whose target is a whole line', 'chore-log', { [file(ACME)]: { link: text(obs(ACME, 1)).trimEnd() } }, /outside\/outside-acme-m202612\.jsonl: a log file is a plain file \(mode 100644\), not mode 120000/],
    ['a link at the top level', 'chore-log', { 'supervisor-2026-12.jsonl': { link: text(obs(ACME, 1)).trimEnd() } }, /supervisor-2026-12\.jsonl: a log file is a plain file/],
    ['an outside writer\'s file at the top level', 'chore-log', { [`${ACME}.jsonl`]: text(obs(ACME, 1)) }, /an outside writer's lines belong in outside\//],
    // project/log itself, on a main with no log landed: no file under it changes, so only its own path can refuse it
    ['the log folder a link', 'chore-log', { '': { link: 'elsewhere' } }, new RegExp(folder.source + '120000')],
    ['the log folder a link, from a ticket', 'ticket/app-12-fix', { '': { link: 'elsewhere' } }, new RegExp(folder.source + '120000')],
    ['the log folder a plain file', 'chore-log', { '': text(obs(ACME, 1)) }, new RegExp(folder.source + '100644')],
    ['the log folder a plain file, from a ticket', 'ticket/app-12-fix', { '': text(obs(ACME, 1)) }, new RegExp(folder.source + '100644')],
    ['outside/ a link', 'chore-log', { outside: { link: 'elsewhere' } }, /(^|\n)project\/log\/outside: a log file is a plain file \(mode 100644\), not mode 120000/],
    ['outside/ a link, from a ticket', 'ticket/app-12-fix', { outside: { link: 'elsewhere' } }, /(^|\n)project\/log\/outside: a log file is a plain file \(mode 100644\), not mode 120000/],
    ['outside/ a plain file', 'chore-log', { outside: text(obs(ACME, 1)) }, /(^|\n)project\/log\/outside: the log holds only <writer>\.jsonl files/],
    ['outside/ a plain file, from a ticket', 'ticket/app-12-fix', { outside: text(obs(ACME, 1)) }, /(^|\n)project\/log\/outside: the log holds only <writer>\.jsonl files/],
  ];
  judge(cases).forEach((fails, i) => {
    const [label, , , why] = cases[i];
    if (why) assert.match(fails.join('\n'), why, `C15: ${label}`); else assert.deepEqual(fails, [], `C15: ${label}`);
  });
  // once it has landed, its lines stay as they are, and new ones come after them
  F.onMain(good);
  const after = [
    ['a line added', 'chore-log', { [file(ACME)]: text(obs(ACME, 1), obs(ACME, 2)) }, null],
    ['a line changed', 'chore-log', { [file(ACME)]: text(obs(ACME, 1, { subject: 'Other' })) }, /existing lines were changed or removed/],
    ['the file deleted', 'chore-log', { [file(ACME)]: null }, /log files are never deleted/],
    ['a line dated before the last', 'chore-log', { [file(ACME)]: text(obs(ACME, 1), obs(ACME, 0)) }, /is earlier than the line before it/],
    ['a line no reader takes', 'chore-log', { [file(ACME)]: text(obs(ACME, 1), { ...obs(ACME, 2), kind: 'other' }) }, /added outside\/outside-acme-m202612\.jsonl:2: /],
    ['the log folder made a link', 'chore-log', { '': { link: 'elsewhere' } }, new RegExp(folder.source + '120000')],
  ];
  judge(after).forEach((fails, i) => {
    const [label, , , why] = after[i];
    if (why) assert.match(fails.join('\n'), why, `C16: ${label}`); else assert.deepEqual(fails, [], `C16: ${label}`);
  });
  // a main whose project/log is a link (landed before the rule): the commit that puts the folder back passes
  fs.rmSync(F.landed(''), { recursive: true, force: true });
  fs.symlinkSync('elsewhere', F.landed(''));
  F.g(['add', '-A', LOG], F.old);
  F.g(['commit', '-qm', 'x'], F.old);
  F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  assert.deepEqual(judge([['back', 'chore-log', { '': null, [file(ACME)]: text(obs(ACME, 1)) }]])[0], [], 'C16: the log folder put back where main has a link');
});

test('C17-C19 a fleet move: an unlanded outside file holds it, and the new machine gets them all', () => {
  const F = makeProject('outside-move');
  F.cli(['problem', 'add', '--title', 'a thing', '--severity', '1']);
  const landed = text(obs(ACME, 1), obs(ACME, 2));
  write(F.live(file(ACME)), landed);
  write(F.live('outside/.lock'), '1\n');
  write(F.live('outside/junk.jsonl'), '\n');
  write(path.join(F.old, RUN, 'stray.md'), 'x\n');
  const blockers = () => { const r = F.cli(['fleet', 'status', '--json']); assert.equal(r.status, 0, r.err); return JSON.parse(r.out).blockers; };
  const log = (bs) => bs.filter((b) => /^the live log is not on main/.test(b)).join('\n');
  const before = blockers();
  assert.match(log(before), new RegExp(`${file(ACME)}: 2 line\\(s\\)`), 'C17: an outside file main doesn\'t have');
  assert.match(before.join('\n'), /files in run\/ the kit didn't make, which don't move: stray\.md, log\/outside\/junk\.jsonl:/, 'C18: the stray file and the stray outside file, by name, not the outside lock');
  const live = Object.fromEntries(fs.readdirSync(F.live('.')).filter((f) => f.endsWith('.jsonl')).map((f) => [f, read(F.live(f))]));
  F.onMain({ ...live, [file(ACME)]: text(obs(ACME, 1)) });
  assert.match(log(blockers()), new RegExp(`\\(${file(ACME)}: 1 line\\(s\\)\\)`), 'C17: landed in part, it still counts, alone');
  F.onMain({ [file(ACME)]: landed, [file(NOTES)]: text(obs(NOTES, 3)), 'plan-x.jsonl': '' });
  assert.equal(log(blockers()), '', 'C17: landed, and a file in the folder that is no outside writer\'s holds nothing');

  // the new machine: its run/log is empty but for an outside line a job wrote there before the unpark
  F.g(['clone', '-q', F.org, F.neu], F.base);
  const there = (f) => path.join(F.neu, RUN, 'log', f);
  const bare = F.run(F.neu, ['fleet', 'unpark'], SUP);
  assert.match(`${bare.out}\n${bare.err}`, new RegExp(`run/log was empty: rebuilt ${Object.keys(live).length + 2} file\\(s\\)`), 'C19: a new machine with no outside folder yet');
  assert.deepEqual([read(there(file(ACME))), read(there(file(NOTES)))], [landed, text(obs(NOTES, 3))], 'C19: a new machine with no outside folder yet gets the outside files');
  fs.rmSync(path.join(F.neu, RUN, 'log'), { recursive: true });
  const early = text(obs(ACME, 1), obs(ACME, 2), obs(ACME, 4));
  write(there(file(ACME)), `${early}{"half`);
  const up = F.run(F.neu, ['fleet', 'unpark'], SUP);
  assert.match(`${up.out}\n${up.err}`, new RegExp(`run/log was empty: rebuilt ${Object.keys(live).length + 2} file\\(s\\)`), 'C19: the rebuild counts them');
  assert.equal(fs.existsSync(there(file(NOTES))) && read(there(file(NOTES))), text(obs(NOTES, 3)), 'C19: an outside file comes back');
  assert.equal(read(there(file(ACME))), early, 'C19: a line written there first is kept');
  for (const [f, t] of Object.entries(live)) assert.ok(read(there(f)).startsWith(t), `C19: ${f} as before`);
  assert.ok(!fs.existsSync(there('plan-x.jsonl')), 'C19: and no plan file');
  // a git that fails part of the way: nothing is written, so the next unpark rebuilds it all
  fs.rmSync(F.live('.'), { recursive: true });
  for (const [label, rule] of [['can\'t list', 'tree'], ['can\'t read', 'show-outside']]) {
    const why = F.probe(`breakGit('${rule}'); const r = refusing(() => { fleetUndo('park'); return 'went on'; }); mendGit(); r.refused ?? r`);
    assert.ok(new RegExp(`^git ${label} .*: nothing is rebuilt$`).test(why) && !fs.existsSync(F.live('.')), `C19: git ${label}: ${why}`);
  }
});

test('C20-C21 log-check reads the outside files, and names each line that is wrong', () => {
  const F = project();
  F.cli(['problem', 'add', '--title', 'a thing', '--severity', '1']);
  const count = () => { const r = F.cli(['log-check']); return [r.status, r.out]; };
  const [s0, o0] = count();
  assert.equal(s0, 0, o0);
  const n = Number(/ok: (\d+) log line\(s\)/.exec(o0)[1]);
  write(F.live(file(ACME)), text(row(ACME, 1, 'acme', 'r-1'), obs(ACME, 2)));
  write(F.landed(file(NOTES)), text(obs(NOTES, 1)));
  assert.deepEqual(count(), [0, `ok: ${n + 3} log line(s)`], 'C20: clean outside files pass, and count');
  assert.ok(!fs.existsSync(path.join(F.old, RUN, 'cache/outside-lines.json')), 'C20: a check writes nothing');
  const good = read(F.live(file(ACME)));
  for (const [label, l, why] of [
    ['a row imported twice', row(ACME, 3, 'acme', 'r-1'), 'acme\'s row "r-1" is already imported'],
    ['a set on a missing record', set(ACME, 3, idOf(ACME, 9), { sightings: 2 }), 'a set on o-'],
    ['a set on the supervisor\'s', set(ACME, 3, 'o-20261215-100000000-supervisor', { sightings: 2 }), 'an outside writer sets outside observations only'],
    ['another writer\'s line', { ...obs(NOTES, 3) }, 'does not match the file\'s writer'],
    ['a field off the contract', obs(ACME, 3, { source_key: 'Not a slug' }), 'source_key must be a slug'],
    ['a line only the full check refuses', obs(ACME, 3, { v: undefined }), 'v is required'],
  ]) {
    write(F.live(file(ACME)), good + text(l));
    const [status, out] = count();
    const fails = out.split('\n').filter((x) => x.startsWith('fail: '));
    assert.ok(status === 1 && fails.length === 1 && fails[0].startsWith(`fail: ${file(ACME)}:3: `) && fails[0].includes(why), `C21: ${label}: ${out}`);
  }
});

test('C22-C23 log-unsynced counts an outside line, from the end of its file alone', () => {
  const F = project();
  F.cli(['problem', 'add', '--title', 'a thing', '--severity', '1']);
  const look = () => F.probe('const r = logUnsynced(); ({ hours: r?.hours ?? null, reads: outsideReads() })');
  write(F.live(file(ACME)), big(ACME, 20 * 1024 * 1024));
  assert.equal(look().hours, null, 'C22: an outside line no newer than the rest says nothing');
  // a file in outside/ that is no outside writer's: log-sync never carries it, so its newer line counts for nothing,
  // here and below, where it stays, 50 hours on, beside a writer's line 30 hours on
  const later = new Date(Date.now() + 50 * 3600000).toISOString();
  for (const f of ['outside/junk.jsonl', 'outside/outside-12-fix.jsonl']) write(F.live(f), line({ ...obs(ACME, 1), at: later }));
  assert.equal(look().hours, null, 'C22: a stray in outside/ with a line two days past what origin holds');
  const at = new Date(Date.now() + 30 * 3600000).toISOString();
  // the newest line of the whole log is an outside one, 30 hours on, with a half-written one after it
  const last = line({ ...obs(ACME, 1), id: `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-${ACME}`, at, detail: 'y'.repeat(3600) });
  fs.appendFileSync(F.live(file(ACME)), last + last.slice(0, 3000));
  const now = look();
  assert.ok([29, 30].includes(now.hours), `C22: an outside line a day past what origin holds: ${now.hours}`);
  const bytes = now.reads.reduce((s, [, n]) => s + n, 0);
  assert.ok(now.reads.length > 0 && bytes < 64 * 1024, `C23: ${bytes} bytes of a 20 MB file read`);
  // an outside folder that can't be listed: the rest of the log is still counted
  const sup = F.probe(`const l = appendLog(${JSON.stringify({ type: 'observation', source: 'supervisor', subject: 'x', kind: 'note', detail: 'x' })}, 'supervisor'); logFileFor('supervisor', 'observation')`);
  const mine = JSON.parse(read(F.live(sup)).trim().split('\n').pop());
  fs.appendFileSync(F.live(sup), line({ ...mine, at, id: mine.id.replace(/^o-\d{8}-\d{9}/, `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`) }));
  fs.chmodSync(F.live('outside'), 0o000);
  let shut;
  try { shut = look().hours; } finally { fs.chmodSync(F.live('outside'), 0o755); }
  assert.ok([29, 30].includes(shut), `C22: with the outside folder shut, the rest still counts: ${shut}`);
});

test('C25-C26 no session writes as an outside writer, whatever its line and its command', () => {
  const F = project();
  // for C25, a kit whose every line by this outside writer is whole and valid, so only who writes can refuse it:
  // logLineFor, in the script of the fixture's kit that holds it, is changed for the four commands, then put back
  const src = read(F.lineFor), head = 'function logLineFor(fields, by, id, at = nowIso()) {\n';
  assert.equal(src.split(head).length, 2, `logLineFor in ${F.lineFor}`);
  const { v, id, at, by: _, ...whole } = obs(ACME, 1);
  const run = (args, role) => spawnSync(process.execPath, [path.join(F.old, SCRIPTS, 'devteam.mjs'), ...args], { cwd: F.old, env: { ...F.env(role), DEVTEAM_OWN_KIT: '1' }, encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL' });
  const logged = () => (fs.existsSync(F.live('.')) ? fs.readdirSync(F.live('.'), { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')).sort().map((f) => [f, read(F.live(f))]) : []);
  const REFUSED = /log line refused: an outside writer's lines belong in outside\/outside-acme-m202612\.jsonl/;
  fs.writeFileSync(F.lineFor, src.replace(head, () => `${head}  if (by === '${ACME}') return { v: 1, id: \`o-\${at.slice(0, 10).replace(/-/g, '')}-\${at.slice(11, 23).replace(/[:.]/g, '')}-\${by}\`, at, by, ...${JSON.stringify(whole)} };\n`));
  try {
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
  } finally { fs.writeFileSync(F.lineFor, src); }
  // nor as anyone else such a session names; nor does another session as an outside writer it names
  const append = (fields, as, role) => F.probe(`const r = refusing(() => appendLog(${JSON.stringify(fields)}, '${as}')); r.refused ?? r.by`, role);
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
