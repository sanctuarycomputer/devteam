// A sensor whose state.json holds something other than an object (kit-1716): null, a list, a number, a
// string, a boolean or cut-off JSON. metrics goes on, raises every other finding and names that sensor's state as
// unreadable; a poll still checks every sensor and writes the file anew. Each shape has its own project,
// with the shape in a URL sensor's file and in a probe's, beside two sensors whose files read. A folder
// where the file belongs is named too, with advice that holds: a poll can't write over it.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratch, server, fixture } from './lib/sensor-trust-fixture.mjs';

scratch('dt-metrics-sensor-state-');
const MIN = 60000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const SHAPES = [
  ['null', 'null', 'holds null, not an object'],
  ['an array', '[]', 'holds a list, not an object'],
  ['a number', '7', 'holds a number, not an object'],
  ['a string', '"up"', 'holds a string, not an object'],
  ['a boolean', 'true', 'holds a boolean, not an object'],
  ['cut-off JSON', '{"state":"u', 'is not JSON'],
];
const BAD = ['badprobe', 'badurl'];

describe('a sensor state file that holds no object', { concurrency: 3 }, () => {
  for (const [i, [shape, text, words]] of SHAPES.entries()) {
    test(`${shape}: metrics raises every other finding and names the state as unreadable, and a poll writes it anew`, async () => {
      const H = await server(`h${i}`);
      const url = { kind: 'http', url: H.url, every_minutes: 5 };
      const probe = { kind: 'probe', probe: 'sensors/p.mjs' };
      const F = fixture(`s${i}`, { sensors: { badurl: url, badprobe: probe, down: url, starved: url } }, { 'docs/devteam/project/sensors/p.mjs': '\n' });
      const put = (n, s) => { fs.mkdirSync(F.dir(n), { recursive: true }); fs.writeFileSync(path.join(F.dir(n), 'state.json'), s); };
      const found = async () => {
        const r = await F.dt(['metrics', '--json']);
        assert.equal(r.status, 0, `metrics exits 0: ${r.stderr}`);
        return JSON.parse(r.stdout).findings;
      };
      const keys = (xs) => xs.map((x) => `${x.kind} ${x.subject}`).sort();
      const unreadable = (xs) => xs.filter((x) => x.kind === 'sensor-state-unreadable');
      put('down', JSON.stringify({ state: 'down', fails: 3, since: ago(20 * MIN), last_at: ago(MIN) }));
      put('starved', JSON.stringify({ state: 'up', fails: 0, degraded: true, degraded_since: ago(40 * MIN), last_at: ago(MIN) }));

      // no file yet is no problem: nothing polled these two
      const before = await found();
      assert.deepEqual(unreadable(before), [], 'a sensor with no state file, and one whose file reads, are not named');
      for (const k of ['sensor-down sensor:down', 'prober-degraded sensors']) assert.ok(keys(before).includes(k), `control: ${k} is raised`);

      for (const n of BAD) put(n, text);
      const after = await found();
      assert.deepEqual(keys(after.filter((x) => x.kind !== 'sensor-state-unreadable')), keys(before), 'every other finding is raised');
      const named = unreadable(after).sort((a, b) => a.subject.localeCompare(b.subject));
      assert.deepEqual(named.map((x) => x.subject), BAD.map((n) => `sensor:${n}`), 'each sensor whose state is unreadable is named, once');
      assert.deepEqual(named.map((x) => x.severity), ['medium', 'medium'], 'at medium');
      for (const [j, x] of named.entries()) assert.ok(x.detail.startsWith(`${BAD[j]}'s state is unreadable: run/sensors/${BAD[j]}/state.json ${words}`), `the finding says what the file holds: ${x.detail}`);

      const polled = await F.dt(['sensor', 'poll', '--json']);
      assert.equal(polled.status, 0, `sensor poll exits 0: ${polled.stderr}`);
      assert.deepEqual(JSON.parse(polled.stdout).polled.sort(), ['badprobe', 'badurl', 'down', 'starved'], 'every sensor is polled');
      assert.deepEqual([F.state('badurl').state, F.state('badprobe').state], ['up', 'ok'], 'the poll writes each bad file anew');
      assert.deepEqual(unreadable(await found()), [], 'and metrics names it no more');
    });
  }

  test('a folder at state.json: metrics exits 0 and says the state can\'t be read', async () => {
    const F = fixture('folder', { sensors: { p: { kind: 'probe', probe: 'sensors/p.mjs' } } }, { 'docs/devteam/project/sensors/p.mjs': '\n' });
    fs.mkdirSync(path.join(F.dir('p'), 'state.json'), { recursive: true });
    const r = await F.dt(['metrics', '--json']);
    assert.equal(r.status, 0, `metrics exits 0 with a folder there: ${r.stderr}`);
    const x = JSON.parse(r.stdout).findings.find((f) => f.kind === 'sensor-state-unreadable');
    assert.match(x?.detail ?? '', /state\.json can't be read \(EISDIR\)/, 'a file that is there and can\'t be read is named');
    assert.match(x.suggestion, /if this stays or comes back, move what is at that path aside/, 'and the advice is one that ends it');
  });
});
