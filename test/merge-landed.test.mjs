// merge <id> --landed: a ticket the supervisor merged outside merge (both PRs of a change across two
// repos, by hand) is checked where it landed, and its act is logged only when every check passes;
// merged-without-merge then clears. A head no check passes, or a merge carrying changes of its own, is
// refused and keeps the finding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { write, review, json, multiFixture } from './lib/kit.mjs';
import { readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';

// metrics 3 minutes on: past the grace merged-without-merge gives a merge just made (kit-808)
const LATE = { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const now = Date.now; Date.now = () => now() + 180000;')}` };
const SUP = { DEVTEAM_ROLE: 'supervisor' };

test('merge --landed checks a ticket merged by hand where it landed, logs its act only when every check passes, and clears merged-without-merge', () => {
  const F = multiFixture('merge-landed');
  const { old, g, okIn, runIn, ticket } = F;
  const gateRuns = path.join(F.base, 'gate-runs');
  try {
    const links0 = json(okIn(old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links0, console: { ...links0.console, gates: { test: `test -f src/main.js && echo ran >> '${gateRuns}'` } } } });
    // a console ticket built, reviewed and approved as merge needs it; approve false leaves out the plan's approval
    const build = (id, file, { approve = true } = {}) => {
      ticket(id, { touches: ['src/**'] });
      const w = path.join(old, '.worktrees', id);
      g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
      const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
      write(path.join(tdir, 'spec.md'), '# spec\n');
      write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
      write(path.join(tdir, 'verification.md'), '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n');
      write(path.join(w, file), `${id}\n`);
      g(['add', '-A'], w); g(['commit', '-qm', `${id}: work`], w);
      write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', g(['rev-parse', 'HEAD'], w)));
      g(['add', '-A'], w); g(['commit', '-qm', 'review'], w); g(['push', '-q', 'origin', `ticket/${id}`], w);
      okIn(old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
      if (approve) okIn(old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
      write(path.join(old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
      return g(['rev-parse', 'HEAD'], w);
    };
    // the supervisor's merge by hand on console's main (gh pr merge, the forge's button): a --no-ff
    // merge of the exact head; amend adds a change of the merge's own
    const handMerge = (id, { amend } = {}) => {
      g(['fetch', '-q', 'origin'], F.console);
      g(['checkout', '-q', 'trunk'], F.console);
      g(['merge', '-q', '--ff-only', 'origin/trunk'], F.console);
      g(['merge', '-q', '--no-ff', '-m', `Merge pull request from ticket/${id}`, `origin/ticket/${id}`], F.console);
      if (amend) { write(path.join(F.console, amend), 'slipped in\n'); g(['add', '-A'], F.console); g(['commit', '-q', '--amend', '--no-edit'], F.console); }
      g(['push', '-q', 'origin', 'trunk'], F.console);
      return g(['rev-parse', 'HEAD'], F.console);
    };
    const mwm = () => json(okIn(old, ['metrics', '--json'], {}, LATE)).findings.filter((x) => x.kind === 'merged-without-merge' && !/\(a push to main\)/.test(x.detail));
    const acts = (id) => json(okIn(old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'merge-word' && (a.refs ?? []).includes(id));

    // A: not on main yet: --landed lands nothing and logs nothing
    const sha = build('console-01-a', 'src/a.js');
    const early = runIn(old, ['merge', 'console-01-a', '--landed'], SUP);
    assert.notEqual(early.status, 0);
    assert.match(early.err, /is not on trunk: nothing landed outside merge to log; merge console-01-a lands it/);
    assert.match(runIn(old, ['merge', '--landed', 'console-01-a'], SUP).err, /usage: merge <ticket-id> --landed/, 'the id comes first');

    // B: merged by hand: the finding, and its next step names merge --landed
    const m1 = handMerge('console-01-a');
    let f = mwm().find((x) => x.subject === 'console-01-a');
    assert.ok(f, `merged-without-merge for the hand merge: ${JSON.stringify(mwm())}`);
    assert.match(f.suggestion, /merge console-01-a --landed runs every check merge runs at the head that landed/);
    // a plain merge says it is on main, and points at --landed
    assert.match(okIn(old, ['merge', 'console-01-a'], SUP), /already on trunk: nothing to merge, nothing logged \(merged outside merge\? merge console-01-a --landed/);

    // console's merges held on purpose (merge hold): a plain merge is refused, --landed still runs (it lands nothing)
    okIn(old, ['merge', 'hold', 'console', '--reason', 'a freeze for a scheduled run'], SUP);
    const heldMerge = runIn(old, ['merge', 'console-01-a'], SUP);
    assert.notEqual(heldMerge.status, 0);
    assert.match(heldMerge.err, /console's merges are held until .*: a freeze for a scheduled run/);
    // C: a dry run checks and logs nothing; then --landed runs the gate at the head and logs the act
    assert.match(okIn(old, ['merge', 'console-01-a', '--landed', '--dry-run'], SUP), /passes every check where it landed .*merge console-01-a --landed would log its act/);
    assert.equal(acts('console-01-a').length, 0, 'a dry run logs nothing');
    // a ticket waiting on console-01-a, and one that waits on something else too: merge names only the first
    ticket('console-09-z', { depends_on: ['console-01-a'], touches: ['lib/z/**'] });
    ticket('console-10-y', { depends_on: ['console-01-a', 'console-09-z'], touches: ['lib/y/**'] });
    fs.rmSync(gateRuns, { force: true });
    const out = okIn(old, ['merge', 'console-01-a', '--landed'], SUP);
    assert.match(out, /^now ready: console-09-z \(start it: worker console-09-z\)$/m, 'the merge names the ticket it freed and its start');
    assert.doesNotMatch(out, /now ready: console-10-y/, 'a ticket with another open dependency is not named');
    assert.match(out, new RegExp(`landed outside merge in ${m1.slice(0, 12)}: checking it onto`));
    assert.match(out, /logged the landing of ticket\/console-01-a at \w{12} in console, merged outside merge in \w{12}: every check passed/);
    assert.ok(fs.existsSync(gateRuns), "console's gate ran at the head");
    const [act] = acts('console-01-a');
    assert.ok(act, 'a merge-word act names the ticket');
    assert.ok(act.what.startsWith(`merged ticket/console-01-a at ${sha}`), act.what);
    assert.match(act.what, new RegExp(`landed outside merge in ${m1.slice(0, 12)}, every check run after \\(merge --landed\\)`));
    assert.equal(act.repo, 'console');
    assert.ok(!mwm().some((x) => x.subject === 'console-01-a' || x.detail.includes(m1.slice(0, 12))), `the finding clears: ${JSON.stringify(mwm())}`);
    assert.match(okIn(old, ['status']), /merge hold +console/, 'the hold is still in force: --landed lifted nothing');
    okIn(old, ['merge', 'release', 'console'], SUP);
    // a second run logs nothing more
    assert.match(okIn(old, ['merge', 'console-01-a', '--landed'], SUP), /already on trunk: nothing to merge, nothing logged$/);
    assert.equal(acts('console-01-a').length, 1);

    // D: a head whose checks fail (its plan never approved) is refused: nothing logged, the finding stays
    build('console-02-b', 'src/b.js', { approve: false });
    handMerge('console-02-b');
    const r2 = runIn(old, ['merge', 'console-02-b', '--landed'], SUP);
    assert.notEqual(r2.status, 0, 'refused');
    assert.match(`${r2.out}\n${r2.err}`, /approve-plan/);
    assert.equal(acts('console-02-b').length, 0, 'nothing logged');
    assert.ok(mwm().some((x) => x.subject === 'console-02-b'), 'the finding stays');

    // E: a merge that carries a change of its own beside the head: refused before any check
    build('console-03-c', 'src/c.js');
    const m3 = handMerge('console-03-c', { amend: 'src/extra.js' });
    const r3 = runIn(old, ['merge', 'console-03-c', '--landed'], SUP);
    assert.notEqual(r3.status, 0);
    assert.match(r3.err, new RegExp(`${m3.slice(0, 12)}'s tree .* is not the merge of its parents .*: it landed changes of its own beside the head, which no check read; nothing logged`));
    assert.equal(acts('console-03-c').length, 0);

    // F: a head that reached main by a fast-forward (a push), not a merge: refused
    build('console-04-d', 'src/d.js');
    g(['fetch', '-q', 'origin'], F.console);
    g(['merge', '-q', '--ff-only', 'origin/trunk'], F.console);
    g(['merge', '-q', '--no-ff', '-m', 'catch up', 'origin/ticket/console-04-d'], F.console);
    g(['push', '-q', 'origin', 'HEAD:ticket/console-04-d'], F.console);
    g(['push', '-q', 'origin', 'trunk'], F.console);
    const r4 = runIn(old, ['merge', 'console-04-d', '--landed'], SUP);
    assert.notEqual(r4.status, 0);
    assert.match(r4.err, /no merge commit on main's first-parent line has it as its second parent \(a squash, a rebase or a push to main\)/);

    // G: a merge that moves a submodule pointer: no check reaches the code behind it, so refused
    build('console-06-f', 'src/f.js');
    const wf = path.join(old, '.worktrees', 'console-06-f');
    g(['update-index', '--add', '--cacheinfo', `160000,${sha},src/vendored`], wf);
    g(['commit', '-qm', 'bump a submodule pointer'], wf); g(['push', '-q', 'origin', 'ticket/console-06-f'], wf);
    const m6 = handMerge('console-06-f');
    const r6 = runIn(old, ['merge', 'console-06-f', '--landed'], SUP);
    assert.notEqual(r6.status, 0);
    assert.match(r6.err, new RegExp(`${m6.slice(0, 12)} changes the submodule pointer src/vendored: the code behind a submodule is in another repo that no check or gate here reads, so merge --landed can't vouch for it\\. Make that repo a linked repo component \\(its repo link with records "home"\\)`));
    assert.equal(acts('console-06-f').length, 0);
  } finally { F.done(); }
});

test('merge --landed: two runs at once log one act', async () => {
  const F = multiFixture('merge-landed-race');
  const { old, g, okIn, ticket, kitDT } = F;
  try {
    const links0 = json(okIn(old, ['settings'])).links;
    // a gate that takes a moment, so both runs are past their first look at the log before either logs
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links0, console: { ...links0.console, gates: { test: 'sleep 2; test -f src/main.js' } } } });
    const id = 'console-01-a';
    ticket(id, { touches: ['src/**'] });
    const w = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
    const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(tdir, 'verification.md'), '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n');
    write(path.join(w, 'src/a.js'), 'a\n');
    g(['add', '-A'], w); g(['commit', '-qm', 'work'], w);
    write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', g(['rev-parse', 'HEAD'], w)));
    g(['add', '-A'], w); g(['commit', '-qm', 'review'], w); g(['push', '-q', 'origin', `ticket/${id}`], w);
    for (const c of ['approve-spec', 'approve-plan']) okIn(old, ['act', '--class', c, '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    write(path.join(old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
    g(['fetch', '-q', 'origin'], F.console);
    g(['merge', '-q', '--no-ff', '-m', 'Merge pull request', `origin/ticket/${id}`], F.console);
    g(['push', '-q', 'origin', 'trunk'], F.console);
    const run = () => new Promise((resolve) => {
      const c = spawn(process.execPath, [kitDT, 'merge', id, '--landed'], { cwd: old, env: F.env(SUP) });
      let out = '';
      c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
      c.on('close', (status) => resolve({ status, out }));
    });
    const [a, b] = await Promise.all([run(), run()]);
    const acts = json(okIn(old, ['log', '--type', 'act', '--json'])).filter((x) => x.class === 'merge-word' && (x.refs ?? []).includes(id));
    assert.equal(acts.length, 1, `one act, whatever the order: ${a.out}\n---\n${b.out}`);
    assert.equal([a, b].filter((r) => r.status === 0 && /every check passed/.test(r.out)).length, 1, 'one run logged it');
    const other = [a, b].find((r) => !/every check passed/.test(r.out));
    assert.match(other.out, /another run logged its landing meanwhile|nothing to merge, nothing logged/, other.out);
  } finally { F.done(); }
});

test('merge --landed with records in home: refuses while the records PR is not on home\'s main, lands nothing, then checks both once it is', () => {
  const F = recordsFixture('merge-landed-records');
  const { old, g, okIn, runIn } = F;
  const id = 'console-01-a';
  try {
    const r = readyInHome(F, id);
    // the code merged by hand on console's main; the records PR not yet
    g(['fetch', '-q', 'origin'], F.console);
    g(['merge', '-q', '--no-ff', '-m', 'Merge pull request', `origin/ticket/${id}`], F.console);
    g(['push', '-q', 'origin', 'trunk'], F.console);
    g(['fetch', '-q', 'origin'], old);
    const homeMain = g(['rev-parse', 'origin/main'], old);
    const acts = () => json(okIn(old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'merge-word' && (String(a.what).includes(id)));
    const before = acts().length;
    const r1 = runIn(old, ['merge', id, '--landed'], SUP);
    assert.notEqual(r1.status, 0);
    assert.match(r1.err, new RegExp(`its records on home's ticket/${id} at ${r.head.slice(0, 12)} are not on home's main: merge --landed lands nothing, so it can't land them\\. Merge home's records PR from ticket/${id} at exactly ${r.head.slice(0, 12)} the way the code landed, then run merge ${id} --landed again`));
    g(['fetch', '-q', 'origin'], old);
    assert.equal(g(['rev-parse', 'origin/main'], old), homeMain, "nothing landed on home's main");
    assert.equal(acts().length, before, 'no act logged, records or code');
    // the records PR merged by hand too: now both are checked and one act names both heads
    const side = path.join(F.base, 'home-side');
    g(['clone', '-q', '-b', 'main', g(['remote', 'get-url', 'origin'], old), side], F.base);
    g(['fetch', '-q', 'origin', `ticket/${id}`], side);
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'merge', '-q', '--no-ff', '-m', 'Merge records', 'FETCH_HEAD'], side);
    g(['push', '-q', 'origin', 'main'], side);
    const out = okIn(old, ['merge', id, '--landed'], SUP);
    assert.match(out, /every check passed/);
    const [act] = acts().filter((a) => (a.refs ?? []).includes(id));
    assert.match(act.what, new RegExp(`^merged ticket/${id} at ${r.code}; records at ${r.head} in home; landed outside merge in`));
  } finally { F.done(); }
});
