// A log fingerprint is an episode (kit-1336, RECORDS-S2): reported the first time it qualifies for
// triage, and again, under the same source_key, when it comes back after triage.quiet_days with
// no event that the sensor heard. The gap runs from the fingerprint's previous event (its entry's
// last_seen, read before this event updates it) to its first event in the batch since, or, when the
// 30-day prune dropped the entry, from the log's last line on it; at least half the hours of the
// quiet must be hours the sensor heard (listened.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();

// A probe sensor on main, "fake", that prints what its mode file says, with its own triage.
function sensorFixture(F, triage = null, every = 5) {
  const mode = path.join(F.base, 'probe-mode');
  fs.writeFileSync(mode, '');
  const probe = `import fs from 'node:fs';
const p = JSON.parse(process.env.DEVTEAM_PARAMS);
for (const l of fs.readFileSync(p.mode, 'utf8').split('\\n').filter(Boolean)) console.log(l);
`;
  fs.mkdirSync(path.join(F.old, 'docs/devteam/project/sensors'), { recursive: true });
  fs.writeFileSync(path.join(F.old, 'docs/devteam/project/sensors/fake.mjs'), probe);
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const entry = { kind: 'probe', probe: 'project/sensors/fake.mjs', every_minutes: every, params: { mode }, ...(triage ? { triage } : {}) };
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"gates": {}', `"sensors": { "fake": ${JSON.stringify(entry)} }, "gates": {}`));
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'a sensor'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const dir = path.join(F.old, 'docs/devteam/run/sensors/fake');
  const file = (f) => path.join(dir, f);
  const read = (f, d = {}) => (fs.existsSync(file(f)) ? json(cliRead(fs.readFileSync, fs, file(f), 'utf8')) : d);
  const put = (f, v) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(f), JSON.stringify(v)); };
  // the sensor heard every `step`th hour of the last 40 days (a poll ran, events or not)
  const heard = (step = 1) => put('listened.json', Object.fromEntries([...Array(40 * 24)].map((_, i) => i).filter((i) => i % step === 0).map((i) => [iso(Date.now() - i * 3600000).slice(0, 13), true])));
  heard();
  // one poll of these events
  const poll = (...events) => { fs.writeFileSync(mode, events.map((e) => JSON.stringify(e)).join('\n')); return F.ok(F.old, ['sensor', 'poll', '--name', 'fake'], SUP); };
  // the sensor's reports of one fingerprint (log-error for a log line, exception for an exception),
  // oldest first: under its source_key, or one that extends it (so a line written under another key
  // is still found, and the key check fails)
  const obs = (fp, kind = 'log') => json(F.ok(F.old, ['log', '--type', 'observation', '--json'])).filter((o) => o.kind === (kind === 'log' ? 'log-error' : kind) && [`sensor:fake:${kind}:${fp}`, `sensor:fake:${kind}:${fp}:`].some((k, i) => (i ? String(o.source_key).startsWith(k) : o.source_key === k))).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  // a log line's time put back `ago` ms, as if the kit had written it then
  const backdate = (id, ago) => {
    const logDir = path.join(F.old, 'docs/devteam/run/log');
    let n = 0;
    for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
      const p = path.join(logDir, f);
      const lines = cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { if (!l) return l; const o = JSON.parse(l); if (o.id !== id) return l; n++; return JSON.stringify({ ...o, at: iso(Date.now() - ago) }); });
      fs.writeFileSync(p, lines.join('\n'));
    }
    assert.ok(n > 0, `backdated ${id}`);
  };
  // the daily prune drops an entry quiet past cache_days (30): the entry's times put back `ago` ms,
  // the prune made due again, and a poll with no events runs it (a poll ingests, then prunes)
  const prune = (fp, ago) => {
    const fps = read('fingerprints.json');
    const when = iso(Date.now() - ago);
    fps[`log:${fp}`] = { ...fps[`log:${fp}`], last_seen: when, ingested_at: when, seen_at: when };
    put('fingerprints.json', fps);
    put('state.json', { ...read('state.json'), pruned: '2000-01-01' });
    poll();
    assert.ok(!Object.hasOwn(read('fingerprints.json'), `log:${fp}`), `the prune dropped log:${fp}`);
  };
  return { dir, read, put, heard, poll, obs, backdate, prune };
}
const ev = (fp, at, extra = {}) => ({ kind: 'log', fingerprint: fp, level: 'error', template: `boom ${fp}`, count: 1, ...(at == null ? {} : { at: iso(at) }), ...extra });

test('a fingerprint back after a quiet week is observed again, under the same key, as a new episode', () => {
  const F = fleetFixture('fp-episodes-week');
  try {
    const s = sensorFixture(F);
    const d0 = Date.now() - 11 * DAY - 2 * 3600000;
    const day = (n) => d0 + n * DAY;
    s.poll(ev('E1', day(0)));
    assert.equal(s.obs('E1').length, 1, 'day 0: the first time it qualifies, one log-error');
    s.poll(ev('E1', day(3)));
    assert.equal(s.obs('E1').length, 1, 'day 3: three days after its last event, not back');
    s.poll(ev('E1', day(11)));
    const [first, second] = s.obs('E1');
    assert.ok(second, 'day 11: back after 8 quiet days, a second log-error');
    assert.equal(s.obs('E1').length, 2, 'day 11: exactly one more');
    assert.equal(second.source_key, first.source_key, 'the same source_key');
    assert.deepEqual(second.episode, { rule: 'fake/fingerprint', state: 'open', count: 1, opened_at: iso(day(11)) }, 'the new episode opened at the event');
    assert.ok((second.refs ?? []).includes(first.id), `the return refs the first episode's observation: ${JSON.stringify(second.refs)}`);
    // fpIdOfObservation reads the same fingerprint from both, so triage holds them as one
    const items = json(F.ok(F.old, ['sensor', 'triage', '--all', '--json'], SUP)).items.filter((x) => x.fingerprint === 'fake:log:E1');
    assert.equal(items.length, 1, 'triage: one fingerprint');
    assert.deepEqual(items[0].observations.map((o) => o.id).sort(), [first.id, second.id].sort(), 'triage: both observations under it');
    // an event older than the entry's last_seen, fetched late, doesn't move it back: the next event
    // is an hour after day 11, not 10 days after a late day 1
    s.poll(ev('E1', day(1)));
    s.poll(ev('E1', day(11) + 3600000));
    assert.equal(s.obs('E1').length, 2, 'a late old event makes no return');
    // a time in the future is taken as the ingest's, so last_seen is never past now
    s.poll(ev('E1', Date.now() + 10 * DAY));
    assert.ok(Date.parse(s.read('fingerprints.json')['log:E1'].last_seen) <= Date.now(), 'a future time is capped at the ingest');
    assert.equal(s.obs('E1').length, 2, 'a future time makes no return');
    // a late event in the same batch as a real return: the return is still seen (day 1 is passed over)
    s.poll(ev('E2', day(0)));
    s.poll(ev('E2', day(3)));
    s.poll(ev('E2', day(1)), ev('E2', day(11)));
    assert.equal(s.obs('E2').length, 2, 'a late event beside a return: the return is seen');
    // a return printed newest first: back, opened at its earliest
    s.poll(ev('E6', day(0)));
    const r1 = Date.now() - 3600000;
    s.poll(ev('E6', Date.now() - 60000), ev('E6', r1));
    assert.equal(s.obs('E6').at(-1)?.episode?.opened_at, iso(r1), 'a return printed newest first: back, opened at its earliest');
    // the provider's last_seen before the event's at (ruling 3): last_seen day 11, at day 1
    s.poll(ev('E7', day(0)));
    s.poll(ev('E7', day(1), { last_seen: iso(day(11)) }));
    assert.equal(s.obs('E7').length, 2, "last_seen before at: back by the provider's last_seen");
    // heard half the hours of the quiet: enough
    s.poll(ev('E3', day(0)));
    s.heard(2);
    s.poll(ev('E3', day(11)));
    assert.equal(s.obs('E3').length, 2, 'heard every other hour of the quiet: re-raised');
    s.heard();
    // an exception carries the provider's last_seen and no at: that is its time
    const x = (n) => ({ kind: 'exception', fingerprint: 'X1', class: 'BoomError', level: 'error', count: 1, last_seen: iso(day(n)) });
    s.poll(x(0));
    s.poll(x(11));
    assert.equal(s.obs('X1', 'exception').length, 2, "an exception back by its provider's last_seen");
  } finally { F.done(); }
});

test('a fingerprint the prune dropped is observed again: the check reads the log, not the entry', () => {
  const F = fleetFixture('fp-episodes-prune');
  try {
    const s = sensorFixture(F);
    s.poll(ev('P1', Date.now() - 40 * DAY));
    const [o0] = s.obs('P1');
    assert.ok(o0, 'day 0: observed');
    // 40 days quiet: past cache_days (30), so the prune drops the entry; the report is 40 days old
    s.backdate(o0.id, 40 * DAY);
    s.prune('P1', 40 * DAY);
    s.poll(ev('P1', Date.now() - 60000));
    assert.equal(s.read('fingerprints.json')['log:P1']?.total, 1, 'a new entry');
    const [first, second] = s.obs('P1');
    assert.ok(second, 'day 40: observed again');
    assert.equal(s.obs('P1').length, 2);
    assert.ok((second.refs ?? []).includes(first.id), 'it refs the first, found in the log');
    // the same, its return batch holding a late event from before the report: passed over
    s.poll(ev('P2', Date.now() - 40 * DAY));
    s.backdate(s.obs('P2')[0].id, 40 * DAY);
    s.prune('P2', 40 * DAY);
    const back = Date.now() - 60000;
    s.poll(ev('P2', Date.now() - 42 * DAY), ev('P2', back));
    assert.equal(s.obs('P2').at(-1)?.episode?.opened_at, iso(back), 'pruned, back with a late event: opened at its first event since the report');
    // an entry lost some other way (a lost run folder, a new machine) while the log's report is
    // fresh: not back
    s.poll(ev('L1', Date.now() - 3600000));
    s.backdate(s.obs('L1')[0].id, 3600000);
    const fps = s.read('fingerprints.json');
    delete fps['log:L1'];
    s.put('fingerprints.json', fps);
    s.poll(ev('L1', Date.now() - 60000));
    assert.equal(s.obs('L1').length, 1, 'a lost entry with a fresh report: not re-raised');
    // a lost run folder (a new machine): no entry and no hours heard, though the report is 40 days
    // old: nothing says it was quiet, so not back
    s.poll(ev('L2', Date.now() - 40 * DAY));
    s.backdate(s.obs('L2')[0].id, 40 * DAY);
    const fps2 = s.read('fingerprints.json');
    delete fps2['log:L2'];
    s.put('fingerprints.json', fps2);
    s.put('listened.json', {});
    s.poll(ev('L2', Date.now() - 60000));
    assert.equal(s.obs('L2').length, 1, 'a lost run folder: not re-raised');
  } finally { F.done(); }
});

test('a fingerprint that kept logging is not back; after 8 quiet days a burst of 50 is one observation', () => {
  const F = fleetFixture('fp-episodes-burst');
  try {
    const s = sensorFixture(F);
    const d0 = Date.now() - 28 * DAY - 3600000;
    const day = (n) => d0 + n * DAY;
    // observed on day 0, then an event every day to day 20, in three polls (days 0-6, 7-13, 14-20):
    // more than a quiet week past the first observation, never a quiet week between two events
    for (const from of [0, 7, 14]) s.poll(...[...Array(7)].map((_, n) => ev('B1', day(from + n))));
    assert.equal(s.obs('B1').length, 1, 'logging daily: not re-raised');
    // the same within the record of hours heard (14 days): days 0-10 in three polls
    const r0 = Date.now() - 11 * DAY;
    for (const [a, b] of [[0, 3], [4, 7], [8, 10]]) s.poll(...[...Array(b - a + 1)].map((_, n) => ev('B3', r0 + (a + n) * DAY)));
    assert.equal(s.obs('B3').length, 1, 'logging daily, heard: not re-raised');
    // day 28: 8 quiet days, then 50 events within the hour
    s.poll(...[...Array(50)].map((_, i) => ev('B1', day(28) + i * 60000)));
    const xs = s.obs('B1');
    assert.equal(xs.length, 2, `the burst: exactly one new observation, got ${xs.length}`);
    assert.equal(xs[1].episode?.opened_at, iso(day(28)), 'opened at the first event of the burst');
    // a batch printed newest first: days 20 to 1 after day 0 is one run, not a return
    s.poll(ev('B2', day(0)));
    s.poll(...[...Array(20)].map((_, n) => ev('B2', day(20 - n))));
    assert.equal(s.obs('B2').length, 1, 'a batch newest first: not re-raised');
  } finally { F.done(); }
});

test('a fingerprint under a standing ignore is not re-raised; triage.quiet_days sets the quiet', () => {
  const F = fleetFixture('fp-episodes-ignore');
  try {
    const s = sensorFixture(F);
    const d0 = Date.now() - 11 * DAY - 2 * 3600000;
    s.poll(ev('I1', d0));
    assert.equal(s.obs('I1').length, 1);
    F.ok(F.old, ['sensor', 'ignore', 'fake:log:I1', '--reason', 'noise we accept'], SUP);
    s.poll(ev('I1', d0 + 11 * DAY));
    assert.equal(s.obs('I1').length, 1, 'ignored: not re-raised on day 11');
  } finally { F.done(); }
  const G = fleetFixture('fp-episodes-quiet2');
  try {
    const s = sensorFixture(G, { quiet_days: 2 });
    const d0 = Date.now() - 5 * DAY;
    s.poll(ev('Q1', d0));
    s.poll(ev('Q1', d0 + DAY));
    assert.equal(s.obs('Q1').length, 1, 'quiet_days 2: one quiet day is not enough');
    s.poll(ev('Q1', d0 + 3 * DAY));
    assert.equal(s.obs('Q1').length, 2, 'quiet_days 2: re-raised after 2 quiet days');
  } finally { G.done(); }
  // quiet_days 29, past the 14 days of hours the sensor keeps: the hours it kept are the measure;
  // and a sensor polled every 3 hours, heard every third hour, has heard all it could
  const H = fleetFixture('fp-episodes-quiet29');
  try {
    const s = sensorFixture(H, { quiet_days: 29 }, 180);
    s.poll(ev('R2', Date.now() - 29.5 * DAY));
    s.heard(3);
    s.poll(ev('R2', Date.now() - 60000));
    assert.equal(s.obs('R2').length, 2, 'polled every 3 hours, heard every third: re-raised');
    s.poll(ev('R1', Date.now() - 29.5 * DAY));
    assert.equal(s.obs('R1').length, 1);
    // the 14 days the sensor keeps, every third hour heard: all it could hear of them
    s.put('listened.json', Object.fromEntries([...Array(14 * 24)].map((_, i) => i).filter((i) => i % 3 === 0).map((i) => [iso(Date.now() - i * 3600000).slice(0, 13), true])));
    s.poll(ev('R1', Date.now() - 60000));
    assert.equal(s.obs('R1').length, 2, 'quiet_days 29: re-raised, judged by the 14 days of hours kept');
  } finally { H.done(); }
});

test('with triage min_count 5 and min_users 2, a return is observed once, at the event that clears triage', () => {
  const F = fleetFixture('fp-episodes-triage');
  try {
    const s = sensorFixture(F, { min_count: 5, min_users: 2 });
    const q = (fp, at, count = 1) => ev(fp, at, { count, users: 2 });
    // back after the prune, one count at a time over two ingests
    s.poll(q('T1', Date.now() - 40 * DAY, 5));
    const [o0] = s.obs('T1');
    assert.ok(o0, 'observed when first qualifying');
    s.backdate(o0.id, 40 * DAY);
    s.prune('T1', 40 * DAY);
    const now = Date.now();
    s.poll(q('T1', now - 3 * 3600000), q('T1', now - 2.9 * 3600000), q('T1', now - 2.8 * 3600000));
    assert.equal(s.obs('T1').length, 1, 'three of five: not yet');
    s.poll(q('T1', now - 2 * 3600000), q('T1', now - 1.9 * 3600000));
    assert.equal(s.obs('T1').length, 2, 'the fifth clears triage: observed, once');
    s.poll(q('T1', now - 3600000));
    assert.equal(s.obs('T1').length, 2, 'and not again');
    // an entry kept (quiet 10 days, under cache_days): triage counts from the return, not the entry's life
    s.poll(q('K1', Date.now() - 10 * DAY, 5));
    assert.equal(s.obs('K1').length, 1);
    s.poll(q('K1', Date.now() - 3600000));
    assert.equal(s.obs('K1').length, 1, 'a kept entry back: one of five, not yet');
    s.poll(...[...Array(4)].map((_, i) => q('K1', Date.now() - 1800000 + i * 60000)));
    assert.equal(s.obs('K1').length, 2, 'a kept entry back: the fifth clears triage');
    s.poll(q('K2', Date.now() - 10 * DAY, 5));
    s.poll(ev('K2', Date.now() - 3600000, { count: 5, users: 1 }));
    assert.equal(s.obs('K2').length, 1, 'a kept entry back with one user: not yet');
    s.poll(q('K2', Date.now() - 1800000));
    assert.equal(s.obs('K2').length, 2, 'a kept entry back: the second user clears triage');
    // late events, from before last_seen, in the return's batch are not the return's own events
    s.poll(q('K3', Date.now() - 10 * DAY, 5));
    s.poll(...[...Array(4)].map((_, i) => q('K3', Date.now() - 10 * DAY - (i + 1) * 3600000)), q('K3', Date.now() - 3600000));
    assert.equal(s.obs('K3').length, 1, 'late events beside a return: not its own count');
    // nor its own users
    s.poll(q('K4', Date.now() - 10 * DAY, 5));
    s.poll(q('K4', Date.now() - 10 * DAY - 3600000, 5), ev('K4', Date.now() - 3600000, { count: 5, users: 1 }));
    assert.equal(s.obs('K4').length, 1, 'a late event beside a return: not its own users');
    // and for a pruned entry, late events from before its report
    s.poll(q('T4', Date.now() - 40 * DAY, 5));
    s.backdate(s.obs('T4')[0].id, 40 * DAY);
    s.prune('T4', 40 * DAY);
    s.poll(...[...Array(4)].map((_, i) => q('T4', Date.now() - 41 * DAY - i * 3600000)), q('T4', Date.now() - 3600000));
    assert.equal(s.obs('T4').length, 1, 'pruned, late events beside a return: not its own count');
    // a return batch of several qualifying events: one observation
    s.poll(q('T2', Date.now() - 10 * DAY, 5));
    s.poll(...[...Array(4)].map((_, i) => q('T2', Date.now() - 3600000 + i * 60000, 5)));
    assert.equal(s.obs('T2').length, 2, 'a qualifying batch: exactly one more');
    // an event with no at is timed at the ingest: its entry quiet 8 days, then one with no at
    s.poll(q('T3', null, 5));
    assert.equal(s.obs('T3').length, 1);
    const quiet8 = () => { const fps = s.read('fingerprints.json'); fps['log:T3'].last_seen = iso(Date.now() - 8 * DAY); s.put('fingerprints.json', fps); };
    // ... but only when the sensor heard the quiet: after the sensor was down (no hour heard), an
    // event, timed or not, may come after a week of events nobody heard
    const xq = (at) => ({ kind: 'exception', fingerprint: 'X2', class: 'BoomError', level: 'error', count: 5, users: 2, last_seen: iso(at) });
    s.poll(xq(Date.now() - 9 * DAY));
    assert.equal(s.obs('X2', 'exception').length, 1);
    quiet8();
    s.put('listened.json', {});
    s.poll(q('T3', null, 5));
    assert.equal(s.obs('T3').length, 1, 'no at, the quiet not heard: not re-raised');
    s.poll(xq(Date.now() - 60000));
    assert.equal(s.obs('X2', 'exception').length, 1, 'an exception, the quiet not heard: not re-raised');
    quiet8();
    s.heard();
    const before = Date.now();
    s.poll(q('T3', null, 5));
    const after = Date.now();
    const xs = s.obs('T3');
    assert.equal(xs.length, 2, 'no at: timed at the ingest, 8 days after its last event');
    const opened = Date.parse(xs[1].episode?.opened_at);
    assert.ok(opened >= before - 1000 && opened <= after, `opened at the ingest: ${xs[1].episode?.opened_at}`);
    // a fingerprint never reported (under min_count) that is quiet, then qualifies: its first
    // report, as today, with no episode
    s.poll(q('U1', Date.now() - 10 * DAY, 1));
    s.poll(q('U1', Date.now() - 60000, 5));
    const us = s.obs('U1');
    assert.equal(us.length, 1, 'first report');
    assert.equal(us[0].episode, undefined, 'a first report carries no episode');
  } finally { F.done(); }
});
