// Hand checks at goal-met (kit-1363; the owner's Yes to q-20261206-194802924-supervisor): a hand
// check (something the owner must do or look at by hand to confirm work: a device run, a manual
// look at a page) is never asked mid-goal. The supervisor records it as owed against its goal
// (goal hand-check: an observation of kind hand-check, never a question), work builds on past it,
// and the goal-met question the kit writes lists every owed check with its steps and offers "A hand
// check failed", which keeps the goal running as a No does, with the supervisor's fix-hand-check
// move. Logins, secrets and access grants are still asked at once. Fixture projects drive the CLI.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, kit, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const T = { timeout: 60000 };
const first = (s) => s.split('\n')[0].trim();
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

// A fixture project and the steps the tests take on it through the CLI.
function project(name) {
  const F = fleetFixture(`hc-${name}`);
  const { old, ok, run, g } = F;
  const sup = (args) => ok(old, args, SUP);
  const owner = (args) => ok(old, args);
  const from = first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']));
  let prio = 0;
  const P = {
    F, sup, owner,
    run: (args, role) => run(old, args, role),
    onMain: (file, text) => { fs.writeFileSync(path.join(old, file), text); g(['add', '-A'], old); g(['commit', '-qm', file], old); g(['push', '-q', 'origin', 'main'], old); },
    // a goal approved by the owner, with its milestones: owner-read, or repo-read by a check on main
    ready: (title, { source = 'owner', check = 'cat gaps.txt' } = {}) => {
      const measure = source === 'owner' ? ['--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', `Does ${title} hold?`]
        : ['--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', source, '--check', check];
      const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, ...measure, '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', String(++prio), '--from', from]));
      if (source !== 'owner') sup(['goal', 'reading', G, '--run']);
      sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: source === 'owner' ? 1 : 0, preconditions: [1, 2], tickets: 2 }])]);
      owner(['goal', 'decide', G, 'approve', '--force']);
      return G;
    },
    // a hand check owed on G: what to check, and its steps
    check: (G, what, steps) => { const id = first(sup(['goal', 'hand-check', G, '--what', what, '--steps', steps])); assert.match(id, /^o-\d/, `goal hand-check prints the observation's id: ${id}`); return id; },
    goalMet: (G, extra = []) => first(sup(['ask', '--class', 'goal-met', '--goal', G, '--recommendation', 'yes', ...extra])),
    question: (Q) => json(ok(old, ['questions', '--id', Q, '--json']))[0],
    inbox: () => json(ok(old, ['questions', '--json'])),
    inboxText: () => ok(old, ['questions']),
    log: () => json(ok(old, ['log', '--json'])),
    goal: (G) => P.log().filter((x) => x.type === 'goal' && x.id === G).pop(),
    move: (G) => json(ok(old, ['moves', '--json'])).moves.find((m) => m.subject === `goal:${G}`) ?? assert.fail(`goal:${G} has a move`),
  };
  projects.push(P);
  return P;
}

// A log line written as the log writes it (another writer's, or one dated in the past), for lines
// no command writes now: observe refuses the hand-check kinds (goal hand-check writes them).
const stampOf = (d) => d.toISOString().replace(/[-:TZ.]/g, '').replace(/^(\d{8})(\d{9})$/, '$1-$2');
let handN = 0;
function handLine(P, by, o, d = new Date(Date.now() + ++handN)) {
  const logDir = path.join(P.F.old, 'docs/devteam/run/log');
  fs.appendFileSync(path.join(logDir, `${by}-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id: `o-${stampOf(d)}-${by}`, at: d.toISOString(), by }));
}

// A section of a Markdown doc: from its heading to the next heading of the same level or higher.
function section(file, heading) {
  const lines = cliRead(fs.readFileSync, fs, path.join(kit, file), 'utf8').split('\n');
  const at = lines.findIndex((l) => l.startsWith(heading));
  assert.ok(at >= 0, `${file} has "${heading}"`);
  const level = heading.match(/^#+/)[0].length;
  const end = lines.findIndex((l, i) => i > at && /^#+ /.test(l) && l.match(/^#+/)[0].length <= level);
  return lines.slice(at, end < 0 ? undefined : end).join('\n');
}

test('hand-checks A1: supervisor.md and planning.md say hand checks are owed to the goal-met question, and logins, secrets and access grants are still asked', T, () => {
  const s6 = section('process/supervisor.md', '## 6. Questions to the owner');
  const bullet = s6.split('\n').find((l) => l.startsWith('- **Hand checks.**')) ?? assert.fail('supervisor.md §6 has a "- **Hand checks.**" bullet');
  for (const [re, what] of [[/device run/, 'names a device run'], [/manual look/, 'names a manual look'], [/never asked mid-goal/, 'never asked mid-goal'], [/owed/, 'recorded as owed'], [/builds on past/, 'work builds on past it'], [/goal hand-check <g-id> --what/, 'how it is recorded'], [/goal-met question lists/, 'the goal-met question lists them'], [/steps/, 'with their steps'], [/A hand check failed/, 'the failed choice'], [/logins?, secrets? and access grants?/i, 'logins, secrets and access grants'], [/still asked/, 'are still asked']]) assert.match(bullet, re, `the Hand checks bullet: ${what}`);
  const row = s6.split('\n').find((l) => l.startsWith('| `owner-decision`, `--class goal-met`')) ?? assert.fail('supervisor.md §6 kinds table has the goal-met row');
  assert.match(row, /hand checks/, 'the goal-met row names the hand checks it lists');
  const p1 = section('process/planning.md', '## 1. Goals');
  const met = p1.split('\n').find((l) => l.startsWith("**Met is the owner's word, asked in the Inbox.**")) ?? assert.fail('planning.md §1 has the Met paragraph');
  for (const [re, what] of [[/hand checks?/, 'names hand checks'], [/owed/, 'owed'], [/lists/, 'the question lists them'], [/steps/, 'with their steps'], [/A hand check failed/, 'the failed choice']]) assert.match(met, re, `the Met paragraph: ${what}`);
});

test('hand-checks A2: goal hand-check records an owed check against its goal, and lists it', T, () => {
  const P = project('a2');
  const G = P.ready('Record me');
  const O = P.check(G, 'Open the app on an iPhone and turn on dark mode', '1. Install the TestFlight build. 2. Open Settings. 3. Turn on dark mode: every screen turns dark.');
  const o = P.log().find((x) => x.id === O) ?? assert.fail(`${O} is in the log`);
  assert.equal(o.type, 'observation', 'a hand-check observation on G');
  assert.equal(o.kind, 'hand-check', 'a hand-check observation on G');
  assert.equal(o.subject, G);
  assert.equal(o.created_by, 'supervisor');
  assert.match(o.detail, /turn on dark mode/);
  assert.match(o.detail, /Install the TestFlight build/);
  const list = P.sup(['goal', 'hand-check', G]);
  assert.match(list, new RegExp(O));
  assert.match(list, /Install the TestFlight build/);
});

test('hand-checks A3: nothing mid-goal is raised for a hand check', T, () => {
  const P = project('a3');
  const G = P.ready('Quiet me');
  const before = P.move(G);
  const A = P.check(G, 'Look at the pricing page on a phone', '1. Open /pricing on a phone. 2. Every plan fits the screen.');
  const B = P.check(G, 'Look at the pricing page on a tablet', '1. Open /pricing on a tablet. 2. Every plan fits the screen.');
  // a third line of the same kind by another writer: three, spread over two writers, is what orient clusters
  handLine(P, 'owner', { type: 'observation', source: 'owner', subject: G, kind: 'hand-check', detail: 'the owner notes one more look' });
  const seen = [A, B, G].map((x) => new RegExp(x));
  assert.ok(!P.inbox().some((q) => q.goal === G), 'no Inbox question on G (questions --json)');
  for (const re of [A, B].map((x) => new RegExp(x))) assert.doesNotMatch(P.inboxText(), re, 'not in the Inbox (questions)');
  assert.doesNotMatch(P.sup(['next', '--json']), seen[0], 'next never names it');
  const now = P.move(G);
  assert.equal(now.move, before.move, 'the goal\'s next move is as it was');
  assert.equal(now.holder, before.holder);
  const findings = JSON.stringify(json(P.sup(['metrics', '--json'])).findings ?? []);
  for (const re of [seen[0], seen[1]]) assert.doesNotMatch(findings, re, 'no finding names a check');
  assert.ok(!json(P.sup(['orient', '--json'])).some((c) => String(c.key ?? '').includes(G)), 'no cluster: orient leaves hand checks out');
  // dropped checks: two drops and a third line of the kind by another writer form no cluster either
  P.sup(['goal', 'hand-check', G, '--drop', A, '--reason', 'covered by the tablet look']);
  P.sup(['goal', 'hand-check', G, '--drop', B, '--reason', 'covered by the release check']);
  handLine(P, 'owner', { type: 'observation', source: 'owner', subject: G, kind: 'hand-check-dropped', detail: 'the owner drops one more look' });
  assert.ok(!json(P.sup(['orient', '--json'])).some((c) => String(c.key ?? '').includes(G)), 'no cluster: orient leaves dropped hand checks out');
});

test('hand-checks A4: an owner-action for a secret is still raised at once', T, () => {
  const P = project('a4');
  const G = P.ready('Key me');
  const Q = first(P.sup(['ask', '--kind', 'owner-action', '--goal', G, '--question', 'Post the Stripe test key', '--context', 'The checkout tests read it.', '--secrets', JSON.stringify([{ name: 'STRIPE_TEST_KEY', sink: 'file:secrets/key.txt' }]), '--stake', '3', '--urgency', '2']));
  assert.equal(P.question(Q).status, 'open');
  assert.ok(P.inbox().some((q) => q.id === Q), `${Q} is in the Inbox`);
  const r = P.run(['goal', 'hand-check', G, '--what', 'Post the Stripe API key', '--steps', 'The checkout tests read it.'], SUP);
  assert.notEqual(r.status, 0, 'a credential is never owed as a hand check');
  assert.match(r.err, /asked at once/);
});

test('hand-checks A5: the goal-met question lists every owed check with its steps, and offers "A hand check failed"', T, () => {
  const P = project('a5');
  const G = P.ready('List me');
  const A = P.check(G, 'Run the app on an Android phone', '1. Install the APK. 2. Sign in. 3. The home screen loads in under two seconds.');
  const B = P.check(G, 'Look at the invoice PDF', '1. Open any invoice. 2. Download the PDF. 3. The logo and totals show.');
  const D = P.check(G, 'Export the report', '1. Open /reports.\n2. Click Export.\n3. A CSV downloads.');
  const C = P.check(G, 'Look at the old receipts page', '1. Open /receipts.');
  P.sup(['goal', 'hand-check', G, '--drop', C, '--reason', 'the receipts page is gone']);
  const M = P.goalMet(G);
  const q = P.question(M);
  const ia = q.context.indexOf('Run the app on an Android phone');
  const ib = q.context.indexOf('Look at the invoice PDF');
  assert.ok(ia >= 0 && ib > ia, `both checks, in the order recorded: ${q.context}`);
  for (const s of [A, B, 'Install the APK. 2. Sign in.', 'Download the PDF. 3. The logo and totals show.']) assert.ok(q.context.includes(s), `the context names ${s}`);
  assert.ok(!q.context.includes(C) && !q.context.includes('old receipts page'), 'a dropped check is not listed');
  assert.ok(q.context.includes(`(${D}). Steps: 1. Open /reports.; 2. Click Export.; 3. A CSV downloads.`), `steps on several lines stay on their check's line: ${q.context}`);
  assert.doesNotMatch(q.context, /^2\. Click Export/m, 'a step never reads as a further check');
  assert.deepEqual(q.choices.map((c) => c.label), ['Yes', 'No', 'A hand check failed']);
  assert.equal(P.move(G).move, 'answer-goal-met');
  const H = P.ready('No checks');
  assert.deepEqual(P.question(P.goalMet(H)).choices.map((c) => c.label), ['Yes', 'No'], 'a goal with none keeps Yes and No');
});

test('hand-checks A6: "A hand check failed" keeps the goal running, and the supervisor fixes it', T, async (t) => {
  const P = project('a6');
  const G = P.ready('Fail me');
  const A = P.check(G, 'Run the app on an iPad', '1. Install the build. 2. Rotate the iPad: the layout follows.');
  const M = P.goalMet(G);
  await t.test('the answer is taken, the goal keeps running', () => {
    P.owner(['answer', M, 'A hand check failed — the layout stays portrait']);
    assert.equal(P.question(M).status, 'answered');
    assert.equal(P.goal(G).status, 'ready');
  });
  await t.test('the goal\'s move is the supervisor\'s: fix what the check found', () => {
    const m = P.move(G);
    assert.equal(m.move, 'fix-hand-check');
    assert.equal(m.holder, 'supervisor');
    assert.deepEqual(m.ref, { kind: 'q', id: M });
    assert.match(m.words, /the layout stays portrait/);
    assert.equal(m.since, P.question(M).answered_at);
  });
  await t.test('the check stays owed: the next goal-met question lists it again, and the move is the owner\'s', () => {
    assert.match(P.sup(['goal', 'hand-check', G]), new RegExp(A));
    const M2 = P.goalMet(G);
    assert.ok(P.question(M2).context.includes(A), 'listed again');
    const m = P.move(G);
    assert.equal(m.move, 'answer-goal-met');
    assert.deepEqual(m.ref, { kind: 'q', id: M2 });
  });
  await t.test('a repo goal: after a failed check, a reading taken since asks the goal-met question again (G12)', () => {
    P.onMain('gaps.txt', '0\n');
    const R = P.ready('Read me', { source: 'repo' });
    P.check(R, 'Open the report on a phone', '1. Open /report. 2. The chart fits.');
    const MR = P.goalMet(R);
    P.owner(['answer', MR, 'A hand check failed — the chart overflows']);
    assert.equal(P.move(R).move, 'fix-hand-check');
    P.sup(['goal', 'reading', R, '--run']);
    assert.equal(P.move(R).move, 'ask-goal-met', 'a reading after the answer: ask again');
  });
  await t.test('A14: a ticket of its features, or a chore started for it, after the answer moves the goal on', () => {
    const failed = (title, what) => { const X = P.ready(title); P.check(X, what, '1. Open it.'); const MX = P.goalMet(X); P.owner(['answer', MX, `A hand check failed — ${what} is wrong`]); assert.equal(P.move(X).move, 'fix-hand-check'); return X; };
    const W = failed('Ticket me', 'the list page');
    P.sup(['feature', 'add', 'fixlist', '--json', JSON.stringify({ title: 'Fix the list', goals: [W], preconditions: [`${W}#1`, `${W}#2`], stories: [{ id: 'FIXLIST-S1', text: 'the list shows', release: 'v1.0.0' }] })]);
    P.sup(['ticket', 'add', 'hc-14-fix-list', '--json', JSON.stringify({ title: 'Fix the list', feature: 'fixlist', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['hc-14/**'], done_when: ['its check passes in CI'] })]);
    assert.notEqual(P.move(W).move, 'fix-hand-check', 'a ticket after the answer: the fix is under way');
    const C = failed('Chore me', 'the chart');
    P.sup(['chore', 'start', 'hc1', '--what', 'Fix the chart', '--for', `goal:${C}`]);
    assert.notEqual(P.move(C).move, 'fix-hand-check', 'a chore started for it after the answer: the fix is under way');
  });
});

test('hand-checks A7: Yes on a goal-met question that lists checks marks the goal met', T, () => {
  const P = project('a7');
  const G = P.ready('Pass me');
  P.check(G, 'Open the site in Safari', '1. Open the home page. 2. The menu opens.');
  const M = P.goalMet(G);
  P.owner(['answer', M, 'Yes']);
  assert.equal(P.goal(G).status, 'met', 'status met');
});

test('hand-checks A8: what goal hand-check and the goal-met ask refuse', T, () => {
  const P = project('a8');
  const G = P.ready('Guard me');
  const no = (args, re, role = SUP) => { const r = P.run(args, role); assert.notEqual(r.status, 0, args.join(' ')); assert.match(r.err, re, args.join(' ')); };
  const hc = (g, what, steps) => ['goal', 'hand-check', g, ...(what === null ? [] : ['--what', what]), ...(steps === null ? [] : ['--steps', steps])];
  no(hc(G, 'Look at it', '1. Open it.'), /supervisor/, {});
  no(hc(G, null, '1. Open it.'), /--what/);
  no(hc(G, 'Look at it', null), /--steps/);
  no(hc(G, 'x'.repeat(121), '1. Open it.'), /120/);
  no(hc(G, 'Look at it', 'x'.repeat(601)), /600/);
  no(hc(G, 'Look at the settings page', '1. Paste the API key into the box.'), /asked at once/);
  no(hc(G, 'Look at the phone page\n2. Look at the tablet page', '1. Open it.'), /one line/);
  no(hc('g-nope', 'Look at it', '1. Open it.'), /running goal/);
  const D = P.ready('Done already');
  P.owner(['goal', 'status', D, 'met', '--force']);
  no(hc(D, 'Look at it', '1. Open it.'), /running goal/);
  const A = P.check(G, 'a'.repeat(120), 's'.repeat(600));
  const B = P.check(G, 'b'.repeat(120), 's'.repeat(600));
  no(hc(G, 'c'.repeat(120), 's'.repeat(600)), /combine or drop/);
  const E = P.ready('Elsewhere');
  const X = P.check(E, 'Look elsewhere', '1. Open it.');
  no(['goal', 'hand-check', G, '--drop', X, '--reason', 'wrong goal'], /owed check of/);
  no(['goal', 'hand-check', G, '--drop', B], /--reason/);
  no(['goal', 'hand-check', G, '--drop', B, '--reason', 'not mine'], /supervisor/, {});
  P.sup(['goal', 'hand-check', G, '--drop', A, '--reason', 'covered by the second']);
  assert.doesNotMatch(P.sup(['goal', 'hand-check', G]), new RegExp(A), 'a dropped check is no longer owed');
  no(['ask', '--class', 'goal-met', '--goal', G, '--recommendation', 'yes', '--context', 'y'.repeat(3000)], /shorten --context/);
  // many small checks: the cap counts each listed line, so the ask always fits without --context
  const K = P.ready('Many small');
  let n = 0;
  for (; n < 60; n++) { const r = P.run(hc(K, `Look at screen ${n} of the app`, `Open screen ${n} of the app: it renders whole.`), SUP); if (r.status !== 0) { assert.match(r.err, /combine or drop/); break; } }
  assert.ok(n > 5 && n < 60, `the cap stops small checks too (${n} recorded)`);
  assert.match(P.goalMet(K), /^q-/, 'the goal-met question with every check fits');
  P.goalMet(G);
  no(hc(G, 'Look late', '1. Open it.'), /is open and won't list it/);
  P.onMain('gaps.txt', '0\n');
  const F = P.ready('Marked', { source: 'repo' });
  P.check(F, 'Look at it', '1. Open it.');
  P.owner(['goal', 'status', F, 'met']);
  assert.equal(P.goal(F).status, 'met', 'the owner\'s own Mark met is never refused for owed checks');
});

test('hand-checks A12: "A hand check failed" said in chat and recorded by the supervisor reads as that choice', T, () => {
  const P = project('a12');
  const G = P.ready('Chat me');
  P.check(G, 'Open the report on a phone', '1. Open /report. 2. The chart fits.');
  const M = P.goalMet(G);
  P.sup(['answer', M, 'A hand check failed — the chart overflows', '--from-chat', '--said', 'the phone check failed, the chart overflows']);
  const q = P.question(M);
  assert.equal(q.status, 'answered');
  assert.match(q.answer, /^A hand check failed/);
  assert.equal(P.goal(G).status, 'ready', 'the goal keeps running');
  assert.equal(P.move(G).move, 'fix-hand-check');
});

test('hand-checks A13: a goal-met question with only Yes and No is still the kit\'s, and its Yes marks the goal met', T, () => {
  const P = project('a13');
  const G = P.ready('Plain me');
  const M = P.goalMet(G);
  assert.deepEqual(P.question(M).choices.map((c) => c.label), ['Yes', 'No']);
  const r = P.run(['answer', M, 'Maybe'], {});
  assert.notEqual(r.status, 0, 'a goal-met question is answered with one of its choices');
  assert.match(r.err, /is answered Yes or No \(a note may follow " — "\)/);
  P.owner(['answer', M, 'Yes']);
  assert.equal(P.goal(G).status, 'met', 'status met');
});

test('hand-checks A15: a week\'s learning record counts no recurring signal from hand checks or their drops', T, () => {
  const P = project('a15');
  const G = P.ready('Week me');
  // three of each kind on G last week, by two writers (a spread group), written as the log writes them
  const DAY = 86400000;
  const monday = (() => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY; })();
  let n = 0;
  const hand = (by, kind) => handLine(P, by, { type: 'observation', source: by, subject: G, kind, detail: `a ${kind} line` }, new Date(monday - 5 * DAY + 3600000 * ++n));
  for (const kind of ['hand-check', 'hand-check-dropped']) for (const by of ['supervisor', 'supervisor', 'owner']) hand(by, kind);
  P.sup(['observe-metrics']);
  const learnings = P.log().filter((o) => o.type === 'observation' && o.kind === 'learning');
  const last = learnings.sort((a, b) => String(a.week).localeCompare(String(b.week))).at(-1);
  assert.ok(last, `observe-metrics wrote last week's learning record (${learnings.length} records)`);
  assert.equal(last.figures.informed.signals_formed, 0, 'no recurring signal formed from hand checks or their drops');
});

test('hand-checks A16: observe never writes a hand check or its drop: goal hand-check, with its guards, is the only writer', T, () => {
  const P = project('a16');
  const G = P.ready('Observe me');
  for (const kind of ['hand-check', 'hand-check-dropped']) {
    for (const [args, role] of [[['observe', '--subject', G, '--kind', kind, '--detail', 'Paste the API key into settings\n\nSteps: 1. Open it.'], SUP], [['observe', '--owner', '--subject', G, '--kind', kind, '--detail', 'a look'], {}]]) {
      const r = P.run(args, role);
      assert.notEqual(r.status, 0, `${args.join(' ')} is refused`);
      assert.match(r.err, /goal hand-check/, 'it names the command that records one');
    }
  }
  assert.match(P.sup(['goal', 'hand-check', G]), /no hand checks owed/, 'nothing is owed');
});

test('hand-checks A9: every test here has a timeout and no fixed port', T, () => {
  const src = cliRead(fs.readFileSync, fs, fileURLToPath(import.meta.url), 'utf8');
  const tops = src.split('\n').filter((l) => /^test\(/.test(l));
  assert.ok(tops.length >= 9, `${tops.length} tests`);
  for (const l of tops) assert.match(l, /, T, /, `a timeout: ${l.slice(0, 80)}`);
  assert.doesNotMatch(src, new RegExp(['43', '20|43', '21'].join('')), 'no fixed port');
});
