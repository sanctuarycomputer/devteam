// Every owner command refuses in a worker's or planner's session (kit-786): ownerWriter refuses when
// DEVTEAM_TICKET or DEVTEAM_FEATURE is set at all (empty too), whatever DEVTEAM_ROLE says, and when
// it runs from a ticket/ or plan/ checkout or from under a .worktrees folder with every variable
// cleared. A refused command writes nothing to the log. The owner's own terminal still writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { REFUSED } from './lib/kit-1205-owner-commands-in-sessions.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('every owner command refuses in a worker\'s or planner\'s session, and the owner\'s own terminal still writes (part 1 of 2: every command, with DEVTEAM_TICKET or DEVTEAM_FEATURE set)', async () => {
  const F = fleetFixture('owner-sessions');
  const { old, g } = F;
  try {
    const SUP = { DEVTEAM_ROLE: 'supervisor' };
    const first = (s) => s.split('\n')[0];
    const obs = first(F.ok(old, ['observe', '--subject', 'kit', '--kind', 'note', '--detail', 'seen'], SUP));
    const goal = F.ok(old, ['goal', 'add', '--title', 'G', '--outcome', 'o', '--measure', 'm', '--target', '1', '--unit', 'u', '--direction', 'up', '--source', 'owner', '--from', obs], SUP);
    const lesson = first(F.ok(old, ['knowledge', 'add', '--kind', 'lesson', '--statement', 'a lesson worth keeping here', '--scope', 'project', '--evidence', obs], SUP));
    const problem = first(F.ok(old, ['problem', 'add', '--title', 'p', '--severity', '2'], SUP));
    const logDir = path.join(old, 'docs/devteam/run/log');
    // a review question, as ask --kind review leaves it (review draft looks it up before ownerWriter)
    const QR = 'q-20260101-000000000-supervisor';
    fs.appendFileSync(path.join(logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'new', type: 'question', kind: 'review', review: { page: 'p.html' }, id: QR, at: new Date().toISOString(), by: 'supervisor', text: 'review these' })}\n`);
    // the checkouts a session works in: a ticket worktree and a detached one in home's .worktrees,
    // which is a link to a folder elsewhere (moved to a bigger disk), so their real paths have no
    // .worktrees in them; a detached one under another .worktrees folder (another repo's); and a
    // plan/ and a ticket/ checkout outside any .worktrees
    fs.mkdirSync(path.join(F.base, 'disk'));
    fs.symlinkSync(path.join(F.base, 'disk'), path.join(old, '.worktrees'));
    const wt = path.join(old, '.worktrees', 'web-1');
    const loose = path.join(old, '.worktrees', 'loose');
    const elsewhere = path.join(F.base, 'other', '.worktrees', 'loose2');
    const planCo = path.join(F.base, 'plan-co');
    const ticketCo = path.join(F.base, 'ticket-co');
    g(['worktree', 'add', '-q', '-b', 'ticket/web-1', wt], old);
    g(['worktree', 'add', '-q', '--detach', loose], old);
    g(['worktree', 'add', '-q', '--detach', elsewhere], old);
    g(['worktree', 'add', '-q', '-b', 'plan/f', planCo], old);
    g(['worktree', 'add', '-q', '-b', 'ticket/web-2', ticketCo], old);
    // home's kit, by absolute path from any checkout
    const kitDT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
    const runAt = (cwd, args, env) => { const r = spawnSync(process.execPath, [kitDT, ...args], { cwd, env: F.env(env), encoding: 'utf8', input: '', timeout: 120000 }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
    // the same, without waiting: a refused run writes nothing, so a few run at once (the file stays
    // well inside CI's 300 s watchdog on its slowest runner)
    const runLater = (cwd, args, env) => new Promise((resolve) => {
      const c = spawn(process.execPath, [kitDT, ...args], { cwd, env: F.env(env), stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
      let out = '';
      let err = '';
      c.stdout.on('data', (d) => { out += d; });
      c.stderr.on('data', (d) => { err += d; });
      // a child that couldn't start is a failed run, named by its command's assertion, never a crash
      c.on('error', (e) => { err += `could not start: ${e.code ?? e.message}`; });
      c.on('close', (status) => resolve({ status, out: out.trim(), err: err.trim() }));
    });
    const pool = async (jobs, n = 4) => { const res = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) { const k = i++; res[k] = await jobs[k](); } })); return res; };
    // every log file and its bytes: nothing logged means this is the same after a run
    const snap = () => Object.fromEntries((fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).sort().map((f) => [f, cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8')]));
    const T = 't-20260101-000000000-owner';
    const Q = 'q-20260101-000000001-supervisor';
    // each owner command that goes through ownerWriter, as it reaches it. early: the sessions in
    // which the command's own guard refuses before ownerWriter does (still refused, nothing logged).
    // named: run in every session; the rest run with DEVTEAM_TICKET and with DEVTEAM_FEATURE set
    // (they all reach the same ownerWriter, and a run costs most of a second). ack --owner looks its
    // finding up before ownerWriter, so its other sessions are in test/multirepo-landing.test.mjs.
    const OT = /operator-thread: the owner's and the operator's, not from a/;
    const COMMANDS = [
      { named: true, args: ['answer', Q, 'yes'] },
      { named: true, args: ['thread', 'new', 'hello'], writes: true },
      { args: ['thread', 'say', T, 'hi'] },
      { args: ['thread', 'resolve', T] },
      { args: ['thread', 'reopen', T] },
      { args: ['artifact', 'publish', 'mock', '--owner', '--tree', 'a'.repeat(40)] },
      { args: ['artifact', 'unpublish', 'mock', '--owner'] },
      { args: ['review', 'draft', QR, 'draft.json'] },
      { args: ['secret', 'post', Q] },
      { args: ['correct', 'a-20260101-000000000-supervisor', '--reason', 'r'] },
      { named: true, args: ['observe', '--owner', '--subject', 'kit', '--kind', 'note', '--detail', 'd'], writes: true },
      { named: true, args: ['observe', '--owner', '--kind', 'finding-ack', '--source', 'ack', '--subject', `merged-without-merge x:${'b'.repeat(12)}`, '--detail', 'd'], writes: true },
      { args: ['observe-link', '--owner', '--url', 'https://example.com/x', '--title', 'x'], writes: true },
      { args: ['knowledge', 'add', '--owner', '--kind', 'lesson', '--statement', 'the owner\'s own lesson'] },
      { named: true, args: ['knowledge', 'set', lesson, '--owner', '--status', 'accepted'], writes: true },
      { args: ['problem', 'add', '--owner', '--title', 'p2', '--severity', '2'], writes: true },
      { args: ['problem', 'set', problem, '--owner', '--status', 'open'], writes: true },
      { args: ['goal', 'add', '--owner', '--title', 'G2', '--outcome', 'o', '--measure', 'm', '--target', '1', '--unit', 'u', '--direction', 'up', '--source', 'owner'], writes: true },
      { args: ['goal', 'set', goal, '--owner', '--title', 'G3'], writes: true },
      { args: ['goal', 'order', goal], writes: true },
      { named: true, args: ['goal', 'decide', Q, 'yes'] },
      { args: ['goal', 'approve', Q, 'yes'] },
      { args: ['goal', 'hold', goal, 'park', '--owner'], writes: true },
      { args: ['goal', 'status', goal, 'active'] },
      { args: ['goal', 'reading', goal, '--owner', '--value', '1'], writes: true },
      { args: ['ack', 'stale-worker', 'x', '--reason', 'r', '--owner'], early: { ticket: /ack --owner is the owner's/, feature: /ack --owner is the owner's/ } },
      { named: true, args: ['send', 'supervisor', 'hi', '--owner'], writes: true },
      { args: ['fleet', 'drain', '--owner'] },
      { args: ['fleet', 'park', '--owner'] },
      { args: ['fleet', 'undrain', '--owner'] },
      { args: ['fleet', 'unpark', '--owner'] },
      { args: ['fleet', 'host', '--take'] },
      { args: ['fleet', 'host', '--release'] },
      { args: ['sensor', 'ignore', 'fp1', '--owner', '--reason', 'r'] },
      { args: ['sensor', 'unignore', 'fp1', '--owner'] },
      { args: ['sensor', 'reconsider', 'sentry'] },
      { args: ['owner-setting', 'max_active_tickets', '3'] },
      { args: ['pane', 'answered', '--owner'] },
      { named: true, args: ['operator-thread', 'say', 'ot-1', 'hi'], early: { ticket: OT, feature: OT, blankRole: OT, wt: OT, plan: OT, ticketCo: OT } },
      { args: ['operator-thread', 'new', 'hello'], early: { ticket: OT, feature: OT } },
      { args: ['operator-thread', 'close', 'ot-1'], early: { ticket: OT, feature: OT } },
      { args: ['operator-thread', 'reopen', 'ot-1'], early: { ticket: OT, feature: OT } },
    ];
    // the sessions: the variables a worker or planner has (any value, empty too, whatever
    // DEVTEAM_ROLE says), and the checkouts it works in with every variable cleared
    const SESSIONS = {
      ticket: [old, { DEVTEAM_TICKET: 'web-1' }],
      feature: [old, { DEVTEAM_FEATURE: 'f' }],
      blankRole: [old, { DEVTEAM_ROLE: '', DEVTEAM_TICKET: 'web-1' }],
      emptyTicket: [old, { DEVTEAM_TICKET: '' }],
      emptyFeature: [old, { DEVTEAM_FEATURE: '' }],
      wt: [wt, {}],
      loose: [loose, {}],
      elsewhere: [elsewhere, {}],
      plan: [planCo, {}],
      ticketCo: [ticketCo, {}],
    };
    // A, B: DEVTEAM_TICKET and DEVTEAM_FEATURE set, every command; C to I: the rest, the named ones.
    // Each session's runs go a few at a time; after them, every log file is as it was (N), and a
    // line that appeared names the command that wrote it (its writer and what it says).
    for (const [name, [cwd, env]] of Object.entries(SESSIONS).slice(0, 2)) {
      const cs = COMMANDS.filter((c) => ['ticket', 'feature'].includes(name) || c.named);
      const where = `session ${name} (${JSON.stringify(env)} at ${path.relative(F.base, cwd) || '.'})`;
      const before = snap();
      const rs = await pool(cs.map((c) => () => runLater(cwd, c.args, env)));
      cs.forEach((c, k) => {
        const label = `${c.args.slice(0, 2).join(' ')} in ${where}`;
        assert.match(rs[k].err, c.early?.[name] ?? REFUSED, `${label}: refused: ${rs[k].err || rs[k].out}`);
        assert.notEqual(rs[k].status, 0, `${label}: exits non-zero`);
      });
      const after = snap();
      const added = Object.keys(after).flatMap((f) => after[f].slice((before[f] ?? '').length).split('\n').filter(Boolean).map((l) => `${f}: ${l.slice(0, 300)}`));
      assert.deepEqual(added, [], `nothing logged by the refused runs in ${where}`);
      assert.deepEqual(after, before, `every log file unchanged in ${where}`);
    }
    // the refusal says why, for the variable and for the checkout
  } finally { F.done(); }
});

// kit-804: the branch is read by its full ref, so a ticket/ or plan/ checkout is a session when
// another ref has its short name too, or when its branch has no commit yet. These checkouts are
// outside any .worktrees folder and carry no variable, so only the branch tells.
test('a ticket/ or plan/ checkout is a session by its full branch ref, and a detached or main checkout is as before', async () => {
  const F = fleetFixture('owner-fullref');
  const { old, g } = F;
  try {
    const SUP = { DEVTEAM_ROLE: 'supervisor' };
    const kitDT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
    // only the variables a run names: none of this machine's own session, checkout or tmux
    const envOf = (extra) => {
      const e = F.env({});
      for (const k of Object.keys(e)) if (/^(DEVTEAM_|GIT_)/.test(k) || ['TMUX', 'TMUX_PANE'].includes(k)) delete e[k];
      return { ...e, ...extra };
    };
    const runAt = (cwd, args, env = {}) => { const r = spawnSync(process.execPath, [kitDT, ...args], { cwd, env: envOf(env), encoding: 'utf8', input: '', timeout: 120000 }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
    const okAt = (cwd, args, env) => { const r = runAt(cwd, args, env); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const logDir = path.join(old, 'docs/devteam/run/log');
    const snap = () => Object.fromEntries((fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).sort().map((f) => [f, cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8')]));
    const added = (before, after) => Object.keys(after).flatMap((f) => after[f].slice((before[f] ?? '').length).split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    const co = (name, ...how) => { const d = path.join(F.base, name); g(['worktree', 'add', '-q', ...how, d], old); return d; };
    const ambTicket = co('amb-ticket', '-b', 'ticket/web-1');
    const ambPlan = co('amb-plan', '-b', 'plan/f');
    const unbornTicket = co('unborn-ticket', '--detach');
    const unbornPlan = co('unborn-plan', '--detach');
    const detached = co('detached', '--detach');
    const midName = co('mid-name', '-b', 'chore/ticket/web-9');
    const midPlan = co('mid-plan', '-b', 'chore/plan/h');
    const tagHead = co('tag-head', '--detach');
    g(['symbolic-ref', 'HEAD', 'refs/tags/ticket/web-5'], tagHead);
    const bareRef = co('bare-ref', '--detach');
    g(['symbolic-ref', 'HEAD', 'refs/plan/k'], bareRef);
    g(['tag', 'ticket/web-1'], old);
    g(['tag', 'plan/f'], old);
    g(['symbolic-ref', 'HEAD', 'refs/heads/ticket/web-3'], unbornTicket);
    g(['symbolic-ref', 'HEAD', 'refs/heads/plan/g'], unbornPlan);
    // the fixture is what it says: the short name is not the branch's
    assert.equal(spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ambTicket, env: envOf({}), encoding: 'utf8' }).stdout.trim(), 'heads/ticket/web-1');
    assert.notEqual(spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: unbornTicket, env: envOf({}) }).status, 0);
    const OWN = ['observe', '--owner', '--subject', 'kit', '--kind', 'note', '--detail', 'd'];
    const CHAT = ['answer', 'q-20260101-000000001-supervisor', 'yes', '--from-chat', '--said', 'yes'];
    const PROBLEM = ['problem', 'add', '--title', 'p', '--severity', '2'];
    for (const [name, cwd, branch, writer] of [
      ['ambTicket', ambTicket, 'ticket/web-1', 'web-1'],
      ['ambPlan', ambPlan, 'plan/f', 'plan-f'],
      ['unbornTicket', unbornTicket, 'ticket/web-3', 'web-3'],
      ['unbornPlan', unbornPlan, 'plan/g', 'plan-g'],
      // HEAD set by hand on a ref that is no branch: refused before, and still
      ['tagHead', tagHead, 'ticket/web-5', 'web-5'],
      ['bareRef', bareRef, 'plan/k', 'plan-k'],
    ]) {
      const before = snap();
      const own = runAt(cwd, OWN);
      assert.match(own.err, REFUSED, `B: observe --owner in ${name}: refused: ${own.err || own.out}`);
      assert.ok(own.err.includes(`this checkout is on ${branch})`), `B: ${name} names the branch: ${own.err}`);
      assert.notEqual(own.status, 0, `B: ${name} exits non-zero`);
      // logWriter: the session's own name, and the supervisor's commands refuse
      assert.match(runAt(cwd, ['whoami']).out, new RegExp(`^# writer=${writer} `, 'm'), `W: ${name} writes as ${writer}`);
      const heard = runAt(cwd, CHAT, SUP);
      assert.match(heard.err, /the supervisor records what the owner said/, `W: answer --from-chat in ${name}: refused by the supervisor-only gate: ${heard.err || heard.out}`);
      const p = runAt(cwd, PROBLEM);
      assert.match(p.err, /problem: the supervisor does this/, `W: problem add in ${name}: refused: ${p.err || p.out}`);
      assert.deepEqual(added(before, snap()), [], `nothing logged in ${name}`);
    }
    // a detached checkout (a ticket/ tag points at its commit), a branch with ticket/ inside its
    // name, and the main checkout: no session, the owner's and the supervisor's writes go through
    const tagged = co('tagged', '--detach');
    for (const [name, cwd] of [['main', old], ['detached', detached], ['tagged', tagged], ['midName', midName], ['midPlan', midPlan]]) {
      const before = snap();
      okAt(cwd, OWN);
      assert.ok(added(before, snap()).some((x) => x.by === 'owner'), `O: observe --owner in ${name} writes an owner line`);
      assert.match(runAt(cwd, ['whoami']).out, /^# writer=supervisor /m, `O: ${name} writes as the supervisor`);
    }
    {
      const before = snap();
      okAt(old, PROBLEM, SUP);
      assert.ok(added(before, snap()).some((x) => x.by === 'supervisor' && x.type === 'problem'), "O: the supervisor's own write from the main checkout");
      const asked = okAt(old, ['ask', '--question', 'Ship it?', '--recommendation', 'yes'], SUP);
      const mid = snap();
      okAt(old, ['answer', asked, 'yes', '--from-chat', '--said', 'yes, ship it'], SUP);
      assert.ok(added(mid, snap()).some((x) => x.by === 'owner'), "O: the supervisor's record of the owner's words from the main checkout");
    }
    // a supervisor in a .worktrees folder is told where to run it, in both modes; the owner's own
    // refusal still says where the owner runs it
    const loose = path.join(old, '.worktrees', 'loose');
    g(['worktree', 'add', '-q', '--detach', loose], old);
    const THERE = /under a \.worktrees folder.*the supervisor records the owner's words from home's main checkout: run this there, with no DEVTEAM_TICKET/;
    for (const args of [CHAT, ['answer', 'q-20260101-000000001-supervisor', 'yes', '--from-turn', 'u-20260101-000000001-owner']]) {
      const r = runAt(loose, args, SUP);
      assert.match(r.err, THERE, `M: ${args[3]} in .worktrees says where: ${r.err || r.out}`);
    }
    const wt = path.join(old, '.worktrees', 'web-4');
    g(['worktree', 'add', '-q', '-b', 'ticket/web-4', wt], old);
    // phase, send and gate name the ticket by its branch in an ordinary ticket worktree, and in one
    // whose name is ambiguous
    for (const [cwd, id] of [[wt, 'web-4'], [ambTicket, 'web-1']]) {
      for (const args of [['phase', 'build'], ['send', 'supervisor', 'hi', '--kind', 'info'], ['gate', 'test', '--', 'true']]) {
        const before = snap();
        okAt(cwd, args, {});
        const lines = added(before, snap());
        assert.ok(lines.length > 0 && lines.every((x) => x.by === id && [undefined, id].includes(x.ticket)) && (args[0] !== 'send' || lines.some((x) => x.ticket === id)), `T: ${args[0]} in ${path.basename(cwd)} names ${id}: ${JSON.stringify(lines)}`);
      }
    }
    const gate = runAt(wt, ['answer', 'q-20260101-000000001-supervisor', 'yes', '--from-turn', 'u-20260101-000000001-owner'], SUP);
    assert.match(gate.err, /the supervisor runs it from home's main checkout/, `M: the gate says where too: ${gate.err}`);
    assert.match(runAt(loose, OWN).err, /the owner runs them in their own terminal from home's main checkout/, "M: the owner's refusal is as before");
  } finally { F.done(); }
});
