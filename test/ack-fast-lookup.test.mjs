// ack takes the finding it sets aside from the last full metrics run's list, run/cache/findings.json
// (kit-1118), instead of running metrics again: while that run is under a tick old, the log's
// ticket, feature, goal and act lines are the ones it read, the finding has no ack since, the owner never
// ruled on it, and a move finding's move is still the one the run saw. Anything else goes to the
// full lookup (collectMetrics(0)), which takes a live finding and refuses the rest, as before.
// GONE is a finding this project never raises: put in the list by hand, it is set aside only when ack
// reads the list, and refused whenever the full lookup decides. The last case counts the full lookups
// ack runs on a fleet of many tickets: none, however fast metrics is.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, json, line, write } from './lib/kit.mjs';
import { recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const MIN = 60000;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });
const logDir = (old) => path.join(old, 'docs/devteam/run/log');

test('ack takes a finding from the last metrics run\'s list, and falls back to the full lookup otherwise', async (t) => {
  const F = fleetFixture('ack-fast-lookup');
  fixtures.push(F);
  const { old, ok, run } = F;
  ok(old, ['ticket', 'add', 'ch-01-ready', '--json', JSON.stringify({ title: 'ready', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/**'], done_when: ['the tidy check passes'], notes: 'n' })], SUP);
  const FILE = path.join(old, 'docs/devteam/run/cache/findings.json');
  const list = () => json(cliRead(fs.readFileSync, fs, FILE, 'utf8'));
  const raised = json(ok(old, ['metrics', '--json'], SUP)).findings;
  const live = raised.find((x) => x.kind === 'idle-capacity');
  assert.ok(live, 'the fixture raises idle-capacity');
  const asRun = list();
  const GONE = '7 ready';
  // the list as the run left it, with one more finding in it, read ago ms ago
  const put = (ago = 0, finding = {}) => write(FILE, JSON.stringify({ ...asRun, at: new Date(Date.now() - ago).toISOString(), findings: [...asRun.findings, { kind: 'idle-capacity', subject: GONE, suggestion: 'start one', acks: 0, ...finding }] }));
  const ack = (kind = 'idle-capacity', subject = GONE) => run(old, ['ack', kind, subject, '--reason', 'checked'], SUP);
  const taken = (r, why) => { assert.equal(r.status, 0, `${why}: ${r.err}`); assert.match(r.out, /set aside for 24h/); };
  const refused = (r, why) => { assert.notEqual(r.status, 0, `${why}: ${r.out}`); assert.match(r.err, /no current finding/); };
  // a line as the kit writes it, agoMs ago
  let n = 0;
  const hand = (by, o, agoMs = 0) => { const d = new Date(Date.now() - agoMs); const at = d.toISOString(); fs.appendFileSync(path.join(logDir(old), `${by}-${at.slice(0, 7)}.jsonl`), line({ id: `o-${at.slice(0, 10).replace(/-/g, '')}-${String(++n).padStart(9, '0')}-${by}`, op: 'new', ...o, at, by })); };
  // each case starts from the same log and leaves it so
  const snap = new Map(fs.readdirSync(logDir(old)).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(logDir(old), f))]));
  const restore = () => { for (const f of fs.readdirSync(logDir(old))) if (snap.has(f)) fs.writeFileSync(path.join(logDir(old), f), snap.get(f)); else fs.rmSync(path.join(logDir(old), f), { force: true }); };
  const c = (name, fn) => t.test(name, () => { try { fn(); } finally { restore(); } });

  await c('A1 a finding in the list is taken without the full lookup', () => {
    put();
    taken(ack(), 'taken from the list');
  });
  await c('A1 a finding not in a fresh list is refused: its subject unlisted, or its kind', () => {
    put();
    refused(ack('idle-capacity', '8 ready'), 'an unlisted subject');
    put();
    refused(ack('stale-worker', GONE), 'an unlisted kind');
  });
  await c('A2 a list a tick old or more is not read, by tick_minutes', () => {
    put(16 * MIN);
    refused(ack(), 'an old list is not read');
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
    try {
      write(sf, was.replace('"forge": "git"', '"forge": "git", "tick_minutes": 20'));
      put(16 * MIN);
      taken(ack(), 'under a 20 min tick');
    } finally { write(sf, was); }
  });
  await c('A3 a list dated in the future is not read', () => {
    put(-5 * MIN);
    refused(ack(), 'a future list is not read');
  });
  for (const type of ['ticket', 'feature', 'goal', 'act']) await c(`A4 one ${type} line the run didn't read sends it to the full lookup`, () => {
    put();
    hand('supervisor', type === 'act' ? { id: 'a-20261201-000000000-supervisor', type, class: 'note', what: 'merged something' } : { id: `no-such-${type}`, type, op: 'set', title: 'x' });
    refused(ack(), `a ${type} line since`);
  });
  await c('A4 as many lines, one of them another: the full lookup', () => {
    put();
    const f = fs.readdirSync(logDir(old)).map((x) => path.join(logDir(old), x)).find((x) => cliRead(fs.readFileSync, fs, x, 'utf8').includes('"id":"ch-01-ready"'));
    const was = cliRead(fs.readFileSync, fs, f, 'utf8').split('\n');
    const i = was.findIndex((l) => l.includes('"id":"ch-01-ready"'));
    const o = JSON.parse(was[i]);
    was[i] = JSON.stringify({ ...o, at: new Date(Date.parse(o.at) - 1).toISOString() });
    write(f, was.join('\n'));
    refused(ack(), 'a line changed for another');
  });
  await c('A5 a phase line since does not: a working fleet logs them all the time', () => {
    put();
    ok(old, ['phase', 'spec'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-01-ready' });
    taken(ack(), 'a phase line since');
  });
  await c('A6 a finding set aside since the run is refused, as before', () => {
    put();
    taken(ack(), 'the first');
    put();
    refused(ack(), 'the second is not taken');
  });
  await c('A6 an ack the run already counted, lapsed since, does not stop it', () => {
    hand('supervisor', { type: 'observation', source: 'ack', kind: 'finding-ack', subject: `idle-capacity ${GONE}`, detail: 'checked' }, 48 * 60 * MIN);
    put(0, { acks: 1 });
    taken(ack(), 'an ack the run counted');
  });
  await c('A7 a finding the owner ever ruled on goes to the full lookup', () => {
    hand('owner', { type: 'observation', source: 'question', kind: 'finding-ack', subject: `idle-capacity ${GONE}`, detail: 'Yes', channel: 'cli' }, 3 * MIN);
    put(0, { acks: 1 });
    refused(ack(), 'a ruled finding is not taken from the list');
  });
  for (const kind of ['no-next-move', 'move-owed', 'move-stalled']) await c(`A8 a ${kind} finding whose move is gone goes to the full lookup`, () => {
    const x = { kind, subject: 'ticket:ch-99-none build:' };
    put(0, x);
    const r = ack(x.kind, x.subject);
    refused(r, 'no such move');
    assert.match(r.err, new RegExp(`no current finding ${kind} `));
  });
  await c('A9 a move begun since the run is another move: the full lookup; the one the run saw is taken', () => {
    const m = json(ok(old, ['moves', '--json'], SUP)).moves.find((y) => y.subject === 'ticket:ch-01-ready');
    const x = { kind: 'move-owed', subject: `${m.subject} ${m.move}:${m.ref?.id ?? ''}` };
    put(0, { ...x, since: new Date(Date.parse(m.since) - MIN).toISOString() });
    refused(ack(x.kind, x.subject), 'a move begun since');
    put(0, { ...x, since: m.since });
    taken(ack(x.kind, x.subject), 'the move the run saw');
  });
  await c('A10 with no list, or one that does not read, the full lookup takes a live finding and refuses an unknown one', () => {
    for (const text of [null, '{', '[]', '{"findings":[null]}']) {
      if (text === null) fs.rmSync(FILE); else write(FILE, text);
      refused(ack(), `unknown, list ${text}`);
      if (text === null) fs.rmSync(FILE, { force: true }); else write(FILE, text);
      taken(ack('idle-capacity', String(live.subject)), `live, list ${text}`);
      restore();
    }
  });
  await c('A10 the full lookup still reads git at one sha', () => {
    const bin = path.join(F.base, 'bin');
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    write(path.join(bin, 'git'), `#!/bin/sh\n[ -n "$GIT_CALLS" ] && echo x >> "$GIT_CALLS"\nexec '${real}' "$@"\n`);
    fs.chmodSync(path.join(bin, 'git'), 0o755);
    const calls = (name, env) => {
      const GIT_CALLS = path.join(F.base, name);
      fs.rmSync(FILE, { force: true });
      taken(run(old, ['ack', 'idle-capacity', String(live.subject), '--reason', 'checked'], { ...SUP, ...env, GIT_CALLS, PATH: `${bin}${path.delimiter}${process.env.PATH}` }), name);
      restore();
      return cliRead(fs.readFileSync, fs, GIT_CALLS, 'utf8').length / 2;
    };
    const at = calls('one-sha', {});
    const each = calls('live', { DEVTEAM_TEST_LIVE_READS: '1' });
    assert.ok(at < each, `${at} git calls at one sha against ${each} live`);
  });
  await c('A11 a full metrics run writes every finding it raises; a windowed run and the operator\'s write nothing', () => {
    fs.rmSync(FILE, { force: true });
    ok(old, ['metrics', '--json', '--since', '2026-01-01'], SUP);
    assert.ok(!fs.existsSync(FILE), 'not a windowed run');
    ok(old, ['metrics', '--json'], { DEVTEAM_ROLE: 'operator' });
    assert.ok(!fs.existsSync(FILE), 'not the operator\'s');
    // a lapsed ack two days back: idle-capacity has one ack, and observe-metrics-overdue is raised too
    hand('supervisor', { type: 'observation', source: 'ack', kind: 'finding-ack', subject: `idle-capacity ${live.subject}`, detail: 'checked' }, 48 * 60 * MIN);
    const m = json(ok(old, ['metrics', '--json'], SUP));
    assert.ok(m.findings.length > 1, 'more than one finding');
    assert.deepEqual(list().findings, m.findings.map((x) => ({ kind: x.kind, subject: x.subject, suggestion: x.suggestion, acks: x.kind === 'idle-capacity' ? 1 : 0 })));
  });
  await c('A11 a move finding is written with its move\'s since', () => {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
    try {
      write(sf, was.replace('"forge": "git"', '"forge": "git", "next_move_owed_minutes": 0'));
      // idle-capacity covers the ready ticket's move until it is set aside
      taken(ack('idle-capacity', String(live.subject)), 'the cover');
      const x = json(ok(old, ['metrics', '--json'], SUP)).findings.find((y) => y.kind === 'move-owed' && y.subject.startsWith('ticket:ch-01-ready '));
      assert.ok(x, 'the ticket\'s move is owed');
      const { since } = json(ok(old, ['moves', '--json'], SUP)).moves.find((y) => y.subject === 'ticket:ch-01-ready');
      assert.ok(since, 'the move has a since');
      assert.equal(list().findings.find((y) => y.kind === x.kind && y.subject === x.subject).since, since);
    } finally { write(sf, was); }
  });
});

// Many console tickets, merged, their records on home's main (records in home): the full lookup
// reads every ticket's plan and reviews; ack, with the last run's list, reads none of them.
test('A12 on a fleet of many tickets, ack runs no full lookup and answers in under 5 s', async (t) => {
  const N = 1000;
  const F = recordsFixture('ack-fast-lookup-big');
  fixtures.push(F);
  const { old, g, ticket } = F;
  ticket('console-00001-a');
  const file = fs.readdirSync(logDir(old)).map((f) => path.join(logDir(old), f)).find((f) => cliRead(fs.readFileSync, fs, f, 'utf8').includes('"console-00001-a"'));
  const proto = JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter(Boolean).find((l) => l.includes('"console-00001-a"') && l.includes('"op":"new"')));
  const ids = Array.from({ length: N - 1 }, (_, i) => `console-${String(i + 2).padStart(5, '0')}-a`);
  const base = Date.now() - 5 * 864e5;
  fs.appendFileSync(file, ids.map((id, i) => line({ ...proto, v: undefined, id, title: id, at: new Date(base + i * 1000).toISOString() })).join(''));
  // each landed in console by a squash commit "<id>: work", in one fast-import
  const head = g(['rev-parse', 'HEAD'], F.console);
  const now = Math.floor(Date.now() / 1000);
  execFileSync('git', ['fast-import', '--quiet'], { cwd: F.console, input: ids.map((id, k) => { const msg = `${id}: work\n`; return `commit refs/heads/trunk\nmark :${k + 1}\ncommitter t <t@t> ${now} +0000\ndata ${Buffer.byteLength(msg)}\n${msg}${k === 0 ? `from ${head}\n` : ''}\n`; }).join('') });
  g(['reset', '-q', '--hard', 'trunk'], F.console);
  g(['push', '-q', 'origin', 'trunk'], F.console);
  // and each one's records on home's main, in one commit
  const rec = `# Review\n\n- Reviewer: r\n- Date: 2026-12-01\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| F1 | Minor | x | y | z | fixed |\n\nVerdict: APPROVE ${'a'.repeat(40)}\n`;
  for (const id of ids) {
    const d = path.join(old, 'docs/devteam/project/tickets', id);
    write(path.join(d, 'spec.md'), '# spec\n');
    write(path.join(d, 'plan.md'), '# plan\n\n### Task 1\n\n- Model: fast\n\n### Task 2\n\n- Model: strong\n');
    for (const r of ['spec-1', 'plan-1', 'task-1', 'task-2', 'final-1']) write(path.join(d, `reviews/${r}.md`), rec);
  }
  g(['add', '-A', 'docs/devteam/project/tickets'], old);
  g(['commit', '-qm', 'records'], old);
  g(['push', '-q', 'origin', 'main'], old);
  const run = (args, extra) => { const s = Date.now(); const r = F.runIn(old, args, SUP, extra); return { ...r, ms: Date.now() - s }; };
  // the same, with how many times collectMetrics ran, in it or a node it started, from V8's own call counts
  const counted = (name, args) => {
    const dir = path.join(F.base, `calls-${name}`);
    const r = run(args, { NODE_V8_COVERAGE: dir });
    const fns = fs.readdirSync(dir).flatMap((f) => json(cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8')).result).flatMap((x) => x.functions);
    return { ...r, full: fns.filter((x) => x.functionName === 'collectMetrics').reduce((n, x) => n + x.ranges[0].count, 0) };
  };
  // the caches a running fleet keeps warm (each ticket's merge), warmed once
  assert.equal(run(['moves']).status, 0);
  const m = counted('metrics', ['metrics', '--json']);
  assert.equal(m.status, 0, m.err);
  const f = json(m.out).findings.find((x) => x.kind === 'idle-capacity');
  assert.ok(f, 'the fleet raises idle-capacity');
  const a = counted('ack', ['ack', 'idle-capacity', String(f.subject), '--reason', 'checked']);
  t.diagnostic(`metrics ${m.ms} ms, ack ${a.ms} ms; full lookups: metrics ${m.full}, ack ${a.full}`);
  assert.equal(a.status, 0, a.err);
  assert.match(a.out, /set aside for 24h/);
  assert.ok(m.full > 0, 'the count sees the full lookup (collectMetrics) metrics runs');
  assert.equal(a.full, 0, 'ack runs no full lookup');
  assert.ok(a.ms < 5000, `ack answers in under 5 s: ${a.ms} ms (metrics ${m.ms} ms)`);
});
