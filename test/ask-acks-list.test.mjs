// ask --acks names one finding or several: repeated --acks (or one JSON array) stores every finding on the
// question, the owner's Yes sets each aside (one owner finding-ack apiece) and a No keeps them all up. Before,
// a second --acks was dropped without a word, so the owner's Yes left that finding up, though the
// supervisor, past its ack budget, could no longer set it aside itself. A question with one finding is
// stored, shown and read as before (an object, not a list of one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { at, fixtures, loadRuling, now, SRC, SUP } from './lib/kit-1202-ack-budget.mjs';
import { fleetFixture, json } from './lib/kit.mjs';

const constText = (name, end) => { const i = SRC.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, `devteam.mjs defines ${name}`); return SRC.slice(i, SRC.indexOf(end, i) + end.length); };

test('acksList: an object is one finding, a list its objects, anything else none', () => {
  const inVm = vm.runInContext(`const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);${constText('acksList', ';\n')}\n;acksList`, vm.createContext({}));
  // the vm's arrays are its own realm's: compared as JSON
  const acksList = (x) => JSON.parse(JSON.stringify(inVm(x)));
  const a = { kind: 'k', subject: 's' };
  const b = { kind: 'k2', subject: 's2' };
  assert.deepEqual(acksList(a), [a]);
  assert.deepEqual(acksList([a, b]), [a, b]);
  assert.deepEqual(acksList([a, null, 'x', [b]]), [a]);
  for (const x of [undefined, null, 'k s', 3, true, []]) assert.deepEqual(acksList(x), [], JSON.stringify(x));
});

test('ownerRuling: an old question naming one finding reads as before; a list rules on each of its findings', () => {
  const A = { kind: 'cert-expiring', subject: 'example.org', detail: 'expires in 5 days', severity: 'medium', days: 7 };
  const B = { kind: 'slow-gate', subject: 'unit', detail: 'unit takes 12 min', severity: 'low', days: 7 };
  const yes = (acks) => ({ id: 'q-1', status: 'answered', answered_by: 'owner', in_words: false, choice: 'Yes', answer: 'Yes', answered_at: at(2 * 3600000), acks });
  const ack = (subject) => ({ kind: 'finding-ack', source: 'question', created_by: 'owner', subject, refs: ['q-1'], created_at: at(3600000) });
  // a question as stored before --acks took several: acks is the finding itself
  const one = loadRuling(yes(A)).ownerRuling(ack('cert-expiring example.org'), now);
  assert.equal(one?.question, 'q-1');
  assert.equal(one.severity, 'medium');
  assert.equal(new Date(Date.parse(at(3600000)) + 7 * 864e5).toISOString(), one.until);
  assert.equal(loadRuling(yes(A)).ownerRuling(ack('slow-gate unit'), now), null, 'a finding the question never named');
  // several: each ack is ruled by its own finding's entry
  const L = loadRuling(yes([A, B]));
  assert.equal(L.ownerRuling(ack('cert-expiring example.org'), now)?.severity, 'medium');
  const rb = L.ownerRuling(ack('slow-gate unit'), now);
  assert.equal(rb?.severity, 'low');
  assert.equal(rb.facts, 'unit takes 12 min', 'its own facts, not the first finding\'s');
  assert.equal(L.ownerRuling(ack('slow-gate other'), now), null);
  // a No rules on none of them
  const no = { ...yes([A, B]), choice: 'No', answer: 'No' };
  assert.equal(loadRuling(no).ownerRuling(ack('slow-gate unit'), now), null);
  // a later question on one of them undoes that one only
  const later = [{ id: 'q-2', acks: { kind: 'slow-gate', subject: 'unit' }, created_at: at(3600000), view: { status: 'open' } }];
  assert.equal(loadRuling(yes([A, B]), later).ownerRuling(ack('slow-gate unit'), now), null);
  assert.equal(loadRuling(yes([A, B]), later).ownerRuling(ack('cert-expiring example.org'), now)?.question, 'q-1');
  // and a later list naming it undoes an old single one
  const laterList = [{ id: 'q-2', acks: [B, A], created_at: at(3600000), view: { status: 'open' } }];
  assert.equal(loadRuling(yes(A), laterList).ownerRuling(ack('cert-expiring example.org'), now), null);
});

test('ask --acks, twice: both findings on the question, the owner\'s Yes sets both aside, a No neither', async (t) => {
  const F = fleetFixture('ask-acks-list');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const fails = (args) => { const r = run(old, args, SUP); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  // two live findings: a production key copied into every worktree, and agent-harness files tracked in git
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"worktree_files": ["config/dev.key"]', '"worktree_files": ["config/dev.key", "config/master.key"]'));
  fs.writeFileSync(path.join(old, 'config/credentials.yml.enc'), 'not real\n');
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  for (const f of ['.aider.a', '.aider.b', '.aider.c']) fs.writeFileSync(path.join(old, f), 'x\n');
  g(['add', '-f', '.aider.a', '.aider.b', '.aider.c'], old);
  const metrics = () => json(ok(old, ['metrics', '--json']));
  const K = 'production-key-in-worktrees';
  const R = 'tracked-runtime-file';
  const S = 'config/master.key';
  const RS = metrics().findings.find((x) => x.kind === R)?.subject;
  assert.ok(RS, 'the tracked-file finding is live');
  const A = `${K} ${S}`;
  const B = `${R} ${RS}`;
  const up = (m = metrics()) => ({ a: m.findings.some((x) => x.kind === K && x.subject === S), b: m.findings.some((x) => x.kind === R && x.subject === RS) });
  const view = (q) => json(ok(old, ['questions', '--id', q, '--json']))[0];
  const asked = () => json(ok(old, ['questions', '--json'])).length;
  const logLines = () => { const d = path.join(old, 'docs/devteam/run/log'); return fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))); };
  let n = 0;
  const ask = (acks, ...extra) => ok(old, ['ask', ...acks.flatMap((a) => ['--acks', a]), '--question', `Leave both reminders set aside, round ${++n}?`, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', `round ${n}`, ...extra], SUP).split('\n').pop().trim();

  await t.test('refused: a finding named twice, an unknown one beside a live one; nothing asked', () => {
    const before = asked();
    assert.match(fails(['ask', '--acks', A, '--acks', A, '--question', 'Set it aside?', '--recommendation', 'Yes']), new RegExp(`--acks: ${K} ${S} is named twice`));
    assert.match(fails(['ask', '--acks', A, '--acks', B, '--acks', `${K}  ${S}`, '--question', 'Set them aside?', '--recommendation', 'Yes']), /is named twice/, 'the same finding, spaced otherwise');
    assert.match(fails(['ask', '--acks', JSON.stringify([B, B]), '--question', 'Set them aside?', '--recommendation', 'Yes']), /is named twice/, 'in the JSON form too');
    assert.match(fails(['ask', '--acks', A, '--acks', `${K} other.key`, '--question', 'Set them aside?', '--recommendation', 'Yes']), new RegExp(`no current finding ${K} "other.key"`));
    assert.match(fails(['ask', '--acks', `nope ${S}`, '--acks', A, '--question', 'Set them aside?', '--recommendation', 'Yes']), /no current finding nope/, 'the first one too');
    assert.match(fails(['ask', '--acks', A, '--acks', '--question', 'Set them aside?', '--recommendation', 'Yes']), /the finding as metrics prints it/, 'a bare --acks');
    assert.match(fails(['ask', '--acks', '["oops"', '--question', 'Set them aside?', '--recommendation', 'Yes']), /looks like JSON but is not an array of findings/);
    assert.equal(asked(), before, 'nothing was asked');
    assert.deepEqual(up(), { a: true, b: true });
  });

  await t.test('two --acks: the question stores, words and offers both; an open one blocks asking either again', () => {
    const q = ask([A, B], '--for-days', '7');
    const v = view(q);
    assert.ok(Array.isArray(v.acks) && v.acks.length === 2, `both stored: ${JSON.stringify(v.acks)}`);
    assert.deepEqual(v.acks.map((a) => `${a.kind} ${a.subject}`), [A, B]);
    assert.ok(v.acks.every((a) => a.days === 7 && typeof a.detail === 'string' && a.severity && !('spent' in a)));
    assert.deepEqual(v.labels, ['Yes', 'Yes for 2 weeks', 'Yes for 30 days', 'Yes for 90 days', 'Yes until it changes', 'No']);
    assert.match(v.context, /If you answer Yes, each of these 2 reminders is set aside for 7 days/);
    assert.ok(v.context.includes(`- "${K}: ${S}" (high), which says now: `), v.context);
    assert.ok(v.context.includes(`- "${R}: ${RS}" (`), v.context);
    assert.match(v.context, /\nOr pick how long: Yes for 2 weeks, Yes for 30 days, Yes for 90 days, or Yes until it changes \(no end date\)\.\nNo, or no answer, keeps them all up\.$/);
    const yes = v.choices.find((c) => c.label === 'Yes');
    assert.ok(yes.detail.includes(`${K}: ${S}`) && yes.detail.includes(`${R}: ${RS}`), yes.detail);
    for (const one of [A, B]) assert.match(fails(['ask', '--acks', one, '--question', 'Set it aside again?', '--recommendation', 'Yes']), new RegExp(`${q} already asks the owner`), one);
    // from chat, the refusal names both
    const err = fails(['answer', q, 'Yes', '--from-chat', '--said', 'Yes, set them aside']);
    assert.ok(err.includes(`set ${A}, ${B} aside`), err);
    // the owner's No keeps both up, and writes no ack
    assert.match(ok(old, ['answer', q, '--choice', 'No']), /stay up: only a Yes sets them aside/);
    assert.deepEqual(up(), { a: true, b: true }, 'a No sets neither aside');
    assert.ok(!logLines().some((l) => l.kind === 'finding-ack' && (l.refs ?? [])[0] === q), 'no ack line cites it');
  });

  await t.test('the owner\'s Yes sets both aside, one ack apiece, each citing the question', () => {
    const q = ask([A, B], '--for-days', '7');
    const said = ok(old, ['answer', q, '--choice', 'Yes']);
    assert.equal((said.match(/set aside for 7 day\(s\)/g) ?? []).length, 2, said);
    const m = metrics();
    assert.deepEqual(up(m), { a: false, b: false }, 'neither is up');
    for (const [k, s] of [[K, S], [R, RS]]) {
      const a = m.acknowledged.find((x) => x.kind === k && x.subject === s);
      assert.ok(a, `${k} acknowledged`);
      assert.equal(a.ack.by, 'owner');
      assert.equal(a.ack.question, q);
    }
    const acks = logLines().filter((l) => l.kind === 'finding-ack' && (l.refs ?? [])[0] === q);
    assert.deepEqual(acks.map((l) => l.subject).sort(), [A, B].sort());
    assert.ok(acks.every((l) => l.source === 'question'));
  });

  await t.test('one --acks reads as before: stored as the finding itself, in the same words', () => {
    // the tracked-file finding comes back under a new reading (a fourth file), so it can be asked about alone
    fs.writeFileSync(path.join(old, '.aider.d'), 'x\n');
    g(['add', '-f', '.aider.d'], old);
    assert.ok(up().b, 'back');
    const q = ask([B]);
    const raw = logLines().find((l) => l.type === 'question' && l.id === q);
    assert.ok(raw.acks && !Array.isArray(raw.acks) && raw.acks.subject === RS, `stored as an object: ${JSON.stringify(raw.acks)}`);
    assert.deepEqual(Object.keys(raw.acks).sort(), ['days', 'detail', 'kind', 'severity', 'subject']);
    const v = view(q);
    assert.ok(!Array.isArray(v.acks) && v.acks.kind === R);
    assert.match(v.context, new RegExp(`If you answer Yes, the reminder "${R}: ${RS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" \\(\\w+\\) is set aside for 30 days, or until what it says changes or it grows more severe \\(it says now: `));
    assert.match(v.context, /No, or no answer, keeps it up\.$/);
    assert.deepEqual(v.choices.map((c) => c.detail), ['Set the reminder aside for 30 days, or until what it says changes.', 'Set it aside for 2 weeks, or until what it says changes.', 'Set it aside for 90 days, or until what it says changes.', 'Set it aside with no end date: it comes back only when what it says changes or it grows more severe. If it goes away and returns later, you hear of it again, unless it is back within two checks (usually about half an hour).', 'Keep it up: the fleet acts on it.']);
    assert.match(ok(old, ['answer', q, '--choice', 'Yes']), /^\S+: tracked-runtime-file .* set aside for 30 day\(s\)/m);
    assert.ok(!up().b, 'set aside');
  });
});
