// Review records carry a "- Date:" line (quality.md §3), so metrics can tell recent first passes from
// all time: each stage's last_7d, `metrics --since` counting only dated passes on or after the date,
// and review-churn judged on the last 7 days once they hold enough passes, so a stage whose specs
// got better goes quiet instead of carrying its history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { threadsFixture } from './lib/kit.mjs';
import { parseReview } from '../docs/devteam/scripts/lib/reviews.mjs';

const DAY = 86400000;
const FLOORS = { DEVTEAM_EFFICIENCY_MIN_MERGED: '1', DEVTEAM_CHURN_MIN_PASSES: '2' };
const iso = (agoMs) => new Date(Date.now() - agoMs).toISOString().slice(0, 16) + 'Z';
const rec = (verdict, date) => `- Reviewer: r\n${date ? `- Date: ${date}\n` : ''}\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${verdict === 'CHANGES' ? '| R1 | Important | L-TEST-1 | a.js:1 | weak-check: no test | |\n' : ''}\nVerdict: ${verdict} 0000000\n`;
// a time as "date -u" prints it: Wed Dec  2 17:45:49 UTC 2026
const unixDate = (ms) => { const [, dow, dd, mon, y, t] = new Date(ms).toUTCString().match(/^(\w+), (\d+) (\w+) (\d+) (\S+) GMT$/); return `${dow} ${mon} ${String(Number(dd)).padStart(2)} ${t} UTC ${y}`; };

test('a Date line is read in every form reviewers write, and never guessed', () => {
  const READ = {
    '2026-11-20': '2026-11-20T00:00:00.000Z',
    '2026-11-20 UTC': '2026-11-20T00:00:00.000Z',
    '2026-11-20 (UTC)': '2026-11-20T00:00:00.000Z',
    '2026-11-20 (second pass)': '2026-11-20T00:00:00.000Z',
    '2026-11-20T19:40Z': '2026-11-20T19:40:00.000Z',
    '2026-11-20T19:40': '2026-11-20T19:40:00.000Z',
    '2026-11-20T19:40Z UTC': '2026-11-20T19:40:00.000Z',
    '2026-11-20T19:40 (UTC)': '2026-11-20T19:40:00.000Z',
    '2026-11-20T19:40Z (date -u)': '2026-11-20T19:40:00.000Z',
    '2026-11-20T19:40Z (Berlin)': '2026-11-20T19:40:00.000Z',
    '2026-11-20T19:40:05Z': '2026-11-20T19:40:05.000Z',
    '2026-11-20T19:40:05.250Z': '2026-11-20T19:40:05.250Z',
    '2026-11-20T19:40:05 UTC': '2026-11-20T19:40:05.000Z',
    '2026-11-20T19:40:05Z (UTC)': '2026-11-20T19:40:05.000Z',
    '2026-11-20T19:40:05Z (date -u: Sat Nov 21 08:00:00 UTC 2026)': '2026-11-20T19:40:05.000Z',
    '2026-11-20 19:40Z': '2026-11-20T19:40:00.000Z',
    '2026-11-20 19:40 UTC': '2026-11-20T19:40:00.000Z',
    '2026-11-20 19:40:05 (UTC)': '2026-11-20T19:40:05.000Z',
    '2026-11-20 19:40:05Z (from the clock)': '2026-11-20T19:40:05.000Z',
    'Wed Dec  2 17:45:49 UTC 2026': '2026-12-02T17:45:49.000Z',
    'Wed Dec 2 17:45:49 UTC 2026': '2026-12-02T17:45:49.000Z',
    'Sun Nov 22 07:05:09 UTC 2026': '2026-11-22T07:05:09.000Z',
  };
  const NOT_READ = [
    // another zone, bare and in brackets
    '2026-11-20T19:40 PST', '2026-11-20T19:40+02:00', '2026-11-20T19:40Z (PST)', '2026-11-20 (cest)', '2026-11-20T19:40Z (UTC+2)', '2026-11-20T19:40Z (+02:00)', '2026-11-20T19:40Z (Europe/Paris)', '2026-11-20T19:40Z (Pacific time)', '2026-11-20T19:40Z (America/Port-au-Prince)', '2026-11-20T19:40Z (Etc/GMT+5)', '2026-11-20T19:40Z (Pacific)', '2026-11-20T19:40Z (Mountain)', '2026-11-20T19:40Z (Central)', '2026-11-20T19:40Z (Eastern)', '2026-11-20T19:40Z (PST8PDT)', '2026-11-20T19:40Z (PST, UTC-8)', '2026-11-20T19:40Z (UTC\u22122)', 'Wed Dec  2 17:45:49 PST 2026',
    // a time with no Z and a note that may name its zone, in words no list of zones has
    '2026-11-20T19:40 (Berlin)', '2026-11-20T19:40 (New York)', '2026-11-20T19:40 (PST, approx)', '2026-11-20 19:40:05 (from the clock)',
    // a day or a time that doesn't exist, and a weekday that isn't its date's
    '2026-02-30', '2026-02-30T10:00Z', '2026-13-01', 'Mon Feb 30 10:00:00 UTC 2026', '2026-11-20T25:00Z', 'Wed Dec  2 17:61:49 UTC 2026', 'Tue Dec  2 17:45:49 UTC 2026',
    // a short word in brackets can't be told from a zone; one suffix only, and none after date -u's form;
    // the first Date line is the record's
    '2026-11-20T19:40Z (draft)', '2026-11-20T19:40Z UTC (date -u)', 'Wed Dec  2 17:45:49 UTC 2026 (started)', 'soon\n- Date: 2026-11-20',
    // free words, nothing, and a form nobody's tool prints
    'last Tuesday', 'today, 2026-11-20', '2026-11-20 or so', '', 'Wed Dec  2 2026', '<date -u>',
  ];
  const dateOf = (line) => { const { date } = parseReview('final-1.md', `- Reviewer: r\n- Date: ${line}\n\nVerdict: APPROVE ${'a'.repeat(40)}\n`); return date === null ? null : new Date(date).toISOString(); };
  // either side of the 5 minutes a clock may be ahead, with room for the test's own time
  const now = Date.now();
  const at = (min) => Math.floor(now / 1000) * 1000 + min * 60000;
  const near = { [iso(-4 * 60000)]: 'read', [unixDate(at(4))]: 'read', [new Date(at(7)).toISOString()]: 'not read', [unixDate(at(7))]: 'not read' };
  assert.deepEqual(
    { ...Object.fromEntries([...Object.keys(READ), ...NOT_READ].map((l) => [l, dateOf(l)])), ...Object.fromEntries(Object.keys(near).map((l) => [l, dateOf(l) ? 'read' : 'not read'])) },
    { ...READ, ...Object.fromEntries(NOT_READ.map((l) => [l, null])), ...near });
  assert.equal(parseReview('final-1.md', '- Reviewer: r\n').date, null, 'no Date line at all');
  // the real one, not only our copy of its shape
  const printed = execFileSync('date', ['-u'], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
  assert.ok(dateOf(printed) >= new Date(at(0)).toISOString(), `date -u printed ${JSON.stringify(printed)}, read as ${dateOf(printed)}`);
});

test('scoreboard: review dates', () => {
  const F = threadsFixture('review-dates-unix');
  try {
    F.sup(['feature', 'add', 'udates', '--json', JSON.stringify({ title: 'Ud', goals: [F.goal], stories: [{ id: 'UD-S1', text: 'dates read right', release: 'v1.0.0' }] })]);
    const plan = [['ud-01-final', 'CHANGES', unixDate(Date.now() - DAY)], ['ud-02-final', 'APPROVE', unixDate(Date.now() - 20 * DAY)], ['ud-03-final', 'CHANGES', 'one Tuesday, after lunch']];
    const files = [];
    for (const [id, verdict, date] of plan) {
      F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'udates', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['UD-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'] })]);
      const f = path.join(F.old, 'docs/devteam/project/tickets', id, 'reviews', 'final-1.md');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, rec(verdict, date));
      files.push([f, rec(verdict, date)]);
    }
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'reviews'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);

    const finals = (args) => { const s = JSON.parse(F.sup(['metrics', ...args, '--json'], FLOORS)).reviews.by_stage.final; return { first_passes: s.first_passes, rejected: s.rejected, undated: s.undated, last_7d: s.last_7d.first_passes, last_7d_rejected: s.last_7d.rejected }; };
    const day = (ago) => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
    assert.deepEqual({ all: finals([]), since10: finals(['--since', day(10)]), since30: finals(['--since', day(30)]) }, {
      all: { first_passes: 3, rejected: 2, undated: 1, last_7d: 1, last_7d_rejected: 1 },
      since10: { first_passes: 1, rejected: 1, undated: 1, last_7d: 1, last_7d_rejected: 1 },
      since30: { first_passes: 2, rejected: 1, undated: 1, last_7d: 1, last_7d_rejected: 1 },
    }, 'both dated finals are counted by their date, the one with free words only in undated');

    assert.equal(F.g(['status', '--porcelain'], F.old).toString().trim(), '', 'reading the dates leaves the tree clean');
    for (const [f, text] of files) assert.equal(fs.readFileSync(f, 'utf8'), text, `${f} is as it was written`);
  } finally { F.done(); }
});

test('dated first passes: last_7d apart from all time, --since filters, review-churn follows the recent rate', () => {
  const F = threadsFixture('review-dates');
  try {
    F.sup(['feature', 'add', 'rdates', '--json', JSON.stringify({ title: 'Rd', goals: [F.goal], stories: [{ id: 'RD-S1', text: 'dates read right', release: 'v1.0.0' }] })]);
    // four old specs rejected 20 days ago, one undated rejected, and two recent ones approved
    const plan = [['rd-01-spec', 'CHANGES', iso(20 * DAY)], ['rd-02-spec', 'CHANGES', iso(20 * DAY)], ['rd-03-spec', 'CHANGES', iso(20 * DAY)], ['rd-04-spec', 'CHANGES', iso(20 * DAY)], ['rd-05-spec', 'CHANGES', null], ['rd-06-spec', 'APPROVE', iso(DAY)], ['rd-07-spec', 'APPROVE', iso(2 * DAY)], ['rd-08-spec', 'CHANGES', iso(-30 * DAY)]];
    for (const [id, verdict, date] of plan) {
      F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'rdates', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['RD-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'] })]);
      const dir = path.join(F.old, 'docs/devteam/project/tickets', id, 'reviews');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'spec-1.md'), rec(verdict, date));
    }
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'reviews'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);

    const m = JSON.parse(F.sup(['metrics', '--json'], FLOORS));
    const spec = m.reviews.by_stage.spec;
    assert.equal(spec.first_passes, 8, 'all time counts every first pass, dated or not');
    assert.equal(spec.rejected, 6);
    assert.equal(spec.undated, 2, 'no date, and a date in the future, are both undated');
    assert.deepEqual(spec.last_7d, { first_passes: 2, rejected: 0, rejection_rate: 0, top_blocking_rules: [], top_blocking_categories: [],
      self_checked: { first_passes: 0, rejected: 0, rejection_rate: null }, unchecked: { first_passes: 2, rejected: 0, rejection_rate: 0 } }, 'the last 7 days hold the two recent approvals, none self-checked');
    // 6 of 8 all time is over 60%, but the last 7 days have enough passes and none rejected: quiet
    assert.ok(!m.findings.some((f) => f.kind === 'review-churn' && f.subject === 'spec review'), JSON.stringify(m.findings.filter((f) => f.kind === 'review-churn')));

    // --since a date between: only the dated passes on or after it, the undated one left out
    const s = JSON.parse(F.sup(['metrics', '--since', new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10), '--json'], FLOORS));
    assert.equal(s.reviews.by_stage.spec.first_passes, 2);
    assert.equal(s.reviews.by_stage.spec.rejected, 0);
    const sinceText = F.sup(['metrics', '--since', new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10)], FLOORS);
    assert.match(sinceText, /spec 0\/2[^,]*\(2 undated left out\)/, 'the text says what --since left out');

    // with no recent passes past the floor, churn is judged on all time as before
    const q = JSON.parse(F.sup(['metrics', '--json'], { ...FLOORS, DEVTEAM_CHURN_MIN_PASSES: '3' }));
    const churn = q.findings.find((f) => f.kind === 'review-churn' && f.subject === 'spec review');
    assert.ok(churn && !/last 7 days/.test(churn.detail ?? churn.summary ?? JSON.stringify(churn)), JSON.stringify(churn));
  } finally { F.done(); }
});
