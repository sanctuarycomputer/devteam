// Building on work that waits only on the owner's check (the owner, 2026-12-03, in the operator's
// terminal: "yes you can should start building off of work that hasnt passed my check yet"). A ticket
// whose one unmerged dependency is finished (its worker at awaiting-word, its final review APPROVE at
// its head) and waits for nothing but an open owner question starts on that dependency's head:
// ready shows it as stacked, status marks it, it can't merge before its base, and a base that moves,
// is sent back, is declined or lands flags it. Run with TMUX unset unless tmux is here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, hasTmux, write, review } from './lib/kit.mjs';

const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A fleet with a base ticket, a dependent that can stack on it, and three that never can: two
// unmerged dependencies, a dependency on the stacked one (depth 2), and a base in another state.
function fleet(name) {
  const F = threadsFixture(name);
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  // each hand line at the time it is written, as the worker would (an owner's answer before it is earlier)
  const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  const phase = (id, from, to) => { pause(); const now = new Date(); pause(); return F.hand(id, { id: `h-${stamp(now)}-${id}`, type: 'phase', from, to }, Date.now() - now.getTime(), `${id}.jsonl`); };
  F.sup(['feature', 'add', 'stk', '--json', JSON.stringify({ title: 'Stacks', goals: [F.goal], stories: [{ id: 'SK-S1', text: 'build on what waits on the owner', release: 'v1.0.0' }] })]);
  const add = (id, touches, depends_on = []) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on, touches, done_when: ['its test passes in CI'] })]);
  add('b-01-base', ['web/a/**']);
  add('s-02-stacked', ['web/a/y.js', 'web/s/**'], ['b-01-base']);
  add('c-03-other', ['lib/c/**']);
  add('x-04-two', ['web/x/**'], ['b-01-base', 'c-03-other']);
  add('d-05-deep', ['web/d/**'], ['s-02-stacked']);
  // a base that is finished and waits on the owner, but stands on an unmerged ticket itself
  add('g-06-mid', ['web/g/**'], ['c-03-other']);
  add('h-07-top', ['web/h/**'], ['g-06-mid']);
  // a ticket branch, its records and a final review at its head, pushed; returns its worktree and head
  const wts = {};
  const branch = (id, from, files, verdict = 'APPROVE') => {
    const w = path.join(F.base, `wt-${id}`);
    F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, from], F.old);
    wts[id] = w;
    const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(tdir, 'verification.md'), VERIF);
    for (const [f, text] of Object.entries(files)) write(path.join(w, f), text);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
    return finalReview(id, verdict);
  };
  const finalReview = (id, verdict = 'APPROVE', pass = 1) => {
    const w = wts[id];
    const head = F.g(['rev-parse', 'HEAD'], w);
    const text = verdict === 'APPROVE' ? review('reviewer-b', head) : `- Reviewer: reviewer-b\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| F1 | Important | r | w | broken | |\n\nVerdict: CHANGES ${head}\n`;
    write(path.join(w, `docs/devteam/project/tickets/${id}/reviews/final-${pass}.md`), text);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `review ${pass}`], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
    return F.g(['rev-parse', 'HEAD'], w);
  };
  const commit = (id, file, text) => { const w = wts[id]; write(path.join(w, file), text); F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: more`], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w); return F.g(['rev-parse', 'HEAD'], w); };
  const ready = () => JSON.parse(F.sup(['ready', '--json']));
  const row = (id) => ready().ready.find((x) => x.id === id) ?? null;
  const statusRow = (id) => JSON.parse(F.sup(['status', '--json'])).tickets.find((r) => r.id === id);
  const findings = (id) => JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.subject === id && /^stacked-base-/.test(f.kind)).map((f) => f.kind).sort();
  let asked = 0;
  const ASKS = ['Play a song with the screen locked on your phone: does the mini player keep going?', 'Try the fixed mini player on your phone once more, with the screen locked'];
  // a later round of the same check says why it is asked again, as the supervisor would
  const ask = (id) => { const n = asked++; return F.sup(['ask', '--kind', 'owner-action', '--ticket', id, '--stake', '2', '--urgency', '2', '--question', ASKS[n] ?? `Round ${n + 1} of the lock-screen check: play a song on your phone and lock it`, ...(n >= 2 ? ['--new-because', `the fix of round ${n} is in`] : [])]).split('\n')[0].trim(); };
  // the supervisor's launch act, as worker <id> writes it for a stacked start (no tmux needed)
  const madeStacked = (id, on, base) => { pause(); const now = new Date(); pause(); return F.hand('supervisor', { id: `a-${stamp(now)}-supervisor`, type: 'act', class: 'worker-slots', what: `made worker ${id} in s:${id}, stacked on ticket/${on}`, refs: [id], reversible: true, stacked_on: on, stack_base: base }, Date.now() - now.getTime(), `supervisor-${now.toISOString().slice(0, 7)}.jsonl`); };
  const approve = (id) => { F.sup(['act', '--class', 'approve-spec', '--refs', id, '--', 'ok']); F.sup(['act', '--class', 'approve-plan', '--refs', id, '--', 'ok']); write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`); };
  return { F, SUP, phase, branch, finalReview, commit, wts, ready, row, statusRow, findings, ask, madeStacked, approve };
}

test('a dependent stacks only on a finished dependency that waits on nothing but an open owner question', () => {
  const S = fleet('stack-ready');
  const { F } = S;
  try {
    const head = S.branch('b-01-base', 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase('b-01-base', null, 'starting'); S.phase('b-01-base', 'starting', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    assert.equal(S.row('s-02-stacked'), null, 'finished, but nothing of the owner holds it: it waits on the supervisor\'s merge, so no stack');
    const q = S.ask('b-01-base');
    const r = S.row('s-02-stacked');
    assert.ok(r, 'ready lists it once the base waits on the owner');
    assert.equal(r.mode, 'stacked');
    assert.equal(r.stacked_on, 'b-01-base');
    assert.equal(r.base, head, 'on the base\'s approved head');
    assert.deepEqual(r.owner_check, [q]);
    assert.equal(r.overlaps_active, undefined, 'its base\'s overlap never holds it: it starts on the base\'s files');
    assert.match(F.sup(['ready']), new RegExp(`stacked +s-02-stacked .*on ticket/b-01-base at ${head.slice(0, 8)}, which waits only on the owner: ${q}`));
    assert.equal(S.row('x-04-two'), null, 'two unmerged dependencies: never stacked (one base per worktree)');
    assert.equal(S.row('d-05-deep'), null, 'behind the stacked ticket: depth 1, never a stack on a stack');
    S.branch('g-06-mid', 'origin/main', { 'web/g/z.js': 'z\n' });
    S.phase('g-06-mid', null, 'starting'); S.phase('g-06-mid', 'starting', 'build'); S.phase('g-06-mid', 'build', 'awaiting-word');
    F.sup(['ask', '--kind', 'owner-action', '--ticket', 'g-06-mid', '--stake', '2', '--urgency', '2', '--question', 'Open the settings screen on your tablet: do the new toggles show?']);
    assert.equal(S.row('h-07-top'), null, 'a finished base waiting on the owner, itself on an unmerged ticket: past STACK_DEPTH 1');
    // idle capacity offers it, and its next move is a start
    const all = JSON.parse(F.sup(['metrics', '--json'])).findings;
    if (!all.some((f) => f.kind === 'memory-full')) assert.match(all.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject))?.suggestion ?? '', /s-02-stacked/);
    // a held base: an open question qualifies, anything else does not
    const hold = (...causes) => F.sup(['ticket', 'hold', 'b-01-base', '--reason', 'the owner checks it', '--for', ...causes, '--whole', 'the check is of the whole ticket']);
    hold(q);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked', 'held only for the owner\'s open question');
    hold(q, 'c-03-other');
    assert.equal(S.row('s-02-stacked'), null, 'held for a ticket too: not only the owner\'s');
    F.sup(['ticket', 'release', 'b-01-base']);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked');
    // a CHANGES at the head, or a review behind it: not finished
    S.finalReview('b-01-base', 'CHANGES', 2);
    assert.equal(S.row('s-02-stacked'), null, 'a CHANGES final review never qualifies');
    S.finalReview('b-01-base', 'APPROVE', 3);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked');
    S.commit('b-01-base', 'web/a/x.js', 'changed after its review\n');
    assert.equal(S.row('s-02-stacked'), null, 'a head past its approving review is not finished');
    const h4 = S.finalReview('b-01-base', 'APPROVE', 4);
    assert.equal(S.row('s-02-stacked')?.base, h4);
    // back to building: not finished
    S.phase('b-01-base', 'awaiting-word', 'build');
    assert.equal(S.row('s-02-stacked'), null, 'a base sent back to build never qualifies');
    S.phase('b-01-base', 'build', 'awaiting-word');
    // the owner answers: no open question, so nothing new stacks (it waits on the supervisor's merge)
    F.owner(['answer', q, 'Done', '--in-words']);
    assert.equal(S.row('s-02-stacked'), null, 'answered: no longer waiting on the owner');
  } finally { F.done(); }
});

test('a stacked ticket shows in status, can\'t merge before its base, and is flagged when its base moves, is declined, is sent back or lands', () => {
  const S = fleet('stack-flags');
  const { F } = S;
  try {
    const base = S.branch('b-01-base', 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase('b-01-base', null, 'starting'); S.phase('b-01-base', 'starting', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    const q = S.ask('b-01-base');
    assert.equal(S.row('s-02-stacked')?.base, base);
    // the stacked worker, started on the base's head, finishes its own work
    S.madeStacked('s-02-stacked', 'b-01-base', base);
    S.branch('s-02-stacked', base, { 'web/s/y.js': 'y\n' });
    S.phase('s-02-stacked', null, 'starting'); S.phase('s-02-stacked', 'starting', 'build');
    S.approve('s-02-stacked'); S.approve('b-01-base');
    const st = S.statusRow('s-02-stacked');
    assert.deepEqual(st.stacked_on, { ticket: 'b-01-base', base, flags: [] });
    assert.equal(st.stage, 'in-review');
    assert.match(F.sup(['status']).split('\n').find((l) => / s-02-stacked /.test(l)), /\[stacked on b-01-base\]/);
    assert.equal(S.statusRow('b-01-base').stacked_on, undefined, 'the key only on a stacked row');
    assert.deepEqual(S.findings('s-02-stacked'), []);
    // it can't merge before its base: refused, nothing lands
    const m = F.run(F.old, ['merge', 's-02-stacked', '--no-gates'], S.SUP);
    assert.notEqual(m.status, 0);
    assert.match(`${m.out}\n${m.err}`, /depends on b-01-base, which is not merged/);
    // the base moves (a review record only: still finished), so the stacked one must take it in
    const moved = S.finalReview('b-01-base', 'APPROVE', 2);
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-moved']);
    assert.deepEqual(S.statusRow('s-02-stacked').stacked_on.flags, ['stacked-base-moved']);
    F.g(['merge', '-q', '--no-edit', moved], S.wts['s-02-stacked']);
    S.finalReview('s-02-stacked', 'APPROVE', 2);
    assert.deepEqual(S.findings('s-02-stacked'), [], 'holding the new head clears it');
    // the owner declines the base: flagged at once, before anyone sends the base back
    F.owner(['answer', q, 'No: the audio drops on lock', '--in-words']);
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected']);
    // the base is sent back to build: still rejected; reworked, re-asked and finished again, the old
    // no is spent, and only the move is left to take in
    S.phase('b-01-base', 'awaiting-word', 'build');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected']);
    S.commit('b-01-base', 'web/a/x.js', 'fixed\n');
    const fixed = S.finalReview('b-01-base', 'APPROVE', 3);
    S.phase('b-01-base', 'build', 'awaiting-word');
    const q2 = S.ask('b-01-base');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-moved']);
    F.g(['merge', '-q', '--no-edit', fixed], S.wts['s-02-stacked']);
    S.finalReview('s-02-stacked', 'APPROVE', 3);
    assert.deepEqual(S.findings('s-02-stacked'), []);
    // the owner's yes: the base merges, and the stacked one must hold that merge before it can
    F.owner(['answer', q2, 'Done', '--in-words']);
    F.sup(['merge', 'b-01-base', '--no-gates']);
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-landed']);
    const again = F.run(F.old, ['merge', 's-02-stacked', '--dry-run', '--no-gates'], S.SUP);
    assert.notEqual(again.status, 0);
    assert.match(`${again.out}\n${again.err}`, /stacked on b-01-base, which has merged, and [0-9a-f]{12} doesn't hold that merge/);
    F.g(['fetch', '-q', 'origin'], S.wts['s-02-stacked']);
    F.g(['merge', '-q', '--no-edit', 'origin/main'], S.wts['s-02-stacked']);
    S.finalReview('s-02-stacked', 'APPROVE', 4);
    assert.deepEqual(S.findings('s-02-stacked'), []);
    assert.equal(S.statusRow('s-02-stacked').stacked_on.flags.length, 0);
    F.sup(['merge', 's-02-stacked', '--no-gates']);
    assert.ok(S.statusRow('s-02-stacked').merge_sha, 'it lands after its base');
  } finally { F.done(); }
});

test('worker <id> starts a stacked ticket from its base\'s head, not main, and says so', { skip: !hasTmux && 'no tmux' }, () => {
  const S = fleet('stack-start');
  const { F } = S;
  try {
    const base = S.branch('b-01-base', 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase('b-01-base', null, 'starting'); S.phase('b-01-base', 'starting', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    const q = S.ask('b-01-base');
    const said = F.sup(['worker', 's-02-stacked']);
    assert.match(said, /made worker s-02-stacked/);
    const wt = path.join(F.old, '.worktrees', 's-02-stacked');
    assert.equal(F.g(['rev-parse', 'HEAD'], wt), base, 'its worktree starts at the base\'s head');
    const act = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && /^made worker s-02-stacked /.test(a.what)).pop();
    assert.equal(act.stacked_on, 'b-01-base');
    assert.equal(act.stack_base, base);
    assert.match(act.what, new RegExp(`stacked on ticket/b-01-base at ${base.slice(0, 8)} \\(waits only on the owner: ${q}\\)`));
    assert.match(fs.readFileSync(path.join(F.old, 'docs/devteam/run/prompts/s-02-stacked.txt'), 'utf8'), /Stacked: this ticket's branch starts from ticket\/b-01-base/);
    assert.equal(S.statusRow('s-02-stacked').stacked_on.ticket, 'b-01-base');
    // an unstacked ticket still starts from main
    F.sup(['worker', 'c-03-other']);
    assert.equal(F.g(['rev-parse', 'HEAD'], path.join(F.old, '.worktrees', 'c-03-other')), F.g(['rev-parse', 'origin/main'], F.old));
  } finally { F.done(); }
});

// The adversarial probe: random sequences of the owner's check, yes and no, the base's pushes and
// rework, the stacked ticket taking its base in, and merge attempts on both, against a model of what
// may happen. After every step: the stacked ticket never merges before its base; ready offers it
// exactly when its base is finished and waits on an open owner question; and a base that moved, was
// declined or sent back, or landed flags it. Seeded; DEVTEAM_TEST_STACK_PROBES sets how many runs.
test('probe: random owner checks, rejections, pushes and merges never let a stacked ticket merge first, and every rejected base flags it', () => {
  const runs = Number(process.env.DEVTEAM_TEST_STACK_PROBES ?? 2);
  const STEPS = 14;
  let steps = 0;
  // by default seeds 2 and 3: between them they stack, take the base in, merge the base and then the stacked one
  const from = Number(process.env.DEVTEAM_TEST_STACK_PROBE_FROM ?? 2);
  for (let run = from; run < from + runs; run++) {
    // mulberry32, in 32-bit integer math
    let seed = 7919 * (run + 1);
    const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) % n; };
    const S = fleet(`stack-probe-${run}`);
    const { F } = S;
    const B = 'b-01-base';
    const T = 's-02-stacked';
    const pass = { [B]: 1, [T]: 0 };
    const review = (id) => S.finalReview(id, 'APPROVE', ++pass[id]);
    const holds = (sha) => { try { F.g(['merge-base', '--is-ancestor', sha, `ticket/${T}`], F.old); return true; } catch { return false; } };
    const head = (id) => F.g(['rev-parse', `ticket/${id}`], F.old);
    // the model: the base's phase, whether code moved past its approving review, the open question,
    // a no since it last asked for the word, the owner's yes, and what merged
    const m = { phase: 'awaiting-word', dirty: false, q: null, declined: false, yes: false, started: false, baseMerged: null, stackedMerged: false };
    S.branch(B, 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    const trace = [];
    const finished = () => m.phase === 'awaiting-word' && !m.dirty;
    const acts = {
      ask: () => { if (m.baseMerged || m.q || !finished()) return false; m.q = S.ask(B); m.yes = false; return true; },
      yes: () => { if (!m.q) return false; F.owner(['answer', m.q, 'Done', '--in-words']); m.q = null; m.yes = true; return true; },
      no: () => { if (!m.q) return false; F.owner(['answer', m.q, 'No: it stops on lock', '--in-words']); m.q = null; m.yes = false; if (m.started) m.declined = true; return true; },
      sendBack: () => { if (m.baseMerged || m.phase !== 'awaiting-word') return false; S.phase(B, 'awaiting-word', 'build'); m.phase = 'build'; return true; },
      pushCode: () => { if (m.baseMerged) return false; S.commit(B, 'web/a/x.js', `x ${steps}\n`); m.dirty = true; m.yes = false; return true; },
      reworked: () => { if (m.baseMerged || m.phase !== 'build') return false; review(B); m.dirty = false; S.phase(B, 'build', 'awaiting-word'); m.phase = 'awaiting-word'; m.declined = false; return true; },
      reviewOnly: () => { if (m.baseMerged || m.dirty) return false; review(B); return true; },
      start: () => {
        if (m.started) return false;
        const r = S.row(T);
        if (r?.mode !== 'stacked') return false;
        S.madeStacked(T, B, r.base);
        S.branch(T, r.base, { 'web/s/y.js': 'y\n' });
        S.approve(T);
        pass[T] = 1;
        m.started = true; m.declined = false;
        return true;
      },
      takeBase: () => {
        if (!m.started || m.stackedMerged) return false;
        const w = S.wts[T];
        F.g(['fetch', '-q', 'origin'], w);
        F.g(['merge', '-q', '--no-edit', m.baseMerged ? 'origin/main' : head(B)], w);
        review(T);
        return true;
      },
      mergeBase: () => {
        if (m.baseMerged || !m.yes || !finished()) return false;
        F.sup(['merge', B, '--no-gates']);
        m.baseMerged = S.statusRow(B).merge_sha;
        assert.ok(m.baseMerged, 'the base merged');
        return true;
      },
      mergeStacked: () => {
        if (!m.started || m.stackedMerged) return false;
        const r = F.run(F.old, ['merge', T, '--no-gates'], S.SUP);
        const may = !!m.baseMerged && holds(m.baseMerged);
        assert.equal(r.status === 0, may, `merge of the stacked ticket ${r.status === 0 ? 'landed' : 'was refused'} with the base ${m.baseMerged ? 'merged' : 'unmerged'}: ${r.err || r.out}`);
        if (r.status === 0) m.stackedMerged = true;
        return true;
      },
    };
    // the owner's check and a stacked start drawn more often, so most runs reach a stack
    const names = [...Object.keys(acts), 'ask', 'ask', 'start', 'start', 'start'];
    try {
      for (let i = 0, done = 0; i < 150 && done < STEPS && !m.stackedMerged; i++) {
        const name = names[rnd(names.length)];
        if (!acts[name]()) continue;
        done++;
        steps++;
        trace.push(name);
        const at = `run ${run}, after ${trace.join(' > ')}`;
        const st = S.statusRow(T);
        // never first: the stacked ticket's merge only after its base's
        if (st.merge_sha) assert.ok(m.baseMerged, `${at}: the stacked ticket merged before its base`);
        if (m.stackedMerged) break;
        // ready offers it exactly when it can stack
        const can = !m.started && !m.baseMerged && finished() && !!m.q;
        const r = S.row(T);
        assert.equal(r?.mode === 'stacked', can, `${at}: ready says ${r ? r.mode : 'nothing'}, the model ${can ? 'stacked' : 'not stacked'}`);
        if (!m.started) continue;
        const want = [];
        if (m.baseMerged) { if (!holds(m.baseMerged)) want.push('stacked-base-landed'); }
        else {
          if (!holds(head(B))) want.push('stacked-base-moved');
          if (m.declined || !finished()) want.push('stacked-base-rejected');
        }
        assert.deepEqual(S.findings(T), want.sort(), `${at}: the flags`);
      }
    } finally { F.done(); }
    console.log(`# stack probe run ${run}: ${trace.join(' > ')}`);
  }
  console.log(`# stack probe: ${steps} steps over ${runs} runs`);
  assert.ok(steps >= runs * 6, `steps: ${steps}`);
});
