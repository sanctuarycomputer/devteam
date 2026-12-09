// A ticket's from names what it was made from (kit-1083): the put-off notes (o-…) it always took,
// and now the knowledge records (k-…) a ticket acts on, so a ticket can cite the lesson it carries
// out. The schema's pattern takes both; ticket add and ticket set refuse a k- id that names no
// knowledge record in the log. devteam.mjs exports nothing, so this goes through log-check and the
// CLI on throwaway projects, each with a HOME of its own and no DEVTEAM_* from the caller.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kit, bareProject } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SCHEMA = JSON.parse(cliRead(fs.readFileSync, fs, path.join(kit, 'schema/log.schema.json'), 'utf8'));
const bases = [];
process.on('exit', () => { if (!process.env.DEVTEAM_TEST_KEEP) for (const b of bases) fs.rmSync(b, { recursive: true, force: true }); });

function project(name) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-from-'));
  bases.push(base);
  fs.mkdirSync(path.join(base, 'home'));
  return bareProject(base, name);
}
const envFor = (dir) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX'));
  return { ...env, HOME: path.join(path.dirname(dir), 'home'), DEVTEAM_HUB_PORT: '1' };
};
const cli = (dir, args) => { const r = runNode(path.join(dir, 'docs/devteam/scripts/devteam.mjs'), args, { cwd: dir, env: envFor(dir) }); return { status: r.status, out: r.stdout, err: r.stderr }; };

// Hand-written lines, as each writer's kit would append them: a clock that moves a millisecond a line.
let clock = Date.parse('2026-11-28T09:00:00.000Z');
const PREFIX = { knowledge: 'k', observation: 'o', question: 'q' };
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
const TICKET = 'kit-01-probe';
const ticketBody = (extra = {}) => ({
  title: 'A probe', feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal',
  serves: [], depends_on: [], touches: ['test/x.mjs'], done_when: ['the probe answers in a test'], ...extra,
});
const lesson = (dir, kind = 'lesson') => logLine(dir, 'supervisor', { type: 'knowledge', kind, statement: 'A lesson a ticket carries out.', scope: 'all', status: 'accepted' });
const followUp = (dir) => logLine(dir, 'supervisor', { type: 'observation', kind: 'follow-up', subject: 'project', source: 'supervisor', detail: 'left for later' });
const NO_SUCH_K = 'k-20261101-000000000-supervisor';
const add = (dir, body, id = TICKET) => cli(dir, ['ticket', 'add', id, '--json', JSON.stringify(body)]);
const set = (dir, body, id = TICKET) => cli(dir, ['ticket', 'set', id, '--json', JSON.stringify(body)]);
const fromOf = (dir, id = TICKET) => JSON.parse(cli(dir, ['ticket', 'show', id]).out).from;

test('a ticket\'s from: the schema takes knowledge ids beside observation ids', async (t) => {
  const re = new RegExp(SCHEMA.$defs.types.ticket.properties.from.items.pattern);
  await t.test('A1: a k- id matches the pattern', () => {
    assert.ok(re.test('k-20261114-202626573-supervisor'), 'a supervisor lesson id');
    assert.ok(re.test('k-20261119-144445384-owner'), "an owner's preference id");
  });
  await t.test('A2: every o- id it took still matches, and other ids still do not', () => {
    for (const id of ['o-20261118-100000000-kit-01-probe', 'o-20261128-090000001-supervisor', 'o-20261128-090000001-plan-x']) assert.ok(re.test(id), id);
    for (const id of ['q-20261118-100000000-supervisor', 'g-20261118-100000000-owner', 'k-2026111-100000000-supervisor', 'K-20261118-100000000-supervisor', 'ko-20261118-100000000-supervisor', 'k-20261118-100000000-', '']) assert.ok(!re.test(id), JSON.stringify(id));
  });
  await t.test('A3: log-check passes a ticket line citing a k- id, and still refuses a q- id', () => {
    const dir = project('a3');
    const k = lesson(dir);
    logLine(dir, 'supervisor', { type: 'ticket', id: TICKET, ...ticketBody({ from: [k, followUp(dir)] }) });
    const r = cli(dir, ['log-check']);
    assert.equal(r.status, 0, r.out + r.err);
    const bad = project('a3-bad');
    logLine(bad, 'supervisor', { type: 'ticket', id: TICKET, ...ticketBody({ from: ['q-20261118-100000000-supervisor'] }) });
    assert.notEqual(cli(bad, ['log-check']).status, 0, 'a q- id is still refused');
  });
});

test('ticket add and ticket set check a k- id in from against the log', async (t) => {
  await t.test('B1: ticket add takes a from naming an existing knowledge record', () => {
    const dir = project('b1');
    const k = lesson(dir);
    const r = add(dir, ticketBody({ from: [k] }));
    assert.equal(r.status, 0, r.out + r.err);
    assert.deepEqual(fromOf(dir), [k]);
  });
  await t.test('B2: ticket add refuses a k- id naming no record, and writes no ticket', () => {
    const dir = project('b2');
    lesson(dir);
    const r = add(dir, ticketBody({ from: [NO_SUCH_K] }));
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, new RegExp(`${NO_SUCH_K}.*no knowledge record`));
    assert.match(r.err, /record it here first \(knowledge add\)/, 'says how to cite a lesson from elsewhere');
    assert.equal(cli(dir, ['ticket', 'show', TICKET]).status === 0, false, 'no ticket was written');
  });
  await t.test('B3: a k- id that a record of another type carries is refused', () => {
    const dir = project('b3');
    // integrity sets aside a line whose id prefix isn't its type's, even on a read without validation,
    // so this observation line never reaches the fold: its k- id names no record and is refused like
    // any other. B3 pins that, not graphEdit's type === 'knowledge' clause, which no log can show failing
    const k = 'k-20261128-080000000-supervisor';
    logLine(dir, 'supervisor', { type: 'observation', id: k, kind: 'follow-up', subject: 'project', source: 'supervisor', detail: 'not a lesson' });
    const r = add(dir, ticketBody({ from: [k] }));
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, new RegExp(`${k}.*no knowledge record`));
  });
  await t.test('B4: ticket set takes an existing k- id and refuses a missing one, leaving from as it was', () => {
    const dir = project('b4');
    const k = lesson(dir);
    assert.equal(add(dir, ticketBody()).status, 0);
    const r1 = set(dir, { from: [k] });
    assert.equal(r1.status, 0, r1.out + r1.err);
    assert.deepEqual(fromOf(dir), [k]);
    const r2 = set(dir, { from: [k, NO_SUCH_K] });
    assert.notEqual(r2.status, 0, 'refused');
    assert.match(r2.err, new RegExp(`${NO_SUCH_K}.*no knowledge record`));
    assert.deepEqual(fromOf(dir), [k], 'from is unchanged');
  });
  await t.test('B5: o- ids and a null from go through as before', () => {
    const dir = project('b5');
    const o = followUp(dir);
    const r = add(dir, ticketBody({ from: [o] }));
    assert.equal(r.status, 0, r.out + r.err);
    const r2 = set(dir, { from: null });
    assert.equal(r2.status, 0, r2.out + r2.err);
    assert.equal(fromOf(dir), null);
  });
  await t.test('B6: any kind of knowledge counts, a preference as much as a lesson', () => {
    const dir = project('b6');
    const k = lesson(dir, 'preference');
    const r = add(dir, ticketBody({ from: [k] }));
    assert.equal(r.status, 0, r.out + r.err);
  });
  await t.test('B7: two missing k- ids are both named', () => {
    const dir = project('b7');
    const k = lesson(dir);
    const other = 'k-20261102-000000000-supervisor';
    const r = add(dir, ticketBody({ from: [NO_SUCH_K, k, other] }));
    assert.notEqual(r.status, 0, 'refused');
    assert.ok(r.err.includes(NO_SUCH_K) && r.err.includes(other), r.err);
    assert.ok(!r.err.includes(k), 'the existing one is not named');
  });
});
