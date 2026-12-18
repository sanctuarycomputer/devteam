// Production evidence (kit-1317): what the kit gathers to show a sensor watches production, for the
// supervisor to mark it with (production_sensors). productionEvidence(sensor) names a public link whose
// host the http sensor checks (a url link, or this project's own name on the box's gateway), and each
// release act a sensor saw deploy within 2 hours, from the last 30 days. sensor status --json carries it
// beside trust, and it never changes trust: only a mark does.
// kit-1669: a release act dated after now is none, and a sensor names at most the newest 20 releases it saw.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratch, checkOf, fixture } from './lib/sensor-trust-fixture.mjs';

scratch('dt-production-evidence-');

const H = 3600000, D = 24 * H;
const iso = (ms) => new Date(ms).toISOString();
const idAt = (prefix, at, by) => `${prefix}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-${by}`;
// one line in its writer's file, as the kit writes it: supervisor and owner by month, anyone else by name
function append(F, by, type, prefix, ms, body) {
  const at = iso(ms);
  const l = { v: 1, id: idAt(prefix, at, by), type, op: 'new', at, by, ...body };
  const dir = path.join(F.root, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, ['supervisor', 'owner'].includes(by) ? `${by}-${at.slice(0, 7)}.jsonl` : `${by}.jsonl`), `${JSON.stringify(l)}\n`);
  return l.id;
}
// a release act, as merge writes one when merging releases
const release = (F, ms, by = 'supervisor') => append(F, by, 'act', 'a', ms, { class: 'release-production', what: 'released app-1 to production by merging ticket/app-1 at abc1234 (release: merge)', refs: ['app-1'], reversible: false });
// a deploy a sensor reported, as sensorObserveOnce writes one (its trust left out, which evidence never reads): the line written at ms, its detail dated
// at the time the probe gave (dated, else ms)
const deploy = (F, name, ms, version, by = 'supervisor', dated = ms) => append(F, by, 'observation', 'o', ms, { source: name, subject: `sensor:${name}`, detector: 'sensor', kind: 'deploy', detail: `${name}: release ${version} at ${iso(dated)}`, severity: 0, valence: 0, source_key: `sensor:${name}:deploy:${version}` });
const PROBE = 'console.log(JSON.stringify({ cursor: "c" }));\n';
const probes = (...names) => Object.fromEntries(names.map((n) => [`docs/devteam/project/sensors/${n}.mjs`, PROBE]));
const status = async (F, env = {}) => {
  const r = await F.dt(['sensor', 'status', '--json'], env);
  assert.equal(r.status, 0, `sensor status: ${r.stderr}`);
  return Object.fromEntries(JSON.parse(r.stdout).map((x) => [x.name, x]));
};

describe('production-evidence', { concurrency: 4 }, () => {
  test('salience V1: an http sensor on a url link\'s host names that public link; any other host, none', async () => {
    const F = fixture('link', {
      links: { shop: { kind: 'url', title: 'The shop', url: 'https://shop.example.test/', check: false }, docs: { kind: 'url', title: 'Docs', url: 'https://docs.example.test/start', check: false } },
      sensors: { web: { kind: 'http', url: 'https://SHOP.example.test/health' }, api: { kind: 'http', url: 'https://api.example.test/up' }, sub: { kind: 'http', url: 'https://www.shop.example.test/' }, port: { kind: 'http', url: 'https://shop.example.test:8443/' } },
    });
    const st = await status(F);
    assert.deepEqual(st.web?.evidence, ['public link shop'], 'web checks the shop link\'s host');
    assert.deepEqual(st.api?.evidence, [], 'api checks a host no link has: none');
    assert.deepEqual(st.sub?.evidence, [], 'a subdomain of a link\'s host is another host: none');
    assert.deepEqual(st.port?.evidence, [], 'another port on a link\'s name is another host: none');
  });
  test('salience V1: a project name the gateway doesn\'t bind (reserved, all digits, or not one host label) is no gateway evidence', async () => {
    const F = fixture('label', {});
    const got = {};
    const names = ['www', 'term', 'public', '123', 'acme.io', 'my_app'];
    for (const project of names) {
      F.set({ project, sensors: { web: { kind: 'http', url: `https://${project}.box.example.test/` } } });
      got[project] = (await status(F, { DEVTEAM_PUBLIC_URL: 'https://box.example.test' })).web?.evidence;
    }
    assert.deepEqual(got, Object.fromEntries(names.map((n) => [n, []])), 'a name the gateway binds to no project: none');
  });
  test('salience V1: an http sensor on this project\'s host on the box\'s gateway names it; off a box, none', async () => {
    const F = fixture('gateway', {
      project: 'acme',
      sensors: { web: { kind: 'http', url: 'https://acme.box.example.test/health' }, box: { kind: 'http', url: 'https://box.example.test/' }, other: { kind: 'http', url: 'https://other.box.example.test/' }, port: { kind: 'http', url: 'https://acme.box.example.test:8443/' } },
    });
    const on = await status(F, { DEVTEAM_PUBLIC_URL: 'https://box.example.test' });
    assert.deepEqual(on.web?.evidence, ['public link gateway:acme'], 'web checks acme.<box>: the gateway\'s binding of this project');
    assert.deepEqual([on.box?.evidence, on.other?.evidence], [[], []], 'the box itself and another project\'s name: none');
    assert.deepEqual(on.port?.evidence, [], 'another port on the project\'s name: none');
    const ported = await status(F, { DEVTEAM_PUBLIC_URL: 'https://box.example.test:8443' });
    assert.deepEqual([ported.port?.evidence, ported.web?.evidence], [['public link gateway:acme'], []], 'a box address with a port: the port is part of the host');
    const off = await status(F);
    assert.deepEqual(off.web?.evidence, [], 'with no box address, no gateway binding: none');
  });
  test('salience V1: a sensor that wrote a deploy within 2 hours after a release act in the last 30 days names the act', async () => {
    const F = fixture('release', { sensors: Object.fromEntries(['saw', 'late', 'over', 'edge', 'before', 'quiet', 'dated', 'seen', 'twice'].map((n) => [n, { kind: 'probe', probe: `sensors/${n}.mjs` }])) }, probes('saw', 'late', 'over', 'edge', 'before', 'quiet', 'dated', 'seen', 'twice'));
    const now = Date.now();
    const rel = release(F, now - 3 * D);
    const rel2 = release(F, now - 29 * D);
    deploy(F, 'saw', now - 3 * D + 1 * H, 'v1');
    deploy(F, 'late', now - 3 * D + 3 * H, 'v1');
    deploy(F, 'over', now - 3 * D + 2 * H + 60000, 'v1');
    deploy(F, 'edge', now - 3 * D + 2 * H, 'v1');
    deploy(F, 'before', now - 3 * D - 1 * H, 'v1');
    deploy(F, 'dated', now - 3 * D + 5 * H, 'v1', 'supervisor', now - 3 * D + 1 * H);
    deploy(F, 'seen', now - 3 * D + H / 2, 'v1', 'supervisor', now - 3 * D - 1 * H);
    // a minute off the others' times: a log id is its time and writer, so two lines at one time would be one
    deploy(F, 'twice', now - 3 * D + 1 * H + 60000, 'v1');
    deploy(F, 'twice', now - 3 * D + 1 * H + 120000, 'v1.1');
    deploy(F, 'twice', now - 29 * D + 1 * H + 60000, 'v0');
    const st = await status(F);
    assert.deepEqual(st.saw?.evidence, [`saw release ${rel}`], 'a deploy 1 h after the release: it saw it');
    assert.deepEqual([st.late?.evidence, st.before?.evidence, st.quiet?.evidence], [[], [], []], 'a deploy 3 h after, one before the release, and no deploy: none');
    assert.deepEqual(st.over?.evidence, [], 'a deploy 2 h and a minute after: none');
    assert.deepEqual(st.edge?.evidence, [`saw release ${rel}`], 'a deploy 2 h after, to the millisecond: it saw it');
    assert.deepEqual([st.dated?.evidence, st.seen?.evidence], [[], [`saw release ${rel}`]], 'the line\'s own time counts, not the time its detail gives');
    assert.deepEqual(st.twice?.evidence, [`saw release ${rel2}`, `saw release ${rel}`], 'two releases seen: each named once, oldest first');
  });
  test('salience V1: a release act older than 30 days, an act that is no release, or a line that is no sensor\'s deploy, is no evidence', async () => {
    const F = fixture('old', { sensors: { old: { kind: 'probe', probe: 'sensors/old.mjs' }, month: { kind: 'probe', probe: 'sensors/month.mjs' }, forged: { kind: 'probe', probe: 'sensors/forged.mjs' }, merged: { kind: 'probe', probe: 'sensors/merged.mjs' }, read: { kind: 'probe', probe: 'sensors/read.mjs' } } }, probes('old', 'month', 'forged', 'merged', 'read'));
    const now = Date.now();
    release(F, now - 40 * D);
    deploy(F, 'old', now - 40 * D + 1 * H, 'v0');
    release(F, now - 30 * D - 1 * H);
    deploy(F, 'month', now - 30 * D, 'v0.1');
    release(F, now - 2 * D);
    deploy(F, 'forged', now - 2 * D + 1 * H, 'v2', 'app-1-forge');
    append(F, 'supervisor', 'act', 'a', now - 6 * D, { class: 'merge-word', what: 'merged ticket/app-2 at abc1234', refs: ['app-2'], reversible: true });
    deploy(F, 'merged', now - 6 * D + 1 * H, 'v3');
    append(F, 'supervisor', 'observation', 'o', now - 2 * D + 1 * H, { source: 'read', subject: 'sensor:read', detector: 'sensor', kind: 'reading', detail: 'read: 3 events', severity: 0, valence: 0, source_key: 'sensor:read:rollup:x' });
    const st = await status(F);
    assert.deepEqual(st.old?.evidence, [], 'a release 40 days ago: none');
    assert.deepEqual(st.month?.evidence, [], 'a release 30 days and an hour ago: none');
    assert.deepEqual(st.forged?.evidence, [], 'a worker\'s deploy line with detector sensor: none');
    assert.deepEqual(st.merged?.evidence, [], 'a deploy after an act that is no release: none');
    assert.deepEqual(st.read?.evidence, [], 'a sensor\'s line of another kind after a release: none');
  });
  test('kit-1669: a release act dated after now, or before the last 30 days, is no evidence, whatever deploy follows it', async () => {
    const F = fixture('ahead', { sensors: { ahead: { kind: 'probe', probe: 'sensors/ahead.mjs' }, soon: { kind: 'probe', probe: 'sensors/soon.mjs' }, past: { kind: 'probe', probe: 'sensors/past.mjs' }, early: { kind: 'probe', probe: 'sensors/early.mjs' }, same: { kind: 'probe', probe: 'sensors/same.mjs' } } }, probes('ahead', 'soon', 'past', 'early', 'same'));
    const now = Date.now();
    release(F, now + 2 * D);
    deploy(F, 'ahead', now + 2 * D + 1 * H, 'v9');
    // an hour ahead: the clock of whoever wrote it ran fast, and its deploy is in the past
    release(F, now + 1 * H);
    deploy(F, 'soon', now - 1 * H, 'v8');
    deploy(F, 'soon', now + 1 * H + 30 * 60000, 'v8.1');
    // an hour before the 30 days, its deploy 90 min after it: inside them
    release(F, now - 30 * D - 1 * H);
    deploy(F, 'early', now - 30 * D + 30 * 60000, 'v6');
    const rel = release(F, now - 1 * D);
    deploy(F, 'past', now - 1 * D + 1 * H, 'v7');
    deploy(F, 'same', now - 1 * D, 'v7');
    const st = await status(F);
    assert.deepEqual(st.past?.evidence, [`saw release ${rel}`], 'a release a day ago, a deploy an hour after: it saw it');
    assert.deepEqual(st.same?.evidence, [`saw release ${rel}`], 'a deploy at the release\'s own millisecond: it saw it');
    assert.deepEqual([st.ahead?.evidence, st.soon?.evidence], [[], []], 'a release dated 2 days or an hour after now: none, even with a deploy after it');
    assert.deepEqual(st.early?.evidence, [], 'a release 30 days and an hour ago: none, though its deploy came inside the 30 days');
  });
  test('kit-1669: a sensor that saw more than 20 releases names the newest 20, oldest first, after how many older it left out', async () => {
    const F = fixture('cap', { sensors: { many: { kind: 'probe', probe: 'sensors/many.mjs' }, twenty: { kind: 'probe', probe: 'sensors/twenty.mjs' } } }, probes('many', 'twenty'));
    const now = Date.now();
    // 25 releases, a day apart, the newest a day ago; many deployed after each, twenty after the newest 20
    const rels = [];
    for (let d = 25; d >= 1; d--) {
      const at = now - d * D;
      rels.push(release(F, at));
      deploy(F, 'many', at + 1 * H, `v${d}`);
      if (d <= 20) deploy(F, 'twenty', at + 1 * H + 60000, `v${d}`);
    }
    const st = await status(F);
    const newest = rels.slice(-20).map((id) => `saw release ${id}`);
    assert.deepEqual(st.twenty?.evidence, newest, 'exactly 20 seen: all named, and no cap');
    assert.deepEqual(st.many?.evidence, ['saw release (5 older not listed: cap 20)', ...newest], '25 seen: the cap and how many it left out, then the newest 20');
  });
  test('salience V2: sensor status --json carries evidence beside trust; evidence never changes trust', async () => {
    const s = {
      links: { shop: { kind: 'url', title: 'The shop', url: 'https://shop.example.test/', check: false } },
      sensors: { cand: { kind: 'http', url: 'https://shop.example.test/a' }, marked: { kind: 'http', url: 'https://shop.example.test/b' }, stale: { kind: 'http', url: 'https://shop.example.test/c' }, bare: { kind: 'http', url: 'https://api.example.test/' } },
    };
    s.production_sensors = { marked: { check: checkOf(s, 'marked') }, stale: { check: 'sha256:0000' }, bare: { check: checkOf(s, 'bare') } };
    const F = fixture('trust', s);
    const st = await status(F);
    const got = Object.fromEntries(Object.entries(st).map(([n, x]) => [n, { trust: x.trust, evidence: x.evidence }]));
    assert.deepEqual(got, {
      cand: { trust: 'unmarked', evidence: ['public link shop'] },
      marked: { trust: 'production', evidence: ['public link shop'] },
      stale: { trust: 'stale', evidence: ['public link shop'] },
      bare: { trust: 'production', evidence: [] },
    }, 'evidence beside trust: a candidate stays unmarked, a stale mark stays stale, a mark needs none');
  });
});
