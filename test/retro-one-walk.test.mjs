// retro reads git at one sha (kit-1878): which merge landed each ticket comes from one walk of main's
// history (mainLandings), as metrics and status find it, not one `merge-base --is-ancestor` per
// ticket and merge. On devteam-dev those checks never finished, and they held 16,850 of
// git-facts.json's 20,000 answers. The draft is the one live reads give, byte for
// byte under a frozen clock (DEVTEAM_TEST_LIVE_READS=1 is the old path), the facts store gains no
// ancestry answer from it, and its writes (the chore worktree, the draft, the chore's act) come
// with the read caches off: a git read asked before a write is asked again after it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, line, testDir, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const LIVE = { DEVTEAM_TEST_LIVE_READS: '1' };
const TRACE = { DEVTEAM_TEST_READ_CACHE_TRACE: '1' };
const FREEZE = pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs')).href;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

// Tickets of every landing: merges that name their branch, merges that name nothing (found by their
// second parent), branches on main's first-parent line (no merge landed them: the old path asks
// every merge of each), and open branches. Each has a plan review on its branch, so retro's
// rejected-review read asks where each ticket stands.
const NAMED = 6, UNNAMED = 3, LINE = 4, OPEN = 2;
function project() {
  const F = fleetFixture('retro-one-walk');
  fixtures.push(F);
  const { old, ok, g, base } = F;
  const ids = [
    ...Array.from({ length: NAMED }, (_, i) => `rw-${String(i + 1).padStart(2, '0')}-named`),
    ...Array.from({ length: UNNAMED }, (_, i) => `rw-${String(i + 11).padStart(2, '0')}-unnamed`),
    ...Array.from({ length: LINE }, (_, i) => `rw-${String(i + 21).padStart(2, '0')}-line`),
    ...Array.from({ length: OPEN }, (_, i) => `rw-${String(i + 31).padStart(2, '0')}-open`),
  ];
  for (const id of ids) ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'rw', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['the tidy check passes'], notes: 'n' })], SUP);
  F.land();
  const branch = (id, from = 'main') => {
    const dir = `docs/devteam/project/tickets/${id}`;
    g(['checkout', '-q', '-b', `ticket/${id}`, from], old);
    write(path.join(old, `${id}/a.txt`), `${id}\n`);
    write(path.join(old, `${dir}/reviews/plan-1.md`), `# Review\n\n- Stage: plan\n- Pass: 1\n\nVerdict: CHANGES ${'a'.repeat(40)}\n`);
    g(['add', '-A', id, dir], old);
    g(['commit', '-qm', `${id} work`], old);
    g(['checkout', '-q', 'main'], old);
  };
  for (const id of ids) {
    if (id.endsWith('-line')) {
      // its work committed on main's own line: the branch is left at that commit
      branch(id);
      g(['merge', '-q', '--ff-only', `ticket/${id}`], old);
      continue;
    }
    branch(id);
    if (id.endsWith('-named')) g(['merge', '-q', '--no-ff', '-m', `Merge from ticket/${id}`, `ticket/${id}`], old);
    if (id.endsWith('-unnamed')) g(['merge', '-q', '--no-ff', '-m', `land ${id.slice(3, 5)}`, `ticket/${id}`], old);
  }
  g(['push', '-q', 'origin', 'main'], old);
  // every git call a command makes, one line each, in order
  const bin = path.join(base, 'bin');
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  write(path.join(bin, 'git'), `#!/bin/sh\n[ -n "$GIT_CALLS" ] && printf '%s\\n' "$*" >> "$GIT_CALLS"\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  const facts = path.join(old, 'docs/devteam/run/cache/git-facts.json');
  let n = 0;
  // the kit run cold, from an empty facts store (an answer kept by an earlier run would hide the
  // calls), its git calls counted, the clock frozen when freeze is given
  const kit = (args, env = {}, freeze = null) => {
    fs.rmSync(facts, { force: true });
    const calls = path.join(base, `calls-${++n}.log`);
    const r = spawnSync(process.execPath, [...(freeze ? ['--import', FREEZE] : []), path.join(old, 'docs/devteam/scripts/devteam.mjs'), ...args], {
      cwd: old, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 240000,
      env: F.env({ ...SUP, ...env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, GIT_CALLS: calls, ...(freeze ? { DEVTEAM_TEST_FREEZE_AT: freeze } : {}) }),
    });
    const made = fs.existsSync(calls) ? cliRead(fs.readFileSync, fs, calls, 'utf8').trim().split('\n').filter(Boolean) : [];
    let kept = {};
    try { kept = JSON.parse(cliRead(fs.readFileSync, fs, facts, 'utf8')).e ?? {}; } catch {}
    return { status: r.status, out: r.stdout, err: r.stderr, calls: made, facts: Object.keys(kept) };
  };
  const merges = Number(g(['rev-list', '--count', '--merges', '--first-parent', 'main'], old));
  return { F, ids, kit, merges };
}

const ancestorCalls = (calls) => calls.filter((c) => /^merge-base --is-ancestor /.test(c));
const ancestorFacts = (keys) => keys.filter((k) => k.startsWith('a\0'));
test('retro reads which merge landed each ticket from one walk of main', async (t) => {
  const P = project();
  const { kit, merges } = P;
  const frozen = new Date(Date.now() + 60000).toISOString();
  assert.ok(merges >= NAMED + UNNAMED, `the fixture has its merges (${merges})`);

  await t.test('retro --print: no ancestor check per ticket and merge', () => {
    const live = kit(['retro', '--print'], LIVE);
    const now = kit(['retro', '--print']);
    assert.equal(live.status, 0, live.err);
    assert.equal(now.status, 0, now.err);
    // the old path: each ticket on the line asks every merge
    assert.ok(ancestorCalls(live.calls).length >= LINE * merges, `live reads ask merge by merge (${ancestorCalls(live.calls).length} for ${LINE} tickets x ${merges} merges)`);
    assert.deepEqual(ancestorCalls(now.calls), [], `no ancestor check:\n${now.calls.join('\n')}`);
    assert.ok(now.calls.length * 2 < live.calls.length, `${now.calls.length} git calls at one sha against ${live.calls.length} live`);
  });

  await t.test('retro --print: the same draft, byte for byte, as live reads give', () => {
    const live = kit(['retro', '--print'], LIVE, frozen);
    const now = kit(['retro', '--print'], {}, frozen);
    assert.equal(live.status, 0, live.err);
    assert.equal(now.status, 0, now.err);
    assert.match(now.out, /- \*\*Merged:\*\* /);
    assert.match(now.out, /- \*\*Rejected at first review:\*\* rw-/);
    assert.equal(now.out, live.out);
  });

  await t.test('git-facts.json keeps no ancestry answer from a retro', () => {
    const live = kit(['retro', '--print'], LIVE);
    const now = kit(['retro', '--print']);
    assert.ok(ancestorFacts(live.facts).length >= LINE * merges, `live reads keep an answer per ticket and merge (${ancestorFacts(live.facts).length})`);
    assert.deepEqual(ancestorFacts(now.facts), [], 'no ancestry answer kept');
  });

  await t.test('retro writes its worktree and its draft with the read caches off', () => {
    const date = frozen.slice(0, 10);
    const wt = path.join(P.F.old, '.worktrees', `chore-retro-${date}`);
    const drop = () => { if (fs.existsSync(wt)) P.F.g(['worktree', 'remove', '--force', wt], P.F.old); try { P.F.g(['branch', '-D', `chore-retro-${date}`], P.F.old); } catch {} };
    const writes = (r) => r.err.split('\n').filter((l) => / write retro: read cache /.test(l));
    drop();
    const live = kit(['retro'], { ...LIVE, ...TRACE }, frozen);
    assert.equal(live.status, 0, live.err);
    const liveText = cliRead(fs.readFileSync, fs, path.join(wt, 'docs/devteam/project/retros', `${date}.md`), 'utf8');
    drop();
    const now = kit(['retro'], TRACE, frozen);
    assert.equal(now.status, 0, now.err);
    const text = cliRead(fs.readFileSync, fs, path.join(wt, 'docs/devteam/project/retros', `${date}.md`), 'utf8');
    drop();
    assert.equal(text, liveText, 'the same draft written');
    assert.deepEqual(ancestorCalls(now.calls), [], 'no ancestor check');
    // the worktree is made before the draft's reads begin, and the draft written after they end
    assert.deepEqual(writes(now), ['worktree write retro: read cache off', 'file write retro: read cache off'], now.err);
  });

  await t.test('retro --auto writes with the read caches off', () => {
    const date = new Date().toISOString().slice(0, 10);
    const logDir = path.join(P.F.old, 'docs/devteam/run/log');
    // a retro a week and a day ago: one is due
    const d = new Date(Date.now() - 8 * 864e5);
    fs.appendFileSync(path.join(logDir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', id: `o-${d.toISOString().replace(/[-:TZ.]/g, '').slice(0, 8)}-${d.toISOString().replace(/[-:TZ.]/g, '').slice(8, 17)}-supervisor`, at: d.toISOString(), by: 'supervisor', source: 'supervisor', subject: 'project', kind: 'retro', detail: 'a week' }));
    const writes = (r) => r.err.split('\n').filter((l) => l.startsWith('log write '));
    const r = kit(['retro', '--auto'], TRACE);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, new RegExp(`drafted and pushed chore-retro-${date}|drafted chore-retro-${date}`));
    assert.deepEqual(ancestorCalls(r.calls), [], 'no ancestor check');
    assert.ok(writes(r).some((l) => l.startsWith('log write act:')), `the chore's act is written: ${r.err}`);
    assert.deepEqual(writes(r).filter((l) => / on$/.test(l)), [], 'retro --auto wrote with a read cache on');
    // the draft in hand, asked before the draft is read and again after it, before anything is written
    const listing = r.calls.filter((c) => /^for-each-ref .*refs\/heads\/chore-retro-\*/.test(c));
    assert.ok(listing.length >= 2, `the retro branches listed before and after the draft (${listing.length}):\n${r.calls.join('\n')}`);
  });

  // any git call per ticket and merge, of whatever form, not only the ancestor check: more merges
  // on main cost the draft a few calls in all, never one more per ticket for each
  await t.test('retro --print: more merges on main add fewer calls than there are tickets', () => {
    const { old, g } = P.F;
    const before = kit(['retro', '--print']);
    assert.equal(before.status, 0, before.err);
    const MORE = 3;
    for (let i = 1; i <= MORE; i++) {
      g(['checkout', '-q', '-b', `side-${i}`, 'main'], old);
      write(path.join(old, `side/${i}.txt`), `${i}\n`);
      g(['add', '-A', 'side'], old);
      g(['commit', '-qm', `side ${i}`], old);
      g(['checkout', '-q', 'main'], old);
      g(['merge', '-q', '--no-ff', '-m', `side ${i}`, `side-${i}`], old);
    }
    g(['push', '-q', 'origin', 'main'], old);
    const now = kit(['retro', '--print']);
    assert.equal(now.status, 0, now.err);
    const grew = now.calls.length - before.calls.length;
    assert.ok(grew < P.ids.length, `${MORE} more merges: ${before.calls.length} git calls, then ${now.calls.length} (${grew} more; ${P.ids.length} tickets)`);
  });
});
