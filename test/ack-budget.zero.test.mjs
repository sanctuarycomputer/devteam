// The ack budget at 0: every set-aside is the owner's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtures, loadRuling, sleep, SUP } from './lib/kit-1202-ack-budget.mjs';
import { fleetFixture, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('ack budget: 0 makes every set-aside the owner\'s and raises nothing nobody acked', async (t) => {
  const F = fleetFixture('ack-budget-0');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', '"forge": "git", "ack_budget": 0, "finding_ack_hours": 0.003'));
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  // a running goal with a ticket nobody starts: its own findings, none of them acked
  const sup = (args) => ok(old, args, SUP);
  const O = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim();
  const G = sup(['goal', 'add', '--title', 'Idle', '--outcome', 'Idle holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', O]).split('\n')[0].trim();
  sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
  ok(old, ['goal', 'decide', G, 'approve', '--force']);
  sup(['feature', 'add', 'idle', '--json', JSON.stringify({ title: 'Feature idle', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'I-S1', text: 'it works', release: 'v1.0.0' }] })]);
  sup(['ticket', 'add', 'ch-03-idle', '--json', JSON.stringify({ title: 'Ticket idle', feature: 'idle', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch-03-idle/**'], done_when: ['its check passes in CI'] })]);
  const all = () => json(ok(old, ['metrics', '--json']));
  let target;
  await t.test('no finding is spent or raised to high by the budget alone', () => {
    const m = all();
    assert.ok(m.findings.some((x) => x.severity !== 'high'), `the fixture raises a medium or low finding: ${JSON.stringify(m.findings.map((x) => [x.severity, x.kind]))}`);
    assert.deepEqual(m.findings.filter((x) => x.ack_spent).map((x) => x.kind), []);
    // one no ticket hold ends: a goal's, the fleet's
    target = m.findings.find((x) => x.severity !== 'high' && !/^ticket:|^ch-/.test(String(x.subject)));
    assert.ok(target, `a medium or low finding that isn't a ticket's: ${JSON.stringify(m.findings.map((x) => [x.kind, x.subject]))}`);
  });
  await t.test('the supervisor\'s first ack is refused; the owner\'s passes', () => {
    const r = run(old, ['ack', target.kind, String(target.subject), '--reason', 'r'], SUP);
    assert.notEqual(r.status, 0, r.out);
    assert.match(`${r.err}${r.out}`, /set aside 0 time\(s\) already \(ack_budget\)/);
    assert.doesNotMatch(`${r.err}${r.out}`, /ticket hold/, 'no hold is offered where none covers the finding');
    ok(old, ['ack', target.kind, String(target.subject), '--reason', 'the owner\'s', '--owner']);
    assert.ok(all().acknowledged.some((x) => x.kind === target.kind && x.subject === target.subject), 'set aside');
  });
  await t.test('asked once the budget raised it to high, the question records its own severity, and a real rise still ends the Yes', () => {
    // back once the owner's ack lapses (about eleven seconds), spent: high only by the budget
    const live = () => all().findings.find((x) => x.kind === target.kind && x.subject === target.subject);
    const end = Date.now() + 60000;
    while (!live()) { assert.ok(Date.now() < end, 'back within a minute'); sleep(1000); }
    const spent = live();
    assert.equal(spent.ack_spent, true);
    assert.equal(spent.severity, 'high');
    const q = sup(['ask', '--acks', `${target.kind} ${target.subject}`, '--question', 'Leave this one as it is for now?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1']).split('\n').pop().trim();
    const v = json(ok(old, ['questions', '--id', q, '--json']))[0];
    assert.equal(v.acks.severity, target.severity, `its severity as raised (${target.severity}), not the budget's high`);
    assert.match(v.context, /shown high now only because it has been set aside often/);
    ok(old, ['answer', q, '--choice', 'Yes']);
    // the budget counts the owner's own ack too (high still), and the Yes holds
    assert.ok(!live() && all().acknowledged.some((x) => x.kind === target.kind && x.subject === target.subject), 'set aside, though the budget shows it high');
    // a real rise (to high, as raised) ends what it recorded
    const { rulingHolds, ackFacts } = loadRuling(null);
    const ruling = { facts: ackFacts(v.acks.detail, target.kind), severity: v.acks.severity };
    const rose = { kind: target.kind, detail: v.acks.detail, severity: 'high' };
    Object.defineProperty(rose, 'base', { value: { severity: 'high' }, enumerable: false });
    assert.ok(!rulingHolds(ruling, rose), 'a rise from its own severity to high ends it');
  });
});
