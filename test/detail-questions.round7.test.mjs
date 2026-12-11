// Detail questions (ask --detail), PR #961 round 7 (finals M and N):
// - typed words that are a whole option's label are a pick of it, exactly as spelled where case tells two apart.
// - N minors: ask --detail (and rate) refuse a stake or urgency over 1; an open detail question's
//   reminder is observed once, not once a day.
// - M minor: a letter under hundreds of marks over the quote's cap is cut inside, not dropped to an empty quote
//   (round 28: the cut is by characters).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { json, multiFixture, write } from './lib/kit.mjs';
import { seenIn } from './lib/detail-seen.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const MIN = 60000;
const DAY = 24 * 60 * MIN;
const jsonBytes = (s) => Buffer.byteLength(JSON.stringify(s)) - 2;

// A fake clock: a process started with it runs DT_TEST_CLOCK_MS ahead (detail-questions.landing.test.mjs).
function clocked(F) {
  const clock = path.join(F.base, 'clock.mjs');
  write(clock, `const off = Number(process.env.DT_TEST_CLOCK_MS) || 0;
if (off) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); }
    static now() { return Real.now() + off; }
  };
}
`);
  return (ms, args0, role = {}, extra = {}) => {
    const args = F.seen ? F.seen(F.old, args0, role) : args0;
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, F.kitDT, ...args], { cwd: F.old, env: { ...F.env(role), ...extra, DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

test('detail questions, round 7: typed labels, the first reply only, ratings, observations and cuts', () => {
  const F = seenIn(multiFixture('detail-round7', { home: true }));
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP) => { const r = at(ms, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const ask = (args) => { const r = runIn(old, ['ask', ...RATE, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fu = (q) => json(okIn(old, ['metrics', '--json'], SUP)).findings.find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const outcome = (q) => json(okIn(old, ['dashboard-data'])).ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const T = 'console-01-copy';
    F.ticket(T);
    let k = 0;
    const saveStore = () => ask(['--detail', '--ticket', T, '--question', `Should save button ${k++} read "Save" or "Store"?`, '--recommendation', 'Save', '--options', 'Save', 'Store']);
    const saved = () => ask(['--detail', '--ticket', T, '--question', `Can toast ${k++} read "Saved"?`, '--recommendation', 'Saved']);
    // typed words that are a whole label are a pick of it, exactly as spelled where case tells two apart
    const q1 = saveStore();
    owner(['answer', q1, '--in-words', '--', 'Store']);
    assert.equal(json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q1).in_words, true);
    const qc = ask(['--detail', '--ticket', T, '--question', 'Should the label be "Save" or "save"?', '--recommendation', 'Save', '--options', 'Save', 'save']);
    owner(['answer', qc, 'save']);
    for (const [q, pick] of [[q1, 'Store'], [qc, 'save']]) { assert.ok(fu(q), `${pick}: owed`); assert.equal(outcome(q).pick, pick); }

    // M minor: a letter under hundreds of marks is cut inside, never quoted as nothing
    const ng = saved();
    owner(['answer', ng, `a${'́'.repeat(500)}`]);
    const gAct = line(sup(['detail', ng, '--applied-in', T])).what;
    const m = gAct.match(new RegExp(`detail question ${ng} "([\\s\\S]*?)… \\[cut here`));
    assert.ok(m, gAct.slice(0, 200));
    assert.ok(m[1].startsWith('á'), 'the cut keeps the start of the grapheme');
    assert.ok(jsonBytes(m[1]) <= 800 && jsonBytes(m[1]) >= 790, `within the cap: ${jsonBytes(m[1])}`);

    // N minor: ratings that say work stops are refused
    const rs = runIn(old, ['ask', '--stake', '3', '--urgency', '1', '--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home'], SUP);
    assert.notEqual(rs.status, 0);
    assert.match(rs.err, /--detail --stake 3: a detail question is stake 1/);
    const ru = runIn(old, ['ask', '--stake', '1', '--urgency', '2', '--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home'], SUP);
    assert.notEqual(ru.status, 0);
    assert.match(ru.err, /--detail --urgency 2: a detail question is urgency 1 \(nothing waits on it yet\); urgency 2 says "work will stop on it before this milestone is done"/);
    const qr = ask(['--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home']);
    assert.match(runIn(old, ['rate', qr, '--urgency', '3'], SUP).err, new RegExp(`--urgency 3: ${qr} is a detail question, which is urgency 1`));

    // N minor: an open detail question's low reminder is observed once, not once a day
    const qo = okAt(4 * DAY, ['ask', ...RATE, '--detail', '--ticket', T, '--question', 'Should the footer read "Bye"?', '--recommendation', 'Bye']);
    const observed = () => json(okIn(old, ['log', '--type', 'observation', '--json'], SUP)).filter((o) => o.source_key === `metrics:owner-question-waiting:${qo}`).length;
    for (const d of [8, 10, 12]) okAt(d * DAY, ['observe-metrics'], SUP);
    assert.equal(observed(), 1, 'one observation over days');

  } finally { F.done(); }
});
