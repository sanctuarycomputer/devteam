// kit-1364: the goal forecast reads a light roadmap. On a log of 660 tickets, goal forecast, goal
// show's forecast and roadmap print what they printed before (goldens made with the kit before the
// change, at the fixture's fixed clock), the forecast asks no pane and runs no spend command, goal
// show and a goal-approval ask finish in seconds, and approvals and cat-file reads are asked once.
// kit-1374: a light roadmap row's phase is workerState's for a ticket whose phase lines are out of order.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildForecastFixture, GOAL, OUT_OF_ORDER, tid } from './fixtures/goal-forecast-light/build.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const kit = path.resolve(here, '..', 'docs', 'devteam');
const FX = path.join(here, 'fixtures', 'goal-forecast-light');
const golden = (f) => cliRead(fs.readFileSync, fs, path.join(FX, f), 'utf8');
// the done-when's bound; each run's time is printed beside it
const BOUND_MS = 20000;
const src = () => cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.on('error', reject); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

let base, F;
before(async () => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-glf-'));
  F = buildForecastFixture({ base, kit, hubPort: await freePort() });
});
after(() => { if (base) fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const marks = () => ['tmux', 'spend'].filter((m) => fs.existsSync(path.join(F.marks, m)));
const clearMarks = () => { for (const m of ['tmux', 'spend']) fs.rmSync(path.join(F.marks, m), { force: true }); };
const timed = (args) => { const t0 = Date.now(); const r = F.kit(args); return { ...r, ms: Date.now() - t0 }; };
const ok = (r, what) => assert.equal(r.status, 0, `${what}: exit ${r.status} ${r.signal ?? ''} ${r.stderr}`);

test('the forecast, goal show\'s forecast and the roadmap are byte-equal to the kit before the change', () => {
  const f = F.kit(['goal', 'forecast', GOAL]);
  ok(f, 'goal forecast');
  assert.equal(f.stdout, golden('expected-forecast.txt'), 'goal forecast prints what it printed before');
  const s = F.kit(['goal', 'show', GOAL]);
  ok(s, 'goal show');
  assert.equal(`${JSON.stringify(JSON.parse(s.stdout).forecast, null, 2)}\n`, golden('expected-show-forecast.json'), 'goal show\'s forecast is what it was before');
  const r = F.kit(['roadmap', '--json']);
  ok(r, 'roadmap --json');
  const j = JSON.parse(r.stdout);
  delete j.generated_at;
  assert.equal(`${JSON.stringify(j, null, 2)}\n`, golden('expected-roadmap.json'), 'roadmap --json (less generated_at) is what it was before');
});

test('the forecast and the roadmap ask no pane and run no spend command', () => {
  clearMarks();
  ok(F.kit(['goal', 'forecast', GOAL]), 'goal forecast');
  assert.deepEqual(marks(), [], 'goal forecast asked tmux for a pane or ran usage_command');
  ok(F.kit(['roadmap', '--json']), 'roadmap --json');
  assert.deepEqual(marks(), [], 'roadmap asked tmux for a pane or ran usage_command');
});

test('goal show reads no spend: its next move needs phases, not transcripts', () => {
  clearMarks();
  ok(F.kit(['goal', 'show', GOAL]), 'goal show');
  assert.ok(!marks().includes('spend'), 'goal show ran usage_command (workerState read its spend for the moves)');
});

test('a spend reader gets the spend it got before', () => {
  clearMarks();
  const r = F.kit(['status', '--json']);
  ok(r, 'status --json');
  assert.ok(marks().includes('spend'), 'status read the spend from usage_command');
  const usd = Object.fromEntries(JSON.parse(r.stdout).tickets.map((x) => [x.id, x.usd]));
  assert.equal(usd['glf-445-t445'], 0.5, 'the charged ticket shows the command\'s spend');
  assert.equal(`${JSON.stringify(usd, null, 2)}\n`, golden('expected-status-spend.json'), 'every ticket\'s spend is what it was before');
});

// collectRoadmap's light rows (kit-1374), their code loaded by itself from the script with the
// fixture's lines for one ticket: the roadmap's output reads a row's phase only as set or not, so no
// golden can see which phase line a row took
function lightRows(id, lines) {
  const s = src();
  const c = s.indexOf('function collectRoadmap(');
  // inside collectRoadmap's body only: its end is the first top-level close after it
  const e = s.indexOf('\n}\n', c);
  const i = s.indexOf('const items = [...activeTickets().values()].map(', c);
  const j = s.indexOf('\n  });\n', i);
  assert.ok(c >= 0 && e > c && i > c && j > i && j < e, 'collectRoadmap\'s items in devteam.mjs');
  const ctx = vm.createContext({
    activeTickets: () => new Map([[id, { id, feature: 'fa', created_at: '2026-06-01T00:00:00.000Z' }]]),
    linesOfWriter: (w) => (w === id ? lines : []), weight: () => 1, mergeShaFor: () => null, mergedAt: () => null, landedSha: () => null, landedAt: () => null,
  });
  return vm.runInContext(`${s.slice(i, j + '\n  });'.length)}\n;items`, ctx);
}

test('the light row\'s phase is workerState\'s for a ticket whose phase lines are out of time order', () => {
  const id = tid(OUT_OF_ORDER);
  const lines = cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/run/log', `${id}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const ats = lines.filter((l) => l.type === 'phase').map((l) => l.at);
  assert.notDeepEqual(ats, [...ats].sort(), `${id}'s phase lines are written in time order: the fixture pins no sort`);
  const r = F.kit(['status', '--json']);
  ok(r, 'status --json');
  const want = JSON.parse(r.stdout).tickets.find((x) => x.id === id)?.phase;
  assert.equal(want, 'build', `workerState(${id}).phase is its latest line's`);
  assert.equal(lightRows(id, lines).find((x) => x.id === id)?.phase, want, `the light row's phase for ${id} is workerState's`);
});

test(`goal show and a goal-approval ask each finish under ${BOUND_MS / 1000} s on 660 tickets`, (t) => {
  // Untimed first: a fresh repo's first read fills the kit's kept commit dates (one git show per merge,
  // commitDateOf, kept on disk and unchanged here), a one-time cost the bound is not about. Run alone or
  // after the other tests, the timed calls then find the same warm facts.
  const w = timed(['roadmap', '--json']);
  t.diagnostic(`warm-up roadmap: ${w.ms} ms`);
  ok(w, 'roadmap --json');
  const s = timed(['goal', 'show', GOAL]);
  t.diagnostic(`goal show: ${s.ms} ms`);
  assert.ok(s.ms < BOUND_MS, `goal show took ${s.ms} ms`);
  ok(s, 'goal show');
  const a = timed(['ask', '--kind', 'goal-approval', '--goal', GOAL, '--question', 'Approve the light forecast goal?', '--links', JSON.stringify([{ title: 'design', path: 'docs/devteam/project/designs/x.md', ref: 'main' }])]);
  t.diagnostic(`goal-approval ask: ${a.ms} ms`);
  // the bound before the exit: a call past the kit call's 120 s cap is a time failure first
  assert.ok(a.ms < BOUND_MS, `the goal-approval ask took ${a.ms} ms`);
  ok(a, 'ask --kind goal-approval');
  const q = F.questions().pop();
  assert.ok(q?.context?.includes(golden('expected-forecast.txt').trimEnd()), `the ask's context carries the forecast as before: ${q?.context}`);
});

// approvalOf and recordsLeftInRepo, each loaded by itself from the script with counting stubs
function approvalFns(logObjects) {
  const s = src();
  const i = s.indexOf('const approvedBy = ');
  const k = s.indexOf('const approvalOf = ', i);
  const j = s.indexOf('?? null;\n', k);
  assert.ok(i >= 0 && k > i && j > k, 'approvedBy and approvalOf in devteam.mjs');
  const store = new Map();
  const ctx = vm.createContext({ logObjects, isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), byTime: (a, b) => a.created_at.localeCompare(b.created_at), memo: (key, fn) => { if (!store.has(key)) store.set(key, fn()); return store.get(key); } });
  return vm.runInContext(`${s.slice(i, j + '?? null;'.length)}\n;({ approvalOf, approvedBy })`, ctx);
}

test('approvalOf reads the acts once per log read, and answers as a scan of every act would', () => {
  const at = (n) => new Date(Date.UTC(2026, 5, 1) + n * 1000).toISOString();
  const acts = [];
  for (let i = 0; i < 650; i++) {
    const id = `glf-${String(i).padStart(3, '0')}-t`;
    acts.push({ id: `s${i}`, class: 'approve-spec', refs: [id], created_at: at(i * 3), ...(i % 2 ? { selfcheck: {} } : {}) });
    // a plan approval naming the next ticket too: an old line approves both, a checked one its first
    acts.push({ id: `p${i}`, class: 'approve-plan', refs: [id, `glf-${String(i + 1).padStart(3, '0')}-t`], created_at: at(i * 3 + 1), ...(i % 3 ? {} : { selfcheck: { ok: true } }) });
    // a second spec approval at the same time as the first for some: the later line wins, as a stable sort's last
    if (i % 7 === 0) acts.push({ id: `s${i}b`, class: 'approve-spec', refs: [id], created_at: at(i * 3) });
    acts.push({ id: `n${i}`, class: 'note', refs: [id], created_at: at(i * 3 + 2) });
  }
  let calls = 0;
  const { approvalOf, approvedBy } = approvalFns((type) => { calls++; assert.equal(type, 'act'); return acts; });
  const scan = (id, cls) => acts.filter((a) => a.class === cls && approvedBy(a).includes(id)).sort((a, b) => a.created_at.localeCompare(b.created_at)).pop() ?? null;
  for (let i = 0; i <= 651; i++) for (const cls of ['approve-spec', 'approve-plan', 'note']) {
    const id = `glf-${String(i).padStart(3, '0')}-t`;
    assert.equal(approvalOf(id, cls)?.id ?? null, scan(id, cls)?.id ?? null, `${cls} of ${id}`);
  }
  assert.equal(calls, 1, `approvalOf asked for every act ${calls} times over ${652 * 3} calls: index them once per log read`);
});

test('recordsLeftInRepo asks git cat-file -e once per repo, commit and path', () => {
  const s = src();
  const i = s.indexOf('function recordsLeftInRepo(');
  const j = s.indexOf('\n}\n', i);
  assert.ok(i >= 0 && j > i, 'recordsLeftInRepo in devteam.mjs');
  const asked = [];
  const store = new Map();
  const [A, B, C, D, E] = ['a', 'b', 'c', 'd', 'e'].map((x) => x.repeat(40));
  // where each branch points now; a commit names itself
  const home = new Map([['refs/heads/ticket/glf-001-t', A]]);
  const link = new Map([['refs/heads/ticket/glf-001-t', D]]);
  const at = (m) => (r) => m.get(r) ?? (/^[0-9a-f]{40}$/.test(r) ? r : null);
  const R = { ticketBranchRef: () => 'refs/heads/ticket/glf-001-t', mainRef: () => 'refs/heads/main', projectRel: 'proj', resolveCommit: at(link), git: (args) => { asked.push(`console ${args.join(' ')}`); return null; } };
  const ctx = vm.createContext({
    recordsHomeSetting: () => true, repoOfTicketLink: () => 'console', repoReadable: () => true,
    memo: (key, fn) => { if (!store.has(key)) store.set(key, fn()); return store.get(key); },
    homeTicketFolders: () => new Set(), linkTicketFolders: () => new Set(), mainRef: () => 'refs/heads/main', projectRel: 'docs/devteam/project',
    resolveCommit: at(home),
    git: (args) => { asked.push(`home ${args.join(' ')}`); return null; }, repo: () => R,
  });
  const left = vm.runInContext(`${s.slice(i, j + 2)}\n;recordsLeftInRepo`, ctx);
  const t = { id: 'glf-001-t' };
  const count = (x) => asked.filter((a) => a.startsWith(x)).length;
  // the same ticket judged at its branch, at no commit (its branch again) and at another commit
  assert.equal(left(t, 'refs/heads/ticket/glf-001-t'), false);
  assert.equal(left(t), false);
  assert.equal(left(t, B), false);
  assert.equal(count('home cat-file -e '), 1, `home's ticket branch asked once: ${asked.join('; ')}`);
  assert.equal(count('console cat-file -e '), 2, `the link asked once for its branch and once for the other commit: ${asked.join('; ')}`);
  // home's branch moved: the new commit is asked, never answered from the old one
  home.set('refs/heads/ticket/glf-001-t', E);
  assert.equal(left(t, C), false);
  assert.equal(count(`home cat-file -e ${E}:docs/devteam/project/tickets/glf-001-t`), 1, `a moved branch is asked again at its new commit: ${asked.join('; ')}`);
  // and a folder that is there still reads as there
  R.git = (args) => { asked.push(`console ${args.join(' ')}`); return ''; };
  assert.equal(left({ id: 'glf-002-t' }, C), true, 'records left in the link read as left');
});
