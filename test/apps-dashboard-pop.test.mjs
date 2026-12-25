// kit-1100: the dashboard's Back gate (spec rows G2c and G2d). index.html runs its own popstate handlers and
// Next never sees a page entry; the app's gate, src/lib/shell-pop.ts, runs the views' handlers first and then
// hides a page entry's state, so Next's listener (registered after the gate's: src/instrumentation-client.ts
// imports views/shell/pop.ts before Next hydrates) returns without reloading or traversing.
//   G2c: the gate's logic, over the built module lib-dist/lib/shell-pop.js; skipped, saying so, when lib-dist/
//        isn't built, and failed rather than skipped with CI set in a tree.
//   G2d: the source guard: no page write to history but through replaceEntry, no popstate listener but the gate's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'apps', 'dashboard');
const SRC = path.join(DASH, 'src');
const KIT = path.join(ROOT, 'docs', 'devteam');
const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'));
const built = fs.existsSync(path.join(DASH, 'lib-dist'));
const lib = () => import(pathToFileURL(path.join(DASH, 'lib-dist', 'lib', 'shell-pop.js')).href);

// a popstate event as Chrome hands it to window's listeners: its state a value the listener reads
function popEvent(state) {
  const e = new Event('popstate');
  Object.defineProperty(e, 'state', { value: state, configurable: true });
  return e;
}

test('G2c the Back gate: the views\' handlers in order, then a page entry\'s state hidden from Next', {
  skip: built ? false : (process.env.CI && inTree ? false : 'apps/dashboard/lib-dist/ is not built (npm run build in apps/dashboard, or node test/split/apps-try.mjs test/apps-dashboard-pop.test.mjs)'),
}, async (t) => {
  const { pageEntry, popGate } = await lib();

  await t.test('(1) each handler runs once, in the order it was registered, whatever its capture flag', () => {
    const gate = popGate();
    const ran = [];
    gate.onPop(() => ran.push('data'));
    // index.html adds uploadRouted with capture (S8), which changes nothing at the target: a flag passed here
    // (one onPop ignores) must not move it ahead
    gate.onPop(() => ran.push('attachments'), true);
    gate.onPop(() => ran.push('third'));
    gate.run(popEvent({ page: '#x', depth: 0, openedHere: false }));
    assert.deepEqual(ran, ['data', 'attachments', 'third']);
  });

  await t.test('(2) a page entry is any state but null, undefined and Next\'s own', () => {
    for (const s of [{ page: '#x', depth: 0, openedHere: false }, 0, '', false, 's']) assert.equal(pageEntry(s), true, `pageEntry(${JSON.stringify(s)})`);
    for (const s of [null, undefined, { __NA: true }]) assert.equal(pageEntry(s), false, `pageEntry(${JSON.stringify(s)})`);
  });

  await t.test('(3) a later listener still runs: on a page entry it reads null, on Next\'s the state unchanged', () => {
    const target = new EventTarget();
    const gate = popGate();
    let handled = 0;
    gate.onPop(() => { handled += 1; });
    const seen = [];
    target.addEventListener('popstate', (e) => gate.run(e));
    target.addEventListener('popstate', (e) => seen.push(e.state));
    target.dispatchEvent(popEvent({ page: '#x', depth: 0, openedHere: false }));
    assert.deepEqual(seen, [null], 'the listener after the gate ran once and read null: Next returns on a falsy state');
    const next = { __NA: true };
    target.dispatchEvent(popEvent(next));
    assert.equal(seen.length, 2, 'the listener after the gate ran on Next\'s entry too');
    assert.equal(seen[1], next, 'Next\'s entry reaches it unchanged');
    assert.equal(handled, 2, 'the views\' handler ran on both');
  });

  await t.test('(4) a throwing handler doesn\'t stop the rest; its error is thrown on a timer', () => {
    const real = globalThis.setTimeout;
    const later = [];
    globalThis.setTimeout = (fn, ms) => { later.push(fn); return 0; };
    try {
      const gate = popGate();
      const ran = [];
      const boom = new Error('a view\'s handler threw');
      gate.onPop(() => { ran.push(1); throw boom; });
      gate.onPop(() => ran.push(2));
      const e = popEvent({ page: '#x', depth: 0, openedHere: false });
      gate.run(e);
      assert.deepEqual(ran, [1, 2], 'the handler after the throwing one ran');
      assert.equal(e.state, null, 'the state is hidden all the same');
      assert.equal(later.length, 1, 'the error waits on one timer');
      assert.throws(() => later[0](), (err) => err === boom, 'the timer throws the handler\'s own error');
    } finally {
      globalThis.setTimeout = real;
    }
  });

  await t.test('(5) the shell mounts Data before Attachments: their handlers register in that order', () => {
    const src = cliRead(fs.readFileSync, fs, path.join(SRC, 'views', 'shell', 'index.tsx'), 'utf8');
    const d = src.indexOf('<Data />'), a = src.indexOf('<Attachments />');
    assert.ok(d >= 0 && a >= 0, 'views/shell/index.tsx mounts <Data /> and <Attachments />');
    assert.ok(d < a, '<Data /> comes before <Attachments />');
  });
});

// comments out, line numbers kept: a block comment keeps its newlines
function strip(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
}

test('G2d no history write but through replaceEntry, and no popstate listener but the gate\'s', () => {
  const GATE = path.join('views', 'shell', 'pop.ts');
  const found = [];
  for (const f of walk(SRC).filter((x) => /\.tsx?$/.test(x))) {
    const rel = path.relative(SRC, f);
    strip(cliRead(fs.readFileSync, fs, f, 'utf8')).split('\n').forEach((line, i) => {
      if (/\bhistory\.(replaceState|pushState)\(/.test(line)) found.push(`${rel.split(path.sep).join('/')}:${i + 1} writes history itself (use replaceEntry)`);
      if (rel !== GATE && /addEventListener\(\s*['"]popstate['"]/.test(line)) found.push(`${rel.split(path.sep).join('/')}:${i + 1} listens for popstate (use onPop)`);
    });
  }
  assert.deepEqual(found, [], `apps/dashboard/src:\n${found.join('\n')}`);
});
