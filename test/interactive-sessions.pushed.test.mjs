// IT-1 (interactive threads): every branch is pushed from its owner's worktree. merge (every kind)
// and pinRecords refuse a branch whose origin tip isn't this box's local ref: a record pushed to a
// ticket from elsewhere, a commit pushed to a chore from elsewhere, a local ref moved; except the ref
// brought up to date with main the way the forge does it, or a local ref merely ahead (not pushed yet) (gh pr update-branch: one clean two-parent
// merge of main), which is accepted, while such a merge carrying an edit of its own, a three-parent
// merge, or a conflicted merge committed as is are each refused. Forge git fixtures with bare origins.
// Run with TMUX unset: no fixture here starts a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, review, write } from './lib/kit.mjs';
import { readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const NOT_OWNERS = /origin's tip [0-9a-f]{12} isn't this box's/;
const editSettings = (dir, fn) => {
  const f = path.join(dir, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
const said = (r) => `${r.err}\n${r.out}`;
function setup(name) {
  const F = fleetFixture(name);
  editSettings(F.old, (j) => { j.gates = { test: 'true' }; });
  write(path.join(F.old, 'README.md'), 'readme\n');
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'gates'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  // another clone of the same origin: anywhere but the owner's worktree
  const other = path.join(F.base, 'other');
  F.g(['clone', '-q', F.org, other], F.base);
  for (const [k, v] of [['user.email', 'o@o'], ['user.name', 'o']]) F.g(['config', k, v], other);
  return { F, other };
}
// the supervisor's chore worktree: one design file, pushed from there
function chore(F, slug) {
  const w = path.join(F.old, '.worktrees', `chore-${slug}`);
  F.g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], F.old);
  write(path.join(w, `docs/devteam/project/designs/${slug}.md`), `# ${slug}\n`);
  F.g(['add', '-A'], w);
  F.g(['commit', '-qm', `chore-${slug}: a design`], w);
  F.g(['push', '-q', 'origin', `chore-${slug}`], w);
  write(path.join(F.old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: a design\n\n## One-way doors\n\nNone.\n`);
  return w;
}
// in the other clone: check out the branch as origin has it, do `fn`, push it
function elsewhere(F, other, branch, fn) {
  F.g(['fetch', '-q', 'origin'], other);
  F.g(['checkout', '-q', '-B', branch, `origin/${branch}`], other);
  fn(other);
  F.g(['push', '-q', '-f', 'origin', `${branch}`], other);
}
// main moves (from the owner's checkout): a file, pushed
function mainMoves(F, file = 'README.md', text = 'main moved\n') {
  write(path.join(F.old, file), text);
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'main moves'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
}
const dry = (F, args) => F.run(F.old, ['merge', ...args, '--dry-run'], SUP);

test('a chore: as its worktree pushed it, it merges; a commit pushed from elsewhere, or a moved local ref, is refused', () => {
  const { F, other } = setup('it1-pushed-chore');
  try {
    const w = chore(F, 'notes');
    const ok = dry(F, ['--chore', 'notes']);
    assert.equal(ok.status, 0, said(ok));
    // the worktree's own commit not pushed yet: origin is behind its owner's ref, which is fine
    write(path.join(w, 'docs/devteam/project/designs/notes.md'), '# notes, not pushed yet\n');
    F.g(['commit', '-qam', 'not pushed yet'], w);
    const ahead = dry(F, ['--chore', 'notes']);
    assert.doesNotMatch(said(ahead), NOT_OWNERS);
    F.g(['reset', '-q', '--hard', 'HEAD~1'], w);
    elsewhere(F, other, 'chore-notes', (c) => { write(path.join(c, 'docs/devteam/project/designs/notes.md'), '# changed elsewhere\n'); F.g(['commit', '-qam', 'from elsewhere'], c); });
    const r = dry(F, ['--chore', 'notes']);
    assert.notEqual(r.status, 0);
    assert.match(said(r), NOT_OWNERS);
    assert.match(said(r), /no merge, so origin's tip isn't the ref brought up to date with main/);
    // pushed back from the worktree, it merges again; then the local ref moved by hand is refused
    F.g(['push', '-q', '-f', 'origin', 'chore-notes'], w);
    assert.equal(dry(F, ['--chore', 'notes']).status, 0);
    F.g(['update-ref', 'refs/heads/chore-notes', 'HEAD~1'], w);
    const moved = dry(F, ['--chore', 'notes']);
    assert.notEqual(moved.status, 0);
    assert.match(said(moved), NOT_OWNERS);
  } finally { F.done(); }
});

test('brought up to date by the forge (one clean merge of main): accepted; with an edit of its own, three parents, or conflicts committed as is: refused', () => {
  const { F, other } = setup('it1-pushed-update');
  try {
    chore(F, 'upd');
    mainMoves(F);
    elsewhere(F, other, 'chore-upd', (c) => F.g(['merge', '-q', '--no-edit', 'origin/main'], c));
    const ok = dry(F, ['--chore', 'upd']);
    assert.equal(ok.status, 0, said(ok));

    chore(F, 'evil');
    mainMoves(F, 'README.md', 'main moved again\n');
    elsewhere(F, other, 'chore-evil', (c) => {
      F.g(['merge', '-q', '--no-commit', '--no-ff', 'origin/main'], c);
      write(path.join(c, 'docs/devteam/project/designs/evil.md'), '# slipped in with the merge\n');
      F.g(['add', '-A'], c);
      F.g(['commit', '-qm', "Merge branch 'main' into chore-evil"], c);
    });
    const evil = dry(F, ['--chore', 'evil']);
    assert.notEqual(evil.status, 0);
    assert.match(said(evil), /carries changes of its own beside the merge of main/);

    chore(F, 'octo');
    mainMoves(F, 'other.txt', 'x\n');
    // a side branch of its own, off main: an octopus keeps every parent that isn't already in another
    F.g(['fetch', '-q', 'origin'], other);
    F.g(['checkout', '-q', '-B', 'side', 'origin/main~1'], other);
    write(path.join(other, 'side.txt'), 'side\n');
    F.g(['add', '-A'], other); F.g(['commit', '-qm', 'side'], other); F.g(['push', '-q', 'origin', 'side'], other);
    elsewhere(F, other, 'chore-octo', (c) => { F.g(['merge', '-q', '--no-edit', 'origin/main', 'side'], c); });
    const octo = dry(F, ['--chore', 'octo']);
    assert.notEqual(octo.status, 0);
    assert.match(said(octo), /a merge of 3 parents/);

    const w = chore(F, 'conf');
    write(path.join(w, 'README.md'), 'the chore says this\n');
    F.g(['commit', '-qam', 'readme on the chore'], w);
    F.g(['push', '-q', 'origin', 'chore-conf'], w);
    mainMoves(F, 'README.md', 'main says that\n');
    elsewhere(F, other, 'chore-conf', (c) => {
      try { F.g(['merge', '-q', '--no-edit', 'origin/main'], c); } catch {}
      F.g(['add', '-A'], c);
      F.g(['commit', '-qm', "Merge branch 'main' into chore-conf (conflicts as they are)"], c);
    });
    const conf = dry(F, ['--chore', 'conf']);
    assert.notEqual(conf.status, 0);
    assert.match(said(conf), /no clean merge of its parents \(git merge-tree finds conflicts\)/);
  } finally { F.done(); }
});

test('a ticket: a review record pushed to it from elsewhere is refused', () => {
  const { F, other } = setup('it1-pushed-record');
  try {
    const id = 'web-01-rec';
    F.ok(F.old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'web', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['web/**'], done_when: ['its suite passes'], notes: 'n' })], SUP);
    const w = path.join(F.old, '.worktrees', id);
    F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], F.old);
    const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(tdir, 'verification.md'), VERIF);
    write(path.join(w, 'web/x.js'), 'x\n');
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
    const code = F.g(['rev-parse', 'HEAD'], w);
    F.g(['push', '-q', 'origin', `ticket/${id}`], w);
    F.ok(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    F.ok(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
    // the final review, committed from another checkout (a session's worktree, say) and pushed
    elsewhere(F, other, `ticket/${id}`, (c) => { write(path.join(c, `docs/devteam/project/tickets/${id}/reviews/final-1.md`), review('reviewer-b', code)); F.g(['add', '-A'], c); F.g(['commit', '-qm', 'review'], c); });
    const r = dry(F, [id]);
    assert.notEqual(r.status, 0);
    assert.match(said(r), NOT_OWNERS);
  } finally { F.done(); }
});

test('pinRecords: a record pushed to home\'s ticket/<id> from elsewhere is refused', () => {
  const F = recordsFixture('it1-pushed-pin');
  try {
    const id = 'console-05-pin';
    const { reviewed } = readyInHome(F, id);
    const ok = F.run(F.old, ['merge', id, '--dry-run'], SUP);
    assert.doesNotMatch(said(ok), NOT_OWNERS);
    const other = path.join(F.base, 'other-home');
    F.g(['clone', '-q', F.org, other], F.base);
    for (const [k, v] of [['user.email', 'o@o'], ['user.name', 'o']]) F.g(['config', k, v], other);
    F.g(['checkout', '-q', '-B', `ticket/${id}`, `origin/ticket/${id}`], other);
    write(path.join(other, `docs/devteam/project/tickets/${id}/reviews/final-2.md`), `- Records: ${reviewed}\n${review('reviewer-c', reviewed)}`);
    F.g(['add', '-A'], other); F.g(['commit', '-qm', 'a record from elsewhere'], other); F.g(['push', '-q', 'origin', `ticket/${id}`], other);
    const r = F.run(F.old, ['merge', id, '--dry-run'], SUP);
    assert.notEqual(r.status, 0);
    assert.match(said(r), /ticket\/console-05-pin \(its records in home\): origin's tip [0-9a-f]{12} isn't this box's/);
  } finally { F.done(); }
});
