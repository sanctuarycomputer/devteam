// Recurring checks (kit-163): the runner's lock: exclusive create, a stale lock taken over by one of two
// racers, a live one left alone, and the checkouts a takeover removes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { alive, check, groupAlive, iso, setup, status } from './lib/kit-1202-recurring-checks.mjs';
import { until } from './lib/kit.mjs';

test('A4: two runners started at once leave exactly one running (exclusive create)', async () => {
  const T = setup('two', { ci: check({ run: 'sleep 3; echo one' }) });
  try {
    const [a, b] = [T.runner(), T.runner()];
    const [ra, rb] = await Promise.all([a.done, b.done]);
    assert.equal(ra.code, 0, ra.err);
    assert.equal(rb.code, 0, rb.err);
    assert.equal(T.runs('ci').length, 1, JSON.stringify(T.runs('ci')));
    assert.equal([ra, rb].filter((r) => /holds the lock/.test(`${r.out}${r.err}`)).length, 1, `${ra.out}${ra.err}\n---\n${rb.out}${rb.err}`);
  } finally { T.done(); }
});

test('A5: a stale lock (its pid gone, or past its budget) is taken over by exactly one of two racing runners, which logs an error run for the check it names', async () => {
  for (const kind of ['dead', 'budget']) {
    const T = setup(`stale-${kind}`, { ci: check({ run: 'echo ok' }), other: check({ every: '1h' }) });
    try {
      const slot = iso(Date.now() - 31 * 60000);
      T.addRun('other', { slot: iso(Date.now() - 91 * 60000), at: iso(Date.now() - 90 * 60000) });
      const pid = kind === 'dead' ? T.deadPid() : T.sleeper();
      T.putLock({ pid, start: iso(Date.now() - (kind === 'dead' ? 60000 : 7200000)), budget_s: kind === 'dead' ? 600 : 60, checks: ['other'], current: { name: 'other', slot } });
      const rs = await Promise.all([T.runner().done, T.runner().done]);
      for (const r of rs) assert.equal(r.code, 0, `${r.out}${r.err}`);
      assert.deepEqual(T.runs('ci').map(status), ['pass'], `${kind}: one runner ran the due check`);
      const errs = T.runs('other').filter((l) => status(l) === 'error');
      assert.equal(errs.length, 1, `${kind}: one error run for the lock's check: ${JSON.stringify(errs)}`);
      assert.equal(Date.parse(errs[0].run.slot), Date.parse(slot));
      assert.match(errs[0].run.excerpt, /taken over/);
      if (kind === 'budget') assert.ok(alive(pid), 'a live pid that is no runner is never killed');
      assert.equal(T.readLock(), null);
    } finally { T.done(); }
  }
});

test('A5c: a takeover is one step, so a runner starting meanwhile never wins with nothing to clean up (final-1 F1), and it kills every group the old runner marked (final-1b F1)', async () => {
  const T = setup('handover', { ci: check({ run: 'echo ok' }), other: check({ every: '1h' }) });
  let g = null;
  try {
    const slot = iso(Date.now() - 31 * 60000);
    T.addRun('other', { slot: iso(Date.now() - 91 * 60000), at: iso(Date.now() - 90 * 60000) });
    const pid = T.deadPid();
    const start = iso(Date.now() - 60000);
    // a check group the old runner started after its lock was read: marked, but named nowhere
    g = spawn('sleep', ['120'], { detached: true, stdio: 'ignore', env: { ...process.env, DEVTEAM_RECURRING: `${pid}:${start}:other` } });
    let gone = false;
    g.on('exit', () => { gone = true; });
    T.g(['worktree', 'add', '-q', '--detach', path.join(T.wtDir, `tmp-recurring-${pid}-other-${pid}`), 'origin/main']);
    T.putLock({ pid, start, budget_s: 600, checks: ['other'], current: { name: 'other', slot } });
    // a holds where it takes the stale lock over; b starts and takes the lock; then a goes on
    const gate = path.join(fs.mkdtempSync(path.join(T.base, 'gate-')), 'open');
    const a = T.runner(['recurring', 'run', '--due'], { DEVTEAM_TEST_RECURRING_UNLINK_GATE: gate });
    await until(() => fs.existsSync(`${gate}.waiting`) || a.child.exitCode !== null, 'a held at its takeover');
    const b = T.runner();
    await until(() => T.readLock()?.pid === b.child.pid || b.child.exitCode !== null, "b's lock in place");
    // every change to .lock while a takes over, as the kernel reports it (Linux: one per removal,
    // creation or rename onto it); a sleeps a second after its takeover, and b is in its own re-read
    const seen = [];
    const watcher = process.platform === 'linux' ? fs.watch(path.dirname(T.lockFile), (ev, f) => { if (f === path.basename(T.lockFile)) seen.push(Date.now()); }) : null;
    fs.writeFileSync(gate, '');
    const rs = await Promise.all([a.done, b.done]);
    watcher?.close();
    for (const r of rs) assert.equal(r.code, 0, `${r.out}${r.err}`);
    if (watcher) {
      const first = seen[0];
      const burst = seen.filter((t) => t - first < 300);
      assert.equal(burst.length, 1, `a takeover is one change to the lock (a rename over it), never a removal and then a create: ${burst.length} changes`);
    }
    assert.deepEqual(T.runs('ci').map(status), ['pass'], JSON.stringify(rs));
    const errs = T.runs('other').filter((l) => status(l) === 'error');
    assert.equal(errs.length, 1, `one error run for the stale lock's check: ${JSON.stringify(errs)} ${JSON.stringify(rs)}`);
    assert.equal(Date.parse(errs[0].run.slot), Date.parse(slot));
    assert.deepEqual(T.checkouts(), [], "the old runner's checkout is removed");
    // killed, not ended on its own: it sleeps 120 s
    for (const end = Date.now() + 10000; !gone && Date.now() < end;) await new Promise((r) => setTimeout(r, 100));
    assert.ok(gone, 'the marked group the lock did not name is killed');
    assert.equal(T.readLock(), null);
  } finally {
    if (g?.pid) try { process.kill(-g.pid, 'SIGKILL'); } catch {}
    T.done();
  }
});

test('A11: a runner facing a live lock within its budget, or a live reused pid within budget, exits at once and touches nothing', async () => {
  const T = setup('live', { slow: check({ run: 'sleep 15' }), ci: check({ run: 'echo ok' }) });
  try {
    const R1 = T.runner();
    // on slow (ci, first in name order, ends at once on its own)
    await until(() => T.readLock()?.current?.name === 'slow' && T.readLock()?.current?.pgid, 'the first runner mid-check on slow');
    const held = T.readLock();
    const before = T.allLines().length;
    const co = T.checkouts();
    assert.equal(co.length, 1);
    const r = await T.runner().done;
    assert.equal(r.code, 0);
    assert.match(`${r.out}${r.err}`, /holds the lock/);
    assert.ok(alive(held.pid) && groupAlive(held.current.pgid), 'the holder and its check group are untouched');
    assert.deepEqual(T.checkouts(), co);
    assert.equal(T.allLines().length, before, 'nothing logged');
    assert.deepEqual(T.readLock(), held);
    R1.child.kill('SIGKILL');
    try { process.kill(-held.current.pgid, 'SIGKILL'); } catch {}
    await R1.done;
    // a live process that is no runner (a reused pid), within its budget
    const other = T.sleeper();
    T.putLock({ pid: other, start: iso(Date.now()), budget_s: 600, checks: ['ci'], current: { name: 'ci', slot: iso(Date.now()) } });
    const n = T.allLines().length;
    const r2 = await T.runner().done;
    assert.match(`${r2.out}${r2.err}`, /holds the lock/);
    assert.ok(alive(other));
    assert.equal(T.allLines().length, n);
  } finally { T.done(); }
});

test("A8: a takeover removes only checkouts named with the old runner's pid", async () => {
  const T = setup('checkouts', { ci: check({ every: '1h' }) });
  try {
    T.addRun('ci', { slot: iso(Date.now() - 31 * 60000), at: iso(Date.now() - 30 * 60000) });
    const old = T.deadPid();
    const live = process.pid;
    const mine = `tmp-recurring-${old}-ci-${old}`;
    const theirs = `tmp-recurring-${live}-ci-${live}`;
    for (const n of [mine, theirs]) T.g(['worktree', 'add', '-q', '--detach', path.join(T.wtDir, n), 'HEAD']);
    T.putLock({ pid: old, start: iso(Date.now() - 60000), budget_s: 600, checks: ['ci'], current: null });
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.deepEqual(T.checkouts(), [theirs]);
    T.g(['worktree', 'remove', '--force', path.join(T.wtDir, theirs)]);
  } finally { T.done(); }
});

test('A5b: the takeover race forced (one runner held before its unlink while the other takes the lock): still exactly one runs the check', async () => {
  const T = setup('race', { ci: check({ run: 'echo ok' }) });
  try {
    T.putLock({ pid: T.deadPid(), start: iso(Date.now() - 60000), budget_s: 600, checks: [], current: null });
    // a reads the stale lock twice and holds before removing it; b then takes it over; then a
    // removes b's fresh lock and makes its own, inside b's one-second re-read
    const gate = path.join(fs.mkdtempSync(path.join(T.base, 'gate-')), 'open');
    const a = T.runner(['recurring', 'run', '--due'], { DEVTEAM_TEST_RECURRING_UNLINK_GATE: gate });
    await until(() => fs.existsSync(`${gate}.waiting`) || a.child.exitCode !== null, 'a held at its unlink');
    const b = T.runner();
    await until(() => T.readLock()?.pid === b.child.pid || b.child.exitCode !== null, "b's lock in place");
    fs.writeFileSync(gate, '');
    const rs = await Promise.all([a.done, b.done]);
    for (const r of rs) assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.deepEqual(T.runs('ci').map(status), ['pass'], JSON.stringify(rs));
    // the loser learns it lost at its re-read a second after its create, and says so (not only
    // stopped later by its lock rewrite failing)
    assert.equal(rs.filter((r) => /holds the lock/.test(`${r.out}${r.err}`)).length, 1, JSON.stringify(rs));
    assert.equal(T.readLock(), null);
  } finally { T.done(); }
});
