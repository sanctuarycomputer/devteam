// A fingerprint set aside with sensor ignore raises no spike until it is unignored (kit-1828). The
// poll's ingest counted an ignored fingerprint's events and then spiked it, observation and wake
// alert both, as if no ignore stood: the ignore guarded only a return. Its counts are still kept
// while it is ignored, so an unignore spikes against the hours it really had, and what sensor
// triage and sensor status show for those hours is as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const iso = (ms) => new Date(ms).toISOString();
const FP = 'fake:log:S1';

// A probe sensor on main, "fake", that prints what its mode file says; the sensor heard every hour
// of the last 40 days, and log:S1 and log:S2 are known error lines: each entry two days old, one
// event counted.
function spikeFixture(name) {
  const F = fleetFixture(name);
  const mode = path.join(F.base, 'probe-mode');
  fs.writeFileSync(mode, '');
  fs.mkdirSync(path.join(F.old, 'docs/devteam/project/sensors'), { recursive: true });
  fs.writeFileSync(path.join(F.old, 'docs/devteam/project/sensors/fake.mjs'), `import fs from 'node:fs';
const p = JSON.parse(process.env.DEVTEAM_PARAMS);
for (const l of fs.readFileSync(p.mode, 'utf8').split('\\n').filter(Boolean)) console.log(l);
`);
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const entry = { kind: 'probe', probe: 'project/sensors/fake.mjs', every_minutes: 5, params: { mode } };
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"gates": {}', `"sensors": { "fake": ${JSON.stringify(entry)} }, "gates": {}`));
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'a sensor'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const dir = path.join(F.old, 'docs/devteam/run/sensors/fake');
  const read = (f) => json(cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8'));
  const put = (f, v) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, f), JSON.stringify(v)); };
  put('listened.json', Object.fromEntries([...Array(40 * 24)].map((_, i) => [iso(Date.now() - i * 3600000).slice(0, 13), true])));
  // one poll: n events of S1 and, when m, m of S2; its output as --json gives it: { polled, alerts }
  const line = (fp, n) => `${JSON.stringify({ kind: 'log', fingerprint: fp, level: 'error', template: `boom ${fp}`, count: n })}\n`;
  const poll = (n, m = 0) => { fs.writeFileSync(mode, `${line('S1', n)}${m ? line('S2', m) : ''}`); return json(F.ok(F.old, ['sensor', 'poll', '--name', 'fake', '--json'], SUP)); };
  poll(1, 1);
  const fps = read('fingerprints.json');
  const twoDays = iso(Date.now() - 2 * 86400000);
  put('fingerprints.json', { ...fps, 'log:S1': { ...fps['log:S1'], seen_at: twoDays, first_seen: twoDays }, 'log:S2': { ...fps['log:S2'], seen_at: twoDays, first_seen: twoDays } });
  const spikes = (fp = 'S1') => json(F.ok(F.old, ['log', '--type', 'observation', '--json'])).filter((o) => o.kind === 'spike' && String(o.source_key).startsWith(`sensor:fake:spike:log:${fp}:`));
  const counted = () => Object.values(read('counts.json')['log:S1'] ?? {}).reduce((s, c) => s + c, 0);
  const ignore = () => F.ok(F.old, ['sensor', 'ignore', FP, '--reason', 'start-up noise we accept'], SUP);
  const unignore = () => F.ok(F.old, ['sensor', 'unignore', FP], SUP);
  return { F, poll, read, spikes, counted, ignore, unignore };
}
const spikeAlert = (alerts, fp = 'S1') => alerts.filter((a) => a.startsWith('fake: a log is spiking (') && a.endsWith(`; sensor show log:${fp})`));

test('an ignored fingerprint over the spike line raises no spike and no wake alert; unignored, it does', () => {
  const s = spikeFixture('spike-ignored');
  try {
    s.ignore();
    // 1 + 25 this hour against a median of 0: over the line (spike.min 20), at severity 4; S2, not
    // ignored, the same in the same poll
    const ignored = s.poll(25, 25);
    assert.deepEqual(spikeAlert(ignored.alerts), [], `ignored: no wake alert: ${JSON.stringify(ignored.alerts)}`);
    assert.deepEqual(s.spikes().map((o) => o.detail), [], 'ignored: no spike observation');
    assert.equal(spikeAlert(ignored.alerts, 'S2').length, 1, `another fingerprint, not ignored, spikes in the same poll: ${JSON.stringify(ignored.alerts)}`);
    assert.equal(s.spikes('S2').length, 1, 'another fingerprint, not ignored: its spike observation');
    s.unignore();
    const back = s.poll(25);
    assert.equal(spikeAlert(back.alerts).length, 1, `unignored: the wake alert: ${JSON.stringify(back.alerts)}`);
    assert.equal(s.spikes().length, 1, 'unignored: one spike observation');
  } finally { s.F.done(); }
});

test('an ignored fingerprint\'s counts are kept, so its unignored spike counts the hours it was ignored', () => {
  const s = spikeFixture('spike-ignored-counts');
  try {
    s.ignore();
    s.poll(25);
    assert.equal(s.counted(), 26, 'ignored: its 25 events counted');
    s.unignore();
    s.poll(25);
    const counts = s.read('counts.json')['log:S1'];
    const hour = Object.keys(counts).sort().at(-1);
    const [o] = s.spikes();
    assert.ok(o, 'unignored: a spike');
    assert.match(o.detail, new RegExp(`is spiking: ${counts[hour]} this hour against a median of 0 `), 'the spike counts this hour as counts.json has it');
    assert.equal(s.counted(), 51, 'all 51 events counted');
  } finally { s.F.done(); }
});

test('what sensor triage and sensor status show for an ignored fingerprint\'s hours is as before', (t) => {
  const s = spikeFixture('spike-ignored-shown');
  try {
    const day = () => s.read('state.json').days;
    s.ignore();
    s.poll(25);
    assert.equal(json(s.F.ok(s.F.old, ['sensor', 'triage', '--all', '--json'], SUP)).items.filter((x) => x.fingerprint === FP).length, 0, 'ignored: triage skips it, as before');
    s.unignore();
    s.poll(25);
    const [item] = json(s.F.ok(s.F.old, ['sensor', 'triage', '--all', '--json'], SUP)).items.filter((x) => x.fingerprint === FP);
    assert.ok(item, 'unignored: triage lists it');
    assert.equal(item.last_24h, 51, 'triage: its last 24 hours hold the hours it was ignored');
    assert.equal(item.spark.reduce((a, b) => a + b, 0), 51, 'triage: its spark too');
    // sensor status: today's rollup counts every error event, ignored or not (unless the polls
    // straddled midnight UTC, when today holds only the later ones): S1's 51 and S2's first one
    const [st] = json(s.F.ok(s.F.old, ['sensor', 'status', '--json'], SUP)).filter((r) => r.name === 'fake');
    if (Object.keys(day()).length === 1) assert.equal(st.today.by_level.error, 52,'sensor status: today\'s errors include the ignored poll\'s');
    else t.diagnostic('the polls straddled midnight UTC: today\'s count not compared');
  } finally { s.F.done(); }
});
