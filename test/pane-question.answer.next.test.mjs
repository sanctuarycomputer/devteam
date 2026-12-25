// The owner answers a pane's question from the dashboard's card: what the card and the Inbox's count
// say right after, before the dashboard's next look at the terminal (kit-1932).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { hasTmux, threadsFixture } from './lib/kit.mjs';
import { cleanup, dash, menuPane } from './lib/pane-question-fixture.mjs';

const counts = async (D) => { const h = await (await fetch(`${D.B}/api/hello`)).json(); return { prompts: h.prompts, inbox: h.inbox }; };

// Holds the dashboard's `pane answered` child (what records the answer, after the key and before the
// dashboard is done with it) until the test says go: a look at the terminal can land in between, as
// a slow record lets one. 25 s at most, inside the 30 s the dashboard gives it; a hold that gives up
// says so. Every other command of the kit runs as it is.
function recordGate(F) {
  const dir = fs.mkdtempSync(path.join(F.base, 'record-'));
  const hook = path.join(dir, 'hook.mjs');
  fs.writeFileSync(hook, `import fs from 'node:fs';
if (process.argv[2] === 'pane' && process.argv[3] === 'answered') {
  fs.writeFileSync(${JSON.stringify(path.join(dir, 'held'))}, '');
  const end = Date.now() + 25000;
  while (!fs.existsSync(${JSON.stringify(path.join(dir, 'go'))})) {
    if (Date.now() > end) { fs.writeFileSync(${JSON.stringify(path.join(dir, 'gave-up'))}, ''); break; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}
`);
  return { env: { NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${pathToFileURL(hook).href}`].filter(Boolean).join(' ') }, held: () => fs.existsSync(path.join(dir, 'held')), gaveUp: () => fs.existsSync(path.join(dir, 'gave-up')), go: () => fs.writeFileSync(path.join(dir, 'go'), '') };
}

test('the next question, found by a look while the answer was still being recorded, stays on the card and in the count', { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const F = threadsFixture('pane-next');
  const later = cleanup(t);
  later(() => F.done());
  const pane = menuPane(F, 'menu,menu2,input');
  const gate = recordGate(F);
  later(() => gate.go());
  const D = await dash(later, F, pane, gate.env);
  const q = await D.question();
  const answering = D.post({ digest: q.digest, option: 1, token: q.token });
  // the key is in, the record is held, and a look has the next question
  const next = await D.question(q.digest);
  assert.match(next.question, /rm -rf {2}build/);
  const before = await counts(D);
  assert.equal(before.prompts, 1, 'the next question is counted');
  gate.go();
  const r = await answering;
  assert.equal(gate.held(), true, 'the record was never held: this test shows nothing');
  assert.equal(gate.gaveUp(), false, 'the hold gave up before the test let the record go');
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await D.asked())?.digest, next.digest, 'the next question is still on the card');
  assert.deepEqual(await counts(D), before, 'and still in the count');
});

test('the only question, answered: off the card and out of the count at once, before another look', { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const F = threadsFixture('pane-only');
  const later = cleanup(t);
  later(() => F.done());
  const pane = menuPane(F);
  // one look, at the start, and no other until the answer is done
  const D = await dash(later, F, pane, { DEVTEAM_HELLO_MS: '600000' });
  const q = await D.question();
  const before = await counts(D);
  assert.equal(before.prompts, 1, 'the question is counted');
  const r = await D.post({ digest: q.digest, option: 1, token: q.token });
  assert.equal(r.status, 200, await r.clone().text());
  const [asked, after] = await Promise.all([D.asked(), counts(D)]);
  assert.equal(asked, null, 'the answered question is off the card');
  assert.deepEqual(after, { prompts: 0, inbox: before.inbox - 1 }, 'and out of the count');
});
