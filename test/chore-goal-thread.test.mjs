// A chore's goal and its thread (kit-176; designs/recurring-checks-and-chores-under-upkeep.md, "A
// chore's goal and owner"): every chore move names its goal (chore.goal: the first goal in its
// chore-start --for refs, else upkeep), status prints it, a t- ref in --for must be a thread in the
// log, a chore whose named threads are all resolved is the supervisor's "Land it or close it" (row
// C2, after C1, before C3), and resolving such a thread says the chore is still open, by its title.
// A fixture project with real branches, local and on its bare origin; the dashboard on a free port.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { dashboardOnFreePort, json, line, write } from './lib/kit.mjs';
import { moveErrors, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const iso = (ms) => new Date(ms).toISOString();
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const T_ID = /\bt-\d{8}-\d{9}-[a-z0-9-]+/;
const STILL_OPEN = (title) => `${title} is still open; the supervisor will land it or close it`;

function chores(name) {
  const P = project(name);
  const { F } = P;
  const { old, g } = F;
  const gitAt = (args, cwd, at) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}) } }).trim();
  const C = {
    P, F, old, g,
    // chore-<slug> with one commit past main, made agoH hours ago, no worktree
    branch: (slug, { agoH = 2, msg = `chore-${slug}: ${slug} work` } = {}) => {
      const dir = path.join(F.base, `mk-${slug}`);
      g(['worktree', 'add', '-q', '-b', `chore-${slug}`, dir, 'main'], old);
      fs.writeFileSync(path.join(dir, `${slug}.md`), `${slug}\n`);
      gitAt(['add', '-A'], dir);
      gitAt(['commit', '-qm', msg], dir, iso(Date.now() - agoH * H));
      g(['worktree', 'remove', '--force', dir], old);
      return g(['rev-parse', `chore-${slug}`], old);
    },
    run: (args, extra = {}) => F.run(old, args, { ...SUP, ...extra }),
    owner: (args) => F.run(old, args, {}),
    tick: () => { const r = C.run(['observe-metrics']); assert.equal(r.status, 0, `observe-metrics: ${r.err || r.out}`); },
    moves: () => { const r = C.run(['moves', '--json']); assert.equal(r.status, 0, r.err); return json(r.out).moves; },
    one: (slug, ms = C.moves()) => {
      const xs = ms.filter((m) => m.subject === `chore:${slug}`);
      assert.equal(xs.length, 1, `chore:${slug} has exactly one move: ${JSON.stringify(xs)}`);
      assert.deepEqual(moveErrors(xs[0]), [], JSON.stringify(xs[0]));
      return xs[0];
    },
    findings: (start) => { const r = C.run(['metrics', '--json']); assert.equal(r.status, 0, r.err); return json(r.out).findings.filter((f) => String(f.subject).startsWith(start)).map((f) => ({ kind: f.kind, subject: f.subject })); },
    // a thread the owner starts, now
    thread: (title) => { const r = C.owner(['thread', 'new', '--title', title, '--', `${title}, please`]); assert.equal(r.status, 0, r.err); return (r.out.match(T_ID) ?? assert.fail(`a thread id in: ${r.out}`))[0]; },
    resolve: (T, ...more) => { const r = C.owner(['thread', 'resolve', T, ...more]); assert.equal(r.status, 0, `thread resolve: ${r.err}`); return r.out; },
    reopen: (T) => { const r = C.owner(['thread', 'reopen', T]); assert.equal(r.status, 0, r.err); },
    // a line as the kit writes it, agoMs ago, in its writer's month file
    hand: (o, agoMs, by = 'owner') => {
      const d = new Date(Date.now() - agoMs);
      const id = o.id ?? `${{ thread: 't', question: 'q', message: 'm', goal: 'g' }[o.type] ?? 'a'}-${stamp(d)}-${by}`;
      const dir = path.join(old, 'docs/devteam/run/log');
      fs.mkdirSync(dir, { recursive: true });
      // the supervisor and the owner write a file a month; a session, one file of its own
      fs.appendFileSync(path.join(dir, ['supervisor', 'owner'].includes(by) ? `${by}-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
      return id;
    },
    // forge git's PR text for chore-<slug>
    pr: (slug) => write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# ${slug}\n\nA chore.\n`),
  };
  return C;
}

test('kit-176: chore.goal is the first goal in --for, else upkeep; status prints it', async (t) => {
  const C = chores('cgt-goal');
  const { P } = C;
  const G1 = P.ready('First goal', { source: 'none' });
  const G2 = P.ready('Second goal', { source: 'none' });
  const T = C.thread('Fix the README');

  await t.test('A1: a chore with no record is Upkeep\'s', () => {
    C.branch('bare');
    C.tick();
    assert.equal(C.one('bare').chore.goal, 'upkeep');
  });

  await t.test('A2: the first goal id in its refs, as goal:<id> or a bare id; refs with no goal give upkeep', () => {
    C.branch('two');
    C.branch('bareid');
    C.branch('nogoal');
    C.run(['chore', 'adopt', 'two', '--what', 'Two goals', '--for', `${T},goal:${G2},goal:${G1}`]);
    C.run(['chore', 'adopt', 'bareid', '--what', 'A bare id', '--for', G1]);
    C.run(['chore', 'adopt', 'nogoal', '--what', 'Only a thread', '--for', T]);
    C.tick();
    const ms = C.moves();
    assert.equal(C.one('two', ms).chore.goal, G2, 'the first goal named, after the thread');
    assert.equal(C.one('bareid', ms).chore.goal, G1, 'a bare goal id');
    assert.equal(C.one('nogoal', ms).chore.goal, 'upkeep', 'a thread is no goal');
  });

  await t.test('A2b: Upkeep\'s own goal id, bare or as goal:<id>, gives upkeep', () => {
    const U = C.hand({ type: 'goal', kind: 'upkeep', title: 'Upkeep' }, 60000, 'supervisor');
    C.branch('upid');
    C.branch('upref');
    C.run(['chore', 'adopt', 'upid', '--what', 'By its id', '--for', `${U},goal:${G1}`]);
    C.run(['chore', 'adopt', 'upref', '--what', 'By goal:', '--for', `goal:${U},goal:${G1}`]);
    C.branch('upword');
    C.run(['chore', 'adopt', 'upword', '--what', 'By the word', '--for', `upkeep,goal:${G1}`]);
    C.tick();
    const ms = C.moves();
    assert.equal(C.one('upid', ms).chore.goal, 'upkeep', 'its bare id');
    assert.equal(C.one('upref', ms).chore.goal, 'upkeep', 'goal:<its id>');
    assert.equal(C.one('upword', ms).chore.goal, 'upkeep', 'a bare upkeep');
  });

  await t.test('A3: status prints each chore with its goal and its next move', () => {
    const r = C.run(['status']);
    assert.equal(r.status, 0, r.err);
    const lines = r.out.split('\n');
    const i = lines.findIndex((l) => /^chore\s+two\b/.test(l));
    assert.ok(i >= 0, `a chore line for two in:\n${r.out}`);
    assert.match(lines[i], new RegExp(`Two goals\\s+goal ${G2}$`));
    assert.match(lines[i + 1], /^\s+next: supervisor {2}Open its PR/);
    assert.ok(lines.some((l) => /^chore\s+bare\b.*goal upkeep$/.test(l)), 'an unrecorded chore: goal upkeep');
  });
});

test('kit-176: chore start and chore adopt take a t- ref only for a thread in the log', async (t) => {
  const C = chores('cgt-refs');
  const T = C.thread('Tidy the docs');
  const ghost = 't-20261101-000000000-owner';
  const acts = () => C.run(['log', '--type', 'act', '--json']).out;

  await t.test('A4: a thread in the log is taken, by start and by adopt', () => {
    const r = C.run(['chore', 'start', 'withthread', '--what', 'Tidy the docs', '--for', T]);
    assert.equal(r.status, 0, r.err);
    C.branch('adopted');
    const a = C.run(['chore', 'adopt', 'adopted', '--for', `goal:upkeep,${T}`]);
    assert.equal(a.status, 0, a.err);
  });

  await t.test('A5: any other t- ref is refused, and nothing is written or made', () => {
    const before = acts();
    const s = C.run(['chore', 'start', 'ghosted', '--for', ghost]);
    assert.notEqual(s.status, 0, 'start refuses a thread not in the log');
    assert.match(s.err, new RegExp(`${ghost}.*no thread`));
    assert.ok(!fs.existsSync(path.join(C.old, '.worktrees/chore-ghosted')), 'no worktree made');
    C.branch('ghost2');
    const a = C.run(['chore', 'adopt', 'ghost2', '--for', `goal:upkeep,t-nonsense`]);
    assert.notEqual(a.status, 0, 'adopt refuses a t- ref that is no thread id');
    assert.match(a.err, /t-nonsense.*no thread/);
    // a ticket's id is its own slug, so a t- id can be in the log and be no thread
    const k = C.hand({ type: 'ticket', id: 't-900-tidy', title: 'Tidy' }, 60000, 'supervisor');
    assert.equal(json(C.run(['log', '--type', 'ticket', '--json']).out).filter((x) => x.id === k).length, 1, 'the ticket is in the log');
    const b = C.run(['chore', 'adopt', 'ghost2', '--for', k]);
    assert.notEqual(b.status, 0, 'adopt refuses a t- id that is a ticket');
    assert.match(b.err, /t-900-tidy.*no thread/);
    assert.equal(acts(), before, 'no chore-start act written');
  });
});

test('kit-176: row C2, Land it or close it, once every thread named in --for is resolved', async (t) => {
  const C = chores('cgt-c2');
  const { old } = C;

  await t.test('A6: a resolved thread: the supervisor lands it or closes it, since the resolve; covered as C4 was', () => {
    const T = C.thread('Swap the logo');
    C.branch('logo', { agoH: 3 });
    C.run(['chore', 'adopt', 'logo', '--what', 'Swap the logo', '--for', T]);
    const M = C.hand({ type: 'message', to: 'supervisor', kind: 'blocked', text: 'chore-logo needs its PR.' }, 60000, 'kit-9-helper');
    C.tick();
    const c4 = C.one('logo');
    assert.equal(c4.move, 'open-pr', 'thread open: C4');
    assert.deepEqual(c4.covered_by, [{ kind: 'unanswered-message', subject: M }]);
    C.resolve(T, '--outcome', 'the new logo is in');
    const at = json(C.owner(['thread', 'show', T, '--json']).out).resolved_at;
    const m = C.one('logo');
    assert.equal(m.move, 'land-or-close');
    assert.equal(m.words, 'Land it or close it');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, at, 'since the thread\'s resolved_at');
    assert.equal(m.command, 'chore pr logo --title "Swap the logo", or chore drop logo --reason "…"');
    assert.deepEqual(m.ref, { kind: 't', id: T });
    assert.deepEqual(m.covered_by, c4.covered_by, 'C4\'s covered_by');
    assert.equal(m.chore.goal, 'upkeep');
  });

  await t.test('A7: with an open PR the command is merge --chore', () => {
    const T = C.thread('Fix a typo');
    C.branch('typo', { agoH: 3 });
    C.run(['chore', 'adopt', 'typo', '--what', 'Fix a typo', '--for', T]);
    C.pr('typo');
    C.tick();
    assert.equal(C.one('typo').move, 'merge-chore', 'thread open: C3');
    C.resolve(T);
    const m = C.one('typo');
    assert.equal(m.move, 'land-or-close');
    assert.equal(m.command, 'merge --chore typo, or chore drop typo --reason "…"');
  });

  await t.test('A8: two threads: C2 waits while either is open, then is since the later resolve', () => {
    const Ta = C.thread('Part one');
    const Tb = C.thread('Part two');
    C.branch('both', { agoH: 3 });
    C.run(['chore', 'adopt', 'both', '--what', 'Both parts', '--for', `${Ta},${Tb}`]);
    C.tick();
    C.resolve(Tb);
    assert.equal(C.one('both').move, 'open-pr', 'one still open: C4');
    C.resolve(Ta);
    const m = C.one('both');
    assert.equal(m.move, 'land-or-close');
    const at = (T) => json(C.owner(['thread', 'show', T, '--json']).out).resolved_at;
    assert.equal(m.since, [at(Ta), at(Tb)].sort().at(-1), 'the latest resolve');
    assert.deepEqual(m.ref, { kind: 't', id: Ta });
  });

  await t.test('A9: reopening the thread puts the chore back on C4', () => {
    const T = C.thread('Again');
    C.branch('again', { agoH: 3 });
    C.run(['chore', 'adopt', 'again', '--what', 'Again', '--for', T]);
    C.tick();
    C.resolve(T);
    assert.equal(C.one('again').move, 'land-or-close');
    C.reopen(T);
    assert.equal(C.one('again').move, 'open-pr');
    C.resolve(T);
    const m = C.one('again');
    assert.equal(m.move, 'land-or-close', 'resolved again');
    assert.equal(m.since, json(C.owner(['thread', 'show', T, '--json']).out).resolved_at, 'since its latest resolve, not its first');
  });

  await t.test('A10: C1 comes first: an owner question blocking the chore holds it, resolved thread or not', () => {
    const T = C.thread('Ask first');
    C.branch('asked', { agoH: 3 });
    C.run(['chore', 'adopt', 'asked', '--what', 'Ask first', '--for', T]);
    const O = C.P.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the ask came from']).split('\n')[0].trim();
    const q = C.run(['ask', '--question', 'Land chore-asked now?', '--recommendation', 'yes', '--class', 'merge-chore', '--approves', 'chore-asked', '--reasons', 'owner-only', '--stake', '3', '--urgency', '2', '--from', O]);
    assert.equal(q.status, 0, q.err);
    C.tick();
    C.resolve(T);
    const m = C.one('asked');
    assert.equal(m.move, 'answer-question', 'C1 before C2');
    assert.equal(m.holder, 'owner');
  });

  await t.test('A11: past next_move_owed_minutes, uncovered, it raises move-owed on chore:<slug>', () => {
    const T = C.hand({ type: 'thread', title: 'Long ago' }, 3 * H);
    C.hand({ type: 'thread', op: 'set', id: T, status: 'resolved', outcome: null }, 2 * H);
    C.branch('owed', { agoH: 4 });
    C.run(['chore', 'adopt', 'owed', '--what', 'Long ago', '--for', T]);
    C.tick();
    const m = C.one('owed');
    assert.equal(m.move, 'land-or-close');
    assert.equal(m.flag, 'owed');
    assert.deepEqual(C.findings('chore:owed '), [{ kind: 'move-owed', subject: `chore:owed land-or-close:${T}` }]);
  });

  await t.test('A12: a chore naming no thread, or a thread id not in the log, stays on C3/C4', () => {
    C.branch('plain', { agoH: 3 });
    C.run(['chore', 'adopt', 'plain', '--what', 'Plain']);
    C.branch('oldref', { agoH: 3 });
    C.hand({ type: 'act', class: 'chore-start', what: 'An old record', refs: ['chore-oldref', 't-20261101-000000000-owner'], reversible: true }, 60000, 'supervisor');
    C.tick();
    assert.equal(C.one('plain').move, 'open-pr');
    assert.equal(C.one('oldref').move, 'open-pr');
    assert.ok(fs.existsSync(old));
  });
});

test('kit-176: resolving a thread an open chore names says the chore is still open, by its title', async (t) => {
  const C = chores('cgt-resolve');
  const T = C.thread('Rename the docs page');
  C.branch('rename', { agoH: 3 });
  C.run(['chore', 'adopt', 'rename', '--what', 'Rename the docs page', '--for', T]);
  const T2 = C.thread('Accept me');
  C.branch('accept', { agoH: 3, msg: 'chore-accept: the accepted change' });
  C.run(['chore', 'adopt', 'accept', '--for', T2]);

  await t.test('A13: the owner\'s resolve prints one line, the title and never the slug', () => {
    const out = C.resolve(T, '--outcome', 'renamed');
    assert.ok(out.split('\n').includes(STILL_OPEN('Rename the docs page')), out);
    assert.ok(!/chore-rename|\brename is still/.test(out), 'never the slug');
  });

  await t.test('A14: --accept prints it too; a chore with no --what is named by its tip\'s subject', () => {
    const r = C.run(['thread', 'ready', T2, '--outcome', 'accepted']);
    assert.equal(r.status, 0, r.err);
    const at = json(C.owner(['thread', 'show', T2, '--json']).out).ready.at;
    const out = C.resolve(T2, '--accept', `--at=${at}`);
    assert.ok(out.split('\n').includes(STILL_OPEN('the accepted change')), out);
  });

  await t.test('A15: no line for a thread no open chore names (none, dropped, merged, or no branch)', () => {
    const T3 = C.thread('Nothing behind it');
    assert.ok(!/still open/.test(C.resolve(T3)), 'no chore names it');
    const T4 = C.thread('Dropped behind it');
    C.branch('dropme', { agoH: 3 });
    C.run(['chore', 'adopt', 'dropme', '--what', 'Dropped one', '--for', T4]);
    C.run(['chore', 'drop', 'dropme', '--reason', 'not wanted']);
    assert.ok(!/still open/.test(C.resolve(T4)), 'its chore is dropped');
    const T7 = C.thread('Merged behind it');
    C.branch('mergeme', { agoH: 3 });
    C.run(['chore', 'adopt', 'mergeme', '--what', 'Merged one', '--for', T7]);
    C.g(['merge', '-q', '--no-ff', '-m', 'merge chore-mergeme', 'chore-mergeme'], C.old);
    C.g(['push', '-q', 'origin', 'main'], C.old);
    assert.ok(!/still open/.test(C.resolve(T7)), 'its chore is merged');
    const T8 = C.thread('No branch behind it');
    C.hand({ type: 'act', class: 'chore-start', what: 'Never pushed', refs: ['chore-nobranch', T8], reversible: true }, 60000, 'supervisor');
    assert.ok(!/still open/.test(C.resolve(T8)), 'its chore has no branch anywhere');
  });

  await t.test('A15b: one line a chore in slug order, a chore only on origin too, each by its latest record', () => {
    const T9 = C.thread('Several behind it');
    const other = C.thread('Moved to this one');
    for (const slug of ['zed', 'moved', 'abe']) C.branch(slug, { agoH: 3 });
    for (const [slug, what] of [['zed', 'Zed work'], ['moved', 'Moved work'], ['abe', 'Abe work']]) assert.equal(C.run(['chore', 'adopt', slug, '--what', what, '--for', T9]).status, 0);
    assert.equal(C.run(['chore', 'adopt', 'moved', '--what', 'Moved work', '--for', other]).status, 0);
    C.g(['push', '-q', 'origin', 'chore-abe'], C.old);
    C.g(['branch', '-q', '-D', 'chore-abe'], C.old);
    assert.deepEqual(C.resolve(T9).split('\n').filter((l) => /is still open/.test(l)), [STILL_OPEN('Abe work'), STILL_OPEN('Zed work')]);
  });

  await t.test('A16: the dashboard\'s resolve and accept routes answer with the same words', async () => {
    const T5 = C.thread('From the page');
    C.branch('page', { agoH: 3 });
    C.run(['chore', 'adopt', 'page', '--what', 'From the page', '--for', T5]);
    const T6 = C.thread('Accepted on the page');
    C.branch('pageaccept', { agoH: 3 });
    C.run(['chore', 'adopt', 'pageaccept', '--what', 'Accepted on the page', '--for', T6]);
    assert.equal(C.run(['thread', 'ready', T6, '--outcome', 'done']).status, 0);
    const at = json(C.owner(['thread', 'show', T6, '--json']).out).ready.at;
    const { dash, port } = await dashboardOnFreePort(C.old, C.F.env({}));
    try {
      const own = `http://127.0.0.1:${port}`;
      const post = (name, body) => fetch(`${own}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: own }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      const r = await post('thread-resolve', { id: T5, outcome: 'done' });
      const j = await r.json();
      assert.equal(r.status, 200, JSON.stringify(j));
      assert.ok(j.out.split('\n').includes(STILL_OPEN('From the page')), j.out);
      const a = await post('thread-accept', { id: T6, at });
      const ja = await a.json();
      assert.equal(a.status, 200, JSON.stringify(ja));
      assert.ok(ja.out.split('\n').includes(STILL_OPEN('Accepted on the page')), ja.out);
    } finally { await dash.stop(); }
  });
});

test('kit-176: supervisor.md says to start a thread\'s chore --for its thread id', () => {
  const md = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/process/supervisor.md', import.meta.url), 'utf8');
  assert.match(md, /when a thread's work is a chore, start it with `--for <thread id>`/, 'A17: supervisor.md says to start it --for <thread id>');
});

test('kit-1391: a chore with no --what is titled by its newest commit past main that is no merge', async (t) => {
  const C = chores('cgt-merge-tip');
  // works on chore-<slug> in a throwaway worktree: fn(git in it, commit a file there)
  const on = (slug, fn) => {
    const dir = path.join(C.F.base, `on-${slug}`);
    C.g(['worktree', 'add', '-q', dir, `chore-${slug}`], C.old);
    const git = (...a) => C.g(a, dir);
    const commit = (name, msg) => { fs.writeFileSync(path.join(dir, `${name}.md`), `${name}\n`); git('add', '-A'); git('commit', '-qm', msg); return git('rev-parse', 'HEAD'); };
    fn(git, commit);
    C.g(['worktree', 'remove', '--force', dir], C.old);
  };
  const subjectOf = (slug) => C.g(['log', '-1', '--format=%s', `chore-${slug}`], C.old);
  // the title on the tick's chore move, and in the thread's resolve line
  const titled = (slug, title) => {
    const T = C.thread(`For ${slug}`);
    assert.equal(C.run(['chore', 'adopt', slug, '--for', T]).status, 0);
    C.tick();
    const move = C.one(slug).title;
    const said = C.resolve(T).split('\n').filter((l) => /is still open/.test(l));
    return { move, said, want: { move: title, said: [STILL_OPEN(title)] } };
  };

  await t.test('B1: main merged into the chore: its newest own commit, in the resolve line and the chore facts', () => {
    C.branch('mtip', { agoH: 3, msg: 'chore-mtip: the first change' });
    on('mtip', (git, commit) => {
      commit('mtip-2', 'chore-mtip: the newest change');
      git('checkout', '-q', '--detach', 'main');
      const m = commit('landed', 'landed on main since');
      C.g(['merge', '-q', '--ff-only', m], C.old);
      C.g(['push', '-q', 'origin', 'main'], C.old);
      git('checkout', '-q', 'chore-mtip');
      git('merge', '-q', '--no-ff', '-m', "Merge branch 'main' into chore-mtip", 'main');
    });
    assert.equal(subjectOf('mtip'), "Merge branch 'main' into chore-mtip", 'the tip is the merge');
    const { want, ...got } = titled('mtip', 'the newest change');
    assert.equal(got.move, want.move, 'the chore facts');
    assert.deepEqual(got.said, want.said, 'the resolve line');
  });

  await t.test('B2: a merge of commits this clone\'s main lacks: still the chore\'s own commit, not main\'s', () => {
    C.branch('ahead', { agoH: 3, msg: 'chore-ahead: its own change' });
    on('ahead', (git, commit) => {
      git('checkout', '-q', '--detach', 'main');
      const m = commit('unfetched', 'landed on main, not fetched here');
      git('checkout', '-q', 'chore-ahead');
      git('merge', '-q', '--no-ff', '-m', "Merge branch 'main' into chore-ahead", m);
    });
    const { want, ...got } = titled('ahead', 'its own change');
    assert.deepEqual(got, want);
  });

  await t.test('B3: the chore merged into a checkout of main: the commit on the merge\'s other side', () => {
    C.branch('side', { agoH: 3, msg: 'chore-side: the side change' });
    on('side', (git) => {
      const work = git('rev-parse', 'HEAD');
      git('reset', '-q', '--hard', 'main');
      git('merge', '-q', '--no-ff', '-m', 'Merge the side change', work);
    });
    assert.equal(subjectOf('side'), 'Merge the side change', 'the tip is the merge');
    const { want, ...got } = titled('side', 'the side change');
    assert.deepEqual(got, want);
  });
});

test('kit-1391: chore start on an open branch whose worktree is gone keeps its --what and --for', async (t) => {
  const C = chores('cgt-restart');
  const G1 = C.P.ready('A goal', { source: 'none' });
  const ok = (...args) => { const r = C.run(args); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`); return r.out; };
  // chore-<slug>'s chore-start records, oldest first, as [what, ...refs past the branch]
  const records = (slug) => json(ok('log', '--type', 'act', '--json')).filter((a) => a.class === 'chore-start' && a.refs[0] === `chore-${slug}`).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((a) => [a.what, ...a.refs.slice(1)]);
  const last = (slug, n) => { const rs = records(slug); assert.equal(rs.length, n, `${n} records: ${JSON.stringify(rs)}`); return rs.at(-1); };

  await t.test('B4: with no flags: the title, the goal and the thread, on the move and in the resolve line', () => {
    const T = C.thread('Keep me');
    C.branch('keep', { agoH: 3 });
    ok('chore', 'adopt', 'keep', '--what', 'Keep the words', '--for', `${T},goal:${G1}`);
    ok('chore', 'start', 'keep');
    assert.deepEqual(last('keep', 2), ['Keep the words', T, `goal:${G1}`]);
    C.tick();
    const m = C.one('keep');
    assert.deepEqual([m.title, m.chore.goal, m.chore.for], ['Keep the words', G1, [T, `goal:${G1}`]]);
    assert.ok(C.resolve(T).split('\n').includes(STILL_OPEN('Keep the words')));
    assert.equal(C.one('keep').move, 'land-or-close');
  });

  await t.test('B5: a flag given wins, and the other is kept', () => {
    const T = C.thread('Old thread');
    for (const slug of ['newwhat', 'newfor']) {
      C.branch(slug, { agoH: 3 });
      ok('chore', 'adopt', slug, '--what', 'Old words', '--for', T);
    }
    ok('chore', 'start', 'newwhat', '--what', 'New words');
    assert.deepEqual(last('newwhat', 2), ['New words', T], '--what wins, --for kept');
    ok('chore', 'start', 'newfor', '--for', `goal:${G1}`);
    assert.deepEqual(last('newfor', 2), ['Old words', `goal:${G1}`], '--for wins, --what kept');
  });

  await t.test('B6: the kit\'s own words are no --what: a chore adopted without one is still titled by its commit', () => {
    const T = C.thread('No words');
    C.branch('nowords', { agoH: 3, msg: 'chore-nowords: what it did' });
    ok('chore', 'adopt', 'nowords', '--for', T);
    ok('chore', 'start', 'nowords');
    assert.deepEqual(last('nowords', 2), ['started chore-nowords', T]);
    C.tick();
    assert.equal(C.one('nowords').title, 'what it did');
  });

  await t.test('B7: after its branch merged, a start carries nothing over', () => {
    const T = C.thread('Merged since');
    C.branch('landed', { agoH: 3 });
    ok('chore', 'adopt', 'landed', '--what', 'Landed words', '--for', T);
    C.g(['merge', '-q', '--no-ff', '-m', 'merge chore-landed', 'chore-landed'], C.old);
    C.g(['push', '-q', 'origin', 'main'], C.old);
    ok('chore', 'start', 'landed');
    assert.deepEqual(last('landed', 2), ['started chore-landed']);
  });

  await t.test('B8: --fresh after a drop carries nothing over; a restart of that chore keeps its words, not the old tip', () => {
    const T = C.thread('Dropped since');
    const tip = C.branch('fresh', { agoH: 3 });
    ok('chore', 'adopt', 'fresh', '--what', 'Dropped words', '--for', T);
    ok('chore', 'drop', 'fresh', '--reason', 'not wanted');
    const bare = C.branch('barefresh', { agoH: 3 });
    ok('chore', 'adopt', 'barefresh', '--what', 'Dropped words', '--for', T);
    ok('chore', 'drop', 'barefresh', '--reason', 'not wanted');
    ok('chore', 'start', 'barefresh', '--fresh');
    assert.deepEqual(last('barefresh', 2), [`started chore-barefresh; fresh from main; old tip ${bare}`], 'neither the words nor the thread');
    const wt = ok('chore', 'start', 'fresh', '--fresh', '--what', 'Fresh words').trim();
    assert.deepEqual(last('fresh', 2), [`Fresh words; fresh from main; old tip ${tip}`]);
    fs.writeFileSync(path.join(wt, 'fresh-2.md'), 'fresh\n');
    C.g(['add', '-A'], wt);
    C.g(['commit', '-qm', 'chore-fresh: again'], wt);
    C.g(['worktree', 'remove', '--force', wt], C.old);
    ok('chore', 'start', 'fresh');
    assert.deepEqual(last('fresh', 3), ['Fresh words']);
  });
});
