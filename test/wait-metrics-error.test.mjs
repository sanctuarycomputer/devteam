// kit-1661: when wait's metrics child fails, the report names its error line, never Node's
// 'Node.js vNN' footer, and the failed run's whole stderr is kept in run/wait-metrics-stderr.txt,
// which every metrics-failure report names. The failures are real children: a module preloaded
// through NODE_OPTIONS acts only in a child whose command is metrics (KIT1661_CHILD says how: crash,
// as an uncaught error in the kit would; a thrown string; a footer with no caret; output that isn't JSON; a hang),
// and leaves the wait and its other children alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fixture, startWait } from './lib/wait-trace.mjs';
import { returned } from './lib/kit-1205-box-memory-wait.mjs';

const SAID = "; the last failed run's whole stderr is in run/wait-metrics-stderr.txt";
const ERROR = "TypeError: Cannot read properties of null (reading 'findings')";
const PRELOAD = `const how = process.env.KIT1661_CHILD;
if (process.argv[2] === 'metrics') {
  if (how === 'crash') { const r = null; r.findings; }
  if (how === 'throw-string') throw 'kit-1661 thrown string';
  if (how === 'no-caret') { process.stderr.write('Error: no caret here\\n    at f (x.mjs:1:1) {\\n  code: \\'ERR_X\\'\\n}\\n\\nNode.js v0.0.0\\n'); process.exit(1); }
  if (how === 'not-json') { process.stderr.write('kit-1661 not-json stderr\\n'); process.stdout.write('this is not json\\n'); process.exit(0); }
  if (how === 'hang') { process.stderr.write('kit-1661 hang stderr\\n'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600000); }
}
`;

// the env that has the metrics child fail as `how` says (any NODE_OPTIONS the fixture sets kept)
function failing(X, how) {
  const dir = path.join(X.F.base, 'kit-1661-preload');
  const file = path.join(dir, 'preload.mjs');
  if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, PRELOAD); }
  const NODE_OPTIONS = [X.F.env({}).NODE_OPTIONS, `--import=${file}`].filter(Boolean).join(' ');
  return { NODE_OPTIONS, KIT1661_CHILD: how };
}
const kept = (X) => fs.readFileSync(path.join(X.F.old, 'docs/devteam/run/wait-metrics-stderr.txt'), 'utf8');
// a wait's report of the last failure is held for a tick: forget it, so the next wait of the same kind reports
const forget = (X) => fs.rmSync(path.join(X.F.old, 'docs/devteam/run/wait-metrics-failed'), { force: true });
// a wait that returns on its first snapshot: its first line
async function firstLine(X, env, minutes) {
  const w = startWait(X, env, minutes);
  try {
    const r = await returned(w, 0);
    assert.equal(r.code, 0, r.err);
    return r.out.split('\n')[0];
  } finally { w.kill(); }
}
// a wait that runs out its tick (minutes): its first line
async function tickLine(X, env, minutes) {
  const w = startWait(X, env, minutes);
  try {
    const r = await w.done;
    assert.equal(r.code, 0, r.err);
    return r.out.split('\n')[0];
  } finally { w.kill(); }
}
const reason = (line) => line.slice(0, line.indexOf('): the tick is due'));

test('an uncaught error in metrics is reported by its error line, and its whole stderr is kept', async (t) => {
  const X = fixture('mw-crash');
  t.after(() => X.F.done());
  const env = failing(X, 'crash');
  const first = await firstLine(X, env);
  assert.equal(reason(first), `metrics failed (exit 1: ${ERROR}`, `the error line, not the footer: ${first}`);
  assert.doesNotMatch(first, /Node\.js v\d/, 'the footer is not the reason');
  assert.ok(first.endsWith(`look at why (devteam.mjs metrics --json)${SAID}`), `the report names the file: ${first}`);
  // the same crash run by hand prints this stderr: the file holds all of it, byte for byte
  const byHand = spawnSync(process.execPath, [X.DT, 'metrics', '--json'], { cwd: X.F.old, env: { ...X.F.env({}), ...env }, encoding: 'utf8', timeout: 60000 });
  assert.equal(byHand.status, 1, byHand.stderr);
  assert.ok(byHand.stderr.includes(ERROR) && byHand.stderr.trimEnd().endsWith(`Node.js ${process.version}`), byHand.stderr);
  assert.equal(kept(X), byHand.stderr, 'the whole stderr, footer and stack included');
  // Node's footer with no caret line: the error's own line, not a stack frame, a field or the '}'
  forget(X);
  const noCaret = await firstLine(X, failing(X, 'no-caret'));
  assert.equal(reason(noCaret), 'metrics failed (exit 1: Error: no caret here', `no caret: ${noCaret}`);
  // a thrown string: Node prints it under the caret, with a hint line after it
  forget(X);
  const thrown = await firstLine(X, failing(X, 'throw-string'));
  assert.equal(reason(thrown), 'metrics failed (exit 1: kit-1661 thrown string', `the line under the caret: ${thrown}`);
});

test("a die()'s message is reported as today, and each failed run's stderr replaces the last", async (t) => {
  const X = fixture('mw-die');
  t.after(() => X.F.done());
  await firstLine(X, failing(X, 'crash'));
  assert.match(kept(X), /^TypeError: /m, 'the crash is kept first');
  forget(X); // the crash's report would hold a second exit 1 quiet for the tick
  const first = await firstLine(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' });
  const m = /^metrics failed \(exit 1: devteam: metrics failed \(test, pid (\d+)\)\): the tick is due; look at why \(devteam\.mjs metrics --json\)(.*)$/.exec(first);
  assert.ok(m, `die's own line, as today: ${first}`);
  assert.equal(m[2], SAID, 'and the report names the file');
  assert.equal(kept(X), `devteam: metrics failed (test, pid ${m[1]}) \n`, 'overwritten with this run\'s stderr alone');
  // output that isn't JSON (a new kind, so it reports): its stderr is kept too
  const notJson = await firstLine(X, failing(X, 'not-json'));
  assert.equal(notJson, `metrics failed (its output was not JSON): the tick is due; look at why (devteam.mjs metrics --json)${SAID}`, `the not-JSON report: ${notJson}`);
  assert.equal(kept(X), 'kit-1661 not-json stderr\n', 'a not-JSON run keeps its stderr');
  // a hang killed at the child timeout: what it wrote before is kept
  const hang = await firstLine(X, { ...failing(X, 'hang'), DEVTEAM_TEST_WAIT_CHILD_TIMEOUT_MS: '3000' });
  assert.equal(hang, `metrics failed (timed out after 3s): the tick is due; look at why (devteam.mjs metrics --json)${SAID}`, `the timeout report: ${hang}`);
  assert.equal(kept(X), 'kit-1661 hang stderr\n', 'a timed-out run keeps what it wrote');
});

test('the reports at the end of a tick name the error line and the file too', async (t) => {
  const X = fixture('mw-later');
  t.after(() => X.F.done());
  const tick = 0.25; // 15 s: a wait started within it after a report holds the same kind quiet
  // a die reported, then a wait in which every run crashes: quiet each time, said at the tick's end
  await firstLine(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' }, tick);
  const still = await tickLine(X, failing(X, 'crash'), tick);
  assert.equal(still, `metrics still failing (exit 1: ${ERROR}): the tick is due; look at why (devteam.mjs metrics --json)${SAID}`, `the still-failing report: ${still}`);
  assert.match(kept(X), /^TypeError: /m, 'the last crash is kept');
  // a die reported again (the first is past its tick), then a wait whose second run dies and third works
  await firstLine(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' }, tick);
  const flap = await tickLine(X, { DEVTEAM_TEST_WAIT_FAIL_METRICS: '1' }, tick);
  assert.match(flap, /^metrics failed 1 time\(s\) in this wait, last \(exit 1: devteam: metrics failed \(test, pid \d+\)\), and its last run worked: the tick is due; look at why \(devteam\.mjs metrics --json\)(.*)$/, flap);
  assert.ok(flap.endsWith(SAID), `the report names the file: ${flap}`);
});
