// The fixture behind test/chore-records-e2e.test.mjs (kit-180): a home with a bare origin and forge
// "git" (test/lib/kit-1202-next-moves-goal-rows.mjs's project), and the few things the stories need
// that no kit command does for a test: commits and a PR text dated days back, a clock for the log
// (the kit has none to set, so the log's lines are moved back instead, and only their times change),
// a ticket's landing on main (project()'s merge: a commit with merge's subject; the kit's own merge of a
// ticket needs that ticket's whole records), and waiting out a setting's short window. Every other step is a real kit command: the owner's with no role, the supervisor's
// with DEVTEAM_ROLE=supervisor.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { json, write } from '../../lib/kit.mjs';
import { moveErrors, project } from '../../lib/kit-1202-next-moves-goal-rows.mjs';
import { cliRead } from '../../lib/cli-source.mjs';

export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const H = 3600000;
export const D = 24 * H;
export const PROJ = 'docs/devteam/project';
const LOG = 'docs/devteam/run/log';
const T_ID = /\bt-\d{8}-\d{9}-[a-z0-9-]+/;
const iso = (ms) => new Date(ms).toISOString();
export const sleep = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

export function home(name, settings = {}) {
  const P = project(name, settings);
  const { F } = P;
  const { old, g } = F;
  const logDir = path.join(old, LOG);
  const C = {
    P, F, old, g,
    run: (args, env = {}) => F.run(old, args, { ...SUP, ...env }),
    ok: (args, env = {}) => { const r = C.run(args, env); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out.trim(); },
    owner: (args, env = {}) => { const r = F.run(old, args, env); assert.equal(r.status, 0, `owner ${args.join(' ')}: ${r.err || r.out}`); return r.out; },
    // a refused command: its words, and not one decision, act or question line added
    no: (args, re) => {
      const before = C.records();
      const r = C.run(args);
      assert.notEqual(r.status, 0, `${args.join(' ')} is refused; it said: ${r.out}`);
      assert.match(r.err, re);
      assert.deepEqual(C.records(), before, `${args.join(' ')} wrote nothing`);
    },
    records: () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((f) => f.endsWith('.jsonl')).sort().flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n')).filter((l) => /"type":"(decision|act|question)"/.test(l)),
    tick: () => C.ok(['observe-metrics']),
    moves: () => json(C.ok(['moves', '--json'])).moves,
    chore: (slug, ms = C.moves()) => ms.filter((m) => m.subject === `chore:${slug}`),
    one: (slug, ms = C.moves()) => {
      const xs = C.chore(slug, ms);
      assert.equal(xs.length, 1, `chore:${slug} has one move: ${JSON.stringify(xs)}`);
      assert.deepEqual(moveErrors(xs[0]), [], `fits next-move@1: ${JSON.stringify(xs[0])}`);
      return xs[0];
    },
    findings: (kind) => json(C.ok(['metrics', '--json'])).findings.filter((f) => f.kind === kind),
    q: (id) => json(C.ok(['questions', '--id', id, '--json']))[0],
    thread: (title) => (C.owner(['thread', 'new', '--title', title, '--', `${title}, please`]).match(T_ID) ?? assert.fail(`a thread id for ${title}`))[0],
    // a commit on chore-<slug>'s worktree (chore start made it), dated daysAgo back
    commit: (slug, files, daysAgo = 0) => {
      const wt = path.join(old, '.worktrees', `chore-${slug}`);
      for (const [f, text] of Object.entries(files)) write(path.join(wt, f), text);
      const at = iso(Date.now() - daysAgo * D);
      execFileSync('git', ['add', '-A'], { cwd: wt });
      execFileSync('git', ['commit', '-qm', `chore-${slug}: work`], { cwd: wt, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
    },
    // forge git's PR text for a branch: its path, and its time (the file's mtime) set daysAgo back
    prFile: (branch) => path.join(old, 'docs/devteam/run/pr', `${branch}.md`),
    prAge: (branch, daysAgo) => { const t = new Date(Date.now() - daysAgo * D); fs.utimesSync(C.prFile(branch), t, t); },
    // The clock: every log line's time moved back by ms, as if it had all happened that much earlier;
    // a dated writer file (owner-YYYY-MM.jsonl, supervisor-…) is written again by each line's month.
    back: (ms) => {
      // every line but its time, before and after: the clock moves times, and nothing else
      const rest = () => fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean)).map((l) => { const { at, ...o } = JSON.parse(l); return JSON.stringify(o); }).sort();
      const before = rest();
      const out = new Map();
      for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
        const m = /^([a-z][a-z0-9-]*)-(\d{4}-\d{2})\.jsonl$/.exec(f);
        const moved = cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => {
          const o = JSON.parse(l);
          if (typeof o.at === 'string') o.at = iso(Date.parse(o.at) - ms);
          return o;
        });
        fs.rmSync(path.join(logDir, f));
        for (const o of moved) {
          const name2 = m && ['supervisor', 'owner'].includes(m[1]) ? `${m[1]}-${o.at.slice(0, 7)}.jsonl` : f;
          if (!out.has(name2)) out.set(name2, []);
          out.get(name2).push(o);
        }
      }
      for (const [f, os] of out) fs.writeFileSync(path.join(logDir, f), `${os.sort((x, y) => x.at.localeCompare(y.at)).map((o) => JSON.stringify(o)).join('\n')}\n`);
      assert.deepEqual(rest(), before, 'the clock changed only the lines\' times');
      fs.rmSync(path.join(old, 'docs/devteam/run/cache'), { recursive: true, force: true });
    },
  };
  return C;
}
