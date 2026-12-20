// Stuck work is shown on the dashboard only. A move stalled past twice next_move_stall_hours is listed
// in dashboard-data's stuck_work (the Overview's Stuck work section): each item, how long it has
// stayed the same and whose move it is. The kit never asks the owner about it (no stuck-work
// question, however the list changes), withdraws one an older kit left open (with its reason, never
// an answer; a supervisor's metrics run or the dashboard's, never the operator's), puts nothing about
// it on the hub's alert, and leaves a stuck move's move-stalled off the owner's unattended line. The
// supervisor's own findings (metrics, status, hello's unattended for box-status) still carry it, and
// every other question is as it was. Fixture projects drive the real CLI; time moves by hand-dated
// log lines and runs whose Date.now is shifted forward, never by sleeping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { H, SUP, json, line, project } from './lib/stuck-work.mjs';
import { cliRead } from './lib/cli-source.mjs';

const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const OP = { DEVTEAM_ROLE: 'operator' };
const DASH = { DEVTEAM_CHANNEL: 'dashboard' };

function fixture(name) {
  const P = project(name);
  const { old } = P.F;
  const dir = path.join(old, 'docs/devteam/run/log');
  // a worker's build phase line as the kit writes it, dated `hoursAgo` back
  P.builtAgo = (id, hoursAgo) => {
    const d = new Date(Date.now() - hoursAgo * H);
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, `${id}.jsonl`), line({ id: `h-${stamp(d)}-${id}`, type: 'phase', op: 'new', at: d.toISOString(), by: id, from: 'starting', to: 'build' }));
  };
  P.phase = (id, to) => P.F.ok(old, ['phase', to], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
  // an open stuck-work question as an older kit asked it (its metrics run, as the supervisor)
  P.oldQuestion = (n) => {
    const d = new Date(Date.now() + n);
    const id = `q-${stamp(d)}-supervisor`;
    fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({
      id, type: 'question', op: 'new', at: d.toISOString(), by: 'supervisor', kind: 'owner-action', class: 'stuck-work',
      question: 'Stuck work in shop: 1 item waiting more than 48 h', context: '- Checkout page: Building (next move: the worker\'s, unchanged for 2 d)',
      stake: 2, urgency: 2, why_asked: { reasons: ['owner-only'] }, stuck_items: ['ticket:ch-21-build build:'],
    }));
    return id;
  };
  P.q = (id) => json(P.F.ok(old, ['questions', '--all', '--json'])).find((x) => x.id === id);
  // the set lines written on a question, from the log itself
  P.sets = (id) => fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.id === id && l.op === 'set');
  P.hello = (hours = 0) => { const r = P.raw(['hello', '--json', '--no-kit'], { hours, role: {} }); assert.equal(r.status, 0, r.err); return json(r.out); };
  return P;
}

test('stuck work: listed on the dashboard, never asked about; an older kit\'s question closed; no notice to the owner', async (t) => {
  const P = fixture('dash');
  const G = P.ready('Building');
  P.feature('building', G);
  P.ticket('ch-21-build', 'building', 'Checkout page');
  P.ticket('ch-22-build', 'building', 'Receipt email');
  // the default 24 h stall: stuck work past 48 h
  P.builtAgo('ch-21-build', 50);
  P.builtAgo('ch-22-build', 47);
  // a worker silent 30 h: its move stalled, but not on the list (under 48 h)
  P.ticket('ch-24-build', 'building', 'Label printer');
  P.builtAgo('ch-24-build', 30);
  // a hold with a review date five days off: a known wait, however long it stays the same
  P.ticket('ch-23-build', 'building', 'Refund flow');
  P.sup(['ticket', 'hold', 'ch-23-build', '--reason', 'waits for the checkout to land', '--for', 'ch-21-build', '--until', new Date(Date.now() + 5 * 24 * H).toISOString().slice(0, 10)]);
  // an owner question of another kind: a draft goal's definition, the owner's move
  const D = P.F.ok(P.F.old, ['goal', 'add', '--title', 'Undefined', '--from', P.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'a draft']).split('\n')[0].trim()], SUP).split('\n')[0].trim();
  P.sup(['ask', '--kind', 'goal-definition', '--goal', D, '--question', 'What does done look like?', '--stake', '1', '--urgency', '1']);
  const qd = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => x.question === 'What does done look like?');
  assert.ok(qd, 'the definition question is asked');
  const q0 = P.oldQuestion(0);
  // one the owner answered: it stays answered
  const qa = P.oldQuestion(-5000);
  P.F.ok(P.F.old, ['answer', qa, 'Seen']);
  assert.equal(P.q(qa).status, 'answered');
  await t.test("an older kit's open question: the operator's run leaves it, and the hub's alert never carries it", () => {
    const r = P.raw(['metrics', '--json'], { role: OP });
    assert.equal(r.status, 0, r.err);
    assert.equal(P.q(q0).status, 'open');
    assert.doesNotMatch(P.hello().alert ?? '', /Stuck work/);
  });
  await t.test("a supervisor's metrics run withdraws it, with the reason, and answers nothing", () => {
    const m = P.metrics();
    const v = P.q(q0);
    assert.equal(v.status, 'withdrawn');
    assert.equal(v.answer ?? null, null);
    const sets = P.sets(q0);
    assert.equal(sets.length, 1, JSON.stringify(sets));
    assert.deepEqual([sets[0].by, sets[0].status, sets[0].answer], ['supervisor', 'withdrawn', undefined]);
    assert.match(sets[0].reason, /no longer asks the owner about stuck work: the project's dashboard lists it/);
    assert.ok(!m.findings.some((f) => f.subject === q0), 'raises nothing about it');
    const a = P.q(qa);
    assert.deepEqual([a.status, a.answer], ['answered', 'Seen'], 'an answered one stays answered, with its answer');
    assert.ok(!P.sets(qa).some((l) => l.by === 'supervisor'), 'and is not touched');
  });
  await t.test('past 48 h: no stuck-work question; the dashboard lists the item, its wait and whose move it is', () => {
    P.metrics();
    assert.deepEqual(P.asked().map((q) => [q.id, q.status]).sort(), [[q0, 'withdrawn'], [qa, 'answered']].sort());
    const xs = P.stuck();
    assert.equal(xs.length, 1, JSON.stringify(xs));
    const [x] = xs;
    assert.deepEqual([x.subject, x.title, x.holder, x.whose, x.waited], ['ticket:ch-21-build', 'Checkout page', x.holder, `the ${x.holder}'s`, '2 d']);
    assert.ok(['worker', 'supervisor'].includes(x.holder), x.holder);
    assert.ok(Date.now() - Date.parse(x.since) > 48 * H, x.since);
    assert.equal(typeof x.words, 'string');
    assert.equal(typeof x.root, 'string');
  });
  // a silent worker's move: its stale-worker covers it (a stuck root's finding is the root's, once)
  const ownFinding = (m, id) => m.findings.find((x) => (x.kind === 'move-stalled' && x.subject.startsWith(`ticket:${id} `)) || (x.kind === 'stale-worker' && x.subject === id));
  await t.test("the supervisor's own findings stay: the high finding in metrics, the move stalled in moves and status", () => {
    const m = P.metrics();
    const f = ownFinding(m, 'ch-21-build');
    assert.ok(f, JSON.stringify(m.findings.map((x) => [x.kind, x.subject])));
    assert.equal(f.severity, 'high');
    assert.equal(json(P.raw(['moves', '--json']).out).moves.find((x) => x.subject === 'ticket:ch-21-build').flag, 'stalled');
    const st = P.raw(['status']);
    assert.equal(st.status, 0, st.err);
    assert.match(st.out, /ch-21-build/);
  });
  await t.test('the list changes (a second item past 48 h): still nothing asked, and the dashboard lists both', () => {
    P.metrics(5);
    assert.deepEqual(P.asked().map((q) => q.id).sort(), [q0, qa].sort());
    assert.deepEqual(P.stuck(5).map((x) => x.title), ['Checkout page', 'Receipt email']);
    P.phase('ch-21-build', 'verify');
    P.metrics(5);
    assert.deepEqual(P.asked().map((q) => q.id).sort(), [q0, qa].sort(), 'nor when it shrinks');
    assert.deepEqual(P.stuck(5).map((x) => x.title), ['Receipt email']);
  });
  await t.test('no owner notice: left alone past two ticks, the stuck move\'s finding is the operator\'s (hello\'s unattended) and never on the owner\'s line', () => {
    // first seen above; an hour on is past two ticks
    const m = P.metrics(6);
    const f = ownFinding(m, 'ch-22-build');
    assert.ok(f, 'a high finding on the receipt email');
    assert.ok(m.unattended.some((x) => x.subject === f.subject && x.stuck === true), 'unattended in metrics, marked as a stuck move\'s');
    const h = P.hello(6);
    assert.ok(h.unattended.some((x) => x.subject === f.subject), "on hello's unattended, which box-status reads");
    assert.ok(!(h.pulse?.attention ?? []).some((l) => l.includes('Receipt email')), JSON.stringify(h.pulse?.attention));
    // the 30 h silent worker: its move is stalled but not listed, so its warning stays the owner's
    const g = ownFinding(m, 'ch-24-build');
    assert.ok(g, 'a high finding on the label printer');
    const gu = h.unattended.find((x) => x.subject === g.subject);
    assert.ok(gu, 'unattended');
    assert.equal(gu.stuck, undefined, 'not hidden: the dashboard lists nothing in its place');
    assert.ok(!P.stuck(6).some((x) => x.title === 'Label printer'), 'and it is not on the list');
    // the owner's line counts only what isn't a stuck move's move-stalled (none: no line)
    const told = h.unattended.filter((x) => !x.stuck);
    assert.ok(told.some((x) => x.subject === g.subject), 'the 30 h one is told');
    const said = (h.pulse?.attention ?? []).find((l) => /the supervisor hasn't acted on or set aside/.test(l));
    if (!told.length) assert.equal(said, undefined, said);
    else assert.match(said ?? '', new RegExp(`^${told.length === 1 ? 'A warning' : `${told.length} warnings`} the supervisor`), said);
    assert.doesNotMatch(h.alert ?? '', /Stuck work|Receipt email/);
  });
  await t.test('every other question is as it was: the definition question stays open and still waits on the owner; asking works; a stuck-work ask is refused', () => {
    const m = P.metrics(50);
    assert.equal(P.q(qd.id).status, 'open');
    assert.equal(m.owner_questions.open, 1, 'the definition question is the one open');
    assert.ok(m.findings.some((f) => f.kind === 'owner-question-waiting' && f.subject === qd.id), 'the definition question still raises owner-question-waiting');
    const r = P.raw(['ask', '--question', 'Which carrier prints the labels?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--stake', '1', '--urgency', '1'], { hours: 50 });
    assert.equal(r.status, 0, r.err);
    P.metrics(50);
    assert.equal(json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => x.question === 'Which carrier prints the labels?')?.status, 'open');
    const s = P.raw(['ask', '--kind', 'owner-action', '--class', 'stuck-work', '--question', 'Anything stuck?'], { hours: 50 });
    assert.notEqual(s.status, 0);
    assert.match(s.err, /no question: the owner isn't asked about stuck work/);
  });
  await t.test("the dashboard's own run closes an older kit's question too", () => {
    const q1 = P.oldQuestion(51 * H);
    const r = P.raw(['dashboard-data'], { hours: 51, role: DASH });
    assert.equal(r.status, 0, r.err);
    assert.ok(Array.isArray(json(r.out).stuck_work), 'and carries the list');
    assert.equal(P.q(q1).status, 'withdrawn');
    assert.equal(P.q(qd.id).status, 'open', 'and nothing else');
  });
});

// A repo's one finding speaks for every ticket there that can't start: it stays the owner's while one of
// them isn't on the list, whichever is older, and when all of them are.
for (const [name, older, newer] of [['the first id is the older', 'ch-31-ship', 'ch-32-ship'], ['the second id is the older', 'ch-32-ship', 'ch-31-ship']]) {
  test(`an unowned file stops two tickets a day apart: never off the owner's line; ${name}`, () => {
    const P = fixture(older === 'ch-31-ship' ? 'gap-a' : 'gap-b');
    const { old, g } = P.F;
    P.feature('shipping', P.ready('Shipping'));
    const add = (id, hours) => { const r = P.raw(['ticket', 'add', id, '--json', JSON.stringify({ title: `Part ${id}`, feature: 'shipping', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })], { hours }); assert.equal(r.status, 0, r.err); };
    add(older, 0);
    add(newer, 24);
    // component lines that own docs alone: the rest of main's files are unowned, so nothing new starts
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(was)[1];
    fs.writeFileSync(sf, was.replace(block, () => JSON.stringify({ ...JSON.parse(block), components: { ch: { owns: ['docs/**'] } } }, null, 2)));
    g(['add', '-A'], old); g(['commit', '-qm', 'component lines'], old); g(['push', '-q', 'origin', 'main'], old);
    const told = (hours, titles) => {
      P.metrics(hours - 1);
      const m = P.metrics(hours);
      for (const id of [older, newer]) assert.equal(json(P.raw(['moves', '--json'], { hours }).out).moves.find((x) => x.subject === `ticket:${id}`).move, 'cant-start');
      assert.deepEqual(P.stuck(hours).map((x) => x.title), titles, `the list at +${hours} h`);
      const u = m.unattended.find((x) => x.kind === 'unowned-files');
      assert.ok(u, JSON.stringify(m.unattended));
      assert.equal(u.stuck, undefined, `still the owner's at +${hours} h`);
      const h = P.hello(hours);
      const n = h.unattended.filter((x) => !x.stuck).length;
      assert.ok(h.pulse.attention.some((l) => l.startsWith(n === 1 ? 'A warning the supervisor' : `${n} warnings the supervisor`)), JSON.stringify(h.pulse.attention));
    };
    told(52, [`Part ${older}`]);
    told(80, [`Part ${older}`, `Part ${newer}`]);
  });
}
