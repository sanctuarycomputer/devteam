// The News thread (kit-819, recent-activity's "Just letting you know"): devteam.mjs news writes one quiet
// message, at most one a day, of how the stories the system started on its own ended. A project of its own
// per test; the story lines are written by hand as the kit writes them, and every command runs with its
// clock pinned (lib/freeze-clock.mjs) to the minute the test names, so "a day later" is a number. Times start
// two hours after now, so no line the fixture wrote is newer than one a test writes.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { dashboardOnFreePort, testDir, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FREEZE = pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs')).href;
const DAY = 1440;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SUP = { DEVTEAM_ROLE: 'supervisor' };

// A project, its clock from S0 (two hours from now, to the minute); lines and commands at a minute after S0.
function project(t, name, { s0 = Math.ceil((Date.now() + 2 * 3600000) / 60000) * 60000 } = {}) {
  const F = threadsFixture(name);
  t.after(() => F.done());
  const iso = (min) => new Date(s0 + min * 60000).toISOString();
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const home = path.join(F.base, 'home-own');
  fs.mkdirSync(home, { recursive: true });
  const env = (role, min) => ({ ...F.env(role), HOME: home, ...(min === null ? {} : { DEVTEAM_TEST_FREEZE_AT: iso(min) }) });
  // a command at minute min (null: on the real clock)
  const run = (args, min, role = {}) => {
    const r = spawnSync(process.execPath, [...(min === null ? [] : ['--import', FREEZE]), DT, ...args], { cwd: F.old, env: env(role, min), encoding: 'utf8', timeout: 60000 });
    return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
  };
  const ok = (args, min, role = {}) => { const r = run(args, min, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  const sup = (args, min) => ok(args, min, SUP);
  const news = (min) => run(['news'], min, SUP);
  const idAt = (prefix, min, by = 'supervisor') => { const a = iso(min); return `${prefix}-${a.slice(0, 10).replace(/-/g, '')}-${a.slice(11, 23).replace(/[:.]/g, '')}-${by}`; };
  const line = (type, by, min, body, prefix) => ({ v: 1, id: idAt(prefix, min, by), type, op: 'new', at: iso(min), by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), ...body });
  const fileOf = (l) => (['supervisor', 'owner'].includes(l.by) ? `${l.by}-${l.at.slice(0, 7)}.jsonl` : `${l.by}.jsonl`);
  // each line appended to its writer's file, in the order given
  const put = (...lines) => { for (const l of lines.flat(Infinity)) { fs.mkdirSync(F.logDir, { recursive: true }); fs.appendFileSync(path.join(F.logDir, fileOf(l)), `${JSON.stringify(l)}\n`); } };
  // every line of the live log
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)));
  const newsTurns = () => lines().filter((l) => l.type === 'turn' && l.news === true).sort((a, b) => a.at.localeCompare(b.at));
  const threads = (min) => JSON.parse(ok(['thread', 'list', '--all', '--json'], min));
  return { F, iso, run, ok, sup, news, idAt, line, put, lines, newsTurns, threads };
}

// A story's lines, as the kit writes them (test/recent-stories.test.mjs's shapes): its problem spotted at
// min, the supervisor's incident-fix decision, its fix ticket and its merge, each a minute later.
function stories(P) {
  const { line, idAt } = P;
  const make = (min, { tid, title = 'Checkout crashes on an empty cart', sensor = 'sentry', ttitle = 'Guard the empty cart', authority = 'rung', merge = true } = {}) => {
    const p = idAt('p', min);
    const d = idAt('d', min + 1);
    const out = [
      line('problem', 'supervisor', min, { title, severity: 2, realized: true, status: 'open', threatens: [], fingerprints: [`sentry:${min}`], sensor }, 'p'),
      line('decision', 'supervisor', min + 1, { class: 'incident-fix', scope: 'sev:low', what: 'fix it in lib/cart.js:12', rationale: 'stack frame lib/cart.js:12', refs: [p, tid], reversible: true, rung: 3, ceiling: 3, authority, ...(['answer', 'default'].includes(authority) ? { approved_by: 'q-20261120-095000000-supervisor' } : {}) }, 'd'),
      { v: 1, id: tid, type: 'ticket', op: 'new', at: P.iso(min + 2), by: 'supervisor', title: ttitle, feature: 'chores', component: 'app', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['lib/cart.js'], done_when: ['a test'] },
      ...(merge ? [line('act', 'supervisor', min + 3, { class: 'merge-word', what: `merged ticket/${tid} at abc1234`, refs: [tid], reversible: true }, 'a')] : []),
    ];
    return { p, d, t: tid, lines: out };
  };
  const obs = (min, kind, body) => line('observation', 'supervisor', min, { source: 'sentry', detector: 'sensor', kind, detail: 'production text', severity: 0, valence: 0, ...body }, 'o');
  const deploy = (min, version) => obs(min, 'deploy', { subject: 'sensor:sentry', source_key: `sensor:sentry:deploy:${version}` });
  const sha = (min) => `${String(min).padStart(8, '0')}${'abcdef12'.repeat(4)}`;
  const fixDeployed = (min, s, { dep = null, commit = sha(min) } = {}) => obs(min, 'fix-deployed', { subject: s.p, refs: [s.p, s.t, ...(dep ? [dep] : [])], source_key: `sensor:fix-deployed:${s.p}:${commit}` });
  const verify = (min, s, commit, from, until, by = 'supervisor') => ({ v: 1, id: s.p, type: 'problem', op: 'set', at: P.iso(min), by, status: 'resolved', verify: { commit, from: P.iso(from), until: P.iso(until), assumed: false, unverified: false } });
  const outcome = (min, s, valence = 1) => obs(min, 'outcome', { subject: s.p, valence, refs: [s.d, s.t, s.p], source_key: `sensor:verified:${s.p}:${min}` });
  const regressed = (min, s) => obs(min, 'fix-regressed', { subject: s.p, valence: -2, severity: 3, refs: [s.p, s.t], source_key: `sensor:fix-regressed:${s.p}:${min}` });
  const recurred = (min, s) => obs(min, 'recurred', { subject: idAt('p', min), valence: -1, refs: [s.p, idAt('p', min)], source_key: `sensor:recurred:${s.p}:${min}` });
  const status = (min, s, st, by = 'owner') => ({ v: 1, id: s.p, type: 'problem', op: 'set', at: P.iso(min), by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), status: st });
  return { make, deploy, fixDeployed, verify, outcome, regressed, recurred, status, sha, O: (min) => idAt('o', min) };
}

const day = (iso) => { const d = new Date(iso); const p = (x) => String(x).padStart(2, '0'); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`; };
const spotted = (title, sensor, ttitle, ending, tid) => `- I spotted “${title}” in ${sensor} and fixed it: ${ttitle}. ${ending} See the ticket: ${tid}`;
const CART = ['Checkout crashes on an empty cart', 'sentry', 'Guard the empty cart'];

test("news A1: one turn of the design's words, three oldest first, the rest the next day; never twice; byte limits", async (t) => {
  const P = project(t, 'news-a1');
  const S = stories(P);
  // nothing ended yet: nothing to say, nothing written
  let r = P.news(0);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /nothing to tell/);
  assert.deepEqual(P.newsTurns(), [], 'nothing to say writes nothing');

  // six stories started on its own, each ended one way, in this order
  const s1 = S.make(10, { tid: 'app-41-empty-cart' });
  const s2 = S.make(20, { tid: 'app-42-slow-search', title: 'Search times out', ttitle: 'Index the search' });
  const s3 = S.make(30, { tid: 'app-43-blank-map', title: 'Map is blank on old phones', ttitle: 'Draw the map without the new call' });
  const s4 = S.make(40, { tid: 'app-44-login-loop', title: 'Login loops', ttitle: 'Keep the session cookie' });
  const s5 = S.make(50, { tid: 'app-45-avatar', title: 'Avatars missing', ttitle: 'Serve avatars from the cache' });
  const s6 = S.make(60, { tid: 'app-46-receipt', title: 'Receipts unsent', ttitle: 'Retry the mailer' });
  const nobody = S.make(70, { tid: 'app-47-not-mine', title: 'Not mine', ttitle: 'Theirs', authority: 'answer' });
  P.put(s1.lines, s2.lines, s3.lines, s4.lines, s5.lines, s6.lines, nobody.lines);
  // s1: released in v1.2.0 (its deploy), watched and confirmed: the window shows
  P.put(S.deploy(100, 'v1.2.0'), S.fixDeployed(101, s1, { dep: S.O(100) }), S.verify(102, s1, S.sha(101), 101, 200), S.outcome(201, s1));
  // s2: quiet, but seen too rarely
  P.put(S.outcome(210, s2, 0));
  // s3: confirmed, then came back before any message: told only as came back
  P.put(S.outcome(215, s3), S.regressed(220, s3));
  // s4: confirmed with no release recorded: assumed, quiet since
  P.put(S.outcome(230, s4));
  // s5: released in v2.0.0, but the problem's verify names another commit: no window
  P.put(S.deploy(235, 'v2.0.0'), S.fixDeployed(236, s5, { dep: S.O(235) }), S.verify(237, s5, 'f'.repeat(40), 236, 238), S.outcome(240, s5));
  // s6: released with no version (no deploy named), its window its own: assumed, quiet from … to …
  P.put(S.fixDeployed(245, s6), S.verify(246, s6, S.sha(245), 245, 248), S.outcome(250, s6));
  // a story the owner answered for: never news
  P.put(S.outcome(255, nobody));

  r = P.news(300);
  assert.equal(r.status, 0, r.err);
  const [u1] = P.newsTurns();
  assert.ok(u1, `one news turn: ${r.out}`);
  assert.equal(u1.by, 'supervisor');
  const goal = P.lines().find((l) => l.type === 'goal' && l.kind === 'upkeep');
  assert.equal(u1.text, [
    'Started on my own:',
    spotted(...CART, `It was released in v1.2.0 and was quiet from ${day(P.iso(101))} to ${day(P.iso(200))}.`, s1.t),
    spotted('Search times out', 'sentry', 'Index the search', 'It has been quiet, but was seen too rarely to be sure.', s2.t),
    spotted('Map is blank on old phones', 'sentry', 'Draw the map without the new call', "The fix didn't hold: it came back.", s3.t),
    '',
    'And 3 more tomorrow.',
  ].join('\n'), "the design's words, the three oldest endings first, then the count of the rest");
  assert.deepEqual(u1.refs, [`goal:${goal.id}`, `observation:${S.O(201)}`, `ticket:${s1.t}`, `observation:${S.O(210)}`, `ticket:${s2.t}`, `observation:${S.O(220)}`, `ticket:${s3.t}`], 'refs: the goal, each ending and its ticket');

  // a second within 24 hours is refused, and writes nothing
  r = P.news(302);
  assert.notEqual(r.status, 0, 'a second the same day is refused');
  assert.match(r.err, /at most one a day/);
  r = P.news(300 + DAY - 1);
  assert.notEqual(r.status, 0, 'a minute short of 24 hours is refused too');
  assert.equal(P.newsTurns().length, 1, 'nothing written by a refused news');

  // the next day: the rest, in the same thread, with no count
  r = P.news(301 + DAY);
  assert.equal(r.status, 0, r.err);
  const u2 = P.newsTurns()[1];
  assert.equal(u2.thread, u1.thread, 'the same News thread');
  assert.deepEqual(u2.refs.filter((x) => x.startsWith('observation:') && u1.refs.includes(x)), [], 'an ending named in a news turn is never told again');
  assert.ok(!u2.refs.includes(`observation:${S.O(215)}`), 'an outcome older than a told return of its story is never told again');
  assert.equal(u2.text, [
    'Started on my own:',
    spotted('Login loops', 'sentry', 'Keep the session cookie', 'Its release is assumed, and it has been quiet since.', s4.t),
    spotted('Avatars missing', 'sentry', 'Serve avatars from the cache', 'It was released in v2.0.0 and has been quiet since.', s5.t),
    spotted('Receipts unsent', 'sentry', 'Retry the mailer', `Its release is assumed, and it was quiet from ${day(P.iso(245))} to ${day(P.iso(248))}.`, s6.t),
  ].join('\n'));

  // the day after: every ending told, so nothing to tell (s3's older outcome is never told: its return was)
  r = P.news(302 + 2 * DAY);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /nothing to tell/, `an outcome older than a told return of its story is never told: ${P.newsTurns()[2]?.text}`);
  assert.equal(P.newsTurns().length, 2);

  // s3 fixed again (a new outcome after its return) and s1 came back later: both told again
  P.put(S.outcome(300 + 2 * DAY + 10, s3), S.recurred(300 + 2 * DAY + 20, s1));
  r = P.news(303 + 3 * DAY);
  assert.equal(r.status, 0, r.err);
  assert.ok(P.newsTurns()[2], `a fix that came back and was fixed again is told again: ${r.out}`);
  assert.equal(P.newsTurns()[2].text, [
    'Started on my own:',
    spotted('Map is blank on old phones', 'sentry', 'Draw the map without the new call', 'Its release is assumed, and it has been quiet since.', s3.t),
    spotted(...CART, "The fix didn't hold: it came back.", s1.t),
  ].join('\n'), 'a fix that came back and was fixed again is told again, and a later return too');
  r = P.news(304 + 4 * DAY);
  assert.match(r.out, /nothing to tell/, 'and then nothing more');

  // a told return moves to a newer fix of the same problem (recentStories joins a return to the
  // problem's newest story with an outcome): the first story's older outcome is still never told
  const B = 400 + 4 * DAY;
  const s7 = S.make(B, { tid: 'app-48-slow-export', title: 'Export stalls', ttitle: 'Stream the export' });
  P.put(s7.lines, S.outcome(B + 10, s7), S.recurred(B + 20, s7));
  r = P.news(B + 30);
  assert.equal(r.status, 0, r.err);
  assert.equal(P.newsTurns()[3]?.text, ['Started on my own:', spotted('Export stalls', 'sentry', 'Stream the export', "The fix didn't hold: it came back.", s7.t)].join('\n'));
  const again = { p: s7.p, d: P.idAt('d', B + 40), t: 'app-49-export-again' };
  P.put(
    P.line('decision', 'supervisor', B + 40, { class: 'incident-fix', scope: 'sev:low', what: 'fix it in lib/export.js:9', rationale: 'stack frame lib/export.js:9', refs: [s7.p, again.t], reversible: true, rung: 3, ceiling: 3, authority: 'rung' }, 'd'),
    { v: 1, id: again.t, type: 'ticket', op: 'new', at: P.iso(B + 42), by: 'supervisor', title: 'Stream the export in pages', feature: 'chores', component: 'app', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['lib/export.js'], done_when: ['a test'] },
    P.line('act', 'supervisor', B + 43, { class: 'merge-word', what: `merged ticket/${again.t} at abc1234`, refs: [again.t], reversible: true }, 'a'),
    S.outcome(B + 50, again),
  );
  r = P.news(B + 60 + DAY);
  assert.equal(r.status, 0, r.err);
  assert.equal(P.newsTurns()[4]?.text, ['Started on my own:', spotted('Export stalls', 'sentry', 'Stream the export in pages', 'Its release is assumed, and it has been quiet since.', again.t)].join('\n'), 'an outcome older than a told return of its problem is never told, even once the return moves to a newer fix');
});

test('news A1: titles cut by bytes on a boundary; three longest lines fit the turn and its refs', async (t) => {
  const P = project(t, 'news-a1-bytes');
  const S = stories(P);
  const E = '\u{1F600}';
  // the problem's title starts with one ASCII letter, so 120 bytes falls inside a 4-byte character
  const long = { title: `a${E.repeat(100)}`, sensor: E.repeat(40), ttitle: E.repeat(100) };
  const tid = (k) => `app-${50 + k}-${'a'.repeat(90)}`;
  const back = [0, 1, 2].map((k) => S.make(10 * k, { ...long, tid: tid(k) }));
  const timed = [3, 4, 5].map((k) => S.make(10 * k, { ...long, tid: tid(k) }));
  P.put(back.map((s) => s.lines), timed.map((s) => s.lines));
  // three each confirmed and come back, then three confirmed in a long version with their window: the longest lines
  back.forEach((s, k) => P.put(S.outcome(100 + k * 3, s), S.regressed(101 + k * 3, s)));
  timed.forEach((s, k) => P.put(S.deploy(200 + k * 5, `v${E.repeat(40)}${k}`), S.fixDeployed(201 + k * 5, s, { dep: S.O(200 + k * 5) }), S.verify(202 + k * 5, s, S.sha(201 + k * 5), 201, 203), S.outcome(203 + k * 5, s)));
  for (const [min, set, more] of [[300, back, true], [301 + DAY, timed, false]]) {
    const r = P.news(min);
    assert.equal(r.status, 0, r.err);
    const u = P.newsTurns().at(-1);
    assert.ok(u, `a news turn at ${min}: ${r.out}`);
    assert.ok(Buffer.byteLength(u.text) <= 2000, `${Buffer.byteLength(u.text)} bytes`);
    assert.ok(u.refs.length <= 8 && u.refs.every((x) => Buffer.byteLength(x) <= 120), JSON.stringify(u.refs));
    assert.ok(!u.text.includes('�') && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(u.text), 'no character cut in half');
    const ls = u.text.split('\n');
    assert.equal(ls.filter((x) => x.startsWith('- I spotted')).length, 3);
    for (const [i, s] of set.entries()) {
      // 120 bytes of 4-byte characters is 30 of them (29 after the letter); 60 bytes, 15
      assert.ok(ls[1 + i].startsWith(`- I spotted “a${E.repeat(29)}” in ${E.repeat(15)} and fixed it: ${E.repeat(30)}. `), ls[1 + i]);
      assert.ok(ls[1 + i].endsWith(`See the ticket: ${s.t}`));
      if (!more) assert.ok(ls[1 + i].includes(`It was released in v${E.repeat(14)} and was quiet from`), `the version cut at 60 bytes: ${ls[1 + i]}`);
    }
    assert.equal(ls.includes('And 3 more tomorrow.'), more);
  }
});

test('news A2: only endings of stories started on its own; came back told as came back; markup keeps its shape', async (t) => {
  const P = project(t, 'news-a2');
  const S = stories(P);
  const notFixed = S.make(0, { tid: 'app-60-not-merged', merge: false });
  const unconfirmed = S.make(10, { tid: 'app-61-unconfirmed' });
  const marks = ['default', 'answer'].map((a, k) => S.make(20 + 10 * k, { tid: `app-6${2 + k}-${a}`, authority: a }));
  const corrected = S.make(40, { tid: 'app-64-corrected' });
  const closed = S.make(50, { tid: 'app-65-closed' });
  const reopened = S.make(60, { tid: 'app-66-reopened' });
  const fixing = S.make(70, { tid: 'app-67-fixing' });
  P.put(notFixed.lines, unconfirmed.lines, marks.map((s) => s.lines), corrected.lines, closed.lines, reopened.lines, fixing.lines);
  // not fixed: an outcome on a ticket not merged; a merge with no outcome; marks not its own; the owner's last word
  P.put(S.outcome(100, notFixed), S.fixDeployed(105, unconfirmed));
  marks.forEach((s, k) => P.put(S.outcome(110 + k, s)));
  P.put(S.outcome(115, corrected), { v: 1, id: corrected.d, type: 'decision', op: 'set', at: P.iso(116), by: 'owner', channel: 'dashboard', corrected: { reason: 'wrong call' } });
  P.put(S.outcome(120, closed), S.status(121, closed, 'resolved'));
  P.put(S.outcome(125, reopened), S.status(126, reopened, 'resolved'), S.status(127, reopened, 'open'));
  // the owner reopened a confirmed story, and it is fixing again: never news
  P.put(S.outcome(130, fixing), S.status(131, fixing, 'resolved'), S.status(132, fixing, 'verifying'));
  let r = P.news(200);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /nothing to tell/, `none of those is news: ${r.out}\n${P.newsTurns()[0]?.text}`);
  assert.deepEqual(P.newsTurns(), []);

  // confirmed, then came back before the message: told only as came back, its return named
  const back = S.make(300, { tid: 'app-68-came-back' });
  // markup and a line break in its titles: one line still, nothing read as code, bold or a list
  const marked = S.make(310, { tid: 'app-69-markup', title: 'Cart `x` **y** [[z]]\n- 1) a 2) b', sensor: 'sen\ntry', ttitle: '**Bold** `code`\r\n1. one' });
  P.put(back.lines, marked.lines, S.outcome(400, back), S.regressed(401, back), S.outcome(410, marked));
  r = P.news(500);
  assert.equal(r.status, 0, r.err);
  const [u] = P.newsTurns();
  assert.equal(u.text.split('\n').length, 3, `one line per story: ${u.text}`);
  assert.equal(u.text, [
    'Started on my own:',
    spotted(...CART, "The fix didn't hold: it came back.", back.t),
    spotted("Cart 'x' ∗∗y∗∗ [[z]] - 1) a 2) b", 'sen try', "∗∗Bold∗∗ 'code' 1. one", 'Its release is assumed, and it has been quiet since.', marked.t),
  ].join('\n'));
  assert.ok(u.refs.includes(`observation:${S.O(401)}`) && !u.refs.includes(`observation:${S.O(400)}`), `told as its return, not its outcome: ${u.refs}`);
});

test('news A3: the supervisor\'s alone; waits while the owner is owed; waits on nobody; no notification', async (t) => {
  const P = project(t, 'news-a3');
  const S = stories(P);
  // only the supervisor may write news on a turn: a worker's line, the owner's, and a news turn that asks, are refused
  const thread = P.F.sup(['thread', 'new', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${P.F.goal}` }), '--title', 'Checkout', '--no-ask', 'a plain note for the test', '--', 'A note.']);
  const said = (by, o, file) => P.F.checkWith([by, { type: 'turn', thread, text: 'Started on my own:', ...o }, file]);
  for (const [who, by, file] of [['a worker', 'app-70-worker', 'app-70-worker.jsonl'], ['the owner', 'owner', null]]) {
    const c = said(by, { news: true }, file);
    assert.notEqual(c.status, 0, `${who}'s news line is refused`);
    assert.match(c.said, /news is on the supervisor's own turns/, who);
  }
  const asks = said('supervisor', { news: true, question: 'q-20261120-095000000-supervisor' });
  assert.match(asks.said, /a news turn asks nothing/);
  assert.doesNotMatch(said('supervisor', { news: true }).said, /news is on|asks nothing/, "the supervisor's own news line is no refusal");
  for (const role of [{ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'app-70-worker' }]) {
    const r = P.run(['news'], 0, role);
    assert.notEqual(r.status, 0, `news refused for ${JSON.stringify(role)}`);
    assert.match(r.err, /the supervisor does this|owner commands/);
  }

  const s1 = S.make(10, { tid: 'app-71-first' });
  P.put(s1.lines, S.outcome(100, s1));
  const before = P.lines();
  const count = (ls, type) => ls.filter((l) => l.type === type).length;
  const counts = (min) => JSON.parse(P.ok(['dashboard-data', '--json'], min)).threads;
  const c0 = counts(150);
  let r = P.news(200);
  assert.equal(r.status, 0, r.err);
  const [u1] = P.newsTurns();
  const view = (min) => P.threads(min).find((x) => x.id === u1.thread);
  assert.equal(view(201).waiting, 'nobody', 'a thread whose newest turn is news waits on nobody');
  assert.match(P.ok(['thread', 'list'], 201), new RegExp(`${u1.thread}.*nothing is waiting`));
  assert.deepEqual(counts(201), c0, 'in no Inbox, hub or your-move count');
  // no notification: no message, no question, nothing typed; only the goal, the thread and its turn are new
  const after = P.lines();
  assert.equal(count(after, 'message'), count(before, 'message'), 'no message sent');
  assert.equal(count(after, 'question'), count(before, 'question'), 'nothing in the Inbox');
  assert.deepEqual(after.filter((l) => !before.some((b) => b.id === l.id && b.at === l.at)).map((l) => l.type).sort(), ['goal', 'thread', 'turn']);

  // the owner's words in News: an ordinary thread, owed; news waits, writing nothing, and the turn still shows owed
  const said1 = P.ok(['thread', 'say', u1.thread, 'Nice, why that sensor?'], 300);
  assert.equal(view(301).waiting, 'supervisor', "the owner's words make it an ordinary thread");
  const s2 = S.make(400, { tid: 'app-72-second' });
  P.put(s2.lines, S.outcome(500, s2));
  r = P.news(201 + DAY);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /news waits/);
  assert.equal(P.newsTurns().length, 1, 'news wrote nothing while a reply is owed');
  assert.equal(view(201 + DAY).waiting, 'supervisor', 'and the owner turn still shows owed');
  assert.ok(said1);
  // a real reply: the owner's move as any thread; then news again waits on nobody
  P.sup(['thread', 'reply', u1.thread, 'It watches checkout.'], 210 + DAY);
  assert.equal(view(211 + DAY).waiting, 'owner', 'any other newest turn makes it an ordinary thread');
  r = P.news(220 + DAY);
  assert.equal(r.status, 0, r.err);
  assert.equal(P.newsTurns().length, 2);
  assert.equal(P.newsTurns()[1].thread, u1.thread);
  assert.equal(view(221 + DAY).waiting, 'nobody');
  P.ok(['thread', 'say', u1.thread, 'One more thing'], 230 + DAY);
  P.put(P.line('turn', 'supervisor', 240 + DAY, { thread: u1.thread, text: 'Started on my own:', news: true }, 'u'));
  assert.equal(view(241 + DAY).waiting, 'supervisor', "a news turn never answers the owner's words");
});

test('news A4: its own thread beside an open Upkeep one; owed words; a new one once resolved; the cap; makes Upkeep', async (t) => {
  // with no Upkeep line it makes one, as a hold does
  {
    const P = project(t, 'news-a4-upkeep');
    const S = stories(P);
    assert.equal(P.lines().filter((l) => l.type === 'goal' && l.kind === 'upkeep').length, 0);
    const s = S.make(0, { tid: 'app-80-first' });
    P.put(s.lines, S.outcome(100, s));
    const r = P.news(200);
    assert.equal(r.status, 0, r.err);
    const up = P.lines().filter((l) => l.type === 'goal' && l.kind === 'upkeep');
    assert.equal(up.length, 1, 'one Upkeep line made');
    const th = P.lines().find((l) => l.type === 'thread' && l.id === P.newsTurns()[0].thread);
    assert.deepEqual(th.subject, { kind: 'item', ref: `goal:${up[0].id}` });
    assert.equal(th.title, 'What I started on my own');
    assert.equal(th.by, 'supervisor');
  }
  const P = project(t, 'news-a4');
  const S = stories(P);
  const up = P.line('goal', 'supervisor', 0, { kind: 'upkeep', title: 'Upkeep' }, 'g');
  P.put(up);
  // an Upkeep thread open already, the owner's: left alone, and news starts its own
  const mine = P.ok(['thread', 'new', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${up.id}` }), '--', 'How is upkeep going?'], 5).split('\n')[0];
  // answered, so nothing in it is owed: a news that took it would write there
  P.sup(['thread', 'reply', mine, 'Quietly.'], 6);
  const s1 = S.make(10, { tid: 'app-81-first' });
  P.put(s1.lines, S.outcome(100, s1));
  let r = P.news(200);
  assert.equal(r.status, 0, r.err);
  const n1 = P.newsTurns()[0].thread;
  assert.notEqual(n1, mine, 'news starts its own');
  const turnsIn = (id) => P.lines().filter((l) => l.type === 'turn' && l.thread === id).length;
  assert.equal(turnsIn(mine), 2, 'the open Upkeep thread is left alone');
  // the owner's words in News are owed
  P.ok(['thread', 'say', n1, 'Thanks'], 210);
  assert.equal(P.threads(211).find((x) => x.id === n1).waiting, 'supervisor', "the owner's words in News are owed");
  P.sup(['thread', 'reply', n1, 'You are welcome.'], 220);
  // a resolved News thread gives a new one
  P.ok(['thread', 'resolve', n1, '--outcome', 'read'], 230);
  const s2 = S.make(300, { tid: 'app-82-second' });
  P.put(s2.lines, S.outcome(400, s2));
  r = P.news(201 + DAY);
  assert.equal(r.status, 0, r.err);
  const n2 = P.newsTurns()[1].thread;
  assert.notEqual(n2, n1, 'a new News thread');
  assert.equal(P.threads(201 + DAY).find((x) => x.id === n2).subject.ref, `goal:${up.id}`);
  P.ok(['thread', 'resolve', n2, '--outcome', 'read'], 210 + DAY);
  // at the supervisor's 20 open threads it says so and writes nothing
  for (let k = 0; k < 20; k++) {
    const th = P.line('thread', 'supervisor', 300 + DAY + k, { title: `Thread ${k}`, subject: { kind: 'item', ref: `goal:g-20260101-0000000${String(k).padStart(2, '0')}-supervisor` } }, 't');
    P.put(th, P.line('turn', 'supervisor', 300 + DAY + k, { thread: th.id, text: `Note ${k}.`, refs: [th.subject.ref] }, 'u'));
  }
  const s3 = S.make(400 + DAY, { tid: 'app-83-third' });
  P.put(s3.lines, S.outcome(500 + DAY, s3));
  const n = P.lines().length;
  r = P.news(202 + 2 * DAY);
  assert.notEqual(r.status, 0, 'refused at the cap');
  assert.match(r.err, /20 threads you started are open/);
  assert.equal(P.lines().length, n, 'nothing written at the cap');
});

// kit-1477: the turn is checked before the goal and thread lines, so a turn the log would refuse leaves nothing. The
// refusal here is a real one: a ref is at most 120 bytes, "ticket:" takes 7, and nothing limits a ticket id's length.
const idOf = (n, k) => { const s = `app-9${k}-`; return s + 'a'.repeat(n - s.length); };
// one story on a 117-character ticket id, three ticks: what they wrote, then what they said
function threeRefused(t, name, before = () => []) {
  const P = project(t, name);
  const S = stories(P);
  const s = S.make(10, { tid: idOf(117, 0) });
  P.put(before(P), s.lines, S.outcome(100, s));
  const n = P.lines().length;
  const ticks = [200, 201, 202].map((m) => P.news(m));
  const wrote = P.lines().slice(n).map((l) => l.type);
  assert.deepEqual(P.threads(203), [], 'no empty News thread waits on the owner');
  assert.deepEqual(wrote, [], 'no line written');
  for (const r of ticks) {
    assert.notEqual(r.status, 0, `refused: ${r.out}`);
    assert.match(r.err, /news: log line refused: turn\.refs\[2\] must be at most 120 characters/, 'it says why');
  }
}
test('news A6: a turn the log would refuse, with no Upkeep goal yet: three ticks make no goal and no thread', async (t) => {
  threeRefused(t, 'news-a6');
});

test('news A7: a turn the log would refuse, with an Upkeep goal: three ticks make no thread', async (t) => {
  threeRefused(t, 'news-a7', (P) => [P.line('goal', 'supervisor', 0, { kind: 'upkeep', title: 'Upkeep' }, 'g')]);
});

test('news A8: the longest message, on the longest ticket ids a ref holds, is told: three stories, and one more tomorrow', async (t) => {
  const P = project(t, 'news-a8');
  const S = stories(P);
  // a quote takes two bytes in the log
  const Q = '"'.repeat(120);
  const set = [1, 2, 3, 4].map((k) => S.make(10 * k, { title: Q, sensor: Q, ttitle: Q, tid: idOf(113, k) }));
  P.put(set.map((s) => s.lines));
  set.forEach((s, k) => P.put(S.deploy(200 + k * 5, `${Q}${k}`), S.fixDeployed(201 + k * 5, s, { dep: S.O(200 + k * 5) }), S.verify(202 + k * 5, s, S.sha(201 + k * 5), 201, 203), S.outcome(203 + k * 5, s)));
  const r = P.news(300);
  assert.equal(r.status, 0, r.err);
  const [u, ...more] = P.newsTurns();
  assert.deepEqual(more, [], 'one turn: trying it wrote none');
  assert.deepEqual(u.refs.filter((x) => x.startsWith('ticket:')), set.slice(0, 3).map((s) => `ticket:${s.t}`), 'three are told');
  assert.match(u.text, /\n\nAnd 1 more tomorrow\.$/);
  const bytes = Buffer.byteLength(`${JSON.stringify(u)}\n`);
  t.diagnostic(`the line is ${bytes} bytes`);
  assert.ok(bytes <= 4096, `a log line's limit: ${bytes} bytes`);
});

test('news A5: the row reads News with no Your move mark, in no count; after the owner replies, the ordinary mark', { skip: canDrive ? false : 'no Chrome to drive' }, async (t) => {
  const later = cleanup(t);
  // the dashboard reads on the real clock: lines an hour old, news on the real clock
  const P = project(t, 'news-a5', { s0: Math.floor((Date.now() - 3 * 3600000) / 60000) * 60000 });
  const S = stories(P);
  const s = S.make(0, { tid: 'app-90-first' });
  P.put(s.lines, S.outcome(10, s));
  const r = P.run(['news'], null, SUP);
  assert.equal(r.status, 0, r.err);
  const news = P.newsTurns()[0].thread;
  // a positive control: the supervisor's ordinary thread, the owner's move
  const other = P.F.sup(['thread', 'new', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${P.F.goal}` }), '--title', 'Checkout', '--no-ask', 'a plain note for the test', '--', 'A note.']);
  const { dash, port } = await dashboardOnFreePort(P.F.old, { ...P.F.env({}), HOME: path.join(P.F.base, 'home-own') });
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#threads` });
  const soon = soonIn(p);
  const row = (id) => `document.querySelector('[data-tl-open="${id}"]')`;
  await soon(`TL.have && !!${row(news)} && !!${row(other)}`, 'both rows drawn');
  const look = (id) => p.ev(`(() => { const b = ${row(id)}; const m = b.querySelector('.th-st'); return { cls: m ? [...m.classList].filter((c) => c !== 'th-st').join(' ') : null, label: m?.getAttribute('aria-label') ?? null, where: b.querySelector('.th-where')?.textContent ?? '' }; })()`);
  assert.deepEqual(await look(news), { cls: 'news', label: 'News', where: (await look(news)).where }, 'the News mark, not Your move');
  assert.match((await look(news)).where, /^News/, 'the row reads News');
  assert.equal((await look(other)).cls, 'you', 'an ordinary supervisor thread is the owner\'s move');
  // kit-1473: the app's mark looks as the kit page's does (index.html's .th-st.news), and its states are in the page's order
  assert.deepEqual(await p.ev(`(() => { const s = getComputedStyle(${row(news)}.querySelector('.th-st')); const m = document.body.appendChild(document.createElement('i')); m.style.background = 'var(--muted)'; const muted = getComputedStyle(m).backgroundColor; m.remove(); return [s.display, s.width, s.height, s.marginTop, s.borderRadius, s.opacity, s.backgroundColor === muted && muted !== 'rgba(0, 0, 0, 0)' ? 'muted' : s.backgroundColor]; })()`), ['block', '7px', '7px', '5px', '2px', '0.5', 'muted'], 'the News mark is a small muted square');
  assert.deepEqual(await p.ev(`[{ ready: true, waiting: 'nobody' }, { waiting: 'nobody' }, { waiting: 'owner' }, { waiting: 'session' }, { waiting: 'supervisor' }].map((x) => tState(x))`), ['ready', 'news', 'you', 'with', 'wait'], "the page's states, in its order");
  // its counts: the Inbox button's, and what the page would tell the hub that frames it
  const hub = `(() => { HUB_BASE = '/'; HUB_ORIGIN = location.origin; HUB_COUNTS_SENT = ''; const got = []; const was = window.parent.postMessage; window.parent.postMessage = (m) => got.push(m); try { hubCountsPost(); } finally { window.parent.postMessage = was; } return got.at(-1)?.threads ?? null; })()`;
  // kit-1473: the app posts the hub no counts yet, so the hub's half is a subtest of its own, skipped by name below; the
  // app keeps INBOX_D in a module, so a first post is what says the Inbox is counted
  const posts = await p.ev("typeof hubCountsPost === 'function'");
  if (posts) await soon(`(${hub}) !== null`, 'the Inbox counted');
  assert.deepEqual(await p.ev(`tCounts(TL.threads)`), { open: 1, you: 1, ready: 0, wait: 0, with: 0 }, 'News in no Inbox count');
  const quiet = posts ? await p.ev(hub) : null;
  // the owner replies: the ordinary mark, waiting on the supervisor
  P.ok(['thread', 'say', news, 'Nice, thanks'], null);
  await soon(`${row(news)}?.querySelector('.th-st.wait') !== null && ${row(news)}?.querySelector('.th-st.news') === null`, 'the ordinary mark after the owner\'s reply');
  assert.doesNotMatch((await look(news)).where, /^News/);
  assert.deepEqual(await p.ev(`tCounts(TL.threads)`), { open: 2, you: 1, ready: 0, wait: 1, with: 0 }, 'answered, it is counted');
  // it runs by itself once the app has hubCountsPost, and fails if that port counts News
  await t.test('news A5: the hub is told no News count', { skip: posts ? false : 'the app has no hubCountsPost: kit-286 is not ported (kit-1768-apps-port-hub-grants-counts-alpha-link ports it)' }, async () => {
    assert.deepEqual(quiet, { you: 1, waiting: 0, ready: 0 }, 'News posts no hub count');
    assert.deepEqual(await p.ev(hub), { you: 1, waiting: 1, ready: 0 }, 'an answered one is counted');
  });
});
