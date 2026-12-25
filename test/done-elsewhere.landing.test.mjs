// ticket done-elsewhere takes only evidence that a recognised landing, not the ticket's own, brought to
// main (PR #1084's finals C, E and F): another ticket's or a chore's merge in the log, or a PR that
// GitHub has merged into main from another branch. A push, a cherry-pick and the ticket's own PR
// (merged, squashed or rebased) are refused; when gh can't answer, only the log can explain the commit;
// and what ticket/<id> itself holds never decides. On a GitHub project that merges and one that
// squashes, gh stubbed. Each assertion here is one a mutant of its condition turned red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mergeAct } from './lib/done-elsewhere.mjs';
import { fleetFixture, json, multiFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

// A gh first on PATH that answers from F.gh.prs ({ n: { head, sha, base, state, merge, commits } }) as GitHub
// does: pr view <n> --json, and api repos/{owner}/{repo}/commits/<sha>/pulls. down: every call fails.
function stubGh(F) {
  const bin = path.join(F.base, 'bin');
  const file = path.join(F.base, 'gh.json');
  const calls = path.join(F.base, 'gh-calls.log');
  write(path.join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs');
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ a, repo: process.env.GH_REPO ?? null }) + '\\n');
const { down, prs } = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, 'utf8'));
const say = (o) => { process.stdout.write(JSON.stringify(o)); process.exit(0); };
if (down) process.exit(1);
if (a[0] === 'pr' && a[1] === 'view' && prs[a[2]]) { const p = prs[a[2]]; say({ state: p.state, mergeCommit: p.merge ? { oid: p.merge } : null, headRefName: p.head, headRefOid: p.sha, baseRefName: p.base }); }
const m = a[0] === 'api' && !a.includes('-R') && /^repos\\/\\{owner\\}\\/\\{repo\\}\\/commits\\/([0-9a-f]{40})\\/pulls$/.exec(a[1]);
if (m) say(Object.entries(prs).filter(([, p]) => p.commits.includes(m[1])).map(([n, p]) => ({ number: Number(n), state: p.state === 'OPEN' ? 'open' : 'closed', merged_at: p.state === 'MERGED' ? '2026-12-01T00:00:00Z' : null, merge_commit_sha: p.merge, head: { ref: p.head, sha: p.sha }, base: { ref: p.base } })));
process.exit(1);
`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const state = { down: false, prs: {} };
  const save = () => fs.writeFileSync(file, JSON.stringify(state));
  save();
  return {
    env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    pr: (n, p) => { state.prs[n] = { state: 'MERGED', base: 'main', commits: [], ...p }; save(); },
    down: (v) => { state.down = v; save(); },
    calls: () => cliRead(fs.readFileSync, fs, calls, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
  };
}

for (const method of ['merge', 'squash']) test(`done-elsewhere: what counts as a landing elsewhere, on a GitHub project that ${method === 'merge' ? 'merges' : 'squashes'}`, () => {
  const F = fleetFixture(`de-landing-${method}`);
  const { old, g } = F;
  try {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "github", "merge_method": "${method}"`));
    g(['commit', '-qam', 'forge github'], old);
    const gh = stubGh(F);
    const env = { ...SUP, ...gh.env };
    const ticket = (id) => F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], notes: 'upkeep' })], env);
    const close = (id, ...ev) => F.run(old, ['ticket', 'done-elsewhere', id, ...ev, '--reason', 'x'], env);
    const takes = (id, ev, via, commit) => {
      const r = close(id, ...ev);
      assert.equal(r.status, 0, `${id} ${ev}: ${r.err}`);
      assert.match(r.out, via);
      assert.ok(r.out.startsWith(`closed ${id} as done elsewhere at ${commit.slice(0, 12)}`), r.out);
      F.ok(old, ['ticket', 'set', id, '--json', '{"done_elsewhere": null}'], env);
    };
    const refuses = (id, ev, why) => {
      const r = close(id, ...ev);
      assert.notEqual(r.status, 0, `${id} ${ev} should be refused: ${r.out}`);
      assert.match(r.err, why);
      assert.match(r.err, new RegExp(`land it with merge ${id}$`), 'it points at merge');
    };
    let n = 0;
    const commit = (subject) => { write(path.join(old, `work/${++n}.txt`), `${subject}\n`); g(['add', '-A', 'work'], old); g(['commit', '-qm', subject], old); return g(['rev-parse', 'HEAD'], old); };
    const push = () => g(['push', '-q', 'origin', 'main'], old);
    const branch = (name, from = 'main') => {
      g(['checkout', '-qb', name, from], old);
      const commits = [commit(`${name} one`), commit(`${name} two`)];
      g(['checkout', '-q', 'main'], old);
      return commits;
    };
    // a PR of two commits from head, landed on a main that moved, as GitHub lands it: { commits, merge }
    const asGitHub = ['-c', 'committer.name=GitHub', '-c', 'committer.email=noreply@github.com'];
    const land = (pr, head, how = method, subject = null) => {
      const commits = branch(head);
      commit('main moved');
      if (how === 'merge') g([...asGitHub, 'merge', '-q', '--no-ff', '-m', subject ?? `Merge pull request #${pr} from org/${head}`, head], old);
      else if (how === 'squash') { g(['merge', '-q', '--squash', head], old); g(['commit', '-qm', `The work (#${pr})`], old); } else g(['cherry-pick', ...commits], old);
      const merge = g(['rev-parse', 'HEAD'], old);
      push();
      // what GitHub ties to the PR: its own commits, and the ones it put on main
      gh.pr(pr, { head, sha: commits[1], merge, commits: [...commits, merge, ...(how === 'rebase' ? [g(['rev-parse', 'HEAD~1'], old)] : [])] });
      g(['branch', '-q', '-D', head], old);
      return { commits, merge };
    };
    ticket('ch-01-x');
    const X = 'ch-01-x';

    // another ticket's merge and a chore's, each with its act
    for (const [pr, head] of [[10, 'ticket/ch-02-y'], [11, 'chore-tidy']]) {
      const { commits, merge } = land(pr, head);
      mergeAct(old, head, commits[1]);
      const byPr = new RegExp(`\\nlanded by PR #${pr} from ${head}\\n`);
      const byLog = new RegExp(`\\nlanded by the merge of ${head} \\(a-`);
      takes(X, ['--pr', String(pr)], byPr, merge);
      takes(X, ['--commit', merge], method === 'merge' ? byLog : byPr, merge);
      gh.down(true);
      // a merge keeps the head its act names; a squash doesn't, so without GitHub nothing explains it
      if (method === 'merge') {
        for (const c of [merge, ...commits]) takes(X, ['--commit', c], byLog, c);
        takes(X, ['--pr', String(pr)], byLog, merge);
      } else {
        refuses(X, ['--commit', merge], /no merge in this log brought \w{12} to home's \S+, and gh could not say which PR landed it\. What counts/);
        refuses(X, ['--pr', String(pr)], /no merge in this log brought \w{12} \("The work \(#\d+\)"\) to home's \S+, and gh could not say/);
      }
      gh.down(false);
    }

    // an operator's PR, which the log doesn't know: GitHub's record alone
    const op = land(20, 'operator/fix');
    takes(X, ['--pr', '20'], /\nlanded by PR #20 from operator\/fix\n/, op.merge);
    for (const c of method === 'merge' ? [op.merge, ...op.commits] : [op.merge]) takes(X, ['--commit', c], /\nlanded by PR #20 from operator\/fix\n/, c);
    gh.down(true);
    refuses(X, ['--pr', '20'], /gh could not say/);
    refuses(X, ['--commit', op.merge], /gh could not say/);
    refuses(X, ['--pr', '999'], /no commit on home's \S+ landed PR #999 .*, and gh could not say/);
    gh.down(false);

    // its own PR, however GitHub landed it, its branch gone
    for (const [i, how] of ['merge', 'squash', 'rebase'].entries()) {
      const id = `ch-1${i}-own`;
      ticket(id);
      const { merge } = land(30 + i, `ticket/${id}`, how, 'Ship it');
      refuses(id, ['--pr', String(30 + i)], new RegExp(`PR #${30 + i}'s head is ticket/${id}: that is ${id}'s own work`));
      refuses(id, ['--commit', merge], new RegExp(`${merge.slice(0, 12)} is in PR #${30 + i}, whose head is ticket/${id}: that is ${id}'s own work`));
      gh.down(true);
      refuses(id, ['--commit', merge], /gh could not say/);
      gh.down(false);
      // the same PR is evidence for another ticket
      takes(X, ['--pr', String(30 + i)], new RegExp(`landed by PR #${30 + i} from ticket/${id}`), merge);
    }

    // its very tip landed from a branch with another name: merged, the ticket reads merged; squashed, it is
    // taken with a warning (another tip is not warned of)
    ticket('ch-17-copy');
    const copy = land(34, 'operator/copy');
    assert.doesNotMatch(close('ch-17-copy', '--pr', '34').err, /looks like its own work/);
    F.ok(old, ['ticket', 'set', 'ch-17-copy', '--json', '{"done_elsewhere": null}'], env);
    g(['update-ref', 'refs/heads/ticket/ch-17-copy', copy.commits[1]], old);
    if (method === 'merge') assert.match(close('ch-17-copy', '--pr', '34').err, /ch-17-copy is merged: nothing to close/);
    else for (const ev of [['--pr', '34'], ['--commit', copy.merge]]) {
      const r = close('ch-17-copy', ...ev);
      assert.equal(r.status, 0, r.err);
      assert.match(r.err, /ch-17-copy: the head of PR #34 from operator\/copy is the tip of ticket\/ch-17-copy: that looks like its own work/);
      F.ok(old, ['ticket', 'set', 'ch-17-copy', '--json', '{"done_elsewhere": null}'], env);
    }

    // its own merge act is no other ticket's
    ticket('ch-13-act');
    const act = land(33, 'ticket/ch-13-act', 'merge', 'Ship it');
    g(['commit', '-q', '--amend', '-m', `Ship it\n\nMerged ticket/ch-13-act at ${act.commits[1]}`], old);
    g(['push', '-q', '--force', 'origin', 'main'], old);
    mergeAct(old, 'ticket/ch-13-act', act.commits[1]);
    gh.down(true);
    refuses('ch-13-act', ['--commit', g(['rev-parse', 'HEAD'], old)], /no merge in this log/);
    gh.down(false);

    // its own branch fast-forwarded to main, with and without the branch there, and a commit after it
    ticket('ch-14-ff');
    const ff = branch('ticket/ch-14-ff');
    g(['merge', '-q', '--ff-only', 'ticket/ch-14-ff'], old);
    const later = commit('a later push');
    push();
    for (const c of [...ff, later]) refuses('ch-14-ff', ['--commit', c], /no merge in this log brought \w{12} to home's \S+, nor did a PR GitHub ties to it\. What counts/);
    g(['branch', '-q', '-D', 'ticket/ch-14-ff'], old);
    refuses('ch-14-ff', ['--commit', ff[1]], /nor did a PR GitHub ties to it/);
    // a PR that held those commits too, merged after the push, is not what landed them
    const held = land(40, 'operator/on-top', 'merge');
    gh.pr(40, { head: 'operator/on-top', sha: held.commits[1], merge: held.merge, commits: [...ff, ...held.commits, held.merge] });
    refuses('ch-14-ff', ['--commit', ff[1]], /PR #40 holds it, but its merge commit is not what brought it there: if that PR did the work, name --pr 40/);

    // a PR GitHub marks merged only because its head reached main another way is no landing of that PR,
    // by --pr or --commit: pushed as it is, in a merge made by hand, or inside another PR (which is one)
    const another = /GitHub has PR #\d+ merged only because its commits reached main another way/;
    const same = branch('operator/same');
    g(['merge', '-q', '--ff-only', 'operator/same'], old);
    push();
    gh.pr(41, { head: 'operator/same', sha: same[1], merge: same[1], commits: same });
    refuses(X, ['--pr', '41'], another);
    refuses(X, ['--commit', same[1]], /nor did a PR GitHub ties to it\. What/);
    const hand = branch('operator/hand');
    g(['merge', '-q', '--no-ff', '-m', 'Merge pull request #42 from org/operator/hand', 'operator/hand'], old);
    push();
    const handMerge = g(['rev-parse', 'HEAD'], old);
    gh.pr(42, { head: 'operator/hand', sha: hand[1], merge: handMerge, commits: [...hand, handMerge] });
    refuses(X, ['--pr', '42'], another);
    refuses(X, ['--commit', hand[1]], /nor did a PR GitHub ties to it\. What/);
    const outer = land(43, 'operator/outer', 'merge');
    gh.pr(44, { head: 'operator/inner', sha: outer.commits[0], merge: outer.merge, commits: [outer.commits[0]] });
    refuses(X, ['--pr', '44'], another);
    takes(X, ['--commit', outer.commits[0]], /\nlanded by PR #43 from operator\/outer\n/, outer.commits[0]);
    takes(X, ['--pr', '43'], /\nlanded by PR #43 from operator\/outer\n/, outer.merge);
    // unless the log explains it: the kit's own merge, pushed
    const kit = branch('chore-pushed');
    g(['merge', '-q', '--no-ff', '-m', `x\n\nMerged chore-pushed at ${kit[1]}`, 'chore-pushed'], old);
    push();
    mergeAct(old, 'chore-pushed', kit[1]);
    const kitMerge = g(['rev-parse', 'HEAD'], old);
    gh.pr(45, { head: 'chore-pushed', sha: kit[1], merge: kitMerge, commits: kit });
    takes(X, ['--pr', '45'], /\nlanded by the merge of chore-pushed \(a-/, kitMerge);

    // a head merge judged explains only itself: a later head of that branch, merged by hand, is not it
    const judged = branch('chore-twice');
    mergeAct(old, 'chore-twice', judged[1]);
    g(['checkout', '-q', 'chore-twice'], old);
    const unjudged = commit('after the merge');
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--no-ff', '-m', 'Merge pull request #46 from org/chore-twice', 'chore-twice'], old);
    push();
    gh.down(true);
    refuses(X, ['--commit', unjudged], /no merge in this log/);
    refuses(X, ['--pr', '46'], /no merge in this log/);
    gh.down(false);

    // its commits cherry-picked onto a main that moved, pushed
    ticket('ch-15-pick');
    const picks = branch('ticket/ch-15-pick');
    commit('main moved again');
    g(['cherry-pick', ...picks], old);
    push();
    refuses('ch-15-pick', ['--commit', g(['rev-parse', 'HEAD'], old)], /nor did a PR GitHub ties to it/);

    // a branch that merged another ticket's judged head into itself, then pushed to main: that merge
    // has the head as its second parent, but is no landing
    const z = branch('ticket/ch-03-z');
    mergeAct(old, 'ticket/ch-03-z', z[1]);
    ticket('ch-16-took');
    g(['checkout', '-q', '-b', 'ticket/ch-16-took'], old);
    commit('its own work');
    g(['merge', '-q', '--no-ff', '-m', "Merge branch 'ticket/ch-03-z' into ticket/ch-16-took", 'ticket/ch-03-z'], old);
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--ff-only', 'ticket/ch-16-took'], old);
    g(['branch', '-q', '-D', 'ticket/ch-16-took'], old);
    push();
    refuses('ch-16-took', ['--commit', g(['rev-parse', 'HEAD'], old)], /no merge in this log/);

    // an act that is no merge of a ticket or a chore, a worker's line, and an owner's act explain nothing
    for (const [head, o] of [['chore-other', { cls: 'process' }], ['chore-worker', { by: 'ch-01-x' }], ['chore-owner', { by: 'owner' }]]) {
      const c = branch(head);
      g(['merge', '-q', '--no-ff', '-m', `x\n\nMerged ${head} at ${c[1]}`, head], old);
      push();
      mergeAct(old, head, c[1], o);
      refuses(X, ['--commit', c[1]], /no merge in this log/);
    }

    // nor does a hand-made octopus of a judged head and something else
    const oct = branch('chore-oct');
    const extra = branch('extra');
    g(['merge', '-q', '--no-ff', '-m', `x\n\nMerged chore-oct at ${oct[1]}`, 'chore-oct', 'extra'], old);
    push();
    mergeAct(old, 'chore-oct', oct[1]);
    refuses(X, ['--commit', extra[1]], /no merge in this log/);

    // a PR not merged, merged into another branch (its own, say), or whose merge isn't on main
    const side = branch('operator/side');
    const onMain = commit('a push');
    push();
    gh.pr(50, { head: 'operator/a', sha: 'e'.repeat(40), state: 'OPEN', merge: onMain, commits: [onMain] });
    refuses(X, ['--pr', '50'], /GitHub has PR #50 open, not merged/);
    refuses(X, ['--commit', onMain], /nor did a PR GitHub ties to it\. What/);
    gh.pr(50, { head: 'operator/a', sha: 'e'.repeat(40), base: `ticket/${X}`, merge: onMain, commits: [onMain] });
    refuses(X, ['--pr', '50'], /PR #50 was merged into ticket\/ch-01-x, not main/);
    refuses(X, ['--commit', onMain], /nor did a PR GitHub ties to it\. What/);
    for (const merge of [side[1], 'f'.repeat(40), null]) {
      gh.pr(50, { head: 'operator/a', sha: 'e'.repeat(40), merge });
      refuses(X, ['--pr', '50'], /PR #50's merge commit \S+ is not on home's/);
    }

    // a branch with no commit of its own, made and moved to main as a relaunch does (update-ref), or by
    // merging main: good evidence closes it, at its very tip too. Its own closed PR is no landing
    for (const [i, move] of [(b) => g(['update-ref', `refs/heads/${b}`, 'refs/heads/main'], old), (b) => { g(['checkout', '-q', b], old); g(['merge', '-q', 'main'], old); g(['checkout', '-q', 'main'], old); }].entries()) {
      const id = `ch-2${i}-empty`;
      ticket(id);
      g(['update-ref', `refs/heads/ticket/${id}`, 'refs/heads/main'], old);
      const { merge } = land(60 + i, `operator/built-${i}`);
      gh.pr(70 + i, { head: `ticket/${id}`, state: 'CLOSED', merge: null, commits: [merge] });
      move(`ticket/${id}`);
      assert.equal(g(['rev-parse', `ticket/${id}`], old), merge);
      takes(id, ['--commit', merge], new RegExp(`landed by PR #${60 + i} from`), merge);
      takes(id, ['--pr', String(60 + i)], new RegExp(`landed by PR #${60 + i} from`), merge);
    }
    assert.deepEqual(json(F.ok(old, ['status', '--json'], env)).tickets.filter((t) => t.done_elsewhere), [], 'a refusal writes nothing');
  } finally { F.done(); }
});

test('done-elsewhere: a repo link\'s evidence is read from its own GitHub repo', () => {
  const F = multiFixture('de-link');
  const { old, g } = F;
  try {
    const remote = 'https://github.com/org/console.git';
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace(JSON.stringify(F.consoleOrigin), `${JSON.stringify(remote)}, "forge": "github"`));
    g(['commit', '-qam', 'console on github'], old);
    g(['push', '-q', 'origin', 'main'], old);
    write(path.join(F.console, 'src/new.js'), 'x\n');
    g(['add', '-A'], F.console);
    g(['commit', '-qm', 'New (#5)'], F.console);
    g(['push', '-q', 'origin', 'trunk'], F.console);
    const c = g(['rev-parse', 'HEAD'], F.console);
    g(['remote', 'set-url', 'origin', remote], F.console);
    const gh = stubGh(F);
    gh.pr(5, { head: 'operator/new', sha: 'e'.repeat(40), base: 'trunk', merge: c, commits: [c] });
    F.ticket('console-01-new');
    for (const ev of [['--pr', '5'], ['--commit', c]]) {
      assert.match(F.okIn(old, ['ticket', 'done-elsewhere', 'console-01-new', ...ev, '--reason', 'x'], SUP, gh.env), /\nlanded by PR #5 from operator\/new\n/);
      F.okIn(old, ['ticket', 'set', 'console-01-new', '--json', '{"done_elsewhere": null}'], SUP);
    }
    const [view, api] = gh.calls().filter((x) => x.a[0] === 'api' || x.a[1] === 'view');
    assert.deepEqual(view.a.slice(-2), ['-R', 'org/console']);
    assert.equal(api.repo, 'org/console', 'gh api takes no -R: GH_REPO names the repo');
  } finally { F.done(); }
});
