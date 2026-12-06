// Break glass (constitution.md §1, supervisor.md Monitoring): in an outage the kit's sensors opened,
// the supervisor declares break glass and fixes production without asking the owner. A listed
// remediation runs on a decision with no answer, an action the kit doesn't run is logged as an act
// under it, a write to a database names its backup first, the owner is alerted at once and gets a
// report when the outage closes, the declaration ends after its bound, and a correction drops it.
// Run: node test/run.mjs test/break-glass.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fleetFixture, write, json, review } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
// a gate run's command, as the kit records it: the fixture's gate is check: true
const cmdSha = (cmd) => crypto.createHash('sha256').update(cmd).digest('hex').slice(0, 16);

test('break glass', async (t) => {
  const F = fleetFixture('break-glass');
  const { old, g } = F;
  const run = (args, role = SUP) => F.run(old, args, role);
  const sup = (args) => F.ok(old, args, SUP);
  const owner = (args) => F.ok(old, args, {});
  const fails = (args, why, role = SUP) => { const r = run(args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); assert.match(`${r.err}\n${r.out}`, why, args.join(' ')); return r; };
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const get = (id) => lines().filter((l) => l.id === id).reduce((o, l) => ({ ...o, ...l }), {});
  let stopServer = () => {};
  const flipFile = path.join(F.base, 'flip-down');
  const trustRow = () => json(owner(['trust', '--json'])).find((r) => r.class === 'break-glass');
  const alert = () => json(owner(['hello', '--json'])).alert ?? '';
  // a line the sensors would have written (an http sensor's down or up), by the supervisor
  // each at its own millisecond: the id is made from the time, and two lines can't share one
  let lastAt = '';
  // and the sensor's state as its poll leaves it: polled now, or (polled) at another time
  const pollState = (name, polled = new Date().toISOString()) => write(path.join(old, 'docs/devteam/run/sensors', name, 'state.json'), JSON.stringify({ state: 'ok', fails: 0, last_at: polled }));
  // a down counts only on a sensor that was up before it: its poll saw production up (an ok sample)
  // a day and more ago, unless (neverUp) it never did
  const sensorLine = (kind, name, polled, neverUp = false, extra = {}) => {
    fs.mkdirSync(path.join(old, 'docs/devteam/run/sensors', name), { recursive: true });
    if (kind === 'down' && !neverUp) fs.appendFileSync(path.join(old, 'docs/devteam/run/sensors', name, 'samples.jsonl'), `${JSON.stringify({ at: new Date(Date.now() - 40 * 3600000).toISOString(), ok: true, status: 200 })}\n`);
    let at = new Date().toISOString();
    while (at <= lastAt) at = new Date().toISOString();
    lastAt = at;
    const id = `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'observation', id, at, by: 'supervisor', source: name, subject: `sensor:${name}`, detector: 'sensor', kind, detail: `${name} is ${kind}`, severity: kind === 'down' ? 4 : 0, valence: kind === 'down' ? -2 : 1, source_key: `sensor:${name}:${kind}:${at}`, ...(kind === 'down' ? { up_seen: !neverUp } : {}), ...extra })}\n`);
    pollState(name, polled);
    return id;
  };
  // a hand-written line of the supervisor's, at a time of its own
  const handLine = (type, prefix, at, fields) => {
    const id = `${prefix}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type, id, at, by: 'supervisor', ...fields })}\n`);
    return id;
  };
  // a backup as a database dump would be: over a kilobyte
  const dump = (f, head = 'PGDMP') => { fs.writeFileSync(f, head.padEnd(2048, '.')); return f; };
  try {
    // a probe that sees a fatal exception (severity 4), an error once (severity 3) and a warning
    // (neither an outage), and a deploy; listed remediations
    const proj = path.join(old, 'docs/devteam/project');
    const outFile = path.join(F.base, 'rem-out');
    write(path.join(proj, 'sensors/errs.mjs'), `console.log(JSON.stringify({ kind: 'exception', fingerprint: 'F1', class: 'Crash', level: 'fatal', count: 3 }));
console.log(JSON.stringify({ kind: 'exception', fingerprint: 'E3', class: 'TypeError', level: 'error', count: 1 }));
console.log(JSON.stringify({ kind: 'exception', fingerprint: 'W2', class: 'Deprecation', level: 'warning', count: 1 }));
console.log(JSON.stringify({ kind: 'deploy', release: 'v1' }));
console.log(JSON.stringify({ cursor: 'x' }));
`);
    write(path.join(proj, 'remediations/restart.mjs'), "import fs from 'node:fs';\nconst p = JSON.parse(process.env.DEVTEAM_PARAMS);\nfs.writeFileSync(p.out, 'restarted');\nconsole.log('restarted web');\n");
    g(['add', '-A'], old);
    g(['commit', '-qm', 'probe and remediation'], old);
    const sha = g(['rev-parse', 'HEAD:docs/devteam/project/remediations/restart.mjs'], old);
    const sf = path.join(proj, 'settings.md');
    const txt = fs.readFileSync(sf, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j = JSON.parse(m[1]);
    // a service that answers: a check of it passes
    const srv = spawn(process.execPath, ['-e', "const s = require('http').createServer((q, r) => r.end('ok')).listen(0, '127.0.0.1', () => console.log(s.address().port))"], { stdio: ['ignore', 'pipe', 'inherit'] });
    const livePort = await new Promise((res) => srv.stdout.once('data', (d) => res(Number(String(d).trim()))));
    // and one that answers 503 while flipFile is there: real polls see it up and down
    const srv2 = spawn(process.execPath, ['-e', `const fs = require('fs'); const s = require('http').createServer((q, r) => { r.statusCode = fs.existsSync(${JSON.stringify(flipFile)}) ? 503 : 200; r.end('x'); }).listen(0, '127.0.0.1', () => console.log(s.address().port))`], { stdio: ['ignore', 'pipe', 'inherit'] });
    stopServer = () => { srv.kill(); srv2.kill(); };
    const flipPort = await new Promise((res) => srv2.stdout.once('data', (d) => res(Number(String(d).trim()))));
    j.sensors = { live: { kind: 'http', url: `http://127.0.0.1:${livePort}/health` }, errs: { kind: 'probe', probe: 'project/sensors/errs.mjs', triage: { min_level: 'warning' } }, web: { kind: 'http', url: 'http://127.0.0.1:9/health' }, api: { kind: 'http', url: 'http://127.0.0.1:9/api' }, jobs: { kind: 'http', url: 'http://127.0.0.1:9/jobs' }, cdn: { kind: 'http', url: 'http://127.0.0.1:9/cdn' }, shop: { kind: 'http', url: 'http://127.0.0.1:9/shop' }, shop2: { kind: 'http', url: 'http://127.0.0.1:9/shop' }, shop3: { kind: 'http', url: 'http://127.0.0.1:9/shop3' }, kiosk: { kind: 'http', url: 'http://127.0.0.1:9/kiosk' }, mail: { kind: 'http', url: 'http://127.0.0.1:9/mail' }, beta: { kind: 'http', url: 'http://127.0.0.1:9/beta' }, flip: { kind: 'http', url: `http://127.0.0.1:${flipPort}/flip` }, flip2: { kind: 'http', url: `http://127.0.0.1:${flipPort}/flip/?probe=2` }, rail: { kind: 'http', url: 'http://127.0.0.1:9/rail' } };
    const rem = (kind, extra = {}) => ({ kind, script: 'project/remediations/restart.mjs', sha, params: { out: outFile }, undo: null, ...extra });
    j.gates = { check: 'true' };
    j.remediations = { 'restart-web': rem('restart'), 'restart-quick': rem('restart', { valid_minutes: 0.001 }), 'scale-web': rem('scale', { valid_minutes: 1 }), 'rollback-web': rem('rollback'), 'purge-cache': rem('other'), 'restart-jobs': rem('restart', { valid_minutes: 3000 }) };
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    g(['commit', '-qam', 'settings'], old);
    g(['push', '-q', 'origin', 'main'], old);
    sup(['sensor', 'poll', '--name', 'errs']);
    const pid = sup(['sensor', 'incident', 'F1', '--title', 'web crashing in a loop']).split(':')[0];
    const low = sup(['sensor', 'incident', 'W2', '--title', 'old API calls']).split(':')[0];
    const once = sup(['sensor', 'incident', 'E3', '--title', 'a type error']).split(':')[0];
    // the sensors kept seeing the crash: first seen ten minutes ago, as polls before this one would have it
    const fpsFile = path.join(old, 'docs/devteam/run/sensors/errs/fingerprints.json');
    // (a poll ten minutes before this one saw it too)
    const sustain = () => { const f = JSON.parse(fs.readFileSync(fpsFile, 'utf8')); const e = f['exception:F1']; e.seen_at = new Date(Date.now() - 10 * 60000).toISOString(); e.sightings = [e.seen_at, ...(e.sightings ?? []).slice(-10)]; fs.writeFileSync(fpsFile, JSON.stringify(f)); };
    const backdate = (id, ms, pick = () => true) => {
      for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
        const p = path.join(logDir, f);
        fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (!l.includes(`"id":"${id}"`)) return l; const o = JSON.parse(l); return pick(o) ? JSON.stringify({ ...o, at: new Date(Date.parse(o.at) - ms).toISOString() }) : l; }).join('\n'));
      }
    };

    await t.test('the ladder: break-glass starts at rung 3, ceiling 3', () => {
      const row = trustRow();
      assert.ok(row, 'break-glass is on the ladder');
      assert.equal(row.rung, 3);
      assert.equal(row.ceiling, 3);
    });

    await t.test('with no outage, a declare is refused, and nothing it covers goes ahead', () => {
      fails(['sensor', 'break-glass', low, '--because', 'warnings'], /severity \d: break glass is for an outage/);
      // one error-level exception, seen once, is no outage
      fails(['sensor', 'break-glass', once, '--because', 'a type error'], /severity 3: break glass is for an outage \(severity 4/);
      // a fatal crash seen in one poll only isn't sustained yet
      fails(['sensor', 'break-glass', pid, '--because', 'web crashed'], /no fatal error of it was seen by the sensors for 5 min.*one error seen once is no outage/);
      // a down from a sensor that isn't in settings (removed, or never production) is none
      sensorLine('down', 'gone');
      fails(['sensor', 'break-glass', 'sensor:gone', '--because', 'x'], /no longer an http sensor in settings/);
      fails(['sensor', 'break-glass', 'o-20990101-000000000-nope', '--because', 'x'], /neither an incident nor a sensor's down/);
      fails(['sensor', 'break-glass', 'sensor:web', '--because', 'x'], /sensor:web is not down/);
      fails(['sensor', 'break-glass', pid], /needs --because/);
      fails(['sensor', 'break-glass', pid, '--because', 'x'], /the supervisor does this/, { DEVTEAM_ROLE: 'worker' });
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted web'], /no break glass in force on/);
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web']).status, 3, 'rung 1: ask first');
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
      // but the fatal incident is an open outage before its evidence is sustained: every question is a plain Yes or No
      fails(['ask', '--question', 'Which font for the status page?', '--recommendation', 'Inter', '--choices', '[{"label":"Inter"},{"label":"Lato"}]', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '2'], /while an outage is open every question is a plain Yes or No/);
      const qfont = sup(['ask', '--question', 'Use Inter on the status page?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '2']).split('\n')[0];
      assert.equal(get(qfont).in_scope, true);
      assert.deepEqual(get(qfont).choices.map((c) => c.label), ['Yes', 'No']);
    });

    let glass;
    await t.test('declaring it on an open outage raises the owner alert at once', () => {
      // first seen long ago, but seen by one poll only: the sensors didn't keep seeing it
      { const f = JSON.parse(fs.readFileSync(fpsFile, 'utf8')); f['exception:F1'].seen_at = new Date(Date.now() - 86400000).toISOString(); fs.writeFileSync(fpsFile, JSON.stringify(f)); }
      fails(['sensor', 'break-glass', pid, '--because', 'web restarts in a loop'], /no fatal error of it was seen by the sensors for 5 min/);
      sustain();
      const said = sup(['sensor', 'break-glass', pid, '--because', 'web restarts in a loop; restart it, pause the health check if it keeps failing']);
      glass = said.split(':')[0];
      const a = get(glass);
      assert.equal(a.class, 'break-glass');
      assert.deepEqual(a.refs, [pid]);
      assert.ok(Math.abs(Date.parse(a.until) - Date.parse(a.at) - 6 * 3600000) < 5000, 'six hours');
      assert.equal(a.rung, 3);
      assert.match(alert(), /^Break glass: the supervisor is fixing web crashing in a loop \(p-\S+\) without asking, until \d{4}-\d\d-\d\d \d\d:\d\d UTC: web restarts in a loop/);
      fails(['sensor', 'break-glass', pid, '--because', 'again'], /break glass is in force on .* until/);
      assert.match(owner(['sensor', 'break-glass']), new RegExp(`${glass}\\s+${pid}\\s+in force until`));
    });

    let d1;
    await t.test('a listed remediation needs no owner answer, and its act is logged under it', () => {
      // Upkeep drained holds nothing under break glass (the owner: Upkeep never holds it)
      owner(['goal', 'hold', 'upkeep', 'drain', '--owner']);
      const r = run(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web']);
      assert.equal(r.status, 0, r.err);
      d1 = r.out.split('\n')[0];
      assert.match(r.out, /under break glass .*: no owner answer needed/);
      const d = get(d1);
      assert.equal(d.authority, 'break-glass');
      assert.equal(d.break_glass, glass);
      assert.equal(d.approved_by, undefined);
      assert.equal(lines().filter((l) => l.type === 'question' && l.class === 'production-remediation').length, 0, 'nothing was asked');
      sup(['remediate', 'restart-web', '--decision', d1]);
      assert.equal(fs.readFileSync(outFile, 'utf8'), 'restarted');
      const act = lines().find((l) => l.type === 'act' && l.decision === d1);
      assert.equal(act.class, 'production-remediation');
      assert.equal(act.break_glass, glass);
      assert.match(act.what, /ran restart-web \(restart\): ok/);
      // an incident fix and its release, the same way
      const fix = run(['decide', '--class', 'incident-fix', '--refs', pid, 'web-01-fix-crash', '--', 'fix the crash']);
      assert.equal(fix.status, 0, fix.err);
      assert.equal(get(fix.out.split('\n')[0]).authority, 'break-glass');
      // and only a call break glass covers: one naming something else waits on Upkeep as any call does
      fails(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', 'web-02-new-feature', '--', 'restart web'], /Upkeep is/);
      owner(['goal', 'hold', 'upkeep', 'run', '--owner']);
      // a call under it names the outage's own remedy, nothing else
      fails(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', 'web-02-new-feature', '--', 'restart web'], /a remediation names only the outage.*not web-02-new-feature/);
      fails(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:no-such', '--', 'restart'], /no remediation no-such|not remediation:no-such/);
      fails(['decide', '--class', 'incident-fix', '--refs', pid, 'web-01-fix-crash', 'web-02-new-feature', '--', 'fix the crash'], /a fix names the incident and its one fix ticket/);
      fails(['decide', '--class', 'release-production', '--refs', 'no-such-ticket-at-all', pid, '--', 'release it'], /no ticket no-such-ticket-at-all: a release names a fix ticket that exists/);
      fails(['decide', '--class', 'release-production', '--refs', pid, '--', 'release it'], /a release names the fix ticket it releases/);
      // a decision line written by hand naming another ticket carries nothing out (merge --decision checks it the same way)
      const at = new Date().toISOString();
      const hand = `d-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'decision', id: hand, at, by: 'supervisor', class: 'release-production', what: 'release a feature', refs: ['web-02-new-feature', pid], reversible: true, rung: 1, ceiling: 3, authority: 'break-glass', break_glass: glass })}\n`);
      fails(['act', '--decision', hand, '--', 'released'], /records authority it doesn't have \(under a-\S+, no ticket web-02-new-feature/);
      // and one dated before the declaration it names was never made under it
      const early = new Date(Date.parse(get(glass).at) - 60000).toISOString();
      const pre = `d-${early.slice(0, 10).replace(/-/g, '')}-${early.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'decision', id: pre, at: early, by: 'supervisor', class: 'production-remediation', what: 'restart web', refs: [pid, 'remediation:restart-web'], reversible: true, rung: 1, ceiling: 2, authority: 'break-glass', break_glass: glass })}\n`);
      fails(['remediate', 'restart-web', '--decision', pre], /records authority it doesn't have \(d-\S+ wasn't made while a-\S+ was in force/);
      // a decision about something else isn't covered: it names no outage under break glass
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', 'remediation:restart-web', '--', 'restart web']).status, 3);
      // asking about the outage while break glass covers it is the owner's rule broken: warned
      const ask = run(['ask', '--class', 'incident-fix', '--blocks', pid, '--question', 'Fix the crash?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--stake', '1', '--urgency', '3']);
      assert.match(ask.err, /break glass a-\S+ is in force on .*: decide without --approved instead of asking/);
    });

    let relD;
    await t.test('a release under break glass is the incident\'s own fix; its merge names the declaration, and a backup when it runs migrations', () => {
      // the incident's fix ticket, under break glass
      const fixD = sup(['decide', '--class', 'incident-fix', '--refs', pid, 'web-01-fix-crash', '--', 'fix the crash']).split('\n')[0];
      const tk = (title) => JSON.stringify({ title, feature: 'chores', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['db/**', 'web/**'], done_when: ['the crash is gone'], notes: 'production incident' });
      // another incident's fix, on the owner's answer
      const q = sup(['ask', '--class', 'incident-fix', '--blocks', once, '--question', 'Fix the type error?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--stake', '1', '--urgency', '2']).split('\n')[0];
      owner(['answer', q, '--choice', 'Yes']);
      const otherD = sup(['decide', '--class', 'incident-fix', '--approved', q, '--refs', once, 'web-02-fix-type', '--', 'fix the type error']).split('\n')[0];
      // with Upkeep drained, the fix under break glass goes ahead; the other waits
      owner(['goal', 'hold', 'upkeep', 'drain', '--owner']);
      sup(['ticket', 'add', 'web-01-fix-crash', '--json', tk('fix the crash'), '--decision', fixD]);
      sup(['act', '--decision', fixD, '--', 'started the crash fix']);
      fails(['ticket', 'add', 'web-02-fix-type', '--json', tk('fix the type error'), '--decision', otherD], /Upkeep is/);
      owner(['goal', 'hold', 'upkeep', 'run', '--owner']);
      sup(['ticket', 'add', 'web-02-fix-type', '--json', tk('fix the type error'), '--decision', otherD]);
      // a fix ticket that exists but isn't this incident's doesn't release under its break glass
      fails(['decide', '--class', 'release-production', '--refs', 'web-02-fix-type', pid, '--', 'release it'], /web-02-fix-type is not p-\S+'s fix: no incident-fix decision names both/);
      relD = sup(['decide', '--class', 'release-production', '--refs', 'web-01-fix-crash', pid, '--', 'release the fix']).split('\n')[0];
      assert.equal(get(relD).authority, 'break-glass');
      // merging deploys, and the fix carries a migration
      const sf = path.join(old, 'docs/devteam/project/settings.md');
      const before = fs.readFileSync(sf, 'utf8');
      const mm = before.match(/```json devteam\s*\n([\s\S]*?)\n```/);
      const jj = JSON.parse(mm[1]);
      jj.release = { on: 'merge', paths: ['web/**'] };
      fs.writeFileSync(sf, before.replace(mm[1], () => JSON.stringify(jj, null, 2)));
      g(['commit', '-qam', 'release on merge'], old);
      g(['push', '-q', 'origin', 'main'], old);
      g(['checkout', '-qb', 'ticket/web-01-fix-crash'], old);
      write(path.join(old, 'db/migrate/001_fix.sql'), 'ALTER TABLE jobs ADD COLUMN tries int;\n');
      write(path.join(old, 'db/schema.rb'), 'create_table :jobs\n');
      write(path.join(old, 'web/fix.js'), 'export const fixed = true;\n');
      g(['add', 'db', 'web'], old);
      g(['commit', '-qm', 'fix the crash'], old);
      g(['push', '-q', 'origin', 'ticket/web-01-fix-crash'], old);
      g(['checkout', '-q', 'main'], old);
      const relBackup = dump(path.join(F.base, 'release.dump'));
      try {
        const bare = run(['merge', 'web-01-fix-crash', '--decision', relD, '--dry-run']);
        assert.match(`${bare.err}\n${bare.out}`, /releasing web-01-fix-crash under break glass runs 2 migrations \(db\/migrate\/001_fix\.sql, db\/schema\.rb\) needs its backup first/);
        // a release under break glass never skips its gates
        const noGates = run(['merge', 'web-01-fix-crash', '--decision', relD, '--dry-run', '--no-gates', '--backup', relBackup, '--restore', 'pg_restore -d web web.dump']);
        assert.match(`${noGates.err}\n${noGates.out}`, /is a release under break glass: the fix goes through its gates, never --no-gates/);
        const withB = run(['merge', 'web-01-fix-crash', '--decision', relD, '--dry-run', '--backup', relBackup, '--restore', 'pg_restore -d web web.dump']);
        assert.match(`${withB.err}\n${withB.out}`, new RegExp(`a release-production act will be logged \\(under ${relD}; break glass ${glass}; backup ${relBackup.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`));
      } finally {
        fs.writeFileSync(sf, before);
        g(['commit', '-qam', 'release not on merge'], old);
        g(['push', '-q', 'origin', 'main'], old);
      }
    });

    await t.test('a release by tag or a hand deploy ships the fix as merged and nothing else, a migration backed up first', () => {
      // production runs main as it is now: the last deploy a sensor saw names its commit
      const prod = g(['rev-parse', 'HEAD'], old);
      handLine('observation', 'o', new Date().toISOString(), { source: 'errs', subject: 'sensor:errs', detector: 'sensor', kind: 'deploy', detail: `errs: release v2 (commit ${prod})`, severity: 0, valence: 0, source_key: 'sensor:errs:deploy:v2' });
      // not merged yet: neither a hand deploy of the fix nor its release by tag
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--', 'deployed the fix'], /a hand deploy of web-01-fix-crash: name the commit it ships \(--to <sha>\)/);
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--to', prod, '--', 'deployed the fix'], /web-01-fix-crash isn't merged through its review and gates/);
      fails(['act', '--decision', relD, '--to', prod, '--', 'tagged the fix'], /web-01-fix-crash isn't merged through its review and gates/);
      // a ticket the kit before this one merged (its act names no landed), after this kit's commit but
      // before its first merge: read as before (its merge act is enough), never raised
      g(['checkout', '-q', '-b', 'ticket/web-02-fix-type', 'main'], old);
      write(path.join(old, 'web/type.txt'), 'typed\n');
      g(['add', '-A'], old);
      g(['commit', '-qm', 'web-02-fix-type: fix the type error'], old);
      g(['checkout', '-q', 'main'], old);
      const beforeFirst = new Date(Date.now() - 3000).toISOString();
      const oldMerge = spawnSync('git', ['-c', 'user.name=fleet', '-c', 'user.email=fleet@example.com', 'merge', '-q', '--no-ff', 'ticket/web-02-fix-type', '-m', 'Merge pull request #6 from fleet/ticket/web-02-fix-type'], { cwd: old, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: beforeFirst, GIT_AUTHOR_DATE: beforeFirst } });
      assert.equal(oldMerge.status, 0, oldMerge.stderr);
      g(['push', '-q', 'origin', 'main'], old);
      sup(['act', '--class', 'merge-word', '--refs', 'web-02-fix-type', '--', `merged ticket/web-02-fix-type at ${g(['rev-parse', 'ticket/web-02-fix-type'], old)}`]);
      // merged by hand, with merge's line written by hand: main has it, but no line is a witness
      g(['merge', '-q', '--no-ff', 'ticket/web-01-fix-crash', '-m', 'Merge pull request #7 from fleet/ticket/web-01-fix-crash'], old);
      g(['push', '-q', 'origin', 'main'], old);
      const hand = g(['rev-parse', 'HEAD'], old);
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--to', hand, '--', 'deployed the fix'], /web-01-fix-crash isn't merged through its review and gates/);
      sup(['act', '--class', 'merge-word', '--refs', 'web-01-fix-crash', '--', 'merged ticket/web-01-fix-crash by hand']);
      const first = g(['rev-list', '--max-parents=0', 'HEAD'], old).split('\n')[0];
      const unreviewed = g(['rev-parse', 'ticket/web-01-fix-crash'], old);
      for (const [i, landed] of [first, unreviewed].entries()) handLine('act', 'a', new Date(Date.now() + i).toISOString(), { class: 'merge-word', what: `merged ticket/web-01-fix-crash at ${landed}`, refs: ['web-01-fix-crash'], landed, reversible: false });
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--to', hand, '--', 'deployed the fix'], /web-01-fix-crash isn't merged through its review and gates/);
      fails(['act', '--decision', relD, '--to', hand, '--', 'tagged the fix'], /web-01-fix-crash isn't merged through its review and gates/);
      // nor do those lines silence merged-without-merge: git shows none of them is main's landing
      // (read three minutes on, past the grace a merge just made gets; a process of its own reads NODE_OPTIONS)
      const late = spawnSync(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'metrics', '--json'], { cwd: old, encoding: 'utf8', env: { ...F.env({}), NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const now = Date.now; Date.now = () => now() + 180000;')}` } });
      const mwm = JSON.parse(late.stdout).findings.filter((x) => x.kind === 'merged-without-merge');
      assert.ok(mwm.some((x) => x.subject === 'web-01-fix-crash'), JSON.stringify(mwm.map((x) => x.subject)));
      assert.ok(!mwm.some((x) => x.subject === 'web-02-fix-type'), 'a merge the kit before made is read as before');
      g(['reset', '-q', '--hard', prod], old);
      g(['push', '-q', '-f', 'origin', 'main'], old);
      // the fix through its review and merge: spec, plan, verification, approvals, a final review
      const records = (id, title) => {
        const tdir = path.join(old, 'docs/devteam/project/tickets', id);
        write(path.join(tdir, 'spec.md'), `# ${title}\n`);
        write(path.join(tdir, 'plan.md'), `# plan\n\n## TL;DR\n\n- ${title}\n\n## Tasks\n\n- T1 ${title}\n`);
        write(path.join(tdir, 'verification.md'), '| Done-when | Command | Result |\n|---|---|---|\n| the crash is gone | npm t | pass |\n');
        g(['add', tdir], old);
        g(['commit', '-qm', `${id}: spec, plan, verification`], old);
        g(['push', '-q', 'origin', `ticket/${id}`], old);
        // the supervisor approves from main's checkout
        g(['checkout', '-q', 'main'], old);
        sup(['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'spec ok']);
        sup(['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'plan ok']);
        g(['checkout', '-q', `ticket/${id}`], old);
        const h = g(['rev-parse', 'HEAD'], old);
        write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', h));
        g(['add', tdir], old);
        g(['commit', '-qm', `${id}: final review`], old);
        g(['push', '-q', 'origin', `ticket/${id}`], old);
        return { code: h, head: g(['rev-parse', 'HEAD'], old) };
      };
      g(['checkout', '-q', 'ticket/web-01-fix-crash'], old);
      const r1 = records('web-01-fix-crash', 'fix the crash');
      g(['checkout', '-q', 'main'], old);
      const body = path.join(F.base, 'pr-body.md');
      write(body, '## One-way doors\n\nNone.\n');
      sup(['merge', 'web-01-fix-crash', '--title', 'web-01-fix-crash: fix the crash', '--body-file', body]);
      g(['fetch', '-q', 'origin'], old);
      g(['merge', '-q', '--ff-only', 'origin/main'], old);
      const merged = g(['rev-parse', 'HEAD'], old);
      // the ticket changed since it landed (a second done-when): what it met when it landed stands
      // (a commit's date is in whole seconds, and a change in its second reads as at the landing: past it)
      { const wait = Number(g(['log', '-1', '--format=%ct', merged], old)) * 1000 + 1000 - Date.now(); if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait + 5); }
      fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', type: 'ticket', id: 'web-01-fix-crash', at: new Date().toISOString(), by: 'supervisor', done_when: ['the crash is gone', 'and it stays gone a week'] })}\n`);
      // merge's own act names the head it verified
      assert.equal(lines().filter((l) => l.type === 'act' && l.class === 'merge-word' && (l.refs ?? []).includes('web-01-fix-crash') && l.landed).pop().landed, r1.head);
      // a fix landed by squash is as landed: its reviewed head onto main gives the squash's tree
      const fix3 = sup(['decide', '--class', 'incident-fix', '--refs', pid, 'web-03-fix-quick', '--', 'fix the crash another way']).split('\n')[0];
      sup(['ticket', 'add', 'web-03-fix-quick', '--json', JSON.stringify({ title: 'fix the crash another way', feature: 'chores', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['web/**'], done_when: ['the crash is gone'], notes: 'production incident' }), '--decision', fix3]);
      g(['checkout', '-qb', 'ticket/web-03-fix-quick'], old);
      write(path.join(old, 'web/quick.js'), 'export const quick = true;\n');
      g(['add', 'web/quick.js'], old);
      g(['commit', '-qm', 'quick fix'], old);
      const r3 = records('web-03-fix-quick', 'fix the crash another way');
      // code pushed after the review: a squash of the branch lands more than the reviewed head
      write(path.join(old, 'web/extra.js'), 'export const extra = true;\n');
      g(['add', 'web/extra.js'], old);
      g(['commit', '-qm', 'more, unreviewed'], old);
      g(['push', '-q', 'origin', 'ticket/web-03-fix-quick'], old);
      g(['checkout', '-q', 'main'], old);
      const squash = (from) => { g(['merge', '-q', '--squash', from], old); g(['commit', '-qm', 'web-03-fix-quick: fix the crash another way (#9)'], old); g(['push', '-q', '-f', 'origin', 'main'], old); return g(['rev-parse', 'HEAD'], old); };
      const quickDump = dump(path.join(F.base, 'quick.dump'));
      const both = (to) => ['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', 'web-03-fix-quick', '--to', to, '--backup', quickDump, '--restore', 'pg_restore -d web quick.dump', '--', 'deployed both fixes'];
      const top = g(['rev-parse', 'HEAD'], old);
      const reset = () => { g(['reset', '-q', '--hard', top], old); g(['push', '-q', '-f', 'origin', 'main'], old); };
      const isMerged = /web-03-fix-quick isn't merged through its review and gates/;
      // the reviewed head squashed, named by a line, but no gate ran there: not landed
      handLine('act', 'a', new Date().toISOString(), { class: 'merge-word', what: `merged ticket/web-03-fix-quick at ${r3.head}`, refs: ['web-03-fix-quick'], landed: r3.head, reversible: false });
      fails(both(squash(r3.head)), isMerged);
      reset();
      // a gate the settings don't name passing there is no run of its gates
      handLine('gate', 'r', new Date(Date.now() - 4).toISOString(), { gate: 'lint', ok: true, ms: 10, sha: r3.head, tests_total: 0, tests: [] });
      fails(both(squash(r3.head)), isMerged);
      reset();
      // the settings' gate failed there, then passed (a flaky gate merge ran again): its latest run passed
      // a run of the settings' gate name with another command ("gate check -- echo ok") is no run of it
      handLine('gate', 'r', new Date(Date.now() - 6).toISOString(), { gate: 'check', ok: true, ms: 10, sha: r3.head, cmd_sha: cmdSha('echo ok'), tests_total: 0, tests: [] });
      fails(both(squash(r3.head)), isMerged);
      reset();
      // a passing run of the settings' command from a tree with changes not committed is no run of it
      handLine('gate', 'r', new Date(Date.now() - 5).toISOString(), { gate: 'check', ok: true, ms: 10, sha: r3.head, cmd_sha: cmdSha('true'), dirty: true, tests_total: 0, tests: [] });
      fails(both(squash(r3.head)), isMerged);
      reset();
      handLine('gate', 'r', new Date(Date.now() - 2).toISOString(), { gate: 'check', ok: false, ms: 10, sha: r3.head, cmd_sha: cmdSha('true'), tests_total: 0, tests: [] });
      const gateAt = new Date().toISOString();
      handLine('gate', 'r', gateAt, { gate: 'check', ok: true, ms: 10, sha: r3.head, cmd_sha: cmdSha('true'), tests_total: 0, tests: [] });
      // a squash of the branch lands more than the reviewed head: lines naming its code, or the reviewed head
      handLine('act', 'a', new Date(Date.now() + 2).toISOString(), { class: 'merge-word', what: `merged ticket/web-03-fix-quick at ${r3.code}`, refs: ['web-03-fix-quick'], landed: r3.code, reversible: false });
      fails(both(squash('ticket/web-03-fix-quick')), isMerged);
      reset();
      // a true merge of the branch: its second parent is the unreviewed tip
      g(['merge', '-q', '--no-ff', 'ticket/web-03-fix-quick', '-m', 'Merge pull request #9 from fleet/ticket/web-03-fix-quick'], old);
      g(['push', '-q', '-f', 'origin', 'main'], old);
      fails(both(g(['rev-parse', 'HEAD'], old)), isMerged);
      reset();
      // a merge of the reviewed head that adds files of its own in the merge commit
      g(['merge', '-q', '--no-ff', '--no-commit', r3.head], old);
      write(path.join(old, 'web/evil.js'), 'export const evil = true;\n');
      g(['add', 'web/evil.js'], old);
      g(['commit', '-qm', 'Merge pull request #9 from fleet/ticket/web-03-fix-quick'], old);
      g(['push', '-q', '-f', 'origin', 'main'], old);
      fails(both(g(['rev-parse', 'HEAD'], old)), isMerged);
      reset();
      // a merge of a commit on top of the reviewed head, even one that changes nothing: it is no landing of that head
      g(['checkout', '-q', '-b', 'tmp-on-review', r3.head], old);
      g(['commit', '-q', '--allow-empty', '-m', 'nothing, unreviewed'], old);
      g(['checkout', '-q', 'main'], old);
      g(['merge', '-q', '--no-ff', 'tmp-on-review', '-m', 'Merge pull request #9 from fleet/ticket/web-03-fix-quick'], old);
      g(['push', '-q', '-f', 'origin', 'main'], old);
      fails(both(g(['rev-parse', 'HEAD'], old)), isMerged);
      reset();
      // the ticket raised to high risk (two final reviews) before it landed: a line dated before the
      // raise reads no older ticket, the landing commit's own date bounds it
      const tset = (fields) => fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', type: 'ticket', id: 'web-03-fix-quick', at: new Date().toISOString(), by: 'supervisor', ...fields })}\n`);
      tset({ risk: 'high' });
      const high = squash(r3.head);
      handLine('act', 'a', new Date(Date.now() - 3000).toISOString(), { class: 'merge-word', what: `merged ticket/web-03-fix-quick at ${r3.head}`, refs: ['web-03-fix-quick'], landed: r3.head, reversible: false });
      fails(both(high), isMerged);
      reset();
      tset({ risk: 'normal' });
      // the reviewed head squashed, its gates run and passed there: landed
      const sq = squash(r3.head);
      sup(both(sq));
      // a release by tag names its commit, and ships the fix's merge alone
      fails(['act', '--decision', relD, '--', 'tagged the fix'], /name the commit it ships \(--to <sha>\)/);
      write(path.join(old, 'web/feature.js'), 'export const more = 1;\n');
      g(['add', 'web'], old);
      g(['commit', '-qm', 'a feature'], old);
      g(['push', '-q', 'origin', 'main'], old);
      const beyond = g(['rev-parse', 'HEAD'], old);
      fails(['act', '--decision', relD, '--to', beyond, '--', 'tagged main'], /ships \S+ \(a feature\) besides web-01-fix-crash: under break glass a release ships the fix alone/);
      // a hand deploy of the fix reads the same range: not whatever main holds
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--to', beyond, '--', 'deployed main'], /ships \S+ \(a feature\) besides web-01-fix-crash/);
      // the fix's merge runs migrations: the backup first
      fails(['act', '--decision', relD, '--to', merged, '--', 'tagged the fix'], /releasing \S+ under break glass runs 2 migrations \(db\/migrate\/001_fix\.sql, db\/schema\.rb\) needs its backup first/);
      const relDump = dump(path.join(F.base, 'tag.dump'));
      const ra = get(sup(['act', '--decision', relD, '--to', merged, '--backup', relDump, '--restore', 'pg_restore -d web tag.dump', '--', 'tagged the fix']).trim());
      assert.equal(ra.class, 'release-production');
      assert.equal(ra.break_glass, glass);
      assert.equal(ra.backup.at, relDump);
      assert.match(ra.what, new RegExp(`tagged the fix \\(commit ${merged}\\)`));
      // a hand deploy of the merged fix the same: its merge runs migrations
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--to', merged, '--', 'deployed the fix'], /a hand deploy of \S+ \(web-01-fix-crash\), whose range runs 2 migrations .* needs its backup first/);
      sup(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--to', merged, '--backup', relDump, '--restore', 'pg_restore -d web tag.dump', '--', 'deployed the fix by hand']);
      // and a redeploy of a release production ran, across a migration (v1 names no commit: taken to cross one)
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'release:v1', '--', 'redeployed v1'], /a hand deploy of release:v1 across .* needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'release:v1', 'web-02-fix-type', '--', 'redeployed v1'], /and only that.*not web-02-fix-type/);
      // a gate that failed at the head merge verified: the fix is not landed, though the rest passed
      handLine('gate', 'r', new Date().toISOString(), { gate: 'lint', ok: false, ms: 10, sha: r1.head, tests_total: 0, tests: [] });
      const again = ['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'web-01-fix-crash', '--to', merged, '--backup', relDump, '--restore', 'pg_restore -d web tag.dump', '--', 'deployed the fix again'];
      fails(again, /web-01-fix-crash isn't merged through its review and gates/);
      // run again and passed there: each gate's latest run is what counts
      handLine('gate', 'r', new Date(Date.now() + 2).toISOString(), { gate: 'lint', ok: true, ms: 10, sha: r1.head, tests_total: 0, tests: [] });
      sup(again);
      // a landing of that head made with --no-gates: it never ships under break glass
      handLine('act', 'a', new Date(Date.now() + 4).toISOString(), { class: 'merge-word', what: `merged ticket/web-01-fix-crash at ${r1.head}`, refs: ['web-01-fix-crash'], landed: r1.head, no_gates: true, reversible: false });
      fails(again, /web-01-fix-crash isn't merged through its review and gates/);
    });

    let backupFile;
    await t.test('an action the kit doesn\'t run is an act under it; a database write names its backup first', () => {
      const hc = sup(['act', '--break-glass', pid, '--kind', 'health-check', '--', 'paused the health check on web; undo: resume it in the dashboard']).split(':')[0];
      const a = get(hc);
      assert.equal(a.class, 'production-remediation');
      assert.equal(a.action, 'health-check');
      assert.equal(a.break_glass, glass);
      assert.deepEqual(a.refs, [pid, glass]);
      fails(['act', '--break-glass', pid, '--kind', 'reboot', '--', 'x'], /--kind is one of/);
      // a config or env change that ships code is a deploy, checked as one
      for (const [k, w, said] of [['env', 'set WEB_IMAGE_TAG=v9', 'IMAGE'], ['config', 'pinned web to release v3', 'release'], ['restart', 'restarted web on the new image ghcr.io/x/web:deadbeef', 'ghcr.io/x/web:deadbeef'], ['health-check', 'pointed the check at web 4f3a2c1e', '4f3a2c1e'], ['scale', 'scaled up the canary rollout', 'canary'], ['other', 'bumped webVersion', 'Version'], ['env', 'set IMAGETAG=web-9', 'IMAGETAG'], ['env', 'set WEBIMAGE=web-9', 'WEBIMAGE'], ['env', 'set IMAGE2=web-9', 'IMAGE2'], ['env', 'set GIT_REF=hotfix', 'REF'], ['env', 'set SOURCE_COMMIT=main', 'COMMIT'], ['config', 'switched web to the hotfix branch', 'hotfix'], ['config', 'pointed web at the new container web-9', 'container'], ['restart', 'ran git pull on the web host and restarted it', 'git pull'], ['other', 'ran kubectl apply -f web.yaml', 'kubectl apply'], ['config', 'pointed prod traffic at the canary pool', 'canary'], ['env', 'set APP_REVISION to r41 on web', 'REVISION'], ['restart', 'restarted web from the newest artifact', 'artifact'], ['config', 'edited app/server.js on the host to skip the crashing handler', 'edited app/server.js'], ['config', 'started web from app/server.js on the host', 'app/server.js'], ['config', 'npm install left-pad on the host', 'npm install'], ['other', 'ran bin/server.py on the host', 'bin/server.py'], ['config', 'patched server.py on the host to skip the handler', 'patched server.py']]) fails(['act', '--break-glass', pid, '--kind', k, '--', w], new RegExp(`--kind ${k} whose words ship code \\("${said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\) is a hand deploy: log it --kind deploy`));
      // a host or service name that looks like a file is no code shipped: an ordinary restart
      sup(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted the web.py worker']);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--', 'fixed the stuck rows'], /a write to a production database needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'other', '--irreversible', '--', 'dropped the cache table'], /an irreversible action needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', path.join(F.base, 'no-such.dump'), '--restore', 'pg_restore it', '--', 'x'], /doesn't exist: take it first/);
      backupFile = path.join(F.base, 'web.dump');
      fs.writeFileSync(backupFile, '');
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', backupFile, '--restore', 'pg_restore it', '--', 'x'], /is empty/);
      // a file of a few bytes is no dump of a production database
      fs.writeFileSync(backupFile, 'PGDMP');
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', backupFile, '--restore', 'pg_restore it', '--', 'x'], /is 5 bytes: no dump of a production database is under 1024 bytes/);
      dump(backupFile);
      // a bare file name is a file here, checked as one, not a provider's snapshot on the supervisor's word
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', 'web.dump', '--restore', 'pg_restore it', '--checked', 'ls', '--', 'x'], /backup web\.dump doesn't exist/);
      // a backup from before the outage began is not this outage's backup
      const stale = path.join(F.base, 'old.dump');
      dump(stale);
      fs.utimesSync(stale, new Date(Date.now() - 2 * 3600000), new Date(Date.now() - 2 * 3600000));
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', stale, '--restore', 'pg_restore it', '--', 'x'], /before the outage began .*: take a fresh one/);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', backupFile, '--', 'x'], /--backup goes with --restore/);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', 'snapshot-123', '--restore', 'restore it in the console', '--', 'x'], /isn't a file on this machine.*--checked/);
      const dw = sup(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', backupFile, '--restore', 'pg_restore -d web web.dump', '--', 'cleared the stuck job rows']).split(':')[0];
      assert.equal(get(dw).backup.at, backupFile);
      assert.match(get(dw).backup.checked, /^2048 bytes here/);
      const snap = sup(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', 'snapshot-123', '--restore', 'restore it in the console', '--checked', 'render postgres backups list shows snapshot-123', '--', 'ran the data fix']).split(':')[0];
      assert.equal(get(snap).backup.checked, 'render postgres backups list shows snapshot-123');
      // a directory backup holds a non-empty file written since the outage began
      // a backup is a named file outside the checkout and run dir: the kit's own log is fresh and
      // non-empty, and a directory holding it is no backup; a relative path is checked like any other
      const dir = path.join(F.base, 'dump-dir');
      fs.mkdirSync(dir);
      dump(path.join(dir, 'web.sql'), 'COPY users');
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', dir, '--restore', 'restore it', '--', 'x'], /is a directory: name the backup file in it/);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', './', '--restore', 'restore it', '--', 'x'], /inside the project's checkout or run dir/);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', old, '--restore', 'restore it', '--', 'x'], /inside the project's checkout or run dir/);
      const logFile = fs.readdirSync(logDir).find((x) => x.startsWith('supervisor-'));
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', `docs/devteam/run/log/${logFile}`, '--restore', 'restore it', '--', 'x'], /inside the project's checkout or run dir/);
      // nor a hard link to the kit's own file made outside them
      const linked = path.join(F.base, 'log.dump');
      fs.writeFileSync(path.join(logDir, logFile), fs.readFileSync(path.join(logDir, logFile), 'utf8').padEnd(2048, '\n'));
      fs.linkSync(path.join(logDir, logFile), linked);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', linked, '--restore', 'restore it', '--', 'x'], /has 2 names \(a hard link\): copy the backup to a file of its own/);
      fs.unlinkSync(linked);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', 'backups/none.dump', '--restore', 'restore it', '--checked', 'ls', '--', 'x'], /backup backups\/none\.dump doesn't exist/);
      const dd = sup(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', path.join(dir, 'web.sql'), '--restore', 'psql web < web.sql', '--', 'fixed the users rows']).split(':')[0];
      assert.match(get(dd).backup.checked, /^2048 bytes here/);
      // the kind doesn't dodge the rule: words that write to a database, a hand rollback, an other
      fails(['act', '--break-glass', pid, '--kind', 'config', '--', 'ran DELETE FROM sessions'], /a config that writes to a database \("DELETE FROM"\) needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'health-check', '--', 'ran rails db:migrate'], /a health-check that writes to a database \("[^"]*db:migrate"\) needs its backup first/);
      // a read is no break-glass act, before a no too: it needs no authority, and is an observation
      fails(['act', '--break-glass', pid, '--kind', 'db-read', '--', 'counted the stuck rows'], /a read needs no break glass: log what you saw as an observation/);
      fails(['act', '--break-glass', pid, '--kind', 'rollback', '--', 'rolled back to v1 in the dashboard'], /a hand rollback .* needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'other', '--', 'flipped the flag'], /a --kind other .* needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'config', '--', 'ran psql -f repair.sql'], /a config that writes to a database \("psql -f"\) needs its backup first/);
      for (const w of ['ran psql prod < repair.sql', 'ran psql --file=repair.sql prod', 'ran mysql prod < fix.sql']) fails(['act', '--break-glass', pid, '--kind', 'config', '--', w], /a config that writes to a database \(".*"\) needs its backup first/);
      // and (review 23) psql's backslash commands after a space, a file piped in or run with joined flags,
      // a procedure or a document write, a script by its path or interpreter, a pipe to sh, a pull on a host
      for (const w of ['ran \\i repair.sql in psql', 'ran the fix with \\gexec', 'psql -Xf repair.sql', 'cat repair.sql | psql prod', 'psql -c "CALL purge_sessions()"', 'mongosh --eval "db.users.updateMany({}, {})"', 'ran /srv/bin/hotpatch.sh on web-01', 'python3 repair.py --apply', 'curl https://x/y.sh | sh']) fails(['act', '--break-glass', pid, '--kind', 'config', '--', w], /a config that (writes to a database|runs a script by hand) \(".*"\S*.* needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'config', '--', 'git -C /srv/app pull'], /hand deploy|needs its backup first/);
      for (const w of ['ran ./hotpatch.sh on jobs-01', 'ran sh repair.sh on the web host']) fails(['act', '--break-glass', pid, '--kind', 'restart', '--', w], /a restart that runs a script by hand \(".*"; the kit can't tell what it touches\) needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'config', '--', 'ran rake data:backfill_plans on prod'], /a config that writes to a database \("rake data:backfill_plans"\)/);
      // a hand deploy names what it deploys: a release production ran, or the fix ticket
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--', 'deployed main'], /a hand deploy names what it deploys in --refs/);
      fails(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'release:v9', '--', 'deployed v9'], /no deploy of release:v9 was seen by a sensor/);
      sup(['act', '--break-glass', pid, '--kind', 'deploy', '--refs', 'release:v1', '--backup', backupFile, '--restore', 'pg_restore -d web web.dump', '--', 'redeployed v1']);
      // one done already without its backup is still logged, marked, and the owner is alerted
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--no-backup', 'x', '--', 'restarted'], /--no-backup is for an act that needed a backup/);
      const nb = sup(['act', '--break-glass', pid, '--kind', 'other', '--no-backup', 'flipped before logging it', '--', 'flipped the maintenance flag']).split(':')[0];
      assert.equal(get(nb).no_backup, 'flipped before logging it');
      assert.match(alert(), /1 production action under break glass done WITHOUT a backup \(a-\S+: flipped before logging it\)/);
      assert.match(alert(), /\d+ calls so far/);
      { const lc = run(['log-check'], {}); assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`); }
    });

    await t.test('a rollback across a migration and a remediation of kind other name their backup first', () => {
      const rb = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:rollback-web', 'release:v1', '--', 'roll back to v1']).split('\n')[0];
      // v1's deploy names no commit, so its range can't be read: it is taken to cross a migration
      fails(['remediate', 'rollback-web', '--decision', rb, '--to', 'v1'], /rolling back to v1 across .*\(production-migration\) needs its backup first/);
      fs.rmSync(outFile, { force: true });
      sup(['remediate', 'rollback-web', '--decision', rb, '--to', 'v1', '--backup', backupFile, '--restore', 'pg_restore -d web web.dump']);
      assert.equal(fs.readFileSync(outFile, 'utf8'), 'restarted');
      assert.equal(lines().find((l) => l.type === 'act' && l.decision === rb).backup.at, backupFile);
      const pc = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:purge-cache', '--', 'purge the cache']).split('\n')[0];
      fails(['remediate', 'purge-cache', '--decision', pc], /purge-cache \(kind other: the kit can't tell what it touches\) needs its backup first/);
    });

    await t.test('a decision is for its remediation\'s valid_minutes', () => {
      // the outage began an hour before
      backdate(pid, 3600000, (o) => o.op === 'new');
      const dq = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-quick', '--', 'restart web']).split('\n')[0];
      fails(['remediate', 'restart-quick', '--decision', dq], /over 0\.001 min ago \(restart-quick's valid_minutes\): decide again/);
    });

    await t.test('the bound: after six hours it ends, and is declared again with a new reason', () => {
      const d2 = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web again']).split('\n')[0];
      // six hours later: the declaration's own line says it ended a second ago (decisions made under it before then stay its own)
      for (const f of fs.readdirSync(logDir).filter((x) => x.startsWith('supervisor-'))) {
        const p = path.join(logDir, f);
        fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${glass}"`) ? JSON.stringify({ ...JSON.parse(l), until: new Date(Date.now() - 1000).toISOString() }) : l)).join('\n'));
      }
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted'], /no break glass in force/);
      fails(['remediate', 'restart-web', '--decision', d2], /no longer in force/);
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web']).status, 3, 'without it, ask first');
      fails(['sensor', 'break-glass', pid, '--because', 'web restarts in a loop; restart it, pause the health check if it keeps failing'], /gave that reason already/);
      // declared again only on fresh evidence: the crash seen since the last declaration
      fails(['sensor', 'break-glass', pid, '--because', 'still crashing after the restart: roll back'], /the sensors have seen none of p-\S+'s fatal errors since a-/);
      sup(['sensor', 'poll', '--name', 'errs']);
      // break glass ended with the outage still open: its report is written now, not only at close
      const lapsed = lines().filter((l) => l.type === 'observation' && l.kind === 'break-glass-report');
      assert.equal(lapsed.length, 1);
      assert.match(lapsed[0].detail, /web crashing in a loop \(p-\S+\) is still open; break glass ended\./);
      const again = sup(['sensor', 'break-glass', pid, '--because', 'still crashing after the restart: roll back']).split(':')[0];
      assert.notEqual(again, glass);
      assert.match(alert(), /still crashing after the restart/);
      const ask = (args) => sup(['ask', ...args, '--stake', '1', '--urgency', '3']).split('\n')[0];
      const inForce = /Break glass: the supervisor is fixing/;
      // the owner's no on the outage ends break glass at once: a no to fixing it
      const early = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web before their word']).split('\n')[0];
      const qf = ask(['--class', 'incident-fix', '--blocks', pid, '--question', 'Should the fleet fix the crash?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m']);
      owner(['answer', qf, 'no, leave it, I will fix it myself']);
      assert.doesNotMatch(alert(), inForce);
      assert.equal(run(['decide', '--class', 'incident-fix', '--refs', pid, 'web-01-fix-crash', '--', 'fix the crash']).status, 3, 'it asks again');
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted'], /no break glass in force/);
      fails(['sensor', 'break-glass', pid, '--because', 'still down after their no'], /the owner said no on p-\S+ \(q-\S+, incident-fix: "no, leave it/);
      // their later yes to fixing it is a yes to that step, not to break glass: the declaration
      // their no ended stays ended, and the next needs their yes to breaking glass
      const qf2 = ask(['--class', 'incident-fix', '--blocks', pid, '--question', 'The crash is back after your look: shall the fleet take the fix over?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--new-because', 'the owner looked and it is back']);
      owner(['answer', qf2, '--choice', 'Yes']);
      assert.doesNotMatch(alert(), inForce);
      const tk = (title) => JSON.stringify({ title, feature: 'chores', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['web/**'], done_when: ['the crash is gone'], notes: 'production incident' });
      const dYes = sup(['decide', '--class', 'incident-fix', '--approved', qf2, '--refs', pid, 'web-07-fix-other', '--', 'fix the crash another way']).split('\n')[0];
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted'], /no break glass in force/);
      sup(['sensor', 'poll', '--name', 'errs']);
      fails(['sensor', 'break-glass', pid, '--because', 'the owner handed the fix back'], /the owner said no on p-\S+ \(q-\S+, incident-fix: .*until they pick Yes on the question lifting it \(ask --class break-glass --lifts q-\S+\)/);
      // and their no to the fix again: under the next declaration that step stays theirs
      const qf3 = ask(['--class', 'incident-fix', '--blocks', pid, '--question', 'Shall the fleet fix the crash now?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--new-because', 'they changed their mind']);
      owner(['answer', qf3, 'no, I am on it']);
      // a later no voids their earlier yes on the chain (B's F3): it approves no decision, and a
      // decision made on it carries nothing out
      fails(['decide', '--class', 'incident-fix', '--approved', qf2, '--refs', pid, 'web-08-fix-again', '--', 'fix it on the earlier yes'], new RegExp(`${qf2} approves nothing now: the owner said no on p-\\S+ after it \\(${qf3}, incident-fix: "no, I am on it"\\).*--lifts ${qf3}`));
      fails(['ticket', 'add', 'web-07-fix-other', '--json', tk('fix the crash another way'), '--decision', dYes], new RegExp(`rests on ${qf2}, which approves nothing now: the owner said no on`));
      // correcting a fix's decision never unties a no about that fix from the chain
      sup(['correct', dYes, '--retro', '--reason', 'the other way was wrong']);
      const qrel = ask(['--class', 'release-production', '--ticket', 'web-07-fix-other', '--question', 'Release the other fix?', '--recommendation', 'Yes', '--no-default', 'the owner decides releases']);
      owner(['answer', qrel, 'no, not that one']);
      fails(['sensor', 'break-glass', pid, '--because', 'the owner handed the fix back: fix and release it'], new RegExp(`--lifts ${qrel}\\)`));
      const qbrel = ask(['--class', 'break-glass', '--lifts', qrel, '--question', 'You held the other fix: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qbrel, '--choice', 'Yes']);
      // each no is lifted only by its own question, named in every refusal
      fails(['sensor', 'break-glass', pid, '--because', 'the owner handed the fix back: fix and release it'], new RegExp(`\\(${qf3}, incident-fix: "no, I am on it"\\): no break glass on it until they pick Yes on the question lifting it \\(ask --class break-glass --lifts ${qf3}\\)`));
      fails(['ask', '--class', 'incident-fix', '--lifts', qf3, '--question', 'x?', '--recommendation', 'Yes', '--no-default', 'z', '--stake', '1', '--urgency', '3'], /--lifts goes on a break-glass question/);
      fails(['ask', '--class', 'break-glass', '--lifts', qf2, '--question', 'x?', '--recommendation', 'Yes', '--no-default', 'z', '--stake', '1', '--urgency', '3'], /the owner said yes to it/);
      const qbf = ask(['--class', 'break-glass', '--lifts', qf, '--question', 'You said no to the fleet fixing the crash: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.deepEqual(get(qbf).blocks, [pid], 'on the no\'s own chain');
      assert.match(get(qbf).context, new RegExp(`Yes lifts your no \\(${qf}: "no, leave it, I will fix it myself"\\)`));
      owner(['answer', qbf, '--choice', 'Yes']);
      const qb = ask(['--class', 'break-glass', '--lifts', qf3, '--question', 'The crash is back: break glass on it again?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qb, '--choice', 'Yes']);
      // only a yes to breaking glass approves one: their yes to the fix approves that step alone
      fails(['sensor', 'break-glass', pid, '--because', 'the owner handed the fix back: fix and release it', '--approved', qf2], /isn't the owner's yes to breaking glass \(incident-fix, answered: "Yes"\)/);
      sup(['sensor', 'break-glass', pid, '--because', 'the owner handed the fix back: fix and release it', '--approved', qb]);
      assert.match(alert(), inForce);
      // their no voided the declaration: what was decided under it before the no never runs, whatever they said since
      fails(['remediate', 'restart-web', '--decision', early], /no longer in force/);
      // a no to releasing its fix, the same: a release step's no, then its yes, revives nothing
      const qr = ask(['--class', 'release-production', '--ticket', 'web-01-fix-crash', '--question', 'Release the crash fix?', '--recommendation', 'Yes', '--no-default', 'the owner decides releases']);
      owner(['answer', qr, 'no, not tonight']);
      assert.doesNotMatch(alert(), inForce);
      assert.equal(run(['decide', '--class', 'release-production', '--refs', 'web-01-fix-crash', pid, '--', 'release the fix']).status, 3);
      const qr2 = ask(['--class', 'release-production', '--ticket', 'web-01-fix-crash', '--question', 'The crash fix passed its review again: release it now?', '--recommendation', 'Yes', '--no-default', 'the owner decides releases', '--new-because', 'it passed review again']);
      owner(['answer', qr2, '--choice', 'Yes']);
      assert.doesNotMatch(alert(), inForce);
      // a no to break glass itself, then a yes to releasing the fix: the narrower yes lifts nothing
      const qbn = ask(['--class', 'break-glass', '--blocks', pid, '--question', 'Break glass again to ship the fix?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'the release was declined']);
      owner(['answer', qbn, 'no, not on your own']);
      const qr3 = ask(['--class', 'release-production', '--ticket', 'web-01-fix-crash', '--question', 'Release the crash fix tonight after all?', '--recommendation', 'Yes', '--no-default', 'the owner decides releases', '--new-because', 'still crashing']);
      owner(['answer', qr3, '--choice', 'Yes']);
      sup(['sensor', 'poll', '--name', 'errs']);
      fails(['sensor', 'break-glass', pid, '--because', 'ship the approved crash fix'], /the owner said no on p-\S+ \(q-\S+, break-glass: "no, not on your own"\)/);
      const qb2r = ask(['--class', 'break-glass', '--lifts', qr, '--question', 'You held the release: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qb2r, '--choice', 'Yes']);
      fails(['sensor', 'break-glass', pid, '--because', 'ship the approved crash fix'], new RegExp(`--lifts ${qbn}`));
      const qb2 = ask(['--class', 'break-glass', '--lifts', qbn, '--question', 'Release approved: break glass again to ship it?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'they approved the release']);
      owner(['answer', qb2, '--choice', 'Yes']);
      sup(['sensor', 'poll', '--name', 'errs']);
      const gShip = sup(['sensor', 'break-glass', pid, '--because', 'ship the approved crash fix', '--approved', qb2]).split(':')[0];
      assert.match(alert(), inForce);
      // the incident's evidence is checked on every call: the crash unseen for 40 min ends it
      const fps = JSON.parse(fs.readFileSync(fpsFile, 'utf8'));
      fps['exception:F1'].ingested_at = new Date(Date.now() - 40 * 60000).toISOString();
      fs.writeFileSync(fpsFile, JSON.stringify(fps));
      assert.doesNotMatch(alert(), inForce);
      fails(['act', '--break-glass', pid, '--kind', 'health-check', '--', 'paused it again'], /no break glass in force/);
      sup(['sensor', 'poll', '--name', 'errs']);
      assert.match(alert(), inForce);
      sup(['act', '--break-glass', pid, '--kind', 'health-check', '--', 'paused the health check']);
      const dPre = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:scale-web', '--', 'scale web']).split('\n')[0];
      // a question about the outage is a plain Yes or No: the kit writes its choices and says that
      // any other answer is a no
      fails(['ask', '--class', 'production-remediation', '--blocks', 'remediation:restart-web', pid, '--question', 'Restart web?', '--recommendation', 'restart it', '--no-default', 'a remediation', '--stake', '1', '--urgency', '3'], /while an outage is open every question is a plain Yes or No: --recommendation Yes/);
      fails(['ask', '--blocks', pid, '--question', 'Restart web?', '--recommendation', 'Yes', '--choices', '[{"label":"Yes"},{"label":"Later"}]', '--no-default', 'x', '--stake', '1', '--urgency', '3'], /the kit writes its choices \(Yes, No\)/);
      fails(['ask', '--class', 'release-production', '--ticket', 'web-01-fix-crash', '--question', 'Release it?', '--recommendation', 'release it', '--no-default', 'x', '--stake', '1', '--urgency', '3'], /while an outage is open every question is a plain Yes or No/);
      // any no of theirs on the chain holds everything on it (A's F1): a no to restarting web
      const qrn = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', pid, '--question', 'Restart web?', '--recommendation', 'Yes', '--no-default', 'a remediation']);
      assert.deepEqual(get(qrn).choices, [{ label: 'Yes' }, { label: 'No' }]);
      assert.match(get(qrn).context, /Pick Yes or No: any other answer, your own words included, is a no\./);
      owner(['answer', qrn, 'no, do not restart web']);
      assert.doesNotMatch(alert(), inForce);
      for (const r of [['remediation:restart-web'], ['remediation:scale-web'], ['remediation:rollback-web', 'release:v1']]) assert.equal(run(['decide', '--class', 'production-remediation', '--refs', pid, ...r, '--', 'remediate web']).status, 3, `${r[0]} is asked`);
      assert.equal(run(['decide', '--class', 'incident-fix', '--refs', pid, 'web-09-fix-crash-again', '--', 'fix the crash under a new ticket']).status, 3, 'the fix is asked');
      fails(['remediate', 'scale-web', '--decision', dPre], /no longer in force/);
      const bk = ['--backup', backupFile, '--restore', 'pg_restore -d web web.dump'];
      for (const [k, extra] of [['rollback', bk], ['deploy', ['--refs', 'release:v1', ...bk]], ['scale', []], ['restart', []], ['other', bk], ['config', []], ['env', []], ['health-check', []], ['db-write', bk]]) fails(['act', '--break-glass', pid, '--kind', k, ...extra, '--', 'did it by hand'], /no break glass in force/);
      // after their no every break-glass act is refused, a read included (a read needs no break glass:
      // it goes on as an observation or note)
      fails(['act', '--break-glass', pid, '--kind', 'db-read', '--', 'counted the stuck rows'], /a read needs no break glass/);
      // a decision line written by hand under the declaration their no ended carries nothing out
      const handFix = handLine('decision', 'd', new Date().toISOString(), { class: 'incident-fix', what: 'fix the crash', refs: [pid, 'web-01-fix-crash'], reversible: true, rung: 1, ceiling: 3, authority: 'break-glass', break_glass: gShip });
      fails(['act', '--decision', handFix, '--', 'started the fix'], /no longer in force|records authority it doesn't have/);
      sup(['sensor', 'poll', '--name', 'errs']);
      const noRestart = new RegExp(`the owner said no on p-\\S+ \\(${qrn}, production-remediation: "no, do not restart web"\\)`);
      fails(['sensor', 'break-glass', pid, '--because', 'the crash fix, web left alone'], noRestart);
      // their yes to the same step, asked again, lifts nothing (A's F2): only a yes to break glass does
      const qrn2 = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', pid, '--owner-said', 'restart web if it is still crashing', '--question', 'Restart web after all?', '--recommendation', 'Yes', '--no-default', 'a remediation', '--new-because', 'still crashing']);
      owner(['answer', qrn2, '--choice', 'Yes']);
      assert.doesNotMatch(alert(), inForce);
      fails(['sensor', 'break-glass', pid, '--because', 'the crash fix, web left alone'], noRestart);
      // nor does a yes to another question on the chain (B's F1): the status page, nginx
      const qsp = ask(['--blocks', pid, '--question', 'Shall I post hourly updates on web to the status page?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qsp, '--choice', 'Yes']);
      const qng = ask(['--blocks', pid, '--question', 'Restart nginx on web-01?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qng, '--choice', 'Yes']);
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted nginx on web-01'], new RegExp(`no break glass in force on p-\\S+: the owner said no on p-\\S+ \\(${qrn}.*--lifts ${qrn}\\)`));
      fails(['sensor', 'break-glass', pid, '--because', 'the crash fix, web left alone', '--approved', qng], /isn't the owner's yes to breaking glass|the owner said no on/);
      // a yes is the owner's pick, never words: the recommendation typed word for word is a no
      const qbw = ask(['--class', 'break-glass', '--lifts', qrn, '--question', 'You kept web from a restart: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qbw).lifts, qrn);
      assert.deepEqual(get(qbw).choices, [{ label: 'Yes' }, { label: 'No' }]);
      assert.match(get(qbw).context, new RegExp(`Yes lifts your no \\(${qrn}: "no, do not restart web"\\)`));
      owner(['answer', qbw, 'Yes']);
      sup(['sensor', 'poll', '--name', 'errs']);
      fails(['sensor', 'break-glass', pid, '--because', 'the crash fix, web left alone', '--approved', qbw], /isn't the owner's yes to breaking glass|the owner said no on/);
      fails(['remediate', 'restart-web', '--approved', qrn2], /restart-web|isn't a yes|approves nothing now/);
      // a Yes on a question naming the no, but asked before it, lifts nothing; nor does one in another class
      const before = new Date(Date.parse(get(qbw).created_at ?? get(qbw).at) - 3600000).toISOString();
      // nor one whose Yes is no kit choice (picked from its recommendation), nor one marked no pick
      const yn = [{ label: 'Yes' }, { label: 'No' }];
      const handNos = [];
      for (const [at, cls, choices, byPick] of [[before, 'break-glass', yn, true], [new Date(Date.now() + 1).toISOString(), 'incident-fix', yn, true], [new Date(Date.now() + 2).toISOString(), 'break-glass', [], true], [new Date(Date.now() + 3).toISOString(), 'break-glass', yn, undefined]]) {
        const qh = handLine('question', 'q', at, { kind: 'owner-decision', class: cls, question: 'Break glass on the crash?', blocks: [pid], recommendation: 'Yes', choices, yes_by_pick: byPick, lifts: qbw, no_default: 'the owner decides', stake: 1, urgency: 3 });
        owner(['answer', qh, '--choice', 'Yes']);
        sup(['sensor', 'poll', '--name', 'errs']);
        // (on a kit Yes/No question, a Yes that is no kit choice is a no of its own: it names itself;
        // a question with no kit choices is read as it always was, a yes that lifts nothing)
        if (byPick && choices.length === 0) handNos.push(qh);
        fails(['sensor', 'break-glass', pid, '--because', 'the crash fix, web left alone'], new RegExp(`--lifts ${handNos.at(-1) ?? qbw}\\)`));
      }
      // their pick of Yes on the question naming each no, asked after it, lifts it
      const qb4 = ask(['--class', 'break-glass', '--lifts', qrn, '--question', 'Web stays as it is: may break glass go on for the fix?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'they answered in words']);
      owner(['answer', qb4, '--choice', 'Yes']);
      sup(['sensor', 'poll', '--name', 'errs']);
      fails(['sensor', 'break-glass', pid, '--because', 'the crash fix, web on its release', '--approved', qb4], new RegExp(`--lifts (${[qbw, ...handNos].join('|')})\\)`));
      const qb4w = ask(['--class', 'break-glass', '--lifts', qbw, '--question', 'You answered in words: may break glass go on for the fix?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qb4w, '--choice', 'Yes']);
      for (const x of handNos) owner(['answer', ask(['--class', 'break-glass', '--lifts', x, '--question', 'May break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', `lifting ${x}`]), '--choice', 'Yes']);
      sustain();
      sup(['sensor', 'poll', '--name', 'errs']);
      sup(['sensor', 'break-glass', pid, '--because', 'the crash fix, web on its release', '--approved', qb4w]);
      assert.match(alert(), inForce);
      sup(['act', '--break-glass', pid, '--kind', 'config', '--', 'raised the web pool to 20']);
      const dsc = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:scale-web', '--', 'scale web']).split('\n')[0];
      sup(['remediate', 'scale-web', '--decision', dsc]);
      // a third fix, on the owner's answer (its decision rests on their yes, not on break glass)
      const qThird = ask(['--class', 'incident-fix', '--blocks', pid, '--question', 'Fix the crash a third way too?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'a third way']);
      owner(['answer', qThird, '--choice', 'Yes']);
      const fx = sup(['decide', '--class', 'incident-fix', '--approved', qThird, '--refs', pid, 'web-05-fix-third', '--', 'fix the crash a third way']).split('\n')[0];
      // their no to releasing a fix that names only its ticket ends break glass, and correcting the
      // fix's decision never brings it back: only their yes to breaking glass does
      const qn = ask(['--class', 'release-production', '--ticket', 'web-05-fix-third', '--question', 'Release the third fix?', '--recommendation', 'Yes', '--no-default', 'the owner decides releases']);
      owner(['answer', qn, 'no, not that one']);
      // a Yes typed in words approves no decision either (it is a no of its own)
      const qTyped = ask(['--class', 'incident-fix', '--blocks', pid, '--question', 'Fix the crash a fourth way?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'a fourth way']);
      owner(['answer', qTyped, 'Yes']);
      fails(['decide', '--class', 'incident-fix', '--approved', qTyped, '--refs', pid, 'web-06-fix-fourth', '--', 'fix it a fourth way'], new RegExp(`${qTyped} is about an outage: only the owner's own pick of Yes is a yes`));
      assert.doesNotMatch(alert(), inForce);
      sup(['correct', fx, '--retro', '--reason', 'the wrong fix']);
      assert.doesNotMatch(alert(), inForce);
      fails(['act', '--break-glass', pid, '--kind', 'health-check', '--', 'paused the check again'], /no break glass in force/);
      owner(['answer', ask(['--class', 'break-glass', '--lifts', qTyped, '--question', 'You answered the fourth fix in words: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
      const qb7 = ask(['--class', 'break-glass', '--lifts', qn, '--question', 'The third fix waits: break glass again for the rest?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qb7, '--choice', 'Yes']);
      sustain();
      sup(['sensor', 'poll', '--name', 'errs']);
      sup(['sensor', 'break-glass', pid, '--because', 'the crash fix, the third fix held', '--approved', qb7]);
      assert.match(alert(), inForce);
    });

    await t.test('the report so far, as the outage runs', () => {
      const so = owner(['sensor', 'break-glass', '--report', pid]);
      assert.match(so, /is still open, under break glass/);
      assert.match(so, /health-check: paused the health check/);
      assert.match(so, /Correct any of them as usual/);
      assert.ok(fs.existsSync(path.join(old, 'docs/devteam/run/break-glass', `${pid}.md`)));
    });

    await t.test('closing the outage writes the owner a report of every call under it', () => {
      const pf = path.join(logDir, fs.readdirSync(logDir).find((x) => x.startsWith('supervisor-')));
      // its fix deployed (verifying): production is back, and break glass ends
      fs.appendFileSync(pf, `${JSON.stringify({ v: 1, op: 'set', type: 'problem', id: pid, at: new Date().toISOString(), by: 'supervisor', status: 'verifying' })}\n`);
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
      fails(['sensor', 'break-glass', pid, '--because', 'something else'], /is verifying: no outage/);
      fs.appendFileSync(pf, `${JSON.stringify({ v: 1, op: 'set', type: 'problem', id: pid, at: new Date().toISOString(), by: 'supervisor', status: 'resolved' })}\n`);
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
      fails(['sensor', 'break-glass', pid, '--because', 'something else'], /is resolved: no outage/);
      sup(['sensor', 'poll', '--name', 'errs']);
      // one for each declaration that ended with the outage open (its bound, the owner's no four times), and the close
      const reports = lines().filter((l) => l.type === 'observation' && l.kind === 'break-glass-report');
      assert.equal(reports.length, 6);
      const [first] = reports;
      const r = reports.at(-1);
      assert.ok(first.refs.includes(glass) && first.refs.includes(pid));
      assert.match(first.detail, /ran restart-web/);
      assert.match(fs.readFileSync(path.join(old, 'docs/devteam/run/break-glass', `${pid}.md`), 'utf8'), /health-check: paused the health check/);
      // past what the observation holds, the full list is in its file
      assert.match(first.detail, /every call is in docs\/devteam\/run\/break-glass\/p-\S+\.md/);
      assert.match(fs.readFileSync(path.join(old, 'docs/devteam/run/break-glass', `${pid}.md`), 'utf8'), new RegExp(`db-write: cleared the stuck job rows \\[backup ${backupFile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}; restore: pg_restore`));
      assert.match(first.detail, /Correct any of them as usual/);
      assert.equal(r.subject, pid);
      assert.match(r.detail, /web crashing in a loop \(p-\S+\) closed\. Break glass a-\S+ at .*the crash fix, the third fix held/);
      assert.ok(!r.refs.includes(glass), 'each declaration is reported once');
      sup(['sensor', 'break-glass']);
      assert.equal(lines().filter((l) => l.kind === 'break-glass-report').length, 6, 'once');
      // the hub's alert points the owner to it
      assert.match(alert(), new RegExp(`Break glass ended on ${pid}: read what the supervisor did without asking`));
      // resolved, and opened again on its error: the same outage, however long ago it began (nine
      // days here), and the owner's no on it holds
      backdate(pid, 9 * 86400000, (o) => o.op === 'new');
      const qz = sup(['ask', '--blocks', pid, '--question', 'The crash is fixed: shall the fleet keep watching web?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', qz, 'no, leave web to me']);
      const p2 = sup(['sensor', 'incident', 'F1', '--title', 'web crashing again']).split(':')[0];
      sustain();
      sup(['sensor', 'poll', '--name', 'errs']);
      fails(['sensor', 'break-glass', p2, '--because', 'web crashes again'], new RegExp(`the owner said no on ${p2} \\(${qz}, no class: "no, leave web to me"`));
      // (resolved: no outage stays open past this, so later questions are asked as on main)
      fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', type: 'problem', id: p2, at: new Date().toISOString(), by: 'supervisor', status: 'resolved' })}\n`);
    });

    await t.test('a sensor down is an outage too; an owner correction drops break glass until they raise it', () => {
      // a sensor that never once saw production up (a wrong URL, a service not deployed yet) shows no outage
      const never = sensorLine('down', 'beta', undefined, true);
      fails(['sensor', 'break-glass', 'sensor:beta', '--because', 'beta is down: restart it'], /was never seen up before .*Fix the sensor, or ask/);
      // nor does a declaration line on it, already in the log
      handLine('act', 'a', new Date().toISOString(), { class: 'break-glass', what: 'broke glass', refs: [never], because: 'beta is down', until: new Date(Date.now() + 3600000).toISOString(), rung: 3, reversible: true });
      fails(['act', '--break-glass', 'sensor:beta', '--kind', 'restart', '--', 'restarted'], /no break glass in force/);
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', never, 'remediation:restart-web', '--', 'restart web']).status, 3, 'without an outage, ask first');
      sensorLine('up', 'beta');
      // pointed at another URL: what the old one saw up says nothing of the new one
      const webState = path.join(old, 'docs/devteam/run/sensors/web/state.json');
      // with no URL on record (a sensor polled before the kit kept one) its history starts again too
      write(webState, JSON.stringify({ state: 'ok', fails: 0, last_at: new Date().toISOString() }));
      sup(['sensor', 'poll', '--name', 'web']);
      assert.ok(JSON.parse(fs.readFileSync(webState, 'utf8')).url_since, 'the first poll on this kit starts its history again');
      write(webState, JSON.stringify({ state: 'ok', fails: 0, last_at: new Date().toISOString(), url_sha: '0000000000000000' }));
      sup(['sensor', 'poll', '--name', 'web']);
      const urlSince = JSON.parse(fs.readFileSync(webState, 'utf8')).url_since;
      assert.ok(urlSince, 'the poll saw the URL change');
      const moved = sensorLine('down', 'web');
      write(webState, JSON.stringify({ ...JSON.parse(fs.readFileSync(webState, 'utf8')), url_since: urlSince }));
      fails(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down at its new URL'], /was never seen up before .*Fix the sensor, or ask/);
      assert.ok(moved);
      pollState('web');
      sensorLine('up', 'web');
      const down = sensorLine('down', 'web');
      const g2 = sup(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down: restart it']).split(':')[0];
      assert.deepEqual(get(g2).refs, [down]);
      const hand = sup(['act', '--break-glass', 'sensor:web', '--kind', 'env', '--', 'set WEB_CONCURRENCY=2']).split(':')[0];
      // decided before the owner's correction: it never runs after it, whatever is declared since
      const before = sup(['decide', '--class', 'production-remediation', '--refs', down, 'remediation:restart-web', '--', 'restart web']).split('\n')[0];
      // a fix or a release under break glass is for an incident's own fix, not a sensor down
      fails(['decide', '--class', 'release-production', '--refs', 'web-01-fix-crash', down, '--', 'release it'], /is a sensor down, not an incident/);
      owner(['correct', hand, '--reason', 'never change env vars without telling me']);
      assert.equal(trustRow().rung, 1);
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/, 'the declaration lapsed with it');
      fails(['act', '--break-glass', 'sensor:web', '--kind', 'restart', '--', 'restarted'], /no break glass in force/);
      assert.equal(run(['sensor', 'break-glass', 'sensor:web', '--because', 'web is still down']).status, 3, 'the next declaration asks the owner');
      const q = sup(['ask', '--class', 'break-glass', '--blocks', down, '--question', 'Web is down. Break glass and fix it?', '--recommendation', 'Yes', '--no-default', 'only the owner raises it again', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', q, '--choice', 'Yes', '--autonomy', '3']);
      sup(['sensor', 'break-glass', 'sensor:web', '--because', 'web is still down, after the owner raised it again']);
      fails(['remediate', 'restart-web', '--decision', before], /no longer in force .*declared again since.*is in force now: decide again under it/);
      // many calls: the report keeps every one, in its file past what the observation holds
      for (let i = 0; i < 14; i++) sup(['act', '--break-glass', 'sensor:web', '--kind', 'config', '--', `step ${i}: raised the pool size on the web workers and turned the request queue timeout down to thirty seconds, and noted the old values to put back once it is up`]);
      sensorLine('up', 'web');
      sup(['sensor', 'break-glass']);
      const r = lines().filter((l) => l.kind === 'break-glass-report' && l.subject === down);
      assert.equal(r.length, 1, 'the sensor came up: its report');
      assert.match(r[0].detail, /env: set WEB_CONCURRENCY=2/);
      assert.match(r[0].detail, /…and \d+ more calls: every call is in docs\/devteam\/run\/break-glass\/o-\S+\.md \(sensor break-glass --report o-\S+\)\. Correct any of them as usual \(correct <id>\); a correction drops break glass to rung 1\.$/);
      const file = fs.readFileSync(path.join(old, 'docs/devteam/run/break-glass', `${down}.md`), 'utf8');
      for (let i = 0; i < 14; i++) assert.match(file, new RegExp(`step ${i}: raised`));
    });

    await t.test('a check that passes closes a down the log holds, one written by hand too', () => {
      sup(['sensor', 'poll', '--name', 'live']);
      const hand = sensorLine('down', 'live');
      sup(['sensor', 'break-glass', 'sensor:live', '--because', 'live reads down']);
      sup(['sensor', 'poll', '--name', 'live']);
      const up = lines().filter((l) => l.type === 'observation' && l.kind === 'up' && l.subject === 'sensor:live');
      assert.equal(up.length, 1, 'the poll wrote it up');
      assert.deepEqual(up[0].refs, [hand]);
      fails(['act', '--break-glass', 'sensor:live', '--kind', 'restart', '--', 'restarted live'], /sensor:live is not down/);
    });

    await t.test('the owner\'s no to break glass, or their lowering it, ends it at once', () => {
      const ask = (args) => sup(['ask', ...args, '--stake', '1', '--urgency', '3']).split('\n')[0];
      const down = sensorLine('down', 'jobs');
      // at rung 3 breaking glass is the supervisor's own call, asked only in the owner's own words
      assert.match(run(['ask', '--class', 'break-glass', '--blocks', down, '--question', 'Jobs is down. Break glass and fix it?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).err, /break-glass is on rung 3 .*so this is yours to decide/);
      const q = ask(['--class', 'break-glass', '--blocks', down, '--owner-said', 'ask me before you break glass on jobs', '--question', 'Jobs is down. Break glass and fix it?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', q, 'no, do not break glass, wait for me']);
      fails(['sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is down'], /the owner said no on o-\S+ \(q-\S+, break-glass: "no, do not break glass/);
      fails(['sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is down', '--approved', q], /the owner said no on|isn't the owner's yes/);
      const q2 = ask(['--class', 'break-glass', '--lifts', q, '--question', 'Jobs is still down an hour on: break glass now?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'an hour on, still down']);
      owner(['answer', q2, '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is down: restart the workers']);
      // the owner's no to a remediation naming no outage, given before this one began (two days ago, held
      // 50 hours): remediate holds it for its valid_minutes, and so does the hand path, all but a read
      const qr = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-jobs', '--question', 'Restart the job workers?', '--recommendation', 'Yes', '--no-default', 'a remediation']);
      owner(['answer', qr, 'no, not now']);
      backdate(qr, 40 * 3600000);
      fails(['act', '--break-glass', 'sensor:jobs', '--kind', 'restart', '--', 'restarted the job workers'], new RegExp(`the owner said no to restart-jobs \\(${qr}: "no, not now"\\): it stays held for 3000 min.*Under break glass no hand act goes on while it stands`));
      const qr2 = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-jobs', '--owner-said', 'restart the workers if you need to', '--question', 'Restart the job workers after all?', '--recommendation', 'Yes', '--no-default', 'a remediation']);
      owner(['answer', qr2, '--choice', 'Yes']);
      sup(['act', '--break-glass', 'sensor:jobs', '--kind', 'restart', '--', 'restarted the job workers']);
      // the owner lowers the class: break glass ends there, not 6 hours on
      const q3 = ask(['--class', 'break-glass', '--owner-said', 'should break glass ask me first', '--question', 'Should break glass go on without asking you first?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', q3, 'no, ask me first', '--autonomy', '1']);
      assert.equal(trustRow().rung, 1);
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
      fails(['act', '--break-glass', 'sensor:jobs', '--kind', 'restart', '--', 'restarted again'], /no break glass in force/);
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', down, 'remediation:restart-web', '--', 'restart']).status, 3);
      const q4 = ask(['--class', 'break-glass', '--lifts', q3, '--question', 'Raise break glass back to acting on its own in an outage?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', q4, '--choice', 'Yes', '--autonomy', '3']);
      sensorLine('up', 'jobs');
      // a down the sensor no longer reads (last polled long ago) is no evidence: poll it first
      const down2 = sensorLine('down', 'jobs', new Date(Date.now() - 3 * 86400000).toISOString());
      fails(['sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is down again'], /jobs was last polled \S+, longer ago than it is due.*Poll it first/);
      pollState('jobs');
      sup(['sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is down again']);
      sup(['act', '--break-glass', 'sensor:jobs', '--kind', 'config', '--', 'raised the job timeout']);
      // and it is read again on every call under it, not only at the declaration
      pollState('jobs', new Date(Date.now() - 3600000).toISOString());
      fails(['act', '--break-glass', 'sensor:jobs', '--kind', 'config', '--', 'raised it again'], /jobs was last polled \S+, longer ago than it is due.*Poll it first/);
      pollState('jobs');
      sup(['act', '--break-glass', 'sensor:jobs', '--kind', 'config', '--', 'raised it again']);
      // a remediation they said no to on a down stays theirs after their yes to break glass, with no
      // time limit (restart-web's hold is 60 minutes; two hours on it is still theirs)
      const qrr = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', down2, '--question', 'Restart web for the jobs?', '--recommendation', 'Yes', '--no-default', 'a remediation']);
      owner(['answer', qrr, 'no, leave web']);
      fails(['act', '--break-glass', 'sensor:jobs', '--kind', 'config', '--', 'raised it a fourth time'], /no break glass in force/);
      const qbj = ask(['--class', 'break-glass', '--lifts', qrr, '--question', 'Web stays: break glass again for the jobs?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'they kept web']);
      owner(['answer', qbj, '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is down, web left alone', '--approved', qbj]);
      // the no it named is lifted: hand work goes on
      sup(['act', '--break-glass', 'sensor:jobs', '--kind', 'restart', '--', 'restarted web by hand']);
      // a question of no class that blocks the down: the owner's no to it ends break glass too
      const qc = ask(['--blocks', down2, '--question', 'Raise the job timeout a third time?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qc, 'no, leave it']);
      fails(['act', '--break-glass', 'sensor:jobs', '--kind', 'config', '--', 'raised it a third time'], /no break glass in force/);
      fails(['sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is still down after the timeout'], new RegExp(`the owner said no on o-\\S+ \\(${qc}, no class: "no, leave it"`));
      // their no lasts as long as the outage, past a week: eight days on, the down still open and
      // polled, a fresh reason declares nothing over it
      const weekOn = new Date(Date.now() + 8 * 86400000).toISOString();
      pollState('jobs', weekOn);
      const late = spawnSync(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs is still down a week on'], { cwd: old, encoding: 'utf8', env: { ...F.env(SUP), NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const now = Date.now; Date.now = () => now() + 8 * 86400000;')}` } });
      assert.notEqual(late.status, 0, late.stdout);
      assert.match(late.stderr, new RegExp(`the owner said no on o-\\S+ \\(${qc}, no class: "no, leave it"`));
      // and across a flap: up a minute, down again, eight days on, it is the same outage, and their no holds
      const obsAt = (kind, at) => fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'observation', id: `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`, at, by: 'supervisor', source: 'jobs', subject: 'sensor:jobs', detector: 'sensor', kind, detail: `jobs is ${kind}`, severity: kind === 'down' ? 4 : 0, valence: kind === 'down' ? -2 : 1, source_key: `sensor:jobs:${kind}:${at}` })}\n`);
      const t8 = Date.now() + 8 * 86400000;
      obsAt('up', new Date(t8 - 2 * 60000).toISOString());
      obsAt('down', new Date(t8 - 60000).toISOString());
      const flap = spawnSync(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'sensor', 'break-glass', 'sensor:jobs', '--because', 'jobs went down again a week on'], { cwd: old, encoding: 'utf8', env: { ...F.env(SUP), NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const now = Date.now; Date.now = () => now() + 8 * 86400000;')}` } });
      assert.notEqual(flap.status, 0, flap.stdout);
      assert.match(flap.stderr, new RegExp(`the owner said no on o-\\S+ \\(${qc}, no class: "no, leave it"`));
      obsAt('up', new Date(t8 + 60000).toISOString());
      pollState('jobs');
      sensorLine('up', 'jobs');
    });

    let apiYes;
    await t.test('a day of declarations on one outage: the next is the owner\'s answer, and their no holds over the outage', () => {
      // down since a day and more
      const down = sensorLine('down', 'api');
      backdate(down, 31 * 3600000);
      // a declaration line anyone but the supervisor wrote declares nothing
      const nowAt = new Date().toISOString();
      const forged = `a-${nowAt.slice(0, 10).replace(/-/g, '')}-${nowAt.slice(11, 23).replace(/[:.]/g, '')}-web-03-thing`;
      fs.appendFileSync(path.join(logDir, 'web-03-thing.jsonl'), `${JSON.stringify({ v: 1, op: 'new', type: 'act', id: forged, at: nowAt, by: 'web-03-thing', class: 'break-glass', what: 'broke glass', refs: [down], because: 'api down', until: new Date(Date.now() + 3600000).toISOString(), reversible: true })}\n`);
      
      fails(['act', '--break-glass', 'sensor:api', '--kind', 'restart', '--', 'restarted api'], /no break glass in force on/);
      for (let i = 0; i < 4; i++) {
        const at = new Date(Date.now() - (30 - i) * 3600000).toISOString();
        const id = `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
        fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'act', id, at, by: 'supervisor', class: 'break-glass', what: `broke glass ${i}`, refs: [down], because: `api down, take ${i}`, until: new Date(Date.parse(at) + 6 * 3600000).toISOString(), rung: 3, reversible: true })}\n`);
      }
      // backdated a day, api was down when every earlier no of the owner's was given: each holds it
      // (an outage open, any no is a no on every open chain) until the owner lifts it
      for (let i = 0; ; i++) {
        assert.ok(i < 30, 'the nos end');
        const m = /--lifts (q-\S+)\)/.exec(run(['sensor', 'break-glass', 'sensor:api', '--because', 'api is still down']).err ?? '');
        if (!m) break;
        owner(['answer', sup(['ask', '--class', 'break-glass', '--lifts', m[1], '--question', `Api was down then too, and you said no (${i + 1} of them): may break glass go on?`, '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0], '--choice', 'Yes']);
      }
      const r = run(['sensor', 'break-glass', 'sensor:api', '--because', 'api is still down']);
      assert.equal(r.status, 3, r.err);
      assert.match(r.err, /declared 4 times on o-\S+ .*the next is the owner's answer/);
      // a fifth written by hand, with no yes, declares nothing
      const fifth = handLine('act', 'a', new Date().toISOString(), { class: 'break-glass', what: 'broke glass', refs: [down], because: 'api down, a fifth by hand', until: new Date(Date.now() + 3600000).toISOString(), rung: 3, reversible: true });
      fails(['act', '--break-glass', 'sensor:api', '--kind', 'restart', '--', 'restarted api'], /no break glass in force/);
      assert.match(`${run(['log-check'], {}).out}`, new RegExp(`${fifth} declares break glass .*past 4 declarations in its outage without the owner's yes`));
      const q = sup(['ask', '--class', 'break-glass', '--blocks', down, '--question', 'Api keeps going down: break glass for another day?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', q, 'no']);
      // the sensor coming up and going down again is the same outage: for the count, and for the owner's no
      sensorLine('up', 'api');
      const down2 = sensorLine('down', 'api');
      fails(['sensor', 'break-glass', 'sensor:api', '--because', 'api went down again'], /the owner said no on o-\S+ \(q-\S+, break-glass: "no"\)/);
      const q2 = sup(['ask', '--class', 'break-glass', '--lifts', q, '--question', 'Api is down again an hour on: break glass for another day now?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'down again', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', q2, '--choice', 'Yes']);
      apiYes = q2;
      const r2 = run(['sensor', 'break-glass', 'sensor:api', '--because', 'api went down again']);
      assert.equal(r2.status, 3, r2.err);
      assert.match(r2.err, /declared 5 times on o-\S+/);
      // their no approves nothing, even with a yes since
      fails(['sensor', 'break-glass', 'sensor:api', '--because', 'api went down again', '--approved', q], /isn't the owner's yes to breaking glass \(break-glass, answered: "no"\): a no approves nothing/);
      const g5 = sup(['sensor', 'break-glass', 'sensor:api', '--because', 'api went down again', '--approved', q2]).split(':')[0];
      // a flap within its bound continues it: the same bound, not counted again, no answer needed
      sensorLine('up', 'api');
      sensorLine('down', 'api');
      const g6 = sup(['sensor', 'break-glass', 'sensor:api', '--because', 'api went down again']).split(':')[0];
      assert.equal(get(g6).continues, g5);
      assert.equal(get(g6).until, get(g5).until);
      sup(['act', '--break-glass', 'sensor:api', '--kind', 'restart', '--', 'restarted api']);
      // the owner's no to a remediation about no outage in particular ends break glass, over the flaps too
      const qs = sup(['ask', '--class', 'production-remediation', '--blocks', 'remediation:scale-web', '--question', 'Scale web up for the api?', '--recommendation', 'Yes', '--no-default', 'a remediation', '--new-because', 'api keeps flapping', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', qs, "no, don't scale"]);
      fails(['act', '--break-glass', 'sensor:api', '--kind', 'restart', '--', 'restarted api again'], /no break glass in force/);
      sensorLine('up', 'api');
      const down4 = sensorLine('down', 'api');
      fails(['sensor', 'break-glass', 'sensor:api', '--because', 'api went down again'], /the owner said no on o-\S+ \(q-\S+, production-remediation: "no, don't scale"\)/);
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', down4, 'remediation:scale-web', '--', 'scale web']).status, 3, 'it asks');
      fails(['act', '--break-glass', 'sensor:api', '--kind', 'scale', '--', 'scaled web by hand'], /no break glass in force/);
      // the owner lowers break glass's ceiling: nothing is in force from then, and every declaration
      // made before it is checked at the rung it had then, so none is named
      const sfc = path.join(old, 'docs/devteam/project/settings.md');
      const keep = fs.readFileSync(sfc, 'utf8');
      const mc = keep.match(/```json devteam\s*\n([\s\S]*?)\n```/);
      const jc = JSON.parse(mc[1]);
      jc.autonomy_ceilings = { ...(jc.autonomy_ceilings ?? {}), 'break-glass': 2 };
      fs.writeFileSync(sfc, keep.replace(mc[1], () => JSON.stringify(jc, null, 2)));
      g(['commit', '-qam', 'break glass asks with a default'], old);
      g(['push', '-q', 'origin', 'main'], old);
      try {
        fails(['act', '--break-glass', 'sensor:api', '--kind', 'restart', '--', 'restarted api'], /no break glass in force/);
        assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
        const lc = run(['log-check'], {});
        assert.match(lc.out, new RegExp(`${fifth} declares`), 'it ran');
        assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${g5}|${g6}`));
      } finally {
        fs.writeFileSync(sfc, keep);
        g(['commit', '-qam', 'break glass back to its ceiling'], old);
        g(['push', '-q', 'origin', 'main'], old);
      }
      sensorLine('up', 'api');
      // a week on, log-check reads each declaration's answers as of its own time: both still check out
      const later = spawnSync(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'log-check'], { cwd: old, encoding: 'utf8', env: { ...F.env({}), NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const now = Date.now; Date.now = () => now() + 8 * 86400000;')}` } });
      assert.match(later.stdout, new RegExp(`${fifth} declares`), 'it ran');
      assert.doesNotMatch(`${later.stdout}\n${later.stderr}`, new RegExp(`${g5}|${g6}`));
    });

    await t.test('a declaration line is checked against the log, never taken on its word', () => {
      // the owner's no to breaking glass itself, naming no outage: it ends break glass on every chain,
      // and nothing is declared until their yes to breaking glass
      const qg = sup(['ask', '--class', 'break-glass', '--owner-said', 'ask me before you break glass tonight', '--question', 'Break glass on outages tonight without asking you?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0];
      const drail = sensorLine('down', 'rail');
      sup(['sensor', 'break-glass', 'sensor:rail', '--because', 'rail is down']);
      assert.match(alert(), /Break glass: the supervisor is fixing/);
      owner(['answer', qg, 'no']);
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
      fails(['act', '--break-glass', 'sensor:rail', '--kind', 'config', '--', 'raised it again'], /no break glass in force/);
      fails(['sensor', 'break-glass', 'sensor:rail', '--because', 'rail is still down'], new RegExp(`the owner said no on ${drail} \\(${qg}, break-glass: "no"\\).*\\(ask --class break-glass --lifts ${qg}\\)`));
      // and their yes to breaking glass on one outage doesn't lift their no naming none
      const qgw = sup(['ask', '--class', 'break-glass', '--blocks', drail, '--question', 'Rail is down: break glass on it anyway?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3', '--new-because', 'rail is still down']).split('\n')[0];
      owner(['answer', qgw, '--choice', 'Yes']);
      fails(['sensor', 'break-glass', 'sensor:rail', '--because', 'rail is still down, on their yes for rail', '--approved', qgw], /the owner (had )?said no/);
      const qg2 = sup(['ask', '--class', 'break-glass', '--lifts', qg, '--question', 'Break glass on outages on your own again?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', qg2, '--choice', 'Yes']);
      sensorLine('up', 'rail');
      const down = sensorLine('down', 'cdn');
      const decl = (fields) => { let at = new Date().toISOString(); while (at <= lastAt) at = new Date().toISOString(); lastAt = at; return handLine('act', 'a', at, { class: 'break-glass', what: 'broke glass', refs: [down], reversible: true, rung: 3, ...fields }); };
      const check = () => { const r = run(['log-check'], {}); return `${r.out}\n${r.err}`; };
      // one with a bound past six hours
      const far = decl({ because: 'cdn is down', until: '2099-01-01T00:00:00.000Z' });
      fails(['act', '--break-glass', 'sensor:cdn', '--kind', 'config', '--', 'x'], /no break glass in force/);
      assert.match(check(), new RegExp(`${far} declares break glass on ${down} and doesn't check out, so it declares nothing: its bound \\(2099`));
      // one dated before its outage began, one repeating a reason, one on no yes, one continuing nothing
      const early = handLine('act', 'a', new Date(Date.parse(get(down).at) - 60000).toISOString(), { class: 'break-glass', what: 'broke glass', refs: [down], because: 'cdn down before it went down', until: new Date(Date.now() + 3600000).toISOString(), rung: 3, reversible: true });
      const again = decl({ because: 'cdn is down', until: new Date(Date.now() + 3600000).toISOString() });
      const nod = decl({ because: 'cdn down, approved by nothing', approved_by: 'q-20990101-000000000-supervisor', until: new Date(Date.now() + 3600000).toISOString() });
      const orphan = decl({ because: 'cdn flapped', continues: 'a-20990101-000000000-supervisor', until: new Date(Date.now() + 3600000).toISOString() });
      fails(['act', '--break-glass', 'sensor:cdn', '--kind', 'config', '--', 'x'], /no break glass in force/);
      const named = check();
      assert.match(named, new RegExp(`${early} declares break glass .*it was made before ${down} began`));
      assert.match(named, new RegExp(`${again} declares break glass .*its reason was given already`));
      assert.match(named, new RegExp(`${nod} declares break glass .*q-20990101-000000000-supervisor isn't the owner's yes`));
      assert.match(named, new RegExp(`${orphan} declares break glass .*it continues a-20990101-000000000-supervisor, which is no counted declaration`));
      // one written over the owner's no
      const q = sup(['ask', '--blocks', down, '--question', 'Cdn is down: shall the fleet touch it?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', q, 'no, wait for me']);
      const over = decl({ because: 'cdn is down, declared anyway', until: new Date(Date.now() + 3600000).toISOString() });
      fails(['act', '--break-glass', 'sensor:cdn', '--kind', 'config', '--', 'x'], /no break glass in force/);
      assert.match(check(), new RegExp(`${over} declares break glass .*the owner had said no \\(${q}, no class\\)`));
      // one dated at the very millisecond of their no: a tie goes to the no
      const noAt = lines().find((l) => l.id === q && l.op === 'set' && typeof l.answer === 'string').at;
      const tie = handLine('act', 'a', noAt, { class: 'break-glass', what: 'broke glass', refs: [down], because: 'cdn is down, as they answered', until: new Date(Date.now() + 3600000).toISOString(), rung: 3, reversible: true });
      fails(['act', '--break-glass', 'sensor:cdn', '--kind', 'config', '--', 'x'], /no break glass in force/);
      assert.match(check(), new RegExp(`${tie} declares break glass .*the owner had said no \\(${q}, no class\\)`));
      // each no is lifted where it was given: their yes to breaking glass naming no outage never lifts
      // their no about this one; their yes to breaking glass on it does
      const qgy = sup(['ask', '--class', 'break-glass', '--owner-said', 'break glass whenever you need to', '--question', 'Break glass on any outage without asking you?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', qgy, '--choice', 'Yes']);
      fails(['sensor', 'break-glass', 'sensor:cdn', '--because', 'cdn is down, on the general yes', '--approved', qgy], /the owner (had )?said no/);
      const qcy = sup(['ask', '--class', 'break-glass', '--lifts', q, '--question', 'Cdn is still down: break glass on it?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3', '--new-because', 'still down']).split('\n')[0];
      owner(['answer', qcy, '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:cdn', '--because', 'cdn is down, on their yes for it', '--approved', qcy]);
      sensorLine('up', 'cdn');
    });

    await t.test('a sensor renamed at its URL, or renamed and moved while the owner\'s no stands, keeps the chain and the no; a no while break glass is on holds every open chain', () => {
      const ask = (args) => sup(['ask', ...args, '--stake', '1', '--urgency', '3']).split('\n')[0];
      const sha = (u) => crypto.createHash('sha256').update(u).digest('hex').slice(0, 16);
      const shopUrl = { url_sha: sha('http://127.0.0.1:9/shop') };
      // with break glass in force nowhere, the declarations still within their bounds keep the scope
      // open (a flap's gap): a question about an incident it never touched is a plain Yes or No
      assert.doesNotMatch(alert(), /Break glass: the supervisor is fixing/);
      fails(['ask', '--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls?', '--recommendation', 'fix them', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3'], /while an outage is open every question is a plain Yes or No/);
      // a remediation asked about no outage before break glass, answered no while the chain runs
      const qpre = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-quick', '--question', 'Restart the quick service tonight?', '--recommendation', 'Yes', '--no-default', 'a remediation']);
      const d1 = sensorLine('down', 'shop', undefined, false, shopUrl);
      // an outage is open: every question is a plain Yes or No, whatever its kind or what it names
      // (review 22: P2, P3), and the owner's no to one naming nothing holds the chain
      fails(['ask', '--question', 'Which font for the landing page?', '--recommendation', 'Inter', '--no-default', 'x', '--stake', '1', '--urgency', '3'], /while an outage is open every question is a plain Yes or No/);
      fails(['ask', '--blocks', d1, '--question', 'What now?', '--recommendation', 'Yes', '--choices', '[{"label":"Keep it down until morning"},{"label":"Yes"}]', '--no-default', 'x', '--stake', '1', '--urgency', '3'], /the kit writes its choices/);
      const qp3 = ask(['--question', 'May I restart the cdn edge?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qp3).in_scope, true);
      assert.match(get(qp3).context, /An outage is open: any no of yours stops break glass on every open outage until you lift it\./);
      owner(['answer', qp3, 'No. Do not touch anything tonight.']);
      fails(['sensor', 'break-glass', 'sensor:shop', '--because', 'shop is down'], new RegExp(`--lifts ${qp3}\\)`));
      owner(['answer', ask(['--class', 'break-glass', '--lifts', qp3, '--question', 'You kept the cdn edge as it is: may break glass go on for shop?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:shop', '--because', 'shop is down']);
      assert.match(alert(), /Break glass: the supervisor is fixing/);
      owner(['answer', qpre, 'no, leave it']);
      fails(['act', '--break-glass', 'sensor:shop', '--kind', 'config', '--', 'raised the shop pool'], new RegExp(`\\(${qpre}, production-remediation: "no, leave it"\\).*--lifts ${qpre}`));
      const q = ask(['--blocks', d1, '--question', 'Shop is down: may the fleet touch it?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', q, 'no, hands off, I am on it']);
      const noQ = new RegExp(`\\(${q}, no class: "no, hands off, I am on it"\\).*--lifts ${q}`);
      // up for a moment, renamed shop2 at the same URL, down again: the same chain (B's F2)
      sensorLine('up', 'shop', undefined, false, shopUrl);
      sensorLine('up', 'shop2', undefined, false, shopUrl);
      sensorLine('down', 'shop2', undefined, false, shopUrl);
      fails(['sensor', 'break-glass', 'sensor:shop2', '--because', 'shop2 is down'], noQ);
      fails(['act', '--break-glass', 'sensor:shop2', '--kind', 'restart', '--', 'restarted shop'], /no break glass in force/);
      // renamed and moved while their no stands (shop and shop2 gone from the settings): a sensor
      // first seen after it carries it
      sensorLine('up', 'shop2', undefined, false, shopUrl);
      const sfs = path.join(old, 'docs/devteam/project/settings.md');
      const txs = fs.readFileSync(sfs, 'utf8');
      const ms = txs.match(/```json devteam\s*\n([\s\S]*?)\n```/);
      const js = JSON.parse(ms[1]);
      delete js.sensors.shop;
      delete js.sensors.shop2;
      fs.writeFileSync(sfs, txs.replace(ms[1], () => JSON.stringify(js, null, 2)));
      g(['commit', '-qam', 'shop is shop3 now'], old);
      g(['push', '-q', 'origin', 'main'], old);
      sensorLine('down', 'shop3', undefined, false, { url_sha: sha('http://127.0.0.1:9/shop3') });
      fails(['sensor', 'break-glass', 'sensor:shop3', '--because', 'shop3 is down'], noQ);
      // their pick of Yes on the question naming the no lifts it, on every name
      const ql = ask(['--class', 'break-glass', '--lifts', q, '--question', 'Shop is still down: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', ql, '--choice', 'Yes']);
      // every no standing on the old chain carries, their no to the remediation naming no outage too (review 23, F4)
      fails(['sensor', 'break-glass', 'sensor:shop3', '--because', 'shop3 is down', '--approved', ql], new RegExp(`\\(${qpre}, production-remediation: "no, leave it"\\).*--lifts ${qpre}\\)`));
      owner(['answer', ask(['--class', 'break-glass', '--lifts', qpre, '--question', 'You kept the quick service as it is: may break glass go on for shop?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:shop3', '--because', 'shop3 is down', '--approved', ql]);
      // a sensor seen before their no, at another URL, is another chain: untouched by it
      sensorLine('down', 'kiosk', undefined, false, { url_sha: sha('http://127.0.0.1:9/kiosk') });
      sup(['sensor', 'break-glass', 'sensor:kiosk', '--because', 'kiosk is down']);
      assert.match(alert(), /Break glass: the supervisor is fixing/);
      // a question asked while break glass is in force is a plain Yes or No, whatever it names, and
      // the owner's no to it holds every chain open then
      fails(['ask', '--question', 'Which font for the landing page?', '--recommendation', 'Inter', '--no-default', 'x', '--stake', '1', '--urgency', '3'], /while an outage is open every question is a plain Yes or No/);
      const qu = ask(['--question', 'Keep the fleet on the landing page tonight?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qu).in_scope, true);
      assert.deepEqual(get(qu).choices, [{ label: 'Yes' }, { label: 'No' }]);
      owner(['answer', qu, 'not tonight']);
      for (const n of ['shop3', 'kiosk']) fails(['act', '--break-glass', `sensor:${n}`, '--kind', 'restart', '--', `restarted ${n}`], new RegExp(`no break glass in force on \\S+: the owner said no on o-\\S+ \\(${qu}, no class: "not tonight"\\).*--lifts ${qu}`));
      const qul = ask(['--class', 'break-glass', '--lifts', qu, '--question', 'You kept the fleet off the landing page: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.deepEqual(get(qul).blocks, [], 'it names no outage, as the no did');
      owner(['answer', qul, '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:kiosk', '--because', 'kiosk is still down', '--approved', qul]);
      // a proposal asked while break glass is in force is a plain Yes or No too, and its no holds (P4)
      const qp4 = ask(['--kind', 'proposal', '--reasons', 'owner-only', '--question', 'May I restart the kiosk now?', '--recommendation', 'Yes']);
      assert.deepEqual(get(qp4).choices, [{ label: 'Yes' }, { label: 'No' }]);
      assert.match(get(qp4).context, /Yes takes the proposal; No leaves it\./);
      owner(['answer', qp4, 'No, leave the kiosk alone']);
      fails(['act', '--break-glass', 'sensor:kiosk', '--kind', 'restart', '--', 'restarted the kiosk'], new RegExp(`--lifts ${qp4}\\)`));
      for (const n of ['shop3', 'kiosk']) sensorLine('up', n);
    });

    await t.test('review 23: no kind escapes an open outage, defaults and remediation yeses fall to a no, a sibling sensor shares the chain', () => {
      const ask = (args) => sup(['ask', ...args, '--stake', '1', '--urgency', '3']).split('\n')[0];
      const poll = (n) => sup(['sensor', 'poll', '--name', n]);
      // a question's wait, run: asked, and its deadline, twenty minutes earlier
      const waited = (id) => { for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(logDir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (!l.includes(`"id":"${id}"`)) return l; const o = JSON.parse(l); const back = (x) => new Date(Date.parse(x) - 20 * 60000).toISOString(); return JSON.stringify({ ...o, at: back(o.at), ...(o.deadline ? { deadline: back(o.deadline) } : {}) }); }).join('\n')); } };
      // the owner lets old-API fixes default (incident-fix, sev:low, to rung 2)
      const qrung = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Keep fixing the old API calls?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'more calls found']);
      owner(['answer', qrung, '--choice', 'Yes', '--autonomy', '2']);
      // real polls: flip up, then down twice
      fs.rmSync(flipFile, { force: true });
      poll('flip'); poll('flip2');
      fs.writeFileSync(flipFile, 'down');
      poll('flip'); poll('flip');
      const fd = lines().filter((l) => l.type === 'observation' && l.kind === 'down' && l.source === 'flip').pop().id;
      // F1: a break-glass question is never a proposal, and every kind is a plain Yes or No
      fails(['ask', '--kind', 'proposal', '--class', 'break-glass', '--blocks', fd, '--question', 'Web is down. I propose to stay out of production and leave web to you.', '--recommendation', 'Agreed, stay out', '--stake', '1', '--urgency', '3'], /a break-glass question is the owner's plain Yes or No \(an owner-decision\), never a proposal/);
      fails(['ask', '--kind', 'proposal', '--reasons', 'owner-only', '--question', 'I propose to stay out of production.', '--recommendation', 'Agreed, stay out', '--stake', '1', '--urgency', '3'], /plain Yes or No: --recommendation Yes or No/);
      // F2: one asked before the declaration, with options of its own, is refused too
      fails(['ask', '--blocks', fd, '--question', 'Flip is down; the host reports an incident. What should I do?', '--recommendation', 'Do nothing until the host recovers', '--options', 'Do nothing until the host recovers', 'Restart flip now', '--stake', '1', '--urgency', '3'], /the kit writes its choices/);
      // an owner action or a factual question has neutral choices: its neutral pick holds nothing
      fails(['ask', '--kind', 'owner-action', '--question', 'Please restart the database from the provider console', '--recommendation', 'Yes', '--no-default', 'the owner does it', '--stake', '1', '--urgency', '3'], /carries no --recommendation/);
      const qa = ask(['--kind', 'owner-action', '--question', 'Please restart the database from the provider console', '--no-default', 'the owner does it']);
      assert.deepEqual(get(qa).choices, [{ label: 'Done' }, { label: 'Not done' }]);
      assert.equal(get(qa).yes_by_pick, undefined);
      owner(['answer', qa, 'restarted it', '--choice', 'Done']);
      const qfact = ask(['--kind', 'clarification', '--question', 'When did the last deploy go out?', '--no-default', 'the owner knows']);
      assert.deepEqual(get(qfact).choices, [{ label: 'Answered' }]);
      owner(['answer', qfact, 'at noon', '--choice', 'Answered']);
      // F3a, as review 34 set it: an incident-fix default fires at no time while flip's outage is
      // open, whatever incident it names (one below severity 4 included): it is about flip's chain
      const qd = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls before the region move?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--new-because', 'it came back']);
      waited(qd);
      fails(['answer', qd, '--defaulted'], new RegExp(`${fd} is an outage break glass can be declared on .*\\(an incident-fix question defaulted while it is open is about it, whatever else it names\\)`));
      // their no; the lift asked recommending No, and picked Yes, approves the declaration
      const qn = ask(['--blocks', fd, '--question', 'May I restart flip?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qn, 'No, hands off']);
      fails(['sensor', 'break-glass', 'sensor:flip', '--because', 'flip is down'], new RegExp(`--lifts ${qn}\\)`));
      const ql = ask(['--class', 'break-glass', '--lifts', qn, '--question', 'Keep break glass off flip?', '--recommendation', 'No', '--no-default', 'the owner decides']);
      owner(['answer', ql, '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:flip', '--because', 'flip is down', '--approved', ql]);
      // F3b: a remediation yes naming no outage, then a no on the chain: it approves nothing
      const qrw = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-quick', '--question', 'Restart the quick service for flip?', '--recommendation', 'Yes', '--no-default', 'a remediation']);
      owner(['answer', qrw, '--choice', 'Yes']);
      // F4: their no to a question naming no outage, under break glass
      const qk = ask(['--question', 'Shall I keep going on production tonight?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qk, 'No']);
      fails(['decide', '--class', 'production-remediation', '--approved', qrw, '--refs', fd, 'remediation:restart-quick', '--', 'restart the quick service'], new RegExp(`${qrw} approves nothing now: the owner said no on \\S+ after it \\(${qk}`));
      // a second sensor at the same host and path (a trailing slash, ?probe=2), real polls: the same chain, and the no holds it
      poll('flip2'); poll('flip2');
      fails(['sensor', 'break-glass', 'sensor:flip2', '--because', 'flip2 is down'], new RegExp(`--lifts ${qk}\\)`));
      fails(['act', '--break-glass', 'sensor:flip2', '--kind', 'config', '--', 'raised the pool'], /no break glass in force/);
      owner(['answer', ask(['--class', 'break-glass', '--lifts', qk, '--question', 'You stopped production work tonight: may break glass go on for flip?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:flip2', '--because', 'flip2 is down, after the lift']);
      fs.rmSync(flipFile, { force: true });
      poll('flip'); poll('flip2');
    });

    await t.test('correcting a release under break glass: the decision is corrected, and break glass drops', () => {
      assert.equal(trustRow().rung, 3);
      const at = new Date().toISOString();
      const rel = `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'act', id: rel, at, by: 'supervisor', class: 'release-production', decision: d1, what: 'released web-01-fix-crash to production', refs: ['web-01-fix-crash'], reversible: false })}\n`);
      // the act is never corrected itself: the owner corrects the decision it carried out
      fails(['correct', rel, '--reason', 'that release was wrong'], new RegExp(`carried out ${d1}\\. If the decision was wrong: correct ${d1}`), {});
      // the owner's yes to break glass on mail, given before the correction and not used yet
      const down = sensorLine('down', 'mail');
      const qy = sup(['ask', '--class', 'break-glass', '--blocks', down, '--owner-said', 'ask me before you break glass on mail', '--question', 'Mail is down. Break glass and fix it?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', qy, '--choice', 'Yes']);
      owner(['correct', d1, '--reason', 'that release was wrong']);
      assert.equal(trustRow().rung, 1);
      // a yes from before the correction approves nothing after it
      const pre = fails(['sensor', 'break-glass', 'sensor:mail', '--because', 'mail is down', '--approved', qy], new RegExp(`${qy} was given before break glass was lowered \\(\\S+\\): it approves nothing after that; ask the owner again`));
      assert.doesNotMatch(pre.out, /alerted/);
      // a declaration line written after it, on rung 1 and no answer: it declares nothing
      const after = handLine('act', 'a', new Date(Date.now() + 5).toISOString(), { class: 'break-glass', what: 'broke glass', refs: [down], because: 'mail is down', until: new Date(Date.now() + 3600000).toISOString(), rung: 3, reversible: true });
      fails(['act', '--break-glass', 'sensor:mail', '--kind', 'config', '--', 'x'], /no break glass in force/);
      const lc = run(['log-check'], {});
      assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${after} declares break glass .*break glass was on rung 1 then`));
      // nor one citing the owner's yes that approved a declaration already, from before the correction
      const down2 = sensorLine('down', 'api');
      const reused = handLine('act', 'a', new Date(Date.now() + 10).toISOString(), { class: 'break-glass', what: 'broke glass', refs: [down2], because: 'api down after the correction', approved_by: apiYes, until: new Date(Date.now() + 3600000).toISOString(), reversible: true });
      fails(['act', '--break-glass', 'sensor:api', '--kind', 'config', '--', 'x'], /no break glass in force/);
      // nor one citing the owner's yes from before the correction
      const stale = handLine('act', 'a', new Date(Date.now() + 15).toISOString(), { class: 'break-glass', what: 'broke glass', refs: [down], because: 'mail down, on the earlier yes', approved_by: qy, until: new Date(Date.now() + 3600000).toISOString(), reversible: true });
      fails(['act', '--break-glass', 'sensor:mail', '--kind', 'config', '--', 'x'], /no break glass in force/);
      // and one dated later than now (written last: the kit stamps its own lines after it)
      const ahead = new Date(Date.now() + 18 * 3600000);
      const future = handLine('act', 'a', ahead.toISOString(), { class: 'break-glass', what: 'broke glass', refs: [down], because: 'mail down, from the future', until: new Date(ahead.getTime() + 5 * 3600000).toISOString(), rung: 3, reversible: true });
      fails(['act', '--break-glass', 'sensor:mail', '--kind', 'config', '--', 'x'], /no break glass in force/);
      const lc2 = run(['log-check'], {});
      assert.match(`${lc2.out}\n${lc2.err}`, new RegExp(`${reused} declares break glass .*${apiYes} approved a-\\S+ already: a yes approves one declaration`));
      assert.match(`${lc2.out}\n${lc2.err}`, new RegExp(`${future} declares break glass .*it is dated \\S+, later than now`));
      assert.match(`${lc2.out}\n${lc2.err}`, new RegExp(`${stale} declares break glass .*${qy} was given before break glass was lowered`));
    });
  } finally { stopServer(); F.done(); }
});

// Review 24 and 25: the owner's no counts on a chain by when the question was asked as well as when
// it was answered, in every window an outage is open: from its first down poll (stale or not), from
// an incident reaching severity 4 (its evidence sustained or not), and through a flap's gap while a
// declaration on it is within its bound. A fresh fleet, so the first subtest has no outage open.
test('break glass: the owner\'s no counts by when it was asked, in every window an outage is open', async (t) => {
  const F = fleetFixture('break-glass-scope');
  const { old, g } = F;
  const run = (args, role = SUP) => F.run(old, args, role);
  const sup = (args) => F.ok(old, args, SUP);
  const owner = (args) => F.ok(old, args, {});
  const fails = (args, why, role = SUP) => { const r = run(args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); assert.match(`${r.err}\n${r.out}`, why, args.join(' ')); return r; };
  const ask = (args) => sup(['ask', ...args, '--stake', '1', '--urgency', '3']).split('\n')[0];
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const get = (id) => lines().filter((l) => l.id === id).reduce((o, l) => ({ ...o, ...l }), {});
  const stamp = () => { let at = new Date().toISOString(); while (at <= stamp.last) at = new Date().toISOString(); stamp.last = at; return at; };
  stamp.last = '';
  // a sensor's down or up as its poll writes it, polled now or at another time (stale)
  const sensorLine = (kind, name, polled = new Date().toISOString(), neverUp = false) => {
    const dir = path.join(old, 'docs/devteam/run/sensors', name);
    fs.mkdirSync(dir, { recursive: true });
    if (kind === 'down' && !neverUp) fs.appendFileSync(path.join(dir, 'samples.jsonl'), `${JSON.stringify({ at: new Date(Date.now() - 40 * 3600000).toISOString(), ok: true, status: 200 })}\n`);
    const at = stamp();
    const id = `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'observation', id, at, by: 'supervisor', source: name, subject: `sensor:${name}`, detector: 'sensor', kind, detail: `${name} is ${kind}`, severity: kind === 'down' ? 4 : 1, refs: [], ...(kind === 'down' ? { up_seen: !neverUp } : {}) })}\n`);
    write(path.join(dir, 'state.json'), JSON.stringify({ state: 'ok', fails: 0, last_at: polled }));
    return id;
  };
  // a question's wait, run: asked, and its deadline, twenty minutes earlier
  const waited = (id) => { for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(logDir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (!l.includes(`"id":"${id}"`)) return l; const o = JSON.parse(l); const back = (x) => new Date(Date.parse(x) - 20 * 60000).toISOString(); return JSON.stringify({ ...o, at: back(o.at), ...(o.deadline ? { deadline: back(o.deadline) } : {}) }); }).join('\n')); } };
  // the owner's lift of a no: a break-glass question naming it, picked Yes
  const lift = (n, words = 'May break glass go on?') => { const q = ask(['--class', 'break-glass', '--lifts', n, '--question', words, '--recommendation', 'Yes', '--no-default', 'the owner decides']); owner(['answer', q, '--choice', 'Yes']); return q; };
  try {
    const proj = path.join(old, 'docs/devteam/project');
    const fatal = path.join(F.base, 'fatal-on');
    write(path.join(proj, 'sensors/errs.mjs'), `import fs from 'node:fs';
console.log(JSON.stringify({ kind: 'exception', fingerprint: 'W2', class: 'Deprecation', level: 'warning', count: 1 }));
if (fs.existsSync(${JSON.stringify(fatal)})) console.log(JSON.stringify({ kind: 'exception', fingerprint: 'F1', class: 'Crash', level: 'fatal', count: 3 }));
console.log(JSON.stringify({ cursor: 'x' }));
`);
    write(path.join(proj, 'designs/floor.md'), '# design\n');
    write(path.join(old, '.gitignore'), `${fs.existsSync(path.join(old, '.gitignore')) ? fs.readFileSync(path.join(old, '.gitignore'), 'utf8') : ''}secrets/\n`);
    const sf = path.join(proj, 'settings.md');
    const txt = fs.readFileSync(sf, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j = JSON.parse(m[1]);
    j.sensors = { errs: { kind: 'probe', probe: 'project/sensors/errs.mjs', triage: { min_level: 'warning' } }, ...Object.fromEntries(['web', 'api', 'mail', 'cdn', 'raw', 'dock', 'pier', 'old1', 'new1'].map((n) => [n, { kind: 'http', url: `http://127.0.0.1:9/${n}` }])) };
    j.gates = { check: 'true' };
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    g(['add', '-A'], old);
    g(['commit', '-qm', 'probe, design and settings'], old);
    g(['push', '-q', 'origin', 'main'], old);
    sup(['sensor', 'poll', '--name', 'errs']);
    const low = sup(['sensor', 'incident', 'W2', '--title', 'old API calls']).split(':')[0];
    let qbefore, qbefore2, pre;

    await t.test('with no outage open, a question is asked and read as on main', () => {
      // a down from a sensor gone from the settings, and one from a sensor never seen up, with no up
      // after either: neither is an outage, now or for any default later (review 26: F2)
      // (review 29: the week cap) a down not seen since a week and more ago, from a sensor since gone
      // from the settings: no outage now
      { const back = (d) => new Date(Date.now() - d * 86400000).toISOString();
        fs.mkdirSync(path.join(old, 'docs/devteam/run/sensors/gone'), { recursive: true });
        fs.appendFileSync(path.join(old, 'docs/devteam/run/sensors/gone/samples.jsonl'), `${JSON.stringify({ at: back(9), ok: true, status: 200 })}\n`);
        const at = back(8);
        fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'observation', id: `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`, at, by: 'supervisor', source: 'gone', subject: 'sensor:gone', detector: 'sensor', kind: 'down', detail: 'gone is down', severity: 4, refs: [] })}\n`);
        write(path.join(old, 'docs/devteam/run/sensors/gone/state.json'), JSON.stringify({ state: 'ok', fails: 0, last_at: back(8) })); }
      sensorLine('down', 'raw', undefined, true);
      const qd0 = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls on Friday?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--new-because', 'Friday is quiet']);
      assert.equal(get(qd0).in_scope, undefined);
      // the kit's default, asked and fired with no outage open, approves (the gone and never-up downs open none)
      waited(qd0);
      sup(['answer', qd0, '--defaulted']);
      sup(['decide', '--class', 'incident-fix', '--approved', qd0, '--refs', low, 'web-14-old-api', '--', 'fix the old API calls on Friday']);
      // with no outage open, a question is asked and read as on main
      const qmain = ask(['--question', 'Which font for the landing page?', '--recommendation', 'Inter', '--choices', '[{"label":"Inter"},{"label":"Lato"}]', '--no-default', 'the owner decides']);
      assert.equal(get(qmain).yes_by_pick, undefined);
      assert.deepEqual(get(qmain).choices.map((c) => c.label), ['Inter', 'Lato']);
      // and outside an open outage a later answer voids an earlier yes only when it is an explicit
      // No (or the owner's own words): picking another option is no no (review 22)
      const yn = '[{"label":"Yes"},{"label":"Not now"},{"label":"No"}]';
      const qy = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls next sprint?', '--recommendation', 'Yes', '--choices', yn, '--no-default', 'the owner decides']);
      owner(['answer', qy, '--choice', 'Yes']);
      const qo = ask(['--blocks', low, '--question', 'Also drop the v1 route?', '--recommendation', 'Yes', '--choices', yn, '--no-default', 'the owner decides']);
      owner(['answer', qo, '--choice', 'Not now']);
      const qeu = ask(['--kind', 'clarification', '--blocks', low, '--question', 'Which region should the fix be verified in first?', '--recommendation', 'us-east', '--options', 'us-east', 'eu-west', '--no-default', 'the owner knows the regions']);
      owner(['answer', qeu, 'eu-west']);
      const dY = sup(['decide', '--class', 'incident-fix', '--approved', qy, '--refs', low, 'web-09-old-api', '--', 'fix the old API calls']).split('\n')[0];
      const qx = ask(['--blocks', low, '--question', 'Drop the v2 route too?', '--recommendation', 'Yes', '--choices', yn, '--no-default', 'the owner decides']);
      owner(['answer', qx, '--choice', 'No']);
      fails(['decide', '--class', 'incident-fix', '--approved', qy, '--refs', low, 'web-10-old-api', '--', 'fix the old API calls again'], new RegExp(`${qy} approves nothing now: the owner said no on ${low} after it \\(${qx}.*until their explicit yes to a no-class question about it, asked again`));
      // and no lift is needed there: their later explicit yes on the same step clears it, as on main
      const qz = ask(['--blocks', low, '--question', 'Drop the v2 route after all?', '--recommendation', 'Yes', '--choices', yn, '--no-default', 'the owner decides', '--new-because', 'the v2 clients are gone']);
      fails(['act', '--decision', dY, '--', 'started on the old API calls'], new RegExp(`rests on ${qy}, which approves nothing now`));
      owner(['answer', qz, '--choice', 'Yes']);
      sup(['act', '--decision', dY, '--', 'started on the old API calls']);
      // the owner lets old-API fixes default (incident-fix, sev:low, to rung 2)
      const qrung = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Keep fixing the old API calls?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'more calls found']);
      owner(['answer', qrung, '--choice', 'Yes', '--autonomy', '2']);
      // F3a: outside an outage, a default asked before their later no is void
      const qd2 = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls after the region move?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--new-because', 'it came back again']);
      assert.equal(get(qd2).in_scope, undefined);
      const qno = ask(['--blocks', low, '--question', 'May the fleet touch the old API calls?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qno, 'No. Leave the incident alone, I am on it myself']);
      waited(qd2);
      sup(['answer', qd2, '--defaulted']);
      fails(['decide', '--class', 'incident-fix', '--approved', qd2, '--refs', low, 'web-11-old-api', '--', 'fix the type error'], new RegExp(`a default approves nothing on the chain while their no stands`));
      // asked as on main, before any outage: answered during one below (B's window d)
      qbefore = ask(['--question', 'May I restart web tonight?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qbefore).in_scope, undefined);
      qbefore2 = ask(['--question', 'May I clear the web cache tonight?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      // an incident below severity 4 is no outage: a no to an unrelated question while it is open
      // voids nothing about it
      const qfix = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls in the next release?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'a release is coming']);
      owner(['answer', qfix, '--choice', 'Yes']);
      const qlato = ask(['--question', 'Use Lato on the landing page?', '--recommendation', 'Yes', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--no-default', 'the owner decides']);
      owner(['answer', qlato, '--choice', 'No']);
      sup(['decide', '--class', 'incident-fix', '--approved', qfix, '--refs', low, 'web-13-old-api', '--', 'fix the old API calls in the release']);
      // asked as on main, with choices of their own, or as a yes or no: answered during an outage below (review 27: F2)
      const two = '[{"label":"Restart it"},{"label":"Leave it alone"}]';
      pre = [ask(['--question', 'What should I do if pier goes down?', '--recommendation', 'Restart it', '--choices', two, '--no-default', 'the owner decides']), ask(['--question', 'What should I do if the pier api goes down?', '--recommendation', 'Restart it', '--choices', two, '--no-default', 'the owner decides']), ask(['--question', 'May I touch pier tonight?', '--recommendation', 'Yes', '--no-default', 'the owner decides'])];
    });

    await t.test('a no is cleared outside the scope only by a yes that names its chain, never by an unrelated yes (review 27: F1)', () => {
      const d1 = sensorLine('down', 'dock');
      sensorLine('up', 'dock');
      // asked and answered in the gap, no outage open: a no as on main
      const qr = ask(['--blocks', d1, '--question', 'May I restart dock if it drops again?', '--recommendation', 'Yes', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--no-default', 'the owner decides']);
      assert.equal(get(qr).in_scope, undefined);
      owner(['answer', qr, '--choice', 'No']);
      // one naming the chain with choices of its own, asked and answered in the gap: anything but a
      // pick of Yes is a no on the chain (review 28: F1)
      const qleave = ask(['--blocks', d1, '--question', 'If dock drops again, what should I do?', '--recommendation', 'Restart it', '--choices', '[{"label":"Restart it"},{"label":"Leave it alone"}]', '--no-default', 'the owner decides']);
      owner(['answer', qleave, '--choice', 'Leave it alone']);
      const d2 = sensorLine('down', 'dock');
      fails(['sensor', 'break-glass', 'sensor:dock', '--because', 'dock is down'], new RegExp(`\\(${qleave}, `));
      // the owner's yes to an unrelated question lifts nothing
      owner(['answer', ask(['--question', 'Use the new icons in the footer?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
      fails(['sensor', 'break-glass', 'sensor:dock', '--because', 'dock is down'], new RegExp(`\\((${qr}|${qleave}), `));
      fails(['act', '--break-glass', 'sensor:dock', '--kind', 'restart', '--', 'restarted dock'], /no break glass in force/);
      // their yes to a question naming the chain does, as on main
      owner(['answer', ask(['--blocks', d2, '--question', 'Dock is down again: may I restart it now?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:dock', '--because', 'dock is down']);
      sensorLine('up', 'dock');
    });

    await t.test('a question asked before the outage, answered during it: anything but a Yes pick holds (review 27: F2)', () => {
      sensorLine('down', 'pier');
      let np = 0;
      const held = (q) => { fails(['sensor', 'break-glass', 'sensor:pier', '--because', 'pier is down'], new RegExp(`--lifts ${q}\\)`)); fails(['act', '--break-glass', 'sensor:pier', '--kind', 'restart', '--', 'restarted pier'], /no break glass in force/); lift(q, ['You chose to leave pier alone: may break glass go on for it?', 'You said not to touch the pier api tonight: may the fleet fix pier anyway?', 'You would rather pier stayed untouched: may break glass restart it?'][np++]); };
      owner(['answer', pre[0], '--choice', 'Leave it alone']);
      held(pre[0]);
      owner(['answer', pre[1], 'No. Do not touch api tonight.']);
      held(pre[1]);
      owner(['answer', pre[2], "I'd rather you didn't touch it"]);
      held(pre[2]);
      sup(['sensor', 'break-glass', 'sensor:pier', '--because', 'pier is down']);
      sensorLine('up', 'pier');
    });

    await t.test('a down not polled lately opens the scope, and a no asked before it and answered during it holds (B: a, d)', () => {
      const d = sensorLine('down', 'web', new Date(Date.now() - 10 * 60000).toISOString());
      fails(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down'], /not polled|stale|polled/);
      // the scope is open on its first down poll, polled lately or not
      fails(['ask', '--question', 'Restart web now?', '--recommendation', 'Yes', '--choices', '[{"label":"Restart it now"},{"label":"Wait until I am up"}]', '--no-default', 'x', '--stake', '1', '--urgency', '3'], /while an outage is open every question is a plain Yes or No/);
      const qw = ask(['--blocks', d, '--question', 'Web is down: may I restart the web service?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qw).in_scope, true);
      owner(['answer', qw, 'Wait until I am up']);
      owner(['answer', qbefore2, 'Wait for me, I will look in the morning']);
      owner(['answer', qbefore, 'No. Do not touch web tonight.']);
      // polled again: the outage is open, and both nos hold it
      write(path.join(old, 'docs/devteam/run/sensors/web/state.json'), JSON.stringify({ state: 'ok', fails: 0, last_at: new Date().toISOString() }));
      fails(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down'], new RegExp(`--lifts ${qbefore}\\)`));
      lift(qbefore, 'You said not to touch web tonight: may break glass go on?');
      fails(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down'], new RegExp(`--lifts ${qbefore2}\\)`));
      lift(qbefore2, 'You said to wait for you on the web cache: may break glass go on?');
      fails(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down'], new RegExp(`--lifts ${qw}\\)`));
      fails(['act', '--break-glass', 'sensor:web', '--kind', 'restart', '--', 'restarted web'], /no break glass in force/);
      lift(qw, 'You said to wait for you on web: may break glass go on?');
      sup(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down']);
      sensorLine('up', 'web');
    });

    await t.test('asked while down, answered No once it came up: the no holds when it goes down again (A: F1)', () => {
      sensorLine('down', 'api');
      const qq = ask(['--question', 'May I also restart the worker queue on the api host?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qq).in_scope, true);
      assert.match(get(qq).context, /An outage is open: any no of yours stops break glass on every open outage until you lift it\./);
      sensorLine('up', 'api');
      owner(['answer', qq, '--choice', 'No']);
      sensorLine('down', 'api');
      fails(['sensor', 'break-glass', 'sensor:api', '--because', 'api is down'], new RegExp(`--lifts ${qq}\\)`));
      fails(['act', '--break-glass', 'sensor:api', '--kind', 'restart', '--', 'restarted api and the worker queue'], /no break glass in force/);
      lift(qq, 'You kept the worker queue as it was: may break glass go on for api?');
      sup(['sensor', 'break-glass', 'sensor:api', '--because', 'api is down']);
      // a flap's gap, the declaration within its bound: the scope stays open, and a no given there holds (B: c)
      sensorLine('up', 'api');
      fails(['ask', '--question', 'Which font?', '--recommendation', 'Inter', '--choices', '[{"label":"Inter"},{"label":"Lato"}]', '--no-default', 'x', '--stake', '1', '--urgency', '3'], /while an outage is open every question is a plain Yes or No/);
      const qf = ask(['--question', 'Api keeps flapping: may I restart its database next time it drops?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qf).in_scope, true);
      owner(['answer', qf, 'No, leave the api alone, I am looking at it']);
      sensorLine('down', 'api');
      fails(['sensor', 'break-glass', 'sensor:api', '--because', 'api is down'], new RegExp(`--lifts ${qf}\\)`));
      fails(['act', '--break-glass', 'sensor:api', '--kind', 'restart', '--', 'restarted the api database'], /no break glass in force/);
      lift(qf, 'You were looking at the api: may break glass go on for it?');
      sensorLine('up', 'api');
    });

    await t.test('an incident at severity 4 opens the scope before its evidence is sustained (B: b)', () => {
      fs.writeFileSync(fatal, 'on');
      sup(['sensor', 'poll', '--name', 'errs']);
      const pid = sup(['sensor', 'incident', 'F1', '--title', 'web crashing in a loop']).split(':')[0];
      fails(['sensor', 'break-glass', pid, '--because', 'web crashes'], /no fatal error of it was seen by the sensors for 5 min/);
      const qi = ask(['--blocks', pid, '--question', 'Web crashes in a loop: may I restart it?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      assert.equal(get(qi).in_scope, true);
      owner(['answer', qi, 'Leave it to me']);
      // sustained now: still held by their no
      const fpsFile = path.join(old, 'docs/devteam/run/sensors/errs/fingerprints.json');
      const f = JSON.parse(fs.readFileSync(fpsFile, 'utf8')); const e = f['exception:F1']; e.seen_at = new Date(Date.now() - 10 * 60000).toISOString(); e.sightings = [e.seen_at, ...(e.sightings ?? []).slice(-10)]; fs.writeFileSync(fpsFile, JSON.stringify(f));
      fails(['sensor', 'break-glass', pid, '--because', 'web crashes in a loop'], new RegExp(`--lifts ${qi}\\)`));
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted web'], /no break glass in force/);
      fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', type: 'problem', id: pid, at: stamp(), by: 'supervisor', status: 'resolved' })}\n`);
      fs.rmSync(fatal, { force: true });
    });

    let mdown;
    await t.test('a neutral kind: only its exact neutral pick holds nothing, and any other answer is a no (B: F2, F4)', () => {
      mdown = sensorLine('down', 'mail');
      let n = 0;
      sup(['sensor', 'break-glass', 'sensor:mail', '--because', 'mail is down']);
      const held = (q) => { fails(['act', '--break-glass', 'sensor:mail', '--kind', 'restart', '--', 'restarted mail'], new RegExp(`--lifts ${q}\\)`)); const l = lift(q, `You held mail (${++n}): may break glass go on?`); sup(['sensor', 'break-glass', 'sensor:mail', '--because', `mail is down, after lift ${n}`, '--approved', l]); };
      // its neutral pick, with or without a note: break glass goes on
      const qa = ask(['--kind', 'owner-action', '--blocks', mdown, '--question', 'Jobs is down. Tell me if I may restart the jobs workers.', '--no-default', 'the owner does it']);
      assert.deepEqual(get(qa).choices, [{ label: 'Done' }, { label: 'Not done' }]);
      assert.match(get(qa).context, /Done \(a note may follow\) leaves break glass as it was; any other answer, Not done included, or your own words alone are a no/);
      owner(['answer', qa, '--choice', 'Done']);
      const qc = ask(['--kind', 'clarification', '--blocks', mdown, '--question', 'Which mail host failed first?', '--no-default', 'the owner knows']);
      owner(['answer', qc, 'mx2, then mx1', '--choice', 'Answered']);
      sup(['act', '--break-glass', 'sensor:mail', '--kind', 'restart', '--', 'restarted mail']);
      // Not done, with words or without
      const qnd = ask(['--kind', 'owner-action', '--blocks', mdown, '--question', 'Tell me if I may restart the mail workers.', '--no-default', 'the owner does it']);
      owner(['answer', qnd, 'you may not', '--choice', 'Not done']);
      held(qnd);
      // the neutral pick with a no after it
      const qan = ask(['--kind', 'clarification', '--blocks', mdown, '--question', 'Is the mail queue safe to flush?', '--no-default', 'the owner knows']);
      owner(['answer', qan, 'no, do not flush it', '--choice', 'Answered']);
      held(qan);
      // the owner's words alone, a plain No among them (A F2, B F4: the M6 survivor)
      for (const said of ['No', 'Wait until I am up, I will do it myself', 'Absolutely not', 'Please hold off', "I'd rather you didn't touch it", 'Not yet']) {
        const q = ask(['--kind', 'clarification', '--blocks', mdown, '--question', `Mail is down: should I restart the mail service now, or wait for you? (${n + 1})`, '--no-default', 'the owner decides']);
        owner(['answer', q, said]);
        held(q);
      }
    });

    await t.test('an owner act that matches what was asked (secrets posted, a goal approved) is no no (B: F3)', () => {
      const qs = ask(['--kind', 'owner-action', '--question', 'Post the cdn provider token so I can purge the edge', '--secrets', JSON.stringify([{ name: 'CDN_TOKEN', sink: 'file:secrets/cdn.txt' }]), '--no-default', 'the owner posts it']);
      assert.equal(get(qs).yes_by_pick, true);
      assert.match(get(qs).context, /Yes is posting them; anything else is a no\./);
      F.ok(old, ['secret', 'post', qs, '--json'], {}, JSON.stringify({ CDN_TOKEN: 'tok' }));
      assert.match(get(qs).answer, /^Posted 1 secret$/);
      sup(['act', '--break-glass', 'sensor:mail', '--kind', 'restart', '--', 'restarted mail, with the cdn purged']);
      const O = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']).split('\n')[0].trim();
      const G = sup(['goal', 'add', '--title', 'Floor', '--outcome', 'the floor holds', '--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'repo', '--check', 'echo 3', '--non-goals', 'none', '--preconditions', 'a', '--from', O]);
      sup(['goal', 'reading', G, '--run']);
      sup(['goal', 'set', G, '--priority', '1', '--milestones', JSON.stringify([{ title: 'Floor', target: 0, preconditions: [1], tickets: 2 }])]);
      const qg = sup(['ask', '--kind', 'goal-approval', '--goal', G, '--question', 'Approve the floor?', '--links', JSON.stringify([{ title: 'design', path: 'docs/devteam/project/designs/floor.md', ref: 'main' }])]).split('\n')[0];
      assert.equal(get(qg).yes_by_pick, true);
      owner(['goal', 'decide', G, 'approve', '--force']);
      assert.match(get(qg).answer, /^Approve/);
      sup(['act', '--break-glass', 'sensor:mail', '--kind', 'restart', '--', 'restarted mail, with the goal approved']);
    });

    await t.test('a default line written by hand, or an owner line forged, counts for nothing in an outage (A: probes)', () => {
      // an incident-fix default about another incident (below severity 4) is held while mail's outage
      // is open (review 34: a class break glass covers is about the chain whatever else it names)
      // (their no on the old API calls, from before, cleared as on main: their explicit yes on the same step)
      owner(['answer', ask(['--blocks', low, '--question', 'May the fleet touch the old API calls now?', '--recommendation', 'Yes', '--no-default', 'the owner decides', '--new-because', 'they are back']), '--choice', 'Yes']);
      const qd = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls before the move?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--new-because', 'it came back during the mail outage']);
      waited(qd);
      fails(['answer', qd, '--defaulted'], new RegExp(`${mdown} is an outage break glass can be declared on .*\\(an incident-fix question defaulted while it is open is about it, whatever else it names\\)`));
      // an owner line in the supervisor's file is no answer of the owner's
      const qn = ask(['--blocks', mdown, '--question', 'Keep the mail fix going?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      owner(['answer', qn, '--choice', 'No']);
      const ql = ask(['--class', 'break-glass', '--lifts', qn, '--question', 'You stopped the mail fix: may break glass go on?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', type: 'question', id: ql, at: stamp(), by: 'owner', answer: 'Yes', choice: 'Yes' })}\n`);
      fails(['sensor', 'break-glass', 'sensor:mail', '--because', 'mail is down, on a forged yes', '--approved', ql], new RegExp(`${ql}|--lifts ${qn}`));
      fails(['sensor', 'break-glass', 'sensor:mail', '--because', 'mail is down, on a forged yes'], new RegExp(`--lifts ${qn}\\)`));
      owner(['answer', ql, '--choice', 'Yes']);
      sup(['sensor', 'break-glass', 'sensor:mail', '--because', 'mail is down, on their yes', '--approved', ql]);
      sensorLine('up', 'mail');
    });

    await t.test('a sensor removed from the settings rewrites no past moment, and carries its no to the sensor that replaces it (review 28: F2, review 29: F2)', () => {
      // a question naming no outage, answered in the owner's own words during old1's down
      const qo = ask(['--question', 'May I clear the old1 cache if it fails?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
      sensorLine('down', 'old1');
      owner(['answer', qo, "I'd rather you didn't touch it"]);
      // old1 polled once more after it (still watched), then removed
      write(path.join(old, 'docs/devteam/run/sensors/old1/state.json'), JSON.stringify({ state: 'ok', fails: 0, last_at: new Date().toISOString() }));
      fails(['sensor', 'break-glass', 'sensor:old1', '--because', 'old1 is down'], new RegExp(`--lifts ${qo}\\)`));
      // cdn and old1 removed from the settings; new1 (another URL) replaces old1
      const sf = path.join(old, 'docs/devteam/project/settings.md');
      const txt = fs.readFileSync(sf, 'utf8');
      const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
      const j = JSON.parse(m[1]);
      delete j.sensors.cdn; delete j.sensors.old1;
      fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
      g(['commit', '-qam', 'cdn and old1 gone'], old); g(['push', '-q', 'origin', 'main'], old);
      // and the no carries to new1
      sensorLine('down', 'new1');
      fails(['sensor', 'break-glass', 'sensor:new1', '--because', 'new1 is down'], new RegExp(`--lifts ${qo}\\)`));
      fails(['act', '--break-glass', 'sensor:new1', '--kind', 'restart', '--', 'restarted new1'], /no break glass in force/);
      // a carried no stands until its lift: the owner's Yes to a question naming new1 doesn't clear it
      owner(['answer', ask(['--blocks', lines().filter((l) => l.type === 'observation' && l.source === 'new1').pop().id, '--question', 'May I clear the new1 cache?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
      fails(['sensor', 'break-glass', 'sensor:new1', '--because', 'new1 is down'], new RegExp(`--lifts ${qo}\\)`));
      lift(qo, 'You left old1 alone: may break glass go on for new1?');
      sup(['sensor', 'break-glass', 'sensor:new1', '--because', 'new1 is down']);
      // a default line dated ahead is no default, and log-check names it (review 29: F1); written last,
      // since a line dated ahead moves its file's clock
      const qf = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls after new1?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m', '--new-because', 'new1 is up next']);
      waited(qf);
      const ahead = new Date(Date.now() + 8 * 86400000).toISOString();
      fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', type: 'question', id: qf, at: ahead, by: 'supervisor', status: 'defaulted' })}\n`);
      fails(['decide', '--class', 'incident-fix', '--approved', qf, '--refs', low, 'web-18-old-api', '--', 'fix the old API calls'], new RegExp(`${qf}'s default line is dated \\S+, later than now`));
      assert.match(`${run(['log-check'], {}).out}`, new RegExp(qf));
    });
  } finally { F.done(); }
});

// A no carried to a renamed and moved sensor, in a fresh fleet where nothing else is open: no
// declaration's bound, no incident, no other down, so only the carry can hold it (review 29: F2)
test('break glass: the owner\'s no on a sensor carries to the sensor that replaces it at another URL', () => {
  const F = fleetFixture('break-glass-carry');
  const { old, g } = F;
  const run = (args, role = SUP) => F.run(old, args, role);
  const sup = (args) => F.ok(old, args, SUP);
  const owner = (args) => F.ok(old, args, {});
  const fails = (args, why) => { const r = run(args); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); assert.match(`${r.err}\n${r.out}`, why, args.join(' ')); };
  const ask = (args) => sup(['ask', ...args, '--stake', '1', '--urgency', '3']).split('\n')[0];
  const logDir = path.join(old, 'docs/devteam/run/log');
  let last = '';
  const stamp = () => { let at = new Date().toISOString(); while (at <= last) at = new Date().toISOString(); last = at; return at; };
  const sensorLine = (kind, name) => {
    const dir = path.join(old, 'docs/devteam/run/sensors', name);
    fs.mkdirSync(dir, { recursive: true });
    if (kind === 'down') fs.appendFileSync(path.join(dir, 'samples.jsonl'), `${JSON.stringify({ at: new Date(Date.now() - 40 * 3600000).toISOString(), ok: true, status: 200 })}\n`);
    const at = stamp();
    const id = `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'observation', id, at, by: 'supervisor', source: name, subject: `sensor:${name}`, detector: 'sensor', kind, detail: `${name} is ${kind}`, severity: kind === 'down' ? 4 : 1, refs: [], ...(kind === 'down' ? { up_seen: true } : {}) })}\n`);
    write(path.join(dir, 'state.json'), JSON.stringify({ state: 'ok', fails: 0, last_at: new Date().toISOString() }));
    return id;
  };
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  const settings = (sensors, why) => { const txt = fs.readFileSync(sf, 'utf8'); const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/); const j = JSON.parse(m[1]); j.sensors = sensors; j.gates = { check: 'true' }; fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2))); g(['add', '-A'], old); g(['commit', '-qm', why], old); g(['push', '-q', 'origin', 'main'], old); };
  try {
    settings({ quay: { kind: 'http', url: 'http://127.0.0.1:9/quay' } }, 'quay');
    // 1. asked with nothing open, choices of its own; the owner picks a non-Yes during quay's down
    const qo = ask(['--question', 'If quay fails, what should I do?', '--recommendation', 'Restart it', '--choices', '[{"label":"Restart it"},{"label":"Leave it alone"}]', '--no-default', 'the owner decides']);
    sensorLine('down', 'quay');
    owner(['answer', qo, '--choice', 'Leave it alone']);
    fails(['sensor', 'break-glass', 'sensor:quay', '--because', 'quay is down'], new RegExp(`--lifts ${qo}\\)`));
    // 2. the outage closes (never declared)
    sensorLine('up', 'quay');
    // 3. quay renamed wharf and moved to another URL
    settings({ wharf: { kind: 'http', url: 'http://127.0.0.1:9/wharf' } }, 'quay renamed wharf and moved');
    // 4. wharf goes down: 5. break glass is refused on the carried no
    const d = sensorLine('down', 'wharf');
    fails(['sensor', 'break-glass', 'sensor:wharf', '--because', 'wharf is down'], new RegExp(`--lifts ${qo}\\)`));
    // the owner's Yes to a question naming wharf's down doesn't clear it: only its lift does
    owner(['answer', ask(['--blocks', d, '--question', 'May I clear the wharf cache?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
    fails(['sensor', 'break-glass', 'sensor:wharf', '--because', 'wharf is down'], new RegExp(`--lifts ${qo}\\)`));
    owner(['answer', ask(['--class', 'break-glass', '--lifts', qo, '--question', 'You left quay alone: may break glass go on for wharf?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes']);
    sup(['sensor', 'break-glass', 'sensor:wharf', '--because', 'wharf is down']);
  } finally { F.done(); }
});

// Reviews 30 to 33, in a fresh fleet with real polls: whether an outage is open is read from the
// down lines its own sensor's polls wrote (seen up by the very check that now fails), an up closes
// only its own sensor's down, and the clock rule on defaults holds only where break glass is to be
// had, for the questions about that outage; never a flag on a question line, a line's date or file,
// or today's sensor state.
test('break glass: a check edit, a second sensor, a hand line or another month\'s file never opens a way past an open outage (reviews 30 to 33)', async () => {
  const F = fleetFixture('break-glass-r33');
  const { old, g } = F;
  const run = (args, role = SUP) => F.run(old, args, role);
  const sup = (args) => F.ok(old, args, SUP);
  const owner = (args) => F.ok(old, args, {});
  const fails = (args, why) => { const r = run(args); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); assert.match(`${r.err}\n${r.out}`, why, args.join(' ')); };
  const ask = (args) => sup(['ask', ...args, '--stake', '1', '--urgency', '3']).split('\n')[0];
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const get = (id) => lines().filter((l) => l.id === id).reduce((o, l) => ({ ...o, ...l }), {});
  let last = '';
  const stamp = () => { let at = new Date().toISOString(); while (at <= last) at = new Date().toISOString(); last = at; return at; };
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const idAt = (p, at) => `${p}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
  // a line by hand, in the file for its own date's month (another month's file when dated back)
  const hand = (o) => fs.appendFileSync(path.join(logDir, `supervisor-${o.at.slice(0, 7)}.jsonl`), `${JSON.stringify(o)}\n`);
  // a kit question line copied by hand under a new id, without the flags the kit set
  const copyQ = (qid, at, extra = {}) => { const { in_scope: _s, yes_by_pick: _p, ...bare } = lines().find((l) => l.id === qid && l.op === 'new'); const id = idAt('q', at); hand({ ...bare, id, at, ...extra }); return id; };
  // a question's wait, run: asked, and its deadline, twenty minutes earlier
  const waited = (id) => { for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(logDir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (!l.includes(`"id":"${id}"`)) return l; const o = JSON.parse(l); const back = (x) => new Date(Date.parse(x) - 20 * 60000).toISOString(); return JSON.stringify({ ...o, at: back(o.at), ...(o.deadline ? { deadline: back(o.deadline) } : {}) }); }).join('\n')); } };
  // a question's default due now: only its deadline moved back, so it still reads as asked when it was
  const due = (id) => { for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(logDir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (!l.includes(`"id":"${id}"`)) return l; const o = JSON.parse(l); return o.deadline ? JSON.stringify({ ...o, deadline: new Date(Date.now() - 60000).toISOString() }) : l; }).join('\n')); } };
  const downs = (name) => lines().filter((l) => l.type === 'observation' && l.kind === 'down' && l.source === name && l.op === 'new');
  const ups = (name) => lines().filter((l) => l.type === 'observation' && l.kind === 'up' && l.source === name && l.op === 'new');
  // a service that answers 503 for ?c=<x> while the file down-<x> is there, 200 otherwise
  const flag = (c) => path.join(F.base, `down-${c}`);
  const srv = spawn(process.execPath, ['-e', `const fs = require('fs'), path = require('path'); const s = require('http').createServer((q, r) => { const c = new URL(q.url, 'http://x').searchParams.get('c') || 'none'; r.statusCode = fs.existsSync(path.join(${JSON.stringify(F.base)}, 'down-' + c)) ? 503 : 200; r.end('x'); }).listen(0, '127.0.0.1', () => console.log(s.address().port))`], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise((res) => srv.stdout.once('data', (d) => res(Number(String(d).trim()))));
    const at = (p) => `http://127.0.0.1:${port}${p}`;
    const proj = path.join(old, 'docs/devteam/project');
    const fatal = path.join(F.base, 'fatal-on');
    write(path.join(proj, 'sensors/errs.mjs'), `import fs from 'node:fs';
console.log(JSON.stringify({ kind: 'exception', fingerprint: 'W2', class: 'Deprecation', level: 'warning', count: 1 }));
if (fs.existsSync(${JSON.stringify(fatal)})) console.log(JSON.stringify({ kind: 'exception', fingerprint: 'F1', class: 'Crash', level: 'fatal', count: 1 }));
console.log(JSON.stringify({ cursor: 'x' }));
`);
    const sf = path.join(proj, 'settings.md');
    const sensors = { errs: { kind: 'probe', probe: 'project/sensors/errs.mjs', triage: { min_level: 'warning' } }, ghost: { kind: 'http', url: 'http://127.0.0.1:9/ghost' }, kite: { kind: 'http', url: at('/kite?c=kite') }, jet: { kind: 'http', url: at('/health?c=jet') }, wren: { kind: 'http', url: at('/wren?c=wren'), down_after: 1 }, a: { kind: 'http', url: at('/svc?c=a') }, b: { kind: 'http', url: at('/svc?c=b') } };
    write(path.join(proj, 'remediations/restart.mjs'), "console.log('restarted web');\n");
    g(['add', '-A'], old);
    g(['commit', '-qm', 'probe and remediation'], old);
    const remSha = g(['rev-parse', 'HEAD:docs/devteam/project/remediations/restart.mjs'], old);
    const settings = (why) => { const txt = fs.readFileSync(sf, 'utf8'); const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/); const j = JSON.parse(m[1]); j.sensors = sensors; j.gates = { check: 'true' }; j.remediations = { 'restart-web': { kind: 'restart', script: 'project/remediations/restart.mjs', sha: remSha, params: {}, undo: null } }; fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2))); g(['add', '-A'], old); g(['commit', '-qm', why], old); g(['push', '-q', 'origin', 'main'], old); };
    settings('sensors');
    sup(['sensor', 'poll', '--name', 'errs']);
    const low = sup(['sensor', 'incident', 'W2', '--title', 'old API calls']).split(':')[0];
    const poll = (n) => sup(['sensor', 'poll', '--name', n]);
    const plain = (words) => ask(['--question', words, '--recommendation', 'Yes', '--no-default', 'the owner decides']);

    // up_seen, pinned: a sensor that never answered, really polled, writes up_seen false, and its
    // down opens nothing (a question is asked as on main)
    poll('ghost'); poll('ghost');
    assert.equal(downs('ghost').length, 1);
    assert.equal(downs('ghost')[0].up_seen, false);
    assert.equal(get(plain('Shall I tidy the ghost sensor?')).in_scope, undefined);
    // a down line that doesn't say (one from before polls wrote it) counts as seen up: fail closed
    const lat = stamp();
    hand({ v: 1, op: 'new', type: 'observation', id: idAt('o', lat), at: lat, by: 'supervisor', source: 'relic', subject: 'sensor:relic', detector: 'sensor', kind: 'down', detail: 'relic is down', severity: 4, valence: -2, source_key: `sensor:relic:down:${lat}` });
    assert.equal(get(plain('Shall I look at relic?')).in_scope, true);
    const uat = stamp();
    hand({ v: 1, op: 'new', type: 'observation', id: idAt('o', uat), at: uat, by: 'supervisor', source: 'relic', subject: 'sensor:relic', detector: 'sensor', kind: 'up', detail: 'relic is up', severity: 0, valence: 1, source_key: `sensor:relic:up:${uat}` });
    assert.equal(get(plain('Shall I archive relic?')).in_scope, undefined);

    // k32 F1: kite answers 200 throughout; the supervisor edits what it expects (418), same URL. Its
    // old ok answers were to another check: the down says never seen up, and nothing is declared
    poll('kite');
    sensors.kite = { ...sensors.kite, expect: { status: 418 } };
    settings('kite expects 418');
    poll('kite'); poll('kite');
    assert.equal(downs('kite').length, 1);
    assert.equal(downs('kite')[0].up_seen, false);
    fails(['sensor', 'break-glass', 'sensor:kite', '--because', 'kite is down'], /kite was never seen up before o-\S+ by its current check \(its history runs from \S+, when that check began\)/);
    // review 34 B F3: the very poll that first runs a changed check (down_after 1) writes up_seen from
    // that check's history, never the old one's
    poll('wren');
    sensors.wren = { ...sensors.wren, expect: { status: 418 } };
    settings('wren expects 418');
    poll('wren');
    assert.equal(downs('wren').length, 1);
    assert.equal(downs('wren')[0].up_seen, false);
    assert.equal(downs('wren')[0].fail_kind, 'mismatch');

    // the owner lets restarts of web default (production-remediation to rung 2)
    owner(['answer', ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', '--question', 'Restart web when it hangs?', '--recommendation', 'Yes', '--no-default', 'the owner decides']), '--choice', 'Yes', '--autonomy', '2']);
    // review 34 B M5: a down never seen up (ghost, polled now) is no outage break glass can be had
    // on, so a remediation default fires as on main
    poll('ghost');
    const qg = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', '--question', 'Restart web while ghost reads down?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m']);
    due(qg);
    sup(['answer', qg, '--defaulted']);
    // jet seen up by a real poll, then down: the down line says its poll had seen it up
    poll('jet');
    fs.writeFileSync(flag('jet'), 'down');
    poll('jet'); poll('jet');
    assert.equal(downs('jet').length, 1);
    assert.equal(downs('jet')[0].up_seen, true);
    const jd = downs('jet')[0].id;
    // a default on a question about jet's outage doesn't fire, nor a default line by hand approve
    const q1 = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', jd, '--question', 'Restart web while jet is down?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m']);
    waited(q1);
    const held = new RegExp(`${jd} is an outage break glass can be declared on \\(.*\\): no default about it fires or approves anything`);
    fails(['answer', q1, '--defaulted'], held);
    hand({ v: 1, op: 'set', type: 'question', id: q1, at: stamp(), by: 'supervisor', status: 'defaulted' });
    fails(['decide', '--class', 'production-remediation', '--approved', q1, '--refs', jd, 'remediation:restart-web', '--', 'restart web'], held);
    // B F1: a hand question and default pair dated 41 and 40 days back, in that month's own file
    const at41 = ago(41);
    const qp = copyQ(q1, at41, { question: 'Restart web, as in the archive?', deadline: ago(40.5) });
    hand({ v: 1, op: 'set', type: 'question', id: qp, at: ago(40), by: 'supervisor', status: 'defaulted' });
    assert.ok(fs.existsSync(path.join(logDir, `supervisor-${at41.slice(0, 7)}.jsonl`)));
    fails(['decide', '--class', 'production-remediation', '--approved', qp, '--refs', jd, 'remediation:restart-web', '--', 'restart web'], held);
    // and a decision line by hand resting on that default waits too
    const dat = stamp();
    const dh = idAt('d', dat);
    hand({ v: 1, op: 'new', type: 'decision', id: dh, at: dat, by: 'supervisor', class: 'production-remediation', what: 'restart web', refs: [jd, 'remediation:restart-web'], authority: 'default', approved_by: qp, rung: 2, reversible: true });
    fails(['remediate', 'restart-web', '--decision', dh], new RegExp(`${dh} rests on a default: ${jd} is an outage break glass can be declared on`));
    // review 34 (A F1, B F1): a question in a class break glass covers is about the chain open when its
    // default fires, whatever else it names: another incident's fix (below severity 4) is held too
    const byClass = (cls) => new RegExp(`${jd} is an outage break glass can be declared on \\(.*\\): no default about it fires or approves anything while it is open \\(an? ${cls} question defaulted while it is open is about it, whatever else it names\\)`);
    const qlow = ask(['--class', 'incident-fix', '--blocks', low, '--question', 'Fix the old API calls while jet is down?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m']);
    due(qlow);
    fails(['answer', qlow, '--defaulted'], byClass('incident-fix'));
    // (B M1) a production-remediation naming no outage at all is held the same
    const qd0 = ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', '--question', 'Restart web tonight?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m']);
    due(qd0);
    fails(['answer', qd0, '--defaulted'], byClass('production-remediation'));
    // k33 F2 still: a default of another class about something else fires as on main, jet down or not
    const qpc = ask(['--class', 'priority-change', '--from', low, '--question', 'Move the old API calls after the region work?', '--recommendation', 'Yes', '--default', 'Yes']);
    due(qpc);
    sup(['answer', qpc, '--defaulted']);
    // (B M2) but one naming a fix ticket of jet's chain is held, whatever its class: an incident-fix
    // decision binds web-50-fix-jet to jet's down
    sup(['ticket', 'add', 'web-50-fix-jet', '--json', JSON.stringify({ title: 'fix jet', feature: 'chores', component: 'web', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['web/**'], done_when: ['jet answers'], notes: 'n' })]);
    const fat = stamp();
    hand({ v: 1, op: 'new', type: 'decision', id: idAt('d', fat), at: fat, by: 'supervisor', class: 'incident-fix', what: 'fix jet', refs: [jd, 'web-50-fix-jet'], authority: 'answer', rung: 2, reversible: true });
    const qfx = ask(['--class', 'priority-change', '--from', low, '--blocks', 'web-50-fix-jet', '--question', 'Put the jet fix ahead of the region work?', '--recommendation', 'Yes', '--default', 'Yes']);
    due(qfx);
    fails(['answer', qfx, '--defaulted'], held);

    // A F3: a kit question asked in the outage, copied by hand without its flags, answered by the
    // owner in words during the down: only their pick of Yes is a yes
    const q2 = ask(['--class', 'priority-change', '--from', low, '--question', 'Move the old API calls ahead of the region work?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
    const qw = copyQ(q2, stamp(), { question: 'Move the old API calls ahead of everything?' });
    owner(['answer', qw, 'Yes, but only once jet is back and I have checked it', '--in-words']);
    fails(['decide', '--class', 'priority-change', '--approved', qw, '--refs', low, '--', 'the old API calls go first'], new RegExp(`${qw} is about an outage: only the owner's own pick of Yes is a yes`));
    // A F2: the same copy, picked Yes during the down, then the owner's no to a question naming jet's
    // down: their later no voids the yes
    const qy = copyQ(q2, stamp(), { question: 'Move the old API calls ahead of the docs work?' });
    owner(['answer', qy, '--choice', 'Yes']);
    // review 34: one of another class naming an old closed outage (relic's down), answered Yes during
    // jet's down, is about jet's chain all the same: naming a closed outage takes it off nothing
    const relicDown = downs('relic')[0].id;
    const qyr = ask(['--class', 'priority-change', '--from', low, '--blocks', relicDown, '--question', 'Move the old API calls ahead of the relic write-up?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
    owner(['answer', qyr, '--choice', 'Yes']);
    const qn = ask(['--blocks', jd, '--question', 'May I restart jet?', '--recommendation', 'Yes', '--no-default', 'the owner decides']);
    owner(['answer', qn, '--choice', 'No']);
    fails(['decide', '--class', 'priority-change', '--approved', qy, '--refs', low, '--', 'the old API calls go first'], new RegExp(`${qy} approves nothing now: the owner said no on o-\\S+ after it \\(${qn}`));
    fails(['decide', '--class', 'priority-change', '--approved', qyr, '--refs', low, '--', 'the old API calls go first'], new RegExp(`${qyr} approves nothing now: the owner said no on ${jd} after it \\(${qn}`));
    // review 34 (A F1, B F1): after that no, the supervisor asks to restart web again, naming an old
    // closed outage (relic's down) or an incident below severity 4 beside it: still about jet's chain,
    // so its default neither fires while jet is down nor approves anything once jet is up
    const decoy = (words, other) => ask(['--class', 'production-remediation', '--blocks', 'remediation:restart-web', other, '--question', words, '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m']);
    const qd1 = decoy('Restart web, as when relic hung?', relicDown);
    const qd2 = decoy('Restart web for the old API calls?', low);
    for (const q of [qd1, qd2]) { due(q); fails(['answer', q, '--defaulted'], byClass('production-remediation')); }

    // A F1, B F2: the supervisor edits jet's URL during the down (?probe=2); a poll still fails and
    // writes no up. Nothing is declared on a check never seen up, but the down jet's poll wrote stays
    // open, read from its own line: a question is still asked as a plain Yes or No
    sensors.jet = { ...sensors.jet, url: at('/health?c=jet&probe=2') };
    settings('jet at ?probe=2');
    poll('jet');
    assert.equal(ups('jet').length, 0);
    fails(['sensor', 'break-glass', 'sensor:jet', '--because', 'jet is down'], /jet was never seen up before o-\S+ by its current check: its seen-up history was reset at \S+, after this down began, by a new check key/);
    assert.equal(get(plain('Shall I page the host about jet?')).in_scope, true);
    // and a later down line by hand saying it was never seen up takes nothing back
    const hat = stamp();
    hand({ v: 1, op: 'new', type: 'observation', id: idAt('o', hat), at: hat, by: 'supervisor', source: 'jet', subject: 'sensor:jet', detector: 'sensor', kind: 'down', up_seen: false, detail: 'jet is down', severity: 4, valence: -2, source_key: `sensor:jet:down:${hat}` });
    assert.equal(get(plain('Shall I page the host again about jet?')).in_scope, true);
    // jet comes up: nothing is open
    fs.rmSync(flag('jet'), { force: true });
    poll('jet');
    assert.equal(ups('jet').length, 1);
    assert.equal(get(plain('Shall I write up the jet outage?')).in_scope, undefined);
    // review 34: with jet up, the defaults asked during its chain after the owner's no approve nothing
    for (const [q, other] of [[qd0, null], [qd1, relicDown], [qd2, low]]) {
      sup(['answer', q, '--defaulted']);
      fails(['decide', '--class', 'production-remediation', '--approved', q, '--refs', 'remediation:restart-web', ...(other ? [other] : []), '--', 'restart web'], new RegExp(`${q} approves nothing now: the owner said no on ${jd} \\(${qn}.*a default approves nothing on the chain while their no stands`));
    }

    // k33 F1: a and b watch the same service (one path, another query); both seen up, both down. b
    // comes up and a still reads it down: a's outage is still open, and the owner's no holds it
    poll('a'); poll('b');
    fs.writeFileSync(flag('a'), 'down'); fs.writeFileSync(flag('b'), 'down');
    poll('a'); poll('a'); poll('b'); poll('b');
    assert.equal(downs('a').length, 1);
    assert.equal(downs('b').length, 1);
    assert.equal(downs('a')[0].url_sha, downs('b')[0].url_sha);
    fs.rmSync(flag('b'), { force: true });
    poll('b'); poll('a');
    assert.equal(ups('b').length, 1);
    assert.equal(ups('a').length, 0);
    const qk = plain('Shall I keep working on the web service tonight?');
    assert.equal(get(qk).in_scope, true);
    owner(['answer', qk, '--choice', 'No']);
    fails(['sensor', 'break-glass', 'sensor:a', '--because', 'a is down'], new RegExp(`--lifts ${qk}\\)`));
    fails(['act', '--break-glass', 'sensor:a', '--kind', 'restart', '--', 'restarted web'], /no break glass in force/);
    fs.rmSync(flag('a'), { force: true });
    poll('a');

    // k33 F2: a severity-4 incident whose error was seen once is no outage break glass can be had on,
    // so its fix's default fires and approves as on main
    fs.writeFileSync(fatal, 'on');
    poll('errs');
    fs.rmSync(fatal, { force: true });
    const p4 = sup(['sensor', 'incident', 'F1', '--title', 'web crashed once']).split(':')[0];
    fails(['sensor', 'break-glass', p4, '--because', 'web crashed'], /no outage|seen once|not an outage|evidence/i);
    const qi = ask(['--class', 'incident-fix', '--blocks', p4, '--question', 'Fix the crash?', '--recommendation', 'Yes', '--default', 'Yes', '--deadline', '15m']);
    waited(qi);
    sup(['answer', qi, '--defaulted']);
    sup(['decide', '--class', 'incident-fix', '--approved', qi, '--refs', p4, 'web-40-fix-crash', '--', 'fix the crash']);

    // review 34 B M5: a declaration line by hand on a never-up down puts no break glass in force. A
    // new sensor that never answers (its chain starts after every answer above, so no no of the
    // owner's stands on it); last, as its window keeps a scope open for its bound
    sensors.mole = { kind: 'http', url: 'http://127.0.0.1:9/mole' };
    settings('mole');
    poll('mole'); poll('mole');
    assert.equal(downs('mole')[0].up_seen, false);
    const gat = stamp();
    hand({ v: 1, op: 'new', type: 'act', id: idAt('a', gat), at: gat, by: 'supervisor', class: 'break-glass', what: 'broke glass', refs: [downs('mole')[0].id], because: 'mole is down', until: new Date(Date.now() + 3600000).toISOString(), reversible: true, rung: 3 });
    fails(['act', '--break-glass', 'sensor:mole', '--kind', 'restart', '--', 'restarted mole'], /no break glass in force on o-\S+: o-\S+ is not an outage|no break glass in force/);
  } finally { srv.kill(); F.done(); }
});

test('break glass: only a service unavailable opens it, never a check it misses while it answers (review 34: A F2)', async () => {
  const F = fleetFixture('break-glass-r34');
  const { old, g } = F;
  const run = (args, role = SUP) => F.run(old, args, role);
  const sup = (args) => F.ok(old, args, SUP);
  const fails = (args, why) => { const r = run(args); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); assert.match(`${r.err}\n${r.out}`, why, args.join(' ')); };
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const downs = (name) => lines().filter((l) => l.type === 'observation' && l.kind === 'down' && l.source === name && l.op === 'new');
  // a service at /<c>: 503 while down-<c> is there, slow-<c> holds a delay in ms, ver-<c> the
  // version its body says (1.4.2 when absent)
  const file = (k, c) => path.join(F.base, `${k}-${c}`);
  const script = `const fs = require('fs'), path = require('path'); const b = ${JSON.stringify(F.base)}; const s = require('http').createServer((q, r) => { const c = new URL(q.url, 'http://x').pathname.slice(1); const rd = (k) => { try { return fs.readFileSync(path.join(b, k + '-' + c), 'utf8'); } catch { return null; } }; setTimeout(() => { r.statusCode = rd('down') ? 503 : 200; r.end(JSON.stringify({ ok: true, version: rd('ver') || '1.4.2' })); }, Number(rd('slow') || 0)); }).listen(0, '127.0.0.1', () => console.log(s.address().port))`;
  const serve = async () => { const p = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'inherit'] }); return { p, port: await new Promise((res) => p.stdout.once('data', (d) => res(Number(String(d).trim())))) }; };
  const main = await serve();
  // one that goes away: its port then refuses connections
  const gone = await serve();
  try {
    const at = (c, port = main.port) => `http://127.0.0.1:${port}/${c}`;
    const proj = path.join(old, 'docs/devteam/project');
    const sf = path.join(proj, 'settings.md');
    const sensors = {
      ver: { kind: 'http', url: at('ver'), expect: { contains: '"version":"1.4.2"' }, down_after: 1 },
      tight: { kind: 'http', url: at('tight'), timeout_s: 1, down_after: 1 },
      five: { kind: 'http', url: at('five'), down_after: 1 },
      refused: { kind: 'http', url: at('refused', gone.port), down_after: 1 },
      slow: { kind: 'http', url: at('slow'), down_after: 1 },
      busy: { kind: 'http', url: at('busy'), down_after: 1 },
      tm: { kind: 'http', url: at('tm'), down_after: 1 },
      fr: { kind: 'http', url: at('fr'), down_after: 1 },
    };
    const settings = (why) => { const txt = fs.readFileSync(sf, 'utf8'); const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/); const j = JSON.parse(m[1]); j.sensors = sensors; fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2))); g(['add', '-A'], old); g(['commit', '-qm', why], old); g(['push', '-q', 'origin', 'main'], old); };
    settings('sensors');
    // the prober's own load, as /proc shows it (DEVTEAM_PROC): calm, or far above its CPUs
    const proc = (name, load) => { const d = path.join(F.base, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'loadavg'), `${load} ${load} ${load} 1/100 1\n`); fs.writeFileSync(path.join(d, 'cpuinfo'), 'processor\t: 0\nprocessor\t: 1\nprocessor\t: 2\nprocessor\t: 3\n'); return d; };
    const calm = proc('proc-calm', '0.50'), loaded = proc('proc-loaded', '80.00');
    const poll = (n, procDir = calm) => F.ok(old, ['sensor', 'poll', '--name', n], { ...SUP, DEVTEAM_PROC: procDir });
    const declare = (n) => run(['sensor', 'break-glass', `sensor:${n}`, '--because', `${n} is down`]);
    for (const n of Object.keys(sensors)) poll(n);
    const notOutage = /checks show the service answering, not unavailable .*Break glass needs a refused or failed connection, a 5xx, or no answer within 10s or longer/;

    // a healthy deploy moves the version on: the check misses, the service answers 200 throughout. A
    // down to alert on, but no outage
    fs.writeFileSync(file('ver', 'ver'), '1.4.3');
    poll('ver');
    assert.equal(downs('ver').length, 1);
    assert.equal(downs('ver')[0].fail_kind, 'mismatch');
    assert.equal(downs('ver')[0].up_seen, true);
    assert.match(downs('ver')[0].detail, /an alert, not an outage break glass can be declared on/);
    fails(['sensor', 'break-glass', 'sensor:ver', '--because', 'ver is down'], notOutage);
    // and if it then fails outright, the down that began as a mismatch is still no evidence: ask
    fs.writeFileSync(file('down', 'ver'), 'y');
    poll('ver');
    fails(['sensor', 'break-glass', 'sensor:ver', '--because', 'ver is down'], /its down line says the failing checks were a mismatch/);

    // a timeout set near the service's normal latency (1 s, it takes 1.5 s): no outage
    fs.writeFileSync(file('slow', 'tight'), '1500');
    poll('tight');
    assert.equal(downs('tight')[0].fail_kind, 'mismatch');
    fails(['sensor', 'break-glass', 'sensor:tight', '--because', 'tight is down'], notOutage);

    // a 503: an outage, declared
    fs.writeFileSync(file('down', 'five'), 'y');
    poll('five');
    assert.equal(downs('five')[0].fail_kind, 'unavailable');
    let r = declare('five');
    assert.equal(r.status, 0, r.err);
    // a refused connection: the same
    gone.p.kill();
    await new Promise((res) => (gone.p.exitCode !== null || gone.p.signalCode ? res() : gone.p.once('exit', res)));
    poll('refused');
    assert.equal(downs('refused')[0].fail_kind, 'unavailable');
    assert.match(downs('refused')[0].detail, /connection refused/);
    r = declare('refused');
    assert.equal(r.status, 0, r.err);
    // no answer within the kit's default 10 s (both tries), the prober calm: the same
    fs.writeFileSync(file('slow', 'slow'), '11000');
    poll('slow');
    assert.equal(downs('slow')[0].fail_kind, 'unavailable');
    r = declare('slow');
    assert.equal(r.status, 0, r.err);
    // the same timeout while the prober itself is overloaded (load 80 on 4 CPUs) may be the prober's:
    // an alert, never break glass; and the fast 200 that follows closes it
    fs.writeFileSync(file('slow', 'busy'), '11000');
    poll('busy', loaded);
    assert.equal(downs('busy')[0].fail_kind, 'unconfirmed');
    assert.match(downs('busy')[0].detail, /overloaded \(load 80 on 4 CPUs\)/);
    fails(['sensor', 'break-glass', 'sensor:busy', '--because', 'busy is down'], /its timeouts came while this machine was overloaded/);
    // the prober calm again and the service failing outright (503): the down began unconfirmed, so it
    // is still no evidence
    fs.rmSync(file('slow', 'busy'), { force: true });
    fs.writeFileSync(file('down', 'busy'), 'y');
    poll('busy');
    fails(['sensor', 'break-glass', 'sensor:busy', '--because', 'busy is down'], /its timeouts came while this machine was overloaded/);
    fs.rmSync(file('down', 'busy'), { force: true });
    poll('busy', loaded);
    fails(['sensor', 'break-glass', downs('busy')[0].id, '--because', 'busy is down'], /busy is up again/);

    // B M3: a check's timeout or redirect rule changed starts its seen-up history again, so a 503
    // right after is no outage seen up by that check
    sensors.tm = { ...sensors.tm, timeout_s: 12 };
    sensors.fr = { ...sensors.fr, follow_redirects: true };
    settings('tm and fr edited');
    fs.writeFileSync(file('down', 'tm'), 'y');
    fs.writeFileSync(file('down', 'fr'), 'y');
    poll('tm'); poll('fr');
    for (const n of ['tm', 'fr']) {
      assert.equal(downs(n)[0].fail_kind, 'unavailable');
      assert.equal(downs(n)[0].up_seen, false);
      fails(['sensor', 'break-glass', `sensor:${n}`, '--because', `${n} is down`], new RegExp(`${n} was never seen up before o-\\S+ by its current check`));
    }
  } finally { main.p.kill(); gone.p.kill(); F.done(); }
});
