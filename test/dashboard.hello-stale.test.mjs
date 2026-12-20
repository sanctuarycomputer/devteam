// A dashboard's /api/hello when its hello child keeps failing: the box's alert is read live from
// ~/.box/alert as it is served (a cleared one goes, a new one shows, with no good refresh), hello_at
// stays at the last good hello, and the dashboard's log names a streak once (2 failed refreshes long,
// at most once in 10 minutes).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { dashboardOnFreePort, fleetFixture, until, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The hello child (and only it) fails while failFlag is there, and waits the ms slowFlag holds first:
// a preload every node child of the dashboard gets.
function stand(F) {
  const failFlag = path.join(F.base, 'hello-fails');
  const slowFlag = path.join(F.base, 'hello-slow');
  const preload = path.join(F.base, 'hello-stand.mjs');
  write(preload, `import fs from 'node:fs';
if (process.argv[2] === 'hello') {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(fs.readFileSync(process.env.HELLO_SLOW_FLAG, 'utf8')) || 0); } catch {}
  if (fs.existsSync(process.env.HELLO_FAIL_FLAG)) { process.stderr.write('stand-in: hello fails\\n'); process.exit(3); }
}
`);
  const env = (extra = {}) => F.env({ DEVTEAM_HELLO_MS: '1000', HELLO_FAIL_FLAG: failFlag, HELLO_SLOW_FLAG: slowFlag, NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import ${pathToFileURL(preload).href}`].filter(Boolean).join(' '), ...extra });
  return { failFlag, slowFlag, env };
}

test('hello: a cleared box alert goes and a new one shows while the hello child fails; hello_at says how old the rest is', { timeout: 300000 }, async () => {
  const F = fleetFixture('hello-stale', { home: true });
  const alertFile = path.join(F.home, '.box', 'alert');
  const { failFlag, slowFlag, env } = stand(F);
  write(alertFile, 'disk nearly full\n');
  // the first hello takes over 20 s (the old fixed timeout): under the default 90 s it still lands
  write(slowFlag, '21000');
  // the project's own alert: its supervisor stopped at a usage limit (accounts-tick's state, fresh for 10 min)
  const OWN = 'The supervisor stopped at a usage limit: type "continue" in its terminal';
  write(path.join(F.old, 'docs/devteam/run/accounts.json'), `${JSON.stringify({ at: new Date().toISOString(), supervisor_limit: true })}\n`);
  const { dash, port } = await dashboardOnFreePort(F.old, env());
  after(async () => { await dash.stop(); F.done(); });
  const hello = async () => (await fetch(`http://127.0.0.1:${port}/api/hello`)).json();
  const logFile = path.join(F.old, 'docs/devteam/run/dashboard.log');
  const logged = () => { try { return cliRead(fs.readFileSync, fs, logFile, 'utf8'); } catch { return ''; } };

  const first = await until(async () => { const h = await hello(); return h.hello_at ? h : null; }, 'a good hello');
  fs.rmSync(slowFlag);
  assert.doesNotMatch(logged(), /hello refresh failed/, 'a hello child slower than 20 s is not a failure');
  assert.match(first.hello_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(first.box_alert, 'disk nearly full');
  assert.equal(first.alert, `${OWN} · disk nearly full`, 'the project\'s own, the box\'s folded at its end for older readers');

  // from now on every refresh fails: the hello kept is the last good one
  write(failFlag, '');
  await until(() => /hello refresh failed \(exit 3: stand-in: hello fails\); serving the hello from /.test(logged()), 'the failure logged');
  const at = (await hello()).hello_at;
  assert.ok(at >= first.hello_at);
  assert.match(logged(), new RegExp(`hello refresh failed \\(exit 3: stand-in: hello fails\\); serving the hello from ${at.replace(/[.]/g, '\\.')}\\n`));

  // cleared: gone at once, from box_alert and from alert's end, with no good refresh since
  fs.rmSync(alertFile);
  const cleared = await hello();
  assert.equal(cleared.box_alert, undefined, 'a cleared box alert is never served from the kept hello');
  assert.equal(cleared.alert, OWN, 'nor folded into alert: the project\'s own part stays');
  assert.equal(cleared.hello_at, at, 'hello_at stays at the last good hello');

  // a new alert shows without waiting for a refresh that works
  write(alertFile, 'memory high\n');
  const raised = await hello();
  assert.equal(raised.box_alert, 'memory high');
  assert.equal(raised.alert, `${OWN} · memory high`);
  assert.equal(raised.hello_at, at);

  // a few more failed refreshes: still one line for the streak
  await new Promise((r) => setTimeout(r, 3500));
  assert.equal((await hello()).hello_at, at);
  assert.equal(logged().match(/hello refresh failed/g)?.length, 1, 'logged once a streak, not every refresh');

  // the child works again: a newer hello, and the log says so
  fs.rmSync(failFlag);
  const back = await until(async () => { const h = await hello(); return h.hello_at > at ? h : null; }, 'a good hello again');
  assert.equal(back.box_alert, 'memory high');
  assert.equal(back.alert, `${OWN} · memory high`);
  assert.match(logged(), /hello refresh works again after \d+ failed \(it failed from exit 3: stand-in: hello fails\)/);

  // a second streak inside 10 minutes of the first line: kept, but not logged again (a flapping hello writes little)
  write(failFlag, '');
  const again = (await hello()).hello_at;
  await new Promise((r) => setTimeout(r, 4000));
  const still = (await hello()).hello_at;
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal((await hello()).hello_at, still, 'the second streak is on: hello_at stays');
  assert.ok(still >= again);
  assert.equal(logged().match(/hello refresh failed/g)?.length, 1, 'at most one failure line in 10 minutes');
  assert.equal(logged().match(/hello refresh works again/g)?.length, 1);
});

test('hello: DEVTEAM_HELLO_TIMEOUT_MS bounds the hello child, and the log names it', { timeout: 300000 }, async () => {
  const F = fleetFixture('hello-timeout', { home: true });
  const { slowFlag, env } = stand(F);
  write(slowFlag, '5000');
  const { dash, port } = await dashboardOnFreePort(F.old, env({ DEVTEAM_HELLO_TIMEOUT_MS: '1000' }));
  after(async () => { await dash.stop(); F.done(); });
  const logFile = path.join(F.old, 'docs/devteam/run/dashboard.log');
  await until(() => { try { return /hello refresh failed \(timeout 1s\); serving the hello from never \(none yet\)/.test(cliRead(fs.readFileSync, fs, logFile, 'utf8')); } catch { return false; } }, 'the timeout logged');
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/api/hello`)).json()).hello_at, null, 'no good hello yet');
});
