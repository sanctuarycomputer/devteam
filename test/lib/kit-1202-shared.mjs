// kit-1202: helpers the split test files share.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './cli-source.mjs';

// The text of a split test family, for a test that reads its own file for lines naming a check: the base file, each
// part in the order given, then the base's helper module if it has one. `url` is the caller's import.meta.url.
export function familyText(url, parts) {
  const file = fileURLToPath(url);
  const dir = path.dirname(file);
  const base = path.basename(file).split('.')[0];
  const read = [`${base}.test.mjs`, ...parts.map((p) => `${base}.${p}.test.mjs`)];
  const onDisk = fs.readdirSync(dir).filter((f) => f.startsWith(`${base}.`) && f.endsWith('.test.mjs') && f !== `${base}.test.mjs`).sort();
  assert.deepEqual(read.slice(1).sort(), onDisk, `${base}: the part files read are every ${base}.*.test.mjs on disk`);
  const texts = read.map((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8'));
  const lib = path.join(dir, 'lib', `kit-1202-${base}.mjs`);
  if (fs.existsSync(lib)) texts.push(cliRead(fs.readFileSync, fs, lib, 'utf8'));
  return texts.join('\n');
}

// Moves every "at" in every docs/devteam/run/log/*.jsonl under `old` back by `ms`, as if that long had passed, so a
// test of a time threshold need not wait on the clock. Everything else on a line is left as it was.
export function elapse(old, ms) {
  const dir = path.join(old, 'docs/devteam/run/log');
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const p = path.join(dir, f);
    const out = cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => {
      if (!l.trim()) return l;
      const o = JSON.parse(l);
      n++;
      return l.replace(`"at":"${o.at}"`, `"at":"${new Date(Date.parse(o.at) - ms).toISOString()}"`);
    }).join('\n');
    fs.writeFileSync(p, out);
  }
  assert.ok(n > 0, 'elapse moved no line');
  return n;
}

// Part i of k of a list (i from 1): the items at indexes j with j % k === i - 1, interleaved, so each part gets its
// share of the list's costly stretches. The k parts together are the list, each item once.
export function slice(list, i, k) {
  return list.filter((_, j) => j % k === i - 1);
}
