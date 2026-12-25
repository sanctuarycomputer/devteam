// The waits goal end to end (kit-580; design every-wait-names-its-cause-and-every-put, A24 to A26).
// A24 generates logs from fixed seeds: holds on every cause form, in every state the form has, with
// and without dates; drains; a wait loop; follow-ups cited and not; threads bound and not; answers;
// met goals with leftovers. Every open item must have exactly one move with a holder, nextMoves()
// must return, and closing every item must leave none of the new subjects or rows in moves --json.
// A25 replays the incidents that started the goal with the kit's own commands. A26 reads every
// finding the runs raised on a new subject or row: each is a move finding or one of the covering
// kinds the new rows name, listed below with where each came from.
// On next-moves-ticket-rows' git fixture (its own HOME, no DEVTEAM_* from the caller), with a fake
// gh on PATH (test/fixtures/waits-e2e/gh.sh) answering the pr: and run: causes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { addTicket, moveErrors, phase, project, readyGoal, sleep } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { json, line, review, testDir, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const WORKER = (id) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
const FX = path.join(testDir, 'fixtures', 'waits-e2e');
const FREEZE = pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs')).href;
const iso = (ms) => new Date(ms).toISOString();
const dayOf = (ms) => iso(ms).slice(0, 10);
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;
const first = (s) => s.split('\n')[0].trim();

// The subjects this goal added (next-move@1's additions, kit-570) and the move keys of the rows it
// added on ticket and goal subjects: T2f, T2u, T2l, T2q, T2r, G3f, G3u, G3r, G1b (T2w copies its
// cause's move, so it is told by its wait).
const NEW_SUBJECTS = ['follow-up:', 'thread:', 'answer:', 'duty:', 'record:'];
const NEW_ROWS = ['wait-failed', 'review-hold', 'break-wait-loop', 'held', 'release', 'drain-wait-failed', 'finish-leftovers'];
// A26: the findings a new subject or row may raise. The three move findings, and the covering kinds
// the new rows name in covered_by (ruling d-20261210-074403745-supervisor):
const MOVE_FINDINGS = ['move-owed', 'move-stalled', 'no-next-move'];
const COVERS = {
  'goal-drained': 'G3f, G3u, G3r; on kit main before kit-570 (986bc314)',
  'thread-waiting': 'H1; on kit main before kit-570 (986bc314)',
  'owner-question-waiting': 'T3 through held_for; on kit main before kit-570 (986bc314)',
  'blocked-on-owner': 'T3 through held_for; on kit main before kit-570 (986bc314)',
  'untracked-work': "H3; Upkeep's kit-178 (06d25240), no waits ticket",
};
const ALLOWED = new Set([...MOVE_FINDINGS, ...Object.keys(COVERS)]);

// A small seeded generator (mulberry32), so a failing seed is the same log every run.
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: (xs) => xs[Math.floor(next() * xs.length)], chance: (p) => next() < p };
}

// Every gh call the commands made must be one of the reads the fake forge answers (spec S29), so a
// command that began asking the forge something else is seen here, not only on a box with a real gh.
const FORGE_ASKS = ['pr view ', 'run view ', 'pr list '];
const onlyForge = (calls) => {
  const other = calls.filter((c) => !FORGE_ASKS.some((x) => `${c} `.startsWith(x)));
  assert.deepEqual(other, [], `every gh call is one the fake forge answers: ${other.join(' | ')}`);
};

// The project: a github forge whose gh is the fake one, with a repo link for run: and pr: causes.
function e2eProject(name) {
  const P = project(name, { forge: 'github' });
  const bin = path.join(P.F.base, 'fake-forge');
  fs.mkdirSync(path.join(bin, 'answers'), { recursive: true });
  fs.copyFileSync(path.join(FX, 'gh.sh'), path.join(bin, 'gh'));
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  // first on PATH for every command this process starts from here on (each child's env is built from
  // process.env), so no command of the test can reach the real forge
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  // the forge's answer for a PR or a run: pr-<n>.json or run-<id>.json
  P.answer = (name_, j) => fs.writeFileSync(path.join(bin, 'answers', `${name_}.json`), JSON.stringify(j));
  // every gh call the kit made, for onlyForge: the fake answers these three and fails anything else
  P.ghCalls = () => { const f = path.join(bin, 'calls.log'); return fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8').split('\n').filter(Boolean) : []; };
  // observe-metrics in a process of its own, bounded like the frozen reads (P.at): a walk that never
  // ends fails the test in 120 s, not at the runner's watchdog
  P.tick = () => {
    const r = spawnSync(process.execPath, [path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), 'observe-metrics'], { cwd: P.F.old, env: P.F.env(SUP), encoding: 'utf8', input: '', timeout: 120000 });
    assert.equal(r.error, undefined, `observe-metrics returned: ${r.error}`);
    assert.equal(r.status, 0, `observe-metrics: ${r.stderr}`);
    return r.stdout;
  };
  // hand-written lines in the kit's own shapes (each writer's, as the CLI writes them), on a clock
  // that only moves forward, so every id is new and every file stays in time order; a line given
  // agoMs is dated that far back instead (its id from that time, a few ms apart)
  let clock = Date.now(), back = 0;
  P.hand = (by, o, agoMs = null) => {
    clock = Math.max(clock + 3, Date.now());
    const at = agoMs === null ? iso(clock) : iso(Date.now() - agoMs + (back += 3));
    const pre = { question: 'q', observation: 'o', act: 'a', decision: 'd', thread: 't', turn: 'u', goal: 'g' }[o.type];
    const id = o.id ?? `${pre}-${stamp(at)}-${by}`;
    const file = ['supervisor', 'owner'].includes(by) ? `${by}-${at.slice(0, 7)}` : by;
    const dir = path.join(P.F.old, 'docs/devteam/run/log');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, `${file}.jsonl`), line({ op: o.id ? 'set' : 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at, by }));
    return { id, at };
  };
  // several tickets merged on main at once: commits "<id>: …" (merge's own subject) in the next second
  P.mergeAll = (ids) => {
    if (!ids.length) return;
    sleep(1005 - (Date.now() % 1000));
    for (const id of ids) P.F.g(['commit', '-q', '--allow-empty', '-m', `${id}: landed`], P.F.old);
    P.F.g(['push', '-q', 'origin', 'main'], P.F.old);
  };
  // a chore branch with work of its own, so the chore has a move (the chore facts come with the tick)
  P.choreBranch = (slug) => {
    const { g, old, base } = P.F;
    const dir = path.join(base, `chore-wt-${slug}`);
    g(['worktree', 'add', '-q', '-b', `chore-${slug}`, dir, 'main'], old);
    fs.writeFileSync(path.join(dir, `${slug}.md`), `${slug}\n`);
    g(['add', '-A'], dir);
    g(['commit', '-qm', `chore ${slug}: its work`], dir);
    g(['worktree', 'remove', '--force', dir], old);
  };
  // a read with the wall clock pinned at ms (test/lib/freeze-clock.mjs), in a process of its own,
  // bounded: a read that never returns is a failure, not a hang
  P.at = (ms, args) => {
    const r = spawnSync(process.execPath, ['--import', FREEZE, path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: P.F.old, env: P.F.env({ ...SUP, DEVTEAM_TEST_FREEZE_AT: iso(ms) }), encoding: 'utf8', input: '', timeout: 120000 });
    assert.equal(r.error, undefined, `${args.join(' ')} at ${iso(ms)} returned: ${r.error}`);
    assert.equal(r.status, 0, `${args.join(' ')} at ${iso(ms)}: ${r.stderr}`);
    return json(r.stdout);
  };
  return P;
}

// Every finding the runs raised, with the moves read beside it, for A26; and every new subject the
// runs made (a follow-up, a thread, an answer), with a move or not.
const seen = [];
const newSubjects = new Set();
// Read the moves and findings at ms; keep both for A26.
function look(P, ms, label) {
  const moves = P.at(ms, ['moves', '--json']).moves;
  const findings = P.at(ms, ['metrics', '--json']).findings;
  seen.push({ label, moves, findings });
  return { moves, findings };
}

// ---- A24's generator -------------------------------------------------------------------------
const FORMS = ['q', 'ticket', 'chore', 'goal', 'pr', 'run', 'external'];
const STATES = { q: ['open', 'resolved', 'failed'], ticket: ['open', 'resolved', 'failed'], chore: ['open', 'resolved', 'failed'], goal: ['open', 'resolved', 'failed'], pr: ['open', 'resolved', 'failed'], run: ['open', 'resolved', 'failed'], external: ['open'] };
const UNFOLLOWED = new Set(['pr', 'run', 'external']);
const SEEDS = [1, 2];
// every hold the generator writes, split between the seeds: each form, each state it has, each date
// it allows (the forms the kit can't follow need one); and the drains: a question or a ticket cause
// in each state, undated or past its date
const GRID = FORMS.flatMap((f) => STATES[f].flatMap((s) => (UNFOLLOWED.has(f) ? ['ahead', 'gone'] : ['none', 'ahead', 'gone']).map((d) => [f, s, d])));
const DRAINS = ['q', 'ticket'].flatMap((f) => STATES[f].flatMap((s) => ['none', 'gone'].map((d) => [f, s, d])));
// the order of the hold rows (S6): each pair of causes reads the row its name puts first (T2f over
// T3, T3 over T2u, T2u over T2w, T2r over T2u, T2w over T2q, T2f over T2w); a kit with that row
// moved below the other would read the other row, or held
const ORDER = [
  ['T2f over T3', [['ticket', 'failed'], ['q', 'open']], 'gone'],
  ['T3 over T2u', [['ticket', 'open'], ['q', 'open']], 'gone'],
  ['T2u over T2w', [['ticket', 'resolved'], ['chore', 'open']], 'gone'],
  ['T2r over T2u', [['ticket', 'resolved'], ['q', 'resolved']], 'gone'],
  ['T2w over T2q', [['pr', 'open'], ['chore', 'open']], 'ahead'],
  ['T2f over T2w', [['chore', 'open'], ['run', 'failed']], 'none'],
];
// what the seeds wrote, together: A24 checks it is the whole grid, the order pairs, the loop, each
// follow-up's citer, one answer and two, and one to three leftovers
const covered = new Set();

// the clear-wait acts the kit wrote when it released a hold (kit-1691)
const clearWaits = (P) => { const d = path.join(P.F.old, 'docs/devteam/run/log'); return fs.readdirSync(d).flatMap((x) => cliRead(fs.readFileSync, fs, path.join(d, x), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'act' && l.class === 'clear-wait'); };

// One seed's log: what is open, and how to close each item. Writes through hand lines in the kit's
// shapes, git commits for merges and chore branches, and the fake forge's answers.
function generate(P, seed, R) {
  const r = rng(seed);
  const p = `e${seed}`;
  const mine = (all) => all.filter((_, i) => i % SEEDS.length === SEEDS.indexOf(seed));
  const f = `${p}f`;
  P.hand('supervisor', { type: 'feature', id: f, op: 'new', title: `Feature ${f}`, goals: [R], preconditions: [`${R}#1`], stories: [{ id: `${f.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] });
  let n = 0;
  const ticket = (feature = f, extra = {}) => {
    const id = `${p}-${String(++n).padStart(2, '0')}-t`;
    P.hand('supervisor', { type: 'ticket', id, op: 'new', title: `Ticket ${id}`, feature, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'], ...extra });
    return id;
  };
  const goal = (title) => P.hand('owner', { type: 'goal', title, status: 'ready' }).id;
  const question = (o = {}) => P.hand('supervisor', { type: 'question', kind: 'owner-decision', question: `${p}: which way, ${++n}?`, options: [], recommendation: 'yes', blocks: [], evidence: [], why_asked: { reasons: [] }, ...o }).id;
  const items = []; // { kind, subject, close(), expect(m) }
  const merges = [];
  const later = []; // lines written after the merges (a cause that resolved or failed)
  let prN = seed * 100, runN = seed * 1000;
  // a cause of a form in a state: its ref, and what to do once the hold is written
  const cause = (form, state) => {
    if (form === 'q') { const q = question(); if (state === 'resolved') later.push(() => P.hand('owner', { type: 'question', id: q, answer: 'yes' })); if (state === 'failed') later.push(() => P.hand('supervisor', { type: 'question', id: q, status: 'withdrawn', reason: 'not needed' })); return q; }
    if (form === 'ticket') { const id = ticket(); if (state === 'resolved') merges.push(id); if (state === 'failed') { const by = ticket(); later.push(() => P.hand('supervisor', { type: 'ticket', id, superseded_by: by })); } return id; }
    if (form === 'chore') {
      const slug = `${p}-c${++n}`;
      P.choreBranch(slug);
      if (state === 'resolved') later.push(() => P.hand('supervisor', { type: 'act', class: 'merge-chore', what: `merged chore-${slug} at main`, refs: [`chore-${slug}`], reversible: false }));
      if (state === 'failed') later.push(() => P.hand('supervisor', { type: 'decision', class: 'chore-drop', what: `dropped chore-${slug} at main`, refs: [`chore-${slug}`], rationale: 'not needed', reversible: true, authority: 'constitution' }));
      return `chore:${slug}`;
    }
    if (form === 'goal') { const g = goal(`${p} cause goal ${++n}`); if (state !== 'open') later.push(() => P.hand('owner', { type: 'goal', id: g, status: state === 'resolved' ? 'met' : 'abandoned' })); return `goal:${g}`; }
    if (form === 'pr') { const k = ++prN; P.answer(`pr-${k}`, state === 'open' ? { state: 'OPEN', mergedAt: null, closedAt: null } : state === 'resolved' ? { state: 'MERGED', mergedAt: iso(Date.now() - HOUR), closedAt: iso(Date.now() - HOUR) } : { state: 'CLOSED', mergedAt: null, closedAt: iso(Date.now() - HOUR) }); return `pr:home#${k}`; }
    if (form === 'run') { const k = ++runN; P.answer(`run-${k}`, state === 'open' ? { status: 'in_progress', conclusion: null, updatedAt: null } : { status: 'completed', conclusion: state === 'resolved' ? 'success' : 'failure', updatedAt: iso(Date.now() - HOUR) }); return `run:home:${k}`; }
    return `external:${p} vendor ${++n}`;
  };
  // the row a hold must show, from its causes' states and its date, in the code's order (T2f, T3,
  // T2u, T2l, T2r, T2w, T2q: an open question the owner holds wins over a date gone by, kit-572's ruling)
  const expectHold = (cs, past) => {
    if (cs.some((c) => c.state === 'failed')) return { move: 'wait-failed' };
    const open = cs.filter((c) => c.state === 'open');
    if (open.some((c) => c.form === 'q')) return { move: 'answer-question' };
    if (past && open.length) return { move: 'review-hold' };
    // every cause done: the kit releases the supervisor's hold at the tick (kit-1691) unless one is a
    // question (an answer may say wait) or a chore (ended by an act's text); those read T2r
    if (!open.length) return cs.some((c) => c.form === 'q' || c.form === 'chore') ? { move: 'release' } : { released: true };
    const followed = open.find((c) => !UNFOLLOWED.has(c.form));
    if (followed) return { via: followed.form === 'ticket' ? `ticket:${followed.ref}` : followed.ref };
    return { move: 'held' };
  };
  const hold = (causes, date, key) => {
    const id = ticket();
    const cs = causes.map(([form, state]) => ({ form, state, ref: cause(form, state) }));
    const until = date === 'none' ? null : dayOf(Date.now() + (date === 'ahead' ? 7 : -2) * DAY);
    P.hand('supervisor', { type: 'ticket', id, held: `${p} waits on ${cs.map((c) => c.ref).join(', ')}`, held_for: cs.map((c) => c.ref), held_until: until });
    if (key) covered.add(key);
    items.push({ kind: `hold ${cs.map((c) => `${c.form}/${c.state}`).join('+')} ${date}`, subject: `ticket:${id}`, expect: expectHold(cs, date === 'gone'), close: () => P.hand('supervisor', { type: 'ticket', id, held: null, held_for: null, held_until: null }) });
  };
  // holds: this seed's half of the grid (every form, every state it has, every date it allows: none,
  // ahead or gone by, the forms the kit can't follow always dated), one cause each, so each key is
  // read as its own row
  for (const [form, state, date] of mine(GRID)) hold([[form, state]], date, `hold ${form}/${state}/${date}`);
  // the rows' order (S6): this seed's half of ORDER, two causes each
  for (const [name, causes, date] of mine(ORDER)) hold(causes, date, `order ${name}`);
  // and two more with a second cause picked by the seed
  for (let i = 0; i < 2; i++) { const f1 = r.pick(FORMS), f2 = r.pick(FORMS); hold([[f1, r.pick(STATES[f1])], [f2, r.pick(STATES[f2])]], r.pick(['none', 'ahead', 'gone'])); }
  // a wait loop, written by hand as an older kit could have: two tickets hold each other
  covered.add('loop');
  {
    const a = ticket(), b = ticket();
    P.hand('supervisor', { type: 'ticket', id: a, held: 'waits on b', held_for: [b], held_until: null });
    P.hand('supervisor', { type: 'ticket', id: b, held: 'waits on a', held_for: [a], held_until: null });
    for (const id of [a, b]) items.push({ kind: 'hold loop', subject: `ticket:${id}`, expect: { loop: [a, b] }, close: () => P.hand('supervisor', { type: 'ticket', id, held: null, held_for: null, held_until: null }) });
  }
  // supervisor's drains, nothing of their goals running: this seed's half of a question or a ticket
  // cause in each state, with no date or one gone by (G3, G3f, G3u, G3r)
  for (const [form, state, date] of mine(DRAINS)) {
    const G = goal(`${p} drained goal ${++n}`);
    const ref = cause(form, state);
    P.hand('supervisor', { type: 'goal', id: G, hold: { mode: 'drain', reason: `${p} after ${ref}` }, hold_for: [ref], hold_until: date === 'none' ? null : dayOf(Date.now() - 2 * DAY) });
    covered.add(`drain ${form}/${state}/${date}`);
    const move = state === 'failed' ? 'drain-wait-failed' : state === 'open' ? (date === 'gone' ? 'review-hold' : 'draining') : 'release';
    items.push({ kind: `drain ${form}/${state}/${date}`, subject: `goal:${G}`, expect: { move }, close: () => P.hand('supervisor', { type: 'goal', id: G, hold: { mode: 'run', reason: 'released' } }) });
  }
  // follow-ups: uncited, cited by an open ticket, cited by an open question; one ruled out (closed
  // before it is read)
  for (const how of ['uncited', 'ticket', 'question']) {
    covered.add(`follow-up ${how}`);
    const on = ticket();
    const o = P.hand(on, { type: 'observation', source: 'ticket', subject: on, kind: 'follow-up', detail: `${p}: put off ${how}`, refs: [] }).id;
    let expect = { move: 'ticket-ask-or-rule-out' }, close;
    if (how === 'ticket') { const t = ticket(f, { from: [o] }); expect = { via: `ticket:${t}` }; close = () => merges.push(t); }
    if (how === 'question') { const q = question({ evidence: [o] }); expect = { move: 'answer-question' }; close = () => P.hand('owner', { type: 'question', id: q, answer: 'yes' }); }
    items.push({ kind: `follow-up ${how}`, subject: `follow-up:${o}`, expect, close: close ?? (() => P.hand('supervisor', { type: 'decision', class: 'orient-noise', what: 'not worth doing', refs: [o], reversible: true, authority: 'constitution' })) });
  }
  { const on = ticket(); const o = P.hand(on, { type: 'observation', source: 'ticket', subject: on, kind: 'follow-up', detail: `${p}: ruled out`, refs: [] }).id; P.hand('supervisor', { type: 'decision', class: 'orient-noise', what: 'not worth doing', refs: [o], reversible: true, authority: 'constitution' }); items.push({ kind: 'follow-up ruled out', subject: `follow-up:${o}`, expect: { none: true } }); }
  // threads: one with the owner's turn waiting, one bound to an open ticket, one to a ticket that
  // merges, one bound to nothing (no move); written two days back, so the tick lists the ones nothing
  // live names as untracked work (kit-178), which the +3 day read then raises
  const thread = (title, refs) => {
    const t = P.hand('owner', { type: 'thread', title }, 2 * DAY).id;
    P.hand('owner', { type: 'turn', thread: t, text: `please look at ${title}` }, 2 * DAY);
    if (refs) P.hand('supervisor', { type: 'turn', thread: t, text: 'On it.', ...(refs.length ? { refs } : {}) }, 2 * DAY);
    return t;
  };
  {
    const t = thread(`${p} waiting`, null);
    items.push({ kind: 'thread waiting', subject: `thread:${t}`, expect: { move: 'reply-to-owner' }, close: () => P.hand('supervisor', { type: 'turn', thread: t, text: 'Done: nothing more to do here.' }) });
    const open = ticket();
    const t2 = thread(`${p} bound open`, [`ticket:${open}`]);
    items.push({ kind: 'thread bound open', subject: `thread:${t2}`, expect: { via: `ticket:${open}` }, close: () => merges.push(open), ready: t2 });
    const landed = ticket();
    merges.push(landed);
    const t3 = thread(`${p} bound landed`, [`ticket:${landed}`]);
    items.push({ kind: 'thread bound landed', subject: `thread:${t3}`, expect: { move: 'propose-ready' }, ready: t3 });
    const t4 = thread(`${p} unbound`, []);
    items.push({ kind: 'thread unbound', subject: `thread:${t4}`, expect: { none: true } });
  }
  // answers: a process-edit the owner answered as recommended, carried out by no line
  covered.add(`answers ${seed}`);
  for (let i = 0; i < seed; i++) {
    const q = P.hand('supervisor', { type: 'question', kind: 'owner-decision', class: 'process-edit', question: `${p}: may I change the process, ${++n}?`, options: ['Yes', 'No'], recommendation: 'Yes', blocks: [], evidence: [], why_asked: { reasons: ['owner-only'] } }).id;
    P.hand('owner', { type: 'question', id: q, answer: 'Yes' });
    items.push({ kind: 'answer', subject: `answer:${q}`, expect: { move: 'carry-out-answer' }, close: () => P.hand('supervisor', { type: 'act', class: 'process-edit', what: 'carried it out', refs: [], reversible: true, approved_by: q }) });
  }
  // met goals with leftovers: open tickets of their feature, one to three, split between the seeds
  for (const count of mine([1, 2, 3])) {
    covered.add(`leftovers ${count}`);
    const M = goal(`${p} met goal ${count}`);
    const mf = `${p}m${count}`;
    P.hand('supervisor', { type: 'feature', id: mf, op: 'new', title: `Feature ${mf}`, goals: [M], preconditions: [`${M}#1`], stories: [{ id: `${mf.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] });
    const left = Array.from({ length: count }, () => ticket(mf));
    P.hand('owner', { type: 'goal', id: M, status: 'met', decision: { verdict: 'met' } });
    items.push({ kind: `met goal ${left.length} left`, subject: `goal:${M}`, expect: { move: 'finish-leftovers', words: `Finish or drop what it left: ${left.length} ticket${left.length > 1 ? 's' : ''}` }, close: () => merges.push(...left) });
  }
  P.mergeAll(merges.splice(0));
  for (const w of later) w();
  for (const it of items) if (NEW_SUBJECTS.some((x) => it.subject.startsWith(x))) newSubjects.add(it.subject);
  // what the closes push to merges lands with closeAll's own merge
  return { items, merges };
}

// A24's check of one read: every open item has exactly one move, fitting next-move@1, with a
// holder; it is the row its causes call for.
function checkOpen(moves, items, seed) {
  for (const m of moves) assert.deepEqual(moveErrors(m), [], `seed ${seed}: ${m.subject} fits next-move@1`);
  const by = new Map();
  for (const m of moves) by.set(m.subject, [...(by.get(m.subject) ?? []), m]);
  for (const [s, ms] of by) assert.equal(ms.length, 1, `seed ${seed}: one move per subject, ${s} has ${ms.length}`);
  for (const it of items) {
    const m = by.get(it.subject)?.[0];
    const what = `seed ${seed}, ${it.kind} (${it.subject}): ${JSON.stringify(m)}`;
    if (it.expect.none) { assert.equal(m, undefined, `no move: ${what}`); continue; }
    assert.ok(m, `a move: ${what}`);
    assert.ok(['owner', 'supervisor', 'planner', 'worker'].includes(m.holder), `a holder: ${what}`);
    if (it.expect.released) assert.ok(!m.wait && !NEW_ROWS.includes(m.move), `released by the tick, no hold row: ${what}`);
    if (it.expect.move) assert.equal(m.move, it.expect.move, `its row: ${what}`);
    if (it.expect.words) assert.equal(m.words, it.expect.words, `its words: ${what}`);
    if (it.expect.via) assert.equal(m.via, it.expect.via, `via its cause: ${what}`);
    if (it.expect.loop) assert.ok(m.move === 'break-wait-loop' && (m.via === null || it.expect.loop.some((id) => m.via === `ticket:${id}`)), `the loop's move, or a copy via it: ${what}`);
  }
  // a loop has one lead (its move via nothing); the other hold copies it
  const loops = items.filter((it) => it.expect.loop);
  if (loops.length) assert.equal(loops.filter((it) => by.get(it.subject)[0].via === null).length, 1, `seed ${seed}: one hold leads the loop, the other copies it: ${JSON.stringify(loops.map((it) => by.get(it.subject)[0]))}`);
}

// After closing: none of the new subjects, and none of this seed's tickets or goals on a new row or
// with a wait.
function checkClosed(moves, items, seed) {
  const left = moves.filter((m) => NEW_SUBJECTS.some((s) => m.subject.startsWith(s)));
  assert.deepEqual(left.map((m) => `${m.subject} ${m.move}`), [], `seed ${seed}: closing every item leaves no new subject`);
  const mine = new Set(items.map((it) => it.subject));
  const rows = moves.filter((m) => mine.has(m.subject) && (NEW_ROWS.includes(m.move) || m.wait));
  assert.deepEqual(rows.map((m) => `${m.subject} ${m.move}`), [], `seed ${seed}: closing every item leaves no hold, drain or leftover row`);
}

test('waits A24: for generated logs every open item has exactly one move with a holder, nextMoves() terminates, and closing every item empties the new subjects from moves --json', () => {
  const P = e2eProject('waits-e2e-a24');
  const R = P.ready('The running goal');
  for (const seed of SEEDS) {
    const { items, merges } = generate(P, seed, R);
    P.tick();
    const lc = P.F.run(P.F.old, ['log-check'], SUP);
    assert.equal(lc.status, 0, `seed ${seed}: the generated lines are the kit's shapes: ${lc.err}${lc.out}`);
    const now = Date.now();
    checkOpen(look(P, now, `A24 seed ${seed} open`).moves, items, seed);
    const freed = clearWaits(P).flatMap((a) => a.refs);
    assert.deepEqual(items.filter((it) => it.expect.released).map((it) => it.subject.slice('ticket:'.length)).sort(), freed.filter((id) => id.startsWith(`e${seed}-`)).sort(), `seed ${seed}: a clear-wait act for each hold the kit released, and none other`);
    assert.ok(items.some((it) => it.expect.released) && items.some((it) => it.expect.move === 'release'), `seed ${seed}: holds the kit released and T2r holds it left`);
    // later reads, for the owed, stalled and covering findings (A26)
    look(P, now + 3 * DAY, `A24 seed ${seed} +3d`);
    // close every item: the closing lines, then merges, then thread ready for each bound thread
    for (const it of items) it.close?.();
    P.mergeAll(merges.splice(0));
    for (const it of items.filter((x) => x.ready)) P.sup(['thread', 'ready', it.ready, '--outcome', 'The work it asked for has landed']);
    const after = json(P.sup(['moves', '--json'])).moves;
    if (after.some((m) => m.subject === 'duty:retro')) {
      const out = P.sup(['retro']);
      const date = /retros\/(\d{4}-\d{2}-\d{2})\.md/.exec(out)?.[1];
      assert.ok(date, out);
      P.sup(['retro', 'close', date, '--summary', 'the e2e seed closed']);
    }
    checkClosed(look(P, Date.now(), `A24 seed ${seed} closed`).moves, items, seed);
  }
  // the seeds together wrote every hold and drain of the grid
  const want = [...GRID.map(([f, s, d]) => `hold ${f}/${s}/${d}`), ...DRAINS.map(([f, s, d]) => `drain ${f}/${s}/${d}`), ...ORDER.map(([name]) => `order ${name}`), 'loop', 'follow-up uncited', 'follow-up ticket', 'follow-up question', 'answers 1', 'answers 2', 'leftovers 1', 'leftovers 2', 'leftovers 3'];
  assert.deepEqual(want.filter((k) => !covered.has(k)), [], 'every form, state and date, each order pair, and each fixed pick was generated');
  // the fake forge answered the causes, and no other gh call was one it doesn't know
  const calls = P.ghCalls();
  onlyForge(calls);
  assert.ok(calls.some((c) => c.startsWith('pr view ')) && calls.some((c) => c.startsWith('run view ')), `the pr: and run: causes were asked: ${calls.join(' | ')}`);
});

// ---- A25: the incidents, with the kit's own commands ----------------------------------------
const NO_SELFCHECK = ['--no-selfcheck', 'a test fixture: no worker draft to check'];

test('waits A25: the incidents: a drain whose question was answered, a ticket held on one that merged, a deferral to beta, a met goal\'s open tickets', async (t) => {
  const P = e2eProject('waits-e2e-a25');
  const { old, g } = P.F;
  await t.test('a drain held for a question the owner answered reads Release the drain within one observe-metrics run once nothing of the goal runs', () => {
    const G = readyGoal(P, 'Drained for an answer', 'incdrain');
    addTicket(P, 'id-01-build', 'incdrain');
    phase(P, 'id-01-build', 'build');
    const Q = P.ask(['--goal', G, '--question', 'Which carrier first?', '--recommendation', 'the first']);
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'until the carrier is chosen', '--for', Q]);
    P.owner(['answer', Q, 'the first']);
    assert.equal(P.raw(`goal:${G}`).via, 'ticket:id-01-build', 'while its ticket builds, the goal shows that work');
    P.merge('id-01-build');
    phase(P, 'id-01-build', 'done');
    const before = new Date().toISOString();
    fs.rmSync(path.join(old, 'docs/devteam/run/cache/next-moves.json'), { force: true });
    P.tick();
    const m = P.raw(`goal:${G}`);
    assert.equal(m.move, 'release', `G3r: ${JSON.stringify(m)}`);
    assert.match(m.words, /^Release the drain: .*Which carrier first\?.* is done$/);
    assert.equal(m.holder, 'supervisor');
    // the goal moves that run wrote for the hub and the dashboard (run/cache/next-moves.json) read it
    const cached = json(cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/run/cache/next-moves.json'), 'utf8'));
    assert.ok(cached.at >= before, `the cache is that run's: ${cached.at} before ${before}`);
    assert.equal(cached.moves.find((x) => x.subject === `goal:${G}`)?.move, 'release', `that observe-metrics run wrote Release the drain: ${JSON.stringify(cached.moves.find((x) => x.subject === `goal:${G}`))}`);
    look(P, Date.now(), 'A25 drain');
  });
  await t.test('a ticket held on a ticket that merged is released by the tick (kit-1691; it read T2r, owed after an hour, before)', () => {
    readyGoal(P, 'Held on a merge', 'incheld');
    addTicket(P, 'ih-01-first', 'incheld');
    addTicket(P, 'ih-02-after', 'incheld');
    P.sup(['ticket', 'hold', 'ih-02-after', '--reason', 'needs ih-01 first', '--for', 'ih-01-first']);
    P.merge('ih-01-first');
    P.tick();
    const { moves, findings } = look(P, Date.now() + HOUR + MIN, 'A25 held +1h');
    const m = moves.find((x) => x.subject === 'ticket:ih-02-after');
    assert.equal(json(P.sup(['ticket', 'show', 'ih-02-after'])).held, null, 'released by the tick');
    assert.deepEqual(clearWaits(P).filter((a) => a.refs.includes('ih-02-after')).map((a) => a.what), ['released ticket ih-02-after: every cause of its hold is done (ih-01-first)'], 'with one clear-wait act');
    assert.ok(!m || (m.move !== 'release' && !m.wait), `no hold row now: ${JSON.stringify(m)}`);
    assert.ok(!findings.some((f) => f.kind === 'move-owed' && f.subject.startsWith('ticket:ih-02-after release')), 'nothing owed on it');
  });
  await t.test('a ticket whose verification defers to beta can\'t merge until a follow-up is recorded, which then has its F2 move', () => {
    readyGoal(P, 'Deferred to beta', 'incdefer');
    const id = 'if-01-phone';
    addTicket(P, id, 'incdefer');
    const w = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], old);
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- one change\n');
    write(path.join(tdir, 'verification.md'), '# Verification\n\n| Done-when | Command | Result |\n|---|---|---|\n| its check passes | node --test | pass |\n\nThe real-phone check is deferred to beta, because no phone reaches this box.\n');
    write(path.join(w, id, 'work.txt'), 'work\n');
    g(['add', '-A'], w); g(['commit', '-qm', `${id}: work`], w);
    const code = g(['rev-parse', 'HEAD'], w);
    for (const c of ['approve-spec', 'approve-plan']) P.sup(['act', '--class', c, '--refs', id, ...NO_SELFCHECK, '--', 'ok']);
    write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', code));
    g(['add', '-A'], w); g(['commit', '-qm', `${id}: final-1`], w);
    const head = g(['rev-parse', 'HEAD'], w);
    const body = path.join(P.F.base, 'body.md');
    write(body, '## One-way doors\n\nNone.\n');
    const check = () => P.F.run(old, ['check-ticket', id, '--sha', head, '--title', `${id}: work`, '--body-file', body], SUP);
    const r1 = check();
    assert.equal(r1.status, 1, `refused: ${r1.out}\n${r1.err}`);
    assert.match(`${r1.out}\n${r1.err}`, new RegExp(`says "deferred to beta" with no follow-up naming ${id}: .*observe --kind follow-up --subject ${id}`));
    const o = first(P.F.ok(old, ['observe', '--kind', 'follow-up', '--subject', id, '--detail', 'the real-phone check, on the beta box'], WORKER(id)));
    const r2 = check();
    assert.equal(r2.status, 0, `with the follow-up it passes: ${r2.out}\n${r2.err}`);
    const m = P.move(`follow-up:${o}`);
    assert.equal(m?.move, 'ticket-ask-or-rule-out', `F2: ${JSON.stringify(m)}`);
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Ticket it, ask, or rule it out: the real-phone check, on the beta box');
    look(P, Date.now() + 25 * HOUR, 'A25 deferral +25h');
  });
  await t.test('a met goal\'s two open tickets show as G1b', () => {
    const G = readyGoal(P, 'Met with work left', 'incmet');
    addTicket(P, 'im-01-done', 'incmet');
    addTicket(P, 'im-02-left', 'incmet');
    addTicket(P, 'im-03-left', 'incmet');
    P.merge('im-01-done');
    P.owner(['goal', 'status', G, 'met', '--force']);
    const m = P.move(`goal:${G}`);
    assert.equal(m?.move, 'finish-leftovers', `G1b: ${JSON.stringify(m)}`);
    assert.equal(m.words, 'Finish or drop what it left: 2 tickets');
    assert.equal(m.holder, 'supervisor');
    look(P, Date.now() + 2 * HOUR, 'A25 met +2h');
  });
  onlyForge(P.ghCalls());
});

// ---- A26: no new finding kinds ---------------------------------------------------------------
// A finding is on a move's subject when it names the subject (a move finding, "<subject> <move>:<ref>")
// or a cover the move names, or, on a new subject, the thing it is (its id: an o-, t-, q- or a- id).
// A ticket's or goal's own findings (a goal not judged, a stale worker) are not the new row's.
test('waits A26: across the e2e runs every finding raised on a new subject is move-owed, move-stalled, no-next-move, or a covering kind on kit main before kit-570 (or kit-178\'s untracked-work, by ruling)', () => {
  assert.ok(seen.some((x) => x.label.startsWith('A24')) && seen.some((x) => x.label.startsWith('A25')), `A24 and A25 ran first, in this process: ${seen.map((x) => x.label).join(', ')}`);
  const raised = [];
  for (const { label, moves, findings } of seen) {
    const on = new Map(); // finding → the subject it is on
    const moveless = new Set(); // found on a new subject with no move in this read
    for (const m of moves) {
      const fresh = NEW_SUBJECTS.some((s) => m.subject.startsWith(s));
      if (!fresh && !(/^(ticket|goal):/.test(m.subject) && (NEW_ROWS.includes(m.move) || m.wait))) continue;
      const id = m.subject.slice(m.subject.indexOf(':') + 1);
      for (const f of findings) {
        const s = String(f.subject);
        if (s === m.subject || s.startsWith(`${m.subject} `) || (fresh && s === id) || (m.covered_by ?? []).some((c) => c.kind === f.kind && c.subject === s)) on.set(f, m.subject);
      }
    }
    // and on a new subject with no move in this read (one closed, one with no move by design): its
    // subject, a move finding on it, or the id it is
    for (const f of findings) {
      const s = String(f.subject);
      const sub = s.split(' ')[0];
      if ((NEW_SUBJECTS.some((x) => sub.startsWith(x)) || [...newSubjects].some((x) => x.slice(x.indexOf(':') + 1) === s)) && !on.has(f)) { on.set(f, sub); moveless.add(f); }
    }
    for (const [f, subject] of on) raised.push({ label, subject, kind: f.kind, on: String(f.subject), moveless: moveless.has(f) });
  }
  assert.deepEqual(raised.filter((x) => !ALLOWED.has(x.kind)), [], 'no other finding kind on a new subject or row');
  // not vacuous: the runs did raise findings there, of the move kinds and a cover
  for (const k of ['move-owed', 'move-stalled']) assert.ok(raised.some((x) => x.kind === k), `the runs raised ${k} on a new subject or row`);
  assert.ok(raised.some((x) => x.kind in COVERS), `the runs raised a covering finding: ${[...new Set(raised.map((x) => x.kind))].join(', ')}`);
  assert.ok(raised.some((x) => x.moveless), 'the runs raised a finding on a new subject with no move in that read (an unbound thread\'s untracked-work)');
});
