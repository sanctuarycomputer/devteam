// Stacked tickets whose base the owner declined, replaced or reworked (the owner, 2026-12-03: build on
// work that hasn't passed their check). A stack ends only on its base's merge or on unstack with the
// owner's answer, never on a launch line; and whatever git does to the branch (a rebase, a partial
// rebase, a squash, a cherry-pick), its merge refuses any content of a base main never got.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { fleet } from './lib/stack-fleet.mjs';

const B = 'b-01-base';
const T = 's-02-stacked';
const R8 = 'r-08-replace';
const addReplacement = (S, touches = ['web/a/**']) => S.F.sup(['ticket', 'add', R8, '--json', JSON.stringify({ title: R8, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches, done_when: ['its test passes in CI'] })]);
// supersede the base, re-point the stacked ticket at the replacement with touches that cover the old
// base's files and records (so only the stack rules stand in the way)
const repoint = (S) => {
  S.F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
  S.F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [R8], touches: ['web/a/**', 'web/s/**', 'docs/devteam/project/tickets/**'] })]);
};

// Fail closed: every answer but the owner's pass flags the stacked ticket; and a declined base that
// is superseded, with the stacked ticket re-pointed at its replacement, never lands through it.
test('every answer but the pass flags; a declined, superseded base never lands through the re-pointed ticket; a launch line never unstacks it', () => {
  const S = fleet('stack-declined');
  const { F } = S;
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'declined\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    // each non-pass, asked and answered in turn: words of a failure, another pick, a defer, even "Done"
    // in words. A re-ask doesn't clear one: only the owner's pass does
    let first = true;
    for (const answer of [(q) => S.words(q, 'Failed: it stops'), (q) => S.pick(q, 'Still broken'), (q) => S.pick(q, "Can't right now"), (q) => S.words(q, 'Done'), (q) => F.owner(['answer', q, 'it works, mostly', '--choice', 'Done'])]) {
      const q = S.ask(B);
      assert.deepEqual(S.findings(T), first ? [] : ['stacked-base-rejected'], first ? 'open: nothing yet' : 'asked again: the last answer still stands');
      first = false;
      answer(q);
      assert.deepEqual(S.findings(T), ['stacked-base-rejected'], 'a non-pass flags it');
    }
    S.pass(S.ask(B));
    assert.deepEqual(S.findings(T), [], 'the latest answer is the owner\'s pass');
    // declined after all; the base is superseded by a replacement, the stacked ticket re-pointed at it
    const no = S.ask(B);
    S.words(no, 'No, drop this approach');
    addReplacement(S);
    repoint(S);
    S.branch(R8, 'origin/main', { 'web/a/x.js': 'replacement\n' });
    S.approve(R8);
    F.sup(['merge', R8, '--no-gates']);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['merge', '-q', '--no-edit', '-X', 'theirs', 'origin/main'], w);
    S.finalReview(T, 'APPROVE', 2);
    assert.deepEqual(S.findings(T), ['stacked-base-rejected'], 'superseded, and still stacked on it');
    let r = S.merge(T);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(S.said(r), /stacked on b-01-base: stacked-base-rejected/);
    // a hand launch line, as act writes one, ends no stack
    S.madeByHand(T);
    assert.deepEqual(S.findings(T), ['stacked-base-rejected'], 'a launch line without stack fields: still stacked');
    assert.equal(S.statusRow(T).stacked_on.ticket, B);
    assert.notEqual(S.merge(T, '--dry-run').status, 0);
    // unstack needs the owner's answer about the base
    const other = F.sup(['ask', '--kind', 'owner-action', '--ticket', 'c-03-other', '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Done' }, { label: 'Still broken' }]), '--recommendation', 'Done', '--question', 'Open the reports page on your laptop: does the new chart load?']).split('\n')[0].trim();
    // an open question about the stacked ticket itself: about it, but no answer yet
    const onT = F.sup(['ask', '--kind', 'owner-action', '--ticket', T, '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Done' }, { label: 'Still broken' }]), '--recommendation', 'Done', '--question', 'Open the stacked page on your phone: does the list scroll?']).split('\n')[0].trim();
    assert.match(S.said(F.run(F.old, ['unstack', T, '--answer', onT], S.SUP)), /has no answer from the owner/, 'an open question is no answer');
    S.pass(onT);
    assert.match(S.said(F.run(F.old, ['unstack', T, '--answer', onT], S.SUP)), /is the owner's pass of/, 'the owner\'s pass keeps the base');
    S.pass(other);
    assert.match(S.said(F.run(F.old, ['unstack', T, '--answer', other], S.SUP)), /is not about/, 'an answer about another ticket ends no stack');
    S.unstack(T, no);
    assert.equal(S.statusRow(T).stacked_on, undefined, 'unstacked on the owner\'s no');
    assert.deepEqual(S.findings(T), ['stacked-base-rejected'], 'unstacked, flagged while its branch still carries the base');
    // still, it lands none of the base's content: the old base's records ride on the branch
    r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0, 'refused');
    assert.match(S.said(r), /would land what b-01-base, a base it was stacked on, changed and main never got \(docs\/devteam\/project\/tickets\/b-01-base\//);
    // the worker rebases its own commits onto main, dropping the old base's: it lands, and they don't
    const mine = F.g(['rev-list', '--reverse', '--no-merges', `${base}..HEAD`, '--', 'web/s', `docs/devteam/project/tickets/${T}`], w).split('\n').filter(Boolean);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    for (const c of mine) F.g(['cherry-pick', '-X', 'theirs', '--allow-empty', c], w);
    F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 3);
    assert.deepEqual(S.findings(T), [], 'its own commits alone: no flag');
    // its reviews so far read only its work on top of the declined base: a fresh full one is owed
    r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /its stack on b-01-base ended without b-01-base merging, so its reviews read only its work on top of b-01-base: it needs a fresh full final review of main\.\.\.HEAD at its head, by a reviewer told to check none of b-01-base's declined content is carried, whose record says "- Stack check: b-01-base"/);
    S.finalReview(T, 'APPROVE', 4, B);
    r = S.merge(T);
    assert.equal(r.status, 0, S.said(r));
    assert.ok(S.statusRow(T).merge_sha, 'it lands');
    assert.equal(S.onMain('web/a/x.js'), 'replacement');
    assert.equal(S.onMain(`docs/devteam/project/tickets/${B}/spec.md`), null, 'none of the declined base reached main');
  } finally { F.done(); }
});

// The copies the finals found: a plain rebase, a partial rebase that drops only the base's top, a
// squash and a cherry-pick each carry a declined base's lines under new shas. Each is refused; taking
// the lines out is what clears it.
test('a rebase, a partial rebase, a squash, a cherry-pick or a hand copy of a declined base never lands it', () => {
  const S = fleet('stack-copies');
  const { F } = S;
  try {
    // main has a file the base cuts a line from
    write(path.join(F.old, 'web/k/keep.js'), 'keep me\nand cut me\n');
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'keep.js'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old);
    S.branch(B, 'origin/main', { 'web/a/x.js': 'declined one\n' });
    const one = F.g(['rev-parse', 'HEAD~1'], S.wts[B]); // its work commit, under its review
    S.commit(B, 'web/a/z.js', 'declined two\n');
    S.commit(B, 'web/k/keep.js', 'keep me\n');
    const bytes = Buffer.from([0, 1, 2, 3, 255, 0, 10, 0, 7]);
    fs.writeFileSync(path.join(S.wts[B], 'web/a/logo.bin'), bytes);
    F.g(['add', '-A'], S.wts[B]); F.g(['commit', '-qm', 'logo'], S.wts[B]);
    const base = S.finalReview(B, 'APPROVE', 2);
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    // the replacement touches other files, so nothing conflicts
    addReplacement(S, ['web/r/**']);
    repoint(S);
    S.branch(R8, 'origin/main', { 'web/r/r.js': 'r\n' });
    S.approve(R8);
    F.sup(['merge', R8, '--no-gates']);
    S.unstack(T, no);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    const start = F.g(['rev-parse', 'HEAD'], w);
    const mine = F.g(['rev-list', '--reverse', '--no-merges', `${base}..${start}`], w).split('\n').filter(Boolean);
    const pick = (cs) => { for (const c of cs) F.g(['cherry-pick', '--allow-empty', '-X', 'theirs', c], w); };
    const variants = {
      'a plain rebase onto main': () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, start], w); F.g(['rebase', '-q', 'origin/main'], w); },
      'a partial rebase that drops only the base\'s top': () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, start], w); F.g(['rebase', '-q', '--onto', one, base], w); F.g(['merge', '-q', '--no-edit', 'origin/main'], w); },
      'a squash': () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w); F.g(['checkout', start, '--', '.'], w); F.g(['commit', '-qm', `${T}: squashed`], w); },
      'a cherry-pick of one base commit': () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w); pick([one, ...mine]); },
      'the base\'s lines pasted by hand': () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w); pick(mine); write(path.join(w, 'web/a/z.js'), 'declined two\n'); F.g(['add', '-A'], w); F.g(['commit', '-qm', 'paste'], w); },
      'the base\'s cut made by hand': () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w); pick(mine); write(path.join(w, 'web/k/keep.js'), 'keep me\n'); F.g(['add', '-A'], w); F.g(['commit', '-qm', 'cut'], w); },
      'the base\'s binary file copied in': () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w); pick(mine); fs.mkdirSync(path.join(w, 'web/a'), { recursive: true }); fs.writeFileSync(path.join(w, 'web/a/logo.bin'), bytes); F.g(['add', '-A'], w); F.g(['commit', '-qm', 'logo'], w); },
    };
    let n = 2;
    for (const [what, make] of Object.entries(variants)) {
      make();
      F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
      S.finalReview(T, 'APPROVE', n++);
      const r = S.merge(T, '--dry-run');
      assert.notEqual(r.status, 0, `${what}: refused`);
      assert.match(S.said(r), /would land what b-01-base, a base it was stacked on, changed and main never got/, what);
    }
    // only its own commits on main: it lands, and none of the base does
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    pick(mine);
    F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', n++, B);
    const r = S.merge(T);
    assert.equal(r.status, 0, S.said(r));
    for (const f of ['web/a/x.js', 'web/a/z.js', 'web/a/logo.bin', `docs/devteam/project/tickets/${B}/spec.md`]) assert.equal(S.onMain(f), null, `${f} never reached main`);
    assert.equal(S.onMain('web/k/keep.js'), 'keep me\nand cut me', 'the base\'s cut never reached main');
    assert.equal(S.onMain('web/s/y.js'), 'y');
  } finally { F.done(); }
});

// What landed is read from main's history alone: a base reworked from scratch after the owner's no,
// passed and merged, then its branch reset to the declined head, frees nothing the declined head held.
test('a base branch reset to its declined head after its merge lands none of that head', () => {
  const S = fleet('stack-reset');
  const { F } = S;
  try {
    const declined = S.branch(B, 'origin/main', { 'web/a/x.js': 'first try\n', 'web/a/old.js': 'declined extra\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, declined);
    S.branch(T, declined, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    S.words(S.ask(B), 'No: the old player is still there');
    assert.deepEqual(S.findings(T), ['stacked-base-rejected']);
    // the base starts over from main, without old.js, and is passed and merged
    const wb = S.wts[B];
    F.g(['checkout', '-q', '-B', `ticket/${B}`, 'origin/main'], wb);
    for (const f of ['spec.md', 'plan.md', 'verification.md']) write(path.join(wb, `docs/devteam/project/tickets/${B}/${f}`), fs.readFileSync(path.join(S.wts[T], `docs/devteam/project/tickets/${B}/${f}`), 'utf8'));
    write(path.join(wb, 'web/a/x.js'), 'second try\n');
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', `${B}: start over`], wb);
    F.g(['push', '-q', '-f', 'origin', `ticket/${B}`], wb);
    S.finalReview(B, 'APPROVE', 2);
    S.phase(B, 'awaiting-word', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.pass(S.ask(B));
    F.sup(['merge', B, '--no-gates']);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['merge', '-q', '--no-edit', '-X', 'theirs', 'origin/main'], w);
    S.finalReview(T, 'APPROVE', 2);
    assert.deepEqual(S.findings(T), [], 'it holds its base\'s merge');
    const refused = () => { const r = S.merge(T, '--dry-run'); assert.notEqual(r.status, 0, 'refused'); assert.match(S.said(r), /would land what b-01-base, a base it was stacked on, changed and main never got \([^\n]*web\/a\/old\.js/); };
    refused();
    // the base's branch put back at the declined head, after the merge: still refused
    F.g(['reset', '-q', '--hard', declined], wb);
    F.g(['push', '-q', '-f', 'origin', `ticket/${B}`], wb);
    F.g(['fetch', '-q', 'origin'], F.old);
    refused();
    // taking the declined head's own files out (its extra file, and its review main never got) clears it
    F.g(['rm', '-q', 'web/a/old.js', `docs/devteam/project/tickets/${B}/reviews/final-1.md`], w); F.g(['commit', '-qm', 'drop the declined file'], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 3);
    const r = S.merge(T);
    assert.equal(r.status, 0, S.said(r));
    assert.equal(S.onMain('web/a/old.js'), null);
    assert.equal(S.onMain('web/a/x.js'), 'second try');
  } finally { F.done(); }
});

// A replacement built on the declined base carries its commits to main with its own pass and merge:
// once the owner's answer unstacks the re-pointed ticket, those commits don't hold it.
test('a replacement that lands the old base\'s commits itself frees the re-pointed ticket once unstacked', () => {
  const S = fleet('stack-replaced-on-top');
  const { F } = S;
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'first\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    // the old base pushes on past what was stacked on, so it never counts as merged by ancestry
    S.commit(B, 'web/a/x.js', 'second try\n');
    addReplacement(S, ['web/a/**', 'docs/devteam/project/tickets/**']);
    repoint(S);
    // the replacement starts from the old base and fixes it; it merges with its own word
    S.branch(R8, base, { 'web/a/x.js': 'fixed\n' });
    S.approve(R8);
    F.sup(['merge', R8, '--no-gates']);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['merge', '-q', '--no-edit', 'origin/main'], w);
    S.finalReview(T, 'APPROVE', 2);
    assert.deepEqual(S.findings(T), ['stacked-base-moved', 'stacked-base-rejected'], 'still stacked on the superseded base, which moved on');
    assert.notEqual(S.merge(T, '--dry-run').status, 0);
    S.unstack(T, no);
    S.finalReview(T, 'APPROVE', 3, B);
    const r = S.merge(T, '--dry-run');
    assert.deepEqual(S.findings(T), []);
    assert.equal(r.status, 0, S.said(r));
  } finally { F.done(); }
});
