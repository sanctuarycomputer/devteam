// planner-asks-1: the fixture and helpers the planner-asks-owner*.test.mjs files share (split by review
// round to keep each file well under run.mjs's 300 s watchdog). Run with TMUX unset (the fixture's own tmux server).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { threadsFixture, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

export const FEAT = 'pricing';
export const P = `plan-${FEAT}`;
export const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: FEAT };
export const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const item = (ref) => JSON.stringify({ kind: 'item', ref });
export const CLARIFY = (q, more = []) => ['ask', '--kind', 'clarification', '--question', q, '--context', '1. Monthly or yearly?\n2. Per seat or flat?', '--recommendation', 'monthly, per seat', '--default', 'monthly, per seat', '--stake', '2', '--urgency', '2', ...more];

// fix 17, fix 18: the dashboard's chip functions, cut by name out of index.html and run under node:vm with the page's
// DATA and TL as given (load(questions) gives a fresh context)
export const DASH = new URL('../../docs/devteam/dashboard/index.html', import.meta.url);
export const dashLine = (src, name) => { const i = src.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n', i + 1)); };
export const dashFn = (src, name) => { const i = src.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
export const freshTL = () => ({ retry: null, chipFor: null, chipOff: new Set(), chipSeen: new Map(), chipHold: new Map(), chipPick: new Map(), draft: null });
export const CHIP_PARTS = (src) => `${dashLine(src, 'tNaming')}${dashLine(src, 'tChipKey')}${dashLine(src, 'tServerTurns')}${dashFn(src, 'tlChipRaw')}${dashFn(src, 'tlChip')}${dashFn(src, 'tlChipMove')}${dashFn(src, 'tlChipHeld')}${dashFn(src, 'tlChipBack')}${dashFn(src, 'tlChipSent')}${dashLine(src, 'tAnswering')}${dashLine(src, 'tShown')}${dashLine(src, 'tClientId')}`;
export async function pageChip(vm) {
  const src = cliRead(fs.readFileSync, fs, DASH, 'utf8');
  return (questions) => {
    const ctx = vm.createContext({ DATA: { questions }, TL: freshTL() });
    vm.runInContext(`${CHIP_PARTS(src)}\n;globalThis.api = { tlChip, tlChipRaw, tlChipMove, tlChipHeld, tlChipBack, tlChipSent, tAnswering };`, ctx);
    return ctx;
  };
}

export function fixture(name) {
  const F = threadsFixture(name);
  const session = F.sup(['settings', '--get', 'tmux_session']);
  const tmux = (args) => spawnSync('tmux', args, { env: F.env(), encoding: 'utf8' });
  const agentFile = path.join(F.base, 'agent.mjs');
  write(agentFile, "import fs from 'node:fs';\nprocess.stdout.write('stand-in\\n');\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\n");
  // a window in the fleet's session running a stand-in agent that logs what is typed into it
  const pane = (win) => {
    const keys = path.join(F.base, `keys-${win}.txt`);
    const cmd = `${process.execPath} ${agentFile} ${keys}`;
    const up = tmux(['has-session', '-t', `=${session}`]).status === 0;
    const r = up ? tmux(['new-window', '-d', '-t', `=${session}:`, '-n', win, cmd]) : tmux(['new-session', '-d', '-x', '220', '-y', '50', '-s', session, '-n', win, cmd]);
    assert.equal(r.status, 0, r.stderr);
    for (let i = 0; i < 300 && !/stand-in/.test(tmux(['capture-pane', '-p', '-t', `=${session}:${win}`]).stdout ?? ''); i++) sleep(100);
    return { typed: () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : '') };
  };
  const kill = (win) => tmux(['kill-window', '-t', `=${session}:${win}`]);
  const lineOf = (id) => {
    let o = null;
    for (const f of fs.readdirSync(F.logDir)) for (const l of cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n')) {
      if (!l.trim()) continue;
      const x = JSON.parse(l);
      if (x.id === id) o = { ...(o ?? {}), ...x, file: o?.file ?? f };
    }
    return o ?? {};
  };
  // the planner for FEAT in flight: its branch (planners() lists it), a ticket of its own
  F.g(['branch', `plan/${FEAT}`], F.old);
  F.sup(['feature', 'add', FEAT, '--json', JSON.stringify({ title: 'Pricing', goals: [F.goal], stories: [{ id: 'PR-S1', text: 'a story', release: 'v1.0.0' }] })]);
  F.sup(['feature', 'add', 'other', '--json', JSON.stringify({ title: 'Other', goals: [F.goal], stories: [{ id: 'OT-S1', text: 'a story', release: 'v1.0.0' }] })]);
  const ticket = (id, feature) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [feature === FEAT ? 'PR-S1' : 'OT-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  ticket('web-01-price', FEAT);
  ticket('web-02-else', 'other');
  // a planner asks about its own goal (planner-asks-1 requires --goal or --ticket)
  const pask = (q, more = []) => F.run(F.old, CLARIFY(q, ['--goal', F.goal, ...more]), PLANNER);
  // the question's deadline, moved into the past in whichever file holds it, with its asking two
  // days back (a planner's deadline is at least 15 minutes after it asked, on read)
  // and the supervisor's kit's first sight of it two days back too (its default counts from there)
  const seenFile = path.join(F.old, 'docs/devteam/run/planner-questions-seen.json');
  // (its hash left out, which the kit's next read takes from the line as it then stands)
  // (the rest of the file kept: its turns' stamps, and since, when it was begun)
  const seenAgo = (qid, ms) => { let m = {}; try { m = JSON.parse(cliRead(fs.readFileSync, fs, seenFile, 'utf8')); } catch {} fs.writeFileSync(seenFile, JSON.stringify({ ...m, q: { ...(m.q ?? {}), [qid]: { at: new Date(Date.now() - ms).toISOString(), ...(Number.isFinite(m.q?.[qid]?.wait) ? { wait: m.q[qid].wait } : {}) } }, t: m.t ?? {} })); };
  const seen = () => { try { return JSON.parse(cliRead(fs.readFileSync, fs, seenFile, 'utf8')); } catch { return {}; } };
  // the default window as settings.md gives it, set for fn's run and put back after
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const withWindow = (hours, fn) => { const was = cliRead(fs.readFileSync, fs, sf, 'utf8'); fs.writeFileSync(sf, was.replace('"gates": {}', `"gates": {}, "question_default_after_hours": ${hours}`)); try { return fn(); } finally { fs.writeFileSync(sf, was); } };
  const past = (qid, { seen = true } = {}) => {
    if (seen) seenAgo(qid, 2 * 86400000);
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${qid}"`) && l.includes('"deadline"') ? JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - 2 * 86400000).toISOString(), deadline: new Date(Date.now() - 60000).toISOString() }) : l)).join('\n'));
    }
  };
  // a planner's question written by hand, valid as ask would write it
  const handQ = ({ file, ...o } = {}, ago = 0) => F.hand(P, { type: 'question', kind: 'clarification', question: 'Which?', context: 'c', options: [], goal: F.goal, default: 'monthly', deadline: new Date(Date.now() - ago + 86400000).toISOString(), ...o }, ago, file);
  // the owner's turn as the dashboard sends it (review 15): with the newest turn their view showed
  const shownIn = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.at(-1)?.id;
  // fix 16: and the answering chip their compose box showed (thread show's answering, as the server
  // gives the page), unless they dismissed it (chip: false); answering: <qid> is the question whose
  // card's Talk to the planner opened the thread, with its hash as the page's data has it
  const chipArg = (q) => (q ? [`--answering=${q.id}:${q.hash}`] : []);
  // (fix 17: a planner's question's chip hash is its 128-bit answering_hash; any other's, its question hash)
  const qHash = (qid) => { const v = JSON.parse(F.owner(['questions', '--id', qid, '--json']))[0]; return { ...v, hash: v.answering_hash ?? v.hash }; };
  const chipIn = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).answering ?? null;
  const say = (T, words, env = {}, { chip = true, answering = null } = {}) => {
    const v = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    const c = !chip ? null : answering ? qHash(answering) : v.answering ?? null;
    return F.owner(['thread', 'say', T, `--shown=${v.turns.at(-1)?.id}`, ...chipArg(c), '--', words], env).split('\n')[0];
  };
  // a new thread as the page starts it: the chip the card's Talk to the planner (answering) or its subject gave
  const start = (subject, words, env = {}, { answering = null, title = 'about it' } = {}) => F.owner(['thread', 'new', '--title', title, '--subject', item(subject), ...chipArg(answering ? qHash(answering) : null), '--', words], env).split('\n')[0];
  // a log line rewritten in place (the first line of that op of id, or the first one match(line) holds for), as a
  // hand edit or an older kit would leave it
  const editLine = (id, op, patch, match = null) => {
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      let done = false;
      const ls = cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { if (done || !l.includes(`"id":"${id}"`)) return l; const x = JSON.parse(l); if ((x.op ?? 'new') !== op || (match && !match(x))) return l; done = true; return JSON.stringify({ ...x, ...patch }); });
      if (done) { fs.writeFileSync(p, ls.join('\n')); return; }
    }
    assert.fail(`no ${op} line of ${id}`);
  };
  return { ...F, pane, kill, lineOf, pask, past, seenAgo, seenFile, seen, withWindow, handQ, shownIn, say, start, chipIn, qHash, editLine };
}
