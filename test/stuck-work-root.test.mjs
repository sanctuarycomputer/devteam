// The kit's stuck-work digest (the rung above the supervisor) asks the owner only about work nobody
// has answered for, names each item's root and whose move is next, and isn't asked again for the
// same items. Three rules (stuckItems, stuckRoot, keepStuckDigest):
//   1. a wait the supervisor has explained (its own move finding set aside by ack, or the owner's
//      Inbox Yes while the finding reads as asked) is left out while that holds; nothing else
//      explains one: a covering finding's ack, an ack from before the move began, a finding-ack
//      written by observe (outside the ack budget), a worker's own;
//   2. each item names whose move is next and what it really waits on: a hold's open causes, by
//      title, each followed to the move that holds it;
//   3. the same items, named by title in the last digest (open, answered, or withdrawn) in the same
//      stretch of being stuck, are not asked again, however their words read now; but an item
//      explained after that digest was asked counts as new once the explanation lapses, so an ack
//      only ever postpones the owner's question, never ends it.
// Fixture projects drive the real CLI; time moves by hand-dated log lines and by runs whose Date.now
// is shifted forward, never by sleeping. Rule 1's conditions are also driven on stuckItems alone.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const first = (s) => s.split('\n')[0].trim();
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

function project(name, settings = null) {
  const F = fleetFixture(`swr-${name}`);
  const { old, ok } = F;
  if (settings) {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"forge": "git"', `"forge": "git", ${Object.entries(settings).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}`));
    F.g(['add', '-A'], old); F.g(['commit', '-qm', 'settings'], old); F.g(['push', '-q', 'origin', 'main'], old);
  }
  const sup = (args) => ok(old, args, SUP);
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  let O = null;
  const origin = () => (O ??= first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'])));
  const P = {
    F, sup,
    raw: (args, { hours = 0, role = SUP } = {}) => {
      const e = { ...F.env(role), ...(hours ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${hours * H};`)}` } : {}) };
      const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: e, encoding: 'utf8' });
      return { status: r.status, out: r.stdout, err: r.stderr };
    },
    ready: (title) => {
      const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', `Does ${title} hold?`, '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', origin()]));
      sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
      ok(old, ['goal', 'decide', G, 'approve', '--force']);
      return G;
    },
    feature: (slug, G) => sup(['feature', 'add', slug, '--json', JSON.stringify({ title: `Feature ${slug}`, goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: `${slug.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]),
    ticket: (id, feature, title, deps = []) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title, feature, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: deps, touches: [`${id}/**`], done_when: ['its check passes in CI'] })]),
    // held, reviewed today: past the date (the day after it, UTC) their move is the supervisor's own
    holdToday: (id) => sup(['ticket', 'hold', id, '--reason', 'waits for the carrier contract', '--for', 'external:the carrier contract', '--until', new Date().toISOString().slice(0, 10)]),
    move: (id, hours = 0) => { const m = json(P.raw(['moves', '--json'], { hours }).out).moves.find((x) => x.subject === `ticket:${id}`); assert.ok(m, id); return m; },
    // the finding subject of a ticket's move, as metrics prints it (move-stalled <subject>)
    moveKey: (id, hours = 0) => { const m = P.move(id, hours); return `${m.subject} ${m.move}:${m.ref?.id ?? ''}`; },
    ack: (id, hours, why) => P.raw(['ack', 'move-stalled', P.moveKey(id, hours), '--reason', why], { hours }),
    metrics: (hours = 0) => { const r = P.raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out); },
    digests: () => json(ok(old, ['questions', '--all', '--json'])).filter((q) => q.class === 'stuck-work'),
    open: () => P.digests().filter((q) => q.status === 'open'),
    show: () => JSON.stringify(P.digests().map((q) => [q.id, q.status, q.question, q.context.split('\n\n')[0]])),
    // a line in the supervisor's log as the kit would have written it, at a time of the test's choosing
    hand: (o, atMs) => {
      const d = new Date(atMs);
      const dir = path.join(old, 'docs/devteam/run/log');
      const id = `o-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', ...o, id, at: d.toISOString(), by: 'supervisor' }));
      return id;
    },
  };
  projects.push(P);
  return P;
}
// hours from now to its hold date's end (the day after today, UTC), and more past it
const pastToday = (more) => Math.ceil((Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`) + 24 * H - Date.now()) / H) + more;

test('an ack only postpones the owner\'s question: a lapsed or spent explanation reaches the owner again, for days', async (t) => {
  const P = project('ack');
  const G = P.ready('Shipping');
  P.feature('shipping', G);
  P.ticket('ch-31-ship', 'shipping', 'Label printer');
  P.ticket('ch-32-ship', 'shipping', 'Tracking page');
  for (const id of ['ch-31-ship', 'ch-32-ship']) P.holdToday(id);
  const L = pastToday(50);
  const acked = (id, hours, why) => { const r = P.ack(id, hours, why); assert.equal(r.status, 0, r.err); };
  await t.test('acked with a reason: only the other item is listed; a worker\'s finding-ack, or the supervisor\'s written by observe, explains nothing', () => {
    acked('ch-31-ship', L, 'the carrier signs on Friday');
    const subj = `move-stalled ${P.moveKey('ch-32-ship', L)}`;
    const w = P.raw(['observe', '--kind', 'finding-ack', '--subject', subj, '--detail', 'mine can wait'], { hours: L, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-32-ship' } });
    assert.equal(w.status, 0, w.err);
    const s = P.raw(['observe', '--kind', 'finding-ack', '--subject', subj, '--detail', 'set aside outside the budget'], { hours: L });
    assert.equal(s.status, 0, s.err);
    P.metrics(L);
    const [q] = P.open();
    assert.ok(q, P.show());
    assert.match(q.question, /: 1 item waiting/);
    assert.match(q.context, /^- Tracking page: /m);
    assert.ok(!q.context.includes('Label printer'), q.context);
  });
  let q2;
  await t.test('the ack lapses (finding_ack_hours): the item reaches the owner', () => {
    // 25 h on: the ack is past its 24 h, and the list changed past standing_high_hours
    P.metrics(L + 25);
    const open = P.open();
    assert.equal(open.length, 1, P.show());
    [q2] = open;
    assert.match(q2.question, /: 2 items waiting/);
    assert.match(q2.context, /^- Label printer: /m);
  });
  await t.test('both acked: nothing stuck, the digest withdrawn', () => {
    acked('ch-31-ship', L + 25, 'the carrier moved it to Monday');
    acked('ch-32-ship', L + 25, 'the same contract');
    P.metrics(L + 25);
    assert.deepEqual(P.open(), []);
    assert.equal(P.digests().find((q) => q.id === q2.id)?.status, 'withdrawn');
  });
  let q3;
  await t.test('both acks lapse, the same two items still stuck: the owner is asked again (the withdrawal was the acks\', not the owner\'s)', () => {
    const m = P.metrics(L + 50);
    assert.ok(m.findings.some((f) => f.kind === 'move-stalled' && f.subject.startsWith('ticket:ch-31-ship ')), 'still stuck, and the supervisor still told');
    const open = P.open();
    assert.equal(open.length, 1, P.show());
    [q3] = open;
    assert.notEqual(q3.id, q2.id);
    assert.match(q3.question, /: 2 items waiting/);
  });
  let q4;
  await t.test('acked through the budget: refused; observe\'s finding-ack hides nothing; the other item\'s ack only shrinks the list', () => {
    // the tracking page's two observe lines and its ack are its three set-asides
    const refused = P.ack('ch-32-ship', L + 50, 'once more');
    assert.notEqual(refused.status, 0, 'past ack_budget');
    assert.match(refused.err, /ack_budget/);
    const o = P.raw(['observe', '--kind', 'finding-ack', '--subject', `move-stalled ${P.moveKey('ch-32-ship', L + 50)}`, '--detail', 'past the budget'], { hours: L + 50 });
    assert.equal(o.status, 0, o.err);
    acked('ch-31-ship', L + 50, 'the carrier is late again');
    P.metrics(L + 50);
    assert.deepEqual(P.open().map((q) => q.id), [q3.id], P.show());
  });
  await t.test('every ack spent and lapsed: the owner holds the question, for days, asked no more often', () => {
    assert.notEqual(P.ack('ch-31-ship', L + 75, 'a fourth').status, 0, 'past ack_budget');
    P.metrics(L + 75);
    const open = P.open();
    assert.equal(open.length, 1, P.show());
    // the label printer was explained after q3 was asked: back, it is new, so asked again with both
    [q4] = open;
    assert.notEqual(q4.id, q3.id);
    assert.match(q4.question, /: 2 items waiting/);
    for (const h of [L + 125, L + 225, L + 400]) {
      P.metrics(h);
      assert.deepEqual(P.open().map((q) => q.id), [q4.id], `at +${h} h: ${P.show()}`);
    }
  });
});

test('the owner\'s Inbox Yes explains a wait for its days, only while the finding reads as when asked', async (t) => {
  const P = project('yes');
  const G = P.ready('Billing');
  P.feature('billing', G);
  P.ticket('ch-51-bill', 'billing', 'Invoice export');
  P.holdToday('ch-51-bill');
  const L = pastToday(50);
  let q1;
  await t.test('asked; the owner says Yes to setting its finding aside: withdrawn, and still left out past finding_ack_hours', () => {
    P.metrics(L);
    [q1] = P.open();
    assert.ok(q1, P.show());
    const asked = P.raw(['ask', '--acks', `move-stalled ${P.moveKey('ch-51-bill', L)}`, '--for-days', '10', '--question', 'Set the invoice export\'s stall aside while the carrier signs?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'the carrier'], { hours: L });
    assert.equal(asked.status, 0, asked.err);
    const qa = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => x.acks);
    assert.ok(qa, asked.out);
    const yes = P.raw(['answer', qa.id, '--choice', 'Yes'], { hours: L, role: {} });
    assert.equal(yes.status, 0, yes.err);
    assert.match(yes.out, /set aside for 10 day/);
    P.metrics(L);
    assert.deepEqual(P.open(), [], P.show());
    P.metrics(L + 30);
    assert.deepEqual(P.open(), [], P.show());
  });
  await t.test('the finding changes (its title, so its words): the Yes no longer covers it, and it is asked again', () => {
    const r = P.raw(['ticket', 'set', 'ch-51-bill', '--json', JSON.stringify({ title: 'Invoice export to the carrier' })], { hours: L + 31 });
    assert.equal(r.status, 0, r.err);
    P.metrics(L + 31);
    const [q] = P.open();
    assert.ok(q && q.id !== q1.id, P.show());
    assert.match(q.context, /^- Invoice export to the carrier: /m);
  });
});

test('each item names whose move is next and what it waits on, by title; new words for the same items ask nothing', async (t) => {
  const P = project('root');
  const G = P.ready('Secrets');
  P.feature('secrets', G);
  P.ticket('ch-40-sec', 'secrets', 'Issue the vendor key');
  P.ticket('ch-41-sec', 'secrets', 'Rotate the API key', ['ch-40-sec']);
  P.ticket('ch-42-sec', 'secrets', 'Post the new secret');
  P.ticket('ch-43-sec', 'secrets', 'Retire the old key');
  // a question the owner has answered: a closed cause, never listed
  const asked = P.raw(['ask', '--question', 'Which vault holds the new key?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--goal', G, '--stake', '1', '--urgency', '1']);
  assert.equal(asked.status, 0, asked.err);
  const qv = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => /vault/.test(x.question))?.id;
  assert.ok(qv, asked.out);
  P.F.ok(P.F.old, ['answer', qv, '--choice', 'Yes']);
  // the rotation waits in line behind the vendor key, which waits on the supervisor to start it; the
  // secret's PR is held for the rotation and the answered question, reviewed today; the old key is
  // held for the vendor key itself, its own root
  const today = new Date().toISOString().slice(0, 10);
  P.sup(['ticket', 'hold', 'ch-42-sec', '--reason', 'posts the key the rotation makes', '--for', 'ch-41-sec', qv, '--until', today, '--whole', 'the key and its vault go together']);
  P.sup(['ticket', 'hold', 'ch-43-sec', '--reason', 'retires once the vendor key is out', '--for', 'ch-40-sec', '--until', today]);
  const later = pastToday(50);
  let q;
  await t.test('a held item names its open causes by title, followed down their line to the root move', () => {
    P.metrics(later);
    [q] = P.open();
    assert.ok(q, P.show());
    // the rotation waits in line (copied from its root): never an item of its own
    assert.match(q.question, /: 3 items waiting/);
    assert.ok(!/^- Rotate the API key/m.test(q.context), q.context);
    assert.match(q.context, /^- Post the new secret: Its hold date passed on .+ \(next move: the supervisor's, unchanged for \d+ \w+\); waits on "Rotate the API key" merges, behind "Issue the vendor key": the supervisor's move, start a worker$/m);
    assert.match(q.context, /^- Retire the old key: Its hold date passed on .+ \(next move: the supervisor's, unchanged for \d+ \w+\); waits on "Issue the vendor key" merges: the supervisor's move, start a worker$/m);
    assert.match(q.context, /^- Issue the vendor key: Start a worker \(next move: the supervisor's, unchanged for \d+ \w+\); a goal waits on it: "Secrets"$/m);
    assert.doesNotMatch(q.context, /ch-4\d-sec|q-\d|ticket:|goal:/, 'no raw ids');
    assert.doesNotMatch(q.context, /vault/, 'an answered cause is not listed');
  });
  await t.test('the root moves on: the held items read differently, nothing is asked again', () => {
    // the vendor key now held, a known wait, so it leaves the list; past standing_high_hours
    const off = new Date(Date.now() + (later + 24 * 10) * H).toISOString().slice(0, 10);
    const r = P.raw(['ticket', 'hold', 'ch-40-sec', '--reason', 'waits for the vendor', '--for', 'external:the vendor key', '--until', off], { hours: later });
    assert.equal(r.status, 0, r.err);
    const m = P.metrics(later + 5);
    assert.ok(!m.findings.some((f) => f.subject.startsWith('ticket:ch-40-sec ')), 'the vendor key is no longer stuck');
    assert.match(json(P.raw(['moves', '--json'], { hours: later + 5 }).out).moves.find((x) => x.subject === 'ticket:ch-42-sec').wait.causes[0].ref, /ch-41-sec/);
    assert.deepEqual(P.digests().map((x) => [x.id, x.status]), [[q.id, 'open']]);
  });
});

test('two items with one title need two lines: one explained when the other was asked is new once its ack lapses', () => {
  const P = project('twins');
  const G = P.ready('Labels');
  P.feature('labels', G);
  P.ticket('ch-61-lab', 'labels', 'Print the label');
  P.ticket('ch-62-lab', 'labels', 'Print the label');
  for (const id of ['ch-61-lab', 'ch-62-lab']) P.holdToday(id);
  const L = pastToday(50);
  // set aside before the digest is first asked: the digest names only the other
  assert.equal(P.ack('ch-62-lab', L - 1, 'its own printer').status, 0);
  P.metrics(L);
  const [q1] = P.open();
  assert.ok(q1, P.show());
  assert.match(q1.question, /: 1 item waiting/);
  P.metrics(L + 25);
  const [q2] = P.open();
  assert.ok(q2 && q2.id !== q1.id, P.show());
  assert.match(q2.question, /: 2 items waiting/);
});

test('a list emptied with no ack (the stall hours raised for a while) and back with the same items asks nothing new', () => {
  const P = project('flap');
  const G = P.ready('Pickup');
  P.feature('pickup', G);
  P.ticket('ch-81-pick', 'pickup', 'Pickup slot');
  P.holdToday('ch-81-pick');
  const L = pastToday(50);
  const sf = path.join(P.F.old, 'docs/devteam/project/settings.md');
  const text = fs.readFileSync(sf, 'utf8');
  const settle = (s, why) => { fs.writeFileSync(sf, s); P.F.g(['add', '-A'], P.F.old); P.F.g(['commit', '-qm', why], P.F.old); P.F.g(['push', '-q', 'origin', 'main'], P.F.old); };
  P.metrics(L);
  const [q1] = P.open();
  assert.ok(q1, P.show());
  settle(text.replace('"forge": "git"', '"forge": "git", "next_move_stall_hours": 500'), 'stall hours up');
  P.metrics(L + 1);
  assert.deepEqual(P.open(), [], P.show());
  assert.equal(P.digests().find((q) => q.id === q1.id)?.status, 'withdrawn');
  settle(text, 'stall hours back');
  P.metrics(L + 6);
  assert.deepEqual(P.open(), [], P.show());
  assert.deepEqual(P.digests().map((q) => q.id), [q1.id]);
});

test('an ack from before the move began explains nothing', () => {
  // a long ack window, so the earlier ack would still hold if it counted
  const P = project('before', { finding_ack_hours: 200 });
  const G = P.ready('Returns');
  P.feature('returns', G);
  P.ticket('ch-71-ret', 'returns', 'Return label');
  P.holdToday('ch-71-ret');
  const L = pastToday(50);
  const m = P.move('ch-71-ret', L);
  // an ack of this very finding an hour before this move began (an earlier review of the same hold)
  P.hand({ source: 'ack', kind: 'finding-ack', subject: `move-stalled ${m.subject} ${m.move}:${m.ref?.id ?? ''}`, detail: 'an earlier stretch', source_ref: 'metrics:x' }, Date.parse(m.since) - H);
  P.metrics(L);
  const [q] = P.open();
  assert.ok(q, P.show());
  assert.match(q.context, /^- Return label: /m);
});

// stuckItems alone: its own text from devteam.mjs (MOVE_FINDING_KINDS through stuckItems), run with
// stand-ins for what it reads, so each condition of rule 1 is driven directly.
test('rule 1, alone: what explains a stalled move and what doesn\'t', () => {
  const SRC = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs/devteam/scripts/devteam.mjs'), 'utf8');
  const i = SRC.indexOf('\nconst MOVE_FINDING_KINDS');
  const j = SRC.indexOf('\n}\n', SRC.indexOf('\nfunction stuckItems(', i));
  assert.ok(i >= 0 && j > i, 'devteam.mjs defines MOVE_FINDING_KINDS … stuckItems');
  const now = Date.parse('2026-12-08T12:00:00Z');
  const since = new Date(now - 60 * H).toISOString();
  const m = { subject: 'ticket:ch-1-x', move: 'start-worker', ref: null, title: 'A ticket', words: 'Start a worker', holder: 'supervisor', since, flag: 'stalled', quiet: null, via: null, covered_by: [{ kind: 'stale-worker', subject: 'ch-1-x' }, { kind: 'idle-capacity', subject: '*' }] };
  const own = 'ticket:ch-1-x start-worker:';
  const items = (obs, detail = 'A ticket: as asked') => {
    const ctx = vm.createContext({
      memo: (k, fn) => fn(), logObjects: () => obs, byTime: (a, b) => a.created_at.localeCompare(b.created_at),
      writerClass: (by) => (['supervisor', 'owner'].includes(by) ? by : 'ticket'),
      moveSetting: (k) => ({ finding_ack_hours: 24, next_move_stall_hours: 24 })[k],
      // the owner's ruling as asked: its facts; rulingHolds compares them with the finding's detail
      ownerRuling: (o) => o.ruling ?? null, rulingHolds: (r, f) => !!r && r.facts === f.detail,
      moveFindings: (ms) => ms.map((x) => ({ kind: 'move-stalled', subject: `${x.subject} ${x.move}:${x.ref?.id ?? ''}`, detail })),
      waitCause: () => null, tickets: () => new Map(), Date: { parse: Date.parse, now: () => now }, Map, Set,
    });
    const fn = vm.runInContext(`${SRC.slice(i, j + 2)}\n;stuckItems`, ctx);
    return fn([m], now).map((x) => x.subject);
  };
  const ack = (o) => ({ kind: 'finding-ack', source: 'ack', created_by: 'supervisor', subject: `move-stalled ${own}`, created_at: new Date(now - 2 * H).toISOString(), ...o });
  assert.deepEqual(items([]), ['ticket:ch-1-x'], 'nothing set aside: listed');
  assert.deepEqual(items([ack()]), [], 'the supervisor\'s ack, within its hours');
  for (const k of ['no-next-move', 'move-owed']) assert.deepEqual(items([ack({ subject: `${k} ${own}` })]), [], `its ${k} acked`);
  assert.deepEqual(items([ack({ created_by: 'owner' })]), [], 'the owner\'s ack --owner');
  assert.deepEqual(items([ack({ created_at: new Date(now - 25 * H).toISOString() })]), ['ticket:ch-1-x'], 'lapsed');
  assert.deepEqual(items([ack({ created_at: new Date(Date.parse(since) - H).toISOString() })]), ['ticket:ch-1-x'], 'from before the move began');
  assert.deepEqual(items([ack({ source: 'observe' })]), ['ticket:ch-1-x'], 'observe\'s finding-ack: outside the budget');
  assert.deepEqual(items([ack({ created_by: 'ch-1-x' })]), ['ticket:ch-1-x'], 'a worker\'s');
  assert.deepEqual(items([ack({ subject: 'stale-worker ch-1-x' })]), ['ticket:ch-1-x'], 'a covering finding\'s ack does not set the move aside');
  const yes = (o) => ack({ source: 'question', created_by: 'owner', created_at: new Date(now - 30 * H).toISOString(), ruling: { facts: 'A ticket: as asked' }, ...o });
  assert.deepEqual(items([yes()]), [], 'the owner\'s Yes, past finding_ack_hours, while it reads as asked');
  assert.deepEqual(items([yes()], 'A ticket: reads otherwise'), ['ticket:ch-1-x'], 'the finding changed since the Yes');
  assert.deepEqual(items([yes({ ruling: null })]), ['ticket:ch-1-x'], 'a Yes no longer standing');
  assert.deepEqual(items([yes({ created_by: 'supervisor' })]), ['ticket:ch-1-x'], 'a question-sourced ack only the owner writes');
  assert.deepEqual(items([yes({ subject: `move-owed ${own}` })]), ['ticket:ch-1-x'], 'a Yes to another finding of the move');
});
