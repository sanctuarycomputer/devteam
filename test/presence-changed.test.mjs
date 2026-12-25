// Live changes (kit-633, presence@1 §6 `changed`): a project's dashboard watches its run/log/ and
// tells every page that said here when the log changes, at most every 500 ms; and /api/data builds
// dashboard-data at most once every 3 s for every page, served only while young (3 s since it
// finished) and fresh (no log change and no POST action since it started).
//
// Two real dashboards, each on its own scratch fleet: W with fs.watch as it is, S with fs.watch
// stubbed to a watcher that never fires, so on S only the 1-second look and the look each GET makes
// can see a change. A probe (NODE_OPTIONS --import) records each dashboard-data child's start (the
// process's own creation time) and end, can make it sleep, and records each fs.watch call and, in the
// dashboard, when each `changed` frame is written to a connection (its send time, and the connection's port).
// The tests run in file order: A12 on W, then A12, A13 and A14 on S (A12 makes no /api/data GET).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openPresence } from './lib/presence-fake.mjs';
import { aged, append, builds, clients, closeEvery, dash, data, fixtures, good, setSleep, sig, sleep, until } from './lib/kit-1205-presence-changed.mjs';
import { cliRead } from './lib/cli-source.mjs';

// ---- the two dashboards, each started once, on first use ----
after(async () => {
  await closeEvery();
  for (const p of Object.values(fixtures)) {
    const { F, d } = await p;
    await d.stop();
    F.done();
  }
});

// ---- the log: one whole valid line per append; its *.jsonl names and sizes ----
// ---- the probe's records ----
// the changed frames the dashboard wrote at or after `since`: { [connection's port]: [send times] }
function sentSince(X, since) {
  const by = {};
  for (const l of cliRead(fs.readFileSync, fs, X.files.sent, 'utf8').split('\n').filter(Boolean)) {
    const [at, port] = l.split(' ').map(Number);
    if (at >= since) (by[port] ??= []).push(at);
  }
  return by;
}
const watched = (X) => cliRead(fs.readFileSync, fs, X.files.watch, 'utf8').split('\n').filter(Boolean);
// ---- presence clients: each answers ping, says here, and stamps when each message arrives ----
let spot = 0;
async function open(X) {
  const c = await openPresence(X.url);
  assert.equal(c.status, 101, 'the upgrade is taken');
  clients.add(c);
  c.times = c.messages.map(() => Date.now());
  const push = c.messages.push.bind(c.messages);
  c.messages.push = (m) => { c.times.push(Date.now()); return push(m); };
  let answered = 0;
  const pong = setInterval(() => { const pings = c.messages.filter((m) => m.t === 'ping').length; for (; answered < pings; answered++) c.send({ t: 'pong' }); }, 500);
  pong.unref();
  c.closed.then(() => clearInterval(pong));
  return c;
}
// n clients on one spot, each having said here and seen all n in people
async function here(X, n) {
  const at = { page: `zq8-board-${++spot}`, tab: null, peek: null, art: null, thread: null };
  const cs = [];
  for (let i = 0; i < n; i++) cs.push(await open(X));
  for (const c of cs) c.send({ t: 'here', at, visible: true });
  await Promise.all(cs.map((c) => c.next((m) => m.t === 'people' && m.people.flatMap((p) => p.conns).filter((x) => x.at.page === at.page).length === n, 10000)));
  return { cs, at };
}
// when each `changed` at or after index `mark` arrived on c
const changedAt = (c, mark = 0) => c.messages.map((m, i) => (i >= mark && m.t === 'changed' ? c.times[i] : null)).filter((t) => t !== null);
// the sentinel: the first client says here again with a fresh thread tag; every client's people
// naming it comes after anything the server sent that client before it
let tags = 0;
async function sentinel(cs, at) {
  const tag = `zq8-s${++tags}`;
  cs[0].send({ t: 'here', at: { ...at, thread: tag }, visible: true });
  const seen = await Promise.all(cs.map((c) => c.next((m) => m.t === 'people' && m.people.some((p) => p.conns.some((x) => x.conn === cs[0].you.conn && x.at.thread === tag)), 5000)));
  return seen.map((m, i) => cs[i].messages.indexOf(m));
}
// nothing the dashboard owes is still to come: three sentinels, one after the other, take at least 750 ms of the
// dashboard's own timers (it holds each people 250 ms), so a changed held for the end of a 500 ms window is sent
// before the third (each has 5 s to be answered)
async function settled(cs, at) { for (let i = 0; i < 3; i++) await sentinel(cs, at); }

// ---- A12 ----

test('presence A12: changed within 1 s, at most every 500 ms', { timeout: 240000 }, async () => {
  const W = await dash('w');
  const { cs, at } = await here(W, 3);
  // a fresh fleet has no run/log until its first line: the 1-second tick starts the watch once it exists
  append(W);
  await until(() => watched(W).includes(`watch ${W.logDir}`), `the dashboard to watch its run/log (fs.watch calls: ${watched(W).join(', ') || 'none'})`, 3000);
  await sleep(700);

  // (a) five appends, 700 ms apart: one changed each, on every client, within 1 s
  for (let i = 0; i < 5; i++) {
    const marks = cs.map((c) => c.messages.length);
    const t = append(W);
    await until(() => cs.every((c, k) => changedAt(c, marks[k]).length), `changed on every client after append ${i + 1}`, 5000);
    for (const [k, c] of cs.entries()) {
      const d = changedAt(c, marks[k])[0] - t;
      assert.ok(d <= 1000, `append ${i + 1}: client ${k + 1} got changed ${d} ms after it`);
    }
    await sleep(Math.max(0, t + 700 - Date.now()));
  }

  // (b) an append every 20 ms until six changed are sent: at least 450 ms apart, never dropped, the last append followed.
  // The gaps are the dashboard's own (when it wrote each frame, the probe's sent records), never when a client
  // read it: a client's clock reads a frame late when the test's own process is busy, and the next gap then
  // looks short (618 then 383 ms on kit-279's CI), though the dashboard sent each 500 ms apart.
  await settled(cs, at);
  const marks = cs.map((c) => c.messages.length);
  const since = Date.now();
  // how many changed the dashboard has written to each client's connection in this burst
  const counts = () => { const by = Object.values(sentSince(W, since)).map((ts) => ts.length); return cs.map((_, i) => by[i] ?? 0); };
  const end = since + 30000;
  while (Math.min(...counts()) < 6) {
    if (Date.now() > end) assert.fail(`timed out after 30000 ms: six changed to each client's connection while the log grows (sent ${counts().join(', ')})`);
    append(W);
    await sleep(20);
  }
  // the last append is one with no changed written while it was made, so a changed counted after it was sent after
  // it. Its time can't say so: the test can be held between the write and reading the clock, and the changed sent
  // meanwhile then looks older than the append it followed (kit-2001).
  let had, made;
  do {
    if (Date.now() > end) assert.fail('timed out after 30000 ms: an append with no changed written while it was made');
    had = counts();
    made = append(W);
  } while (counts().some((n, i) => n !== had[i]));
  await until(() => counts().every((n, i) => n > had[i]), "a changed to every client's connection after the last append", 10000);
  await settled(cs, at);
  const sent = sentSince(W, since);
  assert.equal(Object.keys(sent).length, cs.length, `a changed written to each client's connection (${JSON.stringify(sent)})`);
  const n = Object.values(sent)[0].length;
  for (const [port, ts] of Object.entries(sent)) {
    const gaps = ts.slice(1).map((t, i) => t - ts[i]);
    assert.ok(gaps.every((g) => g >= 450), `connection :${port}: changed at most every 500 ms (gaps ${gaps.join(', ')})`);
    // the watch gives one each 500 ms, the 1-second look alone one a second, so a watch whose events reach
    // nothing is red here; the middle gap, as a busy runner can stretch one or two
    const middle = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    assert.ok(middle < 750, `connection :${port}: the watch sends a changed about every 500 ms, not the 1-second look (gaps ${gaps.join(', ')})`);
    assert.equal(ts.length, n, 'every connection is sent the same changed');
  }
  // and soon, on every connection: made is read after the write, so a held test only makes this shorter, never longer
  const after = Math.max(...Object.values(sent).map((ts, i) => ts[had[i]])) - made;
  assert.ok(after <= 2000, `a changed within 2 s after the last append (${after} ms)`);
  // each client has read past every changed sent (its last sentinel came after them)
  for (const [k, c] of cs.entries()) assert.equal(changedAt(c, marks[k]).length, n, `client ${k + 1}: every changed sent, and no more`);

  // (c) no growth, no changed
  const quiet = cs.map((c) => c.messages.length);
  const before = sig(W);
  await sleep(1500);
  const ends = await sentinel(cs, at);
  assert.equal(sig(W), before, 'nothing wrote run/log in the quiet window');
  for (const [k, c] of cs.entries()) assert.deepEqual(c.messages.slice(quiet[k], ends[k]).filter((m) => m.t === 'changed'), [], `client ${k + 1}: no changed without growth`);
  await closeEvery();
});

test('presence A12: the 1-second look without fs.watch', { timeout: 240000 }, async () => {
  const S = await dash('s');
  const { cs } = await here(S, 2);
  assert.ok(watched(S).includes(`stub ${S.logDir}`), `fs.watch is the stub (${watched(S).join(', ') || 'no fs.watch call'})`);
  assert.ok(!watched(S).some((l) => l.startsWith('watch ')), 'no real watch on S');
  for (let i = 0; i < 3; i++) {
    const marks = cs.map((c) => c.messages.length);
    const t = append(S);
    await until(() => cs.every((c, k) => changedAt(c, marks[k]).length), `changed on both clients after append ${i + 1}`, 6000);
    for (const [k, c] of cs.entries()) {
      const d = changedAt(c, marks[k])[0] - t;
      assert.ok(d <= 2000, `append ${i + 1}: client ${k + 1} got changed ${d} ms after it`);
    }
    await sleep(Math.max(0, t + 1500 - Date.now()));
  }
  await closeEvery();
});

// ---- A13 and A14: /api/data on S, where only the 1-second look and each GET's own look see a change ----

test('presence A14: at most four builds in 10 s', { timeout: 120000 }, async () => {
  const S = await dash('s');
  setSleep(S, 0);
  await aged(S);
  const n = builds(S).length;
  const t0 = Date.now();
  const gets = [];
  const poll = () => { for (let i = 0; i < 5; i++) gets.push(data(S)); };
  poll();
  const pollers = setInterval(poll, 1000);
  const appends = setInterval(() => append(S), 100);
  await sleep(Math.max(0, t0 + 10000 - Date.now()));
  clearInterval(pollers);
  clearInterval(appends);
  const all = await Promise.all(gets);
  all.forEach((r, i) => good(r, `GET ${i + 1}`));
  assert.ok(all.length >= 45, `five clients each once a second (${all.length} GETs)`);
  const inWindow = builds(S).slice(n).filter((x) => x.start >= t0 && x.start <= t0 + 10000);
  assert.ok(inWindow.length <= 4, `at most four builds in 10 s (${inWindow.length})`);
  assert.ok(inWindow.length >= 2, `the data keeps up with the log (${inWindow.length} builds)`);
});
