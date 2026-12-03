// innovation-goal (constitution.md §2, tier B; owner q-20261203-154756375-supervisor): a goal the
// innovation pipeline proposed starts on the ladder when it shows all five tests. goal add fails
// closed, naming each missing test and any path in the owner's texts; goal start follows the
// class's rung (rung 2 cites a yes or a default, rung 3 acts and reports, rung 1 asks with no
// default); a correction of a start drops the class to rung 1; the scoreboard keeps the baseline and
// the review date for the retro and trust.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '2', '--urgency', '1'];
const STRATEGY = `# Strategy

## Why it exists
Small shops lose orders to slow checkouts.

## Who it serves
Shop owners and their customers.

## How it wins, in order
- **W1** Checkout is fast : median checkout under two seconds
- **W2** It earns money : paid shops

## Values
- **V1** Customers' data stays theirs. Check: is any customer data sent out?

## Refusals
- **R1** No ads. Check: does it show ads?
`;
const EVIDENCE = {
  serves: 'Checkout is fast : median checkout under two seconds',
  reversible: 'a feature flag; revert the PRs',
  spend: 'about $40 of the $200 pipeline ceiling',
  inside_repo: 'changes only app/checkout code and tests; no outside service',
  owner_text: 'touches no strategy, Self, exterior or governance file',
};
const future = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

test('innovation-goal: five tests fail closed, the rung decides, a correction drops it', () => {
  const F = fleetFixture('innovation-goal');
  const { old, ok, run } = F;
  try {
    const g = (args) => execFileSync('git', args, { cwd: old, encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(old, 'docs/devteam/project/strategy.md'), STRATEGY);
    // a default may fire a second after it is asked, so the default path runs here
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"gates": {}', '"gates": {}, "question_default_after_hours": 0.0003'));
    g(['add', '-A']); g(['commit', '-qm', 'strategy']); g(['push', '-q', 'origin', 'main']);

    let n = 0;
    const base = (over = {}) => {
      const o = { title: `Faster checkout ${++n}`, evidence: EVIDENCE, touches: ['app/checkout/**', 'test/checkout/**'], run: 'run-20261203-a', review: future(14), ...over };
      return ['goal', 'add', '--class', 'innovation-goal', '--title', o.title, '--outcome', 'customers check out in under two seconds',
        '--measure', 'median checkout seconds', '--target', '2', '--unit', 's', '--direction', 'down', '--source', 'repo', '--check', 'echo 5',
        '--non-goals', 'redesign', '--preconditions', 'a', 'b', '--priority', String(n),
        ...(o.run === null ? [] : ['--run', o.run]), ...(o.evidence === null ? [] : ['--evidence', JSON.stringify(o.evidence)]),
        ...(o.touches === null ? [] : ['--touches', ...o.touches]), ...(o.review === null ? [] : ['--review-at', o.review])];
    };
    const refused = (args, re, why) => { const r = run(old, args, SUP); assert.notEqual(r.status, 0, `${why}: accepted`); assert.match(r.err, re, why); };
    const goals = () => json(ok(old, ['log', '--type', 'goal', '--json'])).length;
    const before = goals();

    // M1: every test needs evidence; missing or empty is refused, naming it
    for (const k of Object.keys(EVIDENCE)) {
      const ev = { ...EVIDENCE }; delete ev[k];
      refused(base({ evidence: ev }), new RegExp(`test ${k} has no evidence`), `no ${k}`);
      refused(base({ evidence: { ...EVIDENCE, [k]: '  ' } }), new RegExp(`test ${k} has no evidence`), `empty ${k}`);
    }
    refused(base({ evidence: null }), /test serves has no evidence[\s\S]*test owner_text has no evidence/, 'no evidence at all names every test');
    refused(base({ run: null }), /no --run/, 'no run');
    refused(base({ review: null }), /no --review-at/, 'no review date');
    refused(base({ review: '2020-01-01' }), /not after today/, 'a past review date');
    refused(base({ touches: null }), /no --touches/, 'nothing touched named');
    refused(base({ evidence: { ...EVIDENCE, serves: 'make everything better for everybody' } }), /is not a line of .*strategy\.md/, 'serves no strategy line');
    refused(base({ evidence: { ...EVIDENCE, serves: 'W9' } }), /is not a How-it-wins line/, 'an id the strategy lacks');
    refused(base({ touches: ['../other-repo/x'] }), /outside the repo/, 'a path outside the repo');
    refused(base({ touches: ['https://example.com/api'] }), /outside the repo/, 'a url');

    // M2: the owner's texts are never touched, by path, glob or name
    refused(base({ touches: ['docs/devteam/governance/constitution.md'] }), /touches docs\/devteam\/governance, the owner's/, 'governance');
    refused(base({ touches: ['docs/devteam/process/supervisor.md'] }), /the owner's/, 'process');
    refused(base({ touches: ['docs/devteam/project/strategy.md'] }), /strategy\.md, the owner's/, 'the strategy');
    refused(base({ touches: ['docs/devteam/project/self.md'] }), /self\.md, the owner's/, 'the Self');
    refused(base({ touches: ['docs/devteam/project/exterior.md'] }), /exterior\.md, the owner's/, 'the exterior');
    refused(base({ touches: ['docs/**'] }), /the owner's/, 'a glob covering them');
    refused(base({ touches: ['docs/devteam'] }), /the owner's/, 'a folder holding them');
    refused(base({ title: 'Rewrite strategy.md for speed' }), /its title names the owner's texts/, 'a title naming them');
    // a class nothing knows, and innovation flags without the class
    refused(['goal', 'add', '--class', 'goal-change', '--title', 'x'], /innovation-goal or left out/, 'another class');
    refused(['goal', 'add', '--title', 'x', '--run', 'r'], /go with --class innovation-goal/, 'flags without the class');
    assert.equal(goals(), before, 'nothing written by any refusal');

    // a goal that shows every test; one flag per test works as the JSON does
    const add = (over) => ok(old, base(over), SUP).split('\n')[0].trim();
    const G1 = add();
    const viaFlags = base({ evidence: null }).concat(...Object.entries(EVIDENCE).map(([k, v]) => [`--test-${k.replace(/_/g, '-')}`, v]));
    const G2 = ok(old, viaFlags, SUP).split('\n')[0].trim();
    const G3 = add({ evidence: { ...EVIDENCE, serves: 'W1' } });
    const shown = json(ok(old, ['goal', 'show', G1]));
    assert.equal(shown.innovation.run, 'run-20261203-a');
    assert.deepEqual(Object.keys(shown.innovation.tests).sort(), Object.keys(EVIDENCE).sort());
    for (const G of [G1, G2, G3]) ok(old, ['goal', 'reading', G, '--run'], SUP);

    // M3: the rung decides. Rung 2: no start without a cited yes or default, and its question needs a default
    assert.equal(json(ok(old, ['trust', '--json'])).find((r) => r.class === 'innovation-goal').rung, 2);
    const s0 = run(old, ['goal', 'start', G1], SUP);
    assert.equal(s0.status, 3, `rung 2 asks first: ${s0.err}`);
    assert.match(s0.err, /--default/);
    let asked = 0;
    const ask = (G, extra) => ok(old, ['ask', ...RATE, '--class', 'innovation-goal', '--goal', G, '--question', `Start the checkout goal, try ${++asked}?`, '--recommendation', 'Start it', '--reasons', 'below-rung', ...extra], SUP).split('\n').pop().trim();
    refused(['ask', ...RATE, '--class', 'innovation-goal', '--goal', G1, '--question', 'Start it?', '--recommendation', 'Start it', '--reasons', 'below-rung'], /needs --default/, 'rung 2 needs a default');
    refused(['ask', ...RATE, '--class', 'innovation-goal', '--question', 'Start it?', '--recommendation', 'Start it', '--default', 'Start it', '--reasons', 'below-rung'], /names its innovation goal/, 'no goal named');
    // the owner's no starts nothing
    const G5 = add();
    ok(old, ['goal', 'reading', G5, '--run'], SUP);
    const qNo = ask(G5, ['--default', 'Start it']);
    ok(old, ['answer', qNo, 'No, not now']);
    refused(['goal', 'start', G5, '--approved', qNo], /the owner said no/, "the owner's no");
    // the owner's yes starts it, once
    const qYes = ask(G1, ['--default', 'Start it']);
    ok(old, ['answer', qYes, 'Start it']);
    refused(['goal', 'start', G2, '--approved', qYes], /asked about .*not/, 'a yes about another goal');
    const said1 = ok(old, ['goal', 'start', G1, '--approved', qYes], SUP);
    assert.match(said1, /is ready/);
    const g1 = json(ok(old, ['goal', 'show', G1]));
    assert.equal(g1.status, 'ready');
    const d1 = json(ok(old, ['log', '--id', g1.started, '--json']))[0];
    assert.equal(d1.class, 'innovation-goal');
    assert.equal(d1.authority, 'answer');
    assert.equal(d1.approved_by, qYes);
    refused(['goal', 'start', G1, '--approved', qYes], /not a draft/, 'started once');
    // a default, past its time, starts the next one
    const qDef = ask(G2, ['--default', 'Start it']);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
    ok(old, ['answer', qDef, '--defaulted'], SUP);
    ok(old, ['goal', 'start', G2, '--approved', qDef], SUP);
    assert.equal(json(ok(old, ['log', '--id', json(ok(old, ['goal', 'show', G2])).started, '--json']))[0].authority, 'default');

    // the scoreboard: baseline and review date, for trust and the retro
    const outcomes = json(ok(old, ['trust', '--json'])).find((r) => r.class === 'innovation-goal').outcomes;
    assert.deepEqual(outcomes.map((x) => [x.goal, x.baseline, x.review_at]), [[G1, 5, g1.innovation.review_at], [G2, 5, g1.innovation.review_at]]);
    assert.match(ok(old, ['retro', '--print'], SUP), new RegExp(`Innovation goals:\\*\\* ${G1} .*5 at start`));

    // M4: a correction of a start drops the class to rung 1, where a default never stands in
    ok(old, ['correct', g1.started, '--reason', 'this one needed me']);
    assert.equal(json(ok(old, ['trust', '--json'])).find((r) => r.class === 'innovation-goal').rung, 1);
    refused(['ask', ...RATE, '--class', 'innovation-goal', '--goal', G3, '--question', 'Start the third checkout goal?', '--recommendation', 'Start it', '--default', 'Start it', '--reasons', 'below-rung'], /on rung 1 .*no --default/, 'rung 1 asks with no default');
    const s1 = run(old, ['goal', 'start', G3], SUP);
    assert.equal(s1.status, 3, 'rung 1 asks first');
    assert.doesNotMatch(s1.err, /--default/, 'and its hint has no default');
    const q1 = ask(G3, []);
    ok(old, ['answer', q1, 'Start it', '--autonomy', '3']);
    ok(old, ['goal', 'start', G3, '--approved', q1], SUP);

    // rung 3 (the owner put it there): act and report, with no question
    const G4 = add();
    ok(old, ['goal', 'reading', G4, '--run'], SUP);
    refused(['ask', ...RATE, '--class', 'innovation-goal', '--goal', G4, '--question', 'Start the fourth checkout goal?', '--recommendation', 'Start it'], /yours to decide/, 'rung 3 is the supervisor\'s call');
    ok(old, ['goal', 'start', G4], SUP);
    const d4 = json(ok(old, ['log', '--id', json(ok(old, ['goal', 'show', G4])).started, '--json']))[0];
    assert.equal(d4.authority, 'rung');
    assert.equal(d4.rung, 3);

    // goal-change stays the owner's for every other goal: a goal with no innovation evidence never starts this way
    const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'an owner-asked goal'], SUP).split('\n')[0].trim();
    const plain = ok(old, ['goal', 'add', '--title', 'Plain goal', '--from', O], SUP).trim();
    refused(['goal', 'start', plain], /no innovation goal/, 'a goal the owner asked for');
    ok(old, ['log-check']);
    // the log holds the supervisor to it: a status it sets by hand, with no start decision, is refused
    const at = new Date().toISOString();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'set', type: 'goal', id: plain, status: 'ready', at, by: 'supervisor' }));
    const lc = run(old, ['log-check']);
    assert.notEqual(lc.status, 0, 'a hand-written ready');
    assert.match(`${lc.out}\n${lc.err}`, /only to ready when it starts an innovation goal/);
    assert.notEqual(json(ok(old, ['goal', 'show', plain])).status, 'ready', 'and it is not read');
  } finally { F.done(); }
});
