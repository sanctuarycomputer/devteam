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
    // goal start alone writes the class's decision: decide refuses it, pointing there
    refused(['decide', '--class', 'innovation-goal', '--approved', qNo, '--refs', G5, '--', `start ${G5}`], /starts with goal start/, 'decide --class innovation-goal');
    // for the probes at the end: the owner's yes to starting G10, and to G12, neither used
    const [G10, G11, G12, G13] = [add(), add(), add(), add()];
    const qP2 = ask(G10, ['--default', 'Start it']);
    ok(old, ['answer', qP2, 'Start it']);
    const qP5 = ask(G12, ['--default', 'Start it']);
    ok(old, ['answer', qP5, 'Start it']);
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
    // a real goal start passes log-check, and reads as ready
    for (const G of [G1, G2, G3, G4]) assert.equal(json(ok(old, ['goal', 'show', G])).status, 'ready', `${G} started`);
    const G6 = add();
    const G7 = add();
    const G8 = add();
    const G9 = add();
    ok(old, ['log-check']);
    // the log holds the supervisor to it: a status it sets by hand is refused, by log-check and by
    // every reader, unless it names a real start of that innovation goal while still a draft
    const logDir = path.join(old, 'docs/devteam/run/log');
    const at = new Date().toISOString();
    const supLog = path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`);
    const raw = (id) => fs.readdirSync(logDir).filter((f) => f.startsWith('supervisor-')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x))).find((o) => o.id === id && o.op === 'new');
    const forge = (id, refs, when = at, over = {}) => { const { v, ...d } = raw(d4.id); fs.appendFileSync(supLog, line({ ...d, id, refs, starts: refs[0], at: when, ...over })); return id; };
    const ready = (id, started, when = at) => fs.appendFileSync(supLog, line({ op: 'set', type: 'goal', id, status: 'ready', ...(started === undefined ? {} : { started }), at: when, by: 'supervisor' }));
    // the review's probe: an ordinary draft, and a ready naming a decision nobody made
    ready(plain, 'd-20261206-000000000-supervisor');
    // and on an innovation draft, a made-up started is refused for that alone
    ready(G9, 'd-20261206-000000004-supervisor');
    // no started at all (integrity's shape check)
    ready(plain);
    // a real innovation-goal decision about the plain goal still doesn't make it an innovation goal
    ready(plain, forge('d-20261206-000000001-supervisor', [plain]));
    // a real start of another goal doesn't start this one
    ready(G6, d4.id);
    // a goal already ready isn't started again
    ready(G4, d4.id);
    // a decision made after the line doesn't start it
    ready(G7, forge('d-20261206-000000002-supervisor', [G7]), '2026-01-01T00:00:00.000Z');
    // and a decision that is no innovation-goal one doesn't either
    const other = 'd-20261206-000000003-supervisor';
    { const { v, starts, ...d } = raw(d4.id); fs.appendFileSync(supLog, line({ ...d, id: other, class: 'merge-chore', refs: [G8], at })); }
    ready(G8, other);
    // a goal whose status is the owner's (theirs from its first line) isn't the supervisor's to start
    const mine = 'g-20261206-000000005-owner';
    { const { v, ...g6 } = raw(G6); fs.appendFileSync(path.join(logDir, `owner-${at.slice(0, 7)}.jsonl`), line({ ...g6, id: mine, by: 'owner', channel: 'cli', title: 'An owner goal with evidence', at })); }
    ready(mine, forge('d-20261206-000000006-supervisor', [mine]));
    // final 2's probes: a decision that names the goal but that goal start would never have written
    // P1: from the owner's No
    ready(G5, forge('d-20261206-000000010-supervisor', [G5], at, { authority: 'answer', approved_by: qNo }));
    // P2: from a yes about another goal
    ready(G11, forge('d-20261206-000000011-supervisor', [G11], at, { authority: 'answer', approved_by: qP2 }));
    // P3: a rung the class wasn't on (rung 3 claimed when G1 started, on rung 2)
    const G14 = add();
    ready(G14, forge('d-20261206-000000012-supervisor', [G14], d1.created_at), d1.created_at);
    // P4: a goal that fails the five tests (it touches governance), written by hand
    const tierC = 'g-20261206-000000020-supervisor';
    { const { v, ...g6 } = raw(G6); fs.appendFileSync(supLog, line({ ...g6, id: tierC, title: 'A tier C goal', innovation: { ...g6.innovation, touches: ['docs/devteam/governance/quality.md'] }, at })); }
    ready(tierC, forge('d-20261206-000000013-supervisor', [tierC]));
    // P5: a start of another goal that names this one in refs, citing this one's yes
    ready(G12, forge('d-20261206-000000014-supervisor', [G13, G12], at, { authority: 'answer', approved_by: qP5 }));
    // P6: an innovation-goal decision with no starts is no line goal start wrote
    const G15 = add();
    ready(G15, forge('d-20261206-000000015-supervisor', [G15], at, { starts: undefined }));
    const lc = run(old, ['log-check']);
    // each is log-check's failure, not a line it only lists as ignored
    const said = `${lc.out}\n${lc.err}`.split('\n').filter((x) => /^\s*fail: /.test(x)).join('\n');
    assert.notEqual(lc.status, 0, 'a hand-written ready');
    assert.match(said, /only to ready when it starts an innovation goal/, 'no started');
    assert.equal(said.match(new RegExp(`${plain}: supervisor may not set goal.status: ${plain} is no innovation goal`, 'g'))?.length, 2, "the review's probe, and a real decision about a goal with no innovation evidence");
    assert.match(said, /d-20261206-000000004-supervisor is no innovation-goal decision/, 'a made-up started');
    assert.match(said, new RegExp(`${d4.id} is not about ${G6}`), 'a start of another goal');
    assert.match(said, new RegExp(`${G4} was ready, not a draft`), 'a goal already started');
    assert.match(said, /d-20261206-000000002-supervisor was made after this line/, 'a decision after the line');
    assert.match(said, new RegExp(`${other} is no innovation-goal decision`), 'a decision of another class');
    assert.match(said, new RegExp(`the owner has ruled on ${mine}'s status`), "a goal the owner's status");
    assert.match(said, new RegExp(`${G5}: supervisor may not set goal.status: ${qNo} is not the owner's yes`), "P1: the owner's No");
    assert.match(said, new RegExp(`${G11}: supervisor may not set goal.status: ${qP2} asked about ${G10}, not ${G11}`), 'P2: a yes about another goal');
    assert.match(said, new RegExp(`${G14}: supervisor may not set goal.status: d-20261206-000000012-supervisor says rung 3 \\(rung\\), but innovation-goal was on rung 2 then`), 'P3: a forged rung');
    assert.match(said, new RegExp(`${tierC}: supervisor may not set goal.status: ${tierC} doesn't pass the five tests: test owner_text: .*governance`), 'P4: a tier-C goal');
    assert.match(said, new RegExp(`${G12}: supervisor may not set goal.status: d-20261206-000000014-supervisor is not goal start's start of ${G12}`), 'P5: a start of another goal');
    assert.match(said, /an innovation-goal decision names the goal it starts/, 'P6: no starts');
    for (const G of [plain, G6, G7, G8, G9, mine, G5, G11, G14, tierC, G12, G15]) {
      const shownG = json(ok(old, ['goal', 'show', G]));
      assert.equal(shownG.status, 'draft', `${G}: the hand-written ready is not read`);
      assert.equal(shownG.started, undefined, `${G}: nor its started`);
    }
    assert.equal(json(ok(old, ['goal', 'show', G4])).started, d4.id, 'a real start keeps its decision');
    // and every reader agrees: the list, dashboard-data and trust's scoreboard
    const listed = new Map(json(ok(old, ['goal', 'list', '--json'])).map((x) => [x.id, x]));
    for (const G of [G5, G11, G14, tierC, G12]) assert.notEqual(listed.get(G)?.status, 'ready', `${G} in goal list`);
    assert.deepEqual(json(ok(old, ['trust', '--json'])).find((r) => r.class === 'innovation-goal').outcomes.map((x) => x.goal), [G1, G2, G3, G4], 'only real starts on the scoreboard');
    // every object dashboard-data gives about each goal (by id) has no ready status
    const about = (x, G, acc = []) => { if (Array.isArray(x)) x.forEach((y) => about(y, G, acc)); else if (x && typeof x === 'object') { if (x.id === G) acc.push(x); Object.values(x).forEach((y) => about(y, G, acc)); } return acc; };
    const dash = json(ok(old, ['dashboard-data']));
    assert.ok(about(dash, G1).some((x) => x.status === 'ready'), 'dashboard-data shows a real start as ready');
    for (const G of [G5, G11, G14, tierC, G12]) assert.ok(about(dash, G).every((x) => x.status !== 'ready'), `${G} in dashboard-data`);
  } finally { F.done(); }
});
