// ticket done-elsewhere, the readers PR #1084's finals found untested or wrong (review a F1-F3, review
// b F1-F5): every "is it done" reader counts a ticket closed done elsewhere as landed, and only while
// its commit is on main; the held ticket's move names the command; the hold wording is narrow; the
// --pr evidence is exact and on main's first-parent line; a reopen puts back the hold the close ended;
// the dashboard marks it. Each assertion here is one a mutant of its reader turned red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import module from 'node:module';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { fleetFixture, hasTmux, json, line, sessionOf } from './lib/kit.mjs';
import { lander, mergeAct } from './lib/done-elsewhere.mjs';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { cliRead } from './lib/cli-source.mjs';
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000;
const here = path.dirname(fileURLToPath(import.meta.url));
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

test('done-elsewhere: every "is it done" reader counts it landed while its commit is on main', () => {
  const F = fleetFixture('done-elsewhere-more');
  const { old } = F;
  const land = lander(F);
  const sup = (args) => F.ok(old, args, SUP);
  const fails = (args, role = SUP) => { const r = F.run(old, args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  const ticket = (id, extra = {}) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], notes: 'upkeep', ...extra })]);
  const logDir = path.join(old, 'docs/devteam/run/log');
  // a line by a worker, agoMs ago, in its own file, as the kit would have written it
  const by = (id, o, agoMs) => { const d = new Date(Date.now() - agoMs); fs.appendFileSync(path.join(logDir, `${id}.jsonl`), line({ op: 'new', ...o, id: `${o.type === 'message' ? 'm' : 'h'}-${stamp(d)}-${id}`, at: d.toISOString(), by: id })); };
  const commit = (subject, file) => {
    fs.mkdirSync(path.dirname(path.join(old, file)), { recursive: true });
    fs.writeFileSync(path.join(old, file), `${subject}\n`);
    F.g(['add', '-A'], old);
    F.g(['commit', '-qm', subject], old);
    return F.g(['rev-parse', 'HEAD'], old);
  };
  const push = () => F.g(['push', '-q', 'origin', 'main'], old);
  const until = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const findings = () => json(sup(['metrics', '--json'])).findings;
  const readyIds = () => json(sup(['ready', '--json'])).ready.map((r) => r.id);
  const moves = () => json(sup(['moves', '--json'])).moves;
  const t = (id) => json(sup(['ticket', 'show', id]));
  try {
    ticket('ch-01-base');
    ticket('ch-02-next', { depends_on: ['ch-01-base'] });
    ticket('ch-03-after', { depends_on: ['ch-02-next'] });
    ticket('ch-04-wait', { depends_on: ['ch-01-base'] });
    // ch-01-base's worker parked two hours ago, its message to the supervisor unanswered for one; ch-04-wait's
    // worker blocked on its dependency three hours ago
    by('ch-01-base', { type: 'phase', from: 'build', to: 'parked', note: 'parked' }, 2 * HOUR);
    by('ch-01-base', { type: 'message', to: 'supervisor', kind: 'blocked', text: 'is this already in main?' }, HOUR);
    by('ch-04-wait', { type: 'phase', from: null, to: 'blocked', note: 'waits on ch-01-base' }, 3 * HOUR);

    // the hold wording: narrow, read against the box's real holds (b F5)
    const nudged = (id, reason) => F.run(old, ['ticket', 'hold', id, '--for', 'external:x', '--until', until, '--reason', reason], SUP);
    ticket('ch-10-words');
    for (const reason of ['already done per 05 rules: check the drain logs', 'Nothing to build: the API the ticket needs does not exist']) {
      const r = nudged('ch-10-words', reason);
      assert.equal(r.status, 0, r.err);
      assert.doesNotMatch(r.err, /done-elsewhere/, `not a done-elsewhere hold: ${reason}`);
    }
    for (const reason of ['done by operator PR #995 (ed2b46c3)', 'closed, no code: already shipped on main by #382', 'the work is done elsewhere; nothing left to build']) {
      const r = nudged('ch-10-words', reason);
      assert.equal(r.status, 0, r.err);
      assert.match(r.err, /close it instead: ticket done-elsewhere ch-10-words/, `a done-elsewhere hold: ${reason}`);
    }
    // ch-10-words stays held (as done elsewhere, with nothing behind it: no finding)

    sup(['ticket', 'hold', 'ch-01-base', '--for', 'external:operator PR', '--until', until, '--reason', 'done by operator PR #79']);
    const heldWas = t('ch-01-base');
    // its own move names the close, and so does the line of each ticket behind it (b F2)
    const ms = moves();
    const own = ms.find((m) => m.subject === 'ticket:ch-01-base');
    assert.equal(own.move, 'held');
    assert.match(own.words, /^Held as done elsewhere: done by operator PR #79\. Close it with its evidence/);
    assert.equal(own.command, 'ticket done-elsewhere ch-01-base --commit <sha> | --pr <n> --reason "…"');
    for (const id of ['ch-02-next', 'ch-03-after', 'ch-04-wait']) {
      const m = ms.find((x) => x.subject === `ticket:${id}`);
      assert.match(m.words, /^Waiting behind ch-01-base \(held as done elsewhere: /, `${id}: ${m.words}`);
      assert.equal(m.command, own.command, `${id}'s line names the close`);
    }
    // the finding counts every ticket behind it, not only the direct ones
    const hf = findings().find((f) => f.kind === 'held-done-elsewhere');
    assert.match(hf.detail, /2 open tickets wait on it for good: ch-02-next, ch-04-wait \(3 in all behind it\)$/);
    // a plain hold's move stays a release
    ticket('ch-11-plain');
    sup(['ticket', 'hold', 'ch-11-plain', '--for', 'external:pricing', '--until', until, '--reason', 'waits on the pricing answer']);
    assert.equal(moves().find((m) => m.subject === 'ticket:ch-11-plain').command, 'ticket release ch-11-plain --reason "…"');
    // before the close: its parked worker is a live session, its message is open, the blocked worker waits on it
    assert.ok(findings().some((f) => f.kind === 'unanswered-message'), 'its message waits on a reply');
    assert.match(sup(['status']), /ch-04-wait  \[blocked, \d+m WAITING ON ch-01-base TO MERGE\]/);

    // the evidence for --pr: only an exact "(#n)" or "Merge pull request #n " on main's first-parent line (b F4, a F3)
    commit('Unrelated work (#770)', 'misc/a.txt');
    commit('fix #77 in the docs', 'misc/b.txt');
    commit('Merge pull request #770 from org/other', 'misc/c.txt');
    push();
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '77', '--reason', 'x']), /no commit on home's \S+ landed PR #77/, 'a near miss is no evidence');
    // a squash title only reachable through a merge's second parent is not on main's line
    F.g(['checkout', '-qb', 'side'], old);
    commit('Side work (#78)', 'misc/side.txt');
    F.g(['checkout', '-q', 'main'], old);
    F.g(['merge', '-q', '--no-ff', '-m', 'Merge branch side', 'side'], old);
    // a GitHub merge commit of a chore merge landed, with the ticket's work on its second parent
    F.g(['checkout', '-qb', 'chore-feat'], old);
    const feat = commit('The base, built in the operator PR', 'ch/ch-01-base/work.txt');
    F.g(['checkout', '-q', 'main'], old);
    F.g(['merge', '-q', '--no-ff', '-m', 'Merge pull request #79 from org/chore-feat', 'chore-feat'], old);
    const merge79 = F.g(['rev-parse', 'HEAD'], old);
    mergeAct(old, 'chore-feat', feat);
    push();
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '78', '--reason', 'x']), /landed PR #78/, 'a second parent\'s title is not main\'s');

    // a dependent gate before: ch-02-next's check-pr waits on it
    F.g(['checkout', '-qb', 'ticket/ch-02-next'], old);
    const head2 = commit('ch-02-next: build', 'ch/ch-02-next/next.txt');
    F.g(['checkout', '-q', 'main'], old);

    // ch-02-next waits on its own (plain) hold from here, so nothing is ready and fleet-idle speaks
    sup(['ticket', 'hold', 'ch-02-next', '--for', 'external:copy', '--until', until, '--reason', 'waits on the copy answer']);
    const closed = F.run(old, ['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '79', '--reason', 'the operator PR built it'], SUP);
    assert.equal(closed.status, 0, closed.err);
    assert.doesNotMatch(closed.err, /changed none of its touches/, 'its merge changed its touches');
    assert.equal(t('ch-01-base').done_elsewhere.commit, merge79, 'a merge commit is the evidence');

    // after the close
    const fs1 = findings();
    // a parked worker on a closed ticket is no live session: nothing to resume (a F2)
    assert.equal(fs1.find((f) => f.kind === 'parked-under-run' && f.subject === 'ch-01-base'), undefined, 'no resume owed on a closed ticket');
    // its message is settled by the close, as by a merge
    assert.equal(fs1.find((f) => f.kind === 'unanswered-message'), undefined, 'settled by the close');
    // fleet-idle's counts leave it out: ch-02-next, ch-10-words and ch-11-plain held, ch-03-after planned (b F4 M10)
    const idle = fs1.find((f) => f.kind === 'fleet-idle');
    assert.ok(idle, JSON.stringify(fs1.map((f) => f.kind)));
    assert.match(idle.detail, /; 0 tickets ready, 3 held, 1 planned \(1 can plan ahead\)$/);
    // status's blocked worker waits on the supervisor now, not on it (b F4 M11)
    const st = sup(['status']);
    assert.match(st, /ch-04-wait  \[blocked, \d+m WAITING ON SUPERVISOR\]/);
    assert.doesNotMatch(st, /WAITING ON ch-01-base/);
    // the pool's ready count counts it landed (b F1 M5): ch-02-next released, and its dependency landed
    sup(['ticket', 'release', 'ch-02-next']);
    sup(['metrics']);
    const pool = JSON.parse(cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/run/cache/pool.json'), 'utf8'));
    assert.equal(pool.ready, 1, `ch-02-next alone is ready: ${JSON.stringify(pool.ready)}`);
    assert.deepEqual(readyIds(), ['ch-02-next']);
    // the dashboard's progress row carries the record, for the Board's pill and the ticket page (b F3)
    const prow = json(sup(['dashboard-data'])).progress.tickets.find((x) => x.id === 'ch-01-base');
    assert.equal(prow.stage, 'merged');
    assert.equal(prow.done_elsewhere?.commit, merge79);
    assert.equal(json(sup(['dashboard-data'])).progress.tickets.find((x) => x.id === 'ch-04-wait').done_elsewhere, undefined);
    // hello's pulse counts it done
    const pulse = json(sup(['hello', '--json'])).pulse;
    assert.equal(pulse.done_tickets, 1, JSON.stringify(pulse));
    // validate: a live ticket whose touches overlap the closed one's, with no edge between them (b F1 M8)
    ticket('ch-05-overlap', { touches: ['ch/ch-01-base/**'] });
    sup(['validate']);
    // a hold may wait on a ticket that depends on it once that one is closed (b F1 M6)
    ticket('ch-06-root');
    ticket('ch-07-on-root', { depends_on: ['ch-06-root'] });
    const c7 = land('e-07 work landed by a chore', 'ch/ch-07-on-root/w.txt');
    // --decision cites the close (citeTargets)
    const d = sup(['decide', '--class', 'replan-within-feature', '--refs', 'ch-07-on-root', '--', 'e-07 landed by hand']).split('\n')[0].trim();
    // its commit changed its touches: no warning
    const c7r = F.run(old, ['ticket', 'done-elsewhere', 'ch-07-on-root', '--commit', c7, '--reason', 'landed by hand', '--decision', d], SUP);
    assert.equal(c7r.status, 0, c7r.err);
    assert.doesNotMatch(c7r.err, /changed none of its touches/);
    assert.ok(json(sup(['log', '--type', 'act', '--json'])).some((a) => a.decision === d && (a.refs ?? []).includes('ch-07-on-root')), 'the act carries the decision');
    sup(['ticket', 'hold', 'ch-06-root', '--for', 'ch-07-on-root', '--reason', 'after the hand landing is read']);
    sup(['ticket', 'release', 'ch-06-root']);
    // a closed ticket with no worker and no dependency is no ready ticket to the pool either (its own
    // landing, b F1 M5)
    ticket('ch-12-solo');
    const c12 = land('ch-12 work landed by a chore', 'ch/ch-12-solo/w.txt');
    sup(['ticket', 'done-elsewhere', 'ch-12-solo', '--commit', c12, '--reason', 'landed by hand']);
    sup(['metrics']);
    assert.deepEqual(readyIds().sort(), ['ch-02-next', 'ch-05-overlap', 'ch-06-root']);
    assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/run/cache/pool.json'), 'utf8')).ready, 3, 'ch-12-solo is landed, not ready');

    // the dependent's gate counts it landed
    assert.doesNotMatch(F.run(old, ['check-pr', '--head-ref', 'ticket/ch-02-next', '--sha', head2], SUP).out, /depends on ch-01-base/);

    // reopened: the hold the close ended comes back as it was (a minor)
    const re = F.run(old, ['ticket', 'set', 'ch-01-base', '--json', '{"done_elsewhere": null}'], SUP);
    assert.equal(re.status, 0, re.err);
    assert.match(re.err, /reopened, and held again as it was before it was closed/);
    const back = t('ch-01-base');
    assert.equal(back.held, heldWas.held);
    assert.deepEqual(back.held_for, heldWas.held_for);
    assert.equal(back.held_until, heldWas.held_until);
    assert.ok(!readyIds().includes('ch-01-base'), 'held again, so not started by auto-start');
    // closed again
    sup(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '79', '--reason', 'the operator PR built it']);

    // ch-02-next lands after it: no merged-out-of-order, since ch-01-base landed first (a F1)
    F.g(['merge', '-q', '--no-ff', '-m', 'Merge branch ticket/ch-02-next', 'ticket/ch-02-next'], old);
    F.g(['commit', '-q', '--allow-empty', '-m', 'ch-02-next: build it'], old);
    push();
    const fs2 = findings();
    assert.equal(fs2.find((f) => f.kind === 'merged-out-of-order'), undefined, JSON.stringify(fs2.filter((f) => f.kind === 'merged-out-of-order')));

    // evidence re-read: a commit that leaves main (a rewritten main) opens the ticket again (a minor)
    ticket('ch-08-gone');
    ticket('ch-09-on-gone', { depends_on: ['ch-08-gone'] });
    const g8 = land('e-08 work, landed and later rewritten away', 'ch/ch-08-gone/w.txt');
    // a commit that changed none of its touches is closed with a warning
    const off = land('a commit elsewhere', 'misc/elsewhere.txt');
    const warned = F.run(old, ['ticket', 'done-elsewhere', 'ch-09-on-gone', '--commit', off, '--reason', 'x'], SUP);
    assert.equal(warned.status, 0, warned.err);
    assert.match(warned.err, /ch-09-on-gone: \w{12} changed none of its touches \(ch\/ch-09-on-gone\/\*\*\): check it is the commit that did its work/);
    sup(['ticket', 'set', 'ch-09-on-gone', '--json', '{"done_elsewhere": null}']);
    sup(['ticket', 'done-elsewhere', 'ch-08-gone', '--commit', g8, '--reason', 'pushed by hand']);
    F.g(['checkout', '-qb', 'ticket/ch-09-on-gone'], old);
    const head9 = commit('ch-09-on-gone: build', 'ch/ch-09-on-gone/w.txt');
    F.g(['checkout', '-q', 'main'], old);
    assert.ok(readyIds().includes('ch-09-on-gone'));
    assert.doesNotMatch(F.run(old, ['check-pr', '--head-ref', 'ticket/ch-09-on-gone', '--sha', head9], SUP).out, /depends on ch-08-gone/);
    F.g(['reset', '-q', '--hard', `${g8}^`], old);
    F.g(['push', '-q', '--force', 'origin', 'main'], old);
    assert.ok(!readyIds().includes('ch-09-on-gone'), 'its dependency reads as open again');
    assert.ok(readyIds().includes('ch-08-gone'), 'and it is open work again');
    const gone = findings().find((f) => f.kind === 'done-elsewhere-gone');
    assert.equal(gone?.subject, 'ch-08-gone');
    assert.match(gone.detail, new RegExp(`^closed as done elsewhere at ${g8.slice(0, 12)}, which is no longer on home's main`));
    assert.match(F.run(old, ['check-pr', '--head-ref', 'ticket/ch-09-on-gone', '--sha', head9], SUP).out, /depends on ch-08-gone, which is not merged yet/, 'the gate reads main again');
    // closed again at the commit that has its work now
    const g8b = land('e-08 work again', 'ch/ch-08-gone/w.txt');
    sup(['ticket', 'done-elsewhere', 'ch-08-gone', '--commit', g8b, '--reason', 'pushed again']);
    assert.ok(readyIds().includes('ch-09-on-gone'));
  } finally { F.done(); }
});

test('done-elsewhere: a goal whose last ticket closed done elsewhere is all landed, and its story completes in the notes', () => {
  const P = project('de-goal');
  const { F, sup } = P;
  const { old, g } = F;
  const G = P.ready('Done elsewhere');
  P.feature('fde', G);
  const tk = (id) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'fde', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: ['FDE-S1'], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })]);
  tk('g-01-merged');
  tk('g-02-elsewhere');
  g(['tag', 'v0.0.1'], old);
  P.merge('g-01-merged');
  assert.notEqual(goalMove(P, G).move, 'ask-goal-met', 'one of its tickets is still open');
  const sha = lander(F)('g-02 work', 'g-02-elsewhere/work.txt');
  const before = Date.now();
  sup(['ticket', 'done-elsewhere', 'g-02-elsewhere', '--commit', sha, '--reason', 'landed by hand']);
  // all landed: the supervisor asks whether it is met, since the close (b F1 M7, H F2)
  const m = goalMove(P, G);
  assert.equal(m.move, 'ask-goal-met', JSON.stringify(m));
  assert.ok(Date.parse(m.since) >= before, JSON.stringify(m));
  // the release notes: its story is completed, the closed ticket not listed as landed (a minor)
  const notes = sup(['notes', 'v0.0.1', 'HEAD']);
  assert.match(notes, /## Stories completed\n\n- \*\*FDE-S1\*\* \(2\/2 tickets\): g-01-merged\n/, notes);
});

test('done-elsewhere: the Board and the ticket page mark it, and the port says the same', { skip: NO_STRIP }, () => {
  // the tree has no index.html: the port's ticketPills is the one run (views/board/cards.ts), its types taken off
  // (kit-1771)
  const port = (f) => cliRead(fs.readFileSync, fs, path.join(here, '..', 'apps', 'dashboard', 'src', f), 'utf8');
  const CARDS = port('views/board/cards.ts');
  const src = CARDS.slice(CARDS.indexOf('export function ticketPills(t: Loose, crit: Loose) {'));
  const fn = module.stripTypeScriptTypes(src.slice(0, src.indexOf('\n}\n') + 3)).replace(/^export /, '');
  const ctx = vm.createContext({ wordsState: { PHASE_WORDS: {} }, words: (x) => x });
  vm.runInContext(`${fn}\nthis.ticketPills = ticketPills;`, ctx);
  const de = { commit: 'a'.repeat(40), pr: 79, why: 'the operator PR built it', landed_at: '2026-12-08T00:00:00.000Z' };
  // the array made in the vm's realm, read as plain data
  const pills = JSON.parse(JSON.stringify(ctx.ticketPills({ id: 'x', stage: 'merged', done_elsewhere: de, component: 'ch' }, null)));
  assert.deepEqual(pills[0].slice(0, 2), ['done elsewhere', 'medium']);
  assert.match(pills[0][2], /^Closed by the supervisor as done elsewhere, at a{12} \(#79\): the operator PR built it\. It merged nothing: its close skipped merge's gates and reviews\.$/);
  assert.ok(!ctx.ticketPills({ id: 'y', stage: 'merged', component: 'ch' }, null).some((p) => p[0] === 'done elsewhere'), 'a merged ticket has no such pill');
  // the apps port's ticket peek and Progress say it the same way
  const pill = "if (t.done_elsewhere) ps.push(['done elsewhere', 'medium',";
  assert.ok(port('views/board/cards.ts').includes(pill));
  const status = "${pt?.done_elsewhere ? '<span class=\"badge medium\">done elsewhere</span> closed by the supervisor";
  assert.ok(port('views/peek-kinds/tickets.ts').includes(status));
  const feat = 'done elsewhere</span>` : \'\'; };';
  assert.ok(port('views/board/progress.ts').includes(feat));
});

// The rest of what reads "done": an incident's fix ticket closed done elsewhere has its fix on main, and a
// closed ticket's worktree left behind is named as orphaned, as a merged one's is.
test('done-elsewhere: an incident\'s fix closed so is merged; its worktree left behind is orphaned', { skip: !hasTmux && 'needs tmux' }, () => {
  const F = fleetFixture('done-elsewhere-rest');
  const { old, g } = F;
  const sup = (args) => F.ok(old, args, SUP);
  const logDir = path.join(old, 'docs/devteam/run/log');
  const hand = (o, agoMs, by = 'supervisor') => {
    const d = new Date(Date.now() - agoMs);
    const id = `${{ problem: 'p', decision: 'd', knowledge: 'k' }[o.type]}-${stamp(d)}-${by}`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `${by}-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
  const tmux = (args) => spawnSync('tmux', args, { env: F.env({}), encoding: 'utf8' });
  try {
    // an incident, its fix decided, and the fix ticket
    const id = 'ch-30-fix';
    const p = hand({ type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, 3 * HOUR);
    const rule = hand({ type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, 2.5 * HOUR, 'owner');
    hand({ type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix the payment timeout', authority: 'standing-rule', approved_by: rule, refs: [p, id] }, 2 * HOUR);
    fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'ticket', id, title: 'payment timeout', feature: 'chores', component: 'ch', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['no timeouts'], at: new Date(Date.now() - 2 * HOUR + 1000).toISOString(), by: 'supervisor' }));
    const stage = () => json(sup(['peek', 'problem', p, '--json'])).incident.stage;
    assert.equal(stage(), 'fixing');
    // its worktree, and the fix landed on main by a chore
    const wt = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], old);
    lander(F)('Fix the payment timeout (#41)', `ch/${id}/fix.txt`);
    sup(['ticket', 'done-elsewhere', id, '--pr', '41', '--reason', 'the hotfix PR fixed it']);
    assert.equal(stage(), 'merged', 'its fix is on main');
    // the worktree, a day untouched, no window for it (the session is up with another): orphaned
    assert.equal(tmux(['new-session', '-d', '-s', sessionOf(old, 'done-elsewhere-rest'), '-n', 'other', 'sleep 600']).status, 0);
    const admin = g(['rev-parse', '--path-format=absolute', '--git-dir'], wt);
    const t = new Date(Date.now() - 2 * 86400000);
    for (const x of [wt, path.join(wt, '.git'), ...['index', 'HEAD', 'logs/HEAD'].map((f) => path.join(admin, f))]) if (fs.existsSync(x)) fs.utimesSync(x, t, t);
    const f = json(sup(['metrics', '--json'])).findings.find((x) => x.kind === 'worktree-orphaned' && x.subject === id);
    assert.ok(f, 'a closed ticket\'s worktree left behind');
    assert.match(f.detail, /: its ticket is done elsewhere \([0-9a-f]{12}\), no window, untouched for 4\d(\.\d)?h/);
    assert.match(f.suggestion, new RegExp(`worker ${id} --remove --force`));
  } finally { tmux(['kill-server']); F.done(); }
});
