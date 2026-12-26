// What the merge-line test files share: one fleet of real branches and review records, and the helpers that
// build a world in it. Each file is its own process, so each has a fleet of its own.
//
// The merge line: approved tickets waiting their turn to merge read as waiting to merge, not as stuck.
// A ticket is in its repo's line when its finals approve its head (check-ticket's own test), its phase
// is awaiting-word or final-review, and nothing else holds it: no other open ask, owner question, hold
// or ruling since. No merge-request is needed. A line where no ticket lands for 3 h is stalled, said
// once; a ticket alone in line is owed after the usual 60 min; past 24 h since its finals first
// approved it, it reads as it did before. Real branches and review records, dated back by hand.
import { after, beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, json, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const MIN = 60000, H = 60 * MIN;
const F = fleetFixture('merge-line');
after(() => F.done());
const { old, ok, g } = F;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const sup = (a) => ok(old, a, SUP);
const first = (s) => s.split('\n')[0].trim();
const gd = (args, cwd, ago) => { const d = new Date(Date.now() - ago).toISOString(); return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }).trim(); };
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:.Z]/g, '').replace('T', '-');

const origin = first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the goal came from']));
const G = first(sup(['goal', 'add', '--title', 'The line', '--outcome', 'it holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', origin]));
sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
ok(old, ['goal', 'decide', G, 'approve', '--force']);
sup(['feature', 'add', 'line', '--json', JSON.stringify({ title: 'Feature line', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'LINE-S1', text: 'it works', release: 'v1.0.0' }] })]);
const RUN = path.join(old, 'docs/devteam/run');
const LOG = path.join(RUN, 'log');
const base = Object.fromEntries(fs.readdirSync(LOG).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(LOG, f), 'utf8')]));
const sv = Object.keys(base).find((f) => f.startsWith('supervisor'));
const MAIN0 = g(['rev-parse', 'origin/main'], old);
const W = path.join(F.base, 'w');
g(['worktree', 'add', '-q', '--detach', W, MAIN0], old);
let seq = 0;
const add = (f, o, ago) => fs.appendFileSync(path.join(LOG, f), `${JSON.stringify({ v: 1, op: 'new', at: new Date(Date.now() - ago).toISOString(), ...o })}\n`);
const phase = (id, to, ago) => add(`${id}.jsonl`, { id: `h-${stamp(Date.now() - ago + seq++)}-${id}`, type: 'phase', by: id, from: null, to }, ago);
const message = (by, o, ago) => { const id = `m-${stamp(Date.now() - ago + seq++)}-${by}`; add(by === 'supervisor' ? sv : `${by}.jsonl`, { id, type: 'message', by, to: 'supervisor', text: 'a line', re: null, sha: null, ticket: null, ...o }, ago); return id; };
const ask = (id, ago, kind = 'merge-request') => message(id, { kind }, ago);
const tell = (id, kind, ago, re = null) => message('supervisor', { kind, to: id, ticket: id, re }, ago);

// commits on ticket/<id>, each its own kind; the branch is at origin too unless a step says where
const on = (id) => { g(['checkout', '-q', '--detach', `refs/heads/ticket/${id}`], W); };
const put = (id, where = ['heads', 'remotes/origin']) => { for (const r of where) g(['update-ref', `refs/${r}/ticket/${id}`, g(['rev-parse', 'HEAD'], W)], old); };
const commit = (files, ago, msg = 'work') => { for (const [f, t] of Object.entries(files)) write(path.join(W, f), t); g(['add', '-A'], W); gd(['commit', '-qm', msg], W, ago); };
const work = (id, files, ago, where) => { on(id); commit(files, ago); put(id, where); };
// a final review of the branch as it stands: final-<name>.md
function final(id, name, ago, { verdict = 'APPROVE', reviewer = `r-${name}`, finding = '', extra = '' } = {}) {
  on(id);
  commit({ [`docs/devteam/project/tickets/${id}/reviews/final-${name}.md`]: `# Final\n\n- Reviewer: ${reviewer}\n${extra}\n| ID | Severity | Finding | Disposition |\n|---|---|---|---|\n${finding}\nVerdict: ${verdict} ${g(['rev-parse', 'HEAD'], W)}\n` }, ago, `${id}: final ${name}`);
  put(id);
}
// main as of a test: MAIN0, then these commits, each a ticket's landing or plain files
function main(steps) {
  g(['checkout', '-q', '--detach', 'refs/remotes/origin/main'], W);
  for (const s of steps) { for (const [f, t] of Object.entries(s.files ?? {})) write(path.join(W, f), t); g(['add', '-A'], W); gd(['commit', '-q', '--allow-empty', '-m', s.lands ? `${s.lands}: landed` : 'a chore'], W, s.ago); }
  g(['update-ref', 'refs/remotes/origin/main', g(['rev-parse', 'HEAD'], W)], old);
}
const ticket = (id, o = {}, ago = 5 * 24 * H) => add(sv, { id, type: 'ticket', by: 'supervisor', title: `Ticket ${id}`, feature: 'line', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'], ...o }, ago);
const SPEC = '# Spec\n\n## Done when\n\n- it works\n\n## Rulings\n\n';
// a clean world: a landing landed ago back (none when null), then each ticket approved `ago` back
function world(ts, landed = H) {
  for (const f of fs.readdirSync(LOG)) fs.rmSync(path.join(LOG, f));
  for (const [f, t] of Object.entries(base)) fs.writeFileSync(path.join(LOG, f), t);
  fs.rmSync(path.join(RUN, 'cache'), { recursive: true, force: true });
  for (const f of ['wait-owed', 'wait-high', 'wait-since']) fs.rmSync(path.join(RUN, f), { force: true });
  for (const r of g(['for-each-ref', '--format=%(refname)', 'refs/heads/ticket/', 'refs/remotes/origin/ticket/'], old).split('\n').filter(Boolean)) g(['update-ref', '-d', r], old);
  g(['update-ref', 'refs/remotes/origin/main', MAIN0], old);
  if (landed !== null) ticket('ch-90-done');
  if (landed !== null) main([{ lands: 'ch-90-done', ago: landed }]);
  for (const t of ts) {
    ticket(t.id, t.ticket);
    g(['checkout', '-q', '--detach', MAIN0], W);
    commit({ [`${t.id}/a.txt`]: 'one\n', ...(t.spec ? { [`docs/devteam/project/tickets/${t.id}/spec.md`]: SPEC } : {}) }, t.ago + 10 * MIN);
    put(t.id);
    if (t.final !== false) final(t.id, '1', t.ago);
    phase(t.id, t.phase ?? 'awaiting-word', t.phaseAgo ?? t.ago);
  }
}
const movesNow = () => new Map(json(ok(old, ['moves', '--json'], SUP)).moves.map((m) => [m.subject, m]));
const move = (id, ms = movesNow()) => ms.get(`ticket:${id}`);
const metrics = () => json(ok(old, ['metrics', '--json'], SUP));
const KINDS = ['move-owed', 'move-stalled', 'no-next-move', 'waiting-on-supervisor', 'stale-worker', 'unanswered-message'];
const said = (m = metrics()) => m.findings.filter((x) => KINDS.includes(x.kind)).map((x) => `${x.kind} ${x.subject}`).sort();
const statusOf = (id) => ok(old, ['status'], SUP).split('\n').find((l) => l.includes(` ${id} `)) ?? '';
const SEVEN = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x, i) => ({ id: `ch-0${i + 1}-${x}`, ago: (10 - i) * H }));
const inLine = (id, ms) => ['merge-line', 'merge-it'].includes(move(id, ms)?.move);

// an approved ticket told to fix a Minor, and what its worker and the supervisor did since: its move, and
// that of D, which depends on it
// final 4 h back, "fix it now" 3 h back, the fix 2 h 50 back; its report, and the supervisor's answer
const fixWorld = (X, D) => ({ landed = H, fix = 170 * MIN, answer = 'info', by = 'supervisor', others = [{ id: 'ch-02-b', ago: 5 * H }], late = null, broken = false, rule = true, rebase = false, high = false, reapprove = false, badProof = false, fixAuthor = null, editAfter = null, ruleAgain = false, specEdit = null, minor = null } = {}) => {
  world([{ id: X, ago: 4 * H, phase: 'final-review', spec: !!specEdit, ...(high ? { ticket: { risk: 'high' } } : {}) }, ...others], landed);
  if (high) final(X, '1b', 235 * MIN);
  // track b approved again by track a's reviewer: one reviewer where two are needed
  if (reapprove) final(X, '2b', 215 * MIN, { reviewer: 'r-1' });
  if (badProof) final(X, '2', 215 * MIN, { extra: '- Test proof: nonsense\n' });
  // a second pass approving with a Minor to fix now (no disposition yet)
  const rec2 = `docs/devteam/project/tickets/${X}/reviews/final-2.md`;
  if (minor) final(X, '2', 215 * MIN, { finding: '| F1 | Minor | x | |\n' });
  const disposed = minor ? g(['show', `refs/heads/ticket/${X}:${rec2}`], old).replace('| F1 | Minor | x | |', '| F1 | Minor | x | fixed |') + '\n' : null;
  ticket(D, { depends_on: [X] });
  // an Important finding left with no disposition, at the head the finals approved
  if (broken) final(X, '2', 210 * MIN, { finding: '| F1 | Important | x | |\n' });
  if (rule) tell(X, 'ruling', 3 * H);
  // a fix made before the ruling and amended after it: authored before, committed after
  if (fixAuthor) { on(X); write(path.join(W, `${X}/a.txt`), 'two\n'); g(['add', '-A'], W); execFileSync('git', ['commit', '-qm', 'fix'], { cwd: W, env: { ...process.env, GIT_AUTHOR_DATE: new Date(Date.now() - fixAuthor).toISOString(), GIT_COMMITTER_DATE: new Date(Date.now() - fix).toISOString() } }); put(X); }
  else if (minor === 'with') work(X, { [`${X}/a.txt`]: 'two\n', [rec2]: disposed }, fix);
  else if (fix) work(X, { [`${X}/a.txt`]: 'two\n' }, fix);
  // the Minor disposed after the fix (dispose writes its Disposition cell), or a test proof committed after it
  if (minor === 'after') work(X, { [rec2]: disposed }, 169 * MIN);
  if (minor === 'verification') work(X, { [`docs/devteam/project/tickets/${X}/verification.md`]: '| Done-when | Command | Result |\n|---|---|---|\n| it works | t | pass |\n' }, 169 * MIN);
  if (minor === 'proof') work(X, { [`docs/devteam/project/tickets/${X}/reviews/proofs/20261209T080000000Z-0123456789ab.json`]: '{}\n' }, 169 * MIN);
  // final-1.md edited after the fix: a row with no disposition, or a malformed proof line
  const rec1 = `docs/devteam/project/tickets/${X}/reviews/final-1.md`;
  if (editAfter) { on(X); const text = cliRead(fs.readFileSync, fs, path.join(W, rec1), 'utf8'); commit({ [rec1]: editAfter === 'finding' ? text.replace('|---|---|---|---|\n', '|---|---|---|---|\n| F1 | Important | x | |\n') : text.replace(/(- Reviewer: .*\n)/, '$1- Test proof: nonsense\n') }, 168 * MIN); put(X); }
  if (ruleAgain) tell(X, 'ruling', 167 * MIN);
  // the ruling copied under the spec's Rulings (worker.md §7), before or after the answer; or the spec changed elsewhere
  const spec = `docs/devteam/project/tickets/${X}/spec.md`;
  if (specEdit) { on(X); commit({ [spec]: specEdit === 'other' ? SPEC.replace('- it works', '- it works, and more') : `${SPEC}- fix the Minor now\n` }, specEdit === 'late' ? 100 * MIN : 168 * MIN); put(X); }
  // rebased: its review record carried over, the head it names no longer on the branch
  const rec = `docs/devteam/project/tickets/${X}/reviews/final-1.md`;
  if (rebase) { const text = g(['show', `refs/heads/ticket/${X}:${rec}`], old); g(['checkout', '-q', '--detach', MAIN0], W); commit({ [`${X}/a.txt`]: 'rebased\n', [rec]: `${text}\n` }, 168 * MIN); put(X); }
  const m = message(X, { kind: 'info' }, 165 * MIN);
  if (answer) message(by, { kind: answer, to: X, ticket: X, re: m }, 160 * MIN);
  if (late) work(X, { [`${X}/a.txt`]: 'three\n' }, late);
  const ms = movesNow();
  return { x: move(X, ms), d: move(D, ms) };
};

// Every test here blocks (spawnSync), so node --test would print no result until the file ends, and run.mjs's
// timeout could name no test. One turn of the event loop before each lets the results so far out.
beforeEach(() => new Promise((r) => { setImmediate(r); }));

export { MIN, F, old, ok, g, SUP, sup, first, gd, stamp, origin, G, RUN, LOG, base, sv, MAIN0, W, seq, add, phase, message, ask, tell, on, put, commit, work, final, main, ticket, SPEC, world, movesNow, move, metrics, KINDS, said, statusOf, SEVEN, inLine, fixWorld, H };
