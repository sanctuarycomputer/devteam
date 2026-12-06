// innovation-goal (constitution.md §2, tier B; owner q-20261203-154756375-supervisor): a goal the
// innovation pipeline proposed starts on the ladder when it shows all five tests. goal add fails
// closed, naming each missing test and any path in the owner's texts; goal start follows the
// class's rung (rung 2 cites a yes or a default, rung 3 acts and reports, rung 1 asks with no
// default); a correction of a start drops the class to rung 1; the scoreboard keeps the baseline and
// the review date for the retro and trust.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
const W1_LINE = '- **W1** Checkout is fast : median checkout under two seconds';
// the kit's innovationFingerprint: the goal as asked, and as started
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));
const fingerprint = (g) => crypto.createHash('sha256').update(canonical({ title: g.title ?? null, outcome: g.outcome ?? null, measure: g.measure ?? null, non_goals: g.non_goals ?? null, innovation: g.innovation ?? null })).digest('hex').slice(0, 16);
// a reader run on a day of the test's choosing (test/lib/freeze-clock.mjs)
const FREEZE = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib', 'freeze-clock.mjs')).href;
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
    // what every reader checks the start against later is frozen on the decision: the goal as
    // started (the one the question showed the owner), the strategy line and main's commit
    const qYesLine = json(ok(old, ['log', '--id', qYes, '--json']))[0];
    const mainNow = g(['rev-parse', 'origin/main']);
    assert.equal(fingerprint(g1), d1.innovation_start.fingerprint, "the test's fingerprint is the kit's");
    assert.deepEqual(d1.innovation_start, { fingerprint: qYesLine.goal_fingerprint, serves_line: W1_LINE, strategy_commit: mainNow });
    assert.ok(qYesLine.context.endsWith(`The goal as asked: ${g1.title}. Outcome: customers check out in under two seconds. Measure: median checkout seconds, target 2 s (down). Serves: "${EVIDENCE.serves}". Spend: ${EVIDENCE.spend}. Touches: app/checkout/**, test/checkout/**. Review: ${g1.innovation.review_at}.`), `the owner is shown the goal their yes is to: ${qYesLine.context}`);
    refused(['goal', 'start', G1, '--approved', qYes], /not a draft/, 'started once');
    // goal start alone writes the class's decision: decide refuses it, pointing there
    refused(['decide', '--class', 'innovation-goal', '--approved', qNo, '--refs', G5, '--', `start ${G5}`], /starts with goal start/, 'decide --class innovation-goal');
    // review a's probe B: the owner's yes is to the goal they were shown. The draft changed after
    // the question (still the supervisor's to edit), so the yes starts nothing
    const GB = add();
    ok(old, ['goal', 'reading', GB, '--run'], SUP);
    const qB = ask(GB, ['--default', 'Start it']);
    ok(old, ['answer', qB, 'Start it']);
    ok(old, ['goal', 'set', GB, '--title', 'Rewrite the payments module', '--outcome', 'payments are rewritten in rust', '--target', '0.1'], SUP);
    refused(['goal', 'start', GB, '--approved', qB], new RegExp(`${GB} changed after ${qB} asked about it`), 'a yes to the goal before it changed');
    const gB = json(ok(old, ['goal', 'show', GB]));
    assert.equal(gB.status, 'draft');
    // and GB2, the same, for a hand-written start stamped with the goal as asked
    const GB2 = add();
    const qB2 = ask(GB2, ['--default', 'Start it']);
    ok(old, ['answer', qB2, 'Start it']);
    ok(old, ['goal', 'set', GB2, '--title', 'Rewrite the billing module'], SUP);
    // for the probes at the end: the owner's yes to starting G10, and to G12, neither used
    const [G10, G11, G12, G13] = [add(), add(), add(), add()];
    const qP2 = ask(G10, ['--default', 'Start it']);
    ok(old, ['answer', qP2, 'Start it']);
    const qP5 = ask(G12, ['--default', 'Start it']);
    ok(old, ['answer', qP5, 'Start it']);
    // and a yes to G17, which a hand-written decision uses first (answerUseGap)
    const G17 = add();
    const qU = ask(G17, ['--default', 'Start it']);
    ok(old, ['answer', qU, 'Start it']);
    // a default, past its time, starts the next one
    const qDef = ask(G2, ['--default', 'Start it']);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
    ok(old, ['answer', qDef, '--defaulted'], SUP);
    ok(old, ['goal', 'start', G2, '--approved', qDef], SUP);
    const d2 = json(ok(old, ['log', '--id', json(ok(old, ['goal', 'show', G2])).started, '--json']))[0];
    assert.equal(d2.authority, 'default');

    // the scoreboard: baseline and review date, for trust and the retro
    const igRow = () => json(ok(old, ['trust', '--json'])).find((r) => r.class === 'innovation-goal');
    const outcomes = igRow().outcomes;
    assert.deepEqual(outcomes.map((x) => [x.goal, x.baseline, x.review_at]), [[G1, 5, g1.innovation.review_at], [G2, 5, g1.innovation.review_at]]);
    assert.match(ok(old, ['retro', '--print'], SUP), new RegExp(`Innovation goals:\\*\\* ${G1} .*5 at start`));

    // review b's S1: the owner answers a defaulted question after its default started the goal.
    // A late yes confirms it: still ready, nothing corrected, log-check clean
    ok(old, ['answer', qDef, 'Start it']);
    assert.equal(json(ok(old, ['goal', 'show', G2])).status, 'ready', 'a late yes keeps the start');
    assert.equal(json(ok(old, ['log', '--id', d2.id, '--json']))[0].corrected, undefined);
    assert.equal(igRow().rung, 2, 'a late yes drops nothing');
    ok(old, ['log-check']);
    // S1b: a late no is the owner's correction of the start, never a silent un-start: the goal stays
    // ready until the supervisor repairs it, the class drops to rung 1, trust and the scoreboard say so
    const G16 = add();
    ok(old, ['goal', 'reading', G16, '--run'], SUP);
    const qD2 = ask(G16, ['--default', 'Start it']);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
    ok(old, ['answer', qD2, '--defaulted'], SUP);
    ok(old, ['goal', 'start', G16, '--approved', qD2], SUP);
    const d16 = json(ok(old, ['goal', 'show', G16])).started;
    ok(old, ['answer', qD2, 'No, stop']);
    assert.equal(json(ok(old, ['goal', 'show', G16])).status, 'ready', 'a late no un-starts nothing by itself');
    const row = igRow();
    assert.equal(row.rung, 1, 'a late no drops the class to rung 1');
    assert.deepEqual([row.history.at(-1).by, row.history.at(-1).id], ['correction', d16]);
    assert.match(row.history.at(-1).why, new RegExp(`the owner answered ${qD2} "No, stop" after its default started ${G16}`));
    assert.equal(row.outcomes.find((x) => x.goal === G16).corrected, true, 'the scoreboard shows it corrected');
    assert.match(run(old, ['correct', d16, '--reason', 'again']).err, /already corrected/, 'the late no is its correction');
    ok(old, ['log-check']);

    // M4: a correction of a start drops the class to rung 1, where a default never stands in
    ok(old, ['correct', g1.started, '--reason', 'this one needed me']);
    assert.equal(igRow().rung, 1);
    refused(['ask', ...RATE, '--class', 'innovation-goal', '--goal', G3, '--question', 'Start the third checkout goal?', '--recommendation', 'Start it', '--default', 'Start it', '--reasons', 'below-rung'], /on rung 1 .*no --default/, 'rung 1 asks with no default');
    const s1 = run(old, ['goal', 'start', G3], SUP);
    assert.equal(s1.status, 3, 'rung 1 asks first');
    assert.doesNotMatch(s1.err, /--default/, 'and its hint has no default');
    const q1 = ask(G3, []);
    // the owner's yes starts it on any rung (no rung check on an answer: review b's F2), and puts
    // the class on rung 3, the ceiling the owner adopted
    assert.equal(igRow().ceiling, 3);
    ok(old, ['answer', q1, 'Start it', '--autonomy', '3']);
    ok(old, ['goal', 'start', G3, '--approved', q1], SUP);
    assert.equal(igRow().rung, 3);
    // a moment on rung 3 before any spend ceiling: just after G3's start
    const d3at = new Date(Date.parse(json(ok(old, ['log', '--id', json(ok(old, ['goal', 'show', G3])).started, '--json']))[0].created_at) + 5).toISOString();
    // rung 3 fails closed on test 3: while the owner's innovation_spend_ceiling is unset, nothing
    // starts without a question, and the refusal names the setting; the question is then allowed
    const G4 = add();
    ok(old, ['goal', 'reading', G4, '--run'], SUP);
    const s4 = run(old, ['goal', 'start', G4], SUP);
    assert.notEqual(s4.status, 0, 'rung 3 with no spend ceiling: refused');
    assert.match(s4.err, /can't start on rung 3: settings innovation_spend_ceiling is unset/);
    assert.equal(json(ok(old, ['goal', 'show', G4])).status, 'draft');
    const q4 = ok(old, ['ask', ...RATE, '--class', 'innovation-goal', '--goal', G4, '--question', 'Start the fourth checkout goal, with no spend ceiling set?', '--recommendation', 'Start it', '--reasons', 'below-rung', '--no-default', 'no spend ceiling of yours to hold it under', '--dry-run'], SUP);
    assert.match(q4, /dry run/, 'with no ceiling, rung 3 asks the owner');
    refused(['ask', ...RATE, '--class', 'innovation-goal', '--goal', G4, '--question', 'Start the fourth checkout goal by default?', '--recommendation', 'Start it', '--default', 'Start it', '--reasons', 'below-rung'], /asked on rung 3 only because settings innovation_spend_ceiling is unset, so silence can't start it/, 'no default when the spend is the reason');
    // the owner sets it: rung 3 starts it and reports it, with no question
    const setf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(setf, fs.readFileSync(setf, 'utf8').replace('"gates": {}', '"gates": {}, "innovation_spend_ceiling": 100'));
    g(['add', '-A']); g(['commit', '-qm', 'the owner sets the innovation spend ceiling']); g(['push', '-q', 'origin', 'main']);
    refused(['ask', ...RATE, '--class', 'innovation-goal', '--goal', G4, '--question', 'Start the fourth checkout goal?', '--recommendation', 'Start it', '--reasons', 'below-rung'], /yours to decide/, 'rung 3 is the supervisor\'s call');
    ok(old, ['goal', 'start', G4], SUP);
    const d4 = json(ok(old, ['log', '--id', json(ok(old, ['goal', 'show', G4])).started, '--json']))[0];
    assert.deepEqual([d4.authority, d4.rung], ['rung', 3]);
    // a goal whose stated spend is above the ceiling is still asked
    const Gbig = add({ evidence: { ...EVIDENCE, spend: 'about $500 in runner minutes' } });
    ok(old, ['goal', 'reading', Gbig, '--run'], SUP);
    refused(['goal', 'start', Gbig], /test spend says \$500, above settings innovation_spend_ceiling \(\$100\)/, 'above the ceiling');

    // review b's S4: the owner edits a started goal's title, naming an owner text; it stays started
    ok(old, ['goal', 'set', G3, '--owner', '--title', 'Faster checkout, then the constitution page']);
    assert.equal(json(ok(old, ['goal', 'show', G3])).status, 'ready', "the owner's edit after the start un-starts nothing");
    // review a's probe C: the supervisor can't edit a started goal (goal-change stays the owner's)
    refused(['goal', 'set', G1, '--title', 'Something else'], /./, "a started goal is the owner's to change");

    // review b's S2: a lowered ceiling, and a kit release lowering the class's start, change the
    // rung from then on, never a start made before (the answer's, nor the default's)
    const sfile = path.join(old, 'docs/devteam/project/settings.md');
    const cfile = path.join(old, 'docs/devteam/governance/constitution.md');
    const [sWas, cWas] = [fs.readFileSync(sfile, 'utf8'), fs.readFileSync(cfile, 'utf8')];
    fs.writeFileSync(sfile, sWas.replace('"gates": {}', '"gates": {}, "autonomy_ceilings": {"innovation-goal": 1}'));
    fs.writeFileSync(cfile, cWas.replace('"innovation-goal": { "ceiling": 3, "start": 2,', '"innovation-goal": { "ceiling": 3, "start": 1,'));
    g(['add', '-A']); g(['commit', '-qm', 'lower innovation-goal']); g(['push', '-q', 'origin', 'main']);
    for (const G of [G1, G2, G3, G16, G4]) assert.equal(json(ok(old, ['goal', 'show', G])).status, 'ready', `${G}: a ceiling lowered after its start`);
    ok(old, ['log-check']);
    fs.writeFileSync(sfile, sWas);
    fs.writeFileSync(cfile, cWas);
    g(['add', '-A']); g(['commit', '-qm', 'restore innovation-goal']); g(['push', '-q', 'origin', 'main']);

    // goal-change stays the owner's for every other goal: a goal with no innovation evidence never starts this way
    const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'an owner-asked goal'], SUP).split('\n')[0].trim();
    const plain = ok(old, ['goal', 'add', '--title', 'Plain goal', '--from', O], SUP).trim();
    refused(['goal', 'start', plain], /no innovation goal/, 'a goal the owner asked for');
    ok(old, ['log-check']);
    // a real goal start passes log-check, and reads as ready
    for (const G of [G1, G2, G3, G16, G4]) assert.equal(json(ok(old, ['goal', 'show', G])).status, 'ready', `${G} started`);
    const G6 = add();
    const G7 = add();
    const G8 = add();
    const G9 = add();
    ok(old, ['log-check']);
    // the log holds the supervisor to it: a status it sets by hand is refused, by log-check and by
    // every reader, unless it names a real start of that innovation goal while still a draft
    const logDir = path.join(old, 'docs/devteam/run/log');
    const at = new Date().toISOString();
    const later = (ms) => new Date(Date.parse(at) + ms).toISOString();
    // after the owner's answer just given
    const now = () => new Date().toISOString();
    const supLog = path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`);
    const ownLog = path.join(logDir, `owner-${at.slice(0, 7)}.jsonl`);
    const raw = (id) => fs.readdirSync(logDir).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x))).find((o) => o.id === id && o.op === 'new');
    // a hand-written decision, from goal start's own line for G1: by default a rung-3 start with
    // G1's stamps; over changes any field
    const forge = (id, refs, when = at, over = {}) => { const { v, approved_by, ...d } = raw(d1.id); fs.appendFileSync(supLog, line({ ...d, id, refs, starts: refs[0], at: when, authority: 'rung', rung: 3, ...over })); return id; };
    const ready = (id, started, when = at) => fs.appendFileSync(supLog, line({ op: 'set', type: 'goal', id, status: 'ready', ...(started === undefined ? {} : { started }), at: when, by: 'supervisor' }));
    // a hand-written innovation goal (G6's first line, over changed) and a question about it as ask
    // writes one, which the owner then answers, or whose default the supervisor applies
    const handGoal = (id, over, when = at) => { const { v, ...g6 } = raw(G6); const o = { ...g6, id, at: when, ...over }; fs.appendFileSync(supLog, line(o)); return o; };
    const handAsk = (id, goal, when = at, over = {}) => { const { v, ...q } = raw(qYes); fs.appendFileSync(supLog, line({ ...q, id, goal: goal.id, goal_fingerprint: fingerprint(goal), at: when, ...over })); return id; };
    const stamp = (goal, serves = W1_LINE, commit = mainNow) => ({ innovation_start: { fingerprint: fingerprint(goal), serves_line: serves, strategy_commit: commit } });
    // the review's probe: an ordinary draft, and a ready naming a decision nobody made
    ready(plain, 'd-20261206-000000000-supervisor');
    // and on an innovation draft, a made-up started is refused for that alone
    ready(G9, 'd-20261206-000000004-supervisor');
    // no started at all (integrity's shape check)
    ready(plain);
    // a real innovation-goal decision about the plain goal still doesn't make it an innovation goal
    ready(plain, forge('d-20261206-000000001-supervisor', [plain]));
    // a real start of another goal doesn't start this one
    ready(G6, d1.id);
    // a goal already ready isn't started again
    ready(G1, d1.id);
    // a decision made after the line doesn't start it
    ready(G7, forge('d-20261206-000000002-supervisor', [G7]), '2026-01-01T00:00:00.000Z');
    // and a decision that is no innovation-goal one doesn't either
    const other = 'd-20261206-000000003-supervisor';
    { const { v, starts, innovation_start, ...d } = raw(d1.id); fs.appendFileSync(supLog, line({ ...d, id: other, class: 'merge-chore', refs: [G8], at })); }
    ready(G8, other);
    // a goal whose status is the owner's (theirs from its first line) isn't the supervisor's to start
    const mine = 'g-20261206-000000005-owner';
    { const { v, ...g6 } = raw(G6); fs.appendFileSync(ownLog, line({ ...g6, id: mine, by: 'owner', channel: 'cli', title: 'An owner goal with evidence', at })); }
    ready(mine, forge('d-20261206-000000006-supervisor', [mine]));
    // final 2's probes: a decision that names the goal but that goal start would never have written
    // P1: from the owner's No
    ready(G5, forge('d-20261206-000000010-supervisor', [G5], at, { authority: 'answer', approved_by: qNo }));
    // P2: from a yes about another goal
    ready(G11, forge('d-20261206-000000011-supervisor', [G11], at, { authority: 'answer', approved_by: qP2 }));
    // P3: a rung the class wasn't on (rung 3 claimed when G1 started, on rung 2)
    const G14 = add();
    ready(G14, forge('d-20261206-000000012-supervisor', [G14], d1.created_at), d1.created_at);
    // a rung-3 start dated while the class was on rung 3 but before the owner set the spend ceiling
    const G18 = add();
    ready(G18, forge('d-20261206-000000016-supervisor', [G18], d3at, { ...stamp(json(ok(old, ['goal', 'show', G18]))) }), d3at);
    // P4: a goal that fails the five tests (it touches governance), written by hand, with the owner's
    // yes to a question about it as it stood, and the decision stamped as goal start would
    const tierC = 'g-20261206-000000020-supervisor';
    const gC = handGoal(tierC, { title: 'A tier C goal', innovation: { ...raw(G6).innovation, touches: ['docs/devteam/governance/quality.md'] } });
    const qC = handAsk('q-20261206-000000020-supervisor', gC);
    ok(old, ['answer', qC, 'Start it']);
    { const t = now(); ready(tierC, forge('d-20261206-000000013-supervisor', [tierC], t, { authority: 'answer', approved_by: qC, rung: 1, ...stamp(gC) }), t); }
    // P5: a start of another goal that names this one in refs, citing this one's yes
    ready(G12, forge('d-20261206-000000014-supervisor', [G13, G12], at, { authority: 'answer', approved_by: qP5 }));
    // P6: an innovation-goal decision with no starts is no line goal start wrote
    const G15 = add();
    ready(G15, forge('d-20261206-000000015-supervisor', [G15], at, { starts: undefined }));
    // review a's probe A (F1): test 1 on a hand-written start. A goal whose serves is in no line of
    // the strategy, the owner's yes to it, and a decision stamped with that line: refused, because
    // the line wasn't in strategy.md on main when it started
    const CRYPTO = 'we should obviously do crypto now';
    const gA = handGoal('g-20261206-000000030-supervisor', { title: 'A crypto goal', innovation: { ...raw(G6).innovation, tests: { ...raw(G6).innovation.tests, serves: CRYPTO } } });
    const qA = handAsk('q-20261206-000000030-supervisor', gA);
    ok(old, ['answer', qA, 'Start it']);
    { const t = now(); ready(gA.id, forge('d-20261206-000000030-supervisor', [gA.id], t, { authority: 'answer', approved_by: qA, rung: 1, ...stamp(gA, CRYPTO) }), t); }
    // the same, stamped with a commit off main whose strategy.md has that line
    const fakeBlob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: old, input: `${STRATEGY}- **W3** ${CRYPTO}\n`, encoding: 'utf8' }).trim();
    const idx = path.join(old, '.git', 'innovation-test-index');
    const genv = { ...process.env, GIT_INDEX_FILE: idx };
    execFileSync('git', ['read-tree', 'HEAD'], { cwd: old, env: genv });
    execFileSync('git', ['update-index', '--add', '--cacheinfo', `100644,${fakeBlob},docs/devteam/project/strategy.md`], { cwd: old, env: genv });
    const fakeTree = execFileSync('git', ['write-tree'], { cwd: old, env: genv, encoding: 'utf8' }).trim();
    const offMain = execFileSync('git', ['commit-tree', fakeTree, '-p', 'HEAD', '-m', 'a strategy off main'], { cwd: old, encoding: 'utf8' }).trim();
    fs.rmSync(idx);
    const gA2 = handGoal('g-20261206-000000031-supervisor', { title: 'Another crypto goal', innovation: gA.innovation });
    const qA2 = handAsk('q-20261206-000000031-supervisor', gA2);
    ok(old, ['answer', qA2, 'Start it']);
    { const t = now(); ready(gA2.id, forge('d-20261206-000000031-supervisor', [gA2.id], t, { authority: 'answer', approved_by: qA2, rung: 1, ...stamp(gA2, `- **W3** ${CRYPTO}`, offMain) }), t); }
    // and review a's rung-2 variant: a hand-written question and its default applied, dated when the
    // class was on rung 2 (G1's start), so the default stands: only test 1 refuses it
    const T = Date.parse(d1.created_at);
    const iso = (ms) => new Date(T + ms).toISOString();
    const gA3 = handGoal('g-20261206-000000032-supervisor', { title: 'A third crypto goal', innovation: gA.innovation }, iso(-40));
    const qA3 = handAsk('q-20261206-000000032-supervisor', gA3, iso(-30), { deadline: iso(-20), why_asked: { rung: 2, ceiling: 2, reasons: ['below-rung'] } });
    fs.appendFileSync(supLog, line({ op: 'set', type: 'question', id: qA3, status: 'defaulted', at: iso(-10), by: 'supervisor' }));
    ready(gA3.id, forge('d-20261206-000000032-supervisor', [gA3.id], iso(1), { authority: 'default', approved_by: qA3, rung: 2, ...stamp(gA3, CRYPTO) }), iso(1));
    // review a's probe B, by hand: a start stamped with GB as it is now, citing the yes to it as it was
    ready(GB, forge('d-20261206-000000033-supervisor', [GB], at, { authority: 'answer', approved_by: qB, rung: 1, ...stamp(gB) }));
    // and one stamped with the goal as asked (the question's fingerprint), though GB had changed by its start
    ready(GB2, forge('d-20261206-000000037-supervisor', [GB2], at, { authority: 'answer', approved_by: qB2, rung: 1, innovation_start: { ...stamp(gB).innovation_start, fingerprint: raw(qB2).goal_fingerprint } }));
    // review a's minor: answerUseGap. A hand-written decision uses the owner's yes to G17 first (no
    // ready line); a second one citing it, with a ready line, is refused
    const gU = json(ok(old, ['goal', 'show', G17]));
    forge('d-20261206-000000034-supervisor', [G17], later(1), { authority: 'answer', approved_by: qU, rung: 1, ...stamp(gU) });
    ready(G17, forge('d-20261206-000000035-supervisor', [G17], later(3), { authority: 'answer', approved_by: qU, rung: 1, ...stamp(gU) }), later(3));
    // review a's probe F: started on a goal's first line starts nothing, and reaches no scoreboard
    const gF = handGoal('g-20261206-000000036-supervisor', { title: 'Started at birth', status: 'draft', started: d1.id });

    const lc = run(old, ['log-check']);
    // each is log-check's failure, not a line it only lists as ignored
    const said = `${lc.out}\n${lc.err}`.split('\n').filter((x) => /^\s*fail: /.test(x)).join('\n');
    const refusal = (G, why) => new RegExp(`${G}: supervisor may not set goal.status: ${why}`);
    assert.notEqual(lc.status, 0, 'a hand-written ready');
    assert.match(said, /only to ready when it starts an innovation goal/, 'no started');
    assert.equal(said.match(new RegExp(`${plain}: supervisor may not set goal.status: ${plain} is no innovation goal`, 'g'))?.length, 2, "the review's probe, and a real decision about a goal with no innovation evidence");
    assert.match(said, /d-20261206-000000004-supervisor is no innovation-goal decision/, 'a made-up started');
    assert.match(said, new RegExp(`${d1.id} is not about ${G6}`), 'a start of another goal');
    assert.match(said, new RegExp(`${G1} was ready, not a draft`), 'a goal already started');
    assert.match(said, /d-20261206-000000002-supervisor was made after this line/, 'a decision after the line');
    assert.match(said, new RegExp(`${other} is no innovation-goal decision`), 'a decision of another class');
    assert.match(said, new RegExp(`the owner has ruled on ${mine}'s status`), "a goal the owner's status");
    assert.match(said, refusal(G5, `${qNo} is not the owner's yes`), "P1: the owner's No");
    assert.match(said, refusal(G11, `${qP2} asked about ${G10}, not ${G11}`), 'P2: a yes about another goal');
    assert.match(said, refusal(G14, 'd-20261206-000000012-supervisor says rung 3 \\(rung\\), but innovation-goal was on rung 2 then'), 'P3: a forged rung');
    assert.match(said, refusal(tierC, `${tierC} doesn't pass the five tests: test owner_text: .*governance`), 'P4: a tier-C goal');
    assert.match(said, refusal(G12, `d-20261206-000000014-supervisor is not goal start's start of ${G12}`), 'P5: a start of another goal');
    assert.match(said, /an innovation-goal decision names the goal it starts/, 'P6: no starts');
    assert.match(said, refusal(G18, 'd-20261206-000000016-supervisor started on rung 3, but settings innovation_spend_ceiling is unset then'), 'a rung-3 start before the spend ceiling');
    const notMain = `"[^"]*${CRYPTO}" was not a line of docs/devteam/project/strategy\\.md on main when`;
    assert.match(said, refusal(gA.id, notMain), "review a's probe A: a serves line in no strategy");
    assert.match(said, refusal(gA2.id, notMain), "review a's probe A: stamped with a commit off main");
    assert.match(said, refusal(gA3.id, notMain), "review a's probe A on rung 2: a default written by hand");
    assert.match(said, refusal(GB, `${GB} changed after ${qB} asked about it`), "review a's probe B by hand");
    assert.match(said, refusal(GB2, `d-20261206-000000037-supervisor started another goal than ${GB2} as it stood then`), "review a's probe B by hand, stamped with the goal as asked");
    assert.match(said, refusal(G17, `${qU} already approved a decision \\(d-20261206-000000034-supervisor\\)`), 'an answer a hand-written decision used first');
    for (const G of [plain, G6, G7, G8, G9, mine, G5, G11, G14, tierC, G12, G15, gA.id, gA2.id, gA3.id, GB, GB2, G17, gF.id, G18]) {
      const shownG = json(ok(old, ['goal', 'show', G]));
      assert.equal(shownG.status, 'draft', `${G}: the hand-written ready is not read`);
      assert.equal(shownG.started, undefined, `${G}: nor its started`);
    }
    assert.equal(json(ok(old, ['goal', 'show', G1])).started, d1.id, 'a real start keeps its decision');
    // and every reader agrees: the list, dashboard-data and trust's scoreboard
    const listed = new Map(json(ok(old, ['goal', 'list', '--json'])).map((x) => [x.id, x]));
    for (const G of [G5, G11, G14, tierC, G12, gA.id, GB, G17]) assert.notEqual(listed.get(G)?.status, 'ready', `${G} in goal list`);
    const real = [G1, G2, G3, G16, G4];
    assert.deepEqual(igRow().outcomes.map((x) => x.goal), real, 'only real starts on the scoreboard (a started at birth too)');
    // every object dashboard-data gives about each goal (by id) has no ready status
    const about = (x, G, acc = []) => { if (Array.isArray(x)) x.forEach((y) => about(y, G, acc)); else if (x && typeof x === 'object') { if (x.id === G) acc.push(x); Object.values(x).forEach((y) => about(y, G, acc)); } return acc; };
    const dash = json(ok(old, ['dashboard-data']));
    assert.ok(about(dash, G1).some((x) => x.status === 'ready'), 'dashboard-data shows a real start as ready');
    for (const G of [G5, G11, G14, tierC, G12, gA.id]) assert.ok(about(dash, G).every((x) => x.status !== 'ready'), `${G} in dashboard-data`);

    // review b's F3: a refused start is never silent. metrics raises it high, naming the goal and why,
    // and validate names the refused start, not the owner's approval, for a feature planned under it
    const findings = json(ok(old, ['metrics', '--json'])).findings;
    // and a corrected start whose goal still runs (the late no's too) is high until it is repaired
    const corrected = findings.filter((f) => f.kind === 'innovation-start-corrected');
    assert.deepEqual(corrected.map((f) => [f.subject, f.severity]).sort(), [[G1, 'high'], [G16, 'high']].sort());
    assert.match(corrected.find((f) => f.subject === G16).detail, new RegExp(`the owner answered ${qD2} "No, stop" after its default started ${G16}`));
    const found = findings.filter((f) => f.kind === 'innovation-start-refused');
    const gA3Finding = found.find((f) => f.subject === gA3.id);
    assert.equal(gA3Finding?.severity, 'high', 'a refused start is a high finding');
    assert.match(gA3Finding.detail, new RegExp(`goal ${gA3.id}'s start \\(d-20261206-000000032-supervisor\\) was refused by the re-check, so it reads as a draft: ${notMain}`));
    assert.ok(!found.some((f) => real.includes(f.subject)), 'no finding on a real start');
    fs.appendFileSync(supLog, line({ op: 'new', type: 'feature', id: 'fc', title: 'Feature fc', goals: [gA3.id], at: later(5), by: 'supervisor' }));
    const val = run(old, ['validate']);
    assert.match(`${val.out}\n${val.err}`, new RegExp(`feature fc names goal ${gA3.id}, which is draft: goal ${gA3.id}'s start was refused by the re-check: ${notMain}`));

    // review b's F5: nothing after a real start un-starts it. The owner's strategy edit removes the
    // line every start serves; then, on a day past every review date, each start still stands
    fs.writeFileSync(path.join(old, 'docs/devteam/project/strategy.md'), STRATEGY.replace(`${W1_LINE}\n`, '- **W1** Checkout is cheap : fewer steps\n'));
    g(['add', '-A']); g(['commit', '-qm', 'the owner rewrites W1']); g(['push', '-q', 'origin', 'main']);
    // a cold process (a warm one has started already), its clock 60 days on
    const late = (args) => { const r = spawnSync(process.execPath, ['--import', FREEZE, path.join(old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: old, env: F.env({ DEVTEAM_TEST_FREEZE_AT: `${future(60)}T12:00:00.000Z` }), encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    for (const G of real) {
      assert.equal(json(ok(old, ['goal', 'show', G])).status, 'ready', `${G}: the strategy changed after its start`);
      assert.equal(json(late(['goal', 'show', G])).status, 'ready', `${G}: read after its review date`);
    }
    assert.deepEqual(json(late(['trust', '--json'])).find((r) => r.class === 'innovation-goal').outcomes.map((x) => [x.goal, x.review_due]), real.map((G) => [G, true]), 'each start due for review, none dropped');
    const lc2 = run(old, ['log-check']);
    // (G1's hand-written second ready, above, is refused as it was: G1 was ready then)
    assert.doesNotMatch(`${lc2.out}\n${lc2.err}`.split('\n').filter((x) => !x.includes('was ready, not a draft')).join('\n'), new RegExp(`(${real.join('|')}): supervisor may not`), 'log-check fails no real start');
  } finally { F.done(); }
});
