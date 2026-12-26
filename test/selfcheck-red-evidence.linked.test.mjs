// The spec self-check of a ticket whose code is in a linked repo (records kept in home): the mutation
// is checked against the link's main and its Today citations against the link's files, not home's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { json, write } from './lib/kit.mjs';
import { homeRecords, recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { SPEC, RED_1 } from './lib/pre-review-selfcheck.mjs';

test('L1: a linked ticket\'s red run is checked against its own repo\'s main, and its Today citations against that repo\'s files', () => {
  const F = recordsFixture('selfcheck-linked');
  const { old, ticket, runIn } = F;
  const id = 'console-01-a';
  try {
    ticket(id);
    // console's src/main.js is one line, "console"; home has no such file
    const diff = 'diff --git a/src/main.js b/src/main.js\n--- a/src/main.js\n+++ b/src/main.js\n@@ -1 +1 @@\n-console\n+broken\n';
    const ev = RED_1.replace(/```diff\n[\s\S]*?```/, `\`\`\`diff\n${diff}\`\`\``);
    const spec = (cite) => SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', `${cite} |`);
    const check = () => {
      const r = runIn(old, ['selfcheck', 'spec', '--json'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
      const out = json(r.out);
      return (c) => out.checks.find((x) => x.check === c);
    };
    homeRecords(F, id, { 'spec.md': spec('src/main.js:1'), 'evidence/red-1.txt': ev });
    let got = check();
    assert.deepEqual([got('red-evidence').ok, got('red-evidence').warn ?? null], [true, null], JSON.stringify(got('red-evidence')));
    assert.deepEqual([got('citations').ok, got('citations').warn ?? null], [true, null]);
    // a line past the end of the link's file is a gap: the file was read in the link, where it is
    homeRecords(F, id, { 'spec.md': spec('src/main.js:5') });
    got = check();
    assert.match(got('citations').why ?? got('citations').warn, /Today cites src\/main\.js:5, but src\/main\.js has \d lines at main/);
    // a bare name the link has only in a folder (src/main.js for main.js) is no finding, even where
    // home has a file of that name at its top that is shorter
    write(path.join(old, 'main.js'), 'home\n');
    F.g(['add', 'main.js'], old); F.g(['commit', '-qm', 'main.js'], old); F.g(['push', '-q', 'origin', 'main'], old);
    homeRecords(F, id, { 'spec.md': spec('main.js:5') });
    got = check();
    assert.deepEqual([got('citations').ok, got('citations').why ?? null, got('citations').warn ?? null], [true, null, null], JSON.stringify(got('citations')));
    // a bare name the link lacks altogether falls through to home's top-level file of that name:
    // within its lines it passes, past them it is a gap read in home
    write(path.join(old, 'homeonly.js'), 'one\ntwo\n');
    F.g(['add', 'homeonly.js'], old); F.g(['commit', '-qm', 'homeonly.js'], old); F.g(['push', '-q', 'origin', 'main'], old);
    homeRecords(F, id, { 'spec.md': spec('homeonly.js:2') });
    got = check();
    assert.deepEqual([got('citations').ok, got('citations').why ?? null, got('citations').warn ?? null], [true, null, null], JSON.stringify(got('citations')));
    homeRecords(F, id, { 'spec.md': spec('homeonly.js:9') });
    got = check();
    assert.match(got('citations').why ?? got('citations').warn, /Today cites homeonly\.js:9, but homeonly\.js has 2 lines at main/);
    // the same mutation against a file the link's main doesn't have fails to apply
    homeRecords(F, id, { 'spec.md': spec('src/main.js:1'), 'evidence/red-1.txt': ev.replace(/src\/main\.js/g, 'src/absent.js') });
    got = check();
    assert.match(got('red-evidence').why ?? got('red-evidence').warn, /mutation doesn't apply to main/);
  } finally { F.done(); }
});
