// staticPage held to its bytes (kit-1488): static-every-type.html and static-hostile.html were written by
// staticPage at kit-1488's base, before the web export shared its declaration helpers, and stay as they
// are, so a canvas's index.html never changes by that. Names start `canvas static golden:`, never the
// measure's; this file obeys contract §13's skip rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { staticPage } from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'canvas');
const read = (name) => cliRead(fs.readFileSync, fs, path.join(FIX, name), 'utf8');

for (const [doc, golden] of [['doc-every-type.json', 'static-every-type.html'], ['hostile.json', 'static-hostile.html']]) {
  test(`canvas static golden: staticPage(${doc}) is ${golden}, byte for byte`, () => {
    const r = staticPage(JSON.parse(read(doc)));
    assert.equal(r.ok, true);
    assert.equal(r.html, read(golden));
  });
}
