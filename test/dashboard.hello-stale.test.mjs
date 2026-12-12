// A dashboard's /api/hello when its hello child keeps failing: the box's alert is read live from
// ~/.box/alert as it is served (a cleared one goes, a new one shows, with no good refresh), hello_at
// stays at the last good hello, and the dashboard's log names the failure once a streak.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { dashboardOnFreePort, fleetFixture, until, write } from './lib/kit.mjs';

test('hello: a cleared box alert goes and a new one shows while the hello child fails; hello_at says how old the rest is', { timeout: 300000 }, async () => {
  const F = fleetFixture('hello-stale', { home: true });
  const alertFile = path.join(F.home, '.box', 'alert');
  // the hello child (and only it) fails while this file is there: a preload every node child gets
  const failFlag = path.join(F.base, 'hello-fails');
  const preload = path.join(F.base, 'hello-fail.mjs');
  write(preload, "import fs from 'node:fs';\nif (process.argv[2] === 'hello' && process.env.HELLO_FAIL_FLAG && fs.existsSync(process.env.HELLO_FAIL_FLAG)) { process.stderr.write('stand-in: hello fails\\n'); process.exit(3); }\n");
  write(alertFile, 'disk nearly full\n');
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({ DEVTEAM_HELLO_MS: '1000', HELLO_FAIL_FLAG: failFlag, NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import ${pathToFileURL(preload).href}`].filter(Boolean).join(' ') }));
  after(async () => { await dash.stop(); F.done(); });
  const hello = async () => (await fetch(`http://127.0.0.1:${port}/api/hello`)).json();
  const logFile = path.join(F.old, 'docs/devteam/run/dashboard.log');
  const logged = () => { try { return fs.readFileSync(logFile, 'utf8'); } catch { return ''; } };

  const first = await until(async () => { const h = await hello(); return h.hello_at ? h : null; }, 'a good hello');
  assert.match(first.hello_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(first.box_alert, 'disk nearly full');
  assert.match(first.alert, /(^| · )disk nearly full$/, 'folded at the end of alert, for older readers');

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
  assert.doesNotMatch(cleared.alert ?? '', /disk nearly full/, 'nor folded into alert');
  assert.equal(cleared.hello_at, at, 'hello_at stays at the last good hello');

  // a new alert shows without waiting for a refresh that works
  write(alertFile, 'memory high\n');
  const raised = await hello();
  assert.equal(raised.box_alert, 'memory high');
  assert.match(raised.alert, /(^| · )memory high$/);
  assert.doesNotMatch(raised.alert, /disk nearly full/);
  assert.equal(raised.hello_at, at);

  // a few more failed refreshes: still one line for the streak
  await new Promise((r) => setTimeout(r, 3500));
  assert.equal((await hello()).hello_at, at);
  assert.equal(logged().match(/hello refresh failed/g)?.length, 1, 'logged once a streak, not every refresh');

  // the child works again: a newer hello, and the log says so
  fs.rmSync(failFlag);
  const back = await until(async () => { const h = await hello(); return h.hello_at > at ? h : null; }, 'a good hello again');
  assert.equal(back.box_alert, 'memory high');
  assert.match(logged(), /hello refresh works again \(it failed from exit 3: stand-in: hello fails\)/);
});
