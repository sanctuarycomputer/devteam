// kit-1202: helpers the split test files share.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The text of a split test family, for a test that reads its own file for lines naming a check: the base file, each
// part in the order given, then the base's helper module if it has one. `url` is the caller's import.meta.url.
export function familyText(url, parts) {
  const file = fileURLToPath(url);
  const dir = path.dirname(file);
  const base = path.basename(file).split('.')[0];
  const read = [`${base}.test.mjs`, ...parts.map((p) => `${base}.${p}.test.mjs`)];
  const onDisk = fs.readdirSync(dir).filter((f) => f.startsWith(`${base}.`) && f.endsWith('.test.mjs') && f !== `${base}.test.mjs`).sort();
  assert.deepEqual(read.slice(1).sort(), onDisk, `${base}: the part files read are every ${base}.*.test.mjs on disk`);
  const texts = read.map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  const lib = path.join(dir, 'lib', `kit-1202-${base}.mjs`);
  if (fs.existsSync(lib)) texts.push(fs.readFileSync(lib, 'utf8'));
  return texts.join('\n');
}
