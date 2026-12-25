// kit-1202: what recurring-failures's test files share; each importer is its own process and gets its own copy.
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
const FX = path.join(kit, '..', '..', 'test', 'fixtures', 'recurring');
const DASH = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, 'dashboard.json'), 'utf8'));
const J = JSON.stringify;

const check = (extra = {}) => ({ kind: 'check', title: 'A check', what: 'runs on a schedule', every: '1d', run: 'true', ...extra });
const iso = (ms) => new Date(ms).toISOString();
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;

// A fixture: main holds these jobs, committed three days back (the schedule starts then).
function setup(name, jobs) {
  const F = monoFixture(`rf-${name}`);
  const { old } = F;
  const g = (args) => execFileSync('git', args, { cwd: old, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }).trim();
  write(path.join(old, JOBS), `${JSON.stringify(jobs, null, 2)}\n`);
  g(['add', '-A']);
  const back = iso(Date.now() - 3 * DAY);
  execFileSync('git', ['commit', '-qm', 'main: jobs'], { cwd: old, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, env: { ...process.env, GIT_COMMITTER_DATE: back, GIT_AUTHOR_DATE: back } });
  g(['push', '-q', 'origin', 'main']);
  g(['fetch', '-q', 'origin']);
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const env = (extra = {}) => { const e = { ...F.env(SUP), ...extra }; delete e.DEVTEAM_TICKET; return e; };
  const dt = (args, extra = {}) => { const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(extra), encoding: 'utf8', timeout: T_OUT }); return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim(), text: `${r.stdout ?? ''}\n${r.stderr ?? ''}` }; };
  const ok = (args, extra) => { const r = dt(args, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.text}`); return r.out; };
  const logDir = path.join(old, RUN, 'log');
  const allLines = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const obs = (kind, name) => allLines().filter((l) => l.type === 'observation' && l.kind === kind && (!name || l.subject === `recurring:${name}`)).sort((a, b) => a.at.localeCompare(b.at));
  // a line as `by` would have written it at ms, in its writer's file
  let n = 0;
  const hand = (by, o, ms) => {
    const t = iso(ms + (n++ % 1000));
    const id = o.id ?? `${{ observation: 'o', act: 'a', knowledge: 'k', ticket: 't' }[o.type]}-${stamp(t)}-${by}`;
    const file = ['owner', 'supervisor'].includes(by) ? `${by}-${t.slice(0, 7)}.jsonl` : `${by}.jsonl`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, file), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: t, by }));
    return id;
  };
  // a run line: `at` is when it was written; its start is at less seconds
  const addRun = (name, { slot, at, status = 'pass', by = 'supervisor', detector = 'recurring', seconds = 0, excerpt = `${status} output`, key = true }) => hand(by, {
    type: 'observation', source: 'recurring', kind: 'recurring-run', subject: `recurring:${name}`, ...(detector ? { detector } : {}), detail: `${name}: ${status}`, severity: 0, valence: 0,
    ...(key ? { source_key: `recurring:${name}:${slot}:hand${n}` } : {}), run: { status, slot, seconds, excerpt },
  }, typeof at === 'number' ? at : Date.parse(at));
  const due = () => JSON.parse(ok(['recurring', 'due', '--json']));
  const dueOf = (name) => due().checks.find((c) => c.name === name);
  const metrics = () => JSON.parse(ok(['metrics', '--json']));
  const finding = (kind, subject) => metrics().findings.filter((f) => f.kind === kind && (!subject || f.subject === subject));
  const data = () => JSON.parse(ok(['dashboard-data']));
  // main's jobs changed by a plain commit, pushed (now, or dated at ms)
  const onMain = (fn, ms = Date.now()) => {
    const file = path.join(old, JOBS);
    const jobsNow = JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
    fn(jobsNow);
    write(file, `${JSON.stringify(jobsNow, null, 2)}\n`);
    g(['add', '-A']);
    execFileSync('git', ['commit', '-qm', 'main: jobs change'], { cwd: old, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, env: { ...process.env, GIT_COMMITTER_DATE: iso(ms), GIT_AUTHOR_DATE: iso(ms) } });
    g(['push', '-q', 'origin', 'main']);
    g(['fetch', '-q', 'origin']);
  };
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
  return { ...F, g, DT, env, dt, ok, allLines, obs, hand, addRun, due, dueOf, metrics, finding, data, onMain, registerYes };
}

// The consumed contract's shapes, copied from test/recurring-contract.test.mjs (REGISTERED { qid, at } or
// null since kit-168's contract commit), so a later contract change shows here as a failure; schemaErrors is
// cut from the kit's own source.
const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const schemaErrors = new Function(`${/\nconst asList = .*\n/.exec(SRC)[0]}${/\nfunction schemaErrors\(schema, value, where\) \{[\s\S]*?\n\}\n/.exec(SRC)[0]}; return schemaErrors;`)();
const ISO = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$';
const str = { type: 'string' };
const time = { type: 'string', pattern: ISO };
const closed = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const REGISTERED = { type: ['object', 'null'], properties: { qid: { type: 'string', pattern: '^q-' }, at: time }, required: ['qid', 'at'], additionalProperties: false };
const PEEK_SHAPE = closed({
  name: str,
  entry: { type: 'object', properties: { kind: { enum: ['check', 'chore'] }, title: str, what: str, every: str, registered: REGISTERED }, required: ['kind', 'title', 'what', 'every', 'registered'] },
  runs: { type: 'array', maxItems: 20, items: closed({ status: { enum: ['pass', 'fail', 'error', 'started', 'done', 'nothing', 'abandoned'] }, at: time, slot: time, seconds: { type: ['number', 'null'], minimum: 0 }, excerpt: { type: ['string', 'null'], maxLength: 200 }, ref: { type: ['string', 'null'], minLength: 1 } }) },
});

// One fixture per group, made on its first test's first use and removed after the file; a group's
// tests run in order, each asserting one check, so a red line is always that check's own.
const made = [];
after(() => { for (const F of made) try { F.done(); } catch {} });
const group = (make) => { let v = null; return () => { if (!v) { v = make(); made.push(v); } return v; }; };

export { check, closed, DASH, DAY, FX, group, HOUR, iso, ISO, J, PEEK_SHAPE, REGISTERED, RUN, schemaErrors, setup, str, T_OUT, time };
