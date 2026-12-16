// kit-1416: outside@1 and outside-row@1. An outside observation is written by a writer of class outside
// (OUTSIDE_WRITER), in outside/<writer>.jsonl only; integrity holds its whole shape; provenanceOf and
// stageOf say outside for it and for nothing else. outsideRowProblems checks a row, and outsideFields
// makes it the fields of a line that fits. The functions run inside a fixture project's own kit (a copy
// whose dispatch calls them). Each test names its checks (C1…) in kit-1416's acceptance table.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture } from './lib/kit.mjs';
import { outsideRows } from './lib/outside-fake.mjs';

const root = new URL('..', import.meta.url);
const SCHEMA = JSON.parse(fs.readFileSync(new URL('docs/devteam/schema/log.schema.json', root), 'utf8'));
const EXAMPLE = fs.readFileSync(new URL('test/fixtures/outside/rows.jsonl', root), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const MEET = 'outside-google-meet-m202612', NOTES = 'outside-stacksbot-notion-m202612-2';
const LINE_MAX = 4096;

let F, PROBE, CALLS;
before(() => {
  F = fleetFixture('outside-contract');
  const kitFile = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const src = fs.readFileSync(kitFile, 'utf8');
  const a = src.indexOf('/* dispatch start */');
  const b = src.indexOf('/* dispatch end */');
  assert.ok(a > 0 && b > a, 'the dispatch region in devteam.mjs');
  PROBE = path.join(path.dirname(kitFile), 'outside-contract-probe.mjs');
  CALLS = path.join(F.base, 'calls.json');
  // the file OUTSIDE_CALLS names holds a list of calls [fn, ...args]; the probe prints their results, in order
  const names = ['writerClass', 'writerOfFile', 'integrity', 'checkLine', 'provenanceOf', 'stageOf', 'outsideRowProblems', 'outsideFields'];
  fs.writeFileSync(PROBE, `${src.slice(0, a)}/* dispatch start */\n{\n  const calls = JSON.parse(fs.readFileSync(process.env.OUTSIDE_CALLS, 'utf8'));\n  const fns = { ${names.map((n) => `${n}: (...x) => ${n}(...x)`).join(', ')}, SOURCE_FOR: () => SOURCE_FOR };\n  out(JSON.stringify(calls.map(([fn, ...args]) => fns[fn](...args) ?? null)));\n}\n${src.slice(b)}`);
});
after(() => F?.done());

const probe = (calls) => {
  fs.writeFileSync(CALLS, JSON.stringify(calls));
  const r = spawnSync(process.execPath, [PROBE], { cwd: F.old, env: { ...F.env({}), DEVTEAM_OWN_KIT: '1', OUTSIDE_CALLS: CALLS }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL', maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, `the probe ran: ${r.stderr}`);
  return JSON.parse(r.stdout);
};
const each = (fn, list, ...more) => probe(list.map((x) => [fn, x, ...more]));

// a line as an outside writer writes it, live (no imported), then with whatever a test changes
const outsideLine = (more = {}, by = more.by ?? MEET) => ({
  v: 1, id: `o-20261215-100000000-${by}`, type: 'observation', op: 'new', at: '2026-12-15T10:00:00.000Z', by,
  source: 'outside', source_channel: 'google-meet', observed_at: '2026-12-15T09:00:00.000Z', subject: 'Acme asks for a date', kind: 'risk', severity: 3, valence: -1,
  detail: 'They want a fixed launch date.', source_key: 'meet.acme-date', ...more,
});
const importedLine = (more = {}) => outsideLine({ imported: { system: 'stacksbot-notion', id: 'row-1', url: 'https://notes.example/1', props: { people: 3 } }, triage: 'acted', sightings: 2, last_seen_at: '2026-12-15T09:30:00.000Z', ...more }, NOTES);
const setLine = (more = {}, by = MEET) => ({ v: 1, id: `o-20261215-100000000-${NOTES}`, type: 'observation', op: 'set', at: '2026-12-15T11:00:00.000Z', by, sightings: 2, last_seen_at: '2026-12-15T10:30:00.000Z', ...more });
const fileOf = (l) => `outside/${l.by}.jsonl`;
// what integrity (no schema walk, as every reader runs it) and checkLine (as writers do) say of each line
const judge = (cases) => {
  const said = probe(cases.flatMap(([, l, file = fileOf(l)]) => [['integrity', l, file], ['checkLine', l, file]]));
  return cases.map(([label, , , why], i) => ({ label, why, integrity: said[i * 2], checked: said[i * 2 + 1] }));
};
const drop = (o, ...ks) => Object.fromEntries(Object.entries(o).filter(([k]) => !ks.includes(k)));

test('C1-C2 writerClass: an outside writer by its name alone, and no ticket id ever one', () => {
  const yes = [MEET, NOTES, 'outside-acme-m202601', 'outside-a1-b2-c3-d4-m202612-12', 'outside-1-m202612', `outside-${'a'.repeat(40)}-m202612`];
  const no = ['outside-12-fix', 'outside-acme-202612', 'outside-12-m202612', 'outside-acme-12-m202612', 'outside-m202612', 'outside-acme-m202613', 'outside-acme-m202600', 'outside-acme-m202612-1', 'outside-acme-m202612-02', 'outside-m202611-m202612',
    'outside-a-b-c-d-e-m202612', `outside-${'a'.repeat(41)}-m202612`, 'outside-Acme-m202612', 'outside-acme-m202612\n', 'xoutside-acme-m202612', 'outside'];
  // ticket ids the schema's own pattern takes, most of them built to look like an outside writer
  const id = new RegExp(SCHEMA['x-id'].keyed.ticket);
  const pick = (xs, n) => xs[n % xs.length];
  const ids = Array.from({ length: 200 }, (_, i) => `${pick(['outside', 'outside-acme', 'outside-google-meet', 'kit', 'outside-m202612'], i)}-${pick(['12', '07', '202612', '1416'], i >> 2)}-${pick(['m202612', 'm202612-2', 'fix', 'acme-m202612', 'outside-acme-m202612', 'a1'], i >> 1)}${i % 7 ? '' : `-${i}`}`);
  for (const x of ids) assert.match(x, id, 'a ticket id');
  assert.deepEqual(each('writerClass', ids).map((c, i) => [ids[i], c]).filter(([, c]) => c !== 'ticket'), [], 'C2: 200 ticket ids');
  assert.deepEqual(each('writerClass', ['owner', 'supervisor', 'responder', 'plan-outside-acme-m202612', 'session-t-20261215-100000000-owner']), ['owner', 'supervisor', 'responder', 'planner', 'session'], 'C2: the other classes');
  assert.deepEqual(each('writerClass', yes), yes.map(() => 'outside'), 'C1: outside writers');
  assert.deepEqual(each('writerClass', no), no.map(() => 'ticket'), 'C1: names that are not outside writers');
});

test('C3 writerOfFile: an outside writer has a file in outside/ and nowhere else', () => {
  const files = { 'outside/outside-acme-m202612.jsonl': 'outside-acme-m202612', [`outside/${NOTES}.jsonl`]: NOTES, 'outside/kit-12-fix.jsonl': null, 'outside/supervisor-2026-12.jsonl': null, 'outside/x/outside-acme-m202612.jsonl': null, 'other/outside-acme-m202612.jsonl': null,
    'outside-acme-m202612.jsonl': null, 'outside-12-fix.jsonl': 'outside-12-fix', 'supervisor-2026-12.jsonl': 'supervisor', 'plan-x-2026-12.jsonl': 'plan-x', 'responder.jsonl': 'responder' };
  assert.deepEqual(Object.fromEntries(each('writerOfFile', Object.keys(files)).map((w, i) => [Object.keys(files)[i], w])), files, 'C3');
});
