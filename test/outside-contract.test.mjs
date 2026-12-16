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

test('C4 integrity takes an outside line, an imported one, and a sighting another outside writer sets', () => {
  const ok = [
    ['a live line', outsideLine()], ['a live line with refs', outsideLine({ source_ref: 'notes/2026-12-15', refs: ['o-20261215-090000000-supervisor', 'kit-12-fix'], detail_cut: 5000 })], ['an imported line', importedLine()],
    ['no salience or valence', drop(outsideLine(), 'severity', 'valence')], ['a sighting set by another outside writer', setLine()], ['one field set', drop(setLine(), 'last_seen_at')],
  ];
  for (const r of judge(ok)) assert.deepEqual([r.integrity, r.checked], [null, []], `C4: ${r.label}`);
});

test('C5-C9 integrity refuses, naming why: the wrong file, another type or source, a field missing or off the contract, any other set or setter', () => {
  const top = `${MEET}.jsonl`;
  const sup = (more = {}) => ({ ...outsideLine({ by: 'supervisor' }), id: 'o-20261215-100000000-supervisor', ...more });
  const plainSup = drop(sup({ source: 'supervisor' }), ...SCHEMA['x-outside'].only);
  const cases = [
    ['C5: an outside line in a top-level file', outsideLine(), top, /an outside writer's lines belong in outside\/outside-google-meet-m202612\.jsonl/],
    ['C5: a supervisor line in outside/', plainSup, `outside/${MEET}.jsonl`, /outside\/ holds outside writers' lines only, not "supervisor"/],
    ['C5: a ticket line in outside/ under its own name', { ...plainSup, by: 'outside-12-fix', id: 'o-20261215-100000000-outside-12-fix' }, 'outside/outside-12-fix.jsonl', /outside\/ holds outside writers' lines only/],
    ["C5: another outside writer's file", outsideLine(), `outside/${NOTES}.jsonl`, /does not match the file's writer "outside-stacksbot-notion-m202612-2"/],
    ['C5: an id of another writer', outsideLine({ id: `o-20261215-100000000-${NOTES}` }), undefined, /a new id ends with its writer/],
    ['C6: another type', { v: 1, id: `k-20261215-100000000-${MEET}`, type: 'knowledge', op: 'new', at: '2026-12-15T10:00:00.000Z', by: MEET, kind: 'lesson', statement: 'x', scope: 'all' }, undefined, /outside may not create knowledge lines/],
    ['C6: another source', outsideLine({ source: 'owner' }), undefined, /source must be outside/],
    ['C7: no source', drop(outsideLine(), 'source'), undefined, /source is required/],
    ...['source_channel', 'observed_at', 'subject', 'kind', 'detail', 'source_key'].map((k) => [`C7: no ${k}`, drop(outsideLine(), k), undefined, new RegExp(`${k} is required`)]),
    ['C7: a key that is no slug', outsideLine({ source_key: 'acme date?' }), undefined, /source_key must be a slug/],
    ['C7: a key with a run of 21', outsideLine({ source_key: 'a'.repeat(21) }), undefined, /source_key must be a slug/],
    ["C7: the envelope's channel", outsideLine({ channel: 'chat' }), undefined, /channel is/],
    ['C7: a kind off x-outside', outsideLine({ kind: 'recurred' }), undefined, /kind must be one of lead, risk, decision, question, fyi, win/],
    ['C7: a severity off the words', outsideLine({ severity: 4 }), undefined, /severity must be one of 3, 2, 1/],
    ['C7: a time with no milliseconds', outsideLine({ observed_at: '2026-12-15T09:00:00Z' }), undefined, /observed_at must be in UTC to the millisecond/],
    ["C7: a field of another kind of line (a sensor's)", outsideLine({ detector: 'sensor' }), undefined, /detector is not a field here/],
    ['C7: triage on a line not imported', outsideLine({ triage: 'acted' }), undefined, /triage is on an imported line only/],
    ["C7: another system's import", importedLine({ imported: { system: 'acme', id: 'row-1' } }), undefined, /imported system must be its writer's system/],
    ['C7: an id that names two writers', outsideLine({ id: `o-20261215-100000000-supervisor-${MEET}` }), undefined, /a new id names its writer whole/],
    ['C7: a valence off the words', outsideLine({ valence: 2 }), undefined, /valence must be one of 1, 0, -1/],
    ['C7: a detail_cut that is no count', outsideLine({ detail_cut: 0 }), undefined, /detail_cut must be a whole number from 1/],
    ['C7: a source_ref of two lines', outsideLine({ source_ref: 'a\nb' }), undefined, /source_ref must be one line/],
    ['C7: 11 refs', outsideLine({ refs: Array(11).fill('kit-12-fix') }), undefined, /refs must have at most 10 ids/],
    ['C7: sightings on a line not imported', outsideLine({ sightings: 2 }), undefined, /sightings is on an imported line only/],
    ['C7: last_seen_at on a line not imported', outsideLine({ last_seen_at: '2026-12-15T09:30:00.000Z' }), undefined, /last_seen_at is on an imported line only/],
    ...[[{ id: 'x'.repeat(201) }, /imported id must be at most 200/], [{ id: undefined }, /imported id must be text/], [{ url: 'javascript:alert(1)' }, /imported url must be an http/], [{ props: { a: { b: 1 } } }, /imported props "a" must be text/], [{ page: 1 }, /imported has no page field/]].map(([more, why]) => [`C7: imported ${Object.keys(more)[0]}`, importedLine({ imported: { system: 'stacksbot-notion', id: 'row-1', ...more } }), undefined, why]),
    ['C8: a line over 4,096 bytes', outsideLine({ detail: '会'.repeat(1300) }), undefined, /at most 4096 bytes/],
    ['C9: another field set', { ...setLine(), detail: 'changed' }, undefined, /outside may not set observation\.detail/],
    ['C9: triage set', { ...drop(setLine(), 'sightings', 'last_seen_at'), triage: 'acted' }, undefined, /outside may not set observation\.triage/],
    ['C9: sightings that are no count', setLine({ sightings: 0 }), undefined, /sightings must be a whole number from 1/],
    ['C9: a last_seen_at not in UTC', setLine({ last_seen_at: '2026-12-15T10:30:00.000+02:00' }), undefined, /last_seen_at must be in UTC/],
    ["C9: a set on the supervisor's observation", setLine({ id: 'o-20261215-100000000-supervisor' }), undefined, /sets outside observations only/],
    ['C9: the supervisor setting sightings', drop(setLine({}, 'supervisor'), 'last_seen_at'), 'supervisor-2026-12.jsonl', /sightings is on an outside writer's observation only/],
    ['C9: a ticket setting last_seen_at', drop(setLine({}, 'kit-12-fix'), 'sightings'), 'kit-12-fix.jsonl', /last_seen_at is on an outside writer's observation only/],
    ['C9: an outside field on a supervisor line', { ...plainSup, observed_at: '2026-12-15T09:00:00.000Z' }, 'supervisor-2026-12.jsonl', /observed_at is on an outside writer's observation only/],
  ];
  for (const r of judge(cases)) {
    assert.match(String(r.integrity), r.why, r.label);
    assert.ok(r.checked.length, `${r.label}: checkLine refuses it too`);
  }
  // at the limit: 4,096 bytes with the newline passes, one more doesn't
  const size = (l) => Buffer.byteLength(`${JSON.stringify(l)}\n`);
  const full = outsideLine({ detail: 'x'.repeat(LINE_MAX - size(outsideLine({ detail: '' }))) });
  assert.equal(size(full), LINE_MAX);
  assert.deepEqual(judge([['full', full], ['over', { ...full, detail: `${full.detail}x` }]]).map((r) => r.integrity === null), [true, false], 'C8: the limit is 4,096 bytes');
});

test('C10-C11 provenance and stage: outside by the writer, never by the word', () => {
  const rec = (l) => { const { by, at, ...o } = l; return { ...o, created_by: by, created_at: at }; };
  const mine = rec(outsideLine()), sup = { ...mine, created_by: 'supervisor' }, owner = { ...mine, created_by: 'owner' };
  const reading = { type: 'observation', kind: 'reading', source: 'prod', created_by: 'supervisor' }, note = { type: 'observation', kind: 'note', source: 'supervisor', created_by: 'supervisor' };
  const [pMine, pRaw, pSup, pOwner, pReading, sMine, sRaw, sSup, sReading, sNote, sAct, sTicket, from] = probe([
    ['provenanceOf', mine], ['provenanceOf', outsideLine()], ['provenanceOf', sup], ['provenanceOf', owner], ['provenanceOf', reading], ['stageOf', mine], ['stageOf', outsideLine()], ['stageOf', sup], ['stageOf', reading], ['stageOf', note], ['stageOf', { type: 'act', created_by: MEET }], ['stageOf', { type: 'ticket' }], ['SOURCE_FOR'],
  ]);
  assert.deepEqual(pMine, { from: 'outside', ref: 'google-meet' }, 'C10: an outside writer\'s line');
  assert.deepEqual(pRaw, pMine, 'C10: the same on a raw line');
  assert.equal(pSup.from, 'supervisor', 'C10: a supervisor line with source outside');
  assert.equal(pOwner.from, 'owner', 'C10: an owner line with source outside');
  assert.deepEqual(pReading, { from: 'sensor', ref: 'goal-measure' }, 'C10: another line, as before');
  assert.deepEqual([sMine, sRaw], ['outside', 'outside'], 'C11: an outside line, folded or raw');
  assert.deepEqual([sSup, sReading, sNote, sAct, sTicket], ['observe', 'measurement', 'observe', 'act', null], 'C11: others, as before');
  assert.deepEqual(from.supervisor, ['owner-answer', 'owner-thread', 'owner-chat', 'retro', 'supervisor'], 'C10: what the supervisor may claim');
  assert.ok(SCHEMA['x-ooda'].sources.includes('outside') && SCHEMA['x-ooda']['x-source-words'].outside, 'C10: the word is in the schema');
  // and the command refuses it
  const r = F.run(F.old, ['observe', '--subject', 'app', '--kind', 'fyi', '--detail', 'x', '--source', 'outside'], { DEVTEAM_ROLE: 'supervisor' });
  assert.notEqual(r.status, 0, 'C10: observe --source outside by the supervisor');
  assert.match(r.err, /a supervisor's observation is from/, 'C10: and says why');
  // nor does a session that calls itself an outside writer get a line in
  const w = F.run(F.old, ['observe', '--subject', 'app', '--kind', 'fyi', '--detail', 'x', '--source', 'outside', '--key', 'a-1'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: MEET });
  assert.notEqual(w.status, 0, 'C10: observe by a session named as an outside writer');
  assert.match(w.err, /log line refused: an outside writer's lines belong in outside\//, 'C10: and says why');
});

test('C17-C18 outsideRowProblems: the example passes; each cap and type names its one field', () => {
  const [ok, min, live] = probe([['outsideRowProblems', EXAMPLE[0]], ['outsideRowProblems', EXAMPLE[1]], ['outsideRowProblems', { ...drop(EXAMPLE[1], 'id'), source_ref: 'notes/1', refs: ['kit-12-fix'] }, { as: 'live' }]]);
  assert.deepEqual([ok, min, live], [[], [], []], 'C17: the example rows, and a live one');
  const full = EXAMPLE[0];
  const bad = [
    ...['id', 'observed_at', 'source_channel', 'subject', 'detail', 'source_key'].flatMap((k) => [[k, drop(full, k)], [k, { ...full, [k]: 7 }], [k, { ...full, [k]: null }], [k, { ...full, [k]: '' }]]),
    ['id', { ...full, id: 'x'.repeat(201) }], ['subject', { ...full, subject: 'é'.repeat(201) }], ['subject', { ...full, subject: 'two\nlines' }], ['source_key', { ...full, source_key: Array(11).fill('a'.repeat(19)).join('-') }], ['source_key', { ...full, source_key: 'not a slug' }],
    ['source_channel', { ...full, source_channel: 'Google Meet' }], ['source_channel', { ...full, source_channel: 'a'.repeat(41) }],
    ['observed_at', { ...full, observed_at: '2026-07-03' }], ['observed_at', { ...full, observed_at: '2026-07-03T09:30:00' }], ['observed_at', { ...full, observed_at: '2026-02-30T09:30:00Z' }], ['last_seen_at', { ...full, last_seen_at: 'yesterday' }],
    ['kind', { ...full, kind: 'Risk' }], ['salience', { ...full, salience: 3 }], ['valence', { ...full, valence: 'toString' }], ['kind', { ...full, kind: null }], ['triage', { ...full, triage: 'done' }],
    ['url', { ...full, url: `https://notes.example/${'a'.repeat(480)}` }], ['url', { ...full, url: 'javascript:alert(1)' }], ['url', { ...full, url: 'https://ana:pw@notes.example/' }],
    ['sightings', { ...full, sightings: 0 }], ['sightings', { ...full, sightings: 1.5 }], ['sightings', { ...full, sightings: '3' }],
    ['props', { ...full, props: [] }], ['props', { ...full, props: { a: { b: 1 } } }], ['props', { ...full, props: { a: [[1]] } }], ['props', { ...full, props: { a: Array(51).fill(1) } }], ['props', { ...full, props: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, 1])) }], ['props', { ...full, props: { a: 'x'.repeat(1493) } }],
    ['Kind', { ...full, Kind: 'risk' }], ['source_ref', { ...full, source_ref: 'x' }],
  ];
  each('outsideRowProblems', bad.map(([, r]) => r)).forEach((ps, i) => assert.deepEqual(ps.map((p) => p.field), [bad[i][0]], `C18: ${JSON.stringify(bad[i][1][bad[i][0]] ?? null).slice(0, 60)} for ${bad[i][0]}: ${JSON.stringify(ps)}`));
  const most = { ...full, id: 'x'.repeat(200), subject: 'é'.repeat(200), source_key: Array(10).fill('a'.repeat(19)).join('-'), source_channel: 'a'.repeat(40), url: `https://notes.example/${'a'.repeat(478)}`, props: { ...Object.fromEntries(Array.from({ length: 39 }, (_, i) => [`k${i}`, 1])), list: Array(50).fill(1) } };
  const liveBad = [['refs', { refs: Array(11).fill('kit-12-fix') }], ['refs', { refs: ['not an id'] }], ['source_ref', { source_ref: 'x'.repeat(201) }], ['id', { id: 'x' }], ['triage', { triage: 'acted' }]];
  const [atCaps, propsAt, notRow, two, ...lives] = probe([['outsideRowProblems', most], ['outsideRowProblems', { ...full, props: { a: 'x'.repeat(1492) } }], ['outsideRowProblems', ['x']], ['outsideRowProblems', { ...full, kind: 'x', url: 7 }], ...liveBad.map(([, more]) => ['outsideRowProblems', { ...drop(EXAMPLE[1], 'id'), ...more }, { as: 'live' }])]);
  assert.equal(most.url.length, 500);
  assert.deepEqual([atCaps, propsAt, ...each('outsideRowProblems', [{ ...drop(EXAMPLE[1], 'id'), source_ref: 'x'.repeat(200), refs: Array(10).fill('kit-12-fix') }], { as: 'live' })], [[], [], []], 'C18: a row at every cap passes');
  assert.deepEqual([notRow.map((p) => p.field), two.map((p) => p.field)], [['row'], ['kind', 'url']], 'C18: no object; every problem of a row, not the first');
  lives.forEach((ps, i) => assert.deepEqual(ps.map((p) => p.field), [liveBad[i][0]], `C18: live ${liveBad[i][0]}`));
});

test('C19 the fake: the same rows each time, ones the kit accepts, and the key slug is gitleaks.toml\'s', () => {
  assert.deepEqual(outsideRows(40, { wild: true }), outsideRows(40, { wild: true }), 'C19: the same rows');
  assert.deepEqual(outsideRows(10).slice(5), outsideRows(10, { start: 6 }).slice(0, 5), 'C19: overlapping calls share rows');
  const rows = [...outsideRows(60), ...outsideRows(60, { wild: true, seed: 3 })];
  assert.equal(new Set(outsideRows(60).map((r) => r.id)).size, 60, 'C19: ids of their own');
  assert.deepEqual([...each('outsideRowProblems', rows), ...each('outsideRowProblems', outsideRows(60, { live: true }), { as: 'live' })].flat(), [], 'C19: every row passes');
  const slug = SCHEMA['x-outside'].source_key.slice(1, -1);
  assert.ok(fs.readFileSync(new URL('docs/devteam/gitleaks.toml', root), 'utf8').includes(`[ \\t]*"${slug}[" \\t]$`), 'C19: source_key is the slug gitleaks.toml allowlists');
});
