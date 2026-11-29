// What is the supervisor's own call is decided and logged, never asked (constitution.md §2, Three
// kinds of decision; supervisor.md §6): ask refuses owner-only on a class the constitution doesn't
// reserve to the owner, and a question in a constitutional class or one on rung 3 that names
// nothing making it the owner's. A rung-2 class still needs its default.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fleetFixture, json } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];

test('ask: within the supervisor\'s own authority it is decided, not asked', () => {
  const F = fleetFixture('ask-authority');
  const { old, ok, run } = F;
  try {
    const ask = (args) => run(old, ['ask', ...RATE, ...args], SUP);
    const refused = (args, re, why) => { const r = ask(args); assert.notEqual(r.status, 0, why); assert.match(r.err, re, why); };
    const asked = (args, why) => { const r = ask(args); assert.equal(r.status, 0, `${why}: ${r.err}`); return json(ok(old, ['log', '--id', r.out.trim(), '--json']))[0]; };

    // owner-only is the constitution's word for its owner_only list, never a way past a default
    refused(['--class', 'release-production', '--reasons', 'owner-only', '--question', 'Ship version 2 to production?', '--recommendation', 'yes'], /owner-only means the constitution reserves the class to the owner.*release-production isn't one/, 'owner-only on a ladder class');
    refused(['--class', 'owner-decision', '--reasons', 'owner-only', '--question', 'Delete the test record?', '--recommendation', 'yes'], /owner-decision isn't one/, 'owner-only on a class nothing lists');
    refused(['--kind', 'clarification', '--reasons', 'owner-only', '--question', 'Do you want card refunds at all?', '--recommendation', 'yes'], /a question with no class isn't one/, 'owner-only with no class');
    const oo = asked(['--class', 'gate-change', '--reasons', 'owner-only', '--question', 'Drop the lint check on generated files?', '--recommendation', 'yes'], 'owner-only on an owner_only class');
    assert.deepEqual(oo.why_asked.reasons, ['owner-only']);
    asked(['--class', 'improvement-trial', '--reasons', 'owner-only', '--question', 'Try a lighter review on the next five small tickets?', '--recommendation', 'yes'], 'a review-depth trial is the owner\'s each time (quality.md §3)');

    // a constitutional class is the supervisor's own call
    refused(['--class', 'add-ticket', '--question', 'Add a ticket for the export button?', '--recommendation', 'yes'], /add-ticket is constitutional.*this is yours to decide: log it as a decision or act \(devteam\.mjs decide --class add-ticket … or act --class add-ticket …\) and report it; the owner corrects it if wrong/, 'a constitutional class');
    refused(['--class', 'add-ticket', '--reasons', 'low-confidence', '--question', 'Add a ticket for the export button?', '--recommendation', 'yes'], /this is yours to decide.*low-confidence alone/, 'low-confidence alone');

    // a ladder class on rung 3: the owner moved it there, so it is decided and reported
    const q = ok(old, ['ask', ...RATE, '--class', 'new-feature', '--question', 'Start the export feature?', '--recommendation', 'yes', '--no-default', 'the test waits for the owner'], SUP);
    ok(old, ['answer', q, 'yes', '--autonomy', '3']);
    refused(['--class', 'new-feature', '--question', 'Start the reports feature?', '--recommendation', 'yes'], /new-feature is on rung 3 \(act and report\).*yours to decide/, 'a rung-3 class with no reason');
    refused(['--class', 'new-feature', '--reasons', 'below-rung', '--question', 'Start the reports feature?', '--recommendation', 'yes'], /yours to decide/, 'below-rung on rung 3');
    const door = asked(['--class', 'new-feature', '--reasons', 'one-way-door', '--question', 'Start the public reports feature?', '--recommendation', 'yes'], 'a rung-3 class with one-way-door');
    assert.equal(door.default, undefined);
    asked(['--class', 'new-feature', '--reasons', 'missing-info', '--question', 'Which customers is the audit feature for?', '--recommendation', 'yes', '--default', 'yes'], 'a rung-3 class with missing-info');

    // escalated is a worker's question: it names the worker's message
    refused(['--class', 'new-feature', '--reasons', 'escalated', '--question', 'Start the billing feature?', '--recommendation', 'yes'], /reason escalated .*--re <m-id>/, 'escalated with no message');
    const m = ok(old, ['send', 'supervisor', 'is the billing feature ours to start?'], { DEVTEAM_ROLE: 'worker' });
    const mid = /m-\S+/.exec(m)?.[0] ?? m;
    asked(['--class', 'new-feature', '--reasons', 'escalated', '--re', mid, '--question', 'Start the billing feature?', '--recommendation', 'yes', '--default', 'yes'], 'escalated with the worker\'s message');

    // rung 2 as before: a default, or --no-default with why
    refused(['--class', 'release-scope', '--reasons', 'below-rung', '--question', 'Move the reports story to the next release?', '--recommendation', 'yes'], /release-scope is on rung 2 \(ask with a default\), so this question needs --default/, 'a rung-2 class');
    asked(['--class', 'release-scope', '--reasons', 'below-rung', '--question', 'Move the reports story to the next release?', '--recommendation', 'yes', '--default', 'yes'], 'a rung-2 class with its default');
    assert.equal(run(old, ['log-check']).status, 0, 'the lines it wrote pass log-check');
  } finally { F.done(); }
});
