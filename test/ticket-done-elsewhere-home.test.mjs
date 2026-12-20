// A linked repo's ticket whose records are kept in home and whose work is those records alone (a
// spike: no commit of its own in its repo) is closed by its own records PR in home:
// `ticket done-elsewhere <id> --records-pr <n> --reason r`. The close is checked against home's
// GitHub record of that PR (gh stubbed): merged into home's main by GitHub from ticket/<id>, changing
// only the ticket's records folder, an approving final among them, and no commit on the repo's
// ticket/<id> beyond its main. Closed, it reads landed at home's merge commit everywhere a close
// done elsewhere does (status, its dependents, moves), and ticket set reopens it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, review, write } from './lib/kit.mjs';
import { homeRecords, readyInHome, recordsFixture, SUP } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ID = 'console-10-spike';
const FOLDER = `docs/devteam/project/tickets/${ID}/`;

// A gh first on PATH that answers `pr view <n> --json …` from gh.json ({ n: { state, head, sha, base, merge } }).
function stubGh(F) {
  const bin = path.join(F.base, 'bin');
  const file = path.join(F.base, 'gh.json');
  write(path.join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs');
const a = process.argv.slice(2);
const prs = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, 'utf8'));
if (a[0] === 'pr' && a[1] === 'view' && prs[a[2]]) { const p = prs[a[2]]; process.stdout.write(JSON.stringify({ state: p.state, mergeCommit: p.merge ? { oid: p.merge } : null, headRefName: p.head, headRefOid: p.sha, baseRefName: p.base, isCrossRepository: !!p.fork })); process.exit(0); }
process.exit(1);
`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const prs = {};
  fs.writeFileSync(file, '{}');
  return {
    env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    pr: (n, p) => { prs[n] = { state: 'MERGED', base: 'main', ...p }; fs.writeFileSync(file, JSON.stringify(prs)); },
  };
}

// home's branch merged into home's main as GitHub merges a PR: a merge commit whose second parent is
// the head, committed by GitHub, pushed. Its sha.
function githubMerge(F, n, branch, head) {
  const { g, old } = F;
  g(['-c', 'committer.name=GitHub', '-c', 'committer.email=noreply@github.com', 'merge', '--no-ff', '-q', '-m', `Merge pull request #${n} from o/${branch}`, head], old);
  g(['push', '-q', 'origin', 'main'], old);
  return g(['rev-parse', 'HEAD'], old);
}

// home on GitHub; the spike (records-only touches) in console, a ticket that depends on it, and the
// spike's records on home's ticket/<id>: a spec and findings, then a final approving them.
function setup(name) {
  const F = recordsFixture(name);
  const { old, g, runIn, ticket } = F;
  F.edit((j) => { j.forge = 'github'; });
  g(['commit', '-qam', 'home on github'], old); g(['push', '-q', 'origin', 'main'], old);
  const gh = stubGh(F);
  ticket(ID, { kind: 'spike', touches: [FOLDER] });
  ticket('console-11-after', { depends_on: [ID] });
  const rec = homeRecords(F, ID, { 'spec.md': '# spec\n', 'findings.md': '# findings\n' });
  const head = homeRecords(F, ID, { 'reviews/final-1.md': `- Records: ${rec.sha}\n${review('reviewer-b', rec.sha)}` }).sha;
  const close = (...a) => runIn(old, ['ticket', 'done-elsewhere', ID, ...a, '--reason', 'its findings are its records'], SUP, gh.env);
  return { F, gh, head, close };
}

test('records-pr: a records-only ticket closes by its own records PR, merged in home, and reads landed there', () => {
  const { F, gh, head, close } = setup('de-home-closes');
  const { old, okIn } = F;
  const row = (s, x) => (s.tickets ?? s).find((t) => t.id === x);
  const status = () => json(okIn(old, ['status', '--json'], SUP, gh.env));
  try {
    const merged = githubMerge(F, 7, `ticket/${ID}`, head);
    gh.pr(7, { head: `ticket/${ID}`, sha: head, merge: merged });
    // its worker done, as kit-1721 s was: the moves ask to merge it, which merge can never do
    okIn(path.join(old, ".worktrees", `records-${ID}`), ["phase", "done"], { DEVTEAM_ROLE: "worker", DEVTEAM_TICKET: ID });
    const asksMerge = () => JSON.stringify(json(okIn(old, ["moves", "--json"], SUP, gh.env))).includes(`"merge ${ID}"`);
    assert.equal(asksMerge(), true, "before the close a move asks to merge it");
    const r = close('--records-pr', '7');
    assert.equal(r.status, 0, `its own merged records PR closes it: ${r.err}`);
    assert.ok(r.out.startsWith(`closed ${ID} as done elsewhere at ${merged.slice(0, 12)}; console-11-after no longer waits on it`), r.out);
    assert.match(r.out, new RegExp(`landed by home's records PR #7 from ticket/${ID}`));
    const s = status();
    const t = row(s, ID);
    assert.equal(t.stage, 'merged');
    assert.equal(t.merge_sha, merged);
    assert.equal(t.done_elsewhere.repo, 'home');
    assert.equal(t.records_landed, undefined, 'records in home and code not merged no longer');
    assert.equal(row(s, 'console-11-after').deps_merged, true, 'its dependent no longer waits');
    assert.equal(asksMerge(), false, 'no move asks to merge it');
    okIn(old, ['ticket', 'set', ID, '--json', '{"done_elsewhere": null}'], SUP, gh.env);
    assert.equal(row(status(), ID).merge_sha, null, 'reopened, it reads open again');
  } finally {
    fs.rmSync(F.base, { recursive: true, force: true });
  }
});

test('records-pr: an open records PR closes nothing', () => {
  const { F, gh, head, close } = setup('de-home-open');
  try {
    gh.pr(8, { state: 'OPEN', head: `ticket/${ID}`, sha: head, merge: null });
    const r = close('--records-pr', '8');
    assert.notEqual(r.status, 0, `an open records PR closes nothing: ${r.out}`);
    assert.match(r.err, /home's PR #8 is open, not merged/);
  } finally {
    fs.rmSync(F.base, { recursive: true, force: true });
  }
});

test('records-pr: a PR merged from another branch is no records PR of the ticket', () => {
  const { F, gh, close } = setup('de-home-other');
  const { old, g } = F;
  try {
    g(['checkout', '-qb', 'chore-x', 'main'], old);
    write(path.join(old, `${FOLDER}notes.md`), 'n\n'); g(['add', '-A'], old); g(['commit', '-qm', 'x'], old);
    const x = g(['rev-parse', 'HEAD'], old);
    g(['push', '-q', 'origin', 'chore-x'], old); g(['checkout', '-q', 'main'], old);
    gh.pr(9, { head: 'chore-x', sha: x, merge: githubMerge(F, 9, 'chore-x', x) });
    const r = close('--records-pr', '9');
    assert.notEqual(r.status, 0, `another branch's PR closes nothing: ${r.out}`);
    assert.match(r.err, new RegExp(`home's PR #9 is from chore-x, not ticket/${ID}: a records-only close takes the ticket's own records PR`));
  } finally {
    fs.rmSync(F.base, { recursive: true, force: true });
  }
});

test('records-pr: what a records-only close refuses, each with its reason, and nothing is closed', () => {
  const F = recordsFixture('de-home-refusals');
  const { old, g, okIn, runIn, ticket } = F;
  try {
    F.edit((j) => { j.forge = 'github'; });
    g(['commit', '-qam', 'home on github'], old); g(['push', '-q', 'origin', 'main'], old);
    const gh = stubGh(F);
    const folder = (id) => `docs/devteam/project/tickets/${id}/`;
    // a records-only ticket with its records on home's ticket/<id>, the last commit a final with this verdict
    const spike = (id, { verdict = 'APPROVE', extra = {}, touches = [folder(id)] } = {}) => {
      ticket(id, { kind: 'spike', touches });
      const rec = homeRecords(F, id, { 'spec.md': '# spec\n', ...extra });
      return homeRecords(F, id, { 'reviews/final-1.md': `- Records: ${rec.sha}\n${review('reviewer-b', rec.sha).replace('Verdict: APPROVE', `Verdict: ${verdict}`)}` }).sha;
    };
    const merge = (n, id, head) => { const m = githubMerge(F, n, `ticket/${id}`, head); gh.pr(n, { head: `ticket/${id}`, sha: head, merge: m }); return m; };
    const refuses = (id, n, why) => {
      const r = runIn(old, ['ticket', 'done-elsewhere', id, '--records-pr', String(n), '--reason', 'x'], SUP, gh.env);
      assert.notEqual(r.status, 0, `${id} #${n} should be refused: ${r.out}`);
      assert.match(r.err, why);
    };

    // two kinds of evidence, or a number that is none
    ticket("console-23-nopr", { kind: "spike", touches: [folder("console-23-nopr")] });
    const two = runIn(old, ["ticket", "done-elsewhere", "console-23-nopr", "--commit", "abc1234", "--records-pr", "1", "--reason", "x"], SUP, gh.env);
    assert.match(two.err, /name one piece of evidence, the commit on main that did its work \(--commit <sha>\), the merged PR \(--pr <n>\), or, for a ticket whose work is only its records in home, its records PR merged there \(--records-pr <n>\)/);
    refuses("console-23-nopr", "x7", /--records-pr x7 is no PR number/);
    // the ticket's repo keeps its records (companion has no records: "home")
    ticket('companion-20-own', { kind: 'spike', touches: [folder('companion-20-own')] });
    refuses('companion-20-own', 1, /companion-20-own keeps its records in companion, not home: --records-pr is for a ticket whose records are in home/);
    // touches beyond its records folder
    merge(21, 'console-21-code', spike('console-21-code', { touches: ['src/**', folder('console-21-code')] }));
    refuses('console-21-code', 21, /console-21-code touches src\/\*\* in console, beyond its records: work its records alone don't carry; land it with merge console-21-code/);
    // a commit of its own on its repo's ticket/<id>
    merge(22, 'console-22-ahead', spike('console-22-ahead'));
    const w = path.join(F.base, 'console-22');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-22-ahead', w, 'origin/trunk'], F.console);
    write(path.join(w, 'src/x.js'), 'x\n'); g(['add', '-A'], w); g(['commit', '-qm', 'code'], w); g(['push', '-q', 'origin', 'ticket/console-22-ahead'], w);
    refuses('console-22-ahead', 22, /console's ticket\/console-22-ahead has 1 commit not on its trunk: land them with merge console-22-ahead/);
    // gh has no such PR
    homeRecords(F, 'console-23-nopr', { 'spec.md': '# spec\n' });
    refuses('console-23-nopr', 23, /gh could not read home's PR #23/);
    // merged into another base
    const h24 = spike('console-24-base');
    gh.pr(24, { head: 'ticket/console-24-base', sha: h24, merge: githubMerge(F, 24, 'ticket/console-24-base', h24), base: 'release' });
    refuses('console-24-base', 24, /home's PR #24 was merged into release, not main/);
    // a merge commit GitHub has that is not on home's main here
    const h25 = spike('console-25-away');
    // GitHub's merge of it, made here on a side branch: a real commit, never on home's main
    g(['checkout', '-qb', 'side-25', 'main'], old);
    g(['-c', 'committer.name=GitHub', '-c', 'committer.email=noreply@github.com', 'merge', '--no-ff', '-q', '-m', 'Merge pull request #25 from o/ticket/console-25-away', h25], old);
    const m25 = g(['rev-parse', 'HEAD'], old);
    g(['checkout', '-q', 'main'], old);
    gh.pr(25, { head: 'ticket/console-25-away', sha: h25, merge: m25 });
    refuses('console-25-away', 25, new RegExp(`home's PR #25's merge commit ${m25.slice(0, 12)} is not on home's main here`));
    // and one GitHub names that is no commit here at all
    gh.pr(30, { head: 'ticket/console-25-away', sha: h25, merge: 'f'.repeat(40) });
    refuses('console-25-away', 30, /home's PR #30's merge commit ffffffffffff is not on home's main here/);
    // landed by a merge GitHub didn't make (its committer is not GitHub)
    const h26 = spike('console-26-push');
    g(['merge', '--no-ff', '-q', '-m', 'Merge pull request #26 from o/ticket/console-26-push', h26], old); g(['push', '-q', 'origin', 'main'], old);
    gh.pr(26, { head: 'ticket/console-26-push', sha: h26, merge: g(['rev-parse', 'HEAD'], old) });
    refuses('console-26-push', 26, /home's PR #26's merge commit [0-9a-f]{12} is not GitHub's merge of its head/);
    // files outside its records folder
    merge(27, 'console-27-wide', spike('console-27-wide', { extra: {} }) && (() => { const rw = path.join(old, '.worktrees', 'records-console-27-wide'); write(path.join(rw, 'README.md'), 'wide\n'); g(['add', '-A'], rw); g(['commit', '-qm', 'wide'], rw); g(['push', '-q', 'origin', 'ticket/console-27-wide'], rw); return g(['rev-parse', 'HEAD'], rw); })());
    refuses('console-27-wide', 27, /home's PR #27 changed README\.md outside console-27-wide's records folder/);
    // home's own ticket: its records PR is its own work, for merge
    ticket('api-31-home', { kind: 'spike', touches: [folder('api-31-home')] });
    refuses('api-31-home', 31, /api-31-home is home's own ticket: its records are its own work, so land it with merge api-31-home/);
    // no final review at all among the records
    ticket('console-32-nofinal', { kind: 'spike', touches: [folder('console-32-nofinal')] });
    merge(32, 'console-32-nofinal', homeRecords(F, 'console-32-nofinal', { 'spec.md': '# spec\n' }).sha);
    refuses('console-32-nofinal', 32, /home's PR #32 holds no approving final review of console-32-nofinal at [0-9a-f]{12}/);
    // no approving final
    merge(28, 'console-28-changes', spike('console-28-changes', { verdict: 'CHANGES' }));
    refuses('console-28-changes', 28, /home's PR #28 holds no approving final review of console-28-changes at [0-9a-f]{12}/);
    // a fork's branch of the same name, merged by GitHub into home's main
    const h33 = spike('console-33-fork');
    gh.pr(33, { head: 'ticket/console-33-fork', sha: h33, merge: githubMerge(F, 33, 'ticket/console-33-fork', h33), fork: true });
    refuses('console-33-fork', 33, /home's PR #33 is from a fork, not home's own ticket\/console-33-fork: a records-only close takes the ticket's own records PR/);
    // squashed: the finals are read as they landed on main, not at the PR's head (its head approves, the squash doesn't)
    const h34 = spike('console-34-squash');
    g(['checkout', '-q', h34, '--', folder('console-34-squash')], old);
    const f34 = path.join(old, folder('console-34-squash'), 'reviews', 'final-1.md');
    write(f34, cliRead(fs.readFileSync, fs, f34, 'utf8').replace('Verdict: APPROVE', 'Verdict: CHANGES'));
    g(['add', '-A'], old);
    g(['-c', 'committer.name=GitHub', '-c', 'committer.email=noreply@github.com', 'commit', '-qm', 'console-34-squash (#34)'], old);
    g(['push', '-q', 'origin', 'main'], old);
    const m34 = g(['rev-parse', 'HEAD'], old);
    gh.pr(34, { head: 'ticket/console-34-squash', sha: h34, merge: m34 });
    refuses('console-34-squash', 34, new RegExp(`home's PR #34 holds no approving final review of console-34-squash at ${m34.slice(0, 12)}`));
    // home not on GitHub: no PR to read
    merge(29, 'console-29-git', spike('console-29-git'));
    F.edit((j) => { j.forge = 'git'; });
    g(['commit', '-qam', 'home on git'], old); g(['push', '-q', 'origin', 'main'], old);
    refuses('console-29-git', 29, /home's forge is git: there is no records PR to read/);

    const rows = json(okIn(old, ['status', '--json'], SUP, gh.env));
    const closed = (rows.tickets ?? rows).filter((t) => t.done_elsewhere || (t.merge_sha && /^(console|companion)-[23]\d-/.test(t.id))).map((t) => t.id);
    assert.deepEqual(closed, [], 'nothing was closed');
  } finally {
    fs.rmSync(F.base, { recursive: true, force: true });
  }
});

test('records-pr: a close whose merge commit leaves home\'s main reads open again, and the finding names home\'s main', () => {
  const { F, gh, head, close } = setup('de-home-gone');
  const { old, g, okIn } = F;
  try {
    const merged = githubMerge(F, 7, `ticket/${ID}`, head);
    gh.pr(7, { head: `ticket/${ID}`, sha: head, merge: merged });
    assert.equal(close('--records-pr', '7').status, 0);
    const readyIds = () => json(okIn(old, ['ready', '--json'], SUP, gh.env)).ready.map((r) => r.id);
    assert.ok(!readyIds().includes(ID), 'closed, it is no open work');
    g(['reset', '-q', '--hard', `${merged}^`], old);
    g(['push', '-q', '--force', 'origin', 'main'], old);
    assert.ok(readyIds().includes(ID), 'its commit gone from home\'s main, it is open work again');
    const gone = json(okIn(old, ['metrics', '--json'], SUP, gh.env)).findings.find((f) => f.kind === 'done-elsewhere-gone');
    assert.equal(gone?.subject, ID);
    assert.match(gone.detail, new RegExp(`^closed as done elsewhere at ${merged.slice(0, 12)}, which is no longer on home's main`));
    assert.match(JSON.stringify(gone), new RegExp(`ticket done-elsewhere ${ID} --records-pr <n> --reason`));
  } finally {
    fs.rmSync(F.base, { recursive: true, force: true });
  }
});

test("a linked repo's ticket closed by --commit still reads on its own repo's main, as before", () => {
  const F = recordsFixture('de-home-linked-commit');
  const { old, g, okIn, runIn, ticket } = F;
  try {
    readyInHome(F, 'console-40-other');
    okIn(old, ['merge', 'console-40-other'], SUP);
    g(['fetch', '-q', 'origin'], F.console);
    const landed = g(['rev-parse', 'origin/trunk'], F.console);
    ticket('console-41-same', { touches: ['src/same/**'] });
    const r = runIn(old, ['ticket', 'done-elsewhere', 'console-41-same', '--commit', landed, '--reason', 'its work came with console-40-other'], SUP);
    assert.equal(r.status, 0, r.err);
    const s = json(okIn(old, ['status', '--json'], SUP));
    const t = (s.tickets ?? s).find((x) => x.id === 'console-41-same');
    assert.equal(t.merge_sha, landed, "closed at console's commit, read on console's main");
    assert.equal(t.done_elsewhere.repo, undefined, 'no repo on a close in its own repo');
  } finally {
    fs.rmSync(F.base, { recursive: true, force: true });
  }
});
