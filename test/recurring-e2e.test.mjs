// kit-167: recurring jobs end to end, in one throwaway project, every step a real kit command: a job
// asked, answered and landed (RECUR-S1); the check run by wait, failing, and its fix ticket written
// (S2); a worker's and a supervisor's chore started and done (S3); Upkeep's peek drawn from that
// project (S5); a recurring signal proposed once and declined for good (S4); the check flapping, Job
// health saying so, and its edit asked once (S6); and the Jobs page drawn from that project (S7).
// The steps run in order on the one project, each a subtest. A step runs only when the steps whose state it
// builds on passed (its needs); one that needs nothing earlier (S4) runs whatever failed before it.
// Run with TMUX unset: nothing here starts or stops a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PORTS, dashboardOnFreePort, until, write } from './lib/kit.mjs';
import { canDrive, chromePath, cleanup, openChrome } from './lib/chrome.mjs';
import { startWait } from './lib/kit-1202-recurring-checks.mjs';
import { refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { CHECK, WORKER_CHORE, SUP_CHORE, DISK, HOUR, DAY, PROJ, PAGE, PEEK, rows, upkeepReady, jobReady, openDashboard, story } from './fixtures/recurring-e2e/story.mjs';
import { raw, obs, candidates } from './fixtures/recurring-proposals/helpers.mjs';
import { cliRead } from './lib/cli-source.mjs';

const J = JSON.stringify;
// the consumed C5 contract (test/fixtures/recurring/dashboard.json@1): the keys upkeep.recurring and each entry have
const C5 = JSON.parse(cliRead(fs.readFileSync, fs, path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'recurring', 'dashboard.json'), 'utf8'));
// The drawn steps skip only where Chrome can't be driven and nothing says it should be: on CI, a Node with
// WebSocket (22 or later) is one test.yml runs the chrome group on, so a missing Chrome fails them there
// rather than letting done-whens 6 and 8 pass unseen.
const CHROME_REQUIRED = !canDrive && typeof WebSocket === 'function' && !!process.env.CI;
const CHROME = canDrive || CHROME_REQUIRED ? false : 'needs Chrome and a Node with WebSocket';

test('recurring jobs end to end in a throwaway project', { timeout: 280000 }, async (t) => {
  const later = cleanup(t);
  const S = story();
  const { T } = S;
  later(() => T.done());
  const passed = new Set();
  const step = (id, name, fn, { needs = [], chrome = false } = {}) => {
    const missing = needs.filter((n) => !passed.has(n));
    return t.test(`${id}: ${name}`, { skip: missing.length ? `needs ${missing.join(', ')}, which did not pass` : chrome ? CHROME : false }, async (st) => {
      if (chrome && CHROME_REQUIRED) assert.fail(`CI runs this on Node ${process.versions.node}, which has WebSocket, but found no Chrome (chromePath ${chromePath})`);
      await fn(st);
      passed.add(id);
    });
  };
  const ctx = {};
  {
    await step('RECUR-S1', 'an answered question lands its job through apply, chore pr and merge --chore --approved; a second entry or no --approved is refused', () => {
      const q = S.register({ 'ci-main': CHECK });
      ctx.q1 = q;
      S.supOk(['chore', 'start', 'recurring']);
      S.supOk(['recurring', 'apply', q]);
      S.supOk(['chore', 'pr', 'recurring', '--title', 'the CI job']);
      const wt = path.join(T.old, '.worktrees/chore-recurring');
      // the same PR with a second entry added: refused, naming it
      const jobs = JSON.parse(cliRead(fs.readFileSync, fs, path.join(wt, PROJ, 'recurring.json'), 'utf8'));
      write(path.join(wt, PROJ, 'recurring.json'), `${J({ ...jobs, stray: { ...CHECK, title: 'Stray' } }, null, 2)}\n`);
      S.g(['commit', '-qam', 'a second job'], wt);
      S.g(['push', '-q', 'origin', 'chore-recurring'], wt);
      refused(S.sup(['merge', '--chore', 'recurring', '--approved', q]), /recurring\.stray/);
      S.g(['revert', '--no-edit', 'HEAD'], wt);
      S.g(['push', '-q', 'origin', 'chore-recurring'], wt);
      // no --approved: refused
      refused(S.sup(['merge', '--chore', 'recurring']), /recurring-edit/);
      passes(S.sup(['merge', '--chore', 'recurring', '--approved', q]));
      T.syncMain();
      const l = S.list();
      const e = l.entries.find((x) => x.name === 'ci-main');
      assert.ok(e, J(l));
      assert.deepEqual(e.entry, CHECK);
      assert.equal(e.registered?.qid, q);
      assert.equal(l.entries.some((x) => x.name === 'stray'), false);
      assert.match(S.supOk(['recurring', 'list']), new RegExp(`^ci-main .*registered \\d{4}-\\d{2}-\\d{2} by supervisor \\(${q}\\)`, 'm'));
      S.removeChoreWorktree('recurring');
    });

    await step('RECUR-S2', 'wait runs the due check, it fails, a recurring-failed observation and a recurring-failing finding appear, recurring ticket writes the fix and the finding clears', async () => {
      S.setPass(false);
      const W = startWait({ ...T, DT: path.join(T.old, 'docs/devteam/scripts/devteam.mjs'), dt: (args) => S.sup(args), env: (extra = {}) => { const e = { ...T.env(S.SUPE), ...extra }; delete e.DEVTEAM_TICKET; return e; } });
      try {
        // the runner's line, and wait's trace of the cycle that started it (written as that cycle ends)
        await until(() => (S.runs('ci-main').length >= 1 && W.starts().length >= 1) || W.child.exitCode !== null, 'the check\'s run line, from the runner wait started');
        assert.equal(W.child.exitCode, null, `wait still cycling: ${W.out()}`);
        await until(() => !fs.existsSync(path.join(T.old, 'docs/devteam/run/recurring/.lock')), 'the runner finished');
      } finally { await W.stop(); }
      const [run] = S.runs('ci-main');
      assert.equal(run.run.status, 'fail', J(run));
      assert.equal(run.by, 'supervisor');
      assert.equal(run.detector, 'recurring');
      const failed = S.observations('recurring-failed', 'ci-main');
      assert.equal(failed.length, 1, J(failed));
      const f = S.finding('recurring-failing', 'ci-main');
      assert.equal(f.length, 1, J(S.metrics()));
      // the suggested id keeps what the worker deny rules allow: under the default, main only as a whole ref, so ci-main stays
      assert.match(f[0].suggestion, /recurring ticket ci-main --id <component>-<NN>-fix-ci-main --touches/, 'the suggested id keeps a name its worker can push');
      S.supOk(['recurring', 'ticket', 'ci-main', '--id', 'ops-07-fix-ci-check', '--touches', 'ops/**']);
      const tk = JSON.parse(S.supOk(['ticket', 'show', 'ops-07-fix-ci-check']));
      assert.equal(tk.title, 'Fix: CI on main');
      assert.deepEqual(S.finding('recurring-failing', 'ci-main'), []);
      ctx.fix = 'ops-07-fix-ci-check';
    }, { needs: ['RECUR-S1'] });

    await step('RECUR-S3', 'a due worker chore starts as a chore ticket and is done when it merges; a due supervisor chore starts with recurring start, lands with merge --chore and is done', () => {
      const q = S.register({ 'bump-pins': WORKER_CHORE, 'tidy-branches': SUP_CHORE });
      S.supOk(['chore', 'start', 'recurring']);
      S.supOk(['recurring', 'apply', q]);
      S.supOk(['chore', 'pr', 'recurring', '--title', 'two chores']);
      passes(S.sup(['merge', '--chore', 'recurring', '--approved', q]));
      T.syncMain();
      S.removeChoreWorktree('recurring');
      const landed = S.data().upkeep.recurring.entries;
      for (const n of ['bump-pins', 'tidy-branches']) assert.equal(landed.find((e) => e.name === n)?.state, 'due', J(landed));
      // the worker's chore: a chores ticket, merged as main sees a merged PR
      const out = S.supOk(['recurring', 'start', 'bump-pins']);
      const id = /ops-\d+-recurring-bump-pins/.exec(out)?.[0];
      assert.ok(id, out);
      const tk = JSON.parse(S.supOk(['ticket', 'show', id]));
      assert.equal(tk.feature, 'chores');
      assert.equal(S.peek('bump-pins').runs[0]?.status, 'started');
      S.g(['checkout', '-q', '-b', `ticket/${id}`, 'origin/main']);
      write(path.join(T.old, 'ops/pins.txt'), 'bumped\n');
      S.g(['add', 'ops/pins.txt']);
      S.g(['commit', '-qm', 'bump the pins']);
      S.g(['checkout', '-q', 'main']);
      S.g(['merge', '-q', '--no-ff', '-m', `Merge pull request #5 from x/ticket/${id}`, `ticket/${id}`]);
      S.g(['push', '-q', 'origin', 'main']);
      S.g(['fetch', '-q', 'origin']);
      assert.equal(S.peek('bump-pins').runs[0]?.status, 'done');
      // the supervisor's chore: its own chore worktree, landed by merge --chore
      const so = S.supOk(['recurring', 'start', 'tidy-branches']);
      const slug = /chore-(recurring-tidy-branches-\d{8})/.exec(so)?.[1] ?? fs.readdirSync(path.join(T.old, '.worktrees')).find((d) => d.startsWith('chore-recurring-tidy-branches-'))?.slice(6);
      assert.ok(slug, so);
      assert.equal(S.peek('tidy-branches').runs[0]?.status, 'started');
      write(path.join(T.old, '.worktrees', `chore-${slug}`, PROJ, 'notes', 'tidy.md'), 'removed none\n');
      S.supOk(['chore', 'pr', slug, '--title', 'tidied']);
      passes(S.sup(['merge', '--chore', slug]));
      T.syncMain();
      assert.equal(S.peek('tidy-branches').runs[0]?.status, 'done');
      ctx.chores = { worker: id, slug };
    }, { needs: ['RECUR-S1'] });

    await step('RECUR-S5', 'dashboard-data from the project: the check failing, the chores done, no proposals; the check\'s peek lists its run', () => {
      const d = S.data().upkeep.recurring;
      const ci = d.entries.find((e) => e.name === 'ci-main');
      assert.equal(ci.state, 'failing', J(ci));
      assert.equal(ci.ticket, ctx.fix);
      for (const n of ['bump-pins', 'tidy-branches']) {
        const e = d.entries.find((x) => x.name === n);
        assert.equal(e.last?.status, 'done', J(e));
        assert.ok(!['due', 'started', 'overdue'].includes(e.state), J(e));
      }
      assert.deepEqual(d.proposals, []);
      // the shape the dashboard draws from (C5)
      assert.deepEqual(Object.keys(d).sort(), Object.keys(C5).sort());
      for (const e of d.entries) assert.deepEqual(Object.keys(e).sort(), Object.keys(C5.entries[0]).sort(), e.name);
      const pk = S.peek('ci-main');
      assert.deepEqual(pk.runs.map((r) => r.status), ['fail']);
      ctx.s5 = d;
    }, { needs: ['RECUR-S1', 'RECUR-S2', 'RECUR-S3'] });

    await step('RECUR-S5 drawn', 'Upkeep\'s peek from the project shows the check failing, the chores done and no proposals; the check\'s peek lists its run', async (st) => {
      const { p, soon, go } = await openDashboard(S, cleanup(st), { dashboardOnFreePort, openChrome, PORTS });
      await go('#goal/upkeep');
      await soon(upkeepReady, 'Upkeep\'s peek with its Jobs');
      const jobs = await p.ev(rows(PEEK.sect('Jobs')));
      const row = (title) => jobs.find((r) => r[0] === title);
      assert.equal(jobs.length, 3, J(jobs));
      assert.match(row('CI on main')?.[3] ?? '', /^failed/, J(jobs));
      assert.match(row('Bump the pins')?.[3] ?? '', /^done/, J(jobs));
      assert.match(row('Tidy branches')?.[3] ?? '', /^done/, J(jobs));
      assert.equal((await p.ev(PEEK.heads)).includes('Proposed jobs'), false, 'no Proposed jobs section');
      await go('#recurring/ci-main');
      await soon(jobReady('ci-main'), 'the check\'s peek with its runs');
      const runs = await p.ev(rows(PEEK.sect('Recent runs')));
      assert.equal(runs.length, 1, J(runs));
      assert.match(runs[0][0], /^failed/, J(runs));
      assert.deepEqual(await p.ev('window.__errors'), []);
    }, { needs: ['RECUR-S1', 'RECUR-S2', 'RECUR-S3'], chrome: true });

    await step('RECUR-S4', 'three days of one signal list a candidate, recurring propose asks once, the owner declines, and it is neither listed nor askable again', () => {
      const now = Math.floor((Date.now() - DAY / 2) / DAY) * DAY + DAY / 2;
      const ids = [3, 2, 1].map((k) => raw(T, 'supervisor', obs('disk-full', 'box'), now - k * DAY));
      const c = candidates({ ok: S.supOk });
      assert.match(c, /recurring propose disk-full-box --json /, c);
      const r = S.sup(['recurring', 'propose', 'disk-full-box', '--json', J(DISK), '--why', 'The disk keeps filling up', '--evidence', ...ids]);
      passes(r);
      const q = S.qidOf(r);
      refused(S.sup(['recurring', 'propose', 'disk-full-box', '--json', J(DISK), '--why', 'The disk keeps filling up', '--evidence', ...ids]), new RegExp(`${q}[^\\n]*open`));
      S.ownerOk(['answer', q, 'No']);
      assert.doesNotMatch(candidates({ ok: S.supOk }), /disk-full/);
      refused(S.sup(['recurring', 'propose', 'disk-full-box', '--json', J(DISK), '--why', 'The disk keeps filling up', '--evidence', ...ids]), new RegExp(`${q}[^\\n]*declined`));
      refused(S.sup(['ask', '--class', 'recurring-edit', '--question', 'Should I add a disk job?', '--recommendation', 'Yes', '--change', J({ recurring: { 'disk-full-box': DISK } })]), /declined/);
    });

    await step('RECUR-S6', 'the check flaps four times; Job health says so with a draft raising fail_after, recurring propose asks it once, and dashboard-data shows the signal', () => {
      // four more slots, an hour apart: pass, fail, pass, fail after S2's fail
      for (const ok of [true, false, true, false]) {
        S.age(HOUR + 60000);
        S.setPass(ok);
        S.supOk(['recurring', 'run', '--due']);
      }
      assert.deepEqual(S.runs('ci-main').map((r) => r.run.status), ['fail', 'pass', 'fail', 'pass', 'fail']);
      const o = S.supOk(['orient']);
      const m = /^ {2}ci-main flapping: (.*) \(since (\S+); evidence ([^)]*)\)\n {4}may: (.*)\n {4}(devteam\.mjs recurring propose ci-main --json '([^']*)'.*)$/m.exec(o);
      assert.ok(m, o);
      assert.deepEqual(JSON.parse(m[6]), { ...CHECK, fail_after: 2 });
      const ev = m[3].split(/[ ,]+/).filter(Boolean);
      const r = S.sup(['recurring', 'propose', 'ci-main', '--json', m[6], '--why', 'it flaps', '--evidence', ...ev]);
      passes(r);
      const q = S.qidOf(r);
      refused(S.sup(['recurring', 'propose', 'ci-main', '--json', m[6], '--why', 'it flaps', '--evidence', ...ev]), new RegExp(`${q}[^\\n]*open`));
      const d = S.data().upkeep.recurring;
      const ci = d.entries.find((e) => e.name === 'ci-main');
      const sig = ci.signals.find((s) => s.kind === 'flapping');
      assert.ok(sig, J(ci.signals));
      assert.deepEqual(sig.evidence, ev);
      assert.deepEqual(d.proposals.map((p) => [p.qid, p.name, p.status]), [[q, 'ci-main', 'open']]);
      ctx.q6 = q;
    }, { needs: ['RECUR-S1', 'RECUR-S2', 'RECUR-S4'] });

    await step('RECUR-S7 drawn', 'the Jobs page from the project shows the check, its flapping signal, the built-ins and the open proposal', async (st) => {
      const { p, soon, go } = await openDashboard(S, cleanup(st), { dashboardOnFreePort, openChrome, PORTS });
      await go('#jobs');
      await soon(`${PAGE.on} && ${rows(PAGE.card('jobs'))}.length > 0`, 'the Jobs page with the project\'s jobs');
      const jobs = await p.ev(rows(PAGE.card('jobs')));
      assert.ok(jobs.some((r) => r[0] === 'CI on main'), J(jobs));
      const noticed = await p.ev(rows(PAGE.card('noticed')));
      assert.ok(noticed.some((r) => r[0] === 'CI on main' && r[1] === 'flapping'), J(noticed));
      const builtin = await p.ev(rows(PAGE.card('builtin')));
      assert.equal(builtin.length, 5, J(builtin));
      const proposals = await p.ev(rows(PAGE.card('proposals')));
      assert.equal(proposals.length, 1, J(proposals));
      assert.match(proposals[0].join(' '), /waiting on you/, J(proposals));
      assert.deepEqual(await p.ev('window.__errors'), []);
    }, { needs: ['RECUR-S6'], chrome: true });
  }
});
