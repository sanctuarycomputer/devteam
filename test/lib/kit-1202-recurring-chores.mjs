// kit-1202: what recurring-chores's test files share; each importer is its own process and gets its own copy.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { kit, line, monoFixture, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const PROJ = 'docs/devteam/project';
const JOBS = `${PROJ}/recurring.json`;
const RUN = 'docs/devteam/run';
const T_OUT = 120000;
const DAY = 86400000;
const HOUR = 3600000;
const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const J = JSON.stringify;
const iso = (ms) => new Date(ms).toISOString();
const ymd = (ms) => iso(ms).slice(0, 10).replace(/-/g, '');
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;

const chore = (extra = {}) => ({ kind: 'chore', title: 'A chore', what: 'done on a schedule', every: '1d', by: 'supervisor', prompt: 'Tidy the branches.\nSay what you removed.', ...extra });
const wchore = (extra = {}) => chore({ by: 'worker', title: 'A worker chore', component: 'ops', touches: ['ops/**'], done_when: ['the chore is done'], prompt: 'Bump the pins in ops/.', ...extra });

// The consumed contract's shapes (C5), as test/recurring-failures.test.mjs copies them from
// test/recurring-contract.test.mjs; schemaErrors is cut from the kit's own source.
const schemaErrors = new Function(`${/\nconst asList = .*\n/.exec(SRC)[0]}${/\nfunction schemaErrors\(schema, value, where\) \{[\s\S]*?\n\}\n/.exec(SRC)[0]}; return schemaErrors;`)();
const ISO = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$';
const str = { type: 'string' };
const time = { type: 'string', pattern: ISO };
const closed = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const REGISTERED = { type: ['object', 'null'], properties: { qid: { type: 'string', pattern: '^q-' }, at: time }, required: ['qid', 'at'], additionalProperties: false };

// A fixture: each job asked and answered Yes, its landing act at reg, then main holds the jobs, committed
// at reg (T.q: each job's qid). forge github with a gh first on PATH that answers `pr list` from
// gh-prs.json in the fixture (and logs every call) when gh is true.
function setup(name, jobs, { gh = false, reg = NOW - 10 * DAY } = {}) {
  const F = monoFixture(`rc-${name}`);
  const { old } = F;
  const g = (args, cwd = old) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }).trim();
  const bin = path.join(F.base, 'bin');
  const ghPrs = path.join(F.base, 'gh-prs.json');
  const ghLog = path.join(F.base, 'gh-calls.log');
  if (gh) {
    F.edit((j) => { j.forge = 'github'; });
    g(['commit', '-qam', 'forge github']);
    g(['push', '-q', 'origin', 'main']);
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(ghPrs, '{}\n');
    // pr list --head <branch>: that branch's PRs from gh-prs.json ({ "<branch>": [ … ] }), [] for any other
    fs.writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}\nconst fs = require('fs');\nconst a = process.argv.slice(2);\nfs.appendFileSync(${J(ghLog)}, a.join(' ') + '\\n');\nif (a[0] !== 'pr' || a[1] !== 'list') process.exit(1);\nconst map = JSON.parse(fs.readFileSync(${J(ghPrs)}, 'utf8'));\nconst h = a[a.indexOf('--head') + 1];\nprocess.stdout.write(JSON.stringify(map[h] ?? []));\n`, { mode: 0o755 });
  }
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const env = (extra = {}) => { const e = { ...F.env(SUP), ...(gh ? { PATH: `${bin}${path.delimiter}${process.env.PATH}` } : {}), ...extra }; delete e.DEVTEAM_TICKET; return e; };
  const dt = (args, extra = {}) => { const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(extra), encoding: 'utf8', timeout: T_OUT }); return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim(), text: `${r.stdout ?? ''}\n${r.stderr ?? ''}` }; };
  const ok = (args, extra) => { const r = dt(args, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.text}`); return r.out; };
  const logDir = path.join(old, RUN, 'log');
  const allLines = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const runLines = (name) => allLines().filter((l) => l.type === 'observation' && l.kind === 'recurring-run' && l.subject === `recurring:${name}`).sort((a, b) => a.at.localeCompare(b.at));
  const ticketsOf = (name) => allLines().filter((l) => l.type === 'ticket' && l.op === 'new' && new RegExp(`-recurring-${name}$`).test(l.id));
  let n = 0;
  // a line as `by` would have written it at ms, in its writer's file
  const hand = (by, o, ms) => {
    const t = iso(ms + (n++ % 1000));
    const id = o.id ?? `${{ observation: 'o', act: 'a', ticket: 't' }[o.type]}-${stamp(t)}-${by}`;
    const file = ['owner', 'supervisor'].includes(by) ? `${by}-${t.slice(0, 7)}.jsonl` : `${by}.jsonl`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, file), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: t, by }));
    return id;
  };
  // a chore's run line (started, nothing, abandoned), as by wrote it at ms
  const addLine = (name, { status = 'started', slot, ref, at, by = 'supervisor', detector = 'recurring', detail = `${name}: ${status}` }) => hand(by, {
    type: 'observation', source: 'recurring', kind: 'recurring-run', subject: `recurring:${name}`, ...(detector ? { detector } : {}), detail, severity: 0, valence: 0,
    source_key: `recurring:${name}:${slot}:${status}:${ref}:${n}`, run: { status, slot, ref },
  }, at);
  // a merge-chore act landing the chore branch ref at ms, as merge --chore writes it
  const mergeChore = (ref, ms) => hand('supervisor', { type: 'act', class: 'merge-chore', what: `merged ${ref} at ${'0'.repeat(40)}`, refs: [ref], reversible: false }, ms);
  // a job registered through an answered recurring-edit question and its landing act, dated at ms
  const registerYes = (name, entry, ms) => {
    const q = /q-[0-9]+-[0-9]+-supervisor/.exec(ok(['ask', '--class', 'recurring-edit', '--question', `Should I add the job ${name}?`, '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: { [name]: entry } })]))?.[0];
    assert.ok(q, 'the question was asked');
    const ownerEnv = { ...F.env() };
    delete ownerEnv.DEVTEAM_ROLE;
    delete ownerEnv.DEVTEAM_TICKET;
    const r = spawnSync(process.execPath, [DT, 'answer', q, 'Yes'], { cwd: old, env: ownerEnv, encoding: 'utf8', timeout: T_OUT });
    assert.equal(r.status, 0, r.stderr);
    hand('supervisor', { type: 'act', class: 'merge-chore', what: 'merged chore-recurring', refs: ['chore-recurring'], approved_by: q, reversible: true }, ms);
    return q;
  };
  const metrics = () => JSON.parse(ok(['metrics', '--json']));
  const finding = (kind, name) => metrics().findings.filter((f) => f.kind === kind && f.subject === `recurring:${name}`);
  const data = () => JSON.parse(ok(['dashboard-data']));
  const entryOf = (name) => data().upkeep.recurring.entries.find((e) => e.name === name) ?? null;
  const peek = (name) => JSON.parse(ok(['peek', 'recurring', name, '--json']));
  const prs = (map) => fs.writeFileSync(ghPrs, `${JSON.stringify(map)}\n`);
  const ghCalls = () => (fs.existsSync(ghLog) ? cliRead(fs.readFileSync, fs, ghLog, 'utf8').split('\n').filter(Boolean) : []);
  // Upkeep's hold, set as the owner (no DEVTEAM_ROLE)
  const hold = (mode) => {
    const ownerEnv = { ...F.env() };
    delete ownerEnv.DEVTEAM_ROLE;
    delete ownerEnv.DEVTEAM_TICKET;
    // only a fleet move holds Upkeep (it is never paused, the owner's 2026-11-30 ruling): park and drain
    // are a move of that kind, and run ends the move
    for (const s of mode === 'run' ? [['fleet', 'resume']] : [['fleet', 'resume'], ['fleet', mode, '--move', '--reason', 'a test']]) {
      const r = spawnSync(process.execPath, [DT, ...s, '--owner'], { cwd: old, env: ownerEnv, encoding: 'utf8', timeout: T_OUT });
      assert.equal(r.status, 0, `${s.join(' ')}: ${r.stderr}`);
    }
  };
  const q = {};
  for (const [n, e] of Object.entries(jobs)) q[n] = registerYes(n, e, reg);
  write(path.join(old, JOBS), `${JSON.stringify(jobs, null, 2)}\n`);
  g(['add', '-A']);
  execFileSync('git', ['commit', '-qm', 'main: jobs'], { cwd: old, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, env: { ...process.env, GIT_COMMITTER_DATE: iso(reg), GIT_AUTHOR_DATE: iso(reg) } });
  g(['push', '-q', 'origin', 'main']);
  g(['fetch', '-q', 'origin']);
  return { ...F, q, g, DT, env, dt, ok, allLines, runLines, ticketsOf, hand, addLine, mergeChore, registerYes, metrics, finding, data, entryOf, peek, prs, ghCalls, hold };
}

// One fixture per group, made on its first use and removed after the file; a group's tests run in order.
const made = [];
after(() => { for (const F of made) try { F.done(); } catch {} });
const group = (make) => { let v = null; return () => { if (!v) { v = make(); made.push(v); } return v; }; };
const NOW = Date.now();

export { chore, closed, DAY, group, HOUR, iso, ISO, J, JOBS, NOW, PROJ, REGISTERED, schemaErrors, setup, SRC, str, time, wchore, ymd };
