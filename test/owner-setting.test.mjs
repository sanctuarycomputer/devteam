// The owner sets how many workers run at once (kit-85): max_active_tickets and
// max_active_per_component are the supervisor's own settings, so the owner's Save is a request (an
// owner-setting act) that the supervisor lands through its settings chore. Both apply as main has
// them, null is "no limit" wherever a cap is read, and a finding stays raised until main has the value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { monoFixture, json, line, kit } from './lib/kit.mjs';
import { DASH, SUP, logLines } from './lib/kit-1205-owner-setting.mjs';
import { cliRead } from './lib/cli-source.mjs';

const month = () => new Date().toISOString().slice(0, 7);
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
// A line as the kit would have written it agoMs ago, in its writer's file.
function handFor(F) {
  const logDir = path.join(F.old, 'docs/devteam/run/log');
  return (by, o, agoMs = 1000) => {
    const d = new Date(Date.now() - agoMs);
    const id = o.id ?? `${{ observation: 'o', problem: 'p', decision: 'd', act: 'a', phase: 'h', ticket: 't' }[o.type]}-${stamp(d)}-${by}`;
    const file = ['owner', 'supervisor'].includes(by) ? `${by}-${month()}.jsonl` : `${by}.jsonl`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, file), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
}
const ticketJson = (id, extra = {}) => JSON.stringify({ title: id, feature: 'chores', component: 'web', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['web/**'], done_when: ['the web check passes in CI'], ...extra });
const count = (s, re) => (s.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`)) ?? []).length;

test('the allowlist and OWNER_SETTINGS never overlap', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
  const owner = [...src.match(/const OWNER_SETTINGS = \{([\s\S]*?)\};/)[1].matchAll(/([a-z_]+):/g)].map((m) => m[1]);
  const askable = [...src.match(/const OWNER_ASKABLE = \[([^\]]*)\]/)[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(askable, ['max_active_tickets', 'max_active_per_component']);
  assert.deepEqual(askable.filter((k) => owner.includes(k)), []);
  assert.ok(!owner.includes('links') && !askable.includes('links'));
});

test('max_active_* apply as on main: a working-tree edit in the main checkout is ignored, and named once', () => {
  const F = monoFixture('askable-pin');
  const { old, run, ok, edit, g } = F;
  try {
    F.lines(F.STD);
    edit((j) => { j.max_active_tickets = 3; j.max_active_per_component = 1; });
    const r = run(old, ['settings', '--get', 'max_active_tickets'], SUP);
    assert.equal(r.status, 0, r.err);
    assert.equal(r.out, '', "main's value applies: unset, no cap");
    const warning = /max_active_tickets, max_active_per_component here differs from main; it applies as on main, so change it with settings set in the settings chore/;
    assert.match(r.err, warning);
    assert.equal(count(r.err, warning), 1, 'named once per process');
    assert.equal(ok(old, ['settings', '--get', 'max_active_per_component'], SUP), '');

    // an owner key and an askable key both edited: each line once
    edit((j) => { j.gates = { tidy: { cmd: 'true' } }; });
    const both = run(old, ['settings', '--get', 'max_active_tickets'], SUP);
    assert.equal(count(both.err, warning), 1, both.err);
    assert.equal(count(both.err, /owner settings apply as they are on/), 1, both.err);
    edit((j) => { j.gates = {}; });

    // landed on main, it applies
    g(['commit', '-qam', 'caps'], old);
    g(['push', '-q', 'origin', 'main'], old);
    const landed = run(old, ['settings', '--get', 'max_active_tickets'], SUP);
    assert.equal(landed.out, '3');
    assert.doesNotMatch(landed.err, warning);
  } finally { F.done(); }
});

// The readers are kit PR #277's (capOf: a positive number is a cap, null or 0 none; ruling
// m-20261116-021912584). What kit-85 adds is the pin: null on main reaches them as main has it, and
// a working-tree number doesn't.
test('null on main reads as no cap through the kit\'s reader, whatever the working tree says', () => {
  const F = monoFixture('askable-null');
  const { old, ok, edit, g } = F;
  const hand = handFor(F);
  const none = path.join(F.base, 'no-such-file');
  const ENV = { ...SUP, DEVTEAM_CGROUP: none, DEVTEAM_MEMINFO: none };
  try {
    F.lines(F.STD, { max_active_tickets: null, max_active_per_component: null });
    ok(old, ['ticket', 'add', 'web-00-busy', '--json', ticketJson('web-00-busy', { touches: ['web/busy/**'] })], SUP);
    ok(old, ['ticket', 'add', 'web-01-a', '--json', ticketJson('web-01-a', { touches: ['web/a/**'] })], SUP);
    hand('web-00-busy', { type: 'phase', to: 'build' }, 60000);
    // a working-tree cap of 1 in the main checkout: ignored, main's null applies
    edit((j) => { j.max_active_tickets = 1; j.max_active_per_component = 1; });
    const ready = ok(old, ['ready'], ENV);
    assert.match(ready, /^active workers: 1\/no cap$/m);
    assert.doesNotMatch(ready, /component at cap/);
    assert.deepEqual(json(ok(old, ['ready', '--json'], ENV)).caps, { max_active_tickets: null, max_active_per_component: null, incident_slots: json(ok(old, ['ready', '--json'], ENV)).caps.incident_slots });
    const idle = json(ok(old, ['metrics', '--json'], ENV)).findings.filter((f) => f.kind === 'idle-capacity');
    assert.equal(idle.length, 1, JSON.stringify(idle));
    assert.match(idle[0].detail, /1\/no cap workers active/);
    // landed on main, the 1 applies
    g(['commit', '-qam', 'caps of 1'], old); g(['push', '-q', 'origin', 'main'], old);
    assert.match(ok(old, ['ready'], ENV), /^active workers: 1\/1$/m);
    assert.equal(json(ok(old, ['metrics', '--json'], ENV)).findings.filter((f) => f.kind === 'idle-capacity').length, 0);
  } finally { F.done(); }
});

test('owner-setting writes one owner act and touches no file or git', () => {
  const F = monoFixture('owner-setting-act');
  const { old, run, g } = F;
  try {
    F.lines(F.STD);
    const snapshot = () => `${g(['status', '--porcelain'], old)}\n${g(['ls-files', '-s'], old)}\n${g(['diff'], old)}`;
    const before = snapshot();
    const n = logLines(F).length;
    const r = run(old, ['owner-setting', 'max_active_tickets', '7'], DASH);
    assert.equal(r.status, 0, r.err);
    const added = logLines(F).slice(n);
    assert.equal(added.length, 1, JSON.stringify(added));
    const a = added[0];
    assert.equal(r.out, a.id);
    assert.deepEqual([a.type, a.class, a.by, a.channel, a.key, a.value, a.what, a.reversible], ['act', 'owner-setting', 'owner', 'dashboard', 'max_active_tickets', 7, 'asked for max_active_tickets 7', true]);
    assert.deepEqual(a.refs, []);
    assert.ok(!Number.isNaN(Date.parse(a.at)), "the envelope's at");
    assert.equal(JSON.stringify(a).match(/"at":/g).length, 1, 'no other at');
    assert.equal(snapshot(), before, 'no file or git change');
    const none = run(old, ['owner-setting', 'max_active_per_component', 'none'], DASH);
    assert.equal(none.status, 0, none.err);
    const b = logLines(F).at(-1);
    assert.deepEqual([b.key, b.value, b.what], ['max_active_per_component', null, 'asked for max_active_per_component no limit']);
    assert.equal(run(old, ['log-check']).status, 0);
  } finally { F.done(); }
});

test('owner-setting refuses, writes nothing and names why', () => {
  const F = monoFixture('owner-setting-refuse');
  const { old, run } = F;
  try {
    F.lines(F.STD);
    const runDir = path.join(old, 'docs/devteam/run');
    fs.mkdirSync(runDir, { recursive: true });
    const refused = (args, env, re, input) => {
      const n = logLines(F).length;
      const r = run(old, ['owner-setting', ...args], env, input);
      assert.notEqual(r.status, 0, `${args.join(' ')} ${JSON.stringify(env)}: ${r.out}`);
      assert.match(r.err, re);
      assert.equal(logLines(F).length, n, 'nothing written');
    };
    refused(['max_active_tickets', '7'], { ...DASH, DEVTEAM_ROLE: 'worker' }, /DEVTEAM_ROLE=worker/);
    refused(['max_active_tickets', '7'], { ...DASH, TMUX: 'x', TMUX_PANE: '%9', DEVTEAM_SUPERVISOR: '%9' }, /supervisor's session/);
    for (const n of ['supervisor-pane', 'supervisor-pane-role']) fs.writeFileSync(path.join(runDir, n), '%9');
    refused(['max_active_tickets', '7'], { ...DASH, TMUX: 'x', TMUX_PANE: '%9' }, /recorded as the supervisor's/);
    for (const n of ['supervisor-pane', 'supervisor-pane-role']) fs.rmSync(path.join(runDir, n));
    refused(['max_active_planners', '3'], DASH, /not a setting the owner asks for/);
    const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
    for (const k of [...src.match(/const OWNER_SETTINGS = \{([\s\S]*?)\};/)[1].matchAll(/([a-z_]+):/g)].map((m) => m[1])) refused([k, '3'], DASH, /owner's own setting/);
    refused(['links', '3'], DASH, /links change through link set and link land/);
    for (const v of ['0', '21', '7.5']) refused(['max_active_tickets', v], DASH, /whole number from 1 to 20/);
    // an agent's shell: no dashboard channel, and stdin a pipe
    refused(['max_active_tickets', '7'], {}, /on the dashboard's Settings page or in their own terminal/, '');
    // the channel is checked before the key (task-2 T2-2)
    refused(['max_active_planners', '3'], {}, /on the dashboard's Settings page or in their own terminal/, '');
    // one key and one value, nothing more (task-2 T2-4)
    refused(['max_active_tickets', '7', '9'], DASH, /usage: owner-setting <key> <1\.\.20\|none>/);
  } finally { F.done(); }
});

test('validate takes proof on owner-setting and pane-answer only', () => {
  const F = monoFixture('owner-setting-validate');
  const { old, run } = F;
  const hand = handFor(F);
  const proof = { port: 4400, ts: 1, nonce: 'n', sig: 's', body: 'e30=' };
  const check = () => run(old, ['log-check']);
  const ownerFile = path.join(old, 'docs/devteam/run/log', `owner-${month()}.jsonl`);
  const supFile = path.join(old, 'docs/devteam/run/log', `supervisor-${month()}.jsonl`);
  // one hand line at a time, removed again after it is judged
  const judged = (by, o) => {
    const file = by === 'owner' ? ownerFile : supFile;
    const keep = fs.existsSync(file) ? cliRead(fs.readFileSync, fs, file, 'utf8') : null;
    hand(by, { type: 'act', refs: [], reversible: true, ...o });
    const r = check();
    if (keep === null) fs.rmSync(file); else fs.writeFileSync(file, keep);
    return r;
  };
  try {
    F.lines(F.STD);
    const ask = { class: 'owner-setting', key: 'max_active_tickets', value: 7, what: 'asked for max_active_tickets 7' };
    let r = judged('owner', { ...ask, proof });
    assert.equal(r.status, 0, r.err || r.out);
    r = judged('owner', { class: 'goal-order', what: 'ordered the goals', proof });
    assert.notEqual(r.status, 0);
    assert.match(`${r.out}\n${r.err}`, /proof is the gateway's signature/);
    r = judged('supervisor', ask);
    assert.notEqual(r.status, 0);
    assert.match(`${r.out}\n${r.err}`, /owner-setting is the owner's/);
    // validate's own rule names each (task-2 T2-1): readers skip the schema, so it is their guard
    const shapeRule = /an owner-setting act names a setting \(key\) and its value/;
    for (const bad of [{ value: 21 }, { value: 0 }, { value: '7' }, { key: 'Bad Key' }, { key: undefined }, { value: undefined }, { artifact: 'some-page' }]) {
      const x = judged('owner', JSON.parse(JSON.stringify({ ...ask, ...bad })));
      assert.notEqual(x.status, 0, JSON.stringify(bad));
      assert.match(`${x.out}\n${x.err}`, shapeRule, JSON.stringify(bad));
    }
    assert.equal(judged('owner', { ...ask, value: null, what: 'asked for max_active_tickets no limit' }).status, 0);
    r = judged('owner', { ...ask, key: 'max_active_planners', what: 'asked for max_active_planners 7' });
    assert.equal(r.status, 0, `shape, not today's allowlist: ${r.err || r.out}`);
  } finally { F.done(); }
});

test('CLASS_WORDS names both classes', () => {
  const F = monoFixture('owner-setting-words');
  try {
    const d = json(F.ok(F.old, ['dashboard-data']));
    assert.equal(d.class_words['owner-setting'], 'Asking for a setting');
    assert.equal(d.class_words['settings-edit'], 'Changing one of its own settings');
  } finally { F.done(); }
});
