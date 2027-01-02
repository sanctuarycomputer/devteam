// ticket refile (kit-2064): the one command that moves a ticket to another feature, or says it fits where it is.
// What it writes and what every reader then sees; its refusals are in ticket-refile.refusals.test.mjs.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { json, line } from './lib/kit.mjs';
import { BASE, F, G, Q, SUP, all, asked, fileOf, held, idAt, iso, log, ok, refile, refused, run, set, show, ticket } from './lib/ticket-refile.mjs';

after(() => F.done());

test('R1 a re-file is one ticket line and one reversible act; the id, dependencies, touches, hold and earlier lines stay', () => {
  log(BASE);
  const before = show('ch-01-move'), lines = all();
  const r = ok(refile('ch-01-move', 'fpay', 'FB-S1,FB-S2'));
  const now = all(), added = now.filter((l) => !lines.some((x) => JSON.stringify(x) === JSON.stringify(l)));
  assert.equal(now.length, lines.length + 2, 'two lines, and every earlier one as it was');
  const [t, a] = [added.find((l) => l.type === 'ticket'), added.find((l) => l.type === 'act')];
  assert.deepEqual({ op: t.op, id: t.id, by: t.by, feature: t.feature, serves: t.serves, filed: { ...t.filed, at: null } }, { op: 'set', id: 'ch-01-move', by: 'supervisor', feature: 'fpay', serves: ['FB-S1', 'FB-S2'], filed: { feature: 'fpay', why: 'it is about the checkout page', at: null } });
  assert.deepEqual({ class: a.class, reversible: a.reversible, refs: a.refs }, { class: 'refile-ticket', reversible: true, refs: ['ch-01-move', 'finv', 'fpay'] });
  assert.ok(Math.abs(Date.parse(t.filed.at) - Date.parse(t.at)) < 60000, 'filed.at is when it was written');
  const after_ = show('ch-01-move');
  for (const k of ['id', 'title', 'kind', 'depends_on', 'touches', 'done_when', 'held', 'held_for', 'created_at', 'created_by']) assert.deepEqual(after_[k], before[k], k);
  // its goals, priority and pause are the new feature's, and the output says what changed
  assert.match(r.out, /re-filed ch-01-move: finv -> fpay/);
  assert.match(r.out, /serves: FA-S1 -> FB-S1, FB-S2/);
  assert.match(r.out, new RegExp(`goals: ${G.slow} \\(priority 3\\) -> ${G.run} \\(priority 1\\)`));
  assert.match(r.out, /its work: running -> running; its own hold stays/);
  const check = run(['log-check']);
  assert.equal(check.status, 0, `log-check: ${check.err}${check.out}`);
});

test('R2 ready, waits and goal show read the new feature\'s goal, priority and hold', () => {
  const inFlight = [150, 'ch-06-drained', { type: 'phase', id: idAt('h', 150, 'ch-06-drained'), ticket: 'ch-06-drained', from: 'plan', to: 'build' }];
  log([...BASE, inFlight, ...asked(200, { ticket: 'ch-06-drained' })]);
  const ready = () => json(ok(['ready', '--json']).out);
  const priority = () => ready().ready.find((r) => r.id === 'ch-02-mate')?.priority;
  assert.equal(priority(), 3);
  ok(refile('ch-02-mate', 'fpay', 'FB-S1'));
  assert.equal(priority(), 1, 'ready gives the new goal\'s priority');
  assert.match(ok(['waits', 'ch-02-mate']).out, /^ch-02-mate {2}none$/m);
  ok(refile('ch-02-mate', 'fheld', 'FH-S1'));
  assert.deepEqual(ready().waiting.find((r) => r.id === 'ch-02-mate'), { id: 'ch-02-mate', why: 'goal parked' });
  assert.match(ok(['waits', 'ch-02-mate']).out, new RegExp(`real hold goal:${G.park} .*its goal is on park`));
  const running = () => json(ok(['goal', 'show', G.drain]).out).hold_view.running;
  assert.deepEqual(running(), ['ch-06-drained']);
  ok(refile('ch-06-drained', 'fpay', 'FB-S1', '--approved', Q(200)));
  assert.deepEqual(running(), [], 'goal show no longer counts it under the old goal');
});

test('R6 a feature with several goals is on hold only when every goal is; a move into one from running work needs no yes', () => {
  log([...BASE, ticket('ch-15-both', 'fboth', ['FM-S1']), ticket('ch-16-both', 'fboth', ['FM-S1']), ...asked(200, { scope: 'feature:fdrain', question: 'May the points ticket move to Old exports?' })]);
  ok(refile('ch-15-both', 'fpay', 'FB-S1')); // one goal parked, one running: it runs
  ok(refile('ch-04-paused', 'fdrain', 'FD-S1', '--approved', Q(200))); // a drain lets started work go on: R15
  refused(refile('ch-05-paused', 'fboth', 'FM-S1'), /the last ticket serving FH-S1/);
  ok(refile('ch-02-mate', 'fheld', 'FH-S1'));
  refused(refile('ch-05-paused', 'fboth', 'FM-S1'), /fheld's work is parked and fboth's is running, so this move needs the owner's yes/); // its running goal would start it
});

test('R8 ticket set takes no feature, filed or judged, from the supervisor or a planner', () => {
  log([...BASE, ticket('ch-17-plan', 'finv', ['FA-S1'], {}, 20, 'plan-finv')]);
  for (const role of [SUP, { DEVTEAM_ROLE: 'planner', DEVTEAM_TICKET: 'plan-finv' }]) {
    refused(['ticket', 'set', 'ch-17-plan', '--json', '{"feature":"fpay"}'], /a ticket's feature changes by its own command: ticket refile ch-17-plan/, role);
    refused(['ticket', 'set', 'ch-17-plan', '--json', '{"filed":{"feature":"finv","why":"x","at":"2026-01-01"}}'], /filed is written by its own command: ticket refile ch-17-plan/, role);
    refused(['ticket', 'set', 'ch-17-plan', '--json', '{"judged":null}'], /judged is written by its own command/, role);
  }
});

test('R9 a line of the old feature\'s planner counts when dated before the re-file and not after, whatever file each is in', () => {
  const moved = (by, min) => [min, by, { op: 'set', type: 'ticket', id: 'ch-17-plan', feature: 'fpay', serves: ['FB-S1'], filed: { feature: 'fpay', why: 'it is', at: iso(min) } }];
  const base = [...BASE, ticket('ch-17-plan', 'finv', ['FA-S1'], {}, 20, 'plan-finv')];
  log([...base, moved('supervisor', 200), set(210, 'plan-finv', { type: 'ticket', id: 'ch-17-plan', title: 'after' })]);
  assert.deepEqual([show('ch-17-plan').title, show('ch-17-plan').feature], ['Work 17', 'fpay']);
  assert.match(ok(['log-check']).out, /ignored: plan-finv\.jsonl:\d+ ch-17-plan: plan-finv may only change the feature "finv"/);
  log([...base, moved('supervisor', 200), set(190, 'plan-finv', { type: 'ticket', id: 'ch-17-plan', title: 'before' })]);
  assert.deepEqual([show('ch-17-plan').title, show('ch-17-plan').feature], ['before', 'fpay']);
});

test('R11 the output tells of the old feature\'s planner only while its branch is open', () => {
  log(BASE);
  assert.doesNotMatch(ok(refile('ch-02-mate', 'fpay', 'FB-S1')).out, /can no longer change/);
  log(BASE);
  F.g(['branch', 'plan/finv'], F.old);
  const wt = path.join(F.base, 'plan');
  F.g(['worktree', 'add', '-q', wt, 'plan/finv'], F.old);
  fs.mkdirSync(path.join(wt, 'docs/devteam/project/log'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'docs/devteam/project/log/plan-finv.jsonl'), line({ type: 'feature', op: 'set', id: 'finv', title: 'Invoices', at: new Date().toISOString(), by: 'plan-finv' }));
  F.g(['add', '-A'], wt); F.g(['commit', '-qm', 'plan finv'], wt); F.g(['worktree', 'remove', '--force', wt], F.old);
  assert.match(ok(refile('ch-02-mate', 'fpay', 'FB-S1')).out, /plan-finv can no longer change ch-02-mate: .*its branch plan\/finv is open/);
  F.g(['branch', '-qD', 'plan/finv'], F.old);
});

test('R12 the last released kit ignores the line and keeps the old feature', () => {
  log(BASE);
  ok(refile('ch-02-mate', 'fpay', 'FB-S1'));
  // that kit's schema is this one without what the command adds
  const f = path.join(F.old, 'docs/devteam/schema/log.schema.json'), was = fs.readFileSync(f, 'utf8'), s = JSON.parse(was);
  delete s.$defs.types.ticket.properties.filed;
  s['x-authority'].set.ticket.supervisor = s['x-authority'].set.ticket.supervisor.filter((k) => !['feature', 'filed'].includes(k));
  fs.writeFileSync(f, JSON.stringify(s));
  try { assert.deepEqual([show('ch-02-mate').feature, show('ch-02-mate').serves], ['finv', ['FA-S1']]); } finally { fs.writeFileSync(f, was); }
  assert.equal(show('ch-02-mate').feature, 'fpay');
});

test('R13 a hold, the owner\'s no, or another use of their yes that lands while it waits for the log is seen: it decides again, and refuses', async () => {
  // a git that, once the command has looked at the log, adds a line, then goes on
  const bin = path.join(F.base, 'bin'), lands = path.join(F.base, 'lands.jsonl'), landed = path.join(F.base, 'landed');
  const real = process.env.PATH.split(':').map((d) => path.join(d, 'git')).find((p) => fs.existsSync(p));
  fs.mkdirSync(bin, { recursive: true });
  for (const [lines, args, late, words, by = 'owner'] of [
    [[[150, 'ch-02-mate', { type: 'phase', id: idAt('h', 150, 'ch-02-mate'), ticket: 'ch-02-mate', from: 'plan', to: 'build' }]], refile('ch-02-mate', 'fpay', 'FB-S1'),
      { type: 'goal', id: G.run, hold: { mode: 'park', reason: 'stop' } }, /has a worker in flight and fpay's work is parked/],
    [asked(200), [...refile('ch-04-paused', 'fpay', 'FB-S1'), '--approved', Q(200)], { type: 'question', id: Q(200), answer: 'No' }, /the owner answered "No".*Their answer stands/],
    [asked(200), [...refile('ch-04-paused', 'fpay', 'FB-S1'), '--approved', Q(200)], { op: 'new', type: 'act', id: idAt('a', 210, 'supervisor'), class: 'refile-ticket', what: 'moved it before', refs: ['ch-04-paused'], reversible: true, approved_by: Q(200) }, /already approved a-/, 'supervisor'],
  ]) {
    log([...BASE, ...lines]);
    fs.rmSync(landed, { force: true });
    fs.writeFileSync(lands, line({ op: 'set', ...(by === 'owner' ? { channel: 'cli' } : {}), ...late, at: new Date().toISOString(), by }));
    fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\ncase "$*" in *refs/heads/plan/*) if [ ! -e '${landed}' ]; then : > '${landed}'; cat '${lands}' >> '${fileOf(by)}'; fi;; esac\nexec '${real}' "$@"\n`, { mode: 0o755 });
    const n = all().length;
    const c = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: F.old, env: { ...F.env(SUP), PATH: `${bin}:${process.env.PATH}` } });
    let err = ''; c.stderr.on('data', (d) => { err += d; });
    const code = await new Promise((r) => c.on('close', r));
    assert.ok(fs.existsSync(landed), `the ${late.type} line landed while it ran`);
    assert.notEqual(code, 0, `${late.type}: it went ahead`);
    assert.match(err, words);
    assert.equal(all().length, n + 1, `only the ${late.type} line was written`);
  }
});

test('R17 an answer the supervisor recorded counts by the owner\'s own words, and from when they wrote them', () => {
  const go = refile('ch-04-paused', 'fpay', 'FB-S1'), yes = [...go, '--approved', Q(200)];
  const invoices = { scope: 'feature:finv', question: 'May the points ticket move to Invoices?' }, stay = { scope: 'feature:fheld', question: 'Should the points ticket stay in Loyalty points?' };
  const recorded = (n, min, answer, said, more = { channel: 'chat' }) => set(min, 'owner', { type: 'question', id: Q(n), answer, said, ...more });
  const turn = (min, text) => [min, 'owner', { type: 'turn', id: idAt('u', min, 'owner'), thread: idAt('t', 190, 'owner'), text }], from = (min) => ({ channel: 'thread', turn: idAt('u', min, 'owner') });
  // recorded as No, and they said more than that: by the command, and from a turn
  const more = new RegExp(`after ${Q(200)}, ${Q(220)} was answered "No", in their words "No, leave it parked where it is"\\. Their answer stands`);
  log([...BASE, ...asked(200), ...asked(220, invoices, null)]);
  ok(['answer', Q(220), 'No', '--from-chat', '--said', 'No, leave it parked where it is']);
  refused(yes, more);
  log([...BASE, ...asked(200), ...asked(220, invoices, null), turn(221, 'No, leave it parked where it is'), recorded(220, 230, 'No', 'No, leave it parked where it is', from(221))]);
  refused(yes, more);
  // their words are no alone: nothing against this move
  log([...BASE, ...asked(200), ...asked(220, invoices, null), recorded(220, 221, 'No', 'no')]);
  ok(yes);
  // a yes they gave is as it was recorded, and the move prints their words beside it
  log([...BASE, ...asked(200, {}, null), recorded(200, 201, 'Yes', 'go ahead, but tell me when it starts')]);
  assert.match(ok(yes).out, new RegExp(`the owner's answer to ${Q(200)}: "Yes", in their words "go ahead, but tell me when it starts"`));
  // a yes written before they said it stays, and recorded after that
  log([...BASE, ...asked(200, {}, null), ...asked(205, stay, null), turn(210, 'Yes'), set(220, 'owner', { type: 'question', id: Q(205), answer: 'Yes' }), recorded(200, 230, 'Yes', 'Yes', from(210))]);
  refused(yes, new RegExp(`after ${Q(200)}, ${Q(205)} was answered "Yes"\\. Their answer stands`));
  // a yes from chat has no time but the one it was recorded at, so whatever was recorded since it was asked ends it
  const wait = 'Wait, leave the points ticket parked where it is', stands = new RegExp(`after ${Q(200)}, ${Q(235)} was answered "(Yes|No)", in their words "${wait}"\\. Their answer stands`);
  for (const [o, answer] of [[stay, 'Yes'], [{}, 'No']]) for (const wrote of [195, 220]) {
    log([...BASE, turn(wrote, wait), ...asked(200, {}, null), recorded(200, 230, 'Yes', 'yes, move it'), ...asked(235, o, null), recorded(235, 236, answer, wait, from(wrote))]);
    refused(yes, stands);
    refused(go, /no --approved was given\. .*Their answer stands/);
  }
  log([...BASE, ...asked(200, {}, null), ...asked(205, stay), recorded(200, 230, 'Yes', 'yes, move it')]);
  refused(yes, new RegExp(`after ${Q(200)}, ${Q(205)} was answered "Yes"\\. Their answer stands`));
  log([...BASE, turn(195, wait), ...asked(200, {}, null), ...asked(205, stay, null), recorded(205, 220, 'Yes', wait, from(195)), recorded(200, 230, 'Yes', 'yes, move it')]);
  refused(yes, new RegExp(`after ${Q(200)}, ${Q(205)} was answered "Yes", in their words "${wait}"`));
  log([...BASE, ...asked(190, {}, 'No'), ...asked(200, {}, null), recorded(200, 230, 'Yes', 'yes, move it')]);
  ok(yes);
  // what they gave beside a no is more than a no: a rule, a file, or the rest of the turn it was taken from
  const files = [{ name: 'why.txt', path: 'run/answers/why.txt', bytes: 12 }], rule = 'A parked ticket stays parked until I say so';
  for (const [lines, words] of [
    [[set(221, 'owner', { type: 'question', id: Q(220), answer: 'No', standing_rule: rule })], `"No", with the rule "${rule}"`],
    [[set(221, 'owner', { type: 'question', id: Q(220), answer: 'No', files })], '"No", with a file \\(why.txt\\)'],
    [[turn(221, `To Invoices? No. ${wait}`), recorded(220, 222, 'No', 'No', { ...from(221), said_at: [13, 15] })], `"No", in their words "To Invoices\\? No\\. ${wait}`],
  ]) {
    log([...BASE, ...asked(200), ...asked(220, invoices, null), ...lines]);
    refused(yes, new RegExp(`after ${Q(200)}, ${Q(220)} was answered ${words}.*Their answer stands`));
  }
  log([...BASE, ...asked(200, {}, null), set(201, 'owner', { type: 'question', id: Q(200), answer: 'Yes', standing_rule: rule })]);
  assert.match(ok(yes).out, new RegExp(`the owner's answer to ${Q(200)}: "Yes", with the rule "${rule}"`));
  // and words from before the hold are no yes to leaving it, though the question about them came after
  log([...BASE, turn(150, 'move it to One page checkout'), held(160, 'park', 'run'), held(170, 'park', 'park'), ...asked(200, { about_turn: idAt('u', 150, 'owner') }, null), recorded(200, 210, 'Yes', 'move it to One page checkout', from(150))]);
  refused(yes, /was answered from words the owner wrote before the hold over ch-04-paused as it stands now/);
});
