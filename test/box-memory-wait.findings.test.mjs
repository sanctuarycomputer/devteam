import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { until, sessionOf, hasTmux, freePort, serverUp, write } from './lib/kit.mjs';
import { TICKET, MESSAGES, fixture, phaseLine, startWait, untilLine } from './lib/wait-trace.mjs';
import { afterChange, count, git, isQuiet, returned } from './lib/kit-1205-box-memory-wait.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('a due sensor adds exactly one sensor poll child, and none while it is not due', async (t) => {
  const X = fixture('mw-sensor');
  t.after(() => X.F.done());
  const port = await freePort();
  // in a child process: the test's own event loop is blocked during its synchronous kit calls
  const srv = spawn(process.execPath, ['-e', `require('http').createServer((q, s) => s.end('ok')).listen(${port}, '127.0.0.1'); setTimeout(() => process.exit(0), 600000).unref()`], { stdio: 'ignore' });
  let w = null;
  try {
    await serverUp(`http://127.0.0.1:${port}/`);
    const sf = path.join(X.F.old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"gates": {', `"sensors": { "api": { "kind": "http", "url": "http://127.0.0.1:${port}/" } }, "gates": {`));
    git(X, ['commit', '-qm', 'a sensor', '--', 'docs/devteam/project/settings.md']);
    git(X, ['push', '-q', 'origin', 'HEAD:main']);
    w = startWait(X);
    await untilLine(w, (l) => l.cycle >= 3, 'four snapshots');
    const L = w.lines();
    const POLL = ['sensor', 'poll', '--due', '--json'];
    assert.equal(count(L[0], POLL), 1, `the due sensor is polled once: ${JSON.stringify(L[0].children)}`);
    assert.equal(count(L[0], MESSAGES), 1);
    assert.equal(count(L[0], ['metrics', '--json']), 1);
    assert.equal(L[0].children.length, 3);
    for (const l of L.slice(1, 4)) assert.ok(isQuiet(l), `cycle ${l.cycle}: not due, quiet: ${JSON.stringify(l)}`);
  } finally { w?.kill(); srv.kill(); }
});

test('a pane at a prompt wakes the wait on the next cycle, with the log unchanged', { skip: !hasTmux && 'tmux not installed' }, async (t) => {
  const X = fixture('mw-pane');
  const env = X.F.env();
  const S = sessionOf(X.F.old, X.name);
  t.after(() => { spawnSync('tmux', ['kill-session', '-t', `=${S}`], { env }); X.F.done(); });
  const w = startWait(X);
  try {
    await untilLine(w, (l) => l.cycle >= 1, 'a quiet line');
    spawnSync('tmux', ['new-session', '-d', '-s', S, '-n', TICKET, 'sh -c \'printf "Bash command\\n  rm -rf build\\nDo you want to proceed?\\n> 1. Yes\\n  2. No\\n"; exec sleep 600\''], { env });
    await until(() => /proceed/.test(spawnSync('tmux', ['capture-pane', '-p', '-t', `=${S}:${TICKET}`], { env, encoding: 'utf8' }).stdout ?? ''), 'the pane shows its prompt');
    const at = Date.now();
    const N = await afterChange(w, at);
    const { out } = await returned(w, N);
    assert.match(out, new RegExp(`^something needs you:\\n[\\s\\S]*finding blocked-prompt ${TICKET}: `));
    const L = w.lines();
    assert.ok(L.at(-1).cycle <= N, `woke on cycle ${L.at(-1).cycle}, after the first snapshot started after the prompt (${N})`);
    assert.equal(new Set(L.map((l) => l.key)).size, 1, 'the log key held throughout');
  } finally { w.kill(); }
});

test('a worker gone stale as time passes wakes the wait on the next cycle, with the log unchanged', async (t) => {
  const X = fixture('mw-stale');
  t.after(() => X.F.done());
  // a fake clock: each new process reads the offset once at its start; wait itself started at 0
  const dir = fs.mkdtempSync(path.join(X.F.base, 'clock-'));
  const clock = path.join(dir, 'clock.mjs');
  const offset = path.join(dir, 'offset');
  write(offset, '0');
  write(clock, `import fs from 'node:fs';
let off = 0;
try { off = Number(fs.readFileSync(process.env.DT_TEST_CLOCK, 'utf8')) || 0; } catch {}
if (off) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); }
    static now() { return Real.now() + off; }
  };
}
`);
  const w = startWait(X, { NODE_OPTIONS: `--import ${clock}`, DT_TEST_CLOCK: offset });
  try {
    await untilLine(w, (l) => l.cycle >= 1, 'a quiet line');
    write(offset, String((30 + 5) * 60000)); // stale_after_minutes (30) and five
    const at = Date.now();
    const N = await afterChange(w, at);
    const { out } = await returned(w, N);
    assert.match(out, new RegExp(`finding stale-worker ${TICKET}: silent for`));
    const L = w.lines();
    assert.ok(L.at(-1).cycle <= N, `woke on cycle ${L.at(-1).cycle}, after the first snapshot started after the clock moved (${N})`);
    assert.equal(new Set(L.map((l) => l.key)).size, 1, 'the log key held throughout');
  } finally { w.kill(); }
});

test("wait's memory holds over 20 cycles", async (t) => {
  const X = fixture('mw-rss');
  t.after(() => X.F.done());
  const w = startWait(X);
  try {
    await untilLine(w, (l) => l.cycle >= 10, 'ten cycles');
    phaseLine(X.F, 'build', 'build', { note: 'mid-run' }); // a read mid-run
    const L20 = await untilLine(w, (l) => l.cycle >= 20, 'twenty cycles');
    const L1 = w.lines()[1];
    assert.ok(w.lines().slice(11).some((l) => count(l, MESSAGES) === 1), 'the append was read, by the messages child');
    const grew = L20.rss - L1.rss;
    assert.ok(grew <= 30 * 1024 * 1024, `RSS grew ${Math.round(grew / 1048576)} MB from cycle 1 to cycle 20`);
  } finally { w.kill(); }
});
