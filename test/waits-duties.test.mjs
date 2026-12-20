// Duties and loop records (kit-579; design every-wait-names-its-cause-and-every-put, "Duties and loop
// records"): a retro fallen due is the supervisor's move duty:retro (D1) from retroDue()'s due_since,
// until a retro is closed; an act or decision the owner corrected with no repair since is the
// supervisor's move record:<id> (L1) from the correction, until `repair` records one; an
// improvement-trial act no outcome observation names, older than retro_every_days, is the supervisor's
// move record:<a-id> (L2) from the trial plus retro_every_days, until an outcome names it. Fixture
// projects drive the real CLI; lines the test needs at a time it picks are written by hand, as the
// kit writes them.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000;
const DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString();
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;

function setup(name) {
  const F = fleetFixture(name);
  const { old } = F;
  const sup = (args) => F.ok(old, args, SUP);
  const owner = (args) => F.ok(old, args);
  let n = 0;
  // a line as `by` would have written it at ms, in its writer's file; returns its id and time
  const hand = (o, ms, by = 'supervisor') => {
    const at = iso(ms + (n++ % 1000));
    const id = o.id ?? `${{ observation: 'o', act: 'a', decision: 'd' }[o.type]}-${stamp(at)}-${by}`;
    const dir = path.join(old, 'docs/devteam/run/log');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, by === 'supervisor' ? `supervisor-${at.slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...o, id, at, by }));
    return { id, at };
  };
  // a closed retro, as `retro close` writes it
  const retroAt = (ms) => hand({ type: 'observation', source: 'supervisor', subject: 'project', kind: 'retro', detail: 'a retro', source_ref: `project/retros/${iso(ms).slice(0, 10)}.md`, refs: [] }, ms);
  // a feature's only ticket, landed on main at ms: a commit whose subject starts with its id
  const landed = (id, feature, ms) => {
    hand({ type: 'ticket', id, title: id, feature, component: 'kit', kind: 'build', size: 'S', risk: 'normal', serves: [], notes: 'a ticket', depends_on: [], touches: ['README.md'], done_when: ['it works'] }, ms - DAY);
    const e = { ...process.env, GIT_COMMITTER_DATE: iso(ms), GIT_AUTHOR_DATE: iso(ms) };
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `${id}: merged`], { cwd: old, env: e, stdio: ['ignore', 'pipe', 'pipe'] });
    F.g(['push', '-q', 'origin', 'main'], old);
    F.g(['fetch', '-q', 'origin'], old);
  };
  // the time of the latest line that set field on id, read from the live log
  const setAt = (id, field) => {
    const dir = path.join(old, 'docs/devteam/run/log');
    const ls = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    return ls.filter((l) => l.op === 'set' && l.id === id && l[field] !== undefined).map((l) => l.at).sort().at(-1) ?? assert.fail(`a line set ${field} on ${id}`);
  };
  const moves = () => JSON.parse(sup(['moves', '--json'])).moves;
  const move = (subject) => { const ms = moves().filter((m) => m.subject === subject); assert.ok(ms.length <= 1, `one move per subject: ${JSON.stringify(ms)}`); return ms[0] ?? null; };
  return { ...F, sup, owner, hand, retroAt, landed, setAt, moves, move };
}

test('waits A22: a retro fallen due is duty:retro, D1, the supervisor\'s, since retroDue()\'s due_since; a feature finished since the last retro makes it too; closing a retro ends it', async (t) => {
  const F = setup('waits-a22');
  after(() => F.done());
  await t.test('no retro in retro_every_days (7): D1, since the last retro plus 7 days', () => {
    const last = F.retroAt(Date.now() - 8 * DAY);
    const m = F.move('duty:retro');
    assert.ok(m, 'a due retro is a move');
    assert.equal(m.move, 'hold-retro');
    assert.equal(m.holder, 'supervisor');
    assert.match(m.words, /^Hold the retro: 7 days since the last retro/);
    assert.equal(m.command, 'retro');
    assert.equal(m.since, iso(Date.parse(last.at) + 7 * DAY), 'since is due_since: 7 days after the last retro');
  });
  await t.test('a retro 2 days old: not due', () => {
    F.retroAt(Date.now() - 2 * DAY);
    assert.equal(F.move('duty:retro'), null, 'not due: no move');
  });
  await t.test('a feature finished since the last retro: D1, since it finished, naming it', () => {
    const at = Date.now() - 12 * HOUR;
    F.landed('kit-901-export', 'export', at);
    const m = F.move('duty:retro');
    assert.ok(m, 'a finished feature brings the retro forward');
    assert.equal(m.holder, 'supervisor');
    assert.match(m.words, /^Hold the retro: feature export finished /);
    assert.equal(m.since, new Date(Math.floor(at / 1000) * 1000).toISOString(), 'since the commit that finished it');
  });
  await t.test('closing a retro ends it', () => {
    const r = F.sup(['retro']);
    const date = /retros\/(\d{4}-\d{2}-\d{2})\.md/.exec(r)?.[1];
    assert.ok(date, r);
    F.sup(['retro', 'close', date, '--summary', 'went fine']);
    assert.equal(F.move('duty:retro'), null, 'no duty once the retro is closed');
  });
});

test('waits A23: an act the owner corrected with no repair is L1 on record:<id> until repair; an improvement-trial older than retro_every_days with no outcome naming it is L2 until one does', async (t) => {
  const F = setup('waits-a23');
  after(() => F.done());
  await t.test('L1: an act the owner corrected is the supervisor\'s move from the correction, until repair', () => {
    const a = F.hand({ type: 'act', class: 'merge', what: 'merged kit-11 before its review', refs: ['kit-11'], reversible: false }, Date.now() - 3 * HOUR);
    assert.equal(F.move(`record:${a.id}`), null, 'not corrected: no move');
    F.owner(['correct', a.id, '--reason', 'it skipped its review']);
    const at = F.setAt(a.id, 'corrected');
    const m = F.move(`record:${a.id}`);
    assert.ok(m, 'a corrected act with no repair is a move');
    assert.equal(m.move, 'repair-correction');
    assert.equal(m.words, 'Repair what was corrected: merged kit-11 before its review');
    assert.equal(m.holder, 'supervisor');
    assert.deepEqual(m.ref, { kind: 'a', id: a.id });
    assert.equal(m.title, 'merged kit-11 before its review');
    assert.equal(m.since, at, 'since the correction');
    assert.equal(m.command, `repair ${a.id} --how undo|fix-ticket|none`);
    F.sup(['repair', a.id, '--how', 'fix-ticket']);
    assert.equal(F.move(`record:${a.id}`), null, 'repaired: no move');
  });
  await t.test('L1: a decision the owner corrected is one too, with no ref (its id is in the subject)', () => {
    const d = F.hand({ type: 'decision', class: 'approve-spec', what: 'approve kit-12 spec', refs: ['kit-12'], rationale: 'it reads well' }, Date.now() - 2 * HOUR);
    F.owner(['correct', d.id, '--reason', 'its review was stale']);
    const m = F.move(`record:${d.id}`);
    assert.ok(m, 'a corrected decision with no repair is a move');
    assert.equal(m.move, 'repair-correction');
    assert.equal(m.ref, null);
    F.sup(['repair', d.id, '--how', 'none']);
    assert.equal(F.move(`record:${d.id}`), null, 'repaired: no move');
  });
  await t.test('L1: the supervisor\'s own correction at a retro is no move', () => {
    const d = F.hand({ type: 'decision', class: 'approve-spec', what: 'approve kit-13 spec', refs: ['kit-13'], rationale: 'it reads well' }, Date.now() - HOUR);
    F.sup(['correct', d.id, '--retro', '--reason', 'wrong refs']);
    assert.equal(F.move(`record:${d.id}`), null, 'a supervisor\'s own correction: no move');
  });
  await t.test('L2: a trial 8 days old with no outcome is the supervisor\'s move from the trial plus 7 days; one 3 days old is none; an outcome naming it ends it', () => {
    const old = F.hand({ type: 'act', class: 'improvement-trial', what: 'try task reviews on fast', refs: [], reversible: true }, Date.now() - 8 * DAY);
    const young = F.hand({ type: 'act', class: 'improvement-trial', what: 'try shorter briefs', refs: [], reversible: true }, Date.now() - 3 * DAY);
    const m = F.move(`record:${old.id}`);
    assert.ok(m, 'a trial past retro_every_days with no outcome is a move');
    assert.equal(m.move, 'record-outcome');
    assert.equal(m.words, 'Record the trial\'s outcome: try task reviews on fast');
    assert.equal(m.holder, 'supervisor');
    assert.deepEqual(m.ref, { kind: 'a', id: old.id });
    assert.equal(m.since, iso(Date.parse(old.at) + 7 * DAY), 'since the trial plus retro_every_days');
    assert.match(m.command, new RegExp(`^observe --kind outcome .*--refs ${old.id}`));
    assert.equal(F.move(`record:${young.id}`), null, 'younger than retro_every_days: no move');
    F.sup(['observe', '--kind', 'outcome', '--subject', 'process', '--refs', old.id, '--valence', '1', '--detail', 'first-pass rejection fell']);
    assert.equal(F.move(`record:${old.id}`), null, 'an outcome naming it ends it');
  });
  await t.test('one move per record: a trial the owner corrected, unrepaired and with no outcome, is L1 alone', () => {
    const tr = F.hand({ type: 'act', class: 'improvement-trial', what: 'try no plan review', refs: [], reversible: true }, Date.now() - 9 * DAY);
    F.owner(['correct', tr.id, '--reason', 'it lowered review depth']);
    const ms = F.moves().filter((m) => m.subject === `record:${tr.id}`);
    assert.deepEqual(ms.map((m) => m.move), ['repair-correction'], 'L1 before L2, one move on the subject');
  });
  await t.test('quiet as D1 is: while a fleet move holds Upkeep, L1 and L2 are shown, quiet, with no flag; pressed again once it runs', () => {
    const a = F.hand({ type: 'act', class: 'merge', what: 'merged kit-14 early', refs: ['kit-14'], reversible: false }, Date.now() - 3 * HOUR);
    F.owner(['correct', a.id, '--reason', 'too early']);
    const tr = F.hand({ type: 'act', class: 'improvement-trial', what: 'try one reviewer', refs: [], reversible: true }, Date.now() - 10 * DAY);
    F.owner(['fleet', 'park', '--move', '--owner', '--reason', 'a test']);
    for (const id of [a.id, tr.id]) {
      const m = F.move(`record:${id}`);
      assert.equal(m?.quiet, 'hold', `quiet while a move holds Upkeep: ${id}`);
      assert.equal(m.flag, null);
    }
    F.owner(['fleet', 'unpark', '--owner']);
    for (const id of [a.id, tr.id]) assert.equal(F.move(`record:${id}`)?.quiet, null, `pressed again once Upkeep runs: ${id}`);
  });
  await t.test('the retro draft lists the same open trials: one with no outcome, not one an outcome names', () => {
    const open = F.hand({ type: 'act', class: 'improvement-trial', what: 'try a lighter plan', refs: [], reversible: true }, Date.now() - DAY);
    const done = F.hand({ type: 'act', class: 'improvement-trial', what: 'try a second reader', refs: [], reversible: true }, Date.now() - DAY);
    F.sup(['observe', '--kind', 'outcome', '--subject', 'process', '--refs', done.id, '--valence', '0', '--detail', 'no change']);
    const line = F.sup(['retro', '--print']).split('\n').find((l) => l.startsWith('- **Trials without an outcome:** ')) ?? assert.fail('the draft has its trials line');
    assert.ok(line.includes(`${open.id} try a lighter plan`), `the draft lists the open trial: ${line}`);
    assert.ok(!line.includes(done.id), `the draft leaves out a trial an outcome names: ${line}`);
  });
});
