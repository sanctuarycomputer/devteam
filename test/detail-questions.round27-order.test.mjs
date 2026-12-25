// Detail questions, PR #961 round 27 (a final's F1): "nothing changed" (detail --no-change) is refused while any
// work named for the question, its own ticket included, hasn't merged, and which landed record is newest is read
// from places in the log, never from a record's time against a merge's. A ticket closed done elsewhere takes its
// evidence's (older) date, so a "nothing changed" written while it was on its way used to sort after it and
// settle an answer nothing applied. Also the round's minors: the own ticket, unmerged and built with the owner's
// bare pick of the recommendation, owes nothing (no finding); a message the kit wrote by itself is no tell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { line as logLine, multiFixture } from './lib/kit.mjs';
import { kit, ready } from './lib/detail-round11.mjs';
import { seenIn } from './lib/detail-seen.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('detail questions, round 27: no "nothing changed" while named work is on its way; records ordered by the log', () => {
  const F = seenIn(multiFixture('detail-round27-order', { home: true }));
  try {
    const k = kit(F);
    const { owner, sup, dq, refused } = k;
    const OWN = 'console-70-own';
    const OTHER = 'console-71-other';
    ready(F, OWN);
    ready(F, OTHER);
    const q = k.saveStore(OWN);
    sup(['merge', OTHER]);
    const sha = F.g(['rev-parse', 'origin/trunk'], F.console);

    // F1's probe: the owner picks Store; "nothing changed" while OWN (built with Save) hasn't merged is refused
    owner(['answer', q, '--choice', 'Store']);
    assert.equal(k.outcome(q).state, 'apply-in-ticket');
    refused(dq(q, ['--no-change', '--reason', 'fine as it is']), new RegExp(`what ships isn't settled: ${OWN} is on its way \\(once it merges[\\s\\S]*--applied-in ${OWN}`), 'nothing changed while its own ticket is on its way');
    assert.doesNotMatch(dq(q).out, /--no-change/, 'detail offers no --no-change while work is on its way');
    // OWN closed done elsewhere, at a commit older than anything since: it shipped Save, and Store is still owed
    sup(['ticket', 'done-elsewhere', OWN, '--commit', sha, '--reason', `${OTHER} built it`]);
    const o = k.outcome(q);
    assert.equal(o.state, 'follow-up', JSON.stringify(o));
    assert.deepEqual(o.shipped, { name: OWN, pick: 'Save', state: 'landed' });
    assert.equal(k.fu(q)?.severity, 'medium');
    assert.match(dq(q).out, new RegExp(`\\[follow-up\\] {2}${OWN} shipped "Save"[\\s\\S]*Owed`));
    refused(dq(q, ['--no-change', '--reason', 'fine']), /shipped "Save", and the owner's pick is "Store"/, 'nothing changed over the dropped pick');

    // words beside nothing ("thanks"): refused while the own ticket is on its way, taken once it merged; then the
    // newest landed record is the one latest in the log: the "nothing changed" after the merge, then work named after it
    const OWN2 = 'console-72-own';
    ready(F, OWN2);
    const qW = k.saveStore(OWN2);
    owner(['answer', qW, 'thanks!']);
    refused(dq(qW, ['--no-change', '--reason', 'a thank-you']), new RegExp(`${OWN2} is on its way`), 'a thank-you waits for the merge');
    sup(['merge', OWN2]);
    assert.equal(k.outcome(qW).state, 'follow-up');
    sup(['detail', qW, '--no-change', '--reason', 'a thank-you']);
    assert.equal(k.outcome(qW).state, 'logged', 'the record after the merge is the newest');
    assert.deepEqual(k.outcome(qW).nothing, { why: 'a thank-you', evidence: null });
    owner(['answer', qW, '--choice', 'Store']);
    assert.equal(k.outcome(qW).state, 'follow-up', 'a new pick is owed');
    const FU = 'console-73-fu';
    ready(F, FU);
    sup(['send', FU, 'the owner picked Store']);
    sup(['detail', qW, '--follow-up', FU]);
    assert.equal(k.outcome(qW).state, 'pending');
    sup(['merge', FU]);
    assert.equal(k.outcome(qW).state, 'logged', 'work named after the "nothing changed" is newer once it merges');
    assert.equal(k.outcome(qW).shipped.pick, 'Store');
    assert.equal(k.fu(qW), undefined);

    // the owner's bare pick of the recommendation while the own ticket is on its way: it is built with it already,
    // so nothing is owed or on its way for the supervisor, and there is no finding
    const OWN3 = 'console-74-own';
    ready(F, OWN3);
    const qS = k.saveStore(OWN3);
    owner(['answer', qS, '--choice', 'Save']);
    assert.equal(k.outcome(qS).state, 'pending');
    assert.equal(k.outcome(qS).carried, true);
    assert.equal(k.fu(qS), undefined, 'no finding: nothing to apply');
    assert.match(dq(qS).out, new RegExp(`${OWN3} already carries it: nothing to change\\.`));
    // named work the supervisor recorded is still its to see through (low)
    owner(['answer', qS, '--choice', 'Store']);
    sup(['detail', qS, '--applied-in', OWN3]);
    assert.equal(k.outcome(qS).carried, false);
    assert.equal(k.fu(qS)?.severity, 'low');

    // a message the kit wrote by itself (a park ruling) after the answer is no tell; the supervisor's own send is.
    // The kit's line is written as sendLine writes it (kit: true), after the answer.
    const BEGUN = 'console-75-begun';
    ready(F, BEGUN);
    const qK = k.saveStore(OWN3);
    owner(['answer', qK, '--choice', 'Store']);
    const logDir = path.join(F.old, 'docs/devteam/run/log');
    const sent = sup(['send', OTHER, 'a note for its records']).trim();
    const file = fs.readdirSync(logDir).filter((f) => f.startsWith('supervisor-')).sort().at(-1);
    const orig = cliRead(fs.readFileSync, fs, path.join(logDir, file), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === sent);
    assert.ok(orig, `the sent line ${sent}`);
    const at = new Date(Math.max(Date.parse(k.view(qK).answered_at) + 1000, Date.parse(orig.at) + 5));
    const id = sent.replace(/\d{8}-\d{9}/, `${at.toISOString().slice(0, 10).replace(/-/g, '')}-${at.toISOString().slice(11, 23).replace(/[:.]/g, '')}`);
    assert.notEqual(id, sent);
    fs.appendFileSync(path.join(logDir, file), logLine({ ...orig, id, at: at.toISOString(), to: BEGUN, ticket: BEGUN, kind: 'ruling', text: 'Park: its goal is parked', kit: true }));
    refused(dq(qK, ['--follow-up', BEGUN]), new RegExp(`was added before this answer[\\s\\S]*send ${BEGUN}`), "the kit's own message is no tell");
    sup(['send', BEGUN, 'the owner picked Store']);
    sup(['detail', qK, '--follow-up', BEGUN]);
    assert.equal(k.outcome(qK).state, 'pending');
  } finally { F.done(); }
});
