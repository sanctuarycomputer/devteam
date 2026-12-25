// kit-1383: a log fold reads from main only the blobs whose checkout copy differs, and lets each go
// once its file is parsed; what it folds is what it folded when it read every blob.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { bareProject, REAL_GIT, write } from './lib/kit.mjs';
import { kitEntry } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

const LOG = 'docs/devteam/project/log';
const LIVE = 'docs/devteam/run/log';
// Each case's file is a ticket's: the fold takes a line only from its writer's own file, its id naming it.
const W = {
  behind: 'kit-901-behind', ahead: 'kit-902-ahead', divergent: 'kit-903-divergent', gone: 'kit-904-gone', same: 'kit-905-same', cut: 'kit-906-cut', new: 'kit-907-new',
  livegone: 'kit-908-livegone', nonlsame: 'kit-909-nonlsame', nonlbehind: 'kit-910-nonlbehind', nonlplus: 'kit-911-nonlplus',
};
const FILE = Object.fromEntries(Object.entries(W).map(([k, w]) => [k, `${w}.jsonl`]));
const oid = (w, n) => `o-20261201-${String(n).padStart(9, '0')}-${w}`;
const at = (i) => `2026-12-01T00:00:${String(i).padStart(2, '0')}.000Z`;
const ob = (w, n, i, detail) => `${JSON.stringify({ v: 1, id: oid(w, n), type: 'observation', op: 'new', at: at(i), by: w, subject: 'kit', kind: 'note', detail })}\n`;
// four lines of one case's file, each its own observation
const four = (k) => [0, 1, 2, 3].map((i) => ob(W[k], i * 10, i, `${k} line ${i}`)).join('');
// main's text of each case it has; the cut case ends in a line with a two-byte character, and the nonl
// cases' blobs end with no newline
const MAIN = {
  behind: four('behind'), ahead: four('ahead'), divergent: four('divergent'), gone: four('gone'), same: four('same'),
  cut: `${four('cut')}${ob(W.cut, 990, 50, 'caf\u00e9 at the end')}`,
  livegone: four('livegone'), nonlsame: four('nonlsame').slice(0, -1), nonlbehind: four('nonlbehind').slice(0, -1), nonlplus: four('nonlplus').slice(0, -1),
};
// the files whose checkout copy differs from main's blob, or is missing while the live folder lists the file
const DIFFER = ['behind', 'ahead', 'divergent', 'cut', 'livegone', 'nonlbehind', 'nonlplus'].map((k) => `${W[k]}.jsonl`).sort();

// What durableText gave a file before kit-1383: main's blob as git show gives it plus a newline; the
// checkout copy when main has none, or when main's text doesn't extend it.
const durableBefore = (main, local) => {
  if (main === null) return local;
  const m = `${main.toString('utf8').replace(/\n$/, '')}\n`;
  return local === null || m.startsWith(local.toString('utf8')) ? Buffer.from(m) : local;
};

// A project whose main has each case's file, and whose checkout copies then differ from main, case by case.
function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-fold-blobs-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = bareProject(base, 'p');
  const g = (...a) => execFileSync(REAL_GIT, ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const p = (f) => path.join(root, LOG, f);
  for (const [k, text] of Object.entries(MAIN)) write(p(FILE[k]), text);
  g('add', '-A');
  g('commit', '-qm', 'main');
  // behind main, ahead of it, apart from it, gone from the checkout, the same, cut mid-character, and one main lacks
  write(p(FILE.behind), MAIN.behind.split('\n').slice(0, 2).map((l) => `${l}\n`).join(''));
  write(p(FILE.ahead), `${MAIN.ahead}${ob(W.ahead, 900, 40, 'ahead only')}`);
  write(p(FILE.divergent), MAIN.divergent.replace('divergent line 1', 'divergent elsewhere'));
  fs.rmSync(p(FILE.gone));
  const cut = Buffer.from(MAIN.cut);
  fs.writeFileSync(p(FILE.cut), cut.subarray(0, cut.indexOf(0xc3) + 1));
  write(p(FILE.new), four('new'));
  // a live copy behind main whose checkout copy is gone (a checkout not pulled since main took the file)
  const live = (f) => path.join(root, LIVE, f);
  fs.rmSync(p(FILE.livegone));
  write(live(FILE.livegone), MAIN.livegone.split('\n').slice(0, 2).map((l) => `${l}\n`).join(''));
  // main's blob with no final newline: the same copy and a copy behind it, each with a live copy apart from
  // main (so the durable text's last newline decides how the two join), and a copy one byte past main's
  const firstAnd = (k) => `${MAIN[k].split('\n')[0]}\n${ob(W[k], 800, 30, `${k} live only`)}`;
  write(live(FILE.nonlsame), firstAnd('nonlsame'));
  write(p(FILE.nonlbehind), MAIN.nonlbehind.split('\n').slice(0, 2).map((l) => `${l}\n`).join(''));
  write(live(FILE.nonlbehind), firstAnd('nonlbehind'));
  write(p(FILE.nonlplus), `${MAIN.nonlplus}x`);
  const trace = path.join(base, 'blobs.jsonl');
  // one fold (log --json, or the command args name): its objects of the cases (log), and the fold's trace lines
  const fold = (env = {}, args = ['log', '--json', '--tail', '1000000']) => {
    fs.rmSync(trace, { force: true });
    const r = spawnSync(process.execPath, ['docs/devteam/scripts/devteam.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: base, DEVTEAM_TEST_FOLD_BLOBS: trace, ...env }, timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    const lines = fs.existsSync(trace) ? cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    if (args[0] !== 'log') return { trace: lines };
    return { objects: JSON.parse(r.stdout).filter((o) => Object.values(W).includes(o.created_by)), trace: lines };
  };
  // The same project with every checkout copy, and main, holding what durableText gave before kit-1383 (the
  // live copies as they are): its fold is the fold before kit-1383, whichever blobs a kit reads. A copy gone
  // from both folders stays gone: no fold reads it, before or now.
  const before = () => {
    const listed = (d) => (fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).filter((x) => x.endsWith('.jsonl')) : []);
    for (const f of new Set([...listed(LOG), ...listed(LIVE)])) {
      const k = Object.keys(FILE).find((c) => FILE[c] === f);
      const local = fs.existsSync(p(f)) ? cliRead(fs.readFileSync, fs, p(f)) : null;
      const text = durableBefore(k && MAIN[k] ? Buffer.from(MAIN[k]) : null, local);
      if (text !== null) fs.writeFileSync(p(f), text);
    }
    g('add', '-A');
    g('commit', '-qm', 'as folded before');
  };
  // git first on PATH, for the fold's one ask of main's blob ids (cat-file --batch-check): it fails, its answer
  // comes a line short, or it first cuts the checkout copy that is main's back to its first two lines (a writer's
  // change after the fold hashed the copies, before it reads them); any other call is git's. Each call's
  // arguments are a line of calls(). In count mode asked() gives what each cat-file --batch was asked for, one
  // list per call
  const shim = (mode) => {
    const dir = path.join(base, `git-${mode}`);
    write(path.join(dir, 'cut.cjs'), `const fs = require('fs');
const p = ${JSON.stringify(p(FILE.same))};
fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\\n').slice(0, 2).map((l) => l + '\\n').join(''));
fs.writeFileSync(${JSON.stringify(path.join(dir, 'cut'))}, '');
`);
    const ask = { fail: 'exit 1', short: `"${REAL_GIT}" "$@" | sed '$d'; touch "${path.join(dir, 'cut')}"; exit 0`, cut: `"${process.execPath}" "${path.join(dir, 'cut.cjs')}"`, count: ':' }[mode];
    const keep = mode === 'count' ? `cat > "${dir}/asked-$$"; exec "${REAL_GIT}" "$@" < "${dir}/asked-$$"` : ':';
    const log = path.join(dir, 'calls');
    write(log, '');
    write(path.join(dir, 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\nif [ "$1" = cat-file ]; then\n  case "$2" in --batch-check*) ${ask} ;; --batch) ${keep} ;; esac\nfi\nexec "${REAL_GIT}" "$@"\n`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    const asked = () => fs.readdirSync(dir).filter((f) => f.startsWith('asked-')).map((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean));
    return { PATH: `${dir}${path.delimiter}${process.env.PATH}`, fired: () => fs.existsSync(path.join(dir, 'cut')), calls: () => cliRead(fs.readFileSync, fs, log, 'utf8').split('\n').filter(Boolean), asked };
  };
  return { g, fold, before, shim, root };
}

test('a fold reads main\'s blob only for the files whose checkout copy differs, and holds none after', (t) => {
  const F = fixture(t);
  const { trace } = F.fold();
  assert.equal(trace.length, 1, 'one fold, one line of what it read');
  assert.deepEqual(trace[0].read, DIFFER, 'main\'s blob read for each differing or missing copy, none for the same copies, the one main lacks or the one gone from both folders');
  assert.equal(trace[0].calls, 1, 'main\'s blobs in one git call');
  assert.equal(trace[0].late, 0, 'each blob let go as soon as its file is parsed');
  assert.equal(trace[0].held, 0, 'no log file\'s blob held after the fold');
});

test('what a fold folds is what it folded when it read every blob', (t) => {
  const F = fixture(t);
  const now = F.fold().objects;
  F.before();
  assert.deepEqual(now, F.fold().objects, 'the same objects as the fold before kit-1383');
  // and what that is, case by case
  assert.ok(now.some((o) => o.id === oid(W.behind, 30)), 'main\'s lines of a copy behind it are folded');
  assert.ok(now.some((o) => o.id === oid(W.ahead, 900)), 'a copy ahead of main is folded as it stands');
  assert.ok(now.some((o) => o.detail === 'divergent elsewhere'), 'a copy apart from main is folded as it stands');
  assert.ok(!now.some((o) => o.id === oid(W.cut, 990)), 'a copy cut mid-character is not taken for a prefix of main');
  assert.ok(now.some((o) => o.id === oid(W.livegone, 30)), 'main\'s lines of a live copy whose checkout copy is gone are folded');
  for (const k of ['nonlsame', 'nonlbehind']) assert.ok(now.some((o) => o.id === oid(W[k], 30)) && now.some((o) => o.id === oid(W[k], 800)), `${k}: main's last line and the live line after it are both folded`);
  assert.ok(!now.some((o) => o.id === oid(W.nonlplus, 30)), 'a copy one byte past main\'s is folded as it stands');
});

test('a checkout copy that changes after the fold hashed it is not taken for main\'s', (t) => {
  const F = fixture(t);
  const cut = F.shim('cut');
  const now = F.fold({ PATH: cut.PATH }).objects;
  assert.ok(cut.fired(), 'the copy was cut after the fold hashed it (the shim ran)');
  assert.ok(now.some((o) => o.id === oid(W.same, 30)), 'main\'s lines of the copy cut back after its hash are folded');
  F.before();
  assert.deepEqual(now, F.fold().objects, 'the same objects as the fold before kit-1383');
});

test('when main\'s blob ids can\'t be read, a fold reads every blob, and folds the same', (t) => {
  const F = fixture(t);
  const r = F.fold({ PATH: F.shim('fail').PATH });
  const listed = (d) => (fs.existsSync(path.join(F.root, d)) ? fs.readdirSync(path.join(F.root, d)).filter((f) => f.endsWith('.jsonl')) : []);
  const every = [...new Set([...listed(LOG), ...listed(LIVE)])].sort();
  assert.deepEqual(r.trace[0].read, every, 'every file the log folders list');
  assert.equal(r.trace[0].calls, 1, 'in one git call');
  assert.equal(r.trace[0].held, 0, 'none held after');
  F.before();
  assert.deepEqual(r.objects, F.fold().objects, 'the same objects as the fold before kit-1383');
});

test('a read-only command (its git reads batched and kept by id) reads and holds the same', (t) => {
  const F = fixture(t);
  const { trace } = F.fold({}, ['status']);
  assert.ok(trace.length >= 1, 'status folds');
  assert.deepEqual(trace[0].read, DIFFER, 'main\'s blob read for each differing or missing copy alone');
  assert.equal(trace[0].calls, 1, 'main\'s blobs in one git call');
  assert.equal(trace[0].late, 0, 'each blob let go as soon as its file is parsed');
  assert.equal(trace[0].held, 0, 'no log file\'s blob held after the fold, by path or by id');
});

// What the package's launcher asks git before the kit runs, to find the version main pins: main's settings,
// package files and commit, and nothing else. It asks in one call, or in two where the first can't settle it.
// The single script asks none of it, so there every call counts.
const PIN = /^(?:refs\/remotes\/origin\/HEAD|origin\/main|main)(?::docs\/devteam\/(?:project\/settings\.md|package\.json|package-lock\.json)|\^\{commit\})$/;

test('a file main lacks is read from the checkout with no git call', (t) => {
  const F = fixture(t);
  const git = F.shim('count');
  const { objects, trace } = F.fold({ PATH: git.PATH });
  assert.equal(trace.length, 1, 'one fold');
  assert.ok(objects.some((o) => o.id === oid(W.new, 30)), 'the file main lacks is folded');
  // the whole command's reads of blobs, not only the fold's prefetch: one more here is a read of a file main lacks
  const asked = git.asked();
  assert.equal(asked.length, git.calls().filter((c) => c === 'cat-file --batch').length, 'what each call asked is kept');
  const packaged = path.basename(kitEntry(path.join(F.root, 'docs/devteam'))) === 'cli.mjs';
  const pins = asked.filter((names) => packaged && names.length && names.every((n) => PIN.test(n)));
  assert.ok(pins.length <= 2, `the launcher reads main's pin in two calls at most: ${JSON.stringify(pins)}`);
  const reads = asked.filter((names) => !pins.includes(names));
  assert.equal(reads.length, 1, `the differing blobs in one call, and no other: ${JSON.stringify(reads)}`);
});

test('when git answers fewer ids than it was asked, a fold reads every blob, and folds the same', (t) => {
  const F = fixture(t);
  const short = F.shim('short');
  const r = F.fold({ PATH: short.PATH });
  assert.ok(short.fired(), 'the answer came a line short (the shim ran)');
  assert.ok(Object.values(FILE).filter((f) => f !== FILE.gone).every((f) => r.trace[0].read.includes(f)), 'every file the log folders list is read, none marked from a short answer');
  F.before();
  assert.deepEqual(r.objects, F.fold().objects, 'the same objects as the fold before kit-1383');
});

// goal reading --run folds the log, fetches main, then writes the reading. The supervisor's file is the same here
// and on main at the fold, and main's has one line more after the fetch: the write starts the live copy from main's
// text as it is then, not from what the fold learned of the file (durableText.atMain).
test('what a fold learned of a file is gone when main moves and the same process writes it', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-fold-moved-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = bareProject(base, 'p');
  const g = (cwd, ...a) => execFileSync(REAL_GIT, ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const when = new Date().toISOString();
  const file = `supervisor-${when.slice(0, 7)}.jsonl`;
  const stamp = `${when.slice(0, 10).replace(/-/g, '')}-${when.slice(11, 23).replace(/[:.]/g, '')}`;
  const goal = `g-${stamp}-supervisor`;
  const line = (o) => `${JSON.stringify({ v: 1, op: 'new', at: when, by: 'supervisor', ...o })}\n`;
  write(path.join(root, LOG, file), line({ id: goal, type: 'goal', title: 'Gaps', outcome: 'none left', measure: { description: 'gaps', target: 0, unit: 'gaps', direction: 'down', source: 'repo', check: 'echo 3' } }));
  g(root, 'add', '-A');
  g(root, 'commit', '-qm', 'main');
  const origin = path.join(base, 'origin.git'), other = path.join(base, 'other');
  g(base, 'clone', '-q', '--bare', root, origin);
  g(root, 'remote', 'add', 'origin', origin);
  g(root, 'fetch', '-q', 'origin');
  g(base, 'clone', '-q', origin, other);
  const later = `o-${stamp}-supervisor`;
  fs.appendFileSync(path.join(other, LOG, file), line({ id: later, type: 'observation', subject: 'kit', kind: 'note', detail: 'landed meanwhile' }));
  g(other, 'commit', '-qam', 'one line more');
  g(other, 'push', '-q', 'origin', 'main');
  const was = g(root, 'rev-parse', 'origin/main');
  const live = path.join(root, LIVE, file);
  fs.rmSync(live, { force: true });
  const trace = path.join(base, 'blobs.jsonl');
  const r = spawnSync(process.execPath, ['docs/devteam/scripts/devteam.mjs', 'goal', 'reading', goal, '--run'], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: base, DEVTEAM_ROLE: 'supervisor', DEVTEAM_TEST_FOLD_BLOBS: trace }, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.notEqual(g(root, 'rev-parse', 'origin/main'), was, 'main moved while the command ran');
  const first = JSON.parse(cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n')[0]);
  assert.ok(!first.read.includes(file), 'the fold took the checkout copy for main\'s');
  const ids = cliRead(fs.readFileSync, fs, live, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.deepEqual(ids.slice(0, 2).map((l) => l.id), [goal, later], 'the live copy starts from main\'s text after the fetch');
  assert.equal(ids[2]?.kind, 'reading', 'then the reading');
});
