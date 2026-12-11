// Every setting the kit declares is one it reads. A key in SETTINGS_DEFAULTS or OWNER_SETTINGS that no
// code reads is a setting the owner can set to no effect, and it would let a release rename an owner
// key (keep the old one declared, read a new one) without merge seeing the old one go: merge's
// new-key relief for a kit sync (ownerSettingsChanged) counts on the kit's declared owner keys being
// the ones it reads. Read means named in code outside the three declarations (SETTINGS_DEFAULTS,
// OWNER_SETTINGS, SETTINGS_WORDS) and outside comments: as a property (.key, ['key']) or a quoted
// string, in any script under docs/devteam/scripts/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts');
// declared ahead of the code that reads it, each with the work that will: none may be added without one
const NOT_YET_READ = {
  telemetry_kinds: 'kit-1307 reads it (observation kinds demoted to telemetry); declared ahead of that ticket',
};

// a const's object literal, from its opening line to the next `};` at the start of a line
const block = (src, start) => { const i = src.indexOf(start); assert.ok(i >= 0, `${start} in the kit`); const rest = src.slice(i); return rest.slice(0, rest.search(/^}\)?;/m) + 2); };

test('every key in SETTINGS_DEFAULTS and OWNER_SETTINGS is read somewhere outside its declaration', () => {
  const src = fs.readFileSync(path.join(dir, 'devteam.mjs'), 'utf8');
  const D = block(src, 'const SETTINGS_DEFAULTS = {'), O = block(src, 'const OWNER_SETTINGS = {'), W = block(src, 'const SETTINGS_WORDS = ');
  const keys = new Set([...[...D.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]), ...[...O.matchAll(/\b([a-z_]+): '/g)].map((m) => m[1])]);
  assert.ok(keys.size > 60, `the declared keys found (${keys.size})`);
  let all = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  for (const b of [D, O, W]) all = all.replace(b, '');
  const code = all.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');
  const read = (k) => new RegExp(`\\.${k}\\b|\\[['"\`]${k}['"\`]\\]|['"\`]${k}['"\`]`).test(code);
  const unread = [...keys].filter((k) => !read(k) && !Object.hasOwn(NOT_YET_READ, k));
  assert.deepEqual(unread, [], 'declared settings no code reads: read each, or drop it (a rename drops the old name)');
  // the exceptions stay true: each is declared and still unread, so one the code starts reading leaves the list
  for (const k of Object.keys(NOT_YET_READ)) {
    assert.ok(keys.has(k), `${k} is still declared`);
    assert.ok(!read(k), `${k} is read now: take it off NOT_YET_READ`);
  }
});
