// metrics --json reads the commit date of every merge it counts (kit-1895). A cold run on devteam-dev, with no
// git-facts.json, asked git 921 times, one `git show -s` a merge. A read-only command now asks for the first date
// it misses in a repo alone, reads the rest with one `git log --all`, and asks alone for a commit that walk lacks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { gitShim, json, kit } from './lib/kit.mjs';
import { recordsFixture, SUP } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const made = [];
after(() => { for (const F of made) F.done(); });
const HOUR = 3600000;

// n tickets of the linked repo merged on its trunk, one merge commit each with its act in the log. Every
// commit's author date is an hour before its committer date: a date is when it was committed.
function fleet(name, n) {
  const F = recordsFixture(name);
  made.push(F);
  const { old, g } = F;
  const T0 = Date.now() - 2 * HOUR;
  const at = (i, k) => T0 - 10 * 24 * HOUR + i * 4 * HOUR + k * 60000;
  const ids = Array.from({ length: n }, (_, i) => `console-${String(i + 10).padStart(4, '0')}-t`);
  const data = (s) => `data ${Buffer.byteLength(s)}\n${s}\n`;
  const who = (ms) => `author t <t@t> ${Math.floor((ms - HOUR) / 1000)} +0000\ncommitter t <t@t> ${Math.floor(ms / 1000)} +0200\n`;
  const code = [];
  let mark = 0;
  const trunk = g(['rev-parse', 'HEAD'], F.console);
  ids.forEach((id, i) => {
    const prev = mark ? `:${mark}` : trunk;
    code.push(`commit refs/heads/tmp\nmark :${++mark}\n`, who(at(i, 90)), data(`${id}: work`), `from ${prev}\n`, `M 100644 inline src/${id}.js\n`, data(id));
    const p2 = mark;
    code.push(`commit refs/heads/trunk\nmark :${++mark}\n`, who(at(i, 95)), data(`Merge pull request #${i} from o/ticket/${id}`), `from ${prev}\n`, `merge :${p2}\n`, `M 100644 inline src/${id}.js\n`, data(id));
  });
  execFileSync('git', ['fast-import', '--quiet', '--force'], { cwd: F.console, input: code.join(''), stdio: ['pipe', 'ignore', 'inherit'] });
  g(['update-ref', '-d', 'refs/heads/tmp'], F.console);
  g(['reset', '-q', '--hard', 'trunk'], F.console);
  g(['push', '-q', 'origin', 'trunk'], F.console);
  g(['fetch', '-q', 'origin'], F.console);
  const heads = new Map(g(['log', '--first-parent', '--merges', '--format=%P %s', 'trunk'], F.console).split('\n').map((l) => [/ticket\/(\S+)$/.exec(l)[1], l.split(' ')[1]]));
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  const line = (by, ms, o) => { const d = new Date(ms); return { v: 1, id: o.id ?? `${o.type === 'act' ? 'a' : 'h'}-${stamp(d)}-${by}`, type: o.type, op: 'new', at: d.toISOString(), by, ...o }; };
  const sup = [];
  ids.forEach((id, i) => {
    sup.push(line('supervisor', at(i, 0), { type: 'ticket', id, title: id, kind: 'chore', feature: 'chores', component: 'console', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`src/${id}.js`], done_when: ['done'], notes: 'n' }));
    sup.push(line('supervisor', at(i, 95) + 30000, { type: 'act', class: 'merge-word', what: `merged ticket/${id} at ${heads.get(id)}`, refs: [id], reversible: false }));
    const own = [line(id, at(i, 1), { type: 'phase', from: 'starting', to: 'build' }), line(id, at(i, 96), { type: 'phase', from: 'build', to: 'done' })];
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), own.map((o) => `${JSON.stringify(o)}\n`).join(''));
  });
  const file = path.join(dir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`);
  const rows = [...(fs.existsSync(file) ? cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []), ...sup].sort((a, b) => (a.at < b.at ? -1 : 1));
  fs.writeFileSync(file, rows.map((o) => `${JSON.stringify(o)}\n`).join(''));
  F.land();
  return { ...F, ids, facts: path.join(old, 'docs/devteam/run/cache/git-facts.json') };
}
const preload = (js) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(js)}` });
// a cold run: no date kept from an earlier one
const cold = (F) => fs.rmSync(F.facts, { force: true });
const metrics = (F, extra = {}) => { const r = F.runIn(F.old, ['metrics', '--json'], {}, extra); assert.equal(r.status, 0, r.err); return json(r.out); };
const calls = (spy) => spy.calls().split('\n').filter(Boolean);
const oneDate = (c) => /^show -s --format=%cI [0-9a-f]{40}$/.test(c);
const allDates = (c) => c === 'log --all --format=%H %ct';
const dates = (F) => Object.fromEntries(Object.entries(JSON.parse(cliRead(fs.readFileSync, fs, F.facts, 'utf8')).e).filter(([k]) => k.startsWith('d\0')));
let five, fifteen;
const small = () => (five ??= fleet('dates-five', 5));

test('a cold metrics run reads its merges\' dates in two git calls a repo, one date alone and one walk: as many for 15 tickets as for 5', () => {
  const run = (F, n) => {
    cold(F);
    const spy = gitShim(F);
    spy.reset();
    const m = metrics(F, spy.env);
    assert.equal(m.tickets_merged, n);
    const got = calls(spy);
    return { one: got.filter(oneDate).length, all: got.filter(allDates).length, kept: Object.keys(dates(F)).length };
  };
  const a = run(small(), 5);
  const b = run((fifteen ??= fleet('dates-fifteen', 15)), 15);
  assert.ok(b.kept >= 15, `each merge's date is asked for and kept: ${b.kept}`);
  assert.equal(b.one, a.one, `dates asked one commit at a time: ${a.one} for 5 tickets, ${b.one} for 15`);
  assert.equal(b.all, a.all, `walks of every date: ${a.all} for 5 tickets, ${b.all} for 15`);
  assert.ok(b.all <= 2, `at most one walk a repo (home and the link): ${b.all}`);
  assert.ok(b.one <= 2, `at most one date alone a repo before the walk: ${b.one}`);
});

test('the dates and the answers are those read one commit at a time', () => {
  const F = small();
  const clock = preload(`const t = ${Date.now()}; Date.now = () => t;`);
  const answer = () => { cold(F); const { memory, ...m } = metrics(F, clock); return { m, d: dates(F) }; };
  const now = answer();
  // the kit with the read-only commands' batched reads off asks for each date alone, as before
  // (in the split package it is in one of the modules)
  const dir = path.join(F.old, 'docs/devteam/scripts');
  const re = /^(export )?const batchedReads = .*;$/m;
  const [file, ...more] = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => f.endsWith('.mjs') && re.test(cliRead(fs.readFileSync, fs, f, 'utf8')));
  assert.ok(file && !more.length, 'batchedReads is in one file');
  const src = cliRead(fs.readFileSync, fs, file, 'utf8');
  assert.equal(src.split('\n').filter((l) => re.test(l)).length, 1, 'batchedReads is one line');
  fs.writeFileSync(file, src.replace(re, '$1const batchedReads = () => false;'));
  let before;
  try { before = answer(); } finally { fs.writeFileSync(file, src); }
  assert.ok(Object.keys(now.d).length >= 5, 'dates to compare');
  assert.deepEqual(now.d, before.d, 'every kept date is the one git show gives');
  for (const [k, t] of Object.entries(now.d)) {
    const sha = k.split('\0').pop();
    const at = [F.console, F.old].map((cwd) => spawnSync('git', ['show', '-s', '--format=%cI', sha], { cwd, encoding: 'utf8' })).find((r) => r.status === 0);
    assert.equal(t, Date.parse(at.stdout.trim()), `${sha}: its committer date`);
  }
  assert.deepEqual(now.m, before.m, 'and metrics answers the same');
});

// ack collects every finding in its read phase as metrics does, so it reads its dates as metrics does (kit-1881);
// with the batched reads off, as a command that writes has them, it asks for each date alone, as before
test('ack reads its dates with the walk, as metrics does; with the batched reads off it asks for each alone, as before', () => {
  const F = small();
  const spy = gitShim(F);
  const ack = () => {
    cold(F);
    spy.reset();
    const r = F.runIn(F.old, ['ack', 'idle-capacity', 'not raised', '--reason', 'looked'], SUP, spy.env);
    assert.match(r.err, /no current finding idle-capacity/);
    return calls(spy);
  };
  const now = ack();
  const dir = path.join(F.old, 'docs/devteam/scripts');
  const re = /^(export )?const batchedReads = .*;$/m;
  const [file, ...more] = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => f.endsWith('.mjs') && re.test(cliRead(fs.readFileSync, fs, f, 'utf8')));
  assert.ok(file && !more.length, 'batchedReads is in one file');
  const src = cliRead(fs.readFileSync, fs, file, 'utf8');
  fs.writeFileSync(file, src.replace(re, '$1const batchedReads = () => false;'));
  let before;
  try { before = ack(); } finally { fs.writeFileSync(file, src); }
  assert.deepEqual(before.filter(allDates), [], 'no walk with the batched reads off');
  assert.ok(before.filter(oneDate).length >= 5, `one show a merge: ${before.filter(oneDate).length}`);
  assert.ok(now.filter(allDates).length >= 1, 'ack walks the dates now');
  assert.ok(now.filter(oneDate).length < before.filter(oneDate).length, `fewer dates alone: ${now.filter(oneDate).length} now, ${before.filter(oneDate).length} before`);
});

// commitDateOf by itself, with a read-only command's read cache on, and every git process it starts counted
function readsOn(cwd) {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, `${a} … ${b}`); return src.slice(i, j); };
  const run = path.join(cwd, '.run');
  const seen = [];
  const spy = (f) => (cmd, args, ...rest) => { seen.push(args.join(' ')); return f(cmd, args, ...rest); };
  const ctx = vm.createContext({ execFileSync: spy(execFileSync), spawnSync: spy(spawnSync), Buffer, fs, path, runDir: run, writeJson: () => {}, readJson: () => ({}), isObj: () => false, sha256: () => '', GIT_READ_ONLY: new Set(['metrics']), command: 'metrics', process: { cwd: () => cwd, env: {}, on: () => {} } });
  const fns = vm.runInContext(`${cut('/* git reads start */', '/* git reads end */')}\n${cut('/* git facts start */', '/* git facts end */')}\nHOME_CWD = ${JSON.stringify(cwd)};\ngitReadCache = new Map();\n;({ commitDateOf })`, ctx);
  return { ...fns, seen };
}
test('the first date a run misses is asked for alone, the rest from one walk; a commit the walk lacks, or a walk that fails, asks alone', () => {
  const F = small();
  const g = (args) => F.g(args, F.console);
  g(['checkout', '-q', '-b', 'gone']);
  fs.writeFileSync(path.join(F.console, 'gone.txt'), 'x');
  g(['add', '-A']);
  execFileSync('git', ['commit', '-qm', 'gone'], { cwd: F.console, env: { ...process.env, GIT_COMMITTER_DATE: '2020-01-02T03:04:05+0100' } });
  const gone = g(['rev-parse', 'HEAD']);
  g(['checkout', '-q', 'trunk']);
  g(['branch', '-q', '-D', 'gone']);
  const merges = g(['log', '--first-parent', '--merges', '--format=%H', 'trunk']).split('\n').slice(0, 3);
  const R = readsOn(F.console);
  const asked = (X) => X.seen.filter((c) => /^(show|log) /.test(c));
  const date = (c) => Date.parse(g(['show', '-s', '--format=%cI', c]));
  // a run missing one date (the first status after a merge) asks for it alone, as before
  assert.equal(R.commitDateOf(merges[0]), date(merges[0]));
  assert.deepEqual(asked(R), [`show -s --format=%cI ${merges[0]}`], 'one date missing: one show, no walk');
  for (const c of merges.slice(1)) assert.equal(R.commitDateOf(c), date(c), 'the walk\'s date is the commit\'s');
  assert.deepEqual(asked(R).slice(1), ['log --all --format=%H %ct'], 'three dates, one walk');
  assert.equal(R.commitDateOf(gone), Date.parse('2020-01-02T03:04:05+0100'), 'a commit no ref reaches');
  assert.deepEqual(asked(R).slice(2), [`show -s --format=%cI ${gone}`], 'asked for alone, the walk not repeated');
  // a repository whose walk fails: a ref to an object that isn't there
  fs.writeFileSync(path.join(F.console, '.git', 'refs', 'heads', 'broken'), `${'1'.repeat(40)}\n`);
  try {
    const B = readsOn(F.console);
    for (const c of merges) assert.equal(B.commitDateOf(c), date(c), 'a date when the walk failed');
    const [first, ...rest] = merges.map((c) => `show -s --format=%cI ${c}`);
    assert.deepEqual(asked(B), [first, 'log --all --format=%H %ct', ...rest], 'walked once, then each alone');
  } finally { fs.rmSync(path.join(F.console, '.git', 'refs', 'heads', 'broken')); }
});
