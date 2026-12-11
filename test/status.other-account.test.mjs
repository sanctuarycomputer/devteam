// status names a worker stopped at Claude Code's "This session belongs to another account" dialog
// (kit-1486) as that, with the step that brings it back (accounts-tick starts it fresh; by hand: end it
// and start it again), never as "WAITING ON A PROMPT", which invites someone to answer it (kit-1585).
// A worker at an ordinary prompt still reads "WAITING ON A PROMPT". Stand-in agents on this file's
// own tmux server (test/lib/kit.mjs), as test/recovery.other-account.test.mjs draws them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasTmux, until } from './lib/kit.mjs';
import { fixture } from './lib/recovery-fixture.mjs';

const RULE = '─'.repeat(60);
const BOX = ['', RULE, '> ', RULE, '  ⏵⏵ bypass permissions on'];
// the dialog as Claude Code draws it: a heading, who started the session and who is logged in, its choices
const DIALOG = [RULE, ' This session belongs to another account', '', ' Started as    a@x', ' Logged in as  b@x', '', ' ❯ 1. Continue this session as b@x', '   2. Change login', '   3. Exit Claude Code', '', ' Enter to confirm · Esc to cancel'];
// the same dialog with its heading clipped (a short pane, or the box cut at its top): its first line names an account
const CLIPPED = DIALOG.filter((l) => !l.includes('belongs to another account'));
// the notice a line typed into such a session gets
const NOTICE = ['> carry on', '  ⎿  This session belongs to another account, so nothing was sent. Send a message to choose which account to use.', ...BOX];
// an ordinary permission prompt
const PROMPT = ['Bash command', '  rm -rf build', 'Do you want to proceed?', '❯ 1. Yes', '  2. No'];

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
// a worker whose last line is two hours old: past stale_after_minutes
const quietWorker = (F, id) => { F.worker(id, { started: false }); F.logLine(id, { type: 'phase', from: null, to: 'build' }, hoursAgo(2)); };
const lineOf = (out, id) => out.split('\n').find((l) => l.includes(` ${id}  [`)) ?? '';

// each worker quiet at its pane, then status, as an operator runs it
async function statusOf(name, shown) {
  const F = fixture(name);
  try {
    for (const id of Object.keys(shown)) quietWorker(F, id);
    const panes = Object.entries(shown).map(([id, lines]) => F.agent(id, lines));
    await until(() => panes.every((p) => /another account|Started as|proceed/.test(p.shows())), 'the panes drawn');
    const r = F.run(['status']);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  } finally { F.done(); }
}

test('S1: a worker at the other-account dialog or its notice reads as an account dialog with its end-and-start-fresh step, never WAITING ON A PROMPT', { skip: !hasTmux }, async () => {
  const out = await statusOf('status-oa', { 'demo-80-dlg': DIALOG, 'demo-81-note': NOTICE });
  for (const id of ['demo-80-dlg', 'demo-81-note']) {
    const l = lineOf(out, id);
    assert.match(l, /AT ANOTHER ACCOUNT'S DIALOG/, `S1: ${id} reads as an account dialog: ${l}`);
    assert.doesNotMatch(l, /WAITING ON A PROMPT/, `S1: ${id} is never a prompt to answer: ${l}`);
    assert.ok(l.includes(`worker ${id} --end --reason "<why>", then worker ${id}`), `S1: ${id} names the end-and-start-fresh step: ${l}`);
    assert.match(l, /belongs to another account/, `S1: ${id} shows the pane's line: ${l}`);
  }
});

test('S2: a worker at an ordinary prompt still reads WAITING ON A PROMPT', { skip: !hasTmux }, async () => {
  const p = lineOf(await statusOf('status-prompt', { 'demo-82-prompt': PROMPT }), 'demo-82-prompt');
  assert.match(p, /WAITING ON A PROMPT: Do you want to proceed\?/, `S2: an ordinary prompt reads as before: ${p}`);
  assert.doesNotMatch(p, /ANOTHER ACCOUNT/, `S2: ${p}`);
});

test('S3: a worker at the dialog with its heading clipped reads as an account dialog under the fixed heading, never naming an account', { skip: !hasTmux }, async () => {
  const l = lineOf(await statusOf('status-clipped', { 'demo-83-clipped': CLIPPED }), 'demo-83-clipped');
  assert.match(l, /AT ANOTHER ACCOUNT'S DIALOG \(.*\): This session belongs to another account\]/, `S3: the fixed heading stands for the pane's line: ${l}`);
  assert.doesNotMatch(l, /a@x|b@x|Started as/, `S3: no account named: ${l}`);
});
