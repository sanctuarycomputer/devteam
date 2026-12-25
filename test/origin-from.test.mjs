// Where a goal, an idea observation and a rung (c) question came from (kit-1084): a `from` on the
// first line naming one log record, in one of three forms (an owner turn, a relayed-ask record, or
// the system record it grew from). goal add, observe and ask take --from and refuse one that names
// no record; a first line that should carry one and doesn't is refused (kit-1088; kit-1084 warned),
// after every other refusal, so a command refused for another reason says only that. The relayed-ask record is the supervisor's observe --kind relayed-ask --source
// owner, whose provenance stays the supervisor's. devteam.mjs exports nothing, so this drives the
// CLI and log-check on throwaway projects, each with a HOME of its own and no DEVTEAM_* from the caller.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { kit, bareProject } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SCHEMA = JSON.parse(cliRead(fs.readFileSync, fs, path.join(kit, 'schema/log.schema.json'), 'utf8'));
const bases = [];
process.on('exit', () => { if (!process.env.DEVTEAM_TEST_KEEP) for (const b of bases) fs.rmSync(b, { recursive: true, force: true }); });

function project(name) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-origin-'));
  bases.push(base);
  fs.mkdirSync(path.join(base, 'home'));
  return bareProject(base, name);
}
const envFor = (dir, extra = {}) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX'));
  return { ...env, HOME: path.join(path.dirname(dir), 'home'), DEVTEAM_HUB_PORT: '1', ...extra };
};
const cli = (dir, args, extra) => { const r = runNode(path.join(dir, 'docs/devteam/scripts/devteam.mjs'), args, { cwd: dir, env: envFor(dir, extra), cold: !!extra }); return { status: r.status, out: r.stdout, err: r.stderr }; };
const ok = (dir, args, extra) => { const r = cli(dir, args, extra); assert.equal(r.status, 0, `${args.join(' ')}\n${r.out}${r.err}`); return r; };
const idOf = (r) => r.out.trim().split('\n').pop().trim();
const record = (dir, id) => JSON.parse(ok(dir, ['log', '--id', id, '--json']).out)[0];
const count = (dir, type) => JSON.parse(ok(dir, ['log', '--type', type, '--json', '--tail', '1000']).out).length;
const NO_FROM = /no --from/;

// Hand-written lines, as each writer's kit would append them: a clock that moves a millisecond a line.
let clock = Date.parse('2026-11-28T09:00:00.000Z');
const PREFIX = SCHEMA['x-id'].prefix;
function logLine(dir, writer, body) {
  const at = new Date((clock += 1)).toISOString();
  const d = at.replace(/[-:TZ.]/g, '');
  const id = body.id ?? `${PREFIX[body.type]}-${d.slice(0, 8)}-${d.slice(8, 17)}-${writer}`;
  const file = ['supervisor', 'owner'].includes(writer) ? `${writer}-${at.slice(0, 7)}` : writer;
  const line = { v: 1, op: 'new', ...body, id, at, by: writer, ...(writer === 'owner' ? { channel: 'cli' } : {}) };
  const f = path.join(dir, 'docs/devteam/run/log', `${file}.jsonl`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.appendFileSync(f, `${JSON.stringify(line)}\n`);
  return id;
}
const ownerThread = (dir) => {
  const t = logLine(dir, 'owner', { type: 'thread', title: 'About the roadmap', status: 'open' });
  const u = logLine(dir, 'owner', { type: 'turn', thread: t, text: 'Could we look at faster imports next?' });
  return { t, u };
};
const note = (dir, kind = 'follow-up') => logLine(dir, 'supervisor', { type: 'observation', kind, subject: 'project', source: 'supervisor', detail: 'left for later' });
const relayed = (dir) => logLine(dir, 'supervisor', { type: 'observation', kind: 'relayed-ask', subject: 'project', source: 'owner', detail: 'The operator relays: the owner asks for faster imports.' });
const NO_SUCH = 'o-20261101-000000000-supervisor';

test('the schema: goal, observation and question lines take one from, a log record id', async (t) => {
  await t.test('S1: each type defines from with the x-id pattern', () => {
    for (const type of ['goal', 'observation', 'question']) {
      const p = SCHEMA.$defs.types[type].properties.from;
      assert.ok(p, `S1 ${type} has from`);
      assert.equal(p.type, 'string', `S1 ${type}.from is one id`);
      assert.equal(p.pattern, SCHEMA['x-id'].pattern, `S1 ${type}.from takes a log record id`);
      const re = new RegExp(p.pattern);
      assert.ok(re.test('u-20261128-090000001-owner') && re.test('o-20261128-090000001-supervisor'), `S1 ${type}.from takes u- and o- ids`);
      assert.ok(!re.test('q-20261128-090000001 supervisor') && !re.test(''), `S1 ${type}.from refuses a spaced id and an empty one`);
    }
  });
  await t.test('S2: hand lines carrying from pass log-check with no newer-kit warning', () => {
    const dir = project('s2');
    const o = note(dir);
    logLine(dir, 'supervisor', { type: 'goal', status: 'draft', title: 'Faster imports', from: o });
    logLine(dir, 'supervisor', { type: 'observation', kind: 'idea', subject: 'project', source: 'supervisor', detail: 'an idea', from: o });
    logLine(dir, 'supervisor', { type: 'question', kind: 'owner-decision', class: 'strategy', question: 'Aim at speed?', recommendation: 'yes', from: o });
    const r = cli(dir, ['log-check']);
    assert.equal(r.status, 0, r.out + r.err);
    assert.doesNotMatch(r.out + r.err, /newer kit's line/, 'S2 from is a known field');
  });
  await t.test('S3: old lines without from still read', () => {
    const dir = project('s3');
    const g = logLine(dir, 'supervisor', { type: 'goal', status: 'draft', title: 'Old goal' });
    const o = note(dir, 'idea');
    const q = logLine(dir, 'supervisor', { type: 'question', kind: 'owner-decision', class: 'strategy', question: 'Aim at speed?', recommendation: 'yes' });
    const r = cli(dir, ['log-check']);
    assert.equal(r.status, 0, `S3 log-check passes old lines\n${r.out}${r.err}`);
    assert.equal(JSON.parse(ok(dir, ['goal', 'show', g]).out).title, 'Old goal', 'S3 goal show reads it');
    for (const id of [o, q]) assert.equal(record(dir, id).id, id, `S3 log --json reads ${id}`);
  });
});

test('goal add takes --from, checks it, and refuses the supervisor\'s goal with none', async (t) => {
  await t.test('G1: --from <o-id> is written on the first line', () => {
    const dir = project('g1');
    const o = note(dir);
    const g = idOf(ok(dir, ['goal', 'add', '--title', 'Faster imports', '--from', o]));
    assert.equal(record(dir, g).from, o, 'G1 the goal carries from');
  });
  await t.test('G2: an id with no record, a bare --from and a non-id are refused, and nothing is written', () => {
    const dir = project('g2');
    for (const [args, why] of [[['--from', NO_SUCH], /no record/], [['--from'], /needs the id/], [['--from', 'not an id'], /not a log record id/]]) {
      const r = cli(dir, ['goal', 'add', '--title', 'Faster imports', ...args]);
      assert.equal(r.status, 1, `G2 refused: ${args.join(' ')}\n${r.out}${r.err}`);
      assert.match(r.err, why, `G2 the refusal says why: ${args.join(' ')}`);
    }
    assert.equal(count(dir, 'goal'), 0, 'G2 no goal was written');
  });
  await t.test('G3: the supervisor\'s goal add with no --from is refused, and nothing is written', () => {
    const dir = project('g3');
    const r = cli(dir, ['goal', 'add', '--title', 'Faster imports']);
    assert.equal(r.status, 1, `G3 refused\n${r.out}${r.err}`);
    assert.match(r.err, NO_FROM, 'G3 the refusal says why');
    assert.equal(count(dir, 'goal'), 0, 'G3 no goal was written');
  });
  await t.test('G7: a goal add refused for another reason says only that', () => {
    const dir = project('g7');
    const r = cli(dir, ['goal', 'add', '--outcome', 'quick']);
    assert.equal(r.status, 1, `G7 refused\n${r.out}${r.err}`);
    assert.match(r.err, /needs --title/, 'G7 the refusal is the missing title');
    assert.doesNotMatch(r.err, NO_FROM, 'G7 nothing about --from');
  });
  await t.test('G4: the owner\'s goal add needs no --from, and keeps one it is given', () => {
    const dir = project('g4');
    const r = ok(dir, ['goal', 'add', '--title', 'Faster imports', '--owner']);
    assert.equal(record(dir, idOf(r)).from, undefined, 'G4 the owner\'s goal is written with no from');
    assert.doesNotMatch(r.err, NO_FROM, 'G4 nothing about --from for the owner');
    const o = note(dir);
    const g = idOf(ok(dir, ['goal', 'add', '--title', 'Slower imports', '--owner', '--from', o]));
    assert.equal(record(dir, g).from, o, 'G4 the owner\'s from is written');
  });
  await t.test('G5: goal set refuses --from: a goal\'s origin is its first line', () => {
    const dir = project('g5');
    const g = idOf(ok(dir, ['goal', 'add', '--title', 'Faster imports', '--from', note(dir)]));
    const r = cli(dir, ['goal', 'set', g, '--outcome', 'quick', '--from', note(dir)]);
    assert.equal(r.status, 1, `G5 refused\n${r.out}${r.err}`);
    assert.match(r.err, /--from/, 'G5 the refusal names --from');
  });
  await t.test('G6: an owner turn and a relayed-ask record are each taken as from', () => {
    const dir = project('g6');
    const { u } = ownerThread(dir);
    const a = relayed(dir);
    for (const from of [u, a]) {
      const g = idOf(ok(dir, ['goal', 'add', '--title', `From ${from}`, '--from', from]));
      assert.equal(record(dir, g).from, from, `G6 from ${from}`);
    }
  });
});

test('observe takes --from, and an idea with none is refused', async (t) => {
  await t.test('O1: observe --kind idea --from <owner u-id> writes from', () => {
    const dir = project('o1');
    const { u } = ownerThread(dir);
    const o = idOf(ok(dir, ['observe', '--subject', 'project', '--kind', 'idea', '--detail', 'faster imports', '--from', u]));
    assert.equal(record(dir, o).from, u, 'O1 the idea carries from');
  });
  await t.test('O2: an id with no record, a bare --from and a non-id are refused, and nothing is written', () => {
    const dir = project('o2');
    const before = count(dir, 'observation');
    for (const [args, why] of [[['--from', NO_SUCH], /no record/], [['--from'], /needs the id/], [['--from', 'not an id'], /not a log record id/]]) {
      const r = cli(dir, ['observe', '--subject', 'project', '--kind', 'idea', '--detail', 'faster imports', ...args]);
      assert.equal(r.status, 1, `O2 refused: ${args.join(' ')}\n${r.out}${r.err}`);
      assert.match(r.err, why, `O2 the refusal says why: ${args.join(' ')}`);
    }
    assert.equal(count(dir, 'observation'), before, 'O2 nothing written');
  });
  await t.test('O3: an idea with no --from is refused; a follow-up and the owner\'s idea are written with none', () => {
    const dir = project('o3');
    const r = cli(dir, ['observe', '--subject', 'project', '--kind', 'idea', '--detail', 'faster imports']);
    assert.equal(r.status, 1, `O3 the idea is refused\n${r.out}${r.err}`);
    assert.match(r.err, NO_FROM, 'O3 the refusal says why');
    assert.equal(count(dir, 'observation'), 0, 'O3 nothing written');
    const f = ok(dir, ['observe', '--subject', logLine(dir, 'supervisor', { type: 'ticket', id: 'kit-01-o3', title: 'O3', feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['test/x.mjs'], done_when: ['it answers'] }), '--kind', 'follow-up', '--detail', 'later']);
    assert.doesNotMatch(f.err, NO_FROM, 'O3 nothing about --from on a follow-up');
    assert.equal(record(dir, idOf(f)).kind, 'follow-up', 'O3 a follow-up is written');
    const m = ok(dir, ['observe', '--subject', 'project', '--kind', 'idea', '--detail', 'mine', '--owner']);
    assert.doesNotMatch(m.err, NO_FROM, 'O3 nothing about --from on the owner\'s idea');
    assert.equal(record(dir, idOf(m)).kind, 'idea', 'O3 the owner\'s idea is written');
  });
  await t.test('O4: an idea refused for another reason says only that', () => {
    const dir = project('o4');
    const r = cli(dir, ['observe', '--subject', 'project', '--kind', 'idea']);
    assert.equal(r.status, 1, `O4 refused\n${r.out}${r.err}`);
    assert.match(r.err, /needs --detail/, 'O4 the refusal is the missing detail');
    assert.doesNotMatch(r.err, NO_FROM, 'O4 nothing about --from');
  });
});

test('the relayed-ask record: the supervisor\'s observe --kind relayed-ask --source owner', async (t) => {
  await t.test('R1: written with source owner, and its provenance stays the supervisor\'s', () => {
    const dir = project('r1');
    const o = idOf(ok(dir, ['observe', '--subject', 'project', '--kind', 'relayed-ask', '--source', 'owner', '--detail', 'The operator relays: faster imports, please.']));
    const rec = record(dir, o);
    assert.equal(rec.source, 'owner', 'R1 source owner');
    assert.equal(rec.provenance?.from, 'supervisor', 'R1 it reads as the supervisor\'s, granting nothing');
  });
  await t.test('R2: no other writer, no other source, and no other kind', () => {
    const dir = project('r2');
    logLine(dir, 'supervisor', { type: 'ticket', id: 'kit-01-probe', title: 'A probe', feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['test/x.mjs'], done_when: ['it answers'] });
    const w = cli(dir, ['observe', '--subject', 'project', '--kind', 'relayed-ask', '--source', 'owner', '--detail', 'relayed'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-01-probe' });
    assert.equal(w.status, 1, `R2 a worker is refused\n${w.out}${w.err}`);
    const own = cli(dir, ['observe', '--subject', 'project', '--kind', 'relayed-ask', '--source', 'owner', '--detail', 'relayed', '--owner']);
    assert.equal(own.status, 1, `R2 the owner is refused\n${own.out}${own.err}`);
    assert.match(own.err, /the supervisor writes it/, 'R2 the owner is refused as not the supervisor');
    const resp = cli(dir, ['observe', '--subject', 'project', '--kind', 'relayed-ask', '--source', 'owner', '--detail', 'relayed'], { DEVTEAM_ROLE: 'responder' });
    assert.equal(resp.status, 1, `R2 the responder is refused\n${resp.out}${resp.err}`);
    assert.match(resp.err, /the supervisor writes it/, 'R2 the responder is refused as not the supervisor');
    const s = cli(dir, ['observe', '--subject', 'project', '--kind', 'relayed-ask', '--source', 'supervisor', '--detail', 'relayed']);
    assert.equal(s.status, 1, `R2 a relayed-ask record is source owner\n${s.out}${s.err}`);
    const d = cli(dir, ['observe', '--subject', 'project', '--kind', 'duty', '--source', 'owner', '--detail', 'relayed']);
    assert.equal(d.status, 1, `R2 --source owner on another kind is still refused\n${d.out}${d.err}`);
  });
});

// A project committed on main, with a draft of each world file on its own chore branch, as a
// strategy-change, self-change or exterior-change question links it.
function withDrafts(name) {
  const dir = project(name);
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir, stdio: 'pipe' });
  g('add', '-A'); g('commit', '-qm', 'init', '--allow-empty');
  for (const [slug, file] of [['strat', 'strategy.md'], ['self', 'self.md'], ['ext', 'exterior.md']]) {
    g('checkout', '-q', '-b', `chore-${slug}`);
    fs.writeFileSync(path.join(dir, 'docs/devteam/project', file), `# ${file}\n\nA draft.\n`);
    g('add', '-A'); g('commit', '-qm', `draft ${file}`);
    g('checkout', '-q', 'main');
  }
  return dir;
}
const RATE = ['--stake', '1', '--urgency', '1'];
const WORLD = {
  'strategy-change': { title: 'The strategy', file: 'strategy.md', slug: 'strat' },
  'self-change': { title: 'The Self', file: 'self.md', slug: 'self' },
  'exterior-change': { title: 'The exterior', file: 'exterior.md', slug: 'ext' },
};
const worldAsk = (cls) => {
  const w = WORLD[cls];
  return ['ask', '--class', cls, '--question', `Approve this draft of ${w.title}?`, '--recommendation', 'yes', '--reasons', 'owner-only', ...RATE,
    '--links', JSON.stringify([{ title: w.title, path: `docs/devteam/project/${w.file}`, ref: `chore-${w.slug}` }]), ...(cls === 'strategy-change' ? [] : ['--approves', `chore-${w.slug}`])];
};

test('ask takes --from, checks it, and refuses a rung (c) question with none', async (t) => {
  await t.test('Q1: priority-change --from <o-id> writes from; an id with no record is refused', () => {
    const dir = project('q1');
    const o = note(dir);
    const g = idOf(ok(dir, ['goal', 'add', '--title', 'Faster imports', '--from', o]));
    const base = ['ask', '--class', 'priority-change', '--goal', g, '--question', 'Work on Faster imports first?', '--recommendation', 'yes', '--no-default', 'the owner orders work', ...RATE];
    const q = idOf(ok(dir, [...base, '--from', o]));
    assert.equal(record(dir, q).from, o, 'Q1 the question carries from');
    const before = count(dir, 'question');
    for (const [args, why] of [[['--from', NO_SUCH], /no record/], [['--from'], /needs the id/], [['--from', 'not an id'], /not a log record id/]]) {
      const r = cli(dir, [...base.slice(0, 5), '--question', `Again, first? (${args.join(' ')})`, ...base.slice(7), ...args]);
      assert.equal(r.status, 1, `Q1 refused: ${args.join(' ')}\n${r.out}${r.err}`);
      assert.match(r.err, why, `Q1 the refusal says why: ${args.join(' ')}`);
    }
    assert.equal(count(dir, 'question'), before, 'Q1 no question written');
  });
  await t.test('Q2: each rung (c) class with no --from is refused, and with one is written', () => {
    const dir = withDrafts('q2');
    const o = note(dir);
    const g1 = idOf(ok(dir, ['goal', 'add', '--title', 'First', '--from', o]));
    const g2 = idOf(ok(dir, ['goal', 'add', '--title', 'Second', '--from', o]));
    const asks = {
      'priority-change': ['ask', '--class', 'priority-change', '--goal', g1, '--question', 'Work on First first?', '--recommendation', 'yes', '--no-default', 'the owner orders work', ...RATE],
      'goal-change --order': ['ask', '--class', 'goal-change', '--order', JSON.stringify([g2, g1]), '--question', 'Put Second first?', '--recommendation', 'Yes, this order', ...RATE],
      ...Object.fromEntries(Object.keys(WORLD).map((c) => [c, worldAsk(c)])),
    };
    for (const [what, args] of Object.entries(asks)) {
      const before = count(dir, 'question');
      const r = cli(dir, args);
      assert.equal(r.status, 1, `Q2 ${what} is refused\n${r.out}${r.err}`);
      assert.match(r.err, NO_FROM, `Q2 ${what}: the refusal says why`);
      assert.equal(count(dir, 'question'), before, `Q2 ${what}: no question written`);
      const q = idOf(ok(dir, [...args, '--from', o]));
      assert.equal(record(dir, q).from, o, `Q2 ${what} with --from is written`);
    }
  });
  await t.test('Q3: a goal-change about one goal and a classless decision are written with no --from', () => {
    const dir = project('q3');
    const g = idOf(ok(dir, ['goal', 'add', '--title', 'First', '--from', note(dir)]));
    assert.doesNotMatch(ok(dir, ['ask', '--class', 'goal-change', '--goal', g, '--change', '{"priority":2}', '--question', 'Make First priority 2?', '--recommendation', 'yes', '--no-default', 'the owner sets it', ...RATE]).err, NO_FROM, 'Q3 goal-change --goal');
    assert.doesNotMatch(ok(dir, ['ask', '--goal', g, '--question', 'Ship the beta on Monday?', '--recommendation', 'yes', ...RATE]).err, NO_FROM, 'Q3 a classless decision');
  });
  await t.test('Q5: a rung (c) ask refused for another reason says only that', () => {
    const dir = project('q5');
    const g = idOf(ok(dir, ['goal', 'add', '--title', 'First', '--from', note(dir)]));
    const r = cli(dir, ['ask', '--class', 'priority-change', '--goal', g, '--question', 'Work on First first?', '--recommendation', 'yes', ...RATE]);
    assert.equal(r.status, 1, `Q5 refused\n${r.out}${r.err}`);
    assert.match(r.err, /needs --default/, 'Q5 the refusal is the missing default');
    assert.doesNotMatch(r.err, NO_FROM, 'Q5 nothing about --from');
  });
  await t.test('H1: act on a rung (c) class with no answer says to ask with a --from; another class is told nothing of it', () => {
    const dir = project('h1');
    const r = cli(dir, ['act', '--class', 'priority-change', '--', 'moved imports first']);
    assert.equal(r.status, 3, `H1 ask first\n${r.out}${r.err}`);
    assert.match(r.err, /devteam\.mjs ask --class priority-change [^\n]*--from <id>/, 'H1 the hint names --from');
    const o = cli(dir, ['act', '--class', 'release-production', '--', 'tag v1']);
    assert.equal(o.status, 3, `H1 ask first, release-production\n${o.out}${o.err}`);
    assert.doesNotMatch(o.err, /--from/, 'H1 a class off rung (c) is not asked for --from');
  });
  await t.test('Q6: a rung (c) ask with a bad --change says only that', () => {
    const dir = project('q6');
    const g = idOf(ok(dir, ['goal', 'add', '--title', 'First', '--from', note(dir)]));
    const base = ['ask', '--class', 'priority-change', '--goal', g, '--question', 'Work on First first?', '--recommendation', 'yes', '--no-default', 'the owner orders work', ...RATE];
    const r = cli(dir, [...base, '--change', '{"priority":1}']);
    assert.equal(r.status, 1, `Q6 refused\n${r.out}${r.err}`);
    assert.match(r.err, /--change belongs on a goal-change question/, 'Q6 the refusal is the bad --change');
    assert.doesNotMatch(r.err, NO_FROM, 'Q6 nothing about --from');
  });
  await t.test('Q4: thread ask --turn carries the owner turn as from, unless --from names another', () => {
    const dir = project('q4');
    const { t: tid, u } = ownerThread(dir);
    const q = idOf(ok(dir, ['thread', 'ask', tid, '--turn', u, '--question', 'Faster imports before the beta?', '--recommendation', 'yes', ...RATE]));
    assert.equal(record(dir, q).from, u, 'Q4 from is the turn');
    const o = note(dir);
    const q2 = idOf(ok(dir, ['thread', 'ask', tid, '--turn', u, '--question', 'And the importer rewrite too?', '--recommendation', 'yes', '--from', o, ...RATE]));
    assert.equal(record(dir, q2).from, o, 'Q4 --from wins');
  });
});
