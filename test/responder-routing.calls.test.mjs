// Responder routing (kit-104; fast-threads.md §Routing, the spine's Routing): an owner's turn is
// routed once, when it is written, and routed_to is stored on the turn. The supervisor takes its own
// questions' threads and threads on an open question or an uncorrected decision or act; it takes
// every turn while the responder is off, gone, at a shell, stuck or overdue; the responder takes
// the rest. A turn routed to the responder is typed into its pane only when it is idle, else queued.
// wait, thread list --waiting, threadView.waiting, the findings and the accounts tick's nudge all
// read routed_to; nothing recomputes it.
// Run: node --test test/responder-routing.test.mjs (tmux, on a private TMUX_TMPDIR). wait's cases are
// test/responder-routing.wait.test.mjs; the fixture both use is test/lib/responder-routing.mjs.
// kit-1208: R4–R6, on decisions and acts and the responder off, gone or stuck; the parts' start is test/lib/kit-1208-responder-routing.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_TMUX } from './lib/responder-routing.mjs';
import { start } from './lib/kit-1208-responder-routing.mjs';

test('responder routing (kit-104): R4–R6', { skip: NO_TMUX, timeout: 280000 }, async (t) => {
  const { F, only, it, setResponder, call, ask, inboxAsk, routed, queue, oldThread, after } = start(t);
  // ---- done-when 1, 2, 3, 10, 11 (continued): decisions, acts, and the responder off, gone or stuck ----
  await it('R4a a decision the owner hasn\'t corrected: supervisor', () => {
    const { U } = F.thread('On a decision', `decision:${call('decision')}`);
    assert.equal(routed(U), 'supervisor');
  });
  await it('R4b a decision only the supervisor corrected (a retro): still the supervisor', () => {
    const D = call('decision');
    F.sup(['correct', D, '--retro', '--reason', 'my own call was wrong']);
    const { U } = F.thread('On a retro-corrected decision', `decision:${D}`);
    assert.equal(routed(U), 'supervisor', 'a retro correction is not the owner\'s');
  });
  await it('R4c a decision the owner corrected: by the ordinary rules', () => {
    const D = call('decision');
    const { T } = F.thread('On a decision, corrected', `decision:${D}`);
    F.owner(['correct', D, '--reason', 'that was the wrong call']);
    assert.equal(F.say(T, 'Thanks').line.routed_to, 'responder');
  });
  await it('R4d an act the owner hasn\'t corrected: supervisor', () => {
    const { U } = F.thread('On an act', `act:${call('act')}`);
    assert.equal(routed(U), 'supervisor');
  });
  await it('R4e an act the owner corrected: by the ordinary rules', () => {
    const A = call('act');
    const { T } = F.thread('On an act, corrected', `act:${A}`);
    F.owner(['correct', A, '--reason', 'undo it']);
    assert.equal(F.say(T, 'Done?').line.routed_to, 'responder');
  });
  await it('R4f a thread on one of the owner\'s own acts (never corrected): by the ordinary rules', () => {
    const A = 'a-20261118-000000199-owner';
    F.hand('owner', { id: A, type: 'act', class: 'artifact-publish', what: 'unpublish', artifact: 'a-page', refs: ['artifact:a-page'] }, 3500000);
    const { U } = F.thread('On the owner\'s act', `act:${A}`);
    assert.equal(routed(U), 'responder');
  });
  await it('R5a an act that carried out a decision: supervisor while the decision is uncorrected (F8-4)', () => {
    const { U } = F.thread('On an act under a decision', `act:${call('act', { decision: call('decision') })}`);
    assert.equal(routed(U), 'supervisor');
  });
  await it('R5b an act that carried out a decision: by the ordinary rules once the decision is corrected (F8-4)', () => {
    const D = call('decision');
    const { T } = F.thread('On an act, its decision corrected', `act:${call('act', { decision: D })}`);
    F.owner(['correct', D, '--reason', 'the call behind it was wrong']);
    assert.equal(F.say(T, 'And now?').line.routed_to, 'responder');
  });
  await it('R6a settings.responder off: supervisor', () => {
    try {
      setResponder(false);
      const { U } = F.thread('Responder off');
      assert.equal(routed(U), 'supervisor');
    } finally { setResponder(true); }
  });
  await it('R6b its window missing: supervisor', () => {
    try {
      F.down();
      const { U } = F.thread('Responder gone');
      assert.equal(routed(U), 'supervisor');
    } finally { F.up(); }
  });
  await it('R6c its pane runs only a shell: supervisor', () => {
    try {
      F.shell();
      const { U } = F.thread('Responder at a shell');
      assert.equal(routed(U), 'supervisor');
    } finally { F.up(); }
  });
  await it('R6d its pane shows a blocked-prompt pattern (stuck): supervisor, typed into the supervisor\'s pane and never the responder\'s', () => {
    try {
      F.up({ banner: 'Do you want to proceed?' });
      const { T } = F.thread('Stuck');
      const s = F.say(T, 'stuck words');
      assert.equal(s.line.routed_to, 'supervisor', 'stuck');
      assert.equal(s.said, "sent to the supervisor's pane");
      assert.ok(F.reaches(F.P.typed, /stuck words/), 'typed into the supervisor');
      assert.ok(F.stays(F.typed, /stuck words/), 'never into the stuck responder');
    } finally { F.up(); }
  });
  await it('R6e its pane shows a dialog the kit reads (a hold, not a blocked-prompt line): supervisor, never held in the responder\'s pane', () => {
    try {
      F.up({ banner: 'Enter to confirm · Esc to cancel' });
      const { T } = F.thread('A dialog up');
      const s = F.say(T, 'dialog words');
      assert.equal(s.line.routed_to, 'supervisor');
      assert.ok(F.stays(F.typed, /dialog words/), 'not typed into the responder');
    } finally { F.up(); }
  });
});
