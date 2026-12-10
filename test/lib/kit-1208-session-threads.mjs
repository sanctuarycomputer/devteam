// kit-109's session-bound threads (test/session-threads*.test.mjs, split by kit-1208): the constants,
// fixture() with its panes and helpers, and world(F), the tickets, panes and thread its whole test built
// before S1a. Each part builds world(F) on a fixture of its own, then the setup its cases read.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './kit.mjs';

export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const W = 'web-09-live';
export const X = 'web-08-other';
export const M = 'web-07-merged';
export const Y = 'web-06-slow';
export const A = 'web-05-asks';
export const CH = 'chore-05-pad';
export const RULE = '\u2500'.repeat(80);
export const MENU = [RULE, ' Bash command', '', '   npm test', '', ' Do you want to proceed?', ' \u276f 1. Yes', '   2. No', '', ' Esc to cancel'];
export const FEAT = 'pricing';
export const P = `plan-${FEAT}`;
export const WORKER = (id = W) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
export const PLANNER = (f = FEAT) => ({ DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: f });
export const NO_TMUX = !hasTmux && 'no tmux';
export const MIN = 60000;
export const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const item = (ref) => JSON.stringify({ kind: 'item', ref });
export const month = () => new Date().toISOString().slice(0, 7);

export function fixture(name) {
  const F = threadsFixture(name);
  const session = F.sup(['settings', '--get', 'tmux_session']);
  const tmux = (args) => spawnSync('tmux', args, { env: F.env(), encoding: 'utf8' });
  const agentFile = path.join(F.base, 'agent.mjs');
  write(agentFile, "import fs from 'node:fs';\nprocess.stdout.write('stand-in\\n');\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\n");
  const hasSession = () => tmux(['has-session', '-t', `=${session}`]).status === 0;
  // a window in the fleet's session running a stand-in agent that logs what is typed into it
  const pane = (win, { shell = false } = {}) => {
    const keys = path.join(F.base, `keys-${win}.txt`);
    const cmd = shell ? 'sh' : `${process.execPath} ${agentFile} ${keys}`;
    const r = hasSession() ? tmux(['new-window', '-d', '-t', `=${session}:`, '-n', win, cmd]) : tmux(['new-session', '-d', '-x', '220', '-y', '50', '-s', session, '-n', win, cmd]);
    assert.equal(r.status, 0, r.stderr);
    if (!shell) for (let i = 0; i < 300 && !/stand-in/.test(tmux(['capture-pane', '-p', '-t', `=${session}:${win}`]).stdout ?? ''); i++) sleep(100);
    return { win, typed: () => (fs.existsSync(keys) ? fs.readFileSync(keys, 'utf8') : '') };
  };
  // a window whose agent shows a question menu and logs what is typed into it
  const asking = (win) => {
    const keys = path.join(F.base, `keys-${win}.txt`);
    const f = path.join(F.base, `menu-${win}.mjs`);
    write(f, `import fs from 'node:fs';\nprocess.stdout.write(${JSON.stringify(`${MENU.join('\n')}\n`)});\nprocess.stdin.on('data', (d) => fs.appendFileSync(${JSON.stringify(keys)}, String(d)));\n`);
    assert.equal(tmux(['new-window', '-d', '-t', `=${session}:`, '-n', win, `${process.execPath} ${f}`]).status, 0);
    for (let i = 0; i < 300 && !/Do you want to proceed/.test(tmux(['capture-pane', '-p', '-t', `=${session}:${win}`]).stdout ?? ''); i++) sleep(100);
    return { win, typed: () => (fs.existsSync(keys) ? fs.readFileSync(keys, 'utf8') : '') };
  };
  const kill = (win) => tmux(['kill-window', '-t', `=${session}:${win}`]);
  F.sup(['feature', 'add', 'olap', '--json', JSON.stringify({ title: 'Overlap', goals: [F.goal], stories: [{ id: 'OL-S1', text: 'a story', release: 'v1.0.0' }] })]);
  // each ticket touches its own part, so their live windows never hold one another back (phase build is gated on parts)
  const ticket = (id) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'olap', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['OL-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'] })]);
  const phase = (id, to) => F.ok(F.old, ['phase', to], WORKER(id));
  // every line with this id, folded (op new first), with the file its op new is in
  const lineOf = (id) => {
    let o = null;
    for (const f of fs.readdirSync(F.logDir)) for (const l of fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n')) {
      if (!l.trim()) continue;
      const x = JSON.parse(l);
      if (x.id === id) o = { ...(o ?? {}), ...x, file: o?.file ?? f };
    }
    return o ?? {};
  };
  const supPane = F.standIn();
  const OWN = { DEVTEAM_SUPERVISOR: supPane.target };
  const newThread = (subject, words = 'first words') => {
    const T = F.owner(['thread', 'new', '--title', 'a thread', '--subject', subject, '--', words], OWN).split('\n')[0];
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    return { T, U };
  };
  const say = (T, words) => F.owner(['thread', 'say', T, '--', words], OWN).split('\n')[0];
  const preview = (name, s) => write(path.join(F.old, 'docs/devteam/run/previews', `${name}.json`), JSON.stringify({ v: 1, name, port: 5173, project: 'p', session: s, label: 'x', cwd: F.old, at: new Date().toISOString(), expires: new Date(Date.now() + 86400000).toISOString() }));
  const findings = (kind) => JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  // a line written by hand about agoMs back, under an id no log line holds (kit-1105): hand's id is
  // <t|u>-<its at, to the ms>-<writer>, and the fold keeps only the first line of an id, so a line the
  // same writer wrote in that very ms (S3h's W turn, a minute before S6i on a slow runner) would hide
  // it. From that ms (read before the log is) back one at a time to the first free one; the line is
  // dated about there (hand reads the clock again), and nothing reads its at against its id. The ids
  // held are the live and durable folders' (main's copy is only ever landed from them, F.land).
  const freshHand = (by, o, agoMs, file = null) => {
    let at = Date.now() - agoMs;
    const pfx = { thread: 't', turn: 'u' }[o.type];
    const held = new Set();
    for (const dir of [F.logDir, path.join(F.old, 'docs/devteam/project/log')]) {
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) for (const [, id] of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/"id":"([a-z]-[^"]+)"/g)) held.add(id);
    }
    const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    while (held.has(`${pfx}-${stamp(new Date(at))}-${by}`)) at -= 1;
    return F.hand(by, { ...o, id: `${pfx}-${stamp(new Date(at))}-${by}` }, Date.now() - at, file);
  };
  // a supervisor setting, in the working settings.md (session_threads is not an owner setting)
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const setting = (k, v) => {
    const text = fs.readFileSync(sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), [k]: v }, null, 2)));
  };
  const logSizes = () => fs.readdirSync(F.logDir).sort().map((f) => `${f}:${fs.statSync(path.join(F.logDir, f)).size}`).join();
  return { ...F, session, tmux, pane, asking, kill, ticket, phase, lineOf, supPane, OWN, newThread, say, preview, findings, freshHand, setting, logSizes };
}

// six tickets in build, the two plan branches, nine panes (A's asking a question, the responder's), and
// tw, W's ticket thread, its first turn typed into W's pane
export function world(F) {
  for (const id of [W, X, M, Y, A, CH]) { F.ticket(id); F.phase(id, 'build'); }
  F.g(['branch', `plan/${FEAT}`], F.old);
  F.g(['branch', 'plan/other'], F.old);
  const wp = F.pane(W);
  const pp = F.pane(P);
  F.pane(X);
  F.pane(M);
  F.pane(Y);
  F.pane(CH);
  const ap = F.asking(A);
  F.pane('plan-other');
  const rp = F.pane('responder');
  const tw = F.newThread(item(`ticket:${W}`));
  return { wp, pp, ap, rp, tw };
}

// S2c's setup: M's ticket branch merged into main and pushed, its merge act (so no high finding wakes a
// wait, nor merged-without-merge once its 2 minutes pass, kit-808), and M's ticket thread tm
export function mergeM(F) {
    F.g(['checkout', '-q', '-b', `ticket/${M}`], F.old);
    write(path.join(F.old, 'src/m.txt'), 'm\n');
    F.g(['add', 'src/m.txt'], F.old);
    F.g(['commit', '-qm', `${M}: work`], F.old);
    F.g(['checkout', '-q', 'main'], F.old);
    F.g(['merge', '-q', '--no-ff', '-m', `Merge pull request #9 from o/ticket/${M}`, `ticket/${M}`], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    // its merge act, as a real merge has, naming the ticket and the head it merged: no high finding
    // wakes wait (S5b, S5f), nor once merged-without-merge's 2 minutes pass (kit-808)
    F.sup(['act', '--class', 'merge-word', '--refs', M, '--', `merged the fixture at ${F.g(['rev-parse', `ticket/${M}`], F.old)}`]);
    const tm = F.newThread(item(`ticket:${M}`));
  return tm;
}
