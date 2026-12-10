// The idle question (kit-177): carrying out a "Drop it" (row C1b, chore drop --approved).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { D, ago, chores } from './fixtures/chore-idle/lib.mjs';

test('kit-177: carrying out "Drop it"', async (t) => {
  const C = chores('cidle-drop');
  C.set({ chore_idle_open: 50 });

  await t.test('X1: the owner\'s Drop it, with a PR: close it first; the drop is refused while it is open, then ends the move and leaves the branch on origin', () => {
    C.branch('p', 5);
    const f = C.pr('p', 5);
    C.tick();
    const Q = C.ok(['chore', 'ask', 'p']);
    C.no(['chore', 'drop', 'p', '--approved', Q], /is not an answered question/);
    C.owner(['answer', Q, '--choice', 'Drop it']);
    const m = C.one('p');
    assert.deepEqual([m.move, m.words, m.holder, m.ref], ['apply-drop', 'Apply your answer: drop it', 'supervisor', { kind: 'q', id: Q }]);
    assert.equal(m.command, `rm docs/devteam/run/pr/chore-p.md, then chore drop p --approved ${Q}`);
    C.no(['chore', 'ask', 'p'], /says drop it: carry that out/);
    C.no(['chore', 'drop', 'p', '--approved', Q], /open PR, run\/pr\/chore-p\.md: close it first/);
    assert.equal(C.drops().length, 0, 'while C1b stands the chore is not dropped');
    C.tick();
    assert.equal(C.one('p').move, 'apply-drop', 'and stays an open chore at the next tick');
    fs.rmSync(f);
    C.tick();
    assert.equal(C.one('p').command, `chore drop p --approved ${Q}`);
    C.no(['chore', 'drop', 'p', '--approved', Q, '--reason', 'became chore-other'], /names chore-other/);
    C.ok(['chore', 'drop', 'p', '--approved', Q]);
    const [d] = C.drops();
    assert.deepEqual([d.class, d.authority, d.approved_by, d.refs], ['chore-drop', 'answer', Q, ['chore-p']]);
    C.tick();
    assert.deepEqual(C.moves().filter((x) => x.subject === 'chore:p'), [], 'the move ended');
    assert.match(C.g(['ls-remote', 'origin', 'refs/heads/chore-p'], C.old), /refs\/heads\/chore-p$/, 'the branch is on origin');
  });

  await t.test('X2: the applied default, after its deadline: authority default', () => {
    C.branch('d', 6);
    const Q = C.idleQ('chore-d', 2 * D);
    C.tick();
    assert.equal(C.one('d').move, 'answer-question');
    C.ok(['answer', Q, '--defaulted']);
    assert.equal(C.one('d').move, 'apply-drop');
    C.ok(['chore', 'drop', 'd', '--approved', Q]);
    const d = C.drops().at(-1);
    assert.deepEqual([d.authority, d.approved_by], ['default', Q]);
    assert.match(d.what, /: idle, and its question went unanswered: the default, Drop it$/);
    C.ok(['act', '--decision', d.id, '--refs', 'chore-d', '--', 'x']); // decisionAuthorityGap accepts it
  });

  await t.test('X3: a plain chore drop needs no question', () => {
    C.branch('plain', 5);
    C.ok(['chore', 'drop', 'plain', '--reason', 'not needed']);
    const d = C.drops().at(-1);
    assert.deepEqual([d.authority, d.approved_by], ['constitution', undefined]);
  });

  await t.test('X4: with GitHub: the PR named by number, a fork\'s left out, and no drop while gh can\'t say', () => {
    C.branch('gh', 5);
    const Q = C.idleQ('chore-gh', 2 * D);
    C.answer(Q, 'Drop it', D);
    const bin = path.join(C.F.base, 'fakegh');
    const list = path.join(bin, 'open.json');
    const pr = (number, isCrossRepository) => ({ number, url: `https://github.com/o/r/pull/${number}`, headRefName: 'chore-gh', createdAt: ago(5 * D), isCrossRepository });
    write(path.join(bin, 'gh'), `#!/bin/sh\n[ -f "${bin}/FAIL" ] && exit 1\ncase "$*" in\n  "pr list --state open "*) cat "${list}" ;;\n  "pr list --state closed "*) echo "[]" ;;\n  *) exit 1 ;;\nesac\n`);
    fs.chmodSync(path.join(bin, 'gh'), 0o755);
    write(list, JSON.stringify([pr(8, true), pr(7, false)]));
    const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    C.g(['fetch', '-q', 'origin'], C.old);
    C.g(['merge', '-q', '--ff-only', 'origin/main'], C.old);
    C.set({ chore_idle_open: 50 }, 'github');
    C.g(['commit', '-qam', 'forge github'], C.old);
    C.g(['push', '-q', 'origin', 'main'], C.old);
    C.tick(env);
    assert.equal(C.one('gh', C.moves(env)).command, `gh pr close 7, then chore drop gh --approved ${Q}`);
    C.no(['chore', 'drop', 'gh', '--approved', Q], /open PR, #7 \(https:\/\/github\.com\/o\/r\/pull\/7\): close it first/, env);
    write(path.join(bin, 'FAIL'), '');
    C.no(['chore', 'drop', 'gh', '--approved', Q], /couldn't list/, env);
    fs.rmSync(path.join(bin, 'FAIL'));
    write(list, JSON.stringify([pr(8, true)]));
    C.ok(['chore', 'drop', 'gh', '--approved', Q], env);
    // chore ask with GitHub's times (no milliseconds), the PR opened after the last commit
    C.branch('ghask', 6);
    write(list, JSON.stringify([{ ...pr(9, false), headRefName: 'chore-ghask', createdAt: `${ago(5 * D).slice(0, 19)}Z` }]));
    C.tick(env);
    write(path.join(bin, 'FAIL'), '');
    C.no(['chore', 'ask', 'ghask'], /couldn't list its PRs/, env);
    fs.rmSync(path.join(bin, 'FAIL'));
    const asked = C.q(C.ok(['chore', 'ask', 'ghask'], env));
    assert.equal(asked.recommendation, 'Land it');
    // landed since: nothing to drop
    C.branch('in', 5);
    const I = C.idleQ('chore-in', 2 * D);
    C.answer(I, 'Drop it', D);
    C.g(['push', '-q', 'origin', '+chore-in:main'], C.old);
    C.g(['fetch', '-q', 'origin'], C.old);
    C.no(['chore', 'drop', 'in', '--approved', I], /is merged at .*nothing to drop/, env);
    assert.match(asked.context, /- PR: open, https:\/\/github\.com\/o\/r\/pull\/9\./);
  });
});
