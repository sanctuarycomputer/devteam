// Detail questions (ask --detail), PR #961 round 17 (finals AG and AH): the kit doesn't prove that nothing
// needs to change; the owner is the check. --no-change --reason is open on every answer the supervisor has
// seen, and stays in the owner's Inbox, in no count, until their OK or Not right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, multiFixture, write } from './lib/kit.mjs';
import { DAY, HOUR, RATE, SUP, ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { SEEN, owedIds, seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 17 (AG2, AH1): nothing changed is always the supervisor\'s to say, and the owner\'s to OK or call wrong', () => {
  const F = seenIn(multiFixture('detail-round17-owner', { home: true }));
  const { old } = F;
  try {
    const { k, qs: [qFile, qBack, qTurn, qLate, qRep] } = asked(F, 5);
    const { owner, sup, dq, refused, outcome } = k;
    const real = fs.realpathSync(old);
    const folder = path.join(F.home, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`, `2026-12-08-${'c5'.repeat(12)}`);
    write(path.join(folder, 'm.png'), 'png');
    const files = ['--files', JSON.stringify([{ name: 'm.png', path: path.join(folder, 'm.png'), bytes: 3 }])];
    const inbox = () => json(F.okIn(old, ['hello', '--json'])).inbox;
    const shown = (q) => outcome(q).closed.map((c) => [c.act, c.why, c.evidence, c.ok]);

    // AH1: the recommendation with a screenshot of it; and another option picked with a file
    owner(['answer', qFile, '--choice', 'Store', ...files]);
    owner(['answer', qFile, 'like this', '--choice', 'Save', ...files]);
    refused(dq(qFile, ['--no-change']), /--no-change --reason "<plain words>"/, 'no reason');
    refused(dq(qFile, ['--no-change', 'a why with no flag']), /--no-change --reason/, 'a reason is --reason');
    refused(dq(qFile, ['--no-change', '--reason', 'x', '--evidence', 'console-99-none']), /name a ticket or chore-<slug>/, 'a link to nothing');
    refused(dq(qFile, ['--follow-up', 'console-99-none', '--reason', 'x']), /--reason goes with --no-change/, 'a reason elsewhere');
    const before = inbox();
    const a = sup(['detail', qFile, '--no-change', '--reason', 'your picture shows what shipped', '--evidence', TM]).trim();
    k.settled(qFile, 'both answers closed');
    assert.deepEqual(shown(qFile), [[a, 'your picture shows what shipped', TM, false]]);
    assert.equal(inbox(), before, 'in no count, so no push');
    // in the terminal it comes after every question that asks something
    const list = owner(['questions']);
    const asking = sup(['ask', ...RATE, '--detail', '--ticket', TM, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home']).trim();
    assert.match(list, new RegExp(`${qFile}  \\[answered, nothing changed\\] "Store", "Save — like this": your picture shows what shipped\\n.*correct ${a} --ok`));
    const both = owner(['questions']);
    assert.ok(both.indexOf(asking) >= 0 && both.indexOf(asking) < both.indexOf(`${qFile}  [answered, nothing changed]`), both);
    // the OK is the owner's alone
    refused(F.runIn(old, ['correct', a, '--ok'], SUP), /./, 'the supervisor\'s OK');
    for (const as of [['--retro'], ['--from-chat', '--said', 'fine']]) refused(F.runIn(old, ['correct', a, '--ok', ...as], SUP), /correct --ok is the owner's own/, `nor with ${as[0]}`);
    // nor does a line of the supervisor's written by hand
    const dir = path.join(old, 'docs/devteam/run/log');
    const log = path.join(dir, fs.readdirSync(dir).filter((f) => /^supervisor.*\.jsonl$/.test(f)).sort().pop());
    const was = fs.readFileSync(log, 'utf8');
    fs.appendFileSync(log, line({ type: 'act', op: 'set', id: a, owner_ok: true, at: new Date().toISOString(), by: 'supervisor' }));
    assert.equal(outcome(qFile).closed[0].ok, false);
    fs.writeFileSync(log, was);
    owner(['correct', a, '--ok']);
    assert.equal(outcome(qFile).closed[0].ok, true);
    assert.doesNotMatch(owner(['questions']), /nothing changed\]/, 'out of the Inbox');
    refused(F.runIn(old, ['correct', asking, '--ok']), /./, 'OK is for a no-change act');

    // AG2: the option went live, then "go back": it may be closed wrongly, and Not right undoes that
    owner(['answer', qBack, '--choice', 'Store']);
    k.ship(qBack, 'console-60-store');
    owner(['answer', qBack, 'hmm, go back to what you had']);
    const b = sup(['detail', qBack, '--no-change', '--reason', 'Save shipped first']).trim();
    k.settled(qBack, 'closed');
    assert.deepEqual(shown(qBack), [[b, 'Save shipped first', null, false]], 'and the owner is told');
    owner(['correct', b, '--reason', 'Not right']);
    k.owed(qBack, 'Not right');
    assert.deepEqual(shown(qBack), []);
    const back = sup(['detail', qBack]);
    assert.match(back, /"hmm, go back to what you had"[\s\S]*"Not right" \(their correction of /);
    assert.equal(owedIds(back).length, 2);
    refused(F.runIn(old, ['correct', b, '--ok']), /--ok is for a detail question/, 'no OK once corrected');
    k.ship(qBack, 'console-61-back');
    k.settled(qBack, 'put back');

    // AG3: a file dropped in the thread turn an answer is recorded from is part of that answer
    const t = k.thread(qTurn, 'the button');
    const u = owner(['thread', 'say', t, 'Save, like this', ...files]).split('\n')[0];
    sup(['answer', qTurn, 'Save', '--from-turn', u]);
    assert.match(sup(['detail', qTurn]), /"Save, like this" \(from a thread\) with 1 file/);
    assert.match(k.fu(qTurn).detail, /\(with 1 file\)/);
    assert.deepEqual(outcome(qTurn).files.map((f) => f.name), ['m.png'], 'on the card');
    // --proposes is offered while words are owed, not after a pick nor with nothing owed (AH minor)
    assert.match(sup(['detail', qTurn]), /--proposes/);
    sup(['detail', qTurn, '--no-change', '--reason', 'it looks like that']);
    assert.doesNotMatch(sup(['detail', qTurn]), /--proposes|--no-change/);
    owner(['answer', qTurn, '--choice', 'Store']);
    assert.doesNotMatch(sup(['detail', qTurn]), /--proposes/);

    // work named earlier that merges after the OK: what is there may have changed, so it is owed again, even
    // in the ticket that replaced it
    for (const [q, t1, t2] of [[qLate, 'console-62-late', null], [qRep, 'console-63-old', 'console-64-new']]) {
      owner(['answer', q, '--choice', 'Store']);
      if (t2) F.ticket(t1);
      ready(F, t2 ?? t1);
      sup(['detail', q, '--follow-up', t1]);
      owner(['answer', q, t2 ? 'leave it as it is' : 'no hurry', '--choice', 'Save']);
      const c = sup(['detail', q, '--no-change', '--reason', 'leaving it as it is']).trim();
      owner(['correct', c, '--ok']);
      if (t2) sup(['ticket', 'set', t1, '--json', JSON.stringify({ superseded_by: t2 })]);
      if (t2) k.settled(q, `${t1}: nothing merged since`);
      else {
        // round 21 (AM2): nothing owed, but the work still on its way with Store has a finding
        assert.equal(outcome(q).state, 'logged', `${t1}: nothing merged since`);
        assert.deepEqual(k.above(q).map((f) => f.detail.match(/; (\S+ is still on its way with "Store", which they dropped)$/)?.[1]), [`${t1} is still on its way with "Store", which they dropped`]);
      }
      sup(['merge', t2 ?? t1]);
      k.owed(q, `${t2 ?? t1} merged after the OK`);
      assert.deepEqual(shown(q), [], 'no longer said');
    }
    assert.deepEqual(json(F.okIn(old, ['metrics', '--json'], SUP)).efficiency.detail_readings, { read: 5, corrected: 1 });
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 17 (AG1, AG minors): its own ticket needs its worker told, and work that had already merged applies nothing', () => {
  const F = multiFixture('detail-round17-told', { home: true });
  const { old } = F;
  const raw = F.runIn;
  seenIn(F);
  try {
    const { k, qs: [qH] } = asked(F, 1);
    const { owner, sup, refused, outcome } = k;
    const T = 'console-65-own';
    ready(F, T);
    const [q, qEarly] = [k.saveStore(T), k.saveStore(T)];
    sup(['send', T, 'told before they answered']);
    owner(['answer', q, '--choice', 'Store']);
    const out = sup(['detail', q]);
    assert.match(out, new RegExp(`tell its worker first: send ${T} "[^"]*"\\n  detail ${q} --applied-in ${T}`), out);
    const name = () => raw(old, ['detail', q, '--applied-in', T, '--seen', SEEN.exec(out)[1]], SUP);
    refused(name(), new RegExp(`${T} was added before this answer.*tell its worker the owner's answer first`), 'its worker was never told');
    assert.equal(outcome(q).state, 'apply-in-ticket');
    sup(['send', T, 'the owner picked Store']);
    assert.equal(name().status, 0, 'told');
    assert.equal(outcome(q).state, 'pending');
    // minor B: told, and merged before it was named: the supervisor says so, and the owner checks
    owner(['answer', qEarly, '--choice', 'Store']);
    sup(['send', T, 'the owner picked Store for the other button too']);
    k.okAt(0, ['merge', T]);
    refused(k.dq(qEarly, ['--applied-in', T]), /has already merged/, 'too late to name');
    const c = sup(['detail', qEarly, '--no-change', '--reason', 'its worker built Store before it merged', '--evidence', T]).trim();
    k.settled(qEarly, 'closed');
    assert.deepEqual(outcome(qEarly).closed, [{ act: c, why: 'its worker built Store before it merged', evidence: T, answers: ['Store'], ok: false }]);

    // minor H: a follow-up that merged (on GitHub's clock) before it was named
    owner(['answer', qH, '--choice', 'Store']);
    ready(F, 'console-66-first');
    const named = sup(['detail', qH, '--follow-up', 'console-66-first']).trim();
    const at = new Date(Date.parse(json(F.okIn(old, ['log', '--id', named, '--json']))[0].created_at) - 5000).toISOString();
    const env = F.env;
    F.env = (role) => ({ ...env(role), GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at });
    k.okAt(0, ['merge', 'console-66-first']);
    F.env = env;
    assert.deepEqual([outcome(qH).state, outcome(qH).why], ['lost', `console-66-first had already merged when ${named} named it`]);
    assert.equal(k.fu(qH, k.findingsAt(4 * DAY + HOUR))?.severity, 'high');
    sup(['validate']);
  } finally { F.done(); }
});
