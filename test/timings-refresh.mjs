#!/usr/bin/env node
// Builds test/timings.json, each test file's recorded time, from CI's latest green runs on main, and prints which
// files gained, lost or changed a time. HELP below says when that is due and who does it. Nothing is typed by hand:
// every time is a summary row run.mjs printed in a job's log, read with the GitHub CLI, signed in (it only reads).
//   majors.<N>  the Node major a push to main runs (24): each file's median over the main runs that have it. The
//               others (18, 20, 22): its row in the release check; a file that check did not have takes its Node 24
//               time, and "source" names it
//   files       the largest of all those rows: a file's watchdog is fitted to it, so one slow runner's time counts
// A file of this checkout that no run has gets no time: run.mjs deals it by an estimate and gives it the whole
// watchdog. A time of a file that is not in this checkout goes. The same runs in the same checkout give the same bytes.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const HELP = `usage: node test/timings-refresh.mjs [--last n | --runs id,id,…]
  Writes test/timings.json from the latest green runs on main, and prints which files gained, lost or changed a time.
  --last n         how many test.yml runs on main to take, 1 to 20 (9 when not given), beside the latest release check
  --runs id,id,…   exactly these runs, one of them a release check; the file's "source" has the line that makes it again

It reads about 270 logs, one a second at most, so it takes five minutes or so and about 1,100 of the 5,000 calls an hour
GitHub gives a login. Don't run it again and again: \`git restore test/timings.json\` undoes it.

When a refresh is due: a run on main prints "STALE TIME", or its "unweighed on Node" line names a file.
Who does it: a chore ticket whose touches name test/timings.json exactly (not through a folder or a glob) runs this in
a checkout of main and commits the file. Between refreshes, a ticket whose own test now takes longer may raise that
file's numbers the same way: its touches name test/timings.json exactly, and the time is one its own CI run printed.
A refresh replaces such a number, so run it once main has a green run with that ticket in it.
`;
const LAST = 9, LOOK = 50;
// gh asks GitHub four times for each log, and everyone on the machine shares its 5,000 an hour: logs are read one at a
// time, each started PACE ms or more after the one before.
const PACE = Number(process.env.DEVTEAM_TIMINGS_PACE_MS ?? 1000);
// A push's run of test.yml, and the release check test-stress.yml makes when it is dispatched so. gate: the job that is
// green only when the others were and together ran every test file once; its log says how many files that is.
const KINDS = {
  main: { workflow: 'test.yml', name: 'test', event: 'push', job: 'kit', gate: 'tests', what: 'test.yml run' },
  release: { workflow: 'test-stress.yml', name: 'test-stress', event: 'workflow_dispatch', job: 'release', gate: 'release-check', what: 'release check' },
};
class Refused extends Error {}
const say = (s) => process.stdout.write(`${s}\n`);

const exec = promisify(execFile);
const gh = async (...args) => (await exec('gh', args, { maxBuffer: 1 << 28, timeout: 120000, env: { ...process.env, GH_PROMPT_DISABLED: '1' } })).stdout;
const firstLine = (e) => String(e.stderr || e.message).trim().split('\n')[0];
const limited = (e) => /rate limit/i.test(String(e.stderr));
let started = 0;
async function logText(id) {
  const args = ['run', 'view', '--job', id, '--log'];
  for (let again = true; ; again = false) {
    await new Promise((done) => setTimeout(done, Math.max(0, started + PACE - Date.now())));
    started = Date.now();
    try { return await gh(...args); } catch (e) {
      if (limited(e)) throw new Refused(`GitHub takes no more calls for now: ${firstLine(e)}`);
      if (!again) throw e;
    }
  }
}
const ask = async (...args) => { try { return JSON.parse(await gh(...args)); } catch (e) { throw new Refused(`gh ${args.slice(0, 3).join(' ')} failed: ${firstLine(e)}`); } };

// Why a run can't be used, by what GitHub says of it; null when it can.
function runFault(run, kind) {
  if (run.headBranch !== 'main' || run.event !== kind.event) return `not a ${kind.event} on main (${run.event} on ${run.headBranch})`;
  if (run.status !== 'completed') return `not finished (${run.status})`;
  return run.conclusion === 'success' ? null : `not green (${run.conclusion})`;
}
// Its test jobs, [{ id, name, major }], and its gate job's id; or { fault }.
function jobsOf(run, kind) {
  const named = new RegExp(`^${kind.job} \\((\\d+), (.+)\\)$`);
  const jobs = [];
  for (const j of run.jobs) {
    const m = named.exec(j.name);
    if (!m) continue;
    if (j.conclusion !== 'success') return { fault: `incomplete: ${j.name} is ${j.conclusion || 'unfinished'}` };
    jobs.push({ id: String(j.databaseId), name: j.name, major: m[1] });
  }
  if (!jobs.length) return { fault: `no ${kind.job} jobs` };
  const gate = run.jobs.find((j) => j.name === kind.gate);
  return gate?.conclusion === 'success' ? { jobs, gate: String(gate.databaseId) } : { fault: `incomplete: its ${kind.gate} job is not green` };
}

const SUMMARY = /^summary: (\d+) files?, concurrency \d+$/;
const COVERED = /^Node (\d+): (\d+) files from \d+ jobs, each once$/;
const ROW = /^(test\/\S+\.test\.mjs) {2}(\d+\.\d) {2}(.*)$/;
const textOf = (line) => line.replace(/\r$/, '').replace(/^[^\t]*\t[^\t]*\t\uFEFF?\S+ /, ''); // "<job>\t<step>\t<time> <text>"
// One job's rows, [[file, seconds]], or { fault }: a summary cut short, or a row that did not pass.
function rowsOf(log) {
  const rows = [];
  let promised = 0, inSummary = false;
  for (const line of log.split('\n')) {
    const text = textOf(line);
    const n = SUMMARY.exec(text);
    if (n) { promised += Number(n[1]); inSummary = true; continue; }
    const m = inSummary && ROW.exec(text);
    if (!m) { inSummary = false; continue; }
    if (!/^ok\b/.test(m[3])) return { fault: `${m[1]} ${m[3]}` };
    rows.push([m[1], Number(m[2])]);
  }
  return promised && rows.length === promised ? { rows } : { fault: `${rows.length} summary rows of ${promised}` };
}

// { "<major>": { "<file>": seconds } } of a run, or { fault }.
async function timesOf(run, kind) {
  const { jobs, gate, fault } = jobsOf(run, kind);
  if (fault) return { fault };
  const times = {};
  let bad = null;
  const logOf = async (id, name) => {
    try { return await logText(id); } catch (e) {
      if (e instanceof Refused) throw e;
      bad ??= `incomplete: no log of ${name} (${firstLine(e)})`;
      return null;
    }
  };
  const read = async (job) => {
    const log = await logOf(job.id, job.name);
    if (log === null) return;
    const got = rowsOf(log);
    if (got.fault) { bad ??= `incomplete: ${job.name}: ${got.fault}`; return; }
    const major = (times[job.major] ??= {});
    for (const [f, s] of got.rows) major[f] = Math.max(major[f] ?? 0, s);
  };
  const covered = (await logOf(gate, kind.gate) ?? '').split('\n').map((l) => COVERED.exec(textOf(l))).filter(Boolean);
  for (const job of jobs) if (!bad) await read(job);
  // a log cut before a later summary looks whole, and a job can be missing: each major's files are as many as CI counted
  for (const m of new Set([...Object.keys(times), ...covered.map((c) => c[1])])) {
    const have = Object.keys(times[m] ?? {}).length, want = covered.find((c) => c[1] === m)?.[2] ?? 'an unknown number';
    if (String(have) !== want) bad ??= `incomplete: times of ${have} files on Node ${m}, and its ${kind.gate} job counted ${want}`;
  }
  return bad ? { fault: bad } : { times };
}

const FIELDS = 'databaseId,workflowName,event,headBranch,status,conclusion';
// A run's times, or null with the reason printed.
async function take(run, kind) {
  let fault = runFault(run, kind), times;
  if (!fault) ({ fault, times } = await timesOf(run.jobs ? run : await ask('run', 'view', String(run.databaseId), '--json', `${FIELDS},jobs`), kind));
  say(fault ? `left out: run ${run.databaseId}, ${fault}` : `read: run ${run.databaseId}, a ${kind.what}`);
  return fault ? null : { id: run.databaseId, times };
}
async function latest(kind, want) {
  const got = [];
  for (const run of await ask('run', 'list', '--workflow', kind.workflow, '--branch', 'main', '--event', kind.event, '--limit', String(LOOK), '--json', FIELDS)) {
    if (got.length === want) break;
    const t = await take(run, kind);
    if (t) got.push(t);
  }
  if (got.length < want) throw new Refused(`${got.length} usable ${kind.what}${got.length === 1 ? '' : 's'} among the last ${LOOK} on main, ${want} wanted`);
  return got;
}
async function named(ids) {
  const got = { main: [], release: [] };
  for (const id of ids) {
    const run = await ask('run', 'view', id, '--json', `${FIELDS},jobs`);
    const key = Object.keys(KINDS).find((k) => KINDS[k].name === run.workflowName);
    if (!key) throw new Refused(`run ${id} is of ${run.workflowName}, not test.yml or test-stress.yml`);
    const t = await take(run, KINDS[key]);
    if (!t) throw new Refused(`run ${id} can't be used`);
    got[key].push(t);
  }
  if (!got.main.length || got.release.length !== 1) throw new Refused(`--runs wants one test.yml run or more and one release check, not ${got.main.length} and ${got.release.length}`);
  return got;
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return Math.round((s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2) * 10) / 10; };
const short = (f) => f.slice('test/'.length, -'.test.mjs'.length);
export function build(files, main, release) {
  const runs = [...main].sort((a, b) => b.id - a.id); // newest first, in whatever order they came
  const pushed = [...new Set(runs.flatMap((r) => Object.keys(r.times)))];
  const older = Object.keys(release.times).filter((m) => !pushed.includes(m));
  const out = { files: {}, majors: Object.fromEntries([...pushed, ...older].map((m) => [m, {}])) };
  const borrowed = {};
  for (const f of files) {
    const rows = [];
    const of = (run, m) => { const s = run.times[m]?.[f]; if (s !== undefined) rows.push(s); return s; };
    for (const m of pushed) {
      const xs = runs.map((r) => of(r, m)).filter((s) => s !== undefined);
      if (xs.length) out.majors[m][f] = median(xs);
    }
    const lent = pushed.map((m) => out.majors[m][f]).find((s) => s !== undefined);
    const lacks = [];
    for (const m of older) {
      const s = of(release, m) ?? lent;
      if (s === undefined) continue;
      out.majors[m][f] = s;
      if (release.times[m][f] === undefined) lacks.push(m);
    }
    if (lacks.length) (borrowed[lacks.join(', ')] ??= []).push(short(f));
    if (rows.length) out.files[f] = Math.max(...rows);
  }
  const ids = runs.map((r) => r.id);
  const lent = Object.entries(borrowed).map(([ms, fs_]) => `on ${ms}: ${fs_.join(', ')}`).join('; ') || 'none';
  const source = `node test/timings-refresh.mjs --runs ${[...ids, release.id].join(',')} (each file's wall seconds, from run.mjs's summary rows). majors.${pushed.join(', ')} is the median over the green test.yml runs ${ids.join(', ')} on main, of those that have the file; majors.${older.join(', ')} are the rows of the green release check on main, test-stress.yml run ${release.id}. Files that check did not have take their Node ${pushed.join(', ')} time (named without test/ and .test.mjs): ${lent}. files is the largest of all those rows. run.mjs deals a run on Node N by majors.<N>, and CI fits each file's watchdog to files; a passing file over 1.5 times its time here prints STALE TIME`;
  return { run: String(ids[0]), source, ...out };
}

// Lines for what changed between two such files: [gained, lost, changed], in the files' order.
export function changes(old, now) {
  const all = (t) => ({ files: t?.files ?? {}, ...Object.fromEntries(Object.entries(t?.majors ?? {}).map(([m, v]) => [`Node ${m}`, v ?? {}])) });
  const a = all(old), b = all(now), keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const names = (t) => new Set(Object.values(t).flatMap((v) => Object.keys(v)));
  const was = names(a), is = names(b);
  const s = (x) => (x === undefined ? 'none' : `${x} s`);
  const out = { gained: [], lost: [], changed: [] };
  for (const f of [...new Set([...was, ...is])].sort()) {
    if (!was.has(f)) out.gained.push(`gained: ${f} ${s(b.files[f])}`);
    else if (!is.has(f)) out.lost.push(`lost: ${f} ${s(a.files[f])}`);
    else {
      const d = keys.filter((k) => a[k]?.[f] !== b[k]?.[f]).map((k) => `${k} ${s(a[k]?.[f])} -> ${s(b[k]?.[f])}`);
      if (d.length) out.changed.push(`changed: ${f} ${d.join(', ')}`);
    }
  }
  return out;
}

async function main(argv) {
  if (argv.length === 1 && argv[0] === '--help') { say(HELP.trimEnd()); return 0; }
  const [flag, value = '', ...more] = argv;
  const ids = flag === '--runs' && /^\d+(,\d+)+$/.test(value) ? [...new Set(value.split(','))] : null;
  const last = flag === undefined ? LAST : flag === '--last' && /^\d+$/.test(value) ? Number(value) : 0;
  if (more.length || (!ids && !(last >= 1 && last <= 20))) { process.stderr.write(HELP); return 2; }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  process.chdir(root); // gh takes the repo from the checkout's remote
  const files = fs.readdirSync('test').filter((f) => f.endsWith('.test.mjs')).sort().map((f) => `test/${f}`);
  const got = ids ? await named(ids) : { main: await latest(KINDS.main, last), release: await latest(KINDS.release, 1) };
  const now = build(files, got.main, got.release[0]);
  const to = 'test/timings.json', text = `${JSON.stringify(now, null, 2)}\n`;
  let old = null;
  try { old = JSON.parse(fs.readFileSync(to, 'utf8')); } catch {} // none yet, or cut short: every time is a new one
  fs.writeFileSync(`${to}.part`, text);
  fs.renameSync(`${to}.part`, to);
  const { gained, lost, changed } = changes(old, now);
  for (const l of [...gained, ...lost, ...changed]) say(l);
  const none = files.filter((f) => now.files[f] === undefined);
  if (none.length) say(`no run has: ${none.join(', ')}`);
  say(`${to}: ${Object.keys(now.files).length} files; ${gained.length} gained, ${lost.length} lost, ${changed.length} changed a time`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await main(process.argv.slice(2)); } catch (e) {
    if (!(e instanceof Refused)) throw e;
    process.stderr.write(`timings-refresh.mjs: ${e.message}; test/timings.json is unchanged\n`);
    process.exitCode = 1;
  }
}
