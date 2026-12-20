// kit-1202: what next-moves-findings's test files share; each importer is its own process and gets its own copy.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { fleetFixture, hasTmux, json, sessionOf, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const FROM = new URL('../next-moves-findings.test.mjs', import.meta.url).href;

const here = path.dirname(fileURLToPath(FROM));
const DT = path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');
const SRC = cliRead(fs.readFileSync, fs, DT, 'utf8');

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const first = (s) => s.split('\n')[0].trim();
const MOVE_KINDS = ['move-owed', 'move-stalled', 'no-next-move'];
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

// moveFindings(moves, raised, now), alone: the function's own text from devteam.mjs, run in an
// empty context, so it can use nothing but its arguments and the language's own globals
function loadMoveFindings() {
  const i = SRC.indexOf('\nfunction moveFindings(');
  assert.ok(i >= 0, 'devteam.mjs defines moveFindings');
  const j = SRC.indexOf('\n}\n', i);
  const fn = vm.runInContext(`${SRC.slice(i, j + 2)}\n;moveFindings`, vm.createContext({}));
  // its arrays are the context's own: plain JSON again, so deepEqual compares values
  return (...a) => JSON.parse(JSON.stringify(fn(...a)));
}
// a move as next-move@1 has it, for the function alone
const move = (o) => ({ subject: 'goal:g-1', move: 'ask-goal-met', words: 'Ask you whether it is met', holder: 'supervisor', ref: null, title: 'A goal', since: new Date(Date.now() - 2 * 3600000).toISOString(), command: 'ask --class goal-met --goal g-1 --recommendation yes', covered_by: [], quiet: null, via: null, flag: 'owed', rung: 1, ...o });

// A fixture project, with the settings given added to its settings block, and the steps the tests
// take on it through the CLI (as test/next-moves-ticket-rows.test.mjs has them).
function project(name, settings = {}) {
  const F = fleetFixture(`nmf-${name}`);
  const { old, ok, g } = F;
  if (Object.keys(settings).length) {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "git", ${Object.entries(settings).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}`));
    g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  }
  const sup = (args) => ok(old, args, SUP);
  const owner = (args) => ok(old, args);
  const origin = first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']));
  let prio = 0;
  const P = {
    F, sup, owner,
    gappy: (title) => first(sup(['goal', 'add', '--title', title, '--from', origin])),
    defined: (title, { source = 'owner', check = 'cat gaps.txt', target = 0 } = {}) => {
      const measure = source === 'owner' ? ['--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', `Does ${title} hold?`]
        : source === 'none' ? ['--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down']
          : ['--measure', 'gaps', '--target', String(target), '--unit', 'gaps', '--direction', 'down', '--source', source, '--check', check];
      const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, ...measure, '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', String(++prio), '--from', origin]));
      if (source === 'repo') sup(['goal', 'reading', G, '--run']);
      return G;
    },
    ready: (title, opts = {}) => {
      const G = P.defined(title, opts);
      const ms = opts.source === 'repo' ? [{ title: 'all of it', target: opts.target ?? 0, preconditions: [1, 2], tickets: 2 }] : [{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }];
      if (opts.source !== 'none') sup(['goal', 'set', G, '--milestones', JSON.stringify(ms)]);
      owner(['goal', 'decide', G, 'approve', '--force']);
      return G;
    },
    feature: (slug, G) => sup(['feature', 'add', slug, '--json', JSON.stringify({ title: `Feature ${slug}`, goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: `${slug.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]),
    ticket: (id, feature, extra = {}) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'], ...extra })]),
    merge: (id) => {
      sleep(1005 - (Date.now() % 1000));
      g(['commit', '-q', '--allow-empty', '-m', `${id}: landed`], old);
      g(['push', '-q', 'origin', 'main'], old);
    },
    onMain: (file, text) => { write(path.join(old, file), text); g(['add', '-A'], old); g(['commit', '-qm', file], old); g(['push', '-q', 'origin', 'main'], old); },
    // a window for a session in the fixture's own tmux server (an agent stand-in: not a shell), so
    // the kit reads it as alive; false where there is no tmux
    window: (win) => {
      if (!hasTmux) return false;
      const s = sessionOf(old, `nmf-${name}`);
      const tmux = (args) => spawnSync('tmux', args, { env: F.env({}), encoding: 'utf8' });
      const r = tmux(['has-session', '-t', `=${s}`]).status === 0 ? tmux(['new-window', '-d', '-t', `=${s}:`, '-n', win, 'sleep 600']) : tmux(['new-session', '-d', '-s', s, '-n', win, 'sleep 600']);
      assert.equal(r.status, 0, r.stderr);
      return true;
    },
    planner: (f, G) => {
      g(['checkout', '-q', '-b', `plan/${f}`], old);
      write(path.join(old, `docs/devteam/project/log/plan-${f}.jsonl`), `${JSON.stringify({ v: 1, type: 'feature', op: 'new', id: f, title: `Feature ${f}`, goals: [G], stories: [{ id: 'PL-S1', text: 'it works', release: 'v1.0.0' }], at: new Date().toISOString(), by: `plan-${f}` })}\n`);
      g(['add', '-A', `docs/devteam/project/log/plan-${f}.jsonl`], old);
      g(['commit', '-qm', `plan ${f}`], old);
      g(['checkout', '-q', 'main'], old);
    },
    ask: (args) => first(sup(['ask', ...args])),
    phase: (id, to, extra = []) => ok(old, ['phase', to, ...extra], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id }),
    moves: () => json(ok(old, ['moves', '--json'])).moves,
    move: (subject) => P.moves().find((m) => m.subject === subject) ?? assert.fail(`${subject} has a move`),
    metrics: () => json(ok(old, ['metrics', '--json'])),
    // the move findings metrics raises now, set aside ones included
    raised: () => { const m = P.metrics(); return [...m.findings, ...m.acknowledged].filter((x) => MOVE_KINDS.includes(x.kind)); },
    // the move findings raised on one move's subject
    on: (subject, all = P.raised()) => all.filter((x) => String(x.subject).startsWith(`${subject} `)),
  };
  projects.push(P);
  return P;
}

export { here, loadMoveFindings, move, MOVE_KINDS, project, sleep, SRC };
