// Every setting the kit declares is one it reads: a lint, and a heuristic. A key in SETTINGS_DEFAULTS
// or OWNER_SETTINGS that no code reads is a setting the owner can set to no effect, and a release
// that keeps a renamed owner key declared but unread would hide the rename. Read means named in code
// outside the three declarations (SETTINGS_DEFAULTS, OWNER_SETTINGS, SETTINGS_WORDS) and outside
// comments: as a property (.key, ['key']) or a quoted string, in any script under
// docs/devteam/scripts/. Any such mention counts, so an unrelated `.alpha` (a colour's) reads as a
// read of alpha: this catches a key left with no mention at all, not every unread one, and it is
// not merge's wall. merge checks the fleet's own keys itself (ownerSettingsChanged: a kit sync that
// reads an owner key settings.md sets in fewer places gets no new-key relief).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts');
// declared ahead of the code that reads it, each with the work that will: none may be added without
// one, and each leaves the list once the code reads it (kit-1307 read telemetry_kinds; empty now)
const NOT_YET_READ = {};

// a const's object literal, from its opening line to the next `};` at the start of a line
const block = (src, start) => { const i = src.indexOf(start); assert.ok(i >= 0, `${start} in the kit`); const rest = src.slice(i); return rest.slice(0, rest.search(/^}\)?;/m) + 2); };

test('every key in SETTINGS_DEFAULTS and OWNER_SETTINGS is read somewhere outside its declaration', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(dir, 'devteam.mjs'), 'utf8');
  const D = block(src, 'const SETTINGS_DEFAULTS = {'), O = block(src, 'const OWNER_SETTINGS = {'), W = block(src, 'const SETTINGS_WORDS = ');
  // the two declarations evaluated as the object literals they are (SETTINGS_DEFAULTS names
  // KIT_UPSTREAM), so a key with digits, capitals or quotes is found as the kit declares it
  const literal = (b) => b.slice(b.indexOf('{'), b.lastIndexOf('}') + 1);
  const defaults = new Function('KIT_UPSTREAM', `return ${literal(D)}`)(src.match(/^const KIT_UPSTREAM = '([^']+)';/m)[1]);
  const owner = new Function(`return ${literal(O)}`)();
  const keys = new Set([...Object.keys(defaults), ...Object.keys(owner)]);
  assert.ok(keys.size > 60, `the declared keys found (${keys.size})`);
  let all = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).map((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8')).join('\n');
  for (const b of [D, O, W]) all = all.replace(b, '');
  const code = all.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');
  const esc = (k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const read = (k) => new RegExp(`\\.${esc(k)}(?![\\w$])|\\[\\s*['"\`]${esc(k)}['"\`]\\s*\\]|['"\`]${esc(k)}['"\`]`).test(code);
  const unread = [...keys].filter((k) => !read(k) && !Object.hasOwn(NOT_YET_READ, k));
  assert.deepEqual(unread, [], 'declared settings no code reads: read each, or drop it (a rename drops the old name)');
  // the exceptions stay true: each is declared and still unread, so one the code starts reading leaves the list
  for (const k of Object.keys(NOT_YET_READ)) {
    assert.ok(keys.has(k), `${k} is still declared`);
    assert.ok(!read(k), `${k} is read now: take it off NOT_YET_READ`);
  }
});
