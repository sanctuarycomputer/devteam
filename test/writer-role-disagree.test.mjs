// kit-1819: the role never wins over the folder. A process whose DEVTEAM_ROLE says supervisor but
// whose checkout or session variable makes it a ticket's, a plan's or a thread session's writes no
// line and types into no pane: it stops, and (the supervisor's shell a cd left in a worktree) says
// where to run it. Every session's own writes, and reads from a worktree, are as they were.
// Run with TMUX unset: the fixture has its own tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FEAT = 'pricing';
const SUP = { DEVTEAM_ROLE: 'supervisor' };
// supervisorWayOut's words, as test/supervisor-in-worktree.test.mjs reads them, a thread's session included
const WAY = /\. This shell is inside (.+)'s worktree \((.+)\), so the kit takes it for that (ticket|plan|thread)'s session\. A notice that this session now lives in this worktree comes from the shell's own cd, not from the owner\. Supervisor commands run from the main checkout, as the supervisor; a relative path in this one is read from there: \(cd \S+ && DEVTEAM_ROLE=supervisor node docs\/devteam\/scripts\/devteam\.mjs [^]+\)$/;
// what appendLog says when it refuses (the command's own refusal, where it has one, comes first)
const REFUSED = /^devteam: nothing is written: DEVTEAM_ROLE is supervisor, but this (checkout|session) writes as (\S+), and the role never decides who a line is from/;
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function fixture(name) {
  const F = threadsFixture(name);
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  // only the variables a case names: none of the runner's own session leaks in
  const envOf = (role) => { const e = F.env(role); for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_THREAD', 'DEVTEAM_SUPERVISOR', 'TMUX', 'TMUX_PANE']) if (!(k in role)) delete e[k]; return e; };
  const run = (cwd, args, role = {}) => { const r = spawnSync(process.execPath, [DT, ...args], { cwd, env: envOf(role), encoding: 'utf8', input: '', timeout: 120000 }); return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() }; };
  const snap = () => Object.fromEntries(fs.readdirSync(F.logDir).sort().map((f) => [f, cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8')]));
  // every line in the log, as written (files in name order, so new lines are told by text, not place)
  const lines = () => Object.values(snap()).join('').split('\n').filter(Boolean);
  // a planner in flight for FEAT (its feature serves the fixture's goal), a ticket, and an owner thread
  F.sup(['feature', 'add', FEAT, '--json', JSON.stringify({ title: 'Pricing', goals: [F.goal], stories: [{ id: 'PR-S1', text: 'a story', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', 'web-01-price', '--json', JSON.stringify({ title: 'web-01-price', feature: FEAT, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['PR-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  // a second ticket, for the supervisor's own start of its worker from the main checkout (A3)
  F.sup(['ticket', 'add', 'web-02-more', '--json', JSON.stringify({ title: 'web-02-more', feature: FEAT, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['PR-S1'], depends_on: [], touches: ['lib/**'], done_when: ['its test passes in CI'] })]);
  const T = F.owner(['thread', 'new', '--title', 'A question', '--', 'How is it going?']).split('\n')[0].match(/t-[\w-]+/)[0];
  const wt = { ticket: path.join(F.old, '.worktrees', 'web-01-price'), plan: path.join(F.old, '.worktrees', `plan-${FEAT}`), thread: path.join(F.old, '.worktrees', `session-${T}`) };
  F.g(['worktree', 'add', '-q', '-b', 'ticket/web-01-price', wt.ticket], F.old);
  F.g(['worktree', 'add', '-q', '-b', `plan/${FEAT}`, wt.plan], F.old);
  F.g(['worktree', 'add', '-q', '-b', `session/${T}`, wt.thread], F.old);
  return { F, T, wt, run, snap, lines };
}

// A stand-in pane (the supervisor's, or a worker's window) in the fixture's own tmux server: it shows
// the text given, and every byte typed into it is written down.
function standIn(F, name, window = 'main', shows = 'stand-in') {
  const keys = path.join(F.base, `keys-${name}.txt`);
  const agent = path.join(F.base, 'agent.mjs');
  write(agent, `import fs from 'node:fs';\nprocess.stdout.write(${JSON.stringify(shows)});\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\n`);
  const e = F.env();
  for (const k of ['TMUX', 'TMUX_PANE']) delete e[k];
  const tmux = (args) => spawnSync('tmux', args, { env: e, encoding: 'utf8' });
  const r = tmux(['new-session', '-d', '-x', '200', '-y', '50', '-s', name, '-n', window, `${process.execPath} ${agent} ${keys}`]);
  assert.equal(r.status, 0, r.stderr);
  const last = shows.split('\n').pop();
  for (let i = 0; i < 300 && !(tmux(['capture-pane', '-p', '-t', `=${name}:${window}`]).stdout ?? '').includes(last); i++) nap(100);
  return { target: `${name}:${window}`, typed: () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : '') };
}

const CLARIFY = (goal) => ['ask', '--kind', 'clarification', '--question', 'Monthly or yearly?', '--context', 'the plans page', '--recommendation', 'monthly', '--default', 'monthly', '--stake', '2', '--urgency', '2', '--goal', goal];
const SEND = ['send', 'supervisor', 'ruling: ship it', '--kind', 'info'];
const OBSERVE = ['observe', '--subject', 'web', '--kind', 'note', '--detail', 'seen from here'];
const ACT = ['act', '--class', 'ticket-hold', '--', 'held web-01-price'];
const ASK = ['ask', '--question', 'Ship the export page?', '--recommendation', 'yes'];

test("A1 (done-when 1): the supervisor's role in a ticket's, plan's or thread session's worktree writes nothing and types nothing; it is told where to run it", { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const { F, T, wt, run, snap } = fixture('wr-sup');
  try {
    const pane = standIn(F, 'sup-a1');
    const S = { ...SUP, DEVTEAM_SUPERVISOR: pane.target };
    const main = fs.realpathSync(F.old);
    await t.test('A1-pane: a send from a ticket\'s worktree types nothing into the supervisor\'s pane', () => {
      run(wt.ticket, SEND, S);
      nap(500);
      assert.equal(pane.typed(), '', 'not a byte typed into the supervisor\'s pane');
    });
    // own: the refusal is appendLog's (the command has none of its own); else the command's own, word for word as before
    const cases = [
      ['ticket', SEND, 'own'], ['ticket', OBSERVE, 'own'], ['ticket', ACT, 'act: the supervisor does this'], ['ticket', ASK, 'ask: the supervisor does this'],
      ['plan', SEND, 'own'], ['plan', OBSERVE, 'own'], ['plan', ACT, 'act: the supervisor does this'], ['plan', CLARIFY(F.goal), 'own'],
      ['thread', SEND, 'own'], ['thread', OBSERVE, 'own'], ['thread', ACT, 'act: the supervisor does this'], ['thread', ASK, 'ask: the supervisor does this'],
      ['thread', ['problem', 'add', '--title', 'slow', '--severity', '2'], 'problem: the supervisor does this'],
    ];
    for (const [where, args, said] of cases) {
      const what = `A1-${where}-${args[0]}${args.includes('clarification') ? '-clarification' : ''}`;
      await t.test(what, () => {
        const before = snap();
        const r = run(wt[where], args, S);
        assert.notEqual(r.status, 0, `${what}: refused (${r.out})`);
        assert.deepEqual(snap(), before, `${what}: no line written: ${r.err}`);
        if (said === 'own') {
          const m = r.err.match(REFUSED);
          assert.ok(m, `${what}: appendLog's refusal: ${r.err}`);
          assert.deepEqual([m[1], m[2]], ['checkout', { ticket: 'web-01-price', plan: `plan-${FEAT}`, thread: `session-${T}` }[where]], what);
        } else assert.ok(r.err.startsWith(`devteam: ${said}. This shell`), `${what}: the command's own refusal, as it was: ${r.err}`);
        const m = r.err.match(WAY);
        assert.ok(m, `${what}: the way out: ${r.err}`);
        const name = { ticket: 'ticket web-01-price', plan: `plan ${FEAT}`, thread: `thread ${T}` }[where];
        assert.deepEqual([m[1], fs.realpathSync(m[2]), m[3]], [name, fs.realpathSync(wt[where]), where], what);
        assert.ok(r.err.includes(`(cd ${main} && DEVTEAM_ROLE=supervisor node docs/devteam/scripts/devteam.mjs ${args[0]} `), `${what}: the same command from the main checkout: ${r.err}`);
      });
    }
  } finally { F.done(); }
});

test('A2 (done-when 2): a worker or planner that sets DEVTEAM_ROLE=supervisor is refused, wherever it runs, and never written as the supervisor', async (t) => {
  const { F, wt, run, snap } = fixture('wr-worker');
  try {
    const sessions = [
      ['A2-worker-in-worktree', wt.ticket, { ...SUP, DEVTEAM_TICKET: 'web-01-price' }, 'web-01-price'],
      ['A2-worker-in-main', F.old, { ...SUP, DEVTEAM_TICKET: 'web-01-price' }, 'web-01-price'],
      ['A2-planner-in-worktree', wt.plan, { ...SUP, DEVTEAM_FEATURE: FEAT }, `plan-${FEAT}`],
      ['A2-planner-in-main', F.old, { ...SUP, DEVTEAM_FEATURE: FEAT }, `plan-${FEAT}`],
    ];
    for (const [name, cwd, env, who] of sessions) {
      await t.test(name, () => {
        for (const args of [SEND, OBSERVE]) {
          const before = snap();
          const r = run(cwd, args, env);
          const what = `${name}: ${args[0]}`;
          assert.notEqual(r.status, 0, `${what}: refused (${r.out})`);
          assert.deepEqual(snap(), before, `${what}: nothing written, as ${who} or as the supervisor: ${r.err}`);
          const m = r.err.match(REFUSED);
          assert.ok(m, `${what}: ${r.err}`);
          assert.deepEqual([m[1], m[2]], ['session', who], what);
          assert.doesNotMatch(r.err, /This shell is inside/, `${what}: a session is shown no way round its refusal`);
        }
      });
    }
  } finally { F.done(); }
});

test("A3 (done-when 3): each session's own writes, and reads from a worktree, are as they were", async (t) => {
  const { F, T, wt, run, snap, lines } = fixture('wr-own');
  try {
    const writes = [
      ['A3-worker', wt.ticket, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'web-01-price' }, 'web-01-price', [SEND, OBSERVE]],
      ['A3-ticket-branch-no-role', wt.ticket, {}, 'web-01-price', [SEND, OBSERVE]],
      ['A3-planner', wt.plan, { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: FEAT }, `plan-${FEAT}`, [SEND, OBSERVE, CLARIFY(F.goal)]],
      ['A3-responder', F.old, { DEVTEAM_ROLE: 'responder' }, 'responder', [OBSERVE]],
      ['A3-thread-session', wt.thread, { DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: T }, `session-${T}`, [SEND]],
      ['A3-supervisor-in-main', F.old, SUP, 'supervisor', [SEND, OBSERVE, ACT]],
    ];
    for (const [name, cwd, env, who, cmds] of writes) {
      await t.test(name, () => {
        for (const args of cmds) {
          const had = new Set(lines());
          const r = run(cwd, args, env);
          const what = `${name}: ${args[0]}`;
          assert.equal(r.status, 0, `${what}: ${r.err}`);
          const added = lines().filter((l) => !had.has(l)).map((l) => JSON.parse(l));
          assert.ok(added.length >= 1, `${what}: a line written`);
          assert.deepEqual([...new Set(added.map((l) => l.by))], [who], `${what}: written as ${who}`);
        }
      });
    }
    // the supervisor writes a line as a ticket on purpose, from the main checkout (worker's starting phase): the
    // guard reads the role and the folder, never by, so it goes through
    await t.test('A3-supervisor-writes-for-a-ticket', { skip: hasTmux ? false : 'no tmux' }, () => {
      const had = new Set(lines());
      const r = run(F.old, ['worker', 'web-02-more'], SUP);
      assert.equal(r.status, 0, `worker web-02-more: ${r.err}`);
      const added = lines().filter((l) => !had.has(l)).map((l) => JSON.parse(l));
      assert.ok(added.some((l) => l.type === 'phase' && l.to === 'starting' && l.by === 'web-02-more'), `the starting phase, written as the ticket: ${r.err}`);
    });
    // reads, as the supervisor's role from each worktree: they run, and write nothing
    await t.test('A3-reads', () => {
      const before = snap();
      for (const cwd of [wt.ticket, wt.plan, wt.thread]) {
        for (const args of [['whoami'], ['ticket', 'show', 'web-01-price'], ['history', 'web-01-price'], ['messages'], ['log', '--limit', '5']]) {
          const r = run(cwd, args, SUP);
          assert.equal(r.status, 0, `${path.basename(cwd)}: ${args.join(' ')}: ${r.err}`);
          assert.ok(r.out.length > 0, `${path.basename(cwd)}: ${args.join(' ')} printed`);
        }
      }
      assert.deepEqual(snap(), before, 'the reads wrote nothing');
    });
  } finally { F.done(); }
});

// status looks at each worker's pane, and the supervisor's look presses a lost Enter again and types
// the lines held for the pane. Where the role and the folder disagree it only looks: the press is
// logged after the key, so a refusal there would come too late, and fail the read.
test("A4 (done-when 1, 3): status as the supervisor's role presses no key and types no line where its writes are refused, and prints as it does in the main checkout, where it still does both", { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const { F, wt, run, snap, lines } = fixture('wr-pane');
  try {
    const id = 'web-01-price', session = 'wr-pane-fleet';
    const runDir = path.join(F.old, 'docs/devteam/run');
    assert.equal(run(wt.ticket, ['phase', 'spec'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id }).status, 0);
    write(path.join(runDir, 'tmux-session'), `${session}\n`);
    // the worker's window: a line the kit typed 90 s ago, its Enter lost
    const unsent = 'ruling: ship the pricing page now, as agreed yesterday';
    const pane = standIn(F, session, id, `agent\n> ${unsent}`);
    const key = encodeURIComponent(`${session}:${id}`);
    write(path.join(runDir, 'sent', `${key}.json`), JSON.stringify({ text: unsent, at: new Date(Date.now() - 90000).toISOString() }));
    const shown = (out) => { const s = JSON.parse(out); return { keys: Object.keys(s).sort(), row: JSON.stringify(s).includes(`"${id}"`) }; };
    const looks = (what, from = [wt.ticket, wt.plan, wt.thread]) => {
      const before = snap(), typed = pane.typed();
      const seen = from.map((cwd) => {
        const r = run(cwd, ['status', '--json'], SUP);
        nap(500);
        assert.equal(pane.typed(), typed, `${what}: ${path.basename(cwd)}: no key sent to the worker's pane`);
        assert.equal(r.status, 0, `${what}: ${path.basename(cwd)}: status: ${r.err}`);
        return shown(r.out);
      });
      assert.deepEqual(snap(), before, `${what}: nothing written`);
      return seen;
    };
    const fromMain = (want, what) => {
      const r = run(F.old, ['status', '--json'], SUP);
      assert.equal(r.status, 0, `status in the main checkout: ${r.err}`);
      for (let i = 0; i < 50 && !want.test(pane.typed()); i++) nap(100);
      assert.match(pane.typed(), want, what);
      return shown(r.out);
    };
    let seen;
    await t.test('A4-lost-enter-in-worktrees', () => { seen = looks('lost Enter'); });
    // branches the kit names no writer for: a write there is refused as before, and a look still prints
    const odd = [['session/redesign', /^devteam: branch session\/redesign names no thread/], ['plan/supervisor', /^devteam: "supervisor" is no feature/]].map(([b, says]) => { const dir = path.join(F.old, '.worktrees', b.replace('/', '-odd-')); F.g(['worktree', 'add', '-q', '-b', b, dir], F.old); return { dir, says }; });
    await t.test('A4-unnamed-writer', () => { looks('unnamed writer', odd.map((o) => o.dir)); });
    await t.test('A4-unnamed-writer-refused', () => {
      const before = snap();
      for (const { dir, says } of odd) {
        const r = run(dir, OBSERVE, SUP);
        assert.equal(r.status, 1, `${path.basename(dir)}: observe: ${r.err}`);
        assert.match(r.err, says, `${path.basename(dir)}: observe refused in logWriter's words: ${r.err}`);
      }
      assert.deepEqual(snap(), before, 'unnamed writer: observe wrote nothing');
    });
    await t.test('A4-lost-enter-in-main', () => {
      const had = new Set(lines());
      const main = fromMain(/^[\r\n]$/, 'the lost Enter pressed, once, from the main checkout');
      const added = lines().filter((l) => !had.has(l)).map((l) => JSON.parse(l)).filter((l) => l.kind === 'resent-enter');
      assert.deepEqual(added.map((l) => [l.by, l.subject]), [['supervisor', id]], 'the press logged as the supervisor');
      assert.equal(main.row, true, 'status shows the ticket');
      for (const s of seen ?? []) assert.deepEqual(s, main, 'status prints the same parts from a worktree');
    });
    // and a line held for the pane 3 minutes ago
    const held = 'a line held for the worker';
    write(path.join(runDir, 'held', key, `${String(Date.now() - 180000).padStart(15, '0')}-00000001-00001.json`), JSON.stringify({ line: held, target: pane.target, at: new Date(Date.now() - 180000).toISOString() }));
    await t.test('A4-held-line-in-worktrees', () => { looks('held line'); });
    await t.test('A4-held-line-in-main', () => { fromMain(new RegExp(held), 'the held line typed from the main checkout'); });
  } finally { F.done(); }
});

// kit-1851: a command that does work before its first line is refused before that work, not after it.
// The command each run is given leaves a file behind, so a run that happened shows.
const TAP = "console.log('TAP version 13\\nok 1 - one\\n1..1\\n# tests 1\\n# pass 1\\n# fail 0')";
const leaves = (mark) => [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(mark)}, 'ran'); ${TAP}`];
const refusedAs = (r, how, who, what) => {
  assert.equal(r.status, 1, `${what}: refused: ${r.out}`);
  assert.deepEqual(r.err.match(REFUSED)?.slice(1, 3), [how, who], `${what}: ${r.err}`);
};

test("A5 (kit-1851, done-when 1, 3): gate and test-proof as the supervisor's role in a session's worktree are refused before their command runs; every other writer's run, and test-proof verify, are as they were", async (t) => {
  const { F, T, wt, run, snap, lines } = fixture('wr-before');
  try {
    const id = 'web-01-price';
    const mark = path.join(F.base, 'ran');
    const ran = () => { const had = fs.existsSync(mark); fs.rmSync(mark, { force: true }); return had; };
    // the settings' own gate, which gate --all runs: read from main as pushed, in every checkout
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
    assert.ok(was.includes('"gates": {}'), 'the fixture sets no gate of its own');
    write(sf, was.replace('"gates": {}', `"gates": ${JSON.stringify({ lint: `echo ran > '${mark}'` })}`));
    F.g(['commit', '-qam', 'a gate'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const GATE = ['gate', 'lint', '--', ...leaves(mark)];
    const PROOF = ['test-proof', '--ticket', id, '--', ...leaves(mark)];
    const ALL = ['gate', '--all'];
    const worker = { ...SUP, DEVTEAM_TICKET: id };
    const refused = [
      ['A5-ticket-gate', wt.ticket, GATE, SUP, 'checkout', id], ['A5-ticket-gate-all', wt.ticket, ALL, SUP, 'checkout', id], ['A5-ticket-test-proof', wt.ticket, PROOF, SUP, 'checkout', id],
      ['A5-plan-gate', wt.plan, GATE, SUP, 'checkout', `plan-${FEAT}`], ['A5-plan-test-proof', wt.plan, PROOF, SUP, 'checkout', `plan-${FEAT}`],
      ['A5-thread-gate', wt.thread, GATE, SUP, 'checkout', `session-${T}`], ['A5-thread-test-proof', wt.thread, PROOF, SUP, 'checkout', `session-${T}`],
      ['A5-worker-gate', F.old, GATE, worker, 'session', id], ['A5-worker-test-proof', F.old, PROOF, worker, 'session', id],
    ];
    for (const [name, cwd, args, env, how, who] of refused) {
      await t.test(name, () => {
        const before = snap();
        const r = run(cwd, args, env);
        assert.equal(ran(), false, `${name}: its command never ran: ${r.err}`);
        refusedAs(r, how, who, name);
        if (how === 'checkout') assert.match(r.err, WAY, `${name}: told where to run it`);
        assert.deepEqual(snap(), before, `${name}: nothing written`);
      });
    }
    const own = [
      ['A5-own-worker', wt.ticket, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id }, id, [GATE, PROOF]],
      ['A5-own-supervisor', F.old, SUP, 'supervisor', [GATE, ALL, PROOF]],
    ];
    for (const [name, cwd, env, who, cmds] of own) {
      await t.test(name, () => {
        for (const args of cmds) {
          const had = new Set(lines());
          const what = `${name}: ${args.slice(0, 2).join(' ')}`;
          const r = run(cwd, args, env);
          assert.equal(r.status, 0, `${what}: ${r.err}`);
          assert.equal(ran(), true, `${what}: its command ran`);
          assert.deepEqual(lines().filter((l) => !had.has(l)).map((l) => JSON.parse(l)).map((l) => [l.type, l.by, l.ok]), [['gate', who, true]], `${what}: logged once`);
        }
      });
    }
    await t.test('A5-verify-reads', () => {
      const before = snap();
      const r = run(wt.ticket, ['test-proof', 'verify', id], SUP);
      assert.doesNotMatch(r.err, /nothing is written/, 'a read, never refused for its writer');
      assert.deepEqual(snap(), before);
    });
    // a thread's own agent, and one that sets the supervisor's role itself, keep the thread's advice
    await t.test('A5-thread-own-words', () => {
      for (const env of [{ DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: T }, {}, { ...SUP, DEVTEAM_THREAD: T }]) {
        const r = run(wt.thread, ACT, env);
        assert.equal(r.err, 'devteam: act: the supervisor does this; a thread\'s session tells it: send supervisor "…" --kind handoff --thread <t-id>', JSON.stringify(env));
      }
    });
  } finally { F.done(); }
});

test("A6 (kit-1851, done-when 1, 3): phase parked as the supervisor's role in a session's worktree closes no preview window; the worker's own does", { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const { F, T, wt, run, snap } = fixture('wr-parked');
  try {
    const id = 'web-01-price';
    const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id };
    const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: FEAT };
    const e = F.env();
    for (const k of ['TMUX', 'TMUX_PANE']) delete e[k];
    const open = () => (spawnSync('tmux', ['list-windows', '-a', '-F', '#{window_name}'], { env: e, encoding: 'utf8' }).stdout ?? '').split('\n').filter((w) => w.startsWith('dev~')).sort();
    const serve = (cwd, env) => { const r = run(cwd, ['preview', ...SERVER], env); assert.equal(r.status, 0, r.err); return /preview (\S+) /.exec(r.out)[1]; };
    // a server that answers: preview --run waits for its port
    const SERVER = ['--run', 'node -e "require(\'http\').createServer((q,s)=>s.end(\'ok\')).listen(process.env.PORT)"'];
    const name = serve(wt.ticket, WORKER);
    const planned = serve(wt.plan, PLANNER);
    const both = [`dev~${name}`, `dev~${planned}`].sort();
    assert.deepEqual(open(), both, 'the worker\'s preview and the planner\'s have their windows');
    // a case that closed one (a broken check) must not fail the next: each starts with both open
    const reopen = () => {
      for (const [p, cwd, env] of [[name, wt.ticket, WORKER], [planned, wt.plan, PLANNER]]) {
        // the closed window's server can answer on the port a moment longer, and start refuses until it stops
        for (let i = 0, r; !open().includes(`dev~${p}`); i++) {
          r = run(cwd, ['preview', 'start', p], env);
          assert.ok(r.status === 0 || (i < 40 && /something else answers on port/.test(r.err)), r.err);
          if (r.status !== 0) nap(250);
        }
      }
      assert.deepEqual(open(), both, 'both previews\' windows are open to begin with');
    };
    const kept = (what, cwd, env, how, who = id) => {
      reopen();
      const before = snap();
      const r = run(cwd, ['phase', 'parked'], env);
      assert.deepEqual(open(), both, `${what}: the previews' windows are still open: ${r.err}`);
      refusedAs(r, how, who, what);
      if (how === 'checkout') assert.match(r.err, WAY, `${what}: told where to run it`);
      assert.deepEqual(snap(), before, `${what}: nothing written`);
    };
    await t.test('A6-parked-in-worktree', () => kept('from the worktree', wt.ticket, SUP, 'checkout'));
    await t.test('A6-parked-in-plan', () => kept('from the plan\'s worktree', wt.plan, SUP, 'checkout', `plan-${FEAT}`));
    await t.test('A6-parked-in-thread', () => kept('from the thread\'s worktree', wt.thread, SUP, 'checkout', `session-${T}`));
    await t.test('A6-parked-by-variable', () => kept('from the main checkout', F.old, { ...SUP, DEVTEAM_TICKET: id }, 'session'));
    await t.test('A6-own-parked', () => {
      reopen();
      const r = run(wt.ticket, ['phase', 'parked'], WORKER);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(open(), [`dev~${planned}`], 'its own park closes its window, and no other');
    });
    // parked already: that phase writes no line, and on main closed the window without a word
    await t.test('A6-parked-again', () => {
      kept('parked already', wt.ticket, SUP, 'checkout');
    });
  } finally { F.done(); }
});
