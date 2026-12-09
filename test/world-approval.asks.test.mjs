// The owner approves each version of project/self.md and project/exterior.md as with the strategy
// (kit-138): ask pins the draft's text and names its one chore, and check-pr and merge land a change
// to either file only under the owner's answered question of that file's own class.
// This part: ask about self.md and exterior.md, one PR one --approved, the rules say it, and kit-773 ask on a same-named tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { FILES, refused, re, world, json, KIT, write, SUP } = await setup();

// this part: ask about self.md and exterior.md
const PART = ['self', 'exterior'];
for (const k of ['self', 'exterior']) {
  if (!PART.includes(k)) continue;
  const { rel, cls } = FILES[k];
  const otherK = k === 'self' ? 'exterior' : 'self';
  const twinRel = rel.replace(`${k}.md`, `${k.toUpperCase()}.md`);

  test(`ask about ${rel}: it pins the draft and names exactly its one chore; no default`, () => {
    const W = world(`wa-${k}-ask`);
    const { chore, askRun, ok, old, g, link } = W;
    try {
      const head = chore('s', (w) => write(path.join(w, rel), `# ${k}\n\nDraft.\n`));
      chore('t', (w) => write(path.join(w, rel), `# ${k}\n\nAnother draft.\n`));
      assert.match(askRun(k, 's', { approves: null }).err, new RegExp(`a ${cls} question names its chore: --approves chore-<slug>`), 'DW2 --approves missing');
      assert.match(askRun(k, 's', { approves: 'chore-t' }).err, /--approves chore-t: the link pins the draft on chore-s/, 'DW2 another chore');
      assert.match(askRun(k, 's', { approves: 'chore-s,chore-t' }).err, new RegExp(`a ${cls} question approves exactly one act`), 'DW2 more acts');
      assert.match(askRun(k, 's', { approves: 'plan-billing' }).err, new RegExp(`a ${cls} question approves exactly one act, the chore chore-<slug>`), 'DW2 not a chore');
      assert.match(askRun(k, 's', { links: [link(k, head)] }).err, /--approves chore-s: the link pins the draft on /, 'DW2 a commit, not the chore\'s branch');
      assert.match(askRun(k, 's', { links: null }).err, new RegExp(`a ${cls} question links the draft it asks about`), 'DW2 no link');
      assert.match(askRun(k, 's', { links: [{ title: 'x', path: rel }] }).err, new RegExp(`a ${cls} question links the draft it asks about`), 'DW2 link with no ref');
      assert.match(askRun(k, 'nope', { links: [link(k, 'chore-nope')] }).err, /commit the draft to its branch first/, 'DW2 no draft there');
      assert.match(askRun(k, 's', { more: ['--default', 'yes', '--deadline', '2099-01-01T00:00:00Z'] }).err, new RegExp(`${cls} is the owner's \\(constitution\\.md §1\\): no --default`), 'DW2 no default');
      const r = askRun(k, 's');
      assert.equal(r.status, 0, r.err);
      const q = json(ok(old, ['questions', '--id', r.out.trim(), '--json']))[0];
      assert.deepEqual(q.approves, ['chore-s'], 'DW2 approves is exactly the chore, the field next-moves\' C1 reads');
      assert.equal(q.links[0].ref, head, 'DW2 the link names the commit');
      assert.equal(q.links[0].blob, g(['rev-parse', `chore-s:${rel}`], old), 'DW2 the draft\'s blob is pinned');
      // every other class keeps the two-act rule
      assert.match(askRun('strategy', 's', { approves: 'chore-s', links: [] }).err, /--approves names two or more acts/, 'DW2 other classes unchanged');
      // and so does a question of no class, or a ladder class, naming one act (a-20261122-095055213-supervisor)
      assert.match(askRun('strategy', 's', { cls: null, approves: 'chore-s', links: [] }).err, /--approves names two or more acts/, 'DW2 a classless one-act question is refused');
      assert.match(W.run(old, ['ask', '--question', 'Ship it later?', '--recommendation', 'yes', '--class', 'release-scope', '--reasons', 'below-rung', '--no-default', 'the test waits', '--approves', 'chore-s'], SUP).err, /--approves names two or more acts/, 'DW2 a release-scope one-act question is refused');
    } finally { W.done(); }
  });
}

test('one PR, one --approved: a PR changing two of strategy.md, self.md and exterior.md is refused, naming the file left unapproved', () => {
  const W = world('wa-pairs');
  const { chore, merge, checkPr, answered } = W;
  try {
    // the strategy at check-pr with no answer: a warning, the exit unchanged (ruling A)
    const sSha = chore('strategy-only', (w) => write(path.join(w, FILES.strategy.rel), '# Strategy\n\nW1 is revenue.\n'));
    const s0 = checkPr('chore-strategy-only', sSha);
    assert.match(s0.text, /warn: changes docs\/devteam\/project\/strategy\.md: the strategy is the owner's/, 'DW1 strategy at check-pr warns');
    assert.equal(s0.status, W.baseline(), 'DW1 strategy at check-pr: exit unchanged');
    for (const [x, y] of [['strategy', 'self'], ['strategy', 'exterior'], ['self', 'exterior']]) {
      const slug = `${x}-${y}`;
      const sha = chore(slug, (w) => { write(path.join(w, FILES[x].rel), `# ${x}\n\nBoth (${slug}).\n`); write(path.join(w, FILES[y].rel), `# ${y}\n\nBoth (${slug}).\n`); });
      for (const [by, left] of [[x, y], [y, x]]) {
        const q = answered(by, slug);
        const m = merge(slug, q);
        assert.notEqual(m.status, 0, `${slug} under ${FILES[by].cls}`);
        assert.match(m.text, new RegExp(`is a ${FILES[by].cls} question; changing ${re(FILES[left].rel)} needs an answered ${FILES[left].cls} question`), `DW1 ${slug} under ${FILES[by].cls}, merge`);
        refused(checkPr(`chore-${slug}`, sha, q), new RegExp(`changing ${re(FILES[left].rel)} needs an answered ${FILES[left].cls} question`), `DW1 ${slug} under ${FILES[by].cls}, check-pr`);
      }
    }
  } finally { W.done(); }
});

test('the rules say it: owner_only, the authority rows, the pinned link\'s description and supervisor.md', () => {
  const C = cliRead(fs.readFileSync, fs, path.join(KIT, 'governance/constitution.md'), 'utf8');
  const L = json(/`{3}json devteam\s*\n([\s\S]*?)\n`{3}/.exec(C)[1]);
  for (const c of ['self-change', 'exterior-change', 'strategy-change']) assert.ok(L.owner_only.includes(c), `DW3 ${c} is owner_only`);
  for (const [f, c] of [['self.md', 'self-change'], ['exterior.md', 'exterior-change']]) assert.ok(C.split('\n').some((l) => l.startsWith('| ') && l.includes(`\`project/${f}\``) && l.includes('| owner |') && l.includes(`\`${c}\``)), `DW3 an authority row for project/${f}`);
  const S = json(cliRead(fs.readFileSync, fs, path.join(KIT, 'schema/log.schema.json'), 'utf8'));
  const blob = JSON.stringify(S).match(/"blob":\{"type":"string","pattern":"[^"]*","description":"([^"]*)"/)[1];
  for (const w of ['strategy-change', 'self-change', 'exterior-change', 'project/self.md', 'project/exterior.md']) assert.ok(blob.includes(w), `DW3 the pinned link's description names ${w}`);
  const sup = cliRead(fs.readFileSync, fs, path.join(KIT, 'process/supervisor.md'), 'utf8');
  const sec = /\n### Self and exterior changes\n([\s\S]*?)(?=\n## )/.exec(sup)?.[1];
  assert.ok(sec, 'DW4 supervisor.md has ### Self and exterior changes');
  assert.ok(sup.indexOf('### Self and exterior changes') > sup.indexOf('## 6. Questions to the owner') && sup.indexOf('### Self and exterior changes') < sup.indexOf('## 7.'), 'DW4 at the end of §6');
  for (const w of ['--approves chore-<slug>', 'public', 'separate PRs', 'self-change', 'exterior-change', 'branch', '--approved']) assert.ok(sec.includes(w), `DW4 the section says ${w}`);
});

test('kit-773: ask pins the draft on the chore\'s branch when a tag has the same name', () => {
  const W = world('wa-ask-tag');
  const { chore, askRun, ok, old, g } = W;
  try {
    const rel = FILES.self.rel;
    chore('s', (w) => write(path.join(w, rel), '# self\n\nThe branch\'s draft.\n'));
    const other = chore('t', (w) => write(path.join(w, rel), '# self\n\nThe tag\'s text.\n'));
    g(['tag', 'chore-s', other], old);
    const r = askRun('self', 's');
    assert.equal(r.status, 0, r.err);
    const q = json(ok(old, ['questions', '--id', r.out.trim(), '--json']))[0];
    assert.equal(q.links[0].blob, g(['rev-parse', `refs/heads/chore-s:${rel}`], old), 'kit-773 DW3 a same-named tag: the pin is the branch\'s draft');
  } finally { W.done(); }
});
