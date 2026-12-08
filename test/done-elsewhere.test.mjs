// A ticket whose work landed another way (another ticket's PR, an operator's PR) is closed with its
// evidence, `ticket done-elsewhere <id> --commit <sha> | --pr <n> --reason "…"`, and its dependents
// count it landed. A hold never ends in a merge, so a ticket held as done elsewhere left everything
// behind it waiting for good (a fleet went idle: 0 ready of 128 open behind two such tickets); the
// held-done-elsewhere finding names it while open tickets depend on it, with the command as its move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

test('done-elsewhere: evidence checked, dependents freed, status merged at that commit, the held finding and its move', () => {
  const F = fleetFixture('done-elsewhere');
  const { old } = F;
  const sup = (args) => F.ok(old, args, SUP);
  const fails = (args, role = SUP) => { const r = F.run(old, args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  const ticket = (id, extra = {}) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], notes: 'upkeep', ...extra })]);
  const commit = (subject, file) => {
    fs.mkdirSync(path.join(old, 'ch'), { recursive: true });
    fs.writeFileSync(path.join(old, 'ch', file), `${subject}\n`);
    F.g(['add', '-A', 'ch'], old);
    F.g(['commit', '-qm', subject], old);
    return F.g(['rev-parse', 'HEAD'], old);
  };
  const until = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const finding = () => json(sup(['metrics', '--json'])).findings.find((f) => f.kind === 'held-done-elsewhere');
  const readyIds = () => json(sup(['ready', '--json'])).ready.map((r) => r.id);
  const row = (id) => json(sup(['status', '--json'])).tickets.find((r) => r.id === id);
  const t = (id) => json(sup(['ticket', 'show', id]));
  try {
    ticket('ch-01-base');
    ticket('ch-02-next', { depends_on: ['ch-01-base'] });
    ticket('ch-03-after', { depends_on: ['ch-02-next', 'ch-01-base'] });
    ticket('ch-04-lone');
    ticket('ch-05-solo');
    ticket('ch-06-busy');
    ticket('ch-07-behind', { depends_on: ['ch-04-lone'] });

    // held as done elsewhere: the hold says so, and ticket hold points at the command
    const held = F.run(old, ['ticket', 'hold', 'ch-01-base', '--for', 'external:the operator PR', '--until', until, '--reason', 'done elsewhere: the operator PR built it', '--whole', 'nothing left to build'], SUP);
    assert.equal(held.status, 0, held.err);
    assert.match(held.err, /if its work is done, close it instead: ticket done-elsewhere ch-01-base --commit <sha> \| --pr <n>/);
    // a hold that says nothing of the kind is not nudged
    const plain = F.run(old, ['ticket', 'hold', 'ch-04-lone', '--for', 'external:pricing', '--until', until, '--reason', 'waits on the pricing answer'], SUP);
    assert.equal(plain.status, 0, plain.err);
    assert.doesNotMatch(plain.err, /done-elsewhere/);
    assert.ok(!readyIds().includes('ch-02-next'), 'behind a held dependency');
    const f = finding();
    assert.ok(f, 'a ticket held as done elsewhere with an open dependent is a finding');
    assert.equal(f.subject, 'ch-01-base');
    assert.equal(f.severity, 'high');
    assert.match(f.detail, /held as done elsewhere \("done elsewhere: the operator PR built it \(whole: nothing left to build\)"\), and 2 open tickets wait on it for good: ch-02-next, ch-03-after$/);
    assert.match(f.suggestion, /^close it with its evidence: ticket done-elsewhere ch-01-base --commit <sha> \| --pr <n> --reason/);
    assert.equal(json(sup(['metrics', '--json'])).findings.filter((x) => x.kind === 'held-done-elsewhere').length, 1, 'a plain hold with a dependent is no such finding');
    // held as done elsewhere with nothing behind it: nothing waits, so no finding
    sup(['ticket', 'hold', 'ch-05-solo', '--for', 'external:x', '--until', until, '--reason', 'already built by another PR']);
    assert.deepEqual(json(sup(['metrics', '--json'])).findings.filter((x) => x.kind === 'held-done-elsewhere').map((x) => x.subject), ['ch-01-base'], 'no open dependent, no finding');

    // the evidence: a PR squashed onto main, and a commit left off it
    const squash = commit('Build the base elsewhere (#77)', 'base.txt');
    F.g(['push', '-q', 'origin', 'main'], old);
    F.g(['checkout', '-qb', 'side'], old);
    const side = commit('Off main', 'side.txt');
    F.g(['checkout', '-q', 'main'], old);

    // refused: not the supervisor, no reason, no evidence or both, a PR or commit not on main, a hand-written record
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '77', '--reason', 'x'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-04-lone' }), /the supervisor does this/);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '77']), /usage: ticket done-elsewhere/);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--reason', 'x']), /name one piece of evidence/);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '77', '--commit', squash, '--reason', 'x']), /name one piece of evidence/);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '78', '--reason', 'x']), /no commit on home's \S+ landed PR #78/);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--commit', side, '--reason', 'x']), /is not on home's/);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--commit', 'deadbeef00', '--reason', 'x']), /deadbeef00 is no commit in home/);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--commit', 'main', '--reason', 'x']), /main is no commit in home/, 'a branch moves: the evidence is a sha');
    // a ticket with a worker in flight is ended first
    const logDir = path.join(old, 'docs/devteam/run/log');
    const d = new Date();
    fs.appendFileSync(path.join(logDir, 'ch-06-busy.jsonl'), `${JSON.stringify({ op: 'new', type: 'phase', from: null, to: 'building', note: 'building', id: `h-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-ch-06-busy`, at: d.toISOString(), by: 'ch-06-busy' })}\n`);
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-06-busy', '--pr', '77', '--reason', 'x']), /ch-06-busy has a worker in flight: end it first/);
    assert.match(fails(['ticket', 'set', 'ch-01-base', '--json', JSON.stringify({ done_elsewhere: { commit: side, pr: null, why: 'x', landed_at: new Date().toISOString() } })]), /closed as done elsewhere with its evidence checked: ticket done-elsewhere ch-01-base/);
    assert.equal(t('ch-01-base').done_elsewhere, undefined, 'nothing was written');

    // a dependent's merge gate waits on it while it is open
    F.g(['checkout', '-qb', 'ticket/ch-02-next'], old);
    const head = commit('ch-02-next: build', 'next.txt');
    F.g(['checkout', '-q', 'main'], old);
    assert.match(F.run(old, ['check-pr', '--head-ref', 'ticket/ch-02-next', '--sha', head], SUP).out, /depends on ch-01-base, which is not merged yet/);

    // closed by its PR: the squash commit is the evidence, the hold ends, the act is logged
    const said = sup(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '77', '--reason', 'the operator PR built it']);
    assert.match(said, new RegExp(`^closed ch-01-base as done elsewhere at ${squash.slice(0, 12)}; ch-02-next, ch-03-after no longer wait on it\\n`));
    // the evidence's subject and files, beside its touches, for the supervisor to read
    assert.match(said, new RegExp(`\\nevidence: ${squash.slice(0, 12)} "Build the base elsewhere \\(#77\\)" changed ch/base\\.txt; ch-01-base touches ch/ch-01-base/\\*\\*$`));
    const de = t('ch-01-base').done_elsewhere;
    assert.equal(de.commit, squash);
    assert.equal(de.pr, 77);
    assert.equal(de.why, 'the operator PR built it');
    assert.equal(de.landed_at, new Date(F.g(['show', '-s', '--format=%cI', squash], old)).toISOString());
    assert.equal(t('ch-01-base').held, null, 'its hold ended with it');
    assert.ok(json(sup(['log', '--type', 'act', '--json'])).some((a) => a.class === 'replan-within-feature' && (a.refs ?? []).includes('ch-01-base') && a.what === `closed ticket ch-01-base as done elsewhere at ${squash.slice(0, 12)} (PR #77): the operator PR built it`));

    // its dependent is ready; the one behind that still waits on it
    assert.ok(readyIds().includes('ch-02-next'), 'the dependent counts it landed');
    assert.ok(!readyIds().includes('ch-01-base'), 'it is no ticket to start');
    assert.ok(!readyIds().includes('ch-03-after'));
    assert.match(json(sup(['metrics', '--json'])).findings.find((x) => x.kind === 'idle-capacity')?.suggestion ?? '', /ch-02-next/, 'idle-capacity counts it ready');
    const p = json(sup(['dashboard-data'])).progress.tickets.find((x) => x.id === 'ch-01-base');
    assert.equal(p.stage, 'merged', 'the dashboard shows it done');
    assert.equal(p.merged_at, de.landed_at, 'landed when its evidence did');
    assert.equal(finding(), undefined, 'closed: no finding');
    const r = row('ch-01-base');
    assert.equal(r.stage, 'merged', 'status shows it done');
    assert.equal(r.merge_sha, squash);
    assert.equal(r.held, null);
    const closedAt = t('ch-01-base').updates.filter((u) => u.done_elsewhere).at(-1).at;
    assert.deepEqual(r.done_elsewhere, { ...de, closed_at: closedAt }, 'its record, and when it was closed');
    assert.equal(row('ch-02-next').deps_merged, true);
    assert.equal(row('ch-02-next').stage, 'ready');
    assert.match(sup(['status']), new RegExp(`merged\\s+ch-01-base  \\[done elsewhere: ${squash.slice(0, 12)} \\(#77\\): the operator PR built it\\]`));
    // out of the open graph: the critical path no longer runs through it
    const shape = json(sup(['graph', '--shape', '--json']));
    assert.ok(!JSON.stringify(shape.critical_path).includes('ch-01-base'), JSON.stringify(shape.critical_path));
    const moves = json(sup(['moves', '--json'])).moves;
    assert.equal(moves.find((m) => m.subject === 'ticket:ch-01-base'), undefined, 'no move left on it');
    const after = moves.find((m) => m.subject === 'ticket:ch-03-after');
    assert.equal(after.chain.ahead, 1, `its line waits on ch-02-next alone: ${JSON.stringify(after)}`);
    assert.match(after.words, /^Waiting in line: 1 ticket ahead, root ch-02-next/);
    // the merge gate of a dependent counts it landed too
    assert.doesNotMatch(F.run(old, ['check-pr', '--head-ref', 'ticket/ch-02-next', '--sha', head], SUP).out, /depends on ch-01-base/);
    assert.match(F.run(old, ['check-pr', '--head-ref', 'ticket/ch-02-next', '--sha', head], SUP).out, /fail:/, 'check-pr still judges the rest');

    // closed once; never held again; validate is content
    assert.match(fails(['ticket', 'done-elsewhere', 'ch-01-base', '--pr', '77', '--reason', 'x']), /already done elsewhere/);
    assert.match(fails(['ticket', 'hold', 'ch-01-base', '--for', 'external:x', '--until', until, '--reason', 'x']), /is done elsewhere .*nothing to hold/);
    assert.match(fails(['ticket', 'set', 'ch-01-base', '--json', JSON.stringify({ held: 'x', held_for: ['external:x'], held_until: until })]), /is done elsewhere: nothing to hold/);
    sup(['validate']);

    sup(['ticket', 'release', 'ch-04-lone']);

    // reopened: its dependent waits on it again
    sup(['ticket', 'set', 'ch-01-base', '--json', '{"done_elsewhere": null}']);
    assert.ok(!readyIds().includes('ch-02-next'), 'reopened, it is open work again');
    assert.equal(row('ch-01-base').stage, 'ready');

    // closed by a commit named in short: its date is when it landed
    const direct = commit('Base work landed by hand', 'base2.txt');
    F.g(['push', '-q', 'origin', 'main'], old);
    sup(['ticket', 'done-elsewhere', 'ch-01-base', '--commit', direct.slice(0, 10), '--reason', 'landed by hand']);
    assert.equal(t('ch-01-base').done_elsewhere.commit, direct);
    assert.equal(t('ch-01-base').done_elsewhere.pr, null);
    assert.ok(readyIds().includes('ch-02-next'));
    // a hold waiting on a ticket that was closed done elsewhere: its cause resolved
    sup(['ticket', 'hold', 'ch-04-lone', '--for', 'ch-01-base', '--reason', 'after the base']);
    const m = json(sup(['moves', '--json'])).moves.find((x) => x.subject === 'ticket:ch-04-lone');
    assert.notEqual(m.move, 'held', `its cause ended, so the hold is owed a release: ${JSON.stringify(m)}`);
    assert.match(m.command ?? '', /^ticket release ch-04-lone/);
  } finally { F.done(); }
});
