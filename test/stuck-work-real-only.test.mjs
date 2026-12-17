// The Stuck work list names only real waits (kit-1692; design "No ticket waits on something that
// isn't real" §6). A stalled move about a ticket whose every wait is artificial (wait-class@1) is the
// supervisor's to rule on, so the Overview's list (dashboard-data's stuck_work) leaves it off until its
// oldest artificial wait is ARTIFICIAL_STUCK_DAYS (3) days past its since; then it is listed, its root
// worded as the ruling left unmade. A ticket with a real wait, and a move about no ticket, are listed as
// before, and so is a move its artificial waits don't explain (a worker's word, kit-1692 final-1),
// while a resolved hold's release is held back as a fix-dependency is;
// `moves` lists the artificial ticket's move throughout. The Overview's pulse line keeps its timing: the
// move's warning is on it until 48 h, as on main, and off it from then on. A fixture project drives the
// real CLI, with time moved by runs whose Date.now is shifted forward (never by sleeping).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { H, json, project } from './lib/stuck-work.mjs';

const DAY = 24 * H;

test('a ticket that waits only artificially is listed only once its oldest artificial wait is 3 days old', async (t) => {
  const P = project('real-only');
  P.feature('labels', P.ready('Labels'));
  // the label's own goal, which waits on it
  P.feature('stickers', P.ready('Stickers'));
  // a goal with no plan: its move (the supervisor's) is about no ticket
  P.ready('Receipts');
  P.ticket('ch-60-old', 'stickers', 'Old label printer');
  P.ticket('ch-61-new', 'labels', 'New label printer');
  P.ticket('ch-62-base', 'labels', 'Set up the printer');
  // the label waits only on a superseded dependency (artificial); the receipt on it and on an open one (real)
  P.ticket('ch-63-art', 'stickers', 'Print the label', ['ch-60-old']);
  P.ticket('ch-64-real', 'labels', 'Print the receipt', ['ch-60-old', 'ch-62-base']);
  // the tag waits only on the superseded dependency too, but its stalled move is its worker's word,
  // which no artificial wait explains: listed as before
  P.ticket('ch-65-word', 'labels', 'Print the tag', ['ch-60-old']);
  P.sup(['ticket', 'set', 'ch-60-old', '--json', JSON.stringify({ superseded_by: 'ch-61-new' })]);
  const WORD = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-65-word' };
  for (const ph of ['spec', 'plan', 'awaiting-word']) { const r = P.raw(['phase', ph], { role: WORD }); assert.equal(r.status, 0, r.err); }
  const waits = json(P.raw(['waits', '--json']).out).tickets;
  const art = waits.find((x) => x.id === 'ch-63-art');
  assert.deepEqual([art.artificial, art.waits.map((w) => w.kind)], [true, ['superseded-edge']], 'the label waits only artificially');
  assert.equal(waits.find((x) => x.id === 'ch-64-real').artificial, false, 'the receipt has a real wait');
  const tag = waits.find((x) => x.id === 'ch-65-word');
  assert.deepEqual([tag?.artificial, tag?.waits.map((w) => w.kind)], [true, ['superseded-edge']], 'the tag waits only artificially');
  // its oldest artificial wait's since, and hours from now to a time that far past it
  const since = Date.parse(art.waits[0].since);
  const at = (h) => (since + h * H - Date.now()) / H;
  const listed = (hours) => new Map(P.stuck(hours).map((x) => [x.subject, x]));
  const moveAt = (hours, id) => json(P.raw(['moves', '--json'], { hours }).out).moves.find((x) => x.subject === `ticket:${id}`);

  await t.test('the pulse line keeps its timing: the label\'s warning is on it under 48 h, and off it once held back', () => {
    // first, so time only moves forward: a run records when it first saw each finding (high-seen).
    // unattended: a high finding open past two ticks (30 min), first seen by the first run
    const item = (hours) => { const r = P.raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out).unattended.find((x) => x.kind === 'move-stalled' && x.subject.startsWith('ticket:ch-63-art ')); };
    item(at(29));
    const early = item(at(30));
    assert.ok(early, 'unattended under 48 h');
    assert.equal(early.stuck, undefined, 'on the owner\'s line under 48 h, as on main');
    const held = item(at(71));
    assert.ok(held, 'still unattended at 71 h');
    assert.equal(held.stuck, true, 'off the owner\'s line while the list holds it back, as on main once listed');
  });

  await t.test('under 3 days from its since: the label is off the list, though its move is stalled past 48 h', () => {
    const h = at(71);
    const m = moveAt(h, 'ch-63-art');
    assert.ok(m && m.flag === 'stalled' && Date.now() + h * H - Date.parse(m.since) > 48 * H, 'stalled past 48 h: listed but for its waits');
    const xs = listed(h);
    assert.ok(!xs.has('ticket:ch-63-art'), `the label is listed: ${JSON.stringify(xs.get('ticket:ch-63-art'))}`);
    assert.equal(xs.get('ticket:ch-64-real')?.root, '', 'the receipt, with a real wait, is listed as before');
    assert.equal(xs.get('ticket:ch-62-base')?.root, '', 'the printer, with no wait, is listed as before');
    const w = moveAt(h, 'ch-65-word');
    assert.deepEqual([w?.move, w?.holder, w?.flag], ['give-word', 'supervisor', 'stalled'], 'the tag\'s move is its worker\'s word');
    assert.equal(xs.get('ticket:ch-65-word')?.root, '', 'the tag, whose move its waits don\'t explain, is listed as before');
    assert.ok([...xs.values()].some((x) => x.subject.startsWith('goal:') && x.title === 'Receipts'), `a move about no ticket is listed as before: ${[...xs.keys()]}`);
  });

  await t.test('`moves` still lists the label\'s move', () => {
    const m = moveAt(at(71), 'ch-63-art');
    assert.deepEqual([m?.move, m?.holder, m?.flag], ['fix-dependency', 'supervisor', 'stalled']);
  });

  await t.test('past 3 days: listed as the supervisor\'s ruling left unmade, by title, never an id', () => {
    const h = at(73);
    const xs = listed(h);
    const x = xs.get('ticket:ch-63-art');
    assert.ok(x, `the label is not listed: ${[...xs.keys()]}`);
    const days = Math.floor((Date.now() + h * H - since) / DAY);
    assert.equal(days, 3);
    // the ruling's words, then what stuckRoot says beside them: the goal that waits on it
    assert.equal(x.root, `Print the label has waited ${days} days on an order the supervisor hasn't ruled on; a goal waits on it: "Stickers"`);
    assert.doesNotMatch(x.root, /ch-\d|ticket:|goal:/, 'no id in its root');
    assert.equal(xs.get('ticket:ch-64-real')?.root, '', 'the receipt is listed as before');
    assert.equal(xs.get('ticket:ch-65-word')?.root, '', 'the tag is listed as before, never as a ruling');
  });
});

// A resolved hold is the other artificial wait with a move of its own (release): a project of its own,
// since a landing on main reorders the other fixture's goal moves.
test('a resolved hold\'s release is held back as a fix-dependency is, until 3 days', () => {
  const P = project('real-only-hold');
  P.feature('badges', P.ready('Badges'));
  P.ticket('ch-66-hold', 'badges', 'Print the badge');
  P.ticket('ch-67-stand', 'badges', 'Build the stand');
  P.sup(['ticket', 'hold', 'ch-66-hold', '--reason', 'waits for the stand', '--for', 'ch-67-stand']);
  // the stand lands on the fixture's main, as the kit reads a merge
  const git = (args) => { const r = spawnSync('git', args, { cwd: P.F.old, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  git(['fetch', '-q', 'origin']);
  git(['push', '-q', 'origin', `${git(['commit-tree', 'origin/main^{tree}', '-p', 'origin/main', '-m', 'ch-67-stand: landed'])}:refs/heads/main`]);
  git(['fetch', '-q', 'origin']);
  const badge = json(P.raw(['waits', '--json']).out).tickets.find((x) => x.id === 'ch-66-hold');
  assert.deepEqual([badge?.artificial, badge?.waits.map((w) => w.kind)], [true, ['resolved-hold']], 'the badge waits only on its resolved hold');
  const since = Date.parse(badge.waits[0].since);
  const at = (h) => (since + h * H - Date.now()) / H;
  const b = json(P.raw(['moves', '--json'], { hours: at(71) }).out).moves.find((x) => x.subject === 'ticket:ch-66-hold');
  assert.deepEqual([b?.move, b?.holder, b?.flag], ['release', 'supervisor', 'stalled'], 'the badge\'s move is the release');
  const early = P.stuck(at(71)).find((x) => x.subject === 'ticket:ch-66-hold');
  assert.equal(early, undefined, `the badge is listed under 3 days: ${JSON.stringify(early)}`);
  const late = P.stuck(at(73)).find((x) => x.subject === 'ticket:ch-66-hold');
  assert.match(late?.root ?? '', /^Print the badge has waited 3 days on an order the supervisor hasn't ruled on/, 'past 3 days, the release left unmade, by title');
});
