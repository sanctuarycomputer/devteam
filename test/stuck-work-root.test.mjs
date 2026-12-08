// The kit's stuck-work digest (the rung above the supervisor) asks the owner only about work nobody
// has answered for, names each item's root and whose move is next, and isn't asked again for the
// same items. Three rules (stuckItems, stuckRoot, keepStuckDigest):
//   1. a wait explained for now (its own move finding set aside by ack, or the owner's Inbox Yes while
//      the finding reads as asked) is left out while that holds; nothing else explains one: a covering
//      finding's ack, an ack from before the move began, a finding-ack written by observe (outside the
//      ack budget), a worker's own;
//   2. each item names whose move is next and what it really waits on: a hold's open causes, by
//      title, each followed to the move that holds it;
//   3. membership decides what is raised: the digest records every item it covers (stuck_items), and
//      an item is raised only by the latest digest still open or answered that covers it, asked since
//      its move began. A withdrawn one raises nothing: its items only wait finding_ack_hours (a day at
//      most) from when it was asked. Wording, titles and counts never matter.
// Fixture projects drive the real CLI; time moves by hand-dated log lines and by runs whose Date.now
// is shifted forward, never by sleeping. Rule 1's conditions, rule 2's words and rule 3 over simulated
// months are also driven on the functions alone.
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
    // a stuck move's ack names its next step and a date: a day on
    ack: (id, hours, why) => P.raw(['ack', 'move-stalled', P.moveKey(id, hours), '--reason', why, '--next', 'ask the carrier', '--by', new Date(Date.now() + (hours + 24) * H).toISOString()], { hours }),
    holdOn: (id, hours, days) => { const r = P.raw(['ticket', 'hold', id, '--reason', 'waits for the carrier contract', '--for', 'external:the carrier contract', '--until', new Date(Date.now() + (hours + 24 * days) * H).toISOString().slice(0, 10)], { hours }); assert.equal(r.status, 0, r.err); },
    // the subjects a digest records, read from its lines in the log
    members: (qid) => { const dir = path.join(old, 'docs/devteam/run/log'); return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter((l) => l.includes(qid) && l.includes('"stuck_items"')).map((l) => JSON.parse(l).stuck_items)); },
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
  await t.test('the ack lapses (its --by date): the item reaches the owner', () => {
    // 25 h on: the ack is past its date, and the list changed past standing_high_hours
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
    // q3 covers both and is still open: an ack that lapses under it asks nothing more
    assert.equal(open[0].id, q3.id);
    for (const h of [L + 125, L + 225, L + 400]) {
      P.metrics(h);
      assert.deepEqual(P.open().map((q) => q.id), [q3.id], `at +${h} h: ${P.show()}`);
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

// A digest's item leaves, and one explained when it was asked comes back: it is asked about, whatever
// its title (review d F1, review c P3)
for (const [name, xt, yt] of [['one title', 'Print the label', 'Print the label'], ['a title that begins the other', 'Print the label', 'Print the label: on the new printer']]) {
  test(`an item explained when the digest was asked never takes the place of one that left: ${name}`, () => {
    const P = project(name === 'one title' ? 'twins' : 'prefix');
    P.feature('labels', P.ready('Labels'));
    P.ticket('ch-61-lab', 'labels', yt);
    P.ticket('ch-62-lab', 'labels', xt);
    for (const id of ['ch-61-lab', 'ch-62-lab']) P.holdToday(id);
    const L = pastToday(50);
    assert.equal(P.ack('ch-62-lab', L - 1, 'its own printer').status, 0);
    P.metrics(L);
    const [q1] = P.open();
    assert.ok(q1, P.show());
    assert.match(q1.question, /: 1 item waiting/);
    assert.deepEqual(P.members(q1.id), [['ticket:ch-61-lab']], 'an explained item is no member');
    P.holdOn('ch-61-lab', L + 1, 20);
    P.metrics(L + 1);
    assert.deepEqual(P.open(), [], P.show());
    // its ack lapsed: no digest ever covered it, so it is asked about at once
    P.metrics(L + 24);
    const [q2] = P.open();
    assert.ok(q2, P.show());
    assert.deepEqual(P.members(q2.id), [['ticket:ch-62-lab']]);
  });
}

test('an item explained when the digest was asked never takes a "+N more" place; members that don\'t fit the line follow it', () => {
  const P = project('more');
  P.feature('many', P.ready('Many'));
  const ids = Array.from({ length: 13 }, (_, i) => `ch-${i + 10}-many-${'parts-'.repeat(10)}end`);
  // ids and titles so long the question's own line has no room for the members
  for (const id of ids) { P.ticket(id, 'many', `Part ${id.slice(3, 5)} ${'of the long label run '.repeat(12)}`.trim()); P.holdToday(id); }
  const L = pastToday(50);
  const X = ids[0];
  assert.equal(P.ack(X, L - 1, 'its own printer').status, 0);
  P.metrics(L);
  const [q1] = P.open();
  assert.ok(q1, P.show());
  assert.match(q1.question, /: 12 items waiting/);
  assert.match(q1.context, /^- \+\d+ more$/m);
  const lists = P.members(q1.id);
  assert.deepEqual(lists, [[], ids.slice(1).map((id) => `ticket:${id}`)], 'its own line keeps an empty list, a set line the members');
  assert.equal(P.raw(['log-check']).status, 0, P.raw(['log-check']).err);
  // never in a view the owner reads
  for (const args of [['questions', '--all', '--json'], ['peek', 'q', q1.id, '--json'], ['record', q1.id, '--json'], ['search', 'stuck work label', '--json'], ['dashboard-data', '--json']]) { const r = P.raw(args); assert.equal(r.status, 0, r.err); assert.ok(!r.out.includes('stuck_items'), args.join(' ')); }
  // one counted but not named leaves; nothing new until X's ack lapses
  P.holdOn(ids.at(-1), L + 1, 20);
  P.metrics(L + 5);
  assert.deepEqual(P.open().map((q) => q.id), [q1.id], P.show());
  P.metrics(L + 26);
  const [q2] = P.open();
  assert.ok(q2 && q2.id !== q1.id, P.show());
  assert.ok(P.members(q2.id).flat().includes(`ticket:${X}`));
  // the owner's answer stands though the members came on a later line
  P.F.ok(P.F.old, ['answer', q2.id, 'Seen']);
  P.metrics(L + 40);
  assert.deepEqual([P.open(), P.digests().find((q) => q.id === q2.id).status], [[], 'answered'], P.show());
  // and to an older kit, which drops the field: the answer binds to the same question either way
  const dir = path.join(P.F.old, 'docs/devteam/run/log');
  for (const f of fs.readdirSync(dir).filter((x) => x.startsWith('supervisor-'))) {
    const ls = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => !(l.op === 'set' && l.stuck_items));
    fs.writeFileSync(path.join(dir, f), ls.map(({ stuck_items, ...l }) => line(l)).join(''));
  }
  assert.deepEqual(P.members(q2.id), []);
  assert.equal(P.digests().find((q) => q.id === q2.id).status, 'answered');
});

test('a question that blocks the item, asked and withdrawn, only delays the digest (review c P1)', () => {
  const P = project('blocks');
  P.feature('shipping', P.ready('Shipping'));
  P.ticket('ch-31-ship', 'shipping', 'Label printer');
  P.holdToday('ch-31-ship');
  const L = pastToday(50);
  P.metrics(L);
  const [q1] = P.open();
  assert.ok(q1, P.show());
  const since = P.move('ch-31-ship', L).since;
  const asked = P.raw(['ask', '--question', 'Which printer?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--blocks', 'ch-31-ship', '--stake', '1', '--urgency', '1'], { hours: L });
  assert.equal(asked.status, 0, asked.err);
  P.metrics(L);
  assert.deepEqual(P.open(), [], 'the owner\'s move now');
  const b = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => /Which printer/.test(x.question));
  const w = P.raw(['withdraw', b.id, '--reason', 'found out'], { hours: L + 1 });
  assert.equal(w.status, 0, w.err);
  assert.equal(P.move('ch-31-ship', L + 1).since, since, 'the same move again');
  P.metrics(L + 6);
  assert.deepEqual(P.open(), [], 'a day from when it was asked, not standing_high_hours');
  P.metrics(L + 25);
  const [q2] = P.open();
  assert.ok(q2 && q2.id !== q1.id, P.show());
  P.metrics(L + 500);
  assert.deepEqual(P.open().map((q) => q.id), [q2.id], P.show());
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
  const items = (obs, detail = 'A ticket: as asked', from = since) => {
    const ctx = vm.createContext({
      memo: (k, fn) => fn(), logObjects: () => obs, byTime: (a, b) => a.created_at.localeCompare(b.created_at),
      writerClass: (by) => (['supervisor', 'owner'].includes(by) ? by : 'ticket'),
      moveSetting: (k) => ({ finding_ack_hours: 24, next_move_stall_hours: 24 })[k], ACK_BY_MAX_DAYS: 7, DAY: 24 * H,
      // the owner's ruling as asked: its facts; rulingHolds compares them with the finding's detail
      ownerRuling: (o) => o.ruling ?? null, rulingHolds: (r, f) => !!r && r.facts === f.detail,
      moveFindings: (ms) => ms.map((x) => ({ kind: 'move-stalled', subject: `${x.subject} ${x.move}:${x.ref?.id ?? ''}`, detail })),
      waitCause: () => null, tickets: () => new Map(), Date: { parse: Date.parse, now: () => now }, Map, Set,
    });
    const fn = vm.runInContext(`${SRC.slice(i, j + 2)}\n;stuckItems`, ctx);
    return fn([{ ...m, since: from }], now).map((x) => x.subject);
  };
  const ack = (o) => ({ kind: 'finding-ack', source: 'ack', created_by: 'supervisor', subject: `move-stalled ${own}`, created_at: new Date(now - 2 * H).toISOString(), ...o });
  assert.deepEqual(items([]), ['ticket:ch-1-x'], 'nothing set aside: listed');
  assert.deepEqual(items([ack()]), [], 'the supervisor\'s ack, within its hours');
  for (const k of ['no-next-move', 'move-owed']) assert.deepEqual(items([ack({ subject: `${k} ${own}` })]), [], `its ${k} acked`);
  assert.deepEqual(items([ack({ created_by: 'owner' })]), [], 'the owner\'s ack --owner');
  assert.deepEqual(items([ack({ created_at: new Date(now - 25 * H).toISOString() })]), ['ticket:ch-1-x'], 'lapsed');
  assert.deepEqual(items([ack({ created_at: new Date(Date.parse(since) - H).toISOString() })]), ['ticket:ch-1-x'], 'from before the move began');
  const dated = (h, until) => ack({ created_at: new Date(now - h * H).toISOString(), until: new Date(now + until * H).toISOString() });
  assert.deepEqual(items([dated(30, 1)]), [], 'a dated ack, past finding_ack_hours and before its date');
  assert.deepEqual(items([dated(2, -1)]), ['ticket:ch-1-x'], 'a dated ack past its date');
  assert.deepEqual(items([dated(30, 24 * 30)].map((o) => ({ ...o, until: 'soon' }))), ['ticket:ch-1-x'], 'a date that can\'t be read');
  assert.deepEqual(items([dated(24 * 8, 24)], undefined, new Date(now - 24 * 20 * H).toISOString()), ['ticket:ch-1-x'], 'never more than 7 days, whatever its date says');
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

// The digest alone: its own text from devteam.mjs (STUCK_CLASS through keepStuckDigest) over a log in
// memory and a clock the test moves. run(moves) is one metrics run; digests() says what was asked: the
// items as the run saw them (truth), never read back from stuck_items.
function digestAlone() {
  const SRC = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs/devteam/scripts/devteam.mjs'), 'utf8');
  const i = SRC.indexOf("\nconst STUCK_CLASS = 'stuck-work';");
  const j = SRC.indexOf('\n}\n', SRC.indexOf('\nfunction keepStuckDigest(', i));
  assert.ok(i >= 0 && j > i, 'devteam.mjs defines STUCK_CLASS … keepStuckDigest');
  const S = { now: Date.parse('2026-12-01T00:00:00Z'), acks: [], qs: [], lines: 0, settings: { finding_ack_hours: 24, next_move_stall_hours: 24, standing_high_hours: 4 }, records: {} };
  let n = 0;
  let seen = [];
  const size = (f) => Buffer.byteLength(JSON.stringify(f)) + 160;
  const ctx = vm.createContext({
    Date: Object.assign(function () {}, { parse: Date.parse, now: () => S.now }), Map, Set, Buffer, console, process: { env: {} },
    DAY: 24 * H, ACK_BY_MAX_DAYS: 7, logCache: null, memo: (k, fn) => { if (S.memoAt !== S.acks.length) { S.memoAt = S.acks.length; S.memo = fn(); } return S.memo; }, // the ack index, the one memo here
    runPath: (x) => x, tryLock: (f, fn) => fn(),
    moveSetting: (k) => S.settings[k], previewProject: () => 'shop', tickets: () => new Map(), writerClass: (by) => by,
    waitCause: (ref) => { const [form, ...id] = ref.split(':'); return { form, id: id.join(':'), holder_subject: ref }; },
    ownerRuling: () => null, rulingHolds: () => false, moveFindings: () => [],
    logObjects: () => S.acks, logGet: (id) => S.qs.find((q) => q.id === id) ?? S.records[id],
    questions: () => S.qs.map((q) => ({ ...q, asked_at: new Date(q.at).toISOString() })),
    lineFits: (f) => size(f) <= 4096,
    appendLog: (f) => {
      S.lines++;
      assert.ok(size(f) <= 4096, 'a line the log would refuse');
      if (f.op !== 'set') { const q = { ...f, id: `q-${++n}`, at: S.now, status: 'open', updates: [], truth: seen }; S.qs.push(q); return q; }
      const q = S.qs.find((x) => x.id === f.id);
      const { type, op, id, ...set } = f;
      q.updates.push(set);
      return Object.assign(q, set);
    },
  });
  const { keep, line } = vm.runInContext(`${SRC.slice(i, j + 2)}\n;({ keep: keepStuckDigest, line: stuckLine })`, ctx);
  // truth: the subjects stuck and unexplained as the test itself holds them
  return { S, line, run: (moves, truth) => { seen = truth ?? moves.map((m) => m.subject); keep(moves); }, open: () => S.qs.filter((q) => q.status === 'open') };
}
const stuckMove = (id, since, o = {}) => ({ subject: `ticket:${id}`, move: 'start-worker', ref: null, title: 'Print the label', words: 'Start a worker', holder: 'supervisor', since: new Date(since).toISOString(), flag: 'stalled', quiet: null, via: null, ...o });

test('rule 2, alone: the owner is "you", and no slug or run id is read to them', () => {
  const D = digestAlone();
  D.S.records['q-9'] = { question: 'Which vault?' };
  const t0 = D.S.now - 60 * H;
  const wait = { causes: ['chore:tidy-up', 'chore:named', 'run:web:123456', 'pr:web#12', 'ticket:ch-1-own', 'ticket:ch-9-gone', 'goal:g-1', 'q:q-9', 'q:q-8'].map((ref) => ({ ref, state: 'open', words: `raw ${ref}` })) };
  D.run([stuckMove('ch-0-x', t0, { wait }), stuckMove('ch-1-own', t0, { title: 'Pick a vendor', holder: 'owner', words: 'Answer: which vendor?' }), { ...stuckMove('x', t0), subject: 'chore:named', title: 'Tidy the labels', holder: 'nobody', words: 'PR list unread', flag: null }]);
  const text = D.open()[0].context.split('\n\n')[0];
  assert.equal(text, '- Print the label: Start a worker (next move: the supervisor\'s, unchanged for 2 d); waits on a chore merges; waits on "Tidy the labels" merges: nobody\'s move, PR list unread; waits on a CI run; waits on PR #12; waits on "Pick a vendor" merges: your move, answer: which vendor?; waits on another ticket merges; waits on another goal; waits on your answer to "Which vault?"; waits on your answer to a question');
  assert.doesNotMatch(D.open()[0].context, /recorded why/);
});

test('rule 3, alone: wording flips and flaps of one item ask at most once a day; a new item asks at once', () => {
  const D = digestAlone();
  const t0 = D.S.now - 60 * H;
  // ten days, a run every 30 min: its words and title flip each run, and the list empties for 1 run in 4
  for (let k = 0; k < 480; k++, D.S.now += H / 2) D.run(k % 4 === 3 ? [] : [stuckMove('ch-1-x', t0, { title: `Post it ${k % 2}`, words: k % 2 ? 'Merge it' : 'Open or merge its PR' })]);
  const at = D.S.qs.map((q) => q.at);
  assert.equal(at.length, 10, 'one a day');
  assert.ok(at.every((t, k) => !k || t - at[k - 1] >= 24 * H));
  // words alone, the item always there: one ask, ever
  const W = digestAlone();
  for (let k = 0; k < 480; k++, W.S.now += H / 2) W.run([stuckMove('ch-1-x', t0, { words: `words ${k % 3}` })]);
  assert.equal(W.S.qs.length, 1);
  // withdrawn an hour ago: another item, a same-title one among them, is new and asked about at once, with the whole list
  const N = digestAlone();
  N.run([stuckMove('ch-1-x', t0)]); N.S.now += H; N.run([]);
  N.run([stuckMove('ch-1-x', t0)]);
  assert.equal(N.open().length, 0, 'the old one waits');
  N.run([stuckMove('ch-1-x', t0), stuckMove('ch-2-x', t0)]);
  assert.deepEqual([...N.open()[0].stuck_items], ['ticket:ch-1-x', 'ticket:ch-2-x']);
  // an open one that covers none of what is stuck now goes, though what is stuck only waits
  const O = digestAlone();
  O.run([stuckMove('ch-1-x', t0)]); O.S.now += H; O.run([]);
  O.run([stuckMove('ch-2-x', t0)]); O.S.now += H;
  O.run([stuckMove('ch-1-x', t0)]);
  assert.deepEqual(O.S.qs.map((q) => q.status), ['withdrawn', 'withdrawn']);
  // a long finding_ack_hours never makes the wait longer than a day
  const C = digestAlone();
  C.S.settings.finding_ack_hours = 500;
  C.run([stuckMove('ch-1-x', t0)]); C.run([]); C.S.now += 24 * H; C.run([stuckMove('ch-1-x', t0)]);
  assert.equal(C.open().length, 1);
});

test('rule 3, alone: a digest from an older kit, with no members recorded', () => {
  const from = (status, n = 1) => {
    const D = digestAlone();
    D.S.qs.push({ id: 'q-old', class: 'stuck-work', status, question: `Stuck work in shop: ${n} item${n === 1 ? '' : 's'} waiting more than 48 h`, context: '', at: D.S.now, updates: [] });
    return { D, a: stuckMove('ch-1-x', D.S.now - 60 * H), b: stuckMove('ch-2-x', D.S.now - 60 * H), late: stuckMove('ch-3-x', D.S.now - 40 * H) };
  };
  const ids = (D) => D.open().map((q) => q.id);
  let { D, a, b, late } = from('open');
  D.S.now += 30 * H; D.run([a]);
  assert.deepEqual(ids(D), ['q-old'], 'open: it stands');
  D.run([late]);
  assert.deepEqual(ids(D), ['q-1'], 'something not yet stuck when it was asked');
  ({ D, a, b } = from('open'));
  D.S.now += 30 * H; D.run([a, b]);
  assert.deepEqual(ids(D), ['q-1'], 'more than it counted');
  ({ D, a } = from('open'));
  D.S.now += 7 * 24 * H; D.run([a]);
  assert.deepEqual(ids(D), ['q-1'], 'a week old: never for good');
  for (const status of ['answered', 'withdrawn']) {
    ({ D, a } = from(status));
    D.S.now += 3 * H; D.run([a]);
    assert.deepEqual(ids(D), [], `${status}: standing_high_hours first`);
    D.S.now += H; D.run([a]);
    assert.deepEqual(ids(D), ['q-1'], `${status}: it raises nothing`);
    D.S.now += 900 * H; D.run([a]);
    assert.deepEqual(ids(D), ['q-1'], 'asked once');
  }
});

test('rule 3, alone: 600 items are all members, in lines the log takes', () => {
  const D = digestAlone();
  const all = Array.from({ length: 600 }, (_, k) => stuckMove(`ch-${k + 100}-a-rather-long-ticket-slug`, D.S.now - 60 * H));
  D.run(all);
  assert.ok(D.S.lines > 2 && D.S.lines < 12, `${D.S.lines} lines`);
  D.S.now += 900 * H; D.run(all);
  assert.equal(D.S.qs.length, 1, 'every one raised');
  // a part never written: what it held is asked about again
  D.S.qs[0].updates.splice(0, 1);
  D.run(all);
  assert.deepEqual(D.S.qs.map((q) => q.status), ['withdrawn', 'open']);
});

// The invariant, over 45 simulated days a seed: whatever the supervisor, the owner and the work do, an
// item stuck and unexplained without a break for longer than the gap (a day) is covered by a digest open
// or answered, asked since its move began. The test keeps its own truth of who is stuck and of what
// each digest covered.
test('rule 3, simulated: nothing stuck and unexplained for over a day is ever missing from the owner\'s question', () => {
  const GAP = 24 * H;
  const STEP = H;
  let checked = 0, asks = 0, withdrawn = 0, answered = 0, big = 0;
  for (let seed = 1; seed <= 12; seed++) {
    let r = seed * 7919;
    const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 2 ** 32; };
    const D = digestAlone();
    const { S } = D;
    const start = S.now;
    // few items (the list often empties) or many (most behind "+N more"); titles shared, or one beginning another
    const count = [1, 2, 4, 16, 30][seed % 5];
    const busy = count > 10 ? 0.004 : 0.02;
    const items = Array.from({ length: count }, (_, k) => ({ id: `ch-${k + 10}-x`, title: ['Print the label', 'Print the label', 'Print the label: on the new printer', `Part ${k}`][k % 4], since: start - 60 * H * rnd(), blocked: false, away: 0, acks: [], budget: 3, from: null }));
    for (; S.now < start + 45 * 24 * H; S.now += STEP) {
      for (const it of items) {
        if (rnd() < busy / 2) Object.assign(it, { since: S.now - 50 * H * rnd() * (rnd() < 0.3), budget: 3, blocked: false }); // moved on, stuck again later (now and then on a move that began before)
        if (rnd() < (it.blocked ? 0.2 : busy)) it.blocked = !it.blocked; // a --blocks question asked, then withdrawn: the same since
        if (rnd() < busy) it.away = S.now + STEP * Math.ceil(3 * rnd()); // a failed read, for a run or three
        if (it.budget && rnd() < busy) { // acked, until a date up to a week on
          it.budget--;
          const until = S.now + Math.ceil(rnd() * (rnd() < 0.5 ? 12 : 168)) * H;
          it.acks.push({ at: S.now, until });
          S.acks.push({ kind: 'finding-ack', source: 'ack', created_by: 'supervisor', subject: `move-stalled ticket:${it.id} start-worker:`, created_at: new Date(S.now).toISOString(), until: new Date(until).toISOString() });
        }
      }
      if (rnd() < 0.01) for (const q of D.open()) { q.status = 'answered'; answered++; }
      const isStuck = (it) => !it.blocked && S.now >= it.away && S.now - it.since > 48 * H;
      const due = items.filter((it) => isStuck(it) && !it.acks.some((a) => a.at >= it.since && S.now < a.until));
      if (due.length > 10) big++;
      D.run(items.filter((it) => S.now >= it.away).map((it) => stuckMove(it.id, it.since, { title: it.title, words: rnd() < 0.5 ? 'Merge it' : 'Open or merge its PR', holder: it.blocked ? 'owner' : 'supervisor', flag: it.blocked ? 'waiting' : 'stalled' })), due.map((it) => `ticket:${it.id}`));
      for (const it of items) {
        if (!due.includes(it)) { it.from = null; continue; }
        if (it.from === null || it.was !== it.since) { it.from = S.now; it.was = it.since; }
        if (S.now - it.from <= GAP) continue;
        checked++;
        assert.ok(S.qs.some((q) => ['open', 'answered'].includes(q.status) && q.at >= it.since && q.truth.includes(`ticket:${it.id}`)), `seed ${seed}, ${it.id} at +${(S.now - start) / H} h: stuck since +${(it.from - start) / H} h, in no open or answered digest`);
      }
      assert.ok(D.open().length <= 1, 'one open at a time');
    }
    asks += S.qs.length;
    withdrawn += S.qs.filter((q) => q.status === 'withdrawn').length;
  }
  console.log(`simulated 12 x 45 days: ${checked} item-runs checked, ${asks} asked, ${withdrawn} withdrawn, ${answered} answered, ${big} runs with over 10 items`);
  assert.ok(checked > 10000 && withdrawn > 50 && answered > 20 && big > 1000, 'the simulation reaches what it is for');
});
