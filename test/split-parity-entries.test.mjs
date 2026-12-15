import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { differing } from './split/parity.mjs';
import { CLI_HELPER } from './split/overlay/tests/rules.mjs';
import { HELPER } from './split/overlay/gateway/rules.mjs';

const CLI_WHY = "the split's helper, written by the tests area's rules";
const GW_WHY = "the split's helper, written by the gateway area's rules";

function fixture(t, { sourceExtra = {} } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-entries-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const source = path.join(base, 'source');
  const tree = path.join(base, 'tree');
  const put = (root, rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  put(source, 'test/a.test.mjs', 'same\n');
  put(tree, 'test/a.test.mjs', 'same\n');
  put(tree, CLI_HELPER, 'cli helper\n');
  put(tree, HELPER, 'gateway helper\n');
  put(tree, 'test/lib/third.mjs', 'third\n');
  for (const [rel, text] of Object.entries(sourceExtra)) put(source, rel, text);
  return differing({ source, tree, checks: [] });
}

test('E1 a helper the source lacks is not listed; another added file is', (t) => {
  const list = fixture(t);
  assert.deepEqual(list.map((d) => [d.file, d.change]), [['test/lib/third.mjs', 'added']], 'the list lists neither helper');
});

test('E2 leftOut names the two helpers and why', (t) => {
  const list = fixture(t);
  assert.deepEqual(list.leftOut, [
    { file: CLI_HELPER, why: CLI_WHY },
    { file: HELPER, why: GW_WHY },
  ]);
});

test('E3 a helper the source has is compared and listed', (t) => {
  const list = fixture(t, { sourceExtra: { [CLI_HELPER]: 'source cli\n' } });
  const cli = list.find((d) => d.file === CLI_HELPER);
  assert.equal(cli?.change, 'changed');
  assert.deepEqual(list.leftOut, [{ file: HELPER, why: GW_WHY }]);
});

test('E4 the list is a plain array; leftOut is not enumerable', (t) => {
  const list = fixture(t);
  assert.deepEqual(list, [...list]);
  assert.ok(!Object.keys(list).includes('leftOut'));
  assert.equal(Object.getOwnPropertyDescriptor(list, 'leftOut').enumerable, false);
});

test('E5 the names are the rules\' exports', (t) => {
  assert.equal(CLI_HELPER, 'test/lib/cli-source.mjs');
  assert.equal(HELPER, 'test/lib/gateway-source.mjs');
  assert.deepEqual(fixture(t).leftOut.map((l) => l.file), [CLI_HELPER, HELPER]);
});
