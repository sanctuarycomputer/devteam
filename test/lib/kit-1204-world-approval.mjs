// kit-1204: the module-level code of test/world-approval.test.mjs (its :11 to :83, checks at :259 to :267 and indexed at
// :396 to :420), moved as written and in order into setup(): each part calls it and destructures what its tests use.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, kit as KIT, line, write } from './kit.mjs';
import { fixture, SUP } from './next-step-fixture.mjs';

export function setup() {
  const P = 'docs/devteam/project';
  const FILES = {
    strategy: { rel: `${P}/strategy.md`, cls: 'strategy-change', title: 'The strategy' },
    self: { rel: `${P}/self.md`, cls: 'self-change', title: 'The Self' },
    exterior: { rel: `${P}/exterior.md`, cls: 'exterior-change', title: 'The exterior' },
  };
  const said = (r) => ({ status: r.status, text: `${r.out}\n${r.err}` });
  // a refusal: a non-zero exit and its own words (a warning with the exit unchanged is not one)
  const refused = (r, pattern, m) => { assert.notEqual(r.status, 0, `${m}: exits non-zero\n${r.text}`); assert.match(r.text, pattern, m); };
  // a disk that ignores case (macOS, Windows) makes a twin the file itself; CI's disk doesn't
  const caseBlind = fs.existsSync(path.join(KIT, 'SCHEMA'));
  const re = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  // file k's draft: its words, and for self.md a plain self@2 document situated in its world first (a lowercase
  // ## world section, the world check), kit-862 holding a draft that breaks
  // it, its one part a link to the project folder, which the fixture has, no capitalised word in it but
  // a sentence's first (name is kept for the callers; a plain document has no part names);
  // for exterior.md a plain exterior@2 document (kit-863; a version 1 block is refused), one ### entry
  // headed by words the template strategy names whole, with a dated source three days back
  const DAY = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const draft = (k, words, name) => `# ${k}\n\n${k === 'self' ? '## world\n\nEnterprise: the company this code is the product of.\n\nScale: mid, one small company.\n\n## what it is\n\n' : ''}${words}\n${k === 'self' ? `\nIts one part is [the project folder](./), ${name}.\n` : k === 'exterior' ? `\n## Who it serves\n\n### The people who use it\n\nThey hire it for a job ([a page](https://example.org/users), read ${DAY}).\n` : ''}`;

  // A fixture with a chore per draft, the owner's answers and the two gates (merge --dry-run, check-pr).
  // selfOnMain: false keeps kit-138's self.md track on a main with no self.md (a chore adds the first)
  function world(name, { selfOnMain = true } = {}) {
    const F = fixture(name);
    const { old, ok, run, g } = F;
    const wts = new Map();
    // a chore branch off main, its files changed by change(w), pushed, with its PR file; its head
    const chore = (slug, change, { amend = false } = {}) => {
      const w = path.join(old, '.worktrees', `chore-${slug}`);
      if (!wts.has(slug)) { g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], old); wts.set(slug, w); }
      change(w);
      g(['add', '-A'], w);
      g(['commit', '-qm', slug, '--allow-empty', ...(amend ? ['--amend'] : [])], w);
      g(['push', '-qf', 'origin', `chore-${slug}`], w);
      write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
      return g(['rev-parse', 'HEAD'], w);
    };
    // any branch (plan/<f>, ticket/<id>) carrying changes, pushed, with its PR file; its head
    const branchOf = (branch, change) => {
      const w = path.join(old, '.worktrees', branch.replace('/', '-'));
      g(['worktree', 'add', '-q', '-b', branch, w, 'origin/main'], old);
      change(w);
      g(['add', '-A'], w);
      g(['commit', '-qm', branch], w);
      g(['push', '-q', 'origin', branch], w);
      write(path.join(old, 'docs/devteam/run/pr', `${branch}.md`), `# ${branch.replace('/', '-')}: x\n\n## One-way doors\n\nNone.\n`);
      return g(['rev-parse', 'HEAD'], w);
    };
    const said = (r) => ({ status: r.status, text: `${r.out}\n${r.err}` });
    const merge = (slug, q) => said(run(old, ['merge', '--chore', slug, '--dry-run', ...(q ? ['--approved', q] : [])], SUP));
    const body = path.join(F.base, 'pr-body.md');
    write(body, 'x\n\n## One-way doors\n\nNone.\n');
    const checkPr = (headRef, sha, q) => said(run(old, ['check-pr', '--head-ref', headRef, '--sha', sha, '--title', `${headRef}: x`, '--body-file', body, ...(q ? ['--approved', q] : [])]));
    const link = (k, ref) => ({ title: FILES[k].title, path: FILES[k].rel, ref });
    // ask about file k's draft on chore-<slug>: self-change and exterior-change name the chore, as ask requires
    let n = 0, O = null;
    const askRun = (k, slug, { approves = k === 'strategy' ? null : `chore-${slug}`, links, cls = FILES[k].cls, more = [] } = {}) => run(old, ['ask', '--question', `Approve this draft (${++n})?`, '--recommendation', 'yes', '--stake', '3', '--urgency', '2', '--new-because', 'the test asks again',
      ...(cls ? ['--class', cls, '--reasons', 'owner-only'] : []),
      ...(links === null ? [] : ['--links', JSON.stringify(links ?? [link(k, `chore-${slug}`)])]),
      ...(approves ? ['--approves', approves] : []), '--from', (O ??= ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test asks came from'], SUP).split('\n')[0].trim()), ...more], SUP);
    const ask = (k, slug, o) => { const r = askRun(k, slug, o); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const answered = (k, slug, o, answer = 'yes') => { const q = ask(k, slug, o); ok(old, ['answer', q, answer]); return q; };
    // a release-scope or classless question, answered yes
    const other = (cls) => { const q = ok(old, ['ask', '--question', `Something else (${++n})?`, '--recommendation', 'yes', '--stake', '1', '--urgency', '1', '--new-because', 'the test asks again', ...(cls ? ['--class', cls, '--reasons', 'below-rung', '--no-default', 'the test waits'] : [])], SUP).trim(); ok(old, ['answer', q, 'yes']); return q; };
    const onMain = (rel, text) => { write(path.join(old, rel), text); g(['add', '-A'], old); g(['commit', '-qm', `main: ${rel}`], old); g(['push', '-q', 'origin', 'main'], old); };
    // a minimal valid self.md on main (the exterior track runs beside one, as a project would)
    if (selfOnMain) onMain(FILES.self.rel, draft('self', 'The approved self.', 'approved self'));
    const supLine = (o) => fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ at: new Date().toISOString(), by: 'supervisor', ...o }));
    // check-pr's exit on a chore that changes only a project note: what a warning must leave it at
    const baseline = () => { const sha = chore('notes-only', (w) => write(path.join(w, `${P}/designs/notes.md`), 'n\n')); const r = checkPr('chore-notes-only', sha); assert.equal(r.status, 0, `check-pr passes a chore that changes only a project note\n${r.text}`); return r.status; };
    return { ...F, branchOf, baseline, chore, merge, checkPr, link, askRun, ask, answered, other, onMain, supLine };
  }

  // kit-773: each owner file is a plain file at the head, whatever the owner answered; a twin is
  // found by a folded path (case folding, normalisation, trailing dots and spaces); and the gate's
  // own refusals when it can't list the PR's added files or finds no merge base. Each check is
  // tried and its miss kept, so one run names every check that fails, not only the first.
  const checks = (label = 'kit-773') => {
    const misses = [];
    const check = (fn) => { try { fn(); } catch (e) { misses.push(String(e.message).split('\n')[0]); } };
    return { check, none: () => assert.deepEqual(misses, [], `${label} misses:\n${misses.join('\n')}`) };
  };

  // kit-776: a branch off main whose tree is set through the index, never the disk, so a twin a
  // folding disk can't hold is still committed. entries: [path, text, mode] (mode 100644 if left
  // out; 120000 makes text a symlink's target); a null text removes the path. onto: 'main' pushes the
  // commit to origin's main (the gate reads origin/main), else it is pushed as its own branch with a
  // PR file. Returns the commit.
  function indexed(W, branch, entries, { onto } = {}) {
    const { old, g, base } = W;
    const w = path.join(old, '.worktrees', `ix-${branch.replace(/\//g, '-')}`);
    g(['worktree', 'add', '-q', '--no-checkout', '-b', branch, w, 'origin/main'], old);
    g(['read-tree', 'HEAD'], w);
    let n = 0;
    for (const [p, text, mode = '100644'] of entries) {
      if (text === null) { g(['update-index', '--force-remove', p], w); continue; }
      const f = path.join(base, `ix-${branch.replace(/\//g, '-')}-${++n}`);
      fs.writeFileSync(f, text);
      g(['update-index', '--add', '--cacheinfo', `${mode},${g(['hash-object', '-w', f], w)},${p}`], w);
    }
    g(['commit', '-qm', branch], w);
    if (onto === 'main') g(['push', '-q', 'origin', `HEAD:main`], w);
    else {
      g(['push', '-q', 'origin', branch], w);
      write(path.join(old, 'docs/devteam/run/pr', `${branch}.md`), `# ${branch.replace('/', '-')}: x\n\n## One-way doors\n\nNone.\n`);
    }
    return g(['rev-parse', 'HEAD'], w);
  }
  return { P, FILES, said, refused, caseBlind, re, DAY, draft, world, checks, indexed, json, KIT, line, write, fixture, SUP };
}
