// kit-1684: the log lines graph-overhaul builds on (claims@1, stack@1, depends_why), what an older kit
// makes of them, the contract documents, and that no reader changes (wait-class@1's lines file; the
// classifier's own checks are in wait-classes.test.mjs).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { orderProject } from './lib/graph-order.mjs';
import { cliRead } from './lib/cli-source.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kitSchema = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(root, 'docs/devteam/schema/log.schema.json'), 'utf8'));
const stamp = (n) => `20261213-1200000${String(n).padStart(2, '0')}`;
const SHA = 'a'.repeat(40);

let P, F;
before(() => {
  P = orderProject('wl', { hi: 1 });
  F = P.F;
  const add = (id, depends_on = []) => P.ticket(id, 'hi', [`src/${id}.js`], { serves: ['HI-S1'], depends_on });
  add('web-01-dep');
  add('web-02-me', ['web-01-dep']);
  add('web-03-other');
  add('web-04-ready', ['web-01-dep']);
});

// lines as the kit's writers would write them: a claim by the supervisor and one by a ticket's worker, a stack
const claimNew = (n = 1) => ['supervisor', { type: 'claim', id: `c-${stamp(n)}-supervisor`, event: 'new', ticket: 'web-01-dep', parts: ['src/web-01-dep.js'], marker: 'run/starting/web-01-dep.123' }];
const claimEnd = (n = 2) => ['web-01-dep', { type: 'claim', id: `c-${stamp(n)}-web-01-dep`, event: 'end', ticket: 'web-01-dep', of: `c-${stamp(1)}-supervisor`, cause: 'merged' }, 'web-01-dep.jsonl'];
const stackNew = (n = 3) => ['supervisor', { type: 'stack', id: `b-${stamp(n)}-supervisor`, event: 'new', ticket: 'web-04-ready', base: 'web-01-dep', sha: SHA }];

test('C10: log-check takes claim lines (new and end, by the supervisor and by a ticket) and a stack line, and refuses a bad cause, a bad event and a ticket\'s stack line', () => {
  const ok = F.checkWith(claimNew(), claimEnd(), stackNew());
  assert.equal(ok.status, 0, ok.said);
  assert.doesNotMatch(ok.said, /newer kit/, 'the kit knows the types');
  // claims.md's fake is lines log-check takes
  const fake = /```jsonl\n([\s\S]*?)\n```/.exec(cliRead(fs.readFileSync, fs, path.join(root, 'test/contracts/claims.md'), 'utf8'))[1].split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(fake.map((l) => `${l.type} ${l.event}`), ['claim new', 'claim end', 'stack new', 'stack end']);
  const faked = F.checkWith(...fake.map((l) => ['supervisor', l]));
  assert.equal(faked.status, 0, faked.said);
  assert.doesNotMatch(faked.said, /newer kit/);
  const badCause = F.checkWith(['supervisor', { ...claimEnd()[1], id: `c-${stamp(4)}-supervisor`, cause: 'eaten' }]);
  assert.equal(badCause.status, 1, `an unknown cause is refused: ${badCause.said}`);
  const badEvent = F.checkWith(['supervisor', { ...claimNew()[1], id: `c-${stamp(5)}-supervisor`, event: 'drop' }]);
  assert.equal(badEvent.status, 1, `an unknown event is refused: ${badEvent.said}`);
  const ticketStack = F.checkWith(['web-01-dep', { ...stackNew()[1], id: `b-${stamp(6)}-web-01-dep` }, 'web-01-dep.jsonl']);
  assert.equal(ticketStack.status, 1, `a ticket may not write a stack line: ${ticketStack.said}`);
});

test('C11: ticket set folds depends_why and refuses one naming a ticket not in depends_on, or a why that is empty, too long or not text', () => {
  F.sup(['ticket', 'set', 'web-02-me', '--json', JSON.stringify({ depends_why: { 'web-01-dep': 'uses its parser' } })]);
  assert.deepEqual(JSON.parse(F.sup(['ticket', 'show', 'web-02-me'])).depends_why, { 'web-01-dep': 'uses its parser' });
  const refused = (body) => F.fails(['ticket', 'set', 'web-02-me', '--json', JSON.stringify({ depends_why: body })], { DEVTEAM_ROLE: 'supervisor' });
  assert.match(refused({ 'web-03-other': 'x' }), /depends_why names web-03-other, which is not in web-02-me's depends_on/);
  assert.match(refused({ 'web-01-dep': '' }), /depends_why\.web-01-dep is a why of 1 to 300 characters/);
  assert.match(refused({ 'web-01-dep': 'x'.repeat(301) }), /depends_why\.web-01-dep is a why of 1 to 300 characters/);
  assert.match(refused({ 'web-01-dep': 7 }), /depends_why\.web-01-dep is a why of 1 to 300 characters/);
  assert.match(refused(['web-01-dep']), /depends_why is an object of dependency id to why/);
  assert.deepEqual(JSON.parse(F.sup(['ticket', 'show', 'web-02-me'])).depends_why, { 'web-01-dep': 'uses its parser' }, 'no refused set landed');
  // the edges: 300 characters once trimmed is a why; the body's own depends_on is the one checked
  const w300 = `  ${'y'.repeat(300)}  `;
  F.sup(['ticket', 'set', 'web-02-me', '--json', JSON.stringify({ depends_why: { 'web-01-dep': w300 } })]);
  assert.equal(JSON.parse(F.sup(['ticket', 'show', 'web-02-me'])).depends_why['web-01-dep'], w300);
  F.sup(['ticket', 'set', 'web-02-me', '--json', JSON.stringify({ depends_on: ['web-01-dep', 'web-03-other'], depends_why: { 'web-03-other': 'shares its table' } })]);
  assert.deepEqual(JSON.parse(F.sup(['ticket', 'show', 'web-02-me'])).depends_why, { 'web-03-other': 'shares its table' });
  assert.match(F.fails(['ticket', 'set', 'web-02-me', '--json', JSON.stringify({ depends_on: ['web-01-dep'], depends_why: { 'web-03-other': 'x' } })], { DEVTEAM_ROLE: 'supervisor' }), /depends_why names web-03-other, which is not in web-02-me's depends_on/);
});

test('C12: an older kit (its schema without claim, stack and depends_why) sets the lines aside as a newer kit\'s, and an op "end" line would fail it', () => {
  const file = path.join(F.old, 'docs/devteam/schema/log.schema.json');
  const was = cliRead(fs.readFileSync, fs, file);
  try {
    const s = JSON.parse(was.toString());
    s.properties.type.enum = s.properties.type.enum.filter((t) => !['claim', 'stack'].includes(t));
    delete s.$defs.types.claim;
    delete s.$defs.types.stack;
    delete s.$defs.types.ticket.properties.depends_why;
    delete s['x-id'].prefix.claim;
    delete s['x-id'].prefix.stack;
    for (const k of Object.keys(s['x-authority'].new)) s['x-authority'].new[k] = s['x-authority'].new[k].filter((t) => !['claim', 'stack'].includes(t));
    for (const k of Object.keys(s['x-authority'].set.ticket)) s['x-authority'].set.ticket[k] = s['x-authority'].set.ticket[k].filter((f) => f !== 'depends_why');
    fs.writeFileSync(file, JSON.stringify(s, null, 2));
    const old = F.checkWith(claimNew(), claimEnd(), stackNew());
    assert.equal(old.status, 0, old.said);
    assert.match(old.said, /a newer kit's line[^\n]*type "claim"/);
    assert.match(old.said, /a newer kit's line[^\n]*type "stack"/);
    const opEnd = F.checkWith(claimNew(), ['supervisor', { ...claimEnd()[1], id: `c-${stamp(7)}-supervisor`, op: 'end' }]);
    assert.equal(opEnd.status, 1, opEnd.said);
    assert.match(opEnd.said, /not a log line/);
  } finally {
    fs.writeFileSync(file, was);
  }
});

test('C14: the contract documents name every kind, event and cause the schema and the classifier use', () => {
  const wc = cliRead(fs.readFileSync, fs, path.join(root, 'test/contracts/wait-class.md'), 'utf8');
  assert.match(wc, /wait-class@1/);
  const rows = wc.split('\n').filter((l) => l.startsWith('|'));
  for (const kind of ['dependency', 'claim', 'owner', 'hold', 'stack-base', 'order-edge', 'superseded-edge', 'missing-edge', 'footprint-guess', 'resolved-hold']) {
    assert.ok(rows.some((r) => r.includes(`| \`${kind}\` |`)), `wait-class.md has a row for ${kind}`);
  }
  const cl = cliRead(fs.readFileSync, fs, path.join(root, 'test/contracts/claims.md'), 'utf8');
  for (const w of ['claims@1', 'stack@1', '`event`']) assert.ok(cl.includes(w), `claims.md names ${w}`);
  const s = kitSchema();
  // each cause in its own section's table: merged and superseded end both a claim and a stack
  const section = (h) => { const i = cl.indexOf(h); assert.ok(i >= 0, `claims.md has ${h}`); const j = cl.indexOf('\n## ', i + h.length); return cl.slice(i, j < 0 ? undefined : j); };
  const claimPart = section('\n## claims@1'), stackPart = section('\n## stack@1');
  for (const c of s.$defs.types.claim.properties.cause.enum) assert.ok(claimPart.includes(`\n| \`${c}\` |`), `claims.md's claims@1 table lists the cause ${c}`);
  for (const c of s.$defs.types.stack.properties.cause.enum) assert.ok(stackPart.includes(`\n| \`${c}\` |`), `claims.md's stack@1 table lists the cause ${c}`);
});

test('C15: ready --json, status --json and validate read the same before and after claim lines, a stack line and a depends_why', () => {
  P.land('web-01-dep');
  const strip = (v) => (Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !['generated_at', 'minutes_silent', 'last_seen'].includes(k) && !k.endsWith('_at')).map(([k, x]) => [k, strip(x)])) : v);
  const read = () => {
    const r = P.raw(['ready', '--json']);
    const s = P.raw(['status', '--json']);
    const v = P.raw(['validate']);
    assert.equal(r.status, 0, r.err);
    assert.equal(s.status, 0, s.err);
    return { ready: strip(JSON.parse(r.out)), status: strip(JSON.parse(s.out)), validate: { status: v.status, out: v.out, err: v.err } };
  };
  const was = read();
  assert.ok(was.ready.ready.some((x) => x.id === 'web-04-ready'), 'web-04-ready is a ready row');
  for (const [by, o] of [claimNew(11), ['supervisor', { ...claimEnd(12)[1], id: `c-${stamp(12)}-supervisor` }], stackNew(13)]) F.hand(by, o, 1000);
  F.sup(['ticket', 'set', 'web-04-ready', '--json', JSON.stringify({ depends_why: { 'web-01-dep': 'its parser' } })]);
  const now = read();
  assert.deepEqual(now.ready, was.ready, 'ready --json');
  assert.deepEqual(now.status, was.status, 'status --json');
  assert.deepEqual(now.validate, was.validate, 'validate');
});
