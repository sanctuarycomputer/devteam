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
  const names = ['writerClass', 'writerOfFile', 'integrity', 'checkLine', 'parseLines', 'provenanceOf', 'stageOf', 'outsideRowProblems', 'outsideFields'];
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
// calls in a run of their own, so a throw fails the asking check, not the probe: null when it threw
const alone = (calls) => {
  fs.writeFileSync(CALLS, JSON.stringify(calls));
  const r = spawnSync(process.execPath, [PROBE], { cwd: F.old, env: { ...F.env({}), DEVTEAM_OWN_KIT: '1', OUTSIDE_CALLS: CALLS }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  return r.status === 0 ? JSON.parse(r.stdout) : null;
};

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
  // as written, read as every reader reads it: over 4,096 bytes but under 4,096 characters, each compact form well under
  const wide = outsideLine({ detail: '会'.repeat(1000) }), text = JSON.stringify(wide);
  const raws = [text.replace('{"v":1,', `{"v":1,${' '.repeat(800)}`), text.replace('"subject":', `"subject":"${'s'.repeat(800)}","subject":`), text.replace('{"v":1,', `{"v":1,"zzz":"${'z'.repeat(800)}",`)];
  assert.ok(size(wide) < LINE_MAX && raws.every((r) => Buffer.byteLength(`${r}\n`) > LINE_MAX && r.length < LINE_MAX));
  const read = probe(raws.map((r) => ['parseLines', r, fileOf(wide), { validate: false }]));
  read.forEach((p, i) => assert.ok(p.lines.length === 0 && /longer than 4096 bytes/.test(p.errors.join()), `C8: line ${i + 1} as written (padded, a duplicate key, an unknown field): ${JSON.stringify(p.errors)}`));
  // the newline counts: padded to 4,096 bytes with it is read, to 4,097 is not (task-2 confirm review F1)
  const edge = outsideLine({ detail: 'x'.repeat(LINE_MAX - 5 - size(outsideLine({ detail: '' }))) }), et = JSON.stringify(edge);
  const pads = [5, 6].map((n) => et.replace('{"v":1,', `{"v":1,${' '.repeat(n)}`));
  assert.deepEqual(pads.map((r) => Buffer.byteLength(`${r}\n`)), [LINE_MAX, LINE_MAX + 1]);
  const atEdge = probe(pads.map((r) => ['parseLines', r, fileOf(edge), { validate: false }]));
  assert.deepEqual(atEdge.map((p) => p.lines.length), [1, 0], `C8: the newline counts toward 4,096 bytes as written: ${JSON.stringify(atEdge.map((p) => p.errors))}`);
  // another file's line over 4,096 bytes but not characters reads as before
  const big = { ...plainSup, detail: '会'.repeat(1400) };
  const [kept] = probe([['parseLines', JSON.stringify(big), 'supervisor-2026-12.jsonl', { validate: false }]]);
  assert.ok(Buffer.byteLength(JSON.stringify(big)) > LINE_MAX && kept.lines.length === 1 && kept.errors.length === 0, `C8: a supervisor line of ${Buffer.byteLength(JSON.stringify(big))} bytes reads as before: ${JSON.stringify(kept.errors)}`);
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
  // a writer that is no text reads as nobody's, and nothing throws
  const odd = { type: 'observation', kind: 'note', by: { toString: 1 } };
  assert.deepEqual(alone([['provenanceOf', odd]])?.[0]?.from ?? 'threw', 'worker', 'C10: a writer that is no text');
  assert.deepEqual(alone([['stageOf', odd]]), ['observe'], 'C11: a writer that is no text');
});

test('C12-C13 outsideFields: the vocabulary, the scrub, and what it refuses', () => {
  const row = EXAMPLE[1];
  const words = { kind: SCHEMA['x-outside'].kinds, salience: { high: 3, medium: 2, low: 1 }, valence: { positive: 1, neutral: 0, negative: -1 } };
  assert.deepEqual(words.kind, ['lead', 'risk', 'decision', 'question', 'fyi', 'win'], 'C12: the six kinds');
  const asked = [...words.kind.map((kind) => [{ kind }, 'kind', kind]), ...Object.entries(words.salience).map(([w, n]) => [{ salience: w }, 'severity', n]), ...Object.entries(words.valence).map(([w, n]) => [{ valence: w }, 'valence', n])];
  probe(asked.map(([more]) => ['outsideFields', { ...row, ...more }, { by: NOTES }])).forEach((r, i) => assert.equal(r.fields?.[asked[i][1]], asked[i][2], `C12: ${JSON.stringify(asked[i][0])}`));
  const [none, ...wrong] = probe([{}, { kind: 'Risk' }, { salience: 'urgent' }, { valence: 'constructor' }].map((more) => ['outsideFields', { ...row, ...more }, { by: NOTES }]));
  assert.deepEqual([none.fields.kind, 'severity' in none.fields, 'valence' in none.fields], ['fyi', false, false], 'C12: words left out');
  wrong.forEach((r, i) => assert.deepEqual([r.fields, r.problems.map((p) => p.field)], [null, [['kind', 'salience', 'valence'][i]]], 'C12: a word off the list'));

  const secret = 'write to ana@acme.example, token=abc123def456, from 203.0.113.9';
  const [full, live] = probe([
    ['outsideFields', { ...EXAMPLE[0], subject: 'Ask ana@acme.example', detail: secret, props: { who: 'ana@acme.example', list: ['bo@acme.example', 4], n: 2 } }, { by: NOTES }],
    ['outsideFields', outsideRows(1, { live: true })[0], { by: MEET, live: true }],
  ]);
  assert.equal(full.fields.subject, 'Ask [email]', 'C13: subject');
  assert.equal(full.fields.detail, 'write to [email], token=[redacted], from [ip]', 'C13: detail');
  assert.deepEqual(full.fields.imported.props, { who: '[email]', list: ['[email]', 4], n: 2 }, 'C13: strings in props, the rest as they were');
  assert.deepEqual(drop(full.fields, 'subject', 'detail', 'imported'), { type: 'observation', op: 'new', source: 'outside', source_channel: 'google-meet', observed_at: '2026-07-03T09:30:00.000Z', kind: 'risk', severity: 3, valence: -1, source_key: 'meet.acme-weekly.launch-date', triage: 'acted', sightings: 3, last_seen_at: '2026-07-10T09:30:00.000Z' }, 'C13: the rest of the row, its times in UTC');
  assert.deepEqual(drop(full.fields.imported, 'props'), { system: 'stacksbot-notion', id: EXAMPLE[0].id, url: EXAMPLE[0].url }, 'C13: where it came from');
  assert.ok(live.fields && !('imported' in live.fields), 'C13: a live row has no imported');
  // a claim link's token goes, as appendLog would take it: an import's batch isn't written through appendLog
  const claim = 'https://box.example/auth/claim#tok3nvalue';
  const grows = { ...row, subject: `${'x '.repeat(96)}a@b.co` };
  const [deep, link, nested, trimmed, longer, wide, far, huge] = probe([
    ['outsideFields', { ...row, detail: `https://box.example/auth/claim?${'a%23'.repeat(12)}b#x` }, { by: NOTES }],
    ['outsideFields', { ...row, detail: `open ${claim} now` }, { by: NOTES }],
    ['outsideFields', { ...row, detail: 'open https://box.example/auth/claim?a%23tok3nvalue#x now' }, { by: NOTES }], ['outsideFields', { ...row, subject: ' Ask Acme ', detail: ' A date. ' }, { by: NOTES }],
    ['outsideFields', grows, { by: NOTES }], ['outsideFields', { ...row, props: { a: 'a@b.co '.repeat(212) } }, { by: NOTES }],
    ['outsideFields', { ...row, observed_at: '9999-12-31T23:30:00-05:00' }, { by: NOTES }], ['outsideFields', { ...row, detail: ` ${'word '.repeat(4000)}` }, { by: NOTES }],
  ]);
  assert.equal(link.fields.detail, 'open https://box.example/auth/claim#… now', 'C13: a claim link');
  assert.ok(nested.fields.detail.startsWith('open https://box.example/auth/claim?a%23…') && !nested.fields.detail.includes('tok3nvalue'), `C13: a claim link one pass leaves a token in: ${nested.fields.detail}`);
  assert.deepEqual([deep.fields, deep.problems.map((p) => p.field)], [null, ['row']], 'C13: a claim link too deep to hide');
  assert.match(deep.problems[0].why, /claim link/, 'C13: a claim link too deep to hide, and says so');
  assert.deepEqual([trimmed.fields.subject, trimmed.fields.detail], ['Ask Acme', 'A date.'], 'C13: subject and detail trimmed');
  assert.equal(longer.fields?.subject.length ?? 0, 199, 'C13: a scrub that still fits its cap');
  assert.deepEqual([wide.fields, wide.problems.map((p) => p.field)], [null, ['props']], 'C13: props past its cap once scrubbed');
  assert.match(wide.problems[0].why, /once scrubbed/, 'C13: and says so');
  assert.deepEqual([far.fields, far.problems.map((p) => p.field)], [null, ['observed_at']], 'C13: a time with no four-digit year in UTC');
  assert.equal(huge.fields.detail_cut, 19999, 'C13: past what the scrub reads, detail_cut is the whole length, trimmed');
  // trimmed before the scrub reads it: space past 16,384 characters is no text to cut
  const [padded, buried] = probe([['outsideFields', { ...row, detail: `${'d'.repeat(100)}${' '.repeat(17000)}` }, { by: NOTES }], ['outsideFields', { ...row, detail: `${' '.repeat(16390)}text` }, { by: NOTES }]]);
  assert.deepEqual([padded.fields.detail.length, 'detail_cut' in padded.fields, buried.fields.detail, 'detail_cut' in buried.fields], [100, false, 'text', false], 'C13: trimmed before the scrub');
});

test('C14-C15 outsideFields: 1,000 generated rows each fit a line, detail cut at a character and marked', () => {
  const rows = outsideRows(1000, { wild: true });
  const lines = probe(rows.map((r) => ['outsideFields', r, { by: NOTES }])).map((r, i) => {
    assert.ok(r.fields, `C14: row ${i + 1}: ${JSON.stringify(r.problems)}`);
    const { type, op, ...body } = r.fields;
    return { v: 1, id: `o-20261215-${String(100000000 + i)}-${NOTES}`, type, op, at: '2026-12-15T10:00:00.000Z', by: NOTES, ...body };
  });
  let cut = 0;
  lines.forEach((l, i) => {
    const n = Buffer.byteLength(`${JSON.stringify(l)}\n`), whole = rows[i].detail.trim();
    assert.ok(n <= LINE_MAX, `C14: row ${i + 1} is ${n} bytes`);
    if (!('detail_cut' in l)) return assert.equal(l.detail, whole, `C14: row ${i + 1} is whole`);
    cut += 1;
    assert.equal(l.detail_cut, [...whole].length, `C14: row ${i + 1} says how long it was`);
    assert.ok(whole.startsWith(l.detail) && l.detail.length < whole.length, `C14: row ${i + 1} keeps its start`);
    const next = [...whole.slice(l.detail.length)][0];
    assert.ok(!/[\uD800-\uDBFF]$/.test(l.detail) && n + Buffer.byteLength(JSON.stringify(next)) - 2 > LINE_MAX, `C14: row ${i + 1} is cut at a character, with no room for the next`);
  });
  assert.ok(cut > 100 && cut < 900, `C14: some rows are cut and some whole (${cut})`);
  assert.deepEqual(probe(lines.map((l) => ['integrity', l, `outside/${NOTES}.jsonl`])).filter(Boolean), [], 'C14: integrity takes every one');

  // everything but detail: at most 3,500 bytes as its line, envelope included
  const wide = (n) => ({ ...EXAMPLE[1], subject: '会'.repeat(200), id: '会'.repeat(200), url: `https://notes.example/${'a'.repeat(400)}`, props: { a: 'x'.repeat(n) } });
  const rest = (r) => { const { type, op, detail, ...body } = r.fields; return Buffer.byteLength(`${JSON.stringify({ v: 1, id: `o-20261215-100000000-${NOTES}`, type, op, at: '2026-12-15T10:00:00.000Z', by: NOTES, ...body, detail: '' })}\n`); };
  const [first] = probe([['outsideFields', wide(1), { by: NOTES }]]);
  const room = 3500 - rest(first) + 1;
  const [at, over] = probe([room, room + 1].map((n) => ['outsideFields', { ...wide(n), detail: 'y'.repeat(9000) }, { by: NOTES }]));
  assert.ok(at.fields?.detail.length > 500, `C15: at 3,500 bytes detail keeps its room: ${JSON.stringify(at.problems)}`);
  assert.deepEqual([over.fields, over.problems.map((p) => p.field)], [null, ['row']], 'C15: past 3,500 bytes');
  assert.match(over.problems[0].why, /everything but detail must be at most 3500 bytes as its log line \(3501\)/, 'C15: and says so');
  // a lone surrogate is the six bytes JSON gives it (\udxxx), not the three a decoder would
  const [lone] = probe([['outsideFields', { ...EXAMPLE[1], detail: '\uD800'.repeat(3000) }, { by: NOTES }]]);
  const { type: lt, op: lo, ...lb } = lone.fields;
  const loneLine = { v: 1, id: `o-20261215-100000000-${NOTES}`, type: lt, op: lo, at: '2026-12-15T10:00:00.000Z', by: NOTES, ...lb };
  const loneBytes = Buffer.byteLength(`${JSON.stringify(loneLine)}\n`);
  assert.ok(loneBytes <= LINE_MAX && lone.fields.detail_cut === 3000 && LINE_MAX - loneBytes < 6, `C14: lone surrogates, cut to the byte: ${loneBytes}`);
  assert.deepEqual(probe([['integrity', loneLine, `outside/${NOTES}.jsonl`]]), [null], 'C14: and integrity takes it');
});

test('C16 outsideFields: whole for a scan, then fitted again after a redaction', () => {
  const row = { ...EXAMPLE[1], detail: 'z'.repeat(6000) };
  const [whole] = probe([['outsideFields', row, { by: NOTES, fit: false }]]);
  assert.equal(whole.fields.detail.length, 6000, 'C16: fit false leaves detail whole');
  const line = { v: 1, id: `o-20261215-100000000-${NOTES}`, at: '2026-12-15T10:00:00.000Z', by: NOTES, ...whole.fields, detail: `[secret]${'z'.repeat(5990)}` };
  const [again] = probe([['outsideFields', line, { by: NOTES, refit: true }]]);
  assert.equal(again.fields.detail_cut, 5998, 'C16: cut now, and marked');
  const { type, op, ...body } = again.fields;
  const [twice, longer] = probe([['outsideFields', again.fields, { by: NOTES, refit: true }], ['outsideFields', { ...again.fields, detail: `[secret]${again.fields.detail}` }, { by: NOTES, refit: true }]]);
  assert.deepEqual(twice.fields, again.fields, 'C16: a line that fits is left as it is');
  assert.equal(longer.fields.detail_cut, 5998, 'C16: cut again, its first length kept');
  const spaced = { ...again.fields, detail: `${again.fields.detail.slice(0, -1)} ` };
  const [kept, ...none] = probe([spaced, null, 'text', []].map((x) => ['outsideFields', x, { by: NOTES, refit: true }]));
  assert.deepEqual(kept.fields, spaced, 'C16: a fitted line cut after a space is left as it is');
  assert.deepEqual(none.map((r) => [r.fields, r.problems.map((p) => p.field)]), [[null, ['row']], [null, ['row']], [null, ['row']]], 'C16: a refit of no object is a problem');
  // a redaction that shortens a claim link's query past the rule's cap brings it into reach: settled again
  const reach = { ...again.fields, detail: `https://box.example/auth/claim?${'q'.repeat(2040)}${'k'.repeat(20)}#tok3nvalue` };
  const [blank, near] = probe([['outsideFields', { ...again.fields, detail: `${' '.repeat(5000)}text` }, { by: NOTES, refit: true }], ['outsideFields', { ...reach, detail: reach.detail.replace('k'.repeat(20), '[secret]') }, { by: NOTES, refit: true }]]);
  assert.deepEqual([blank.fields, blank.problems.map((p) => p.field)], [null, ['detail']], 'C16: a cut that leaves only blank space');
  assert.ok(near.fields && !near.fields.detail.includes('tok3nvalue'), `C16: a claim link a redaction brought into reach: ${near.fields?.detail.slice(-30)}`);
  // its own run: a refit that can't hide a link must say so, not throw
  fs.writeFileSync(CALLS, JSON.stringify([['outsideFields', { ...again.fields, detail: `https://box.example/auth/claim?${'a%23'.repeat(12)}b#x` }, { by: NOTES, refit: true }]]));
  const run = spawnSync(process.execPath, [PROBE], { cwd: F.old, env: { ...F.env({}), DEVTEAM_OWN_KIT: '1', OUTSIDE_CALLS: CALLS }, encoding: 'utf8', timeout: 120000 });
  const deep = run.status === 0 ? JSON.parse(run.stdout)[0] : { fields: 'threw', problems: [] };
  assert.deepEqual([deep.fields, deep.problems.map((p) => p.field)], [null, ['row']], 'C16: a refit with a claim link too deep to hide');
  const bad = probe([{ subject: 'x'.repeat(201) }, { detail: ' ' }, { detail: undefined }, { imported: { ...again.fields.imported, props: { a: 'x'.repeat(1500) } } }].map((more) => ['outsideFields', { ...again.fields, ...more }, { by: NOTES, refit: true }]));
  assert.deepEqual(bad.map((r) => [r.fields, r.problems.map((p) => p.field)]), [['subject'], ['detail'], ['detail'], ['imported']].map((f) => [null, f]), 'C16: a line integrity would refuse is a problem, not fields');
  const thrown = spawnSync(process.execPath, [PROBE], { cwd: F.old, env: { ...F.env({}), DEVTEAM_OWN_KIT: '1', OUTSIDE_CALLS: (fs.writeFileSync(CALLS, JSON.stringify([['outsideFields', row, { by: 'supervisor' }]])), CALLS) }, encoding: 'utf8', timeout: 120000 });
  assert.notEqual(thrown.status, 0, 'C16: a by that is no outside writer throws');
  assert.match(thrown.stderr, /outsideFields: supervisor is not an outside writer/, 'C16: and says so');
  assert.equal(Buffer.byteLength(`${JSON.stringify({ v: 1, id: line.id, type, op, at: line.at, by: NOTES, ...body })}\n`), LINE_MAX, 'C16: to the byte');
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
  // odd calls are problems, never a throw
  assert.deepEqual(alone([['outsideRowProblems', full, null]]), [[]], 'C18: no options');
  assert.deepEqual(alone([['outsideRowProblems', full, { as: 'other' }]]), [[{ field: 'as', why: 'must be import, live, line or set' }]], 'C18: an as off the list');
  assert.deepEqual(alone([['outsideRowProblems', { ...outsideLine({ imported: { system: 'google-meet', id: 'r' } }), by: { toString: 1 } }, { as: 'line' }]])?.[0]?.map((p) => p.field) ?? 'threw', ['imported'], 'C18: a line whose writer is no text');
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
