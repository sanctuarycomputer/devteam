// The duty rows of the next-move table (D1, designs/every-wait-names-its-cause-and-every-put.md, kit-579's
// D1 landed alone): a due retro is the supervisor's move duty:retro from retroDue()'s due_since, owed
// past next_move_owed_minutes, move-stalled (high) past next_move_stall_hours, quiet while a fleet
// move holds Upkeep (a pause never does), and gone once `retro close` records it. A merged or drafted retro not yet closed still owes
// the close. Fixture projects drive the real CLI; the retro lines are written by hand at a time the
// test picks, so each step's newest retro sets the due date.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fleetFixture, monoFixture, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000;
const DAY = 24 * HOUR;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const F = fleetFixture('nm-duties');
after(() => F.done());
const { old } = F;
const sup = (args) => F.ok(old, args, SUP);
const owner = (args) => F.ok(old, args);
let n = 0;
// a closed retro, as `retro close` writes it, ago ms before now
const retroAt = (ago, date = new Date(Date.now() - ago).toISOString().slice(0, 10)) => {
  const d = new Date(Date.now() - ago + (n++ % 1000));
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', source: 'supervisor', subject: 'project', kind: 'retro', detail: 'a retro', source_ref: `project/retros/${date}.md`, refs: [], id: `o-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor' }));
};
// a merge-chore act landing ref, as merge --chore writes it, ago ms before now
const mergedAt = (ref, ago) => {
  const d = new Date(Date.now() - ago + (n++ % 1000));
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'act', class: 'merge-chore', what: `merged ${ref} at ${'0'.repeat(40)}`, refs: [ref], reversible: false, id: `a-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor' }));
};
const duties = () => JSON.parse(sup(['moves', '--json'])).moves.filter((m) => m.subject.startsWith('duty:'));
const findings = () => JSON.parse(sup(['metrics', '--json'])).findings.filter((f) => /^duty:retro /.test(String(f.subject)));

test('D1: a retro last closed 8 days ago is one duty:retro move, the supervisor\'s, stalled and high', () => {
  retroAt(8 * DAY);
  const ms = duties();
  assert.equal(ms.length, 1, JSON.stringify(ms));
  const [m] = ms;
  assert.equal(m.subject, 'duty:retro');
  assert.equal(m.move, 'hold-retro');
  assert.equal(m.holder, 'supervisor');
  assert.match(m.words, /^Hold the retro: 7 days since the last retro/);
  assert.equal(m.command, 'retro');
  assert.equal(Math.round((Date.now() - Date.parse(m.since)) / HOUR), 24, 'since is due_since: 7 days after the last retro');
  assert.equal(m.flag, 'stalled');
  const f = findings();
  assert.equal(f.length, 1, JSON.stringify(f));
  assert.equal(f[0].kind, 'move-stalled');
  assert.equal(f[0].severity, 'high');
});

test('D1: a fleet pause never quiets it (Upkeep is never paused); quiet while a move holds Upkeep: shown, no flag, no finding; pressed again once it runs', () => {
  // the owner's 2026-11-30 ruling: a park or drain that is a pause leaves Upkeep, and its duties, running
  assert.match(owner(['fleet', 'park', '--owner', '--reason', 'a quiet week']), /0 goal\(s\) set to park; Upkeep keeps running/, 'no goal here but Upkeep');
  let [m] = duties();
  assert.equal(m.quiet, null, 'a paused fleet still owes its retro');
  assert.equal(m.flag, 'stalled');
  owner(['fleet', 'unpark', '--owner']);
  owner(['fleet', 'drain', '--move', '--owner']);
  [m] = duties();
  assert.equal(m.quiet, 'drain');
  assert.equal(m.flag, null);
  assert.equal(findings().length, 0, 'no finding while drained');
  owner(['fleet', 'park', '--move', '--owner', '--reason', 'a test']);
  [m] = duties();
  assert.equal(m.quiet, 'hold');
  assert.equal(findings().length, 0, 'no finding while parked');
  owner(['fleet', 'unpark', '--owner']);
  [m] = duties();
  assert.equal(m.quiet, null);
  assert.equal(m.flag, 'stalled', 'undoing the move runs Upkeep, whatever it was before it');
});

test('D1: due 2 hours ago it is owed (move-owed, high); due 30 minutes ago it is fresh, with no finding', () => {
  retroAt(7 * DAY + 2 * HOUR);
  let [m] = duties();
  assert.equal(m.flag, 'owed');
  assert.deepEqual(findings().map((f) => [f.kind, f.severity]), [['move-owed', 'high']]);
  retroAt(7 * DAY + 30 * 60000);
  [m] = duties();
  assert.equal(m.subject, 'duty:retro');
  assert.equal(m.flag, null);
  assert.equal(findings().length, 0);
});

test('D1: a retro chore merged since the last retro, begun before the retro fell due, owes the close, not a second draft', () => {
  // the last retro is 7 days 30 minutes old (the test above); a draft dated 3 days ago merged since
  const date = new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10);
  mergedAt(`chore-retro-${date}`, 3 * DAY - HOUR);
  const [m] = duties();
  assert.equal(m.subject, 'duty:retro');
  assert.equal(m.move, 'close-retro');
  assert.match(m.words, new RegExp(`^Finish the retro of ${date} and close it: `));
  assert.match(m.command, new RegExp(`^retro close ${date} `));
});

test('D1: a drafted retro not closed owes the close; retro close ends the move', () => {
  const r = sup(['retro']);
  const date = /retros\/(\d{4}-\d{2}-\d{2})\.md/.exec(r)?.[1];
  assert.ok(date, r);
  let [m] = duties();
  assert.equal(m.move, 'close-retro');
  assert.match(m.command, new RegExp(`^retro close ${date} `));
  sup(['retro', 'close', date, '--summary', 'went fine']);
  assert.deepEqual(duties(), [], 'no duty once the retro is closed');
});

// D3: a built-in duty with a due rule (kit-sync, research) a day past due is the supervisor's move, owed and
// then stalled from the end of that day. Each test has a project of its own, so each rule fails alone.
const iso = (ms) => new Date(Math.floor(ms / 1000) * 1000).toISOString();
const FAKE_GH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'duty-kit-sync-due', 'gh.mjs');
function project(name, t) {
  const P = monoFixture(`nm-duty-${name}`);
  t.after(() => P.done());
  const dir = path.join(P.old, 'docs/devteam/run');
  const hand = (o, ms, by = 'supervisor') => {
    const d = new Date(ms + (n++ % 1000));
    const id = o.id ?? `${{ observation: 'o', phase: 'h' }[o.type]}-${stamp(d)}-${by}`;
    fs.mkdirSync(path.join(dir, 'log'), { recursive: true });
    fs.appendFileSync(path.join(dir, 'log', by === 'supervisor' ? `supervisor-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...o, id, at: d.toISOString(), by }));
  };
  const push = (msg) => { P.g(['commit', '-qam', msg], P.old); P.g(['push', '-q', 'origin', 'main'], P.old); P.g(['fetch', '-q', 'origin'], P.old); };
  const set = (fn) => { P.edit(fn); push('settings'); };
  const doSup = (args, env = {}) => P.ok(P.old, args, { ...SUP, ...env });
  const moves = () => JSON.parse(doSup(['moves', '--json'])).moves;
  return Object.assign(P, {
    tmp: P.base, hand, set, sup: doSup, moves,
    own: (args) => P.ok(P.old, args),
    duty: () => moves().filter((m) => m.subject.startsWith('duty:')),
    press: (subject) => JSON.parse(doSup(['metrics', '--json'])).findings.filter((f) => String(f.subject).startsWith(`${subject} `)).map((f) => [f.kind, f.severity]),
    // v1.1.0, the first release newer than upstream_base v1.0.0, published so that kit-sync (every
    // 24 h) has been overdue for h hours: due 24 h after it was published, overdue a day after that
    sync: (h, asked = Date.now()) => {
      const at = Date.now() - (48 + h) * HOUR;
      fs.mkdirSync(path.join(dir, 'cache'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'cache', 'kit-releases.json'), JSON.stringify({ v: 1, repo: 'sanctuarycomputer/devteam', asked_at: iso(asked), releases: [{ tag: 'v1.1.0', published_at: iso(at) }] }));
      P.published = iso(at);
      return Date.parse(iso(at)) + 48 * HOUR;
    },
    base: (v) => set((j) => { j.upstream_base = v; j.upstream_check_hours = 24; }),
    worktree: (tag) => fs.mkdirSync(path.join(P.old, '.worktrees', `chore-devteam-sync-${tag}`), { recursive: true }),
    started: (ms) => hand({ type: 'phase', from: null, to: 'starting', note: 'started' }, ms, 'ops-01-start'),
    retro: (ms) => hand({ type: 'observation', source: 'supervisor', kind: 'retro', subject: 'project', detail: 'a retro' }, ms),
    ask: (question, cls) => doSup(['ask', '--question', question, '--recommendation', 'Yes', '--class', cls, '--reasons', 'owner-only', '--stake', '3', '--urgency', '2']).split('\n')[0].trim(),
  });
}

test('D3: an overdue kit-sync is the supervisor\'s move duty:kit-sync, owed and then stalled, in moves and metrics; gone once the sync is in', (t) => {
  const P = project('sync', t);
  P.base('v1.0.0');
  const since = P.sync(2);
  let ms = P.duty();
  assert.deepEqual(ms.map((m) => m.subject), ['duty:kit-sync'], 'one duty move');
  assert.deepEqual([ms[0].move, ms[0].holder, ms[0].command, ms[0].quiet, ms[0].via], ['start-kit-sync', 'supervisor', 'chore start devteam-sync-<tag>', null, null]);
  assert.match(ms[0].words, /kit-sync/, 'it names the duty');
  assert.match(ms[0].words, /overdue 1 day$/, 'and how late it is');
  assert.equal(Date.parse(ms[0].since), since, 'since the day past due was up');
  assert.equal(ms[0].flag, 'owed');
  assert.match(P.sup(['moves']), /duty:kit-sync {2}Sync the kit .*overdue 1 day.* owed/);
  assert.deepEqual(P.press('duty:kit-sync'), [['move-owed', 'high']]);
  P.sync(25);
  ms = P.duty();
  assert.equal(ms[0].flag, 'stalled');
  assert.match(ms[0].words, /overdue 2 days$/);
  assert.deepEqual(P.press('duty:kit-sync'), [['move-stalled', 'high']]);
  P.base('v1.1.0');
  assert.deepEqual(P.duty(), [], 'gone once upstream_base is the release');
});

test('D3: wait wakes the supervisor on an overdue kit-sync', (t) => {
  const P = project('wait', t);
  P.base('v1.0.0');
  P.sync(2);
  assert.match(P.sup(['wait', '--minutes', '1'], { DEVTEAM_TEST_WAIT_CYCLE_MS: '300' }), /move-owed duty:kit-sync start-kit-sync:/);
});

test('D3: a kit-sync only due gives no move', (t) => {
  const P = project('due', t);
  P.base('v1.0.0');
  P.sync(-1);
  assert.equal(JSON.parse(P.sup(['duties', '--json'])).duties.find((d) => d.name === 'kit-sync').state, 'due');
  assert.deepEqual(P.duty(), []);
});

test('D3: an overdue retro keeps its one move beside an overdue kit-sync; prune and sensors give none', (t) => {
  const P = project('retro', t);
  P.base('v1.0.0');
  P.sync(2);
  P.retro(Date.now() - 9 * DAY);
  const ms = P.duty();
  assert.deepEqual(ms.map((m) => m.subject).sort(), ['duty:kit-sync', 'duty:retro']);
  assert.match(ms.find((m) => m.subject === 'duty:retro').words, /^Hold the retro: /);
});

test('D3: a fleet move that drains or parks Upkeep leaves no overdue duty\'s move; ending it brings the move back', (t) => {
  const P = project('held', t);
  P.base('v1.0.0');
  P.sync(2);
  P.own(['fleet', 'drain', '--move', '--owner']);
  assert.deepEqual(P.duty(), [], 'none while draining');
  P.own(['fleet', 'park', '--move', '--owner', '--reason', 'a test']);
  assert.deepEqual(P.duty(), [], 'none while parked');
  P.own(['fleet', 'unpark', '--owner']);
  assert.deepEqual(P.duty().map((m) => m.subject), ['duty:kit-sync']);
});

test('D3: deriving the moves never asks GitHub for the releases, however old the kept list is', (t) => {
  const P = project('net', t);
  const bare = P.g(['config', '--get', 'remote.origin.url'], P.old);
  P.g(['config', `url.${bare}.insteadOf`, 'https://github.com/fixture/net.git'], P.old);
  P.g(['remote', 'set-url', 'origin', 'https://github.com/fixture/net.git'], P.old);
  P.set((j) => { j.forge = 'github'; j.upstream_base = 'v1.0.0'; j.upstream_check_hours = 24; });
  P.sync(2, Date.now() - 3 * DAY);
  const bin = path.join(P.tmp, 'fake-bin'), log = path.join(P.tmp, 'gh.jsonl'), rel = path.join(P.tmp, 'releases.json');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_GH}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(rel, JSON.stringify([{ tag_name: 'v1.1.0', published_at: P.published, draft: false, prerelease: false }]));
  const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_GH_LOG: log, FAKE_GH_RELEASES: rel };
  const asks = () => (fs.existsSync(log) ? cliRead(fs.readFileSync, fs, log, 'utf8').split('\n').filter((l) => l.includes('/releases?')).length : 0);
  assert.match(P.sup(['moves', '--json'], env), /"duty:kit-sync"/);
  assert.equal(asks(), 0, 'moves asked for no releases');
  P.sup(['duties', '--json'], env);
  assert.equal(asks(), 1, 'duties does ask, so the stand-in would have seen it');
});

test('D3: an open sync chore turns the move to finishing it, with the duty\'s own since: owed, then stalled', (t) => {
  const P = project('finish', t);
  P.base('v1.0.0');
  let since = P.sync(2);
  P.worktree('v1.1.0');
  let [m] = P.duty();
  assert.equal(m.move, 'finish-kit-sync');
  assert.equal(Date.parse(m.since), since, 'the duty\'s own since, not the chore\'s');
  assert.deepEqual([m.holder, m.flag], ['supervisor', 'owed']);
  assert.match(m.words, /^Finish the kit sync to v1\.1\.0: overdue 1 day$/);
  assert.match(m.command, /merge --chore devteam-sync-v1\.1\.0$/);
  since = P.sync(25);
  [m] = P.duty();
  assert.deepEqual([m.move, m.flag, Date.parse(m.since)], ['finish-kit-sync', 'stalled', since], 'half done, it still stalls');
});

test('D3: a worktree left by a sync already in starts the next one', (t) => {
  const P = project('old-wt', t);
  P.base('v1.0.0');
  P.sync(2);
  P.worktree('v1.0.0');
  assert.deepEqual(P.duty().map((m) => m.move), ['start-kit-sync']);
});

test('D3: an unreadable worktree list gives the start move, not silence', (t) => {
  const P = project('unreadable', t);
  P.base('v1.0.0');
  P.sync(2);
  fs.rmSync(path.join(P.old, '.worktrees'), { recursive: true, force: true });
  fs.writeFileSync(path.join(P.old, '.worktrees'), 'not a folder\n');
  assert.deepEqual(P.duty().map((m) => m.move), ['start-kit-sync']);
});

test('D3: an open sync branch with no worktree is finished too; a dropped one is not', (t) => {
  const P = project('branch', t);
  P.base('v1.0.0');
  P.sync(2);
  P.g(['branch', 'chore-devteam-sync-v1.1.0', 'main'], P.old);
  assert.deepEqual(P.duty().map((m) => m.move), ['finish-kit-sync'], 'the branch alone');
  P.sup(['chore', 'drop', 'devteam-sync-v1.1.0', '--reason', 'a test drops it']);
  assert.deepEqual(P.duty().map((m) => m.move), ['start-kit-sync'], 'dropped: start again');
});

test('D3: an open question on adopting the release makes the move the owner\'s; an answer turns it back: a No to the supervisor, a Yes to waiting on its own carry', (t) => {
  const P = project('asked', t);
  P.base('v1.0.0');
  const since = P.sync(2);
  P.worktree('v1.1.0');
  // neither is about adopting a newer release: the one in use, and a class that lands no kit file
  P.ask('Keep the note on kit v1.0.0 in our docs?', 'governance-edit');
  P.ask('Publish the notes on kit v1.1.0?', 'artifact-publish');
  assert.equal(P.duty()[0].holder, 'supervisor', 'other questions leave it the supervisor\'s');
  const q = P.ask('May this repo\'s kit update to v1.1.0?', 'governance-edit');
  let [m] = P.duty();
  assert.deepEqual([m.subject, m.holder, m.ref?.id, m.flag], ['duty:kit-sync', 'owner', q, 'waiting']);
  assert.deepEqual(P.press('duty:kit-sync'), [], 'nothing presses the supervisor meanwhile');
  P.own(['answer', q, 'No']);
  [m] = P.duty();
  assert.deepEqual([m.move, m.holder, m.flag, Date.parse(m.since)], ['finish-kit-sync', 'supervisor', 'owed', since], 'a No: the supervisor\'s again');
  const q2 = P.sup(['ask', '--question', 'May this repo\'s kit update to v1.1.0 after all?', '--recommendation', 'Yes', '--class', 'governance-edit', '--reasons', 'owner-only', '--stake', '3', '--urgency', '2', '--new-because', 'the release fixes the bug the owner waited for']).split('\n')[0].trim();
  P.own(['answer', q2, 'Yes']);
  const all = P.moves();
  assert.ok(all.some((x) => x.subject === `answer:${q2}`), `the answer's own move: ${JSON.stringify(all.map((x) => x.subject))}`);
  [m] = all.filter((x) => x.subject.startsWith('duty:'));
  assert.deepEqual([m.move, m.holder, m.ref?.id, m.flag, Date.parse(m.since)], ['carry-kit-sync', 'supervisor', q2, 'waiting', since], 'a Yes: waiting on its carry');
  assert.deepEqual(P.press('duty:kit-sync'), [], 'one sync presses once: only its answer');
});

test('D3: overdue research is the move duty:research; an open spike presses once, as the ticket; gone once it lands', (t) => {
  const P = project('research', t);
  P.started(Date.now() - 10 * DAY);
  P.retro(Date.now() - DAY);
  let ms = P.duty();
  assert.deepEqual(ms.map((m) => [m.subject, m.move, m.holder, m.flag]), [['duty:research', 'start-research', 'supervisor', 'stalled']]);
  assert.match(ms[0].words, /research spike: overdue 3 days$/);
  assert.match(ms[0].command, /^ticket add <component>-<NN>-research-<topic> /);
  const id = 'ops-02-research-models';
  P.hand({ type: 'ticket', id, title: 'What changed in models', feature: 'chores', component: 'ops', kind: 'spike', size: 'S', risk: 'normal', serves: [], notes: 'a spike', depends_on: [], touches: [`docs/devteam/project/tickets/${id}/**`], done_when: ['its write-up is on main'] }, Date.now() - 3 * DAY);
  const all = P.moves();
  const own = all.find((m) => m.subject === `ticket:${id}`);
  const [d] = all.filter((m) => m.subject.startsWith('duty:'));
  assert.ok(own.flag, `the ticket's own move is pressed: ${JSON.stringify(own)}`);
  assert.deepEqual(P.press('duty:research'), [], 'the duty does not press beside its ticket');
  assert.deepEqual([d.via, d.move, d.holder, d.since, d.flag], [`ticket:${id}`, own.move, own.holder, own.since, own.flag], 'the ticket\'s own move, copied');
  assert.match(d.words, /overdue 3 days/);
  P.sup(['ticket', 'hold', id, '--reason', 'waits on a vendor', '--for', 'external:the vendor', '--until', new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10)]);
  const held = P.moves().find((m) => m.subject === `ticket:${id}`);
  assert.equal(held.flag, 'waiting', `the spike is held: ${JSON.stringify(held)}`);
  const [w] = P.duty();
  assert.deepEqual([w.move, w.holder, w.ref?.id, w.via, w.flag], ['research-spike-waits', 'supervisor', id, null, 'stalled'], 'a spike that presses nothing leaves the duty pressing');
  assert.deepEqual(P.press('duty:research').map(([k]) => k), ['move-stalled']);
  P.g(['commit', '-q', '--allow-empty', '-m', `${id}: merged`], P.old);
  P.g(['push', '-q', 'origin', 'main'], P.old);
  P.g(['fetch', '-q', 'origin'], P.old);
  assert.deepEqual(P.duty(), [], 'gone once the spike is on main');
});
