// The kit's stuck-work digest (the rung above the supervisor) asks the owner only about work nobody
// has answered for, names each item's root and whose move is next, and isn't asked again for the
// same items. Three rules (stuckItems, stuckRoot, keepStuckDigest):
//   1. a wait the supervisor has explained (its move finding acked, while the ack holds) is left out;
//   2. each item names whose move is next and what it really waits on: a hold's open causes, each
//      followed to the move that holds it;
//   3. the same items, named by title in the last digest (open, answered, or withdrawn when it
//      emptied) in the same stretch of being stuck, are not asked again, however their words read now.
// Fixture projects drive the real CLI; time moves by hand-dated log lines and by runs whose Date.now
// is shifted forward, never by sleeping.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const first = (s) => s.split('\n')[0].trim();
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

function project(name) {
  const F = fleetFixture(`swr-${name}`);
  const { old, ok } = F;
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
    // the finding subject of a ticket's move, as metrics prints it (move-stalled <subject>)
    moveKey: (id, hours = 0) => { const m = json(P.raw(['moves', '--json'], { hours }).out).moves.find((x) => x.subject === `ticket:${id}`); assert.ok(m, id); return `${m.subject} ${m.move}:${m.ref?.id ?? ''}`; },
    metrics: (hours = 0) => { const r = P.raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out); },
    digests: () => json(ok(old, ['questions', '--all', '--json'])).filter((q) => q.class === 'stuck-work'),
    open: () => P.digests().filter((q) => q.status === 'open'),
  };
  projects.push(P);
  return P;
}

test('a wait the supervisor has explained is left out while the ack holds; the same item back is not asked again', async (t) => {
  const P = project('ack');
  const G = P.ready('Shipping');
  P.feature('shipping', G);
  P.ticket('ch-31-ship', 'shipping', 'Label printer');
  P.ticket('ch-32-ship', 'shipping', 'Tracking page');
  // both held, reviewed today: past the date their move is the supervisor's own, with its own finding
  const today = new Date().toISOString().slice(0, 10);
  for (const id of ['ch-31-ship', 'ch-32-ship']) P.sup(['ticket', 'hold', id, '--reason', 'waits for the carrier contract', '--for', 'external:the carrier contract', '--until', today]);
  const L = Math.ceil((Date.parse(`${today}T00:00:00Z`) + 24 * H - Date.now()) / H) + 50;
  const ack = (id, hours, why) => { const r = P.raw(['ack', 'move-stalled', P.moveKey(id, hours), '--reason', why], { hours }); assert.equal(r.status, 0, r.err); };
  await t.test('acked with a reason: only the other item is listed; a worker\'s own set-aside explains nothing', () => {
    ack('ch-31-ship', L, 'the carrier signs on Friday');
    const w = P.raw(['observe', '--kind', 'finding-ack', '--subject', `move-stalled ${P.moveKey('ch-32-ship', L)}`, '--detail', 'mine can wait'], { hours: L, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-32-ship' } });
    assert.equal(w.status, 0, w.err);
    P.metrics(L);
    const [q] = P.open();
    assert.ok(q, JSON.stringify(P.digests()));
    assert.match(q.question, /: 1 item waiting/);
    assert.match(q.context, /^- Tracking page: /m);
    assert.ok(!q.context.includes('Label printer'), q.context);
  });
  let q2;
  await t.test('the ack lapses (finding_ack_hours): the item reaches the owner', () => {
    // 25 h on: the ack is past its 24 h, and the list changed past standing_high_hours
    P.metrics(L + 25);
    const open = P.open();
    assert.equal(open.length, 1, JSON.stringify(P.digests()));
    [q2] = open;
    assert.match(q2.question, /: 2 items waiting/);
    assert.match(q2.context, /^- Label printer: /m);
  });
  await t.test('both acked: nothing stuck, the digest withdrawn', () => {
    ack('ch-31-ship', L + 25, 'the carrier moved it to Monday');
    ack('ch-32-ship', L + 25, 'the same contract');
    P.metrics(L + 25);
    assert.deepEqual(P.open(), []);
    assert.equal(P.digests().find((q) => q.id === q2.id)?.status, 'withdrawn');
  });
  await t.test('both acks lapse, the same two items still stuck: not asked again', () => {
    const m = P.metrics(L + 50);
    assert.ok(m.findings.some((f) => f.kind === 'move-stalled' && f.subject.startsWith('ticket:ch-31-ship ')), 'still stuck, and the supervisor still told');
    assert.deepEqual(P.open(), [], JSON.stringify(P.digests().map((q) => [q.id, q.status, q.question])));
    assert.equal(P.digests().at(-1).id, q2.id);
  });
});

test('each item names whose move is next and what it waits on; new words for the same items ask nothing', async (t) => {
  const P = project('root');
  const G = P.ready('Secrets');
  P.feature('secrets', G);
  P.ticket('ch-40-sec', 'secrets', 'Issue the vendor key');
  P.ticket('ch-41-sec', 'secrets', 'Rotate the API key', ['ch-40-sec']);
  P.ticket('ch-42-sec', 'secrets', 'Post the new secret');
  // the rotation waits in line behind the vendor key, which waits on the supervisor to start it; the
  // secret's PR is held for the rotation, reviewed today
  const today = new Date().toISOString().slice(0, 10);
  P.sup(['ticket', 'hold', 'ch-42-sec', '--reason', 'posts the key the rotation makes', '--for', 'ch-41-sec', '--until', today]);
  // its hold date gone by (the day after it, UTC) and 50 h more: all past twice the stall hours
  const later = Math.ceil((Date.parse(`${today}T00:00:00Z`) + 24 * H - Date.now()) / H) + 50;
  let q;
  await t.test('the held item names its cause, followed down its line to the root move, the supervisor\'s', () => {
    P.metrics(later);
    [q] = P.open();
    assert.ok(q, JSON.stringify(P.digests()));
    // the rotation waits in line (copied from its root): never an item of its own
    assert.match(q.question, /: 2 items waiting/);
    assert.ok(!q.context.includes('Rotate the API key'), q.context);
    assert.match(q.context, /^- Post the new secret: Its hold date passed on .+ \(next move: the supervisor's, unchanged for \d+ \w+\); waits on ch-41-sec merges, behind "Issue the vendor key": the supervisor's move, start a worker$/m);
    assert.match(q.context, /^- Issue the vendor key: Start a worker \(next move: the supervisor's, unchanged for \d+ \w+\); a goal waits on it: "Secrets"$/m);
  });
  await t.test('the root moves on: the held item reads differently, nothing is asked again', () => {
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
