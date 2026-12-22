// ask refuses --recommendation on an owner-action question (kit-1085). An owner-action's card offers
// only Done and Can't right now, so a recommendation there means the question is really a decision:
// three of four owner-actions after lesson k-20261115-072713887 carried one, each a "May …?"
// permission ask whose real choices (Yes, Rename first) the card hid behind Done. The refusal names
// the rule and the kind such a question is: --kind owner-decision. The real CLI on a fixture project.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const RULE = /an owner-action question takes no --recommendation/;
const MAY = /"May …\?" permission question is --kind owner-decision/;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

test('ask: an owner-action with --recommendation is refused, names the rule and the owner-decision kind, and writes no line', async (t) => {
  const F = fleetFixture('ask-owner-action-recommendation');
  fixtures.push(F);
  const { old, ok, run } = F;
  const liveDir = path.join(old, 'docs/devteam/run/log');
  // every byte of the live log (none yet is none): a refused ask writes no line of any type
  const logBytes = () => !fs.existsSync(liveDir) ? '' : fs.readdirSync(liveDir).filter((f) => f.endsWith('.jsonl')).sort().map((f) => `${f}\n${cliRead(fs.readFileSync, fs, path.join(liveDir, f), 'utf8')}`).join('\n');
  const asked = () => json(ok(old, ['questions', '--json'])).length;
  const refused = (args, why) => {
    const before = logBytes();
    const n = asked();
    const r = run(old, args, SUP);
    assert.equal(r.status, 1, `${why}: exit ${r.status}, ${r.out} ${r.err}`);
    assert.match(r.err, RULE, `${why}: the rule`);
    assert.match(r.err, MAY, `${why}: the owner-decision kind`);
    assert.equal(logBytes(), before, `${why}: a log line was written`);
    assert.equal(asked(), n, `${why}: a question was asked`);
  };

  await t.test('ask --kind owner-action --recommendation r: exit 1, the rule, the owner-decision kind, no line', () => {
    refused(['ask', '--kind', 'owner-action', '--question', 'May the box reserve the page name next?', '--recommendation', 'Yes', ...RATE], 'a May…? permission ask');
    refused(['ask', '--kind', 'owner-action', '--question', 'Please renew the certificate', '--context', 'It expires next week.', '--recommendation', 'renew it', ...RATE], 'an act with a recommendation');
    refused(['ask', '--kind', 'owner-action', '--question', 'Please renew the certificate', '--recommendation', '', ...RATE], 'a blank recommendation');
    refused(['ask', '--kind', 'owner-action', '--question', 'Post the Stripe test key', '--secrets', JSON.stringify([{ name: 'STRIPE_TEST_KEY', sink: 'file:config/stripe.key' }]), '--recommendation', 'Post it', ...RATE], 'an owner-action with --secrets');
  });

  await t.test('thread ask --kind owner-action --recommendation r: refused the same way', () => {
    const T = ok(old, ['thread', 'new', 'The certificate']).split('\n')[0].trim(); // the owner opens it; its id is the first line
    refused(['thread', 'ask', T, '--kind', 'owner-action', '--question', 'Please renew the certificate', '--recommendation', 'renew it', ...RATE], 'in a thread');
  });

  await t.test('unchanged: an owner-action without --recommendation, and a May…? owner-decision with one, are asked', () => {
    const n = asked();
    const a = run(old, ['ask', '--kind', 'owner-action', '--question', 'Please renew the certificate', '--context', 'It expires next week.', ...RATE], SUP);
    assert.equal(a.status, 0, a.err);
    const d = run(old, ['ask', '--kind', 'owner-decision', '--question', 'May the box reserve the page name next?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'Rename first' }]), ...RATE], SUP);
    assert.equal(d.status, 0, d.err);
    assert.equal(asked(), n + 2);
  });
});
