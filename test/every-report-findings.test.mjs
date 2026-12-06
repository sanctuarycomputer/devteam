// wait's every-report findings (EVERY_REPORT_FINDINGS: log-unsynced, observe-metrics-overdue): each
// open one that is not acked is said on every report, exactly once. A report that already names it as
// a high finding (the wake line `kind subject: …`, or a mid-wait `finding kind subject: …`) does not
// add it again; and a high one the report doesn't name (spent and already woken on, or woken within
// standing_high_hours) is still added, so a spent log-unsynced is never said once and then dropped.
// Fixture fleet, real CLI; time moves by runs whose clock (Date.now and new Date()) is shifted
// forward, never by sleeping.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const F = fleetFixture('every-report');
after(() => F.done());
const { old } = F;
const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
// every clock the kit reads, `hours` ahead
const shifted = (hours) => `const R = Date; const off = ${hours * H}; class D extends R { constructor(...a) { super(...(a.length ? a : [R.now() + off])); } static now() { return R.now() + off; } } globalThis.Date = D;`;
const env = (hours) => ({ ...F.env(SUP), NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(shifted(hours))}` });
const raw = (args, hours) => {
  const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(hours), encoding: 'utf8' });
  assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};
const KINDS = ['log-unsynced', 'observe-metrics-overdue'];
const findings = (hours) => json(raw(['metrics', '--json'], hours)).findings.filter((f) => KINDS.includes(f.kind));
let n = 0;
// a line in run/log, written by the kit `hours` ahead
const logAt = (hours) => raw(['problem', 'add', '--title', `line ${++n}`, '--severity', '1'], hours);
const waitAt = (hours) => raw(['wait', '--minutes', '0.05'], hours);
const count = (s, key) => s.split(key).length - 1;
const LU = 'log-unsynced log-sync: ';
const OMO = 'observe-metrics-overdue observe-metrics: ';

test('every-report findings: once per report, high or not', async (t) => {
  await t.test('both open and medium: each said once', () => {
    logAt(0);
    logAt(40); // never synced for 40 h; no spend line in the 40 h since the log began, busy now
    assert.deepEqual(findings(40).map((f) => `${f.severity} ${f.kind}`).sort(), ['medium log-unsynced', 'medium observe-metrics-overdue']);
    const out = waitAt(40);
    assert.equal(count(out, LU), 1, out);
    assert.equal(count(out, OMO), 1, out);
  });

  const SPENT = 40 + 25 * 3;
  await t.test('log-unsynced set aside ack_budget (3) times, each lapsed: high and spent', () => {
    for (const h of [40, 40 + 25, 40 + 50]) {
      logAt(h);
      raw(['ack', 'log-unsynced', 'log-sync', '--reason', 'test'], h);
    }
    logAt(SPENT);
    const f = findings(SPENT).find((x) => x.kind === 'log-unsynced');
    assert.equal(f.severity, 'high');
    assert.equal(f.ack_spent, true);
  });

  await t.test('the wake names it as high: not said again; the reports after: still said, once', () => {
    const wake = waitAt(SPENT);
    assert.match(wake, /^ {2}log-unsynced log-sync: /m, `the wake line names it\n${wake}`);
    assert.equal(count(wake, LU), 1, `once in the wake report, not again as a ride-along line\n${wake}`);
    assert.equal(count(wake, OMO), 1, wake);
    for (let i = 1; i <= 2; i++) {
      const out = waitAt(SPENT);
      assert.match(out, /^ {2}finding log-unsynced log-sync: /m, `wait ${i}: spent and already woken on, still on the report\n${out}`);
      assert.equal(count(out, LU), 1, `wait ${i}\n${out}`);
      assert.equal(count(out, OMO), 1, `wait ${i}\n${out}`);
    }
  });

  await t.test('acked: observe-metrics-overdue leaves the report, log-unsynced stays', () => {
    raw(['ack', 'observe-metrics-overdue', 'observe-metrics', '--reason', 'test'], SPENT);
    const out = waitAt(SPENT);
    assert.equal(count(out, OMO), 0, out);
    assert.equal(count(out, LU), 1, out);
  });
});
