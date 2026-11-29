// Break glass (constitution.md §1, supervisor.md Monitoring): in an outage the kit's sensors opened,
// the supervisor declares break glass and fixes production without asking the owner. A listed
// remediation runs on a decision with no answer, an action the kit doesn't run is logged as an act
// under it, a write to a database names its backup first, the owner is alerted at once and gets a
// report when the outage closes, the declaration ends after its bound, and a correction drops it.
// Run: node test/run.mjs test/break-glass.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write, json } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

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
  const trustRow = () => json(owner(['trust', '--json'])).find((r) => r.class === 'break-glass');
  const alert = () => json(owner(['hello', '--json'])).alert ?? '';
  // a line the sensors would have written (an http sensor's down or up), by the supervisor
  const sensorLine = (kind, name) => {
    const at = new Date().toISOString();
    const id = `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'observation', id, at, by: 'supervisor', source: name, subject: `sensor:${name}`, detector: 'sensor', kind, detail: `${name} is ${kind}`, severity: kind === 'down' ? 4 : 0, valence: kind === 'down' ? -2 : 1, source_key: `sensor:${name}:${kind}:${at}` })}\n`);
    return id;
  };
  try {
    // a probe that sees a fatal exception (severity 4) and a warning (below an outage), and a listed remediation
    const proj = path.join(old, 'docs/devteam/project');
    const outFile = path.join(F.base, 'rem-out');
    write(path.join(proj, 'sensors/errs.mjs'), `console.log(JSON.stringify({ kind: 'exception', fingerprint: 'F1', class: 'Crash', level: 'fatal', count: 3 }));
console.log(JSON.stringify({ kind: 'exception', fingerprint: 'W2', class: 'Deprecation', level: 'warning', count: 1 }));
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
    j.sensors = { errs: { kind: 'probe', probe: 'project/sensors/errs.mjs', triage: { min_level: 'warning' } } };
    j.remediations = { 'restart-web': { kind: 'restart', script: 'project/remediations/restart.mjs', sha, params: { out: outFile }, undo: null } };
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    g(['commit', '-qam', 'settings'], old);
    g(['push', '-q', 'origin', 'main'], old);
    sup(['sensor', 'poll', '--name', 'errs']);
    const pid = sup(['sensor', 'incident', 'F1', '--title', 'web crashing in a loop']).split(':')[0];
    const low = sup(['sensor', 'incident', 'W2', '--title', 'old API calls']).split(':')[0];

    await t.test('the ladder: break-glass starts at rung 3, ceiling 3', () => {
      const row = trustRow();
      assert.ok(row, 'break-glass is on the ladder');
      assert.equal(row.rung, 3);
      assert.equal(row.ceiling, 3);
    });

    await t.test('with no outage, a declare is refused, and nothing it covers goes ahead', () => {
      fails(['sensor', 'break-glass', low, '--because', 'warnings'], /severity \d: break glass is for an outage/);
      fails(['sensor', 'break-glass', 'o-20990101-000000000-nope', '--because', 'x'], /neither an incident nor a sensor's down/);
      fails(['sensor', 'break-glass', 'sensor:web', '--because', 'x'], /sensor:web is not down/);
      fails(['sensor', 'break-glass', pid], /needs --because/);
      fails(['sensor', 'break-glass', pid, '--because', 'x'], /the supervisor does this/, { DEVTEAM_ROLE: 'worker' });
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted web'], /no break glass in force on/);
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web']).status, 3, 'rung 1: ask first');
      assert.doesNotMatch(alert(), /Break glass/);
    });

    let glass;
    await t.test('declaring it on an open outage raises the owner alert at once', () => {
      const said = sup(['sensor', 'break-glass', pid, '--because', 'web restarts in a loop; restart it, pause the health check if it keeps failing']);
      glass = said.split(':')[0];
      const a = get(glass);
      assert.equal(a.class, 'break-glass');
      assert.deepEqual(a.refs, [pid]);
      assert.ok(Math.abs(Date.parse(a.until) - Date.parse(a.at) - 6 * 3600000) < 5000, 'six hours');
      assert.equal(a.rung, 3);
      assert.match(alert(), /^Break glass: the supervisor is fixing web crashing in a loop \(p-\S+\) without asking, until \d\d:\d\d UTC: web restarts in a loop/);
      fails(['sensor', 'break-glass', pid, '--because', 'again'], /break glass is in force on .* until/);
      assert.match(owner(['sensor', 'break-glass']), new RegExp(`${glass}\\s+${pid}\\s+in force until`));
    });

    let d1;
    await t.test('a listed remediation needs no owner answer, and its act is logged under it', () => {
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
      // a decision about something else isn't covered: it names no outage under break glass
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', 'remediation:restart-web', '--', 'restart web']).status, 3);
      // asking about the outage while break glass covers it is the owner's rule broken: warned
      const ask = run(['ask', '--class', 'incident-fix', '--blocks', pid, '--question', 'Fix the crash?', '--recommendation', 'fix it', '--default', 'fix it', '--deadline', '15m', '--stake', '1', '--urgency', '3']);
      assert.match(ask.err, /break glass a-\S+ is in force on .*: decide without --approved instead of asking/);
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
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--', 'fixed the stuck rows'], /a write to a production database needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'other', '--irreversible', '--', 'dropped the cache table'], /an irreversible action needs its backup first/);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', path.join(F.base, 'no-such.dump'), '--restore', 'pg_restore it', '--', 'x'], /doesn't exist: take it first/);
      backupFile = path.join(F.base, 'web.dump');
      fs.writeFileSync(backupFile, '');
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', backupFile, '--restore', 'pg_restore it', '--', 'x'], /is empty/);
      fs.writeFileSync(backupFile, 'PGDMP');
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', backupFile, '--', 'x'], /--backup goes with --restore/);
      fails(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', 'snapshot-123', '--restore', 'restore it in the console', '--', 'x'], /isn't a file on this machine.*--checked/);
      const dw = sup(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', backupFile, '--restore', 'pg_restore -d web web.dump', '--', 'cleared the stuck job rows']).split(':')[0];
      assert.equal(get(dw).backup.at, backupFile);
      assert.match(get(dw).backup.checked, /5 bytes here/);
      const snap = sup(['act', '--break-glass', pid, '--kind', 'db-write', '--backup', 'snapshot-123', '--restore', 'restore it in the console', '--checked', 'render postgres backups list shows snapshot-123', '--', 'ran the data fix']).split(':')[0];
      assert.equal(get(snap).backup.checked, 'render postgres backups list shows snapshot-123');
      assert.match(alert(), /\d+ calls so far/);
      assert.equal(run(['log-check'], {}).status, 0, run(['log-check'], {}).err);
    });

    await t.test('the bound: after six hours it ends, and is declared again with a new reason', () => {
      const d2 = sup(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web again']).split('\n')[0];
      // six hours later: the declaration's own line says it ended a minute ago
      for (const f of fs.readdirSync(logDir).filter((x) => x.startsWith('supervisor-'))) {
        const p = path.join(logDir, f);
        fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${glass}"`) ? JSON.stringify({ ...JSON.parse(l), until: new Date(Date.now() - 60000).toISOString() }) : l)).join('\n'));
      }
      assert.doesNotMatch(alert(), /Break glass/);
      fails(['act', '--break-glass', pid, '--kind', 'restart', '--', 'restarted'], /no break glass in force/);
      fails(['remediate', 'restart-web', '--decision', d2], /no longer in force/);
      assert.equal(run(['decide', '--class', 'production-remediation', '--refs', pid, 'remediation:restart-web', '--', 'restart web']).status, 3, 'without it, ask first');
      fails(['sensor', 'break-glass', pid, '--because', 'web restarts in a loop; restart it, pause the health check if it keeps failing'], /gave that reason already/);
      const again = sup(['sensor', 'break-glass', pid, '--because', 'still crashing after the restart: roll back']).split(':')[0];
      assert.notEqual(again, glass);
      assert.match(alert(), /still crashing after the restart/);
    });

    await t.test('closing the outage writes the owner a report of every call under it', () => {
      const pf = path.join(logDir, fs.readdirSync(logDir).find((x) => x.startsWith('supervisor-')));
      fs.appendFileSync(pf, `${JSON.stringify({ v: 1, op: 'set', type: 'problem', id: pid, at: new Date().toISOString(), by: 'supervisor', status: 'resolved' })}\n`);
      assert.doesNotMatch(alert(), /Break glass/);
      fails(['sensor', 'break-glass', pid, '--because', 'something else'], /is resolved: no outage/);
      sup(['sensor', 'poll', '--name', 'errs']);
      const reports = lines().filter((l) => l.type === 'observation' && l.kind === 'break-glass-report');
      assert.equal(reports.length, 1);
      const [r] = reports;
      assert.equal(r.subject, pid);
      assert.match(r.detail, /web crashing in a loop \(p-\S+\) closed\. Break glass a-\S+ at .*; a-\S+ at .*still crashing/);
      assert.match(r.detail, /ran restart-web/);
      assert.match(r.detail, /health-check: paused the health check/);
      assert.match(r.detail, new RegExp(`db-write: cleared the stuck job rows \\[backup ${backupFile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}; restore: pg_restore`));
      assert.ok(r.refs.includes(glass) && r.refs.includes(pid));
      sup(['sensor', 'break-glass']);
      assert.equal(lines().filter((l) => l.kind === 'break-glass-report').length, 1, 'once');
    });

    await t.test('a sensor down is an outage too; an owner correction drops break glass until they raise it', () => {
      const down = sensorLine('down', 'web');
      const g2 = sup(['sensor', 'break-glass', 'sensor:web', '--because', 'web is down: restart it']).split(':')[0];
      assert.deepEqual(get(g2).refs, [down]);
      const hand = sup(['act', '--break-glass', 'sensor:web', '--kind', 'env', '--', 'set WEB_CONCURRENCY=2']).split(':')[0];
      owner(['correct', hand, '--reason', 'never change env vars without telling me']);
      assert.equal(trustRow().rung, 1);
      assert.doesNotMatch(alert(), /Break glass/, 'the declaration lapsed with it');
      fails(['act', '--break-glass', 'sensor:web', '--kind', 'restart', '--', 'restarted'], /no break glass in force/);
      assert.equal(run(['sensor', 'break-glass', 'sensor:web', '--because', 'web is still down']).status, 3, 'the next declaration asks the owner');
      const q = sup(['ask', '--class', 'break-glass', '--blocks', down, '--question', 'Web is down. Break glass and fix it?', '--recommendation', 'yes', '--no-default', 'only the owner raises it again', '--stake', '1', '--urgency', '3']).split('\n')[0];
      owner(['answer', q, 'yes', '--autonomy', '3']);
      sup(['sensor', 'break-glass', 'sensor:web', '--because', 'web is still down, after the owner raised it again']);
      sensorLine('up', 'web');
      sup(['sensor', 'break-glass']);
      const r = lines().filter((l) => l.kind === 'break-glass-report' && l.subject === down);
      assert.equal(r.length, 1, 'the sensor came up: its report');
      assert.match(r[0].detail, /env: set WEB_CONCURRENCY=2/);
    });
  } finally { F.done(); }
});
