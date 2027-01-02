// ticket refile (kit-2064), what it refuses and what it asks for: a closed ticket, a feature or story that can't take
// it, a move out of a hold, a worker in flight, and what --keep and ticket add keep of a decision.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { line } from './lib/kit.mjs';
import { BASE, F, G, Q, SUP, acts, all, asked, feature, fileOf, goal, held, idAt, iso, log, ok, refile, refused, run, set, show, ticket } from './lib/ticket-refile.mjs';

after(() => F.done());

test('R3 refusals, each in its own words, and nothing written', () => {
  log([...BASE, ticket('ch-11-gone', 'finv', ['FA-S1'], { superseded_by: 'ch-02-mate' }), ticket('ch-12-else', 'finv', ['FA-S1']), ticket('ch-16-drop', 'finv', ['FA-S1'], { superseded_by: 'ch-02-mate', dropped: { why: 'not wanted', refs: ['ch-02-mate'] } }), ticket('ch-13-bare', 'finv', [], { kind: 'spike' }),
    set(40, 'supervisor', { type: 'ticket', id: 'ch-12-else', done_elsewhere: { commit: F.g(['rev-parse', 'main'], F.old), why: 'done', landed_at: iso(39) } })]);
  refused(refile('ch-99-none', 'fpay', 'FB-S1'), /no ticket ch-99-none/);
  refused(refile('ch-11-gone', 'fpay', 'FB-S1'), /superseded by ch-02-mate: a closed ticket keeps its feature/);
  refused(refile('ch-16-drop', 'fpay', 'FB-S1'), /dropped: a closed ticket keeps its feature/);
  refused(refile('ch-12-else', 'fpay', 'FB-S1'), /done elsewhere: a closed ticket keeps its feature/);
  refused(refile('ch-02-mate', 'nowhere', 'FB-S1'), /no feature "nowhere" in the log/);
  refused(refile('ch-02-mate', 'fover', 'FO-S1'), /every goal of fover is met or let go/);
  refused(refile('ch-02-mate', 'fpay', ['FB-S1', 'FA-S1']), /fpay has no story FA-S1 \(it has FB-S1, FB-S2\)/);
  refused(refile('ch-02-mate', 'chores'), /a build ticket: chores takes only chore, spike and fix tickets/);
  refused(refile('ch-09-fix', 'fpay', 'FB-S1'), /a fix ticket: those stay in chores/);
  refused(refile('ch-02-mate', 'fpay', 'none'), /a build ticket serves at least one story of fpay/);
  refused(refile('ch-13-bare', 'fpay', 'none'), /has no notes saying why/);
  refused(refile('ch-10-spike', 'fpay', 'none'), /name who decided that, --decision <d-…\|q-…> \(a q-… is the owner's Yes to: ask --class refile-ticket --ticket ch-10-spike --scope feature:fpay --reasons goals-conflict --recommendation Yes/);
  refused(refile('ch-10-spike', 'fpay'), /say which stories of fpay it serves/);
  refused(refile('ch-10-spike', 'fpay', ['none', 'FB-S1']), /name the stories, or none, not both/);
  refused(['ticket', 'refile', 'ch-10-spike', '--feature', 'fpay', '--why', 'x', '--serves'], /say which stories of fpay it serves/);
  refused(refile('ch-03-only', 'fpay', 'FB-S1'), /the last ticket serving FA-S2 of finv/);
  refused(refile('ch-02-mate', 'finv', 'FA-S1'), /ch-02-mate is in finv already/);
  refused(refile('ch-02-mate', 'fpay', 'FB-S1', '--approved', Q(1)), /it takes no --approved/);
  refused(['ticket', 'refile', 'ch-02-mate', '--feature', 'fpay', '--serves', 'FB-S1'], /usage: ticket refile/);
  for (const role of [{ DEVTEAM_ROLE: 'planner', DEVTEAM_TICKET: 'plan-finv' }, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-02-mate' }, { DEVTEAM_ROLE: 'responder' }]) refused(refile('ch-02-mate', 'fpay', 'FB-S1'), /supervisor/, role);
  // a story a landed ticket serves is still served
  const done = { commit: F.g(['rev-parse', 'main'], F.old), why: 'done', landed_at: iso(39) };
  log([...BASE, ticket('ch-17-land', 'finv', ['FA-S2']), set(40, 'supervisor', { type: 'ticket', id: 'ch-17-land', done_elsewhere: done })]);
  ok(refile('ch-03-only', 'fpay', 'FB-S1'));
  // merged: its commit is on main
  F.g(['commit', '-q', '--allow-empty', '-m', 'ch-02-mate: landed'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
  refused(refile('ch-02-mate', 'fpay', 'FB-S1'), /merged: a closed ticket keeps its feature/);
  F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old); F.g(['push', '-qf', 'origin', 'main'], F.old);
});

test('R4 chores takes a chore with no story, and a ticket of no story outside it cites its decision', () => {
  const d = idAt('d', 50, 'supervisor');
  const spike = { ticket: 'ch-10-spike', question: 'May the spike move to One page checkout, with no story?' };
  const settled = [50, 'supervisor', { type: 'decision', id: d, class: 'replan-within-feature', what: 'the spike stays outside every story', refs: ['ch-10-spike'], reversible: true, authority: 'constitution' }];
  log([...BASE, ...asked(70, spike, null), settled]);
  refused(refile('ch-10-spike', 'fpay', 'none', '--decision', 'd-20200101-000000000-supervisor'), /no decision d-20200101/);
  refused(refile('ch-10-spike', 'fpay', 'none', '--decision', 'q-20200101-000000000-supervisor'), /no such decision or question/);
  refused(refile('ch-10-spike', 'fpay', 'none', '--decision', Q(70)), /is open, so it decided nothing/);
  for (const [lines, words] of [
    [asked(60, { ...spike, ticket: 'ch-05-paused' }), /doesn't ask where ch-10-spike belongs \(it was asked in class refile-ticket, about ch-05-paused\)/],
    [asked(60, { ...spike, class: 'release-scope' }), /doesn't ask where ch-10-spike belongs \(it was asked in class release-scope, about ch-10-spike\)/],
    [asked(60, { ...spike, class: undefined }), /doesn't ask where ch-10-spike belongs \(it was asked with no class, about ch-10-spike\)/],
    [asked(60, spike, 'No'), /the owner answered "No", and only their own Yes to a recommended Yes decides where ch-10-spike belongs/],
    [[...asked(60, { ...spike, default: 'Yes' }, null), set(61, 'supervisor', { type: 'question', id: Q(60), status: 'defaulted' })], /is defaulted, so the owner decided nothing by it/],
    [asked(60, { ...spike, scope: 'feature:fheld' }), /asks about fheld, not fpay/],
    // a scope that names no feature, and with no scope words that name another one, none, or two
    [asked(60, { ...spike, scope: 'feature:fpya' }), /its --scope \(feature:fpya\) names no feature, so it doesn't say that ch-10-spike belongs in fpay: ask with --scope feature:fpay/],
    [asked(60, { ...spike, scope: undefined, question: 'May the spike move to Loyalty points, with no story?' }), /it has no --scope, and its words name fheld, so it doesn't say that ch-10-spike belongs in fpay/],
    [asked(60, { ...spike, scope: undefined, question: 'May the spike serve no story?' }), /it has no --scope, and its words name no feature, so it doesn't say/],
    [asked(60, { ...spike, scope: undefined, question: 'May the spike move from Invoices to One page checkout?' }), /it has no --scope, and its words name (finv, fpay|fpay, finv), so it doesn't say/],
    [[...asked(60, spike), ...asked(80, spike, 'No')], new RegExp(`${Q(60)}: after it, ${Q(80)} was answered "No", so it no longer decides where ch-10-spike belongs`)],
    [[...asked(60, spike), ...asked(80, { ...spike, scope: 'feature:finv', question: 'May the spike stay in Invoices?' })], new RegExp(`after it, ${Q(80)} was answered "Yes", so it no longer decides`)],
  ]) { log([...BASE, ...lines]); refused(refile('ch-10-spike', 'fpay', 'none', '--decision', Q(60)), words); }
  log([...BASE, ...asked(60, spike), settled]);
  ok(refile('ch-10-spike', 'fpay', 'none', '--decision', Q(60)));
  assert.deepEqual([show('ch-10-spike').feature, show('ch-10-spike').serves, show('ch-10-spike').filed.decision], ['fpay', [], Q(60)]);
  ok(refile('ch-10-spike', 'chores'));
  assert.deepEqual([show('ch-10-spike').feature, show('ch-10-spike').filed.decision], ['chores', undefined]);
  ok(refile('ch-10-spike', 'finv', 'none', '--decision', d));
  assert.equal(show('ch-10-spike').filed.decision, d);
  assert.equal(acts().at(-1).decision, d);
  // with no scope, the one feature its words name is where it belongs: a yes to taking it away is none to keeping it
  const keep = ['ticket', 'refile', 'ch-10-spike', '--keep', '--why', 'asked', '--decision', Q(140)];
  log([...BASE, ...asked(140, { ...spike, scope: undefined })]);
  refused(keep, /it has no --scope, and its words name fpay, so it doesn't say that ch-10-spike belongs in finv: ask with --scope feature:finv/);
  ok(refile('ch-10-spike', 'fpay', 'none', '--decision', Q(140)));
  assert.equal(show('ch-10-spike').filed.decision, Q(140));
  log([...BASE, ...asked(140, { ...spike, scope: undefined, question: 'May the spike stay in Invoices, with no story?' })]);
  ok(keep);
  assert.equal(show('ch-10-spike').filed.decision, Q(140));
});

const YES = ['--approved', Q(200)];
test('R5 a ticket leaves a hold for running work only on the owner\'s own yes to this move, asked while the hold stood', () => {
  const go = refile('ch-04-paused', 'fpay', 'FB-S1');
  const no = (lines, words, args = [...go, ...YES]) => { log([...BASE, ...lines]); refused(args, words); };
  no([], /parked.*needs the owner's yes: no --approved was given.*--class refile-ticket --scope feature:fpay --ticket ch-04-paused/, go);
  no([], /needs the owner's yes: .*is no question in the log/);
  no(asked(200, { class: 'one-way-door' }), /doesn't ask to re-file ch-04-paused \(it was asked in class one-way-door/);
  no(asked(200, { ticket: 'ch-05-paused' }), /doesn't ask to re-file ch-04-paused .*about ch-05-paused/);
  no(asked(200, { question: 'May the points ticket move to Invoices?' }), /doesn't tell the owner it moves to fpay/);
  // the destination is the question's scope, never a word of its text
  no([ticket('ch-18-words', 'fheld', ['FH-S1']), ...asked(200, { scope: 'feature:finv', question: 'May the ticket One page checkout shows points move from Loyalty points to Invoices?' })], /asks for a move to finv, not to fpay/);
  no(asked(200, { scope: undefined }), /no feature it names with --scope, not to fpay/);
  no(asked(200, {}, null), /is open, not answered by the owner/);
  no(asked(200, {}, 'No'), /only their own Yes/);
  no(asked(200, { recommendation: 'No' }, 'No'), /only their own Yes/);
  // asked before the hold that stands now
  no([...asked(200), held(300, 'park', 'run'), held(310, 'park', 'park')], /was asked before the hold over ch-04-paused as it stands now/);
  // the supervisor's reading of the owner's words is not the owner's own yes
  const said = asked(200, { choices: [{ label: 'Yes' }, { label: 'No' }] }, null), at = iso(201);
  no([...said, set(201, 'owner', { type: 'question', id: Q(200), answer: 'go on then', choice: null }),
    set(202, 'supervisor', { type: 'question', id: Q(200), reading: { choice: 'Yes', cite: 'go on then', class: 'refile-ticket', of: at, act: idAt('a', 202, 'supervisor') } })], /only their own Yes/);
  // the hold over the ticket, not any hold: it ran until its feature's other goal was held, or met, or until it came under this feature
  const half = [feature('fhalf', 'Half held', [G.park, G.slow], ['FX-S1']), ticket('ch-41-half', 'fhalf', ['FX-S1']), ticket('ch-42-half', 'fhalf', ['FX-S1'])];
  const moves = (id, words) => [refile(id, 'fpay', 'FB-S1', ...YES), words ?? new RegExp(`was asked before the hold over ${id} as it stands now`)];
  for (const stops of [held(300, 'slow', 'park'), set(300, 'owner', { type: 'goal', id: G.slow, status: 'met' })]) {
    const [args, words] = moves('ch-41-half');
    no([...half, ...asked(200, { ticket: 'ch-41-half' }), stops], words, args);
  }
  const [args, words] = moves('ch-02-mate');
  no([...asked(200, { ticket: 'ch-02-mate' }), set(300, 'supervisor', { type: 'ticket', id: 'ch-02-mate', feature: 'fheld', serves: ['FH-S1'] })], words, args);
  // a goal let go is a hold too
  no([ticket('ch-43-gone', 'fover', ['FO-S1']), ticket('ch-44-gone', 'fover', ['FO-S1'])], /let go.*needs the owner's yes/, refile('ch-43-gone', 'fpay', 'FB-S1'));
  // the owner's latest word decides: turned down after the yes, or asked again and not answered yet
  no([...asked(200), ...asked(220, {}, 'No')], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "No"\\. Their answer stands`));
  no([...asked(200), ...asked(220, {}, 'Not now')], /was answered "Not now"\. Their answer stands/);
  no([...asked(200), ...asked(220, {}, null)], new RegExp(`after ${Q(200)}, ${Q(220)} asks the owner again\\. ${Q(220)} asks the owner for it already: wait for their answer, or withdraw it, then run this again`));
  for (const scope of [undefined, 'fpay', 'feature: fpay', 'feature:One page checkout', 'ticket:ch-04-paused', 'feature:finv', 'feature:fheld']) no([...asked(200), ...asked(220, { scope }, 'No')], /was answered "No"\. Their answer stands/);
  for (const scope of ['feature:fheld', 'feature:fcheckout']) no([...asked(200), ...asked(220, { scope, question: 'May the points ticket move?' }, 'No')], /was answered "No"\. Their answer stands/);
  // at the same instant: a no beside the yes still stops it, whichever was asked first, and a yes asked as the hold began is too early
  for (const n of [199, 202]) no([...asked(200, {}, null), ...asked(n, {}, null), set(210, 'owner', { type: 'question', id: Q(200), answer: 'Yes' }), set(210, 'owner', { type: 'question', id: Q(n), answer: 'No' })], new RegExp(`after ${Q(200)}, ${Q(n)} was answered "No"\\. Their answer stands`));
  no([held(190, 'park', 'run'), held(200, 'park', 'park'), ...asked(200)], /was asked before the hold over ch-04-paused as it stands now/);
  // a later yes to keep it where it is, or to take it somewhere else, ends the yes to this move; so does one that doesn't say where
  const stay = { scope: 'feature:fheld', question: 'Should the points ticket stay in Loyalty points?' };
  no([...asked(200), ...asked(220, stay)], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "Yes"\\. Their answer stands, unless`));
  no([...asked(200), ...asked(220, stay)], new RegExp(`no --approved was given\\. ${Q(220)} was answered "Yes"\\. Their answer stands`), go);
  no([...asked(200), ...asked(220, { scope: 'feature:finv', question: 'May the points ticket move to Invoices?' })], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "Yes"\\. Ask: ask .* --new-because "the earlier question was asked as a move to another feature"`));
  no([...asked(200), ...asked(220, { scope: undefined, question: 'May the points ticket stay?' })], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "Yes"\\. Ask: ask `));
  // and a yes to this move given after that one counts again
  log([...BASE, ...asked(200, stay), ...asked(220)]);
  ok([...go, '--approved', Q(220)]);
  // so do words of their own about another move, yes or not, and a question about one that they have yet to answer
  const invoices = { scope: 'feature:finv', question: 'May the points ticket move to Invoices?' };
  for (const said of ['Yes, to Invoices, not the checkout', 'Yes, move it there']) no([...asked(200), ...asked(220, invoices, said)], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "${said}"\\. Ask: ask .* --new-because "the earlier question was asked as a move to another feature"`));
  no([...asked(200), ...asked(220, invoices, 'Not now')], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "Not now"\\. Their answer stands, unless it was about another move`));
  no([...asked(200), ...asked(220, invoices, null)], new RegExp(`after ${Q(200)}, ${Q(220)} asks the owner again\\. ${Q(220)} asks for a move to finv, not to fpay: wait for their answer, or withdraw it, then run this again`));
  // a no with more said is no plain no, typed or picked, and neither are words the supervisor read as a no
  const stands = new RegExp(`after ${Q(200)}, ${Q(220)} was answered "(No — )?leave it parked where it is"\\. Their answer stands`), choices = [{ label: 'Yes' }, { label: 'No' }];
  no([...asked(200), ...asked(220, invoices, 'No — leave it parked where it is')], stands);
  no([...asked(200), ...asked(220, { ...invoices, choices }, null), set(221, 'owner', { type: 'question', id: Q(220), answer: 'No — leave it parked where it is', choice: 'No' })], stands);
  no([...asked(200), ...asked(220, { ...invoices, choices }, null), set(221, 'owner', { type: 'question', id: Q(220), answer: 'leave it parked where it is', choice: null }),
    set(222, 'supervisor', { type: 'question', id: Q(220), reading: { choice: 'No', cite: 'leave it parked where it is', class: 'refile-ticket', of: iso(221), act: idAt('a', 222, 'supervisor') } })], stands);
  // a yes under this move's scope whose words don't tell of it is no yes to this move again
  for (const question of ['Should the points ticket stay in Loyalty points?', 'May the points ticket move to Invoices?']) no([...asked(200), ...asked(220, { question })], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "Yes"\\. Ask: ask .* --new-because "the earlier question did not say where the ticket goes"`));
  // and a no to a question that names this feature too, though its scope is another
  no([...asked(200), ...asked(220, { ...invoices, question: 'May the points ticket move to Invoices, not to One page checkout?' }, 'No')], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "No"\\. Their answer stands`));
  // a no to another feature is none to this one
  log([...BASE, ...asked(200), ...asked(220, { scope: 'feature:finv', question: 'May the points ticket move to Invoices?' }, 'No')]);
  ok([...go, ...YES]);
  no([...asked(200), ...asked(220, { recommendation: 'Keep it where it is' }, 'Keep it where it is')], /was answered "Keep it where it is"\. Their answer stands/);
  // and words that only start with yes, or that the supervisor read as one, are no plain yes
  for (const said of ['Yes, but not before March', 'Yes I saw this. No, leave it parked']) no([...asked(200), ...asked(220, {}, said)], new RegExp(`after ${Q(200)}, ${Q(220)} was answered "${said}"\\. Ask: ask `));
  no([...asked(200), ...asked(220, { choices: [{ label: 'Yes' }, { label: 'No' }] }, null), set(221, 'owner', { type: 'question', id: Q(220), answer: 'leave it a while', choice: null }),
    set(222, 'supervisor', { type: 'question', id: Q(220), reading: { choice: 'Yes', cite: 'leave it a while', class: 'refile-ticket', of: iso(221), act: idAt('a', 222, 'supervisor') } })], /was answered "leave it a while"\. Ask: ask /);
  // a drain counts as a hold, and chores is no way round it
  log(BASE);
  refused(refile('ch-06-drained', 'fpay', 'FB-S1'), /draining.*needs the owner's yes/);
  log([...BASE, ticket('ch-14-spike', 'fheld', [], { kind: 'spike', notes: 'to learn' })]);
  refused(refile('ch-14-spike', 'chores'), /parked.*needs the owner's yes/);
  // the goals of its feature changed after the yes: it may have run until then
  no([feature('fturn', 'Turned over', [G.run], ['FT-S1']), ticket('ch-49-turn', 'fturn', ['FT-S1']), ticket('ch-50-turn', 'fturn', ['FT-S1']), ...asked(200, { ticket: 'ch-49-turn' }), set(300, 'supervisor', { type: 'feature', id: 'fturn', goals: [G.park] })], moves('ch-49-turn')[1], moves('ch-49-turn')[0]);
  // a feature with no goal stops with the fleet, so a yes from before the fleet's park is from before its hold
  log([...BASE, feature('fnone', 'No goal', [], ['FN-S1']), ticket('ch-51-none', 'fnone', [], { kind: 'spike', notes: 'to learn' }), ...asked(200, { ticket: 'ch-51-none', scope: 'feature:chores', question: 'May the spike move to Upkeep?' })]);
  ok(['fleet', 'park', '--reason', 'a pause']);
  refused(refile('ch-51-none', 'chores', null, ...YES), /was asked before the hold over ch-51-none as it stands now/);
  // the command it prints is taken as it is, whatever the titles, and after a yes that no longer does
  const askAsPrinted = (args) => ok([...run(args).err.match(/Ask: (ask .*), then ticket refile/)[1].matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2])).out.trim();
  const long = (w) => `${w} ${'and everything that goes with it '.repeat(6)}"now" for \`all\` of $them`;
  log([...BASE, feature('flong', long('Receipts'), [G.run], ['FL-S1']), ticket('ch-52-long', 'fheld', ['FH-S1'], { title: long('Print the points') })]);
  const toLong = refile('ch-52-long', 'flong', 'FL-S1'), q = askAsPrinted(toLong);
  fs.appendFileSync(fileOf('owner'), line({ op: 'set', channel: 'cli', type: 'question', id: q, answer: 'Yes', at: new Date(Date.now() + 1000).toISOString(), by: 'owner' }));
  ok([...toLong, '--approved', q]);
  log(BASE);
  const first = askAsPrinted(go), later = (ms) => ({ op: 'set', channel: 'cli', at: new Date(Date.now() + ms).toISOString(), by: 'owner' });
  fs.appendFileSync(fileOf('owner'), [{ ...later(200), type: 'question', id: first, answer: 'Yes' }, { ...later(300), type: 'goal', id: G.park, hold: { mode: 'run', reason: 'on' } }, { ...later(400), type: 'goal', id: G.park, hold: { mode: 'park', reason: 'later' } }].map(line).join(''));
  const again = askAsPrinted([...go, '--approved', first]);
  assert.match(all().find((l) => l.id === again && l.op === 'new').new_because, /the hold over this ticket changed after your earlier yes/);
  // a no they took back: the yes came later, though it was asked first. The note on a yes is printed
  log([...BASE, ...asked(200, {}, null), ...asked(210, {}, 'No'), set(220, 'owner', { type: 'question', id: Q(200), answer: 'Yes — after lunch' })]);
  assert.match(ok([...go, ...YES]).out, /the owner's answer to q-\S+: "Yes — after lunch"/);
  // the owner's yes to this move takes it, once
  log([...BASE, ...asked(200)]);
  ok([...go, ...YES]);
  assert.equal(show('ch-04-paused').feature, 'fpay');
  assert.equal(acts()[0].approved_by, Q(200));
  ok(refile('ch-04-paused', 'fheld', 'FH-S1'));
  refused([...go, ...YES], /already approved a-/);
});

test('R14 a refusal for want of the yes says what to do next: ask, ask again and why, wait, cite it, or leave it', () => {
  const go = refile('ch-04-paused', 'fpay', 'FB-S1'), next = (lines, args = go) => { log([...BASE, ...lines]); const r = run(args); assert.notEqual(r.status, 0); return r.err; };
  assert.match(next(asked(200, {}, null)), new RegExp(`no --approved was given\\. ${Q(200)} asks the owner for it already: wait for their answer`));
  assert.match(next(asked(200)), new RegExp(`no --approved was given\\. ${Q(200)} is the owner's yes to it: give --approved ${Q(200)}`));
  assert.match(next([...asked(200), held(300, 'park', 'run'), held(310, 'park', 'park')]), /no --approved was given\. Ask: ask .* --new-because "the hold over this ticket changed after your earlier yes"/);
  // the same yes, and a no given at the same instant to a question asked before it: the no is their word
  const both = (n, answer) => set(320, 'owner', { type: 'question', id: Q(n), answer });
  assert.match(next([...asked(190, {}, null), ...asked(200, {}, null), held(300, 'park', 'run'), held(310, 'park', 'park'), both(190, 'No'), both(200, 'Yes')]), new RegExp(`${Q(190)} was answered "No"\\. Their answer stands`));
  for (const said of ['No', 'Not now', 'Keep it where it is']) assert.match(next(asked(200, {}, said)), new RegExp(`no --approved was given\\. ${Q(200)} was answered "${said}"\\. Their answer stands`), said);
  const pick = (answer) => [...asked(200, { choices: [{ label: 'Yes' }, { label: 'Keep it parked' }] }, null), set(201, 'owner', { type: 'question', id: Q(200), answer, choice: answer })];
  assert.match(next(pick('Keep it parked')), /Their answer stands/);
  // a yes in hand is used before the owner is asked again
  const spare = (o, answer) => next([...asked(200), ...asked(220, o, answer)]);
  assert.match(spare({ recommendation: 'No' }, null), new RegExp(`${Q(220)} recommends "No".*: withdraw it, then run this again`));
  assert.match(spare({}, 'Yes'), new RegExp(`${Q(220)} is the owner's yes to it: give --approved ${Q(220)}`));
  assert.match(spare({ scope: 'feature:finv', question: 'May the points ticket move to Invoices?' }, 'No'), new RegExp(`${Q(200)} is the owner's yes to it: give --approved ${Q(200)}`));
  // asked and answered about another feature: the command it prints says that this is another question, and is taken
  const title = 'Show the customer their loyalty points balance on the receipt page', other = { title };
  log([...BASE, ticket('ch-53-other', 'fheld', ['FH-S1'], other)]);
  const printed = (args) => [...run(args).err.match(/Ask: (ask .*), then ticket refile/)[1].matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
  const first = ok(printed(refile('ch-53-other', 'finv', 'FA-S1'))).out.trim();
  fs.appendFileSync(fileOf('owner'), line({ op: 'set', channel: 'cli', type: 'question', id: first, answer: 'No', at: new Date(Date.now() + 200).toISOString(), by: 'owner' }));
  const second = ok(printed(refile('ch-53-other', 'fpay', 'FB-S1'))).out.trim();
  assert.match(all().find((l) => l.id === second && l.op === 'new').new_because, /about moving this ticket somewhere else/);
  // scope and words that differ: a no is taken as one to this move, and a yes as one to neither
  assert.match(next(asked(200, { scope: 'feature:finv' }, 'No')), /was answered "No"\. Their answer stands, unless it was about another move: then ask about this one yourself/);
  assert.match(next(asked(200, { scope: 'feature:finv' })), /Ask: ask .* --new-because "the earlier question was asked as a move to another feature"/);
  // a question whose answer can't count is not waited for
  for (const [lines, why] of [
    [[...asked(200, {}, null), held(300, 'park', 'run'), held(310, 'park', 'park')], 'was asked before the hold'],
    [asked(200, { recommendation: 'No' }, null), 'recommends "No"'],
    [asked(200, { question: 'May the points ticket move?' }, null), "doesn't tell the owner it moves to fpay"],
  ]) assert.match(next(lines), new RegExp(`no --approved was given\\. ${Q(200)} ${why}.*: withdraw it, then run this again`), why);
  // a question still open is named before another is asked, and a no to this move is never asked past
  assert.match(next([...asked(200, {}, null), ...asked(220, {}, 'Yes, but not before March')]), new RegExp(`${Q(200)} asks the owner for it already`));
  assert.match(next([...asked(200, {}, 'No'), ...asked(220, {}, null), held(300, 'park', 'run'), held(310, 'park', 'park')]), new RegExp(`${Q(220)} was asked before the hold.*: withdraw it, then run this again`));
  assert.match(next([...asked(200, {}, 'No'), ...asked(220, {}, null), set(230, 'supervisor', { type: 'question', id: Q(220), status: 'withdrawn' })]), /was answered "No"\. Their answer stands/);
  assert.match(next(asked(200, { recommendation: 'No' }), [...go, ...YES]), /only their own Yes.*Ask: ask .* --new-because "your earlier answer was not a plain yes to this move"/);
});

test('R15 a drain lets started work go on, so a move there out of a park or a goal let go needs the owner\'s yes too', () => {
  const ran = (id) => [[150, 'plan', 'build'], [151, 'build', 'parked']].map(([min, from, to]) => [min, id, { type: 'phase', id: idAt('h', min, id), ticket: id, from, to }]);
  const go = refile('ch-04-paused', 'fdrain', 'FD-S1'), old = { scope: 'feature:fdrain', question: 'May the points ticket move to Old exports?' };
  log([...BASE, ticket('ch-43-gone', 'fover', ['FO-S1']), ticket('ch-44-gone', 'fover', ['FO-S1']), ...ran('ch-04-paused'), ...ran('ch-43-gone')]);
  refused(go, /fheld's work is parked and fdrain's is draining, so this move needs the owner's yes: no --approved was given.*That would let it go on\. *".*whose work is draining/);
  refused(refile('ch-43-gone', 'fdrain', 'FD-S1'), /fover's work is let go and fdrain's is draining, so this move needs the owner's yes/);
  // where it was, nothing starts for it, a session that ran before included
  for (const [id, words] of [['ch-04-paused', /its goal is parked: nothing starts for it/], ['ch-43-gone', /its goal is let go/]]) refused(['worker', id, '--resume'], words);
  log([...BASE, ...ran('ch-04-paused'), ...asked(200)]);
  refused([...go, ...YES], /asks for a move to fpay, not to fdrain/);
  log([...BASE, ...ran('ch-04-paused'), ...asked(200, old)]);
  assert.match(ok([...go, ...YES]).out, /its work: parked -> draining/);
  // and on into running work it is another move, with a yes of its own
  refused(refile('ch-04-paused', 'fpay', 'FB-S1', ...YES), /draining.*needs the owner's yes/);
});

test('R16 an owner\'s hold is left only with their yes, into another hold too; a drain the supervisor set is theirs to leave', () => {
  const need = (args, words) => refused(args, words);
  log([...BASE, ticket('ch-43-gone', 'fover', ['FO-S1']), ticket('ch-44-gone', 'fover', ['FO-S1'])]);
  need(refile('ch-06-drained', 'fheld', 'FH-S1'), /fdrain's work is draining and fheld's is parked, so this move needs the owner's yes: no --approved was given.*It would wait there under that feature's hold\..*whose work is parked: it starts once that hold ends/);
  need(refile('ch-43-gone', 'fheld', 'FH-S1'), /fover's work is let go and fheld's is parked, so this move needs the owner's yes/);
  // the fleet parked by the supervisor, who can lift that alone: no way out of the owner's park
  ok(['fleet', 'park', '--reason', 'a pause']);
  need(refile('ch-04-paused', 'fpay', 'FB-S1'), /fheld's work is parked and fpay's is parked, so this move needs the owner's yes/);
  // nor does parking and unparking the fleet make the owner's drain the supervisor's
  ok(['fleet', 'unpark']);
  need(refile('ch-06-drained', 'fpay', 'FB-S1'), /fdrain's work is draining and fpay's is running, so this move needs the owner's yes/);
  // with their yes it goes from hold to hold
  log([...BASE, ...asked(200, { ticket: 'ch-06-drained', scope: 'feature:fheld', question: 'May the exports ticket move to Loyalty points?' })]);
  ok(refile('ch-06-drained', 'fheld', 'FH-S1', ...YES));
  // the supervisor's own drain, by goal or by fleet
  const mine = held(150, 'slow', 'drain', 'supervisor'), half = [feature('fhalf', 'Half held', [G.park, G.slow], ['FX-S1']), ticket('ch-41-half', 'fhalf', ['FX-S1']), ticket('ch-42-half', 'fhalf', ['FX-S1'])];
  log([...BASE, mine, ...half, ...asked(200, { ticket: 'ch-02-mate' })]);
  need(refile('ch-02-mate', 'fpay', 'FB-S1', ...YES), /needs no yes of the owner's, so it takes no --approved/);
  ok(refile('ch-02-mate', 'fpay', 'FB-S1'));
  // but not where the owner holds a goal of the feature as well, nor once they set it too
  need(refile('ch-41-half', 'fpay', 'FB-S1'), /fhalf's work is draining and fpay's is running, so this move needs the owner's yes/);
  log([...BASE, mine, held(160, 'slow', 'drain')]);
  need(refile('ch-02-mate', 'fpay', 'FB-S1'), /needs the owner's yes/);
  log([...BASE, feature('fnone', 'No goal', [], ['FN-S1']), ticket('ch-51-none', 'fnone', [], { kind: 'spike', notes: 'to learn' })]);
  ok(['fleet', 'drain', '--reason', 'a pause']);
  ok(refile('ch-02-mate', 'fpay', 'FB-S1'));
  // a feature with no goal follows the fleet, and a goal the owner parked by itself is no part of that
  ok(refile('ch-51-none', 'chores'));
  // a drain of the supervisor's, and the owner then lets the goal go; a park, whoever set it
  log([...BASE, mine, set(160, 'owner', { type: 'goal', id: G.slow, status: 'abandoned' })]);
  need(refile('ch-02-mate', 'fpay', 'FB-S1'), /finv's work is let go and fpay's is running, so this move needs the owner's yes/);
  log(BASE);
  ok(['fleet', 'park', '--reason', 'a pause']);
  need(refile('ch-02-mate', 'fpay', 'FB-S1'), /finv's work is parked and fpay's is parked, so this move needs the owner's yes/);
  // the owner drained the fleet, and the supervisor only marked that a move
  const fleet = (k) => set(150, 'owner', { type: 'goal', id: G[k], hold: { mode: 'drain', reason: 'later', fleet: 'f-20270101-000000000', host: 'h', prior: { mode: 'run' } } });
  log([...BASE, fleet('slow'), fleet('run')]);
  ok(['fleet', 'drain', '--move', '--reason', 'to another machine']);
  need(refile('ch-02-mate', 'fpay', 'FB-S1'), /finv's work is draining and fpay's is draining, so this move needs the owner's yes/);
  // the owner drained the fleet: a feature with no goal is under that too
  const none = [feature('fnone', 'No goal', [], ['FN-S1']), ticket('ch-51-none', 'fnone', [], { kind: 'spike', notes: 'to learn' })];
  log([...BASE, ...none]);
  ok(['fleet', 'drain', '--reason', 'later', '--owner'], {});
  need(refile('ch-51-none', 'chores'), /fnone's work is draining and chores's is running, so this move needs the owner's yes/);
  // and once the owner's park over the supervisor's drain is undone, the drain is the supervisor's again
  log([...BASE, mine]);
  ok(['fleet', 'park', '--reason', 'later', '--owner'], {});
  ok(['fleet', 'unpark', '--owner'], {});
  ok(refile('ch-02-mate', 'fpay', 'FB-S1'));
  // a goal held in the line that made it: the fleet parked and unparked doesn't make that the supervisor's
  log([...BASE, goal('born', 6, 'Held from the start', 7, { hold: { mode: 'drain', reason: 'later' } }), feature('fborn', 'Born held', [G.born], ['FN-S1']), ticket('ch-61-born', 'fborn', ['FN-S1']), ticket('ch-62-born', 'fborn', ['FN-S1'])]);
  ok(['fleet', 'park', '--reason', 'a pause']);
  ok(['fleet', 'unpark']);
  need(refile('ch-61-born', 'fpay', 'FB-S1'), /fborn's work is draining and fpay's is running, so this move needs the owner's yes/);
});

test('R7 a ticket with a worker in flight is not moved under a hold', () => {
  log([...BASE, [150, 'ch-02-mate', { type: 'phase', id: idAt('h', 150, 'ch-02-mate'), ticket: 'ch-02-mate', from: 'plan', to: 'build' }]]);
  refused(refile('ch-02-mate', 'fheld', 'FH-S1'), /has a worker in flight and fheld's work is parked/);
  ok(refile('ch-02-mate', 'fpay', 'FB-S1'));
  // ended, it is in flight no more
  log([...BASE, [150, 'ch-02-mate', { type: 'phase', id: idAt('h', 150, 'ch-02-mate'), ticket: 'ch-02-mate', from: 'build', to: 'parked' }]]);
  ok(refile('ch-02-mate', 'fheld', 'FH-S1'));
});

test('R10 --keep says it fits and carries the decision over; a move ends it; ticket add keeps its decision and why', () => {
  const add = (id, more, ...args) => ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'finv', component: 'ch', kind: 'spike', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['it is known'], notes: 'to learn', ...more }), ...args];
  const about = (n, id, o = {}) => asked(n, { ticket: id, scope: 'feature:finv', question: 'May the spike stay in Invoices, with no story?', ...o }), q = (n) => ['--decision', Q(n)];
  log([...BASE, ...[20, 21, 22, 23, 25].flatMap((n) => about(40 + 2 * n, `ch-${n}-new`))]);
  refused(add('ch-20-new', {}, '--decision', 'q-20200101-000000000-supervisor', '--why', 'asked'), /no such decision or question/);
  refused(add('ch-20-new', { filed: { feature: 'finv', why: 'x', at: 'y' } }), /filed is written by its own command/);
  assert.match(ok(add('ch-20-new', {})).err, /ch-20-new serves no story of finv, and nothing says who decided that: the supervisor says so \(ticket refile ch-20-new --keep --why "<why>" --decision <d-…\|q-…>\)/);
  assert.equal(show('ch-20-new').filed, undefined);
  // what it says to run works, on a ticket a planner added too; and a decision is looked up with no --why as well
  const planner = { DEVTEAM_ROLE: 'planner', DEVTEAM_TICKET: 'plan-finv' }, before = all().length, of = (id) => 40 + 2 * Number(id.slice(3, 5));
  ok(add('ch-23-new', {}), planner);
  assert.equal(all().length, before + 1, 'a planner\'s line is one of the lines counted');
  for (const id of ['ch-20-new', 'ch-23-new']) { ok(['ticket', 'refile', id, '--keep', '--why', 'the owner asked', ...q(of(id))]); assert.equal(show(id).filed.decision, Q(of(id))); }
  refused(add('ch-24-new', {}, '--decision', 'q-20200101-000000000-supervisor'), /no such decision or question/, planner);
  // a decision with no --why isn't kept, and the warning says that, with the command that keeps it
  assert.match(ok(add('ch-25-new', {}, ...q(90))).err, new RegExp(`ch-25-new serves no story of finv, and ${Q(90)} is not kept as what decided that, with no --why beside it: .*--keep --why "<why>" --decision ${Q(90)}\\)`));
  for (const [id, role] of [['ch-21-new', SUP], ['ch-22-new', planner]]) {
    refused(add(id, {}, ...q(80), '--why', 'the owner asked'), new RegExp(`doesn't ask where ${id} belongs \\(it was asked in class refile-ticket, about ch-20-new\\)`), role);
    const r = ok(add(id, {}, ...q(of(id)), '--why', 'the owner asked'), role);
    assert.doesNotMatch(r.err, /serves no story/);
    assert.deepEqual({ ...show(id).filed, at: null }, { feature: 'finv', why: 'the owner asked', at: null, decision: Q(of(id)) });
  }
  ok(['ticket', 'refile', 'ch-21-new', '--keep', '--why', 'it is about invoices']);
  assert.deepEqual({ ...show('ch-21-new').filed, at: null }, { feature: 'finv', why: 'it is about invoices', at: null, keep: true, decision: Q(82) });
  assert.equal(acts().length, 3);
  refused(['ticket', 'refile', 'ch-21-new', '--keep', '--feature', 'fpay', '--why', 'x'], /usage: ticket refile/);
  ok(refile('ch-21-new', 'fpay', 'FB-S1'));
  assert.deepEqual([show('ch-21-new').filed.keep, show('ch-21-new').filed.feature], [undefined, 'fpay']);
  // filed speaks of one feature: in another it is void, so its decision isn't carried; a new --decision takes the old one's place
  const filed = { feature: 'finv', why: 'old', at: iso(50), decision: Q(60) };
  log([...BASE, ...about(60, 'ch-48-has'), ...about(70, 'ch-48-has'),
    ticket('ch-47-void', 'fpay', ['FB-S1'], { filed }), ticket('ch-48-has', 'finv', ['FA-S1'], { filed })]);
  ok(['ticket', 'refile', 'ch-47-void', '--keep', '--why', 'it fits']);
  assert.equal(show('ch-47-void').filed.decision, undefined, 'a decision about another feature is not carried over');
  ok(['ticket', 'refile', 'ch-48-has', '--keep', '--why', 'it fits', '--decision', Q(70)]);
  assert.equal(show('ch-48-has').filed.decision, Q(70), 'the new decision takes the old one\'s place');
  // a no to taking it away is none to keeping it, though that question names the feature it is in, as the printed one does
  log([...BASE, ...about(60, 'ch-48-has'), ...asked(80, { ticket: 'ch-48-has', question: 'May the spike move to One page checkout? It is in Invoices.' }, 'No'), ticket('ch-48-has', 'finv', ['FA-S1'])]);
  ok(['ticket', 'refile', 'ch-48-has', '--keep', '--why', 'it fits', '--decision', Q(60)]);
  // but only a plain no to a question that says where it would go: not other words, an open question, or a no to staying under a wrong --scope
  const away = { ticket: 'ch-48-has', question: 'May the spike move to One page checkout? It is in Invoices.' };
  for (const [later, words] of [
    [asked(80, away, 'Yes, move it there'), 'was answered "Yes, move it there"'],
    [asked(80, { ...away, recommendation: 'Move it' }, 'Move it'), 'was answered "Move it"'],
    [asked(80, away, null), 'asks the owner again'],
    // nor when it doesn't say where the ticket is
    [asked(80, { ...away, question: 'May the spike move to One page checkout?' }, 'Yes, move it there'), 'was answered "Yes, move it there"'],
    [asked(80, { ...away, question: 'May the spike move to One page checkout?' }, null), 'asks the owner again'],
    [asked(80, { ...away, question: 'Should the spike stay in Invoices?' }, 'No'), 'was answered "No"'],
  ]) {
    log([...BASE, ...about(60, 'ch-48-has'), ...later, ticket('ch-48-has', 'finv', ['FA-S1'])]);
    refused(['ticket', 'refile', 'ch-48-has', '--keep', '--why', 'it fits', '--decision', Q(60)], new RegExp(`after it, ${Q(80)} ${words}, so it no longer decides where ch-48-has belongs`));
  }
  // a planner's --decision is for a filing: an incident's fix stays the supervisor's
  const d = idAt('d', 65, 'supervisor');
  log([...BASE, ...asked(60, { class: 'incident-fix', scope: undefined, ticket: undefined, question: 'May the outage be fixed?' }), [65, 'supervisor', { type: 'decision', id: d, class: 'incident-fix', what: 'fix the incident', refs: ['ch-40-fix'], reversible: true, authority: 'answer', approved_by: Q(60) }]]);
  refused(add('ch-40-fix', { kind: 'fix' }, '--decision', d, '--why', 'asked'), /is a fix, so there is no filing to decide, and anything else it decides is the supervisor's/, { DEVTEAM_ROLE: 'planner', DEVTEAM_TICKET: 'plan-finv' });
});
