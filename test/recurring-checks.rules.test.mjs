// Recurring checks (kit-163): a due check runs in its own checkout at main's sha, and its exit and
// last_line rules, timeouts and a checkout that cannot be made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { check, iso, RUN, setup, status } from './lib/kit-1202-recurring-checks.mjs';
import { write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('A17: a due check runs in an unseeded detached checkout of main at its sha and logs one line', async () => {
  const awk = "awk 'BEGIN{for(i=0;i<400;i++)print \"line \" i \" ..................................................\"}'";
  const T = setup('one', { ci: check({ every: '1h', run: `${awk}; touch made-here; test ! -e SETUP_RAN && test ! -e HOOK_RAN && echo unseeded; git rev-parse HEAD` }) }, { settings: (j) => { j.worktree_setup = 'touch SETUP_RAN'; } });
  try {
    // a tracked hooks folder main's config points at (as husky sets it): no hook runs in the checkout (final-2 F3)
    write(path.join(T.old, 'hooks', 'post-checkout'), '#!/bin/sh\ntouch HOOK_RAN\n');
    fs.chmodSync(path.join(T.old, 'hooks', 'post-checkout'), 0o755);
    T.g(['add', '-A', 'hooks']);
    T.g(['commit', '-qm', 'main: a tracked hook']);
    T.g(['push', '-q', 'origin', 'main']);
    T.g(['fetch', '-q', 'origin']);
    T.g(['config', 'core.hooksPath', 'hooks']);
    T.addRun('ci', { slot: iso(Date.now() - 2 * 3600000), at: iso(Date.now() - 61 * 60000) });
    const d = T.dueOf('ci');
    assert.equal(d.due, true, JSON.stringify(d));
    const before = T.runs('ci').length;
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    const lines = T.runs('ci').slice(before);
    assert.equal(lines.length, 1, JSON.stringify(lines));
    const [l] = lines;
    assert.equal(l.by, 'supervisor');
    assert.equal(l.detector, 'recurring');
    assert.equal(l.source, 'recurring');
    assert.equal(status(l), 'pass', JSON.stringify(l));
    assert.equal(l.run.sha, T.mainSha());
    assert.equal(l.run.exit, 0);
    assert.equal(typeof l.run.seconds, 'number');
    assert.equal(Date.parse(l.run.slot), Date.parse(d.slot), 'the line records the slot it was due for');
    assert.ok(l.run.excerpt.length <= 200, l.run.excerpt);
    assert.ok(l.run.excerpt.includes(T.mainSha()), `the excerpt is the output's end: ${l.run.excerpt}`);
    assert.ok(l.run.excerpt.includes('unseeded'), `neither worktree_setup nor a hook ran there: ${l.run.excerpt}`);
    assert.ok(!l.run.excerpt.includes('line 0 '), l.run.excerpt);
    const tdir = path.join(T.old, RUN, 'recurring', 'ci');
    const tails = fs.readdirSync(tdir).map((f) => cliRead(fs.readFileSync, fs, path.join(tdir, f), 'utf8'));
    assert.equal(tails.length, 1);
    assert.ok(Buffer.byteLength(tails[0]) <= 16384, `the tail is at most 16 KB (${Buffer.byteLength(tails[0])})`);
    assert.ok(tails[0].includes(T.mainSha()), "the tail is the output's end");
    assert.equal(T.g(['status', '--porcelain']), '', 'the main checkout is unchanged');
    assert.ok(!fs.existsSync(path.join(T.old, 'made-here')) && !fs.existsSync(path.join(T.old, 'SETUP_RAN')));
    assert.deepEqual(T.checkouts(), [], 'the checkout is removed');
    assert.equal(T.readLock(), null, 'the lock is released');
    assert.equal(T.dueOf('ci').due, false);
  } finally { T.done(); }
});

test('A18: exit and last_line rules pass and fail on the right numbers; a timeout, exit 126 and 127, and a non-numeric line are error', async () => {
  const rules = { exit: { exit: 'nonzero' }, above: { last_line: { above: 5 } }, below: { last_line: { below: 5 } }, isnot: { last_line: { is_not: 'ok' } } };
  const jobs = {
    'ex-pass': check({ run: 'true' }), 'ex-fail': check({ run: 'false' }),
    'ab-fail': check({ run: 'echo 6', fail: rules.above }), 'ab-pass': check({ run: 'echo 4', fail: rules.above }),
    'be-fail': check({ run: 'echo 4', fail: rules.below }), 'be-pass': check({ run: 'echo 6', fail: rules.below }),
    'is-pass': check({ run: 'echo ok', fail: rules.isnot }), 'is-fail': check({ run: 'echo bad', fail: rules.isnot }),
    'ab-word': check({ run: 'echo n/a', fail: rules.above }), 'be-word': check({ run: 'echo n/a', fail: rules.below }), 'ab-none': check({ run: 'true', fail: rules.above }),
  };
  for (const [k, f] of Object.entries(rules)) {
    jobs[`to-${k}`] = check({ run: 'echo 1; sleep 30', timeout_s: 1, fail: f });
    jobs[`nx-${k}`] = check({ run: 'echo 1; ./noexec.sh', fail: f });
    jobs[`nf-${k}`] = check({ run: 'echo 1; no-such-tool-kit163', fail: f });
  }
  const T = setup('rules', jobs, { files: { 'noexec.sh': 'echo hi\n' } });
  try {
    const r = await T.runner().done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    const want = { 'ex-pass': 'pass', 'ex-fail': 'fail', 'ab-fail': 'fail', 'ab-pass': 'pass', 'be-fail': 'fail', 'be-pass': 'pass', 'is-pass': 'pass', 'is-fail': 'fail', 'ab-word': 'error', 'be-word': 'error', 'ab-none': 'error' };
    for (const k of Object.keys(rules)) { want[`to-${k}`] = 'error'; want[`nx-${k}`] = 'error'; want[`nf-${k}`] = 'error'; }
    const got = Object.fromEntries(Object.keys(jobs).map((k) => [k, T.runs(k).map(status)]));
    assert.deepEqual(got, Object.fromEntries(Object.entries(want).map(([k, v]) => [k, [v]])));
    assert.equal(T.runs('ab-fail')[0].run.value, 6);
    assert.equal(T.runs('nx-exit')[0].run.exit, 126);
    assert.equal(T.runs('nf-exit')[0].run.exit, 127);
    assert.equal(T.runs('to-exit')[0].run.exit, undefined, 'a killed check has no exit');
  } finally { T.done(); }
});

test('A10: a checkout that cannot be made logs an error run and the runner goes on to the next due check', async () => {
  const T = setup('nocheckout', { aa: check({ run: 'true' }), bb: check({ run: 'true' }) });
  try {
    const r = await T.runner(['recurring', 'run', '--due'], { DEVTEAM_TEST_RECURRING_NO_CHECKOUT: 'aa' }).done;
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    const [a] = T.runs('aa');
    assert.equal(status(a), 'error', JSON.stringify(a));
    assert.match(a.run.excerpt, /the checkout could not be made: /);
    assert.match(a.run.excerpt, /already exists/, "git's own refusal, so git ran");
    assert.deepEqual(T.runs('bb').map(status), ['pass']);
  } finally { T.done(); }
});
