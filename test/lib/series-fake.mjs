// kit-1332 (series@1): a fake series reader for the tests of what reads a series (watch rules,
// series value, daily readings, scenarios) before the real reader (seriesSamples, kit-1333) exists,
// and beside it after. It reads samples as a probe or stream writes them to
// run/sensors/<sensor>/samples.jsonl, one JSON object a line, { at, metric, value, unit }: by default
// from test/fixtures/records/<sensor>.jsonl, the rows of the ref's metric.
//
//   const read = seriesFake();                                    // every ref from the fixtures
//   const read = seriesFake({ 'sensor:shop/orders': [{ at, value, unit }, …],   // these samples
//                             'sensor:shop/stock': 'stock' });    // test/fixtures/records/stock.jsonl
//   read('sensor:shop/orders', { since: Date.parse('2026-12-02') })
//     → [{ t, value, unit }]   t in ms, oldest first, only t >= since; [] for a metric never written
//
// The contract it stands behind, series@1 (devteam.mjs, SERIES_REF and the functions after it):
//   seriesSamples(ref, { since }) → [{ t, value, unit }], oldest first: the samples of one series,
//   read once per process; a rule, a reading or a scenario sees only this, so a record: reader added
//   later changes none of them. A ref that is not a sensor series (record: ones included) throws here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './cli-source.mjs';

export const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'records');
// series@1's grammar, as the schema's concerns pattern says it (records-contract.test.mjs pins the two equal)
export const SERIES_REF = /^(?:sensor:[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\/[\w.:/-]{1,100}|record:[a-z][a-z0-9_-]{0,63}\/[\w.:/-]{1,100})$/;

const rowsOfFile = (base) => {
  const file = path.join(FIXTURES, `${base}.jsonl`);
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(base) || !fs.existsSync(file)) return [];
  return cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
};

export function seriesFake(samplesByRef = {}) {
  const files = new Map();
  const fileRows = (base) => { if (!files.has(base)) files.set(base, rowsOfFile(base)); return files.get(base); };
  return function seriesSamples(ref, { since = 0 } = {}) {
    if (typeof ref !== 'string' || !SERIES_REF.test(ref) || !ref.startsWith('sensor:')) throw new Error(`seriesFake: ${JSON.stringify(ref)} is not a sensor series ref (sensor:<sensor>/<metric>)`);
    const cut = ref.indexOf('/');
    const sensor = ref.slice(7, cut), metric = ref.slice(cut + 1);
    const given = Object.hasOwn(samplesByRef, ref) ? samplesByRef[ref] : sensor;
    const rows = Array.isArray(given) ? given : fileRows(String(given)).filter((r) => r.metric === metric);
    return rows
      .map((r) => ({ t: typeof r.t === 'number' ? r.t : Date.parse(r.at), value: r.value, unit: r.unit ?? null }))
      .filter((s) => Number.isFinite(s.t) && s.t >= since)
      .sort((a, b) => a.t - b.t);
  };
}
