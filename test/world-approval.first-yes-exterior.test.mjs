// PR #972: an earlier Yes on an exterior-change question asked with no recommendation (legacyYes) is a
// staleness base for main's exterior.md as merge takes it: while it is the owner's latest word on the
// file, and only for the draft it pinned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EXT, EXTERIOR, STRAT, withProject, world2 } from './lib/kit-1202-exterior-plain.mjs';
import { write } from './lib/kit.mjs';

test('an earlier Yes on an exterior question is its staleness base until a later question about the file', withProject('x-first-yes', {}, async (W, check) => {
  const stale = () => W.findings(['exterior-stale']).length;
  await check('FYX an earlier Yes pinning main\'s exterior.md at today\'s strategy is its base; a later question voids it', () => {
    W.commitOn('ext', (w) => write(path.join(w, EXT), EXTERIOR));
    W.land('ext');
    W.onMain({ [STRAT]: `${world2('strategy.md')}\nA new aim.\n` });
    assert.equal(stale(), 1, 'FYX no answer pins it: the last commit changing it is the base, and the strategy moved since');
    const head = W.g(['rev-parse', 'origin/main'], W.old);
    fs.mkdirSync(path.join(W.old, 'docs/devteam/run/log'), { recursive: true });
    // a bare Yes to an inverted question (keep the exterior as it was) is no base
    const inv = 'q-20261203-212647180-supervisor';
    W.supLine({ id: inv, type: 'question', op: 'new', kind: 'owner-decision', class: 'exterior-change', reasons: ['owner-only'], question: 'Keep the earlier exterior rather than the linked draft?', options: ['Yes', 'No, adopt the draft'], links: [{ title: 'The exterior', path: EXT, ref: head, blob: W.blob(EXT) }] });
    W.answer(inv, 'Yes');
    assert.equal(stale(), 1, 'FYX a bare Yes names no act on the draft: no base');
    const invV = 'q-20261203-212647185-supervisor';
    W.supLine({ id: invV, type: 'question', op: 'new', kind: 'owner-decision', class: 'exterior-change', reasons: ['owner-only'], question: 'Keep this version of the exterior (main\'s) rather than the linked draft?', options: ['Yes, approve this version', 'No, adopt the draft'], links: [{ title: 'The exterior', path: EXT, ref: head, blob: W.blob(EXT) }] });
    W.answer(invV, 'Yes, approve this version');
    assert.equal(stale(), 1, 'FYX "this version" takes its meaning from the question: no base');
    const q = 'q-20261203-212647190-supervisor';
    W.supLine({ id: q, type: 'question', op: 'new', kind: 'owner-decision', class: 'exterior-change', reasons: ['owner-only'], question: 'Add this exterior as drafted?', options: ['Yes, add as drafted', 'Edit'], links: [{ title: 'The exterior', path: EXT, ref: head, blob: W.blob(EXT) }] });
    W.answer(q, 'Yes, add as drafted');
    assert.equal(stale(), 0, 'FYX the owner\'s earlier Yes, drawn at today\'s strategy, is the base');
    W.commitOn('later', (w) => write(path.join(w, `docs/devteam/project/designs/note.md`), 'n\n'));
    W.askAbout('later', 'no');
    assert.equal(stale(), 1, 'FYX a later question about the file, answered otherwise: the earlier Yes is no base');
  });
}));
