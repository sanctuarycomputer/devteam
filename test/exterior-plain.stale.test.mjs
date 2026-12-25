// kit-863: exterior-stale from git, and the heading forms refused and worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { EXT, EXTERIOR, lines, P, SELF, STRAT, withProject, world2 } from './lib/kit-1202-exterior-plain.mjs';
import { json, write } from './lib/kit.mjs';

test('S exterior-stale from git: the latest approving answer\'s commit, else the last commit changing the file on main', withProject('x-stale', {}, async (W, check) => {
  const stale = () => W.findings(['exterior-stale']).map((f) => [f.severity, f.subject, f.key]);
  const pair = () => `${W.blob(STRAT)}-${W.blob(SELF)}`;
  let q1;
  await check('S1 an approved plain exterior.md, landed: not stale; once the strategy moves, one exterior-stale per pair', () => {
    W.commitOn('ext', (w) => write(path.join(w, EXT), EXTERIOR));
    q1 = W.askAbout('ext');
    W.land('ext');
    assert.deepEqual(stale(), [], 'S1 fresh');
    W.onMain({ [STRAT]: `${world2('strategy.md')}\nA new aim.\n` });
    assert.deepEqual(stale(), [['low', 'exterior', pair()]], 'S1 one stale, keyed by the pair');
    assert.match(W.findings(['exterior-stale'])[0].detail, /drew from a strategy\.md main has moved on from/, 'S1 its detail');
    W.ok(['observe-metrics']);
    W.ok(['observe-metrics']);
    assert.equal(W.logLines().filter((x) => x.type === 'observation' && x.kind === 'exterior-stale').length, 1, 'S1 one observation per pair');
  });
  await check('S2 the Self moving makes it stale too, under a new pair', () => {
    const before = pair();
    W.onMain({ [SELF]: world2('self.md').replace('# ', '# The ') });
    assert.deepEqual(stale(), [['low', 'exterior', pair()]], 'S2 one stale');
    assert.notEqual(pair(), before, 'S2 a new pair');
  });
  await check('S3 a refused question never counts; the latest approving one does', () => {
    W.commitOn('again', (w) => write(path.join(w, `${P}/designs/note.md`), 'n\n'));
    W.askAbout('again', 'no');
    assert.equal(stale().length, 1, 'S3 the refused one pinning main\'s text at today\'s strategy counts for nothing');
    W.askAbout('again', 'yes');
    assert.deepEqual(stale(), [], 'S3 the latest approving one, at today\'s strategy and Self: not stale');
  });
  await check('S3b an approved draft that never landed is no base: its pinned blob is not main\'s', () => {
    W.onMain({ [STRAT]: `${world2('strategy.md')}\nA moved aim.\n` });
    assert.equal(stale().length, 1, 'S3b stale once the strategy moves');
    W.commitOn('later', (w) => write(path.join(w, EXT), EXTERIOR.replace('The most important come first.', 'The most important first, at the moved aim.')));
    W.askAbout('later');
    assert.equal(stale().length, 1, 'S3b the later approval, of a draft main lacks, drawn at today\'s strategy, counts for nothing');
  });
  await check('S3c a pin whose ref is not a full sha counts for nothing', () => {
    const head = W.g(['rev-parse', 'origin/main'], W.old);
    const q = 'q-20260105-000000001-supervisor';
    W.supLine({ id: q, type: 'question', op: 'new', kind: 'owner-decision', class: 'exterior-change', reasons: ['owner-only'], question: 'Approve this exterior (by hand)?', recommendation: 'yes', approves: ['chore-later'], links: [{ title: 'The exterior', path: EXT, ref: head.slice(0, 12), blob: W.blob(EXT) }] });
    W.answer(q);
    assert.equal(stale().length, 1, 'S3c main\'s own commit, named by 12 digits, is no base');
  });
  await check('S4 a squash merge: the pinned commit holds while this clone has it; once its branch is deleted and gone, the squash commit is the base (a strategy change made while the draft waited is missed); one more change is seen', () => {
    W.commitOn('sq', (w) => write(path.join(w, EXT), EXTERIOR.replace('The most important come first.', 'The most important come first; the rest follow.')));
    const a = W.g(['rev-parse', 'chore-sq'], W.old);
    W.askAbout('sq');
    W.onMain({ [STRAT]: `${world2('strategy.md')}\nA newer aim.\n` });
    W.land('sq', { squash: true });
    assert.equal(stale().length, 1, 'S4 the pinned commit\'s strategy is not main\'s: stale');
    W.g(['worktree', 'remove', '--force', W.wtOf('sq')], W.old);
    W.g(['branch', '-D', 'chore-sq'], W.old);
    W.g(['push', '-q', 'origin', '--delete', 'chore-sq'], W.old);
    W.g(['update-ref', '-d', 'refs/remotes/origin/chore-sq'], W.old);
    fs.rmSync(path.join(W.old, '.git/ORIG_HEAD'), { force: true });
    W.g(['reflog', 'expire', '--expire=now', '--all'], W.old);
    W.g(['gc', '-q', '--prune=now'], W.old);
    assert.throws(() => W.g(['cat-file', '-e', `${a}^{commit}`], W.old), undefined, 'S4 the pinned commit is gone');
    assert.deepEqual(stale(), [], 'S4 falls back to the squash commit, whose strategy is main\'s: the change made while it waited is missed, as the design says');
    W.onMain({ [STRAT]: `${world2('strategy.md')}\nThe newest aim.\n` });
    assert.equal(stale().length, 1, 'S4 a change after the squash commit is seen');
  });
  await check('S5 a shallow clone whose boundary is the last commit changing the file: unknown, nothing raised, and exterior check says so', () => {
    W.onMain({ [EXT]: EXTERIOR.replace('The most important come first.', 'Most important first.') }, 'exterior, by hand');
    W.onMain({ [STRAT]: `${world2('strategy.md')}\nAn aim after it.\n` }, 'strategy after it');
    const clone = path.join(W.base, 'shallow');
    execFileSync('git', ['clone', '-q', '--depth', '2', `file://${W.org}`, clone]);
    const r = W.run(['metrics', '--json'], clone);
    assert.equal(r.status, 0, r.text);
    assert.deepEqual(json(r.out).findings.filter((f) => f.kind === 'exterior-stale'), [], 'S5 nothing raised');
    const c = W.run(['exterior', 'check'], clone);
    assert.match(c.out, /^warn: exterior\.md: whether main's exterior\.md is stale is unknown: the last commit changing it, [0-9a-f]{12}, is this shallow clone's boundary/m, `S5 exterior check says so\n${c.out}`);
  });
}));

test('F3 exterior check, chore pr and check-pr refuse a heading of another form, worded as one', withProject('x-forms', {}, async (W, check) => {
  const FORMS_EXT = `${EXTERIOR}\n## Zorbly Labs\n\n<h3>Brindle</h3>\n`;
  await check('F3 exterior check: an error per heading, "(a heading)", exit 1; private: none', () => {
    for (const v of ['public', 'unknown']) {
      W.setVisibility(v);
      write(path.join(W.old, EXT), FORMS_EXT);
      const r = W.run(['exterior', 'check']);
      assert.equal(r.status, 1, `F3 ${v}: exterior check exits 1\n${r.text}`);
      for (const n of ['Zorbly Labs', 'Brindle']) assert.match(r.out, new RegExp(`^error: exterior\\.md: "${n}" \\(a heading\\) is not named in origin main's strategy\\.md or its dependency names`, 'm'), `F3 ${v}: "${n}" refused as a heading\n${r.out}`);
      assert.doesNotMatch(r.out, /\(a ### heading\)/, `F3 ${v}: not worded as a ### heading\n${r.out}`);
    }
    W.setVisibility('private');
    const r = W.run(['exterior', 'check']);
    assert.equal(r.status, 0, `F3 private: exterior check passes\n${r.text}`);
    fs.rmSync(path.join(W.old, EXT));
  });
  await check('F3 chore pr refuses them with every word named on the chore; nothing pushed', () => {
    W.setVisibility('public');
    const p = W.chorePr('forms', (w) => write(path.join(w, EXT), FORMS_EXT), ['--names-checked', 'Zorbly,Labs,Brindle']);
    assert.notEqual(p.status, 0, `F3 chore pr refuses\n${p.text}`);
    for (const n of ['Zorbly Labs', 'Brindle']) assert.match(p.text, new RegExp(`"${n}" \\(a heading\\)`), `F3 chore pr names "${n}"\n${p.text}`);
    assert.ok(!p.pushed(), 'F3 nothing pushed');
  });
  await check('F3 check-pr fails each on a public repo', () => {
    W.setVisibility('public');
    const sha = W.commitOn('forms2', (x) => write(path.join(x, EXT), FORMS_EXT));
    const c = W.checkPr('chore-forms2', sha);
    for (const n of ['Zorbly Labs', 'Brindle']) assert.match(lines(c.out, 'fail').join('\n'), new RegExp(`"${n}" \\(a heading\\)`), `F3 check-pr fails "${n}"\n${c.out}`);
  });
}));

test('F4 exterior-drift reads every heading form as the draft does', withProject('x-drift-forms', { exterior: `${world2('exterior.md')}\n<h2>Zorbly</h2>\n\n> #### Brindle\n` }, async (W, check) => {
  await check('F4 last known public: one exterior-drift per heading another form names, keyed by it', () => {
    W.record('public');
    const keys = W.findings(['exterior-drift']).map((f) => f.key).sort();
    assert.deepEqual(keys, ['brindle', 'zorbly'], 'F4 an <h2> and a #### in a block quote drift');
  });
}));

test('F7 a refused # or ## heading says to name it in the strategy or reword it, once', withProject('x-forms-once', {}, async (W, check) => {
  await check('F7 exterior check: one error per refused heading, with its fix', () => {
    W.setVisibility('public');
    write(path.join(W.old, EXT), `${EXTERIOR}\n## Zorbly Labs\n\nSome words.\n\n## Zorbly Labs\n`);
    const r = W.run(['exterior', 'check']);
    assert.equal(r.status, 1, `F7 exterior check exits 1\n${r.text}`);
    const got = r.out.split('\n').filter((l) => l.includes('"Zorbly Labs" (a heading)'));
    assert.equal(got.length, 1, `F7 one line for the heading written twice\n${r.out}`);
    assert.match(got[0], /name it in the strategy first, or reword it/, `F7 the line says to name it in the strategy or reword it\n${got[0]}`);
    fs.rmSync(path.join(W.old, EXT));
  });
  await check('F7 exterior check: a heading that is not plain text says so, once', () => {
    W.setVisibility('public');
    write(path.join(W.old, EXT), `${EXTERIOR}\n## our ~~old~~ rivals\n\nSome words.\n\n## our ~~old~~ rivals\n`);
    const r = W.run(['exterior', 'check']);
    assert.equal(r.status, 1, `F7 exterior check exits 1\n${r.text}`);
    const got = r.out.split('\n').filter((l) => l.includes('"our ~~old~~ rivals" (a heading)'));
    assert.equal(got.length, 1, `F7 one line for the heading written twice\n${r.out}`);
    assert.match(got[0], /a top-level heading must be plain text; put options, placeholders and markup in backticks/, `F7 the line says a top-level heading must be plain text, and how to fix it\n${got[0]}`);
    assert.doesNotMatch(got[0], /name it in the strategy first/, `F7 not the names rule's fix\n${got[0]}`);
    fs.rmSync(path.join(W.old, EXT));
  });
}));
