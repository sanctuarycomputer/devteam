// kit-1531: every refusal of an artifact's --at names origin:<branch>, which it takes; and the landing of a
// ticket's records reads as one on the dashboard, never "Merged merged home's ticket/...".
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { threadsFixture } from './lib/kit.mjs';

const LIB = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'apps', 'dashboard', 'lib-dist');
// with no lib-dist/, the page's case skips locally and fails under CI. It fails in the case, never at the top of
// the file, so the other case still runs: the parity run (test/split/parity.mjs) lists a file that dies at its source
// before its tests, as this one would where the app didn't build there
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';

test('kit-1531 W1: a refused --at names every form taken, origin:<branch> among them', () => {
  const F = threadsFixture('small-fixes-2-at');
  try {
    const FORMS = /main, a worktree name, tree:<id> or origin:<branch>/;
    const bad = 'no/such at';
    assert.match(F.fails(['thread', 'new', 'Bolder', '--subject', JSON.stringify({ kind: 'artifact', slug: 'mock', at: bad, point: { x: 1, y: 1 } })]), FORMS, 'a subject');
    assert.match(F.fails(['artifact', 'notes', 'mock', '--at', bad]), FORMS, 'artifact notes');
    assert.match(F.fails(['artifact', 'describe', 'mock', '--at', bad]), FORMS, 'artifact describe');
    const USAGE = /\[--at main\|<worktree>\|tree:<id>\|origin:<branch>\]/;
    assert.match(F.fails(['artifact', 'notes', 'Not_A_Slug']), USAGE, 'the usage of artifact notes');
    assert.match(F.fails(['artifact', 'describe']), USAGE, 'the usage of artifact describe');
    // and the form it names is taken: refused only because nothing is there
    assert.match(F.fails(['artifact', 'describe', 'mock', '--at', 'origin:ticket/none']), /no artifact at origin:ticket\/none/);
  } finally { F.done(); }
});

test("kit-1531 W2: the act of landing a ticket's records in home reads as that", { skip: process.env.CI ? false : UNBUILT }, async () => {
  if (UNBUILT) throw new Error(UNBUILT);
  const lib = (...p) => import(pathToFileURL(path.join(LIB, ...p)).href);
  const W = await lib('lib', 'words-plain.js');
  const { esc } = await lib('lib', 'shell-page.js');
  const { wordsState } = await lib('views', 'words', 'state.js');
  const DATA = { tickets: [{ id: 'app-12-login', title: 'Login', repo: 'app', merge_sha: null }], library: { links: [] } };
  W.wireWords({ shell: { DATA, drafts: {}, PREVIEWS: {} }, wordsState, esc });
  const sha = 'a'.repeat(40);
  const plain = (h) => h.replace(/<[^>]*>/g, '');
  const head = (what, refs = []) => plain(W.actView({ class: 'merge-word', what, refs }).head);
  assert.match(head(`merged home's ticket/app-12-login at ${sha}: the records of app-12-login, ahead of its code in app`), /^Saved the records of .*(app-12-login|Login)/);
  assert.match(head(`merged home's ticket/gone-1 at ${sha}: the records of gone-1, ahead of its code in app`), /^Saved the records of gone-1$/, 'a ticket the page has no row for');
  const raw = W.actView({ class: 'merge-word', what: `merged home's ticket/x at ${sha}: the records of <b>x</b>, ahead of its code in app`, refs: [] }).head;
  assert.equal(raw, 'Saved the records of &lt;b&gt;x&lt;/b&gt;', 'its id escaped');
  // a merge of the code reads as before
  assert.match(head(`merged ticket/app-12-login at ${sha}`, ['app-12-login']), /^Merged /);
});
