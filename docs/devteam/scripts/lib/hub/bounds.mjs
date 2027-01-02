/* imports start */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ENTRY } from '../state.mjs';
import { HUB_PORT } from '../dashboard/data.mjs';
import { MEMORY_CMDLINE_MAX } from './memory.mjs';
import { MEMORY_DAY } from './memory.mjs';
import { MEMORY_GIB } from './memory.mjs';
import { agentRecord } from '../sessions.mjs';
import { argv } from '../state.mjs';
import { boxHealthIo } from './health.mjs';
import { boxHealthIoFull } from './health.mjs';
import { die } from '../base.mjs';
import { execFile } from 'node:child_process';
import { flags } from '../state.mjs';
import { isBytes } from './memory.mjs';
import { isCount } from './memory.mjs';
import { machineMemory } from './operator.mjs';
import { machineSpeaker } from '../recover.mjs';
import { memoryAppend } from './memory.mjs';
import { memoryAtOk } from './memory.mjs';
import { memoryBase } from './memory.mjs';
import { memoryFile } from './memory.mjs';
import { memoryIsMap } from './memory.mjs';
import { memoryKitScript } from './memory.mjs';
import { memoryPageSize } from './memory.mjs';
import { memoryPlural } from './memory.mjs';
import { memoryRoots } from './memory.mjs';
import { memoryWhen } from './memory.mjs';
import { memoryWords } from './memory.mjs';
import { out } from '../base.mjs';
import { ownerWriter } from '../log.mjs';
import { withLock } from '../log.mjs';
/* imports end */
/* session-bounds start */
// session-bounds@1 (test/contracts/session-bounds.md): whose process this is, what a session may use, and when
// it is held. Pure: readings go in as arguments, nothing is read, signalled or written here, and it names nothing
// outside this region.
export const sessionBounds = {
  v: 1,
  // A kind of session is a row; the first whose marker is in a process's environment wins.
  //   when    any of these: [variable] is set, or [variable, value, …] is one of the values
  //   name    the variable the session's name is in
  //   home    known: DEVTEAM_HOME is a project here; folder: else its agent's folder is in one; any: neither is needed
  //   job     what a job of it is, for whoever may stop one: whole, all of it; child, what its agent starts; null, none
  //   stopAt  how many times its bound it may use before that; null: it is only reported
  kinds: [
    { kind: 'check', when: [['RECURRING']], name: 'RECURRING', home: 'any', job: 'whole', stopAt: 1, held: false },
    { kind: 'owner', when: [['ROLE', 'session'], ['THREAD']], name: 'THREAD', home: 'any', job: null, stopAt: null, held: false },
    { kind: 'service', when: [['ROLE', 'responder', 'operator']], name: 'ROLE', home: 'any', job: null, stopAt: null, held: false },
    { kind: 'worker', when: [['TICKET']], name: 'TICKET', home: 'known', job: 'child', stopAt: 1, held: true },
    { kind: 'planner', when: [['FEATURE']], name: 'FEATURE', home: 'known', job: 'child', stopAt: 1, held: true },
    { kind: 'supervisor', when: [['ROLE', 'supervisor']], name: 'ROLE', home: 'folder', job: 'child', stopAt: 2, held: false },
  ],
  databases: ['postgres', 'postmaster', 'mysqld', 'mariadbd', 'mongod', 'redis-server', 'valkey-server', 'memcached', 'clickhouse-server'],
  shells: ['bash', 'zsh', 'sh', 'fish', 'dash', 'ksh', 'tcsh', 'csh', 'login', 'nu', 'xonsh', 'elvish', 'pwsh'],
  // The markers of an environment's text (NUL between entries), without their DEVTEAM_; nothing else of it.
  // Null for an empty one: a process in the middle of its exec has that.
  env(text) {
    if (!text) return null;
    const o = {};
    for (const l of String(text ?? '').split('\0')) {
      const m = /^DEVTEAM_(RECURRING|ROLE|THREAD|TICKET|FEATURE|HOME)=([^]*)$/.exec(l);
      if (m && m[2] !== '') o[m[1]] = m[2];
    }
    return o;
  },
  // A session's id, 8 hex: FNV-1a of its kind, project path and name. It names its temp folder too.
  id(kind, root, name) {
    let h = 0x811c9dc5;
    for (const b of Buffer.from([kind, root ?? '', name ?? ''].join('\0'))) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  },
  // <temp>/dt/<id>, or null past 60 characters, where a socket's path may no longer fit.
  tempFolder(temp, id) {
    const p = `${String(temp).replace(/\/+$/, '')}/dt/${id}`;
    return Buffer.byteLength(p) > 60 ? null : p;
  },
  program: (words) => memoryBase(words?.[0] ?? '').replace(/^-/, '').replace(/:$/, '').replace(/\.exe$/, ''),
  isTmux: (words) => /^tmux(\.|$)/.test(sessionBounds.program(words)),
  // Where node's script may be in its words: past its own options. After one of them
  // comes either what it takes or the script, so both places are given; none when node runs no script.
  scripts(words) {
    const at = [];
    if (sessionBounds.program(words) !== 'node') return at;
    for (let i = 1; i < words.length; i++) {
      if (/^(-e|-p|-pe|-c|--eval|--print|--check|--test|--run)(=|$)/.test(words[i])) break;
      if (words[i].startsWith('-')) continue;
      at.push(i);
      if (i === 1 || !/^-[^=]*$/.test(words[i - 1])) break;
    }
    return at;
  },
  // What starts processes for other sessions too: 'tmux', a 'database' or a devteam 'server'; else null.
  apart(words) {
    if (sessionBounds.isTmux(words)) return 'tmux';
    if (sessionBounds.databases.includes(sessionBounds.program(words))) return 'database';
    const server = (i) => (memoryKitScript(words[i]) && ['hub', 'dashboard'].includes(words[i + 1])) || /(^|\/)(opt\/devteam|cloud)\/gateway\.mjs$/.test(words[i]);
    return sessionBounds.scripts(words).some(server) ? 'server' : null;
  },
  // A process's parent in table, or undefined. One younger than its child isn't its parent: it has that one's old id.
  parent(table, p) {
    const q = p.ppid === p.pid ? undefined : table.get(p.ppid);
    return q && q.start <= p.start ? q : undefined;
  },
  // Map(pid → { pid, from, start, kind, id, root, project, name, by, agent, runs, led, run, own, shared }) for procs,
  // [{ pid, ppid, start, words, env, cwd }]. agents, [{ pid, start }], are the sessions' agents: nothing here works out
  // which they are. From here on it is for the next look: from, the parent's id where it was first seen; agent, whether it
  // is one that was given; runs, a hash of an agent's command line; led, whether an agent's session is its by where it was seen;
  // run, whether a check is; own and shared, the markers that are the process's and those that are its tmux server's; and
  // missed, on one of before that isn't in procs, which is kept once.
  owner(seen, { roots = [], before = new Map(), agents = [] } = {}) {
    // nothing in a command line, or beside it in the environment, is a process in the middle of its exec: not read
    const procs = seen.map((p) => (p.words?.length ? p : { ...p, words: null, env: p.env && Object.keys(p.env).length ? p.env : null }));
    const table = new Map(procs.map((p) => [p.pid, p])), got = new Map(), served = new Set();
    const known = roots.map((r) => ({ root: r.root.replace(/\/+$/, ''), name: r.name }));
    const folderOf = (cwd) => known.filter((r) => cwd === r.root || cwd?.startsWith(`${r.root}/`)).sort((a, b) => b.root.length - a.root.length)[0] ?? null;
    const program = (p) => sessionBounds.program(p.words);
    const isShell = (p) => sessionBounds.shells.includes(program(p));
    const isTmux = (p) => sessionBounds.isTmux(p.words);
    const given = new Set(agents.map((a) => `${a.pid} ${a.start}`));
    const rowOf = (kind) => sessionBounds.kinds.find((k) => k.kind === kind);
    // a check's runner, whose process id its marker starts with; null when it has gone or the id is another's by now
    const isRunner = (q) => !!q?.words && sessionBounds.scripts(q.words).some((i) => memoryKitScript(q.words[i]) && q.words[i + 1] === 'recurring');
    const runner = (p) => {
      const q = table.get(parseInt(p.env?.RECURRING, 10));
      return isRunner(q) && q.start <= p.start ? q : null;
    };
    const atHome = (home) => known.find((r) => r.root === (home ?? '').replace(/\/+$/, '')) ?? null;
    // A given agent is what its own role says, whatever else its environment has; a supervisor's project is its folder's.
    const agentRow = (p) => { const { ROLE } = p.env; return rowOf({ session: 'owner', responder: 'service', operator: 'service' }[ROLE] ?? ROLE); };
    const marked = (p, env, was, up, rows = sessionBounds.kinds) => {
      for (const row of rows) {
        if (!row.when.some(([k, ...values]) => env[k] && (!values.length || values.includes(env[k])))) continue;
        // a home the tmux server gave says nothing of a session that sets none itself
        const home = row.home === 'known' ? p.env.HOME : env.HOME;
        let at = atHome(home);
        if (rows.length === 1 && row.home === 'folder') at = folderOf(p.cwd);
        if (row.home === 'known' && !at) continue;
        // the operator has none, whatever home its tmux server has
        const none = row.kind === 'service' && env.ROLE === 'operator';
        if (none) at = null;
        // no project of its own: that of the parent it stands under when that is of its kind, else the one it had, else that of the session it was started in, else its folder's
        if (!at && !none) { const from = [sessionBounds.parent(table, p) && up?.kind === row.kind ? up : null, was, up].find((s) => s?.root && (s.kind === row.kind || row.kind === 'check')); at = from ? { root: from.root, name: from.project } : folderOf(p.cwd); }
        if (row.home === 'folder' && !at) continue;
        const raw = row.kind === 'check' ? env.RECURRING.slice(env.RECURRING.lastIndexOf(':') + 1) : (env.ROLE === 'session' ? p.env : env)[row.name] ?? '';
        return { kind: row.kind, id: sessionBounds.id(row.kind, at?.root, raw), root: at?.root ?? null, project: at?.name ?? null, name: raw };
      }
      return null;
    };
    // What one first seen under no session has beside its session's own markers is its tmux server's: a thread's when its
    // role is another; a check's when it is a worker's or planner's, when a tmux here has the same, or when the check's
    // runner has gone; a home when it is a supervisor's, whose launch sets none.
    const servers = procs.filter((p) => isTmux(p) && p.env);
    const stray = (p, k) => {
      const { ROLE, RECURRING } = p.env, own = ['worker', 'planner'].includes(ROLE);
      if (k === 'HOME') return ROLE === 'supervisor' && (!RECURRING || stray(p, 'RECURRING'));
      if (k === 'THREAD') return own || ROLE === 'supervisor';
      return k === 'RECURRING' && (own || servers.some((t) => t.env.RECURRING === RECURRING) || !runner(p));
    };
    const settle = (p) => {
      const parent = sessionBounds.parent(table, p);
      const had = before.get(p.pid), was = had && had.start === p.start ? had : null;
      const past = before.get(p.ppid), above = parent ? got.get(parent.pid) : past?.start <= p.start ? past : undefined;
      if (parent && (served.has(parent.pid) || (isTmux(parent) && parent.env))) served.add(p.pid);
      // unread, it keeps what was known, else what its parent has
      let own = { ...was?.own }, shared = { ...above?.shared, ...was?.shared };
      if (p.env) {
        // Under a tmux that can be asked, what isn't the server's is its own. A role under a shell of none is a pane whose
        // server went. With its parent missing or unread it can't be told.
        const loose = !served.has(p.pid) && (!above?.id || !parent?.env || (p.env.ROLE && (isShell(parent) || !parent.words) && !parent.env.ROLE));
        // with another role it has started another program since: what was its own then may be its shell's
        const asWas = !!was && (was.own.ROLE ?? was.shared.ROLE) === p.env.ROLE;
        // what the kit's own program doesn't have, it set for this one: node takes no orphans over, but as process 1
        const starter = !!parent?.env && !!parent.words && parent.pid !== 1 && sessionBounds.scripts(parent.words).some((i) => memoryKitScript(parent.words[i]));
        own = {}; shared = {};
        for (const [k, v] of Object.entries(p.env)) {
          // a check's: straight under its runner, under what is known to be the check's, or known so itself
          const check = k === 'RECURRING' && ((!!was?.run && was.own[k] === v) || (!!parent && runner(p) === parent) || (!!parent && !!above?.run && above.own[k] === v));
          const its = check || (starter && parent.env[k] !== v) || (above?.shared[k] !== v && ((asWas && was.own[k] === v) || (was?.shared[k] !== v && !(loose && stray(p, k)))));
          (its ? own : shared)[k] = v;
        }
        // all that a tmux server has, its panes get
        if (isTmux(p)) shared = { ...p.env };
      }
      // a pane is no part of the check or the owner's session that happened to start its tmux server
      const up = parent && isTmux(parent) && rowOf(above?.kind)?.job !== 'child' ? null : above;
      // Not given again, it is one while it runs the same: a child caught between its fork and its exec looks like its
      // agent. What is a tmux, a database or a server by now was never one.
      const now = given.has(`${p.pid} ${p.start}`), runs = !now && !was?.agent ? null : p.words ? sessionBounds.id('', p.words.join('\0')) : was?.runs ?? null;
      const agent = (now || (!!was?.agent && (was.runs ?? runs) === runs)) && !sessionBounds.apart(p.words);
      // What an agent starts is its session's, whatever markers it sets, but for another agent and a check straight under
      // its runner; and what a tmux, a database or a server starts goes by its markers again.
      const row = agent && p.env ? agentRow(p) : null, check = !!parent && runner(p) === parent;
      // Where it was first seen says who started it: another parent since is one that takes orphans over. Its environment
      // is needed only under a runner, where it may be a check.
      const from = was?.from ?? p.ppid, stood = !!parent && !!above?.id && from === p.ppid && !!p.words && (!!p.env || !isRunner(parent));
      // an agent not given at this look, whose command line can't be read, may be a child of one that is a tmux by now
      const leads = !!parent && (above?.agent ? !!parent.words || given.has(`${parent.pid} ${parent.start}`) : !!parent.words && !sessionBounds.apart(parent.words));
      const led = !agent && !check && stood && leads && (above.agent || above.led);
      const stays = !agent && !check && !led && !!was?.led;
      const mine = p.env && !led && !stays ? (row && marked(p, p.env, was?.agent ? was : null, null, [row])) ?? (row?.home === 'folder' && !p.cwd ? null : marked(p, own, was?.id ? was : null, up)) : null;
      // an agent that was never read is no one's yet: what it stands under may be another's
      const s = led ? above : mine ?? (agent ? (was?.agent && was.id ? was : null) : was?.id ? was : up?.id ? up : null);
      const e = { pid: p.pid, from, start: p.start, agent, runs: agent ? runs : null, led: led || stays, run: false, own, shared };
      if (s) {
        // straight under its runner, under what is so, or so at an earlier look
        const run = s.kind === 'check' && !sessionBounds.apart(p.words) && (check || (was?.id === s.id && was.run) || (above?.id === s.id && above.run && stood && leads));
        return got.set(p.pid, { ...e, kind: s.kind, id: s.id, root: s.root, project: s.project, name: s.name, run, by: mine ? 'marker' : was?.id && !led ? 'before' : 'parent' });
      }
      const f = folderOf(p.cwd), tree = f && /^\/\.worktrees\/([^/]+)/.exec(p.cwd.slice(f.root.length))?.[1];
      got.set(p.pid, { ...e, kind: tree ? 'folder' : 'none', id: null, root: tree ? f.root : null, project: tree ? f.name : null, name: tree || null, by: tree ? 'folder' : 'none' });
    };
    const upwards = (p) => {
      // parents first; a table read while processes came and went can hold a circle, which open ends
      const chain = [], open = new Set();
      for (let q = p; q && !open.has(q.pid); q = sessionBounds.parent(table, q)) { chain.push(q); open.add(q.pid); if (got.has(q.pid)) break; }
      return chain;
    };
    for (const p of procs) if (!got.has(p.pid)) for (const q of upwards(p).reverse()) if (!got.has(q.pid)) settle(q);
    // one that this look missed is remembered for the next
    for (const [pid, e] of before) if (!got.has(pid) && !e.missed) got.set(pid, { ...e, missed: true });
    return got;
  },
  // Map(id → { id, kind, project, name, processes, memory, agents: [pid] }): each session's totals.
  sessions(procs, owners) {
    const out = new Map();
    for (const p of procs) {
      const e = owners.get(p.pid);
      if (!e?.id || e.start !== p.start) continue;
      if (!out.has(e.id)) out.set(e.id, { id: e.id, kind: e.kind, project: e.project, name: e.name, processes: 0, memory: 0, agents: [] });
      const s = out.get(e.id);
      s.processes++; s.memory += isBytes(p.memory) ? p.memory : 0;
      if (e.agent) s.agents.push(p.pid);
    }
    return out;
  },
  // What a session may use, and the machine's marks: { off, processes, memory, temp, tmp, marks: { tmp, volume, memory },
  // set, problem }. text is bounds.json's, null when there is none; machine is { memory, volume, tmpLimit } in bytes.
  bounds(text, { memory = null, volume = null, tmpLimit = null } = {}) {
    const G = MEMORY_GIB, some = (v) => isBytes(v) && v > 0;
    const b = {
      off: false, processes: 800, memory: some(memory) ? Math.max(4 * G, Math.floor(memory / 6)) : 4 * G, temp: 12 * G, tmp: G / 2,
      marks: { tmp: some(tmpLimit) ? G : null, volume: some(volume) ? Math.min(50 * G, Math.floor(volume / 10)) : null, memory: some(memory) ? Math.floor(memory * 0.85) : null },
      set: [], problem: null,
    };
    if (text === null || text === undefined) return b;
    let o;
    try { o = JSON.parse(text); } catch { o = undefined; }
    if (!memoryIsMap(o) || o.v !== 1) return { ...b, problem: `the bounds file is ${String(text).trim() === '' ? 'empty' : o === undefined ? 'not JSON' : 'not a session-bounds@1 object'}: the defaults apply` };
    const bad = [];
    const take = (to, from, k, ok, name) => { if (!Object.hasOwn(from, k)) return; if (ok(from[k])) { to[k] = from[k]; b.set.push(name); } else bad.push(name); };
    take(b, o, 'off', (v) => typeof v === 'boolean', 'off');
    for (const k of ['processes', 'memory', 'temp', 'tmp']) take(b, o, k, some, k);
    if (memoryIsMap(o.marks)) for (const k of ['tmp', 'volume', 'memory']) take(b.marks, o.marks, k, some, `marks.${k}`);
    else if (Object.hasOwn(o, 'marks')) bad.push('marks');
    if (bad.length) b.problem = `the bounds file has a wrong value for ${bad.join(', ')}: the default applies there`;
    return b;
  },
  // A line for bounds.jsonl, built afresh from the contract's fields, or null when it can't be one. The name and the
  // project are kept only when, with one of roots, they give the session's own id: no other word can pass for them.
  line(o, { roots = [] } = {}) {
    if (!memoryIsMap(o) || !['stop', 'peak'].includes(o.type) || !memoryAtOk(o.at)) return null;
    if (typeof o.session !== 'string' || !/^[0-9a-f]{8}$/.test(o.session) || !sessionBounds.kinds.some((k) => k.kind === o.kind)) return null;
    const l = { v: 1, type: o.type, at: o.at, session: o.session, kind: o.kind };
    const at = typeof o.name !== 'string' ? undefined : [...roots, null].find((r) => sessionBounds.id(o.kind, r?.root.replace(/\/+$/, ''), o.name) === o.session);
    if (at !== undefined) { if (at) l.project = at.name; if (/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(o.name)) l.name = o.name; }
    if (o.type === 'stop') {
      if (['processes', 'memory', 'temp', 'tmp'].includes(o.over)) l.over = o.over;
      if (['tmp', 'volume', 'memory'].includes(o.mark)) l.mark = o.mark;
      if (!l.over && !l.mark) return null;
    }
    for (const k of o.type === 'stop' ? ['used', 'bound', 'processes', 'bytes'] : ['processes', 'memory', 'temp', 'tmp']) if (isCount(o[k])) l[k] = o[k];
    if (o.type === 'stop' && o.dry === true) l.dry = true;
    return l;
  },
  // bounds.jsonl's text: { lines, skipped }. A torn line, one of another version or with no type, and a stop or
  // peak with no session or time is skipped; a newer type is left out.
  read(text) {
    const lines = [];
    let skipped = 0;
    for (const t of String(text ?? '').split('\n')) {
      if (!t.trim()) continue;
      let l = null;
      try { l = JSON.parse(t); } catch {}
      const known = ['stop', 'peak'].includes(l?.type);
      if (memoryIsMap(l) && l.v === 1 && typeof l.type === 'string' && !known) continue;
      if (!memoryIsMap(l) || l.v !== 1 || !known || !memoryAtOk(l.at) || typeof l.session !== 'string') skipped++;
      else lines.push(l);
    }
    return { lines, skipped };
  },
  STOPS: 3, WITHIN_MS: 6 * 3600000, ONE_STOP_MS: 600000, SUSPECT_MS: 600000, GROWING: 0.5,
  // a list from a file: null is an empty one, and an entry that isn't an object is left out
  list: (xs) => (Array.isArray(xs) ? xs.filter(memoryIsMap) : []),
  // Who brought the box down, a row for each boot of a restart loop: { at, loop, session, why }, why 'growing', 'last' or
  // null. starts: [{ at, session }], workers' and planners' alone. boots: every boot, [{ at, loop, died, last }]: loop
  // names the restart loop it is in (null outside one); died is the time of the last look before it, last that look's
  // [{ session, share }], share being the most the session used of any one of its bounds.
  deaths({ starts = [], boots = [] } = {}) {
    const ms = (x) => Date.parse(x.at), list = sessionBounds.list;
    const from = list(starts).filter((s) => Number.isFinite(ms(s))).sort((a, b) => ms(a) - ms(b));
    const all = list(boots).filter((b) => Number.isFinite(ms(b))).sort((a, b) => ms(a) - ms(b));
    return all.flatMap((b, i) => {
      if (!b.loop) return [];
      const row = { at: b.at, loop: b.loop, session: null, why: null }, died = Date.parse(b.died);
      if (!Number.isFinite(died)) return [row];
      const life = from.filter((s) => ms(s) <= died && (i === 0 || ms(s) >= ms(all[i - 1])));
      const order = new Map(life.map((s, n) => [s.session, n]));
      const grew = list(b.last).filter((x) => order.has(x.session) && x.share > sessionBounds.GROWING).sort((x, y) => y.share - x.share || order.get(y.session) - order.get(x.session))[0];
      if (grew) return [{ ...row, session: grew.session, why: 'growing' }];
      const late = life.at(-1);
      return [late && died - ms(late) <= sessionBounds.SUSPECT_MS ? { ...row, session: late.session, why: 'last' } : row];
    });
  },
  // { held, why, count, of } for session { id, kind }: why 'stops', 'growing' or 'suspect'; count of `of` is where its
  // stops stand now. stops: bounds.jsonl's lines; clears: [{ at, session }]; starts and boots as deaths takes them.
  held(session, { stops = [], clears = [], starts = [], boots = [], now, off = false } = {}) {
    const B = sessionBounds, may = !!B.kinds.find((k) => k.kind === session.kind)?.held;
    const mine = (xs, what) => B.list(xs).filter((x) => x.session === session.id && Number.isFinite(Date.parse(x.at))).map((x) => ({ t: Date.parse(x.at), what, x }));
    // in the order they happened; at the same moment a stop and a death come before a clear
    const all = [...mine(B.list(stops).filter((s) => s.type === 'stop' && s.over && !s.dry), 'stop'), ...mine(B.deaths({ starts, boots }), 'death'), ...mine(clears, 'clear')].sort((a, b) => a.t - b.t);
    let why = null, cleared = -Infinity, last = -Infinity, counted = [], suspected = new Set();
    for (const { t, what, x } of all) {
      if (what === 'stop') {
        // the rest of one accident belongs to its first stop, also across a clear
        if (t - last < B.ONE_STOP_MS) continue;
        last = t;
        counted.push(t);
        if (t - cleared <= B.WITHIN_MS || t - (counted.at(-B.STOPS) ?? -Infinity) <= B.WITHIN_MS) why ??= 'stops';
      } else if (what === 'death') {
        if (x.why === 'growing') why ??= 'growing';
        else if (suspected.has(x.loop)) why ??= 'suspect';
        else suspected.add(x.loop);
      } else if (why) { why = null; cleared = t; counted = []; suspected = new Set(); }
      if (!may) why = null;
    }
    return { held: why !== null && !off, why: off ? null : why, count: counted.filter((t) => now - t <= B.WITHIN_MS).length, of: now - cleared <= B.WITHIN_MS || counted.some((t) => t - cleared <= B.WITHIN_MS) ? 1 : B.STOPS };
  },
};
// session-jobs@1 (test/contracts/session-jobs.md): which of a session's processes are a job, and may be stopped.
// Pure like sessionBounds, which says whose each process is; it names nothing outside this region.
export const sessionJobs = {
  v: 1,
  // programs that get no orphans of another's: one gets them that asks the kernel for them, as tini -s, or that is process 1
  // of a process id namespace, as under unshare -pf. A shell can be that too: W2 of the document
  parents: ['node', 'bash', 'sh', 'dash'],
  // { sessions, parts } for procs, sessionBounds.owner's table with each one's sid, the kernel's session id, and owners,
  // what it returned. sessions: Map(id → { id, kind, project, name, processes, memory, agents: [pid], unproven:
  // { processes, memory }, jobs }), the jobs largest first by `by` ('memory' or 'processes'), each { pid, processes,
  // memory, pids: [{ pid, start }] } from its top down. parts is for the next look alone, as its before; of each process,
  // part is 'agent', 'spared', 'job' or 'unproven'.
  list(seen, owners, { before = new Map(), by = 'memory' } = {}) {
    const B = sessionBounds, procs = seen.map((p) => (p.words?.length ? p : { ...p, words: null }));
    const table = new Map(procs.map((p) => [p.pid, p])), parts = new Map(), kids = new Map();
    // With an id there twice, which row is the live process, or a given agent, can't be told, and owners may have it wrong
    // too: nothing is made of such a table, nor of owners.
    if (table.size < procs.length) throw new Error(`session-jobs: process id ${procs.find((p, i) => procs.findIndex((q) => q.pid === p.pid) < i).pid} is in the table twice: read it again`);
    const of = (p) => { const e = owners.get(p.pid); return e && e.start === p.start ? e : null; };
    const settle = (p) => {
      const e = of(p), parent = B.parent(table, p), up = parent && parts.get(parent.pid), had = before.get(p.pid), was = had?.start === p.start ? had : null;
      const id = e?.id ?? null, old = was?.id === id ? was.part : null, kind = B.kinds.find((k) => k.kind === e?.kind)?.job;
      // What a process starts has its kernel session, or leads one of its own (setsid, node's detached). An orphan keeps
      // the one it had, and a tmux and each of its panes lead their own: so one that leads its own is the parent's only
      // where the parent takes no orphans over.
      const own = !!up && Number.isInteger(p.sid) && (p.sid === parent.sid || (p.sid === p.pid && (up.part === 'agent' || sessionJobs.parents.includes(B.program(parent.words)))));
      // where nothing but a job can be: under the session's agent or a job, or a check straight under its runner; only
      // where it was first seen, and has its session from there (led, run)
      const straight = !!e?.run && parseInt(e.own.RECURRING, 10) === p.ppid;
      const under = own && e?.from === p.ppid && (straight || ((e.run || e.led) && (up.part === 'job' || (up.part === 'agent' && kind === 'child'))));
      // a tmux, a database or a server stays one, whatever it runs by now, and so what stands under it
      const apart = !!B.apart(p.words) || !!was?.apart, below = !!up && up.id === id && up.part === 'spared';
      const part = !id ? null : e.agent ? 'agent' : apart || below ? 'spared' : under ? 'job' : old === 'agent' || !old ? 'unproven' : old;
      // up: its parent, as the last look had that when it is missing; the one it had when that id is a younger one's by now
      const above = parent ?? (table.has(p.ppid) ? was?.up : before.get(p.ppid));
      parts.set(p.pid, { pid: p.pid, start: p.start, id, part, agent: !!e?.agent, apart, up: above ? { pid: above.pid, start: above.start } : null });
    };
    for (const p of procs) {
      // parents first; a table read while processes came and went can hold a circle, which open ends
      const chain = [], open = new Set();
      for (let q = p; q && !parts.has(q.pid) && !open.has(q.pid); q = B.parent(table, q)) { chain.push(q); open.add(q.pid); }
      for (const q of chain.reverse()) settle(q);
    }
    // one that this look missed is remembered for the next; after that for as long as one below it is there
    for (const [pid, x] of before) if (!parts.has(pid) && !x.missed) parts.set(pid, { ...x, missed: true });
    for (const x of parts.values()) {
      const q = x.up && !parts.has(x.up.pid) && before.get(x.up.pid);
      if (q && q.start === x.up.start) parts.set(q.pid, { ...q, missed: true });
    }
    // whatever it was taken for, what an agent stands under is in no job
    const kept = new Set(), next = (x) => { const q = x.up && parts.get(x.up.pid); return q && q.start === x.up.start ? q : null; };
    for (const x of parts.values()) if (x.agent) for (let q = next(x); q && !kept.has(q); q = next(q)) kept.add(q);
    // nor is what can't be read now: it may have become a tmux, a database or a server
    const jobOf = (p) => { const x = p && parts.get(p.pid); return x?.part === 'job' && p.words && !kept.has(x) ? x.id : null; };
    const sessions = new Map([...B.sessions(procs, owners)].map(([id, s]) => [id, { ...s, unproven: { processes: 0, memory: 0 }, jobs: [] }]));
    const bytes = (p) => (isBytes(p.memory) ? p.memory : 0);
    for (const p of procs) {
      const up = B.parent(table, p), s = sessions.get(of(p)?.id);
      if (up) { if (!kids.has(up.pid)) kids.set(up.pid, []); kids.get(up.pid).push(p); }
      if (s && !jobOf(p) && parts.get(p.pid).part !== 'agent') { s.unproven.processes++; s.unproven.memory += bytes(p); }
    }
    for (const top of procs) {
      const id = jobOf(top);
      if (!id || jobOf(B.parent(table, top)) === id) continue;
      const job = { pid: top.pid, processes: 0, memory: 0, pids: [] };
      for (const stack = [top]; stack.length;) {
        const p = stack.pop();
        job.processes++; job.memory += bytes(p); job.pids.push({ pid: p.pid, start: p.start });
        stack.push(...(kids.get(p.pid) ?? []).filter((k) => jobOf(k) === id));
      }
      sessions.get(id).jobs.push(job);
    }
    const other = by === 'memory' ? 'processes' : 'memory';
    for (const s of sessions.values()) s.jobs.sort((a, b) => b[by] - a[by] || b[other] - a[other]);
    return { sessions, parts };
  },
};
// The temp files of each session, for the watch: what is in its own folder (session-bounds@1, 8) and its share of /tmp.
// Two ways, added up. Files that are open for writing are found at the look after 1 MB was written, by the writer's
// descriptors, and from 16 MB on each is followed at every look, as are the large ones that a walk found. Whole folders
// are walked in turn by a thread of the lowest priority, one at a time, which no look waits for. An entry of /tmp is the
// session's that was first seen with a file in it open for writing, or working in it, until the entry is gone or the
// session has ended. Names of files are kept in memory alone. It only reads, but for the time of the folder that holds the sessions' folders (touch).
// It says too which job is to be stopped for them (over): one that put them there itself, never one that only runs beside them.
export const boundsTemp = {
  WALK_MS: 20000, WALK_MAX_MS: 600000, BUSY_MS: 60000, EVERY_MS: 900000, REST_MS: 10000, LATE_MS: 60000, GONE_MS: 60000, TOUCH_MS: 3600000,
  SEEN: 2 ** 20, MOST: 2 ** 26, BIG: 2 ** 24, FILES: 200, FDS: 1000, SCANS: 50, AGAIN: 15, HELD: 2000, PART: 0.1,
  // The walk, run in its thread: the blocks of all that is under paths, as du counts them, a file with several names once.
  // It ends after limit ms with what it has by then (cut). big has each file from 1 MB on, so that one that grows or
  // goes later is known for what it was here; whole is false when anything was left out.
  // Its lines are indented, as a line that begins a declaration at column 0 is taken for one of this module's.
  walker: `const { workerData: d, parentPort } = require('node:worker_threads'), fs = require('node:fs'), os = require('node:os');
    let tid = 0; try { tid = Number(fs.readlinkSync('/proc/thread-self').split('/').pop()); os.setPriority(tid, 19); } catch {}
    parentPort.postMessage({ tid });
    const from = performance.now(), dirs = [], twice = new Set(), big = [];
    let bytes = 0, n = 0, whole = true, cut = false;
    const add = (p) => {
      let s; try { s = fs.lstatSync(p); } catch (e) { if (e.code !== 'ENOENT') whole = false; return; }
      if (s.isDirectory()) dirs.push(p);
      else if (s.nlink > 1) { const k = s.dev + ':' + s.ino; if (twice.has(k)) return; twice.add(k); }
      bytes += s.blocks * 512;
      if (s.isFile() && s.blocks * 512 >= d.big) big.push([s.dev + ':' + s.ino, s.blocks * 512, p]);
    };
    for (const p of d.paths) add(p);
    while (dirs.length && !cut) {
      const p = dirs.pop(); let h;
      try { h = fs.opendirSync(p); } catch (e) { if (e.code !== 'ENOENT') whole = false; continue; }
      try { for (let e; !cut && (e = h.readSync());) { if (e.name.includes('\\ufffd')) whole = false; add(p + '/' + e.name); if (++n % 64 === 0) cut = performance.now() - from >= d.limit; } } catch { whole = false; }
      h.closeSync();
    }
    let used = 0; try { used = Number(fs.readFileSync('/proc/thread-self/schedstat', 'utf8').split(' ')[0]) / 1e6; } catch {}
    parentPort.postMessage({ bytes, big, whole: whole && !cut, cut, used });`,
  // { done, stop, used }: done gives the walk's result, or fails; used is the processor time of its thread so far, in ms,
  // and after the thread has ended what it was when last asked.
  walk(paths, limit) {
    let thread = null, ended = false, tid = 0, last = 0;
    const done = import('node:worker_threads').then(({ Worker }) => new Promise((give, fail) => {
      if (ended) return fail(new Error('stopped'));
      thread = new Worker(boundsTemp.walker, { eval: true, env: {}, execArgv: [], workerData: { paths, limit, big: boundsTemp.SEEN }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
      thread.on('message', (m) => { if (m.tid === undefined) give(m); else tid = m.tid; }); thread.once('error', fail); thread.once('exit', () => fail(new Error('its thread ended')));
      // last, as listening for messages holds the process again
      thread.unref();
    }));
    return { done, stop() { ended = true; thread?.terminate(); }, used() { try { if (tid) last = Number(fs.readFileSync(`/proc/self/task/${tid}/schedstat`, 'utf8').split(' ')[0]) / 1e6; } catch {} return last; } };
  },
  // { look, over, stopped, stop, walked, known }. known() is how many jobs are kept for the files that are followed. walked() is the processor time all walks have taken, in ms, which is no part of a look's.
  // look(procs, owners, sessions, roots, used) gives Map(session id → { temp, tmp, part }): bytes, absent while nothing is
  // known, and in part those that are only a lower bound. used(pid) is the reader's: while that is what it
  // was when it was last asked, it can't have written, nor got the count of a child. Without it all are asked.
  // led is boundsStop.led's. over(s, b, at) is as boundsWatch.over, for temp and tmp; stopped(id, place) is told of each stop.
  start(say, { proc = '/proc', temp = os.tmpdir(), tmp = '/tmp', walk = boundsTemp.walk, clock = () => performance.now(), wall = Date.now } = {}) {
    const T = boundsTemp, real = (p) => { try { return fs.realpathSync(p); } catch { return p.replace(/\/+$/, ''); } };
    const dt = `${real(temp)}/dt`, top = real(tmp), wrote = new Map(), files = new Map(), jobs = new Map(), seen = new Map();
    let claims = new Map(), walking = null, free = -Infinity, touched = -Infinity, looks = 0, past = 0, stopped = false, apart = [], labels = new Map(), ran = new Set(), now = new Map(), newest = 0, at = null, did = new Map();
    // Who put what in a large file is never read, only bounded. What one grows by between two looks is a job's that was seen to have it open, no
    // more than that job wrote in that time, and less all that others of its session wrote in it, wherever that was. What those wrote beyond the growth is
    // taken off what the job had before: the count of a child that ended comes to its parent a look late at times. did is what each wrote since the last
    // look, Map(session id → Map(job → { all, disk })), '?' being who wrote before it was first asked. Of a file, by is who was seen with it open, '?' for one of
    // another session, put is what each job put in it, stood what that was a look ago, came what each was given at the look before, and real its bytes without what was only set aside. What only a walk finds, as many small files, is nobody's. at: the last look's time.
    const kind = { temp: 'disk', tmp: 'disk' }, label = (p) => labels.get(`${p.pid} ${p.start}`) ?? `${p.pid} ${p.start}`;
    const count = (id, by, all, disk) => { if (!did.has(id)) did.set(id, new Map()); const m = did.get(id), x = m.get(by); m.set(by, { all: (x?.all ?? 0) + all, disk: (x?.disk ?? 0) + disk }); };
    const share = (id, by, more, place) => { let own = 0, others = 0; for (const [x, w] of did.get(id) ?? []) if (x === by) own = w[kind[place]]; else others += w[kind[place]]; return Math.min(own, more - others); };
    const real1 = (s) => Math.min(s.size, s.blocks * 512);
    // What the files of one place grew by is each job's as one sum, so that what others wrote is taken off once, not once for each file;
    // and first from what came at the look before. grown is Map(file → bytes, below 0 when it got smaller).
    const credit = (grown) => {
      const all = new Map();
      for (const f of grown.keys()) { f.came = new Map([...f.put].map(([by, n]) => [by, n - (f.stood.get(by) ?? 0)])); f.stood = f.put; f.put = new Map(f.put); for (const by of f.by) if (by !== '?') { const k = `${f.id} ${f.place} ${by}`; all.set(k, [...(all.get(k) ?? []), f]); } }
      for (const [k, its] of all) {
        const by = k.split(' ').slice(2).join(' '), { id, place } = its[0], got = (f) => f.put.get(by) ?? 0, ups = its.filter((f) => grown.get(f) > 0 && !f.by.has('?'));
        for (const f of its) if (grown.get(f) < 0) f.put.set(by, Math.max(0, got(f) + grown.get(f)));
        let x = share(id, by, ups.reduce((n, f) => n + grown.get(f), 0), place);
        for (const f of x > 0 ? ups : []) { const n = Math.min(x, grown.get(f)); f.put.set(by, got(f) + n); x -= n; }
        const late = (f) => f.came.get(by) ?? 0;
        if (x < 0) for (const f of its.sort((a, b) => late(b) - late(a))) { const n = Math.min(-x, got(f)); f.put.set(by, got(f) - n); x += n; }
      }
    };
    // a file system in memory is no disk to the kernel's count
    const inMemory = (p) => { try { return [0x1021994, 0x858458f6].includes(fs.statfsSync(p).type); } catch { return false; } };
    const stat = (f, how = fs.lstatSync) => { try { return how(f); } catch { return null; } };
    // a session that hasn't been in a look for a minute has ended; one that a look missed hasn't
    const alive = (id) => clock() - seen.get(id) <= T.GONE_MS;
    // no message of these has a path in it
    const why = (e) => e?.code ?? e?.name ?? 'Error';
    const key = (s) => `${s.dev}:${s.ino}`, born = (s) => `${key(s)}:${s.birthtimeMs}`;
    const job = (id, place) => { const k = `${id} ${place}`; if (!jobs.has(k)) jobs.set(k, { id, place, at: -Infinity, limit: T.WALK_MS, busy: false, fresh: false, got: null }); return jobs.get(k); };
    // Whose the entry of /tmp is that file is in, id's when it is no one's yet or its session has ended. undefined: not one
    // that is counted, as it holds the sessions' own folders or a project; null: it isn't there any more.
    const claim = (file, id) => {
      const name = file.slice(top.length + 1).split('/')[0], entry = `${top}/${name}`;
      if (apart.some((x) => x === entry || x.startsWith(`${entry}/`))) return undefined;
      const s = stat(entry), had = claims.get(name);
      if (!s) { claims.delete(name); return null; }
      if (had?.born === born(s) && alive(had.id)) return had.id;
      claims.set(name, { id, born: born(s) }); job(id, 'tmp').fresh = true;
      return id;
    };
    // What a process has written so far. Its file stays open between looks, which halves the cost; one of a process that
    // has ended reads no more, also when its id is another's by now.
    const small = Buffer.allocUnsafe(1024), open = new Map(), drop = (pid) => { fs.closeSync(open.get(pid)); open.delete(pid); };
    const from = (fd) => small.toString('latin1', 0, fs.readSync(fd, small, 0, small.length, 0));
    const io = (pid) => {
      if (open.has(pid)) { try { return from(open.get(pid)); } catch { drop(pid); } }
      const fd = fs.openSync(`${proc}/${pid}/io`, 'r');
      try { return from(fd); } finally { if (open.size < T.HELD) open.set(pid, fd); else fs.closeSync(fd); }
    };
    // all: what it wrote anywhere, a pipe too; disk: what the kernel counts for a disk, with what the children had that it waited for
    const written = (pid) => { try { const t = io(pid), disk = Number(/^write_bytes: (\d+)/m.exec(t)[1]); return { all: Math.max(Number(/^wchar: (\d+)/m.exec(t)[1]), disk), disk }; } catch { return null; } };
    // what p has open for writing in either place: [{ fd, file, own }]
    const writes = (p) => {
      const of = `${proc}/${p.pid}`, got = []; let fds = [];
      // the id may be another process's by now
      try { if (boundsWatch.stat(p.pid, fs.readFileSync(`${of}/stat`, 'utf8'))?.start === p.start) fds = fs.readdirSync(`${of}/fd`).slice(0, T.FDS); } catch {}
      for (const n of fds) {
        try {
          const fd = `${of}/fd/${n}`, link = fs.readlinkSync(fd), own = link.startsWith(`${dt}/`);
          if (!own && !link.startsWith(`${top}/`)) continue;
          if (parseInt(/^flags:\s+(\d+)/m.exec(fs.readFileSync(`${of}/fdinfo/${n}`, 'utf8'))[1], 8) & 3) got.push({ fd, file: link.replace(/ \(deleted\)$/, ''), own });
        } catch {}
      }
      return got;
    };
    // When as many are followed as may be, one that the last walk has as it is makes room: the one that least was put in.
    const room = () => {
      if (files.size < T.FILES) return true;
      const sum = (f) => [...f.put.values()].reduce((n, x) => n + x, 0), idle = [...files].filter(([k, f]) => jobs.get(`${f.id} ${f.place}`)?.got?.big.get(k) === f.bytes).sort(([, a], [, b]) => sum(a) - sum(b));
      return idle.length > 0 && files.delete(idle[0][0]);
    };
    // the files that p has open for writing, in either place. w.other is the session whose they are
    // when that isn't p's own: once that has ended, p is asked anew.
    const scan = (p, id, w) => {
      // one that works in a place and writes that much makes it due, also when none of its files is open just now: many small ones never are
      if (p.cwd?.startsWith(`${dt}/`)) job(p.cwd.slice(dt.length + 1).split('/')[0], 'temp').busy = true; else if (p.cwd?.startsWith(`${top}/`)) { const whose = claim(p.cwd, id); if (whose) job(whose, 'tmp').busy = true; }
      for (const { fd, file, own } of writes(p)) {
        try {
          const s = fs.statSync(fd), whose = own ? file.slice(dt.length + 1).split('/')[0] : claim(file, id);
          if (!s.isFile() || whose === undefined) continue;
          if (whose && whose !== id) w.other = whose;
          const to = { id: whose ?? id, place: own ? 'temp' : 'tmp', file, fd }, x = key(s), bytes = s.blocks * 512;
          job(to.id, to.place).busy = true;
          if (bytes < T.BIG || (!files.has(x) && !room())) continue;
          // what was in it before is nobody's, and nothing was in one that was made since the last look
          const isNew = at !== null && s.birthtimeMs >= at && s.birthtimeMs <= wall(), f = files.get(x) ?? { bytes: isNew ? 0 : bytes, real: isNew ? 0 : real1(s), by: new Set(), put: new Map(), stood: new Map() };
          files.set(x, Object.assign(f, to)); f.by.add(to.id === id ? label(p) : '?'); w.holds = true;
        } catch {}
      }
    };
    // Each file that is followed, as big as it is now. One that is gone is taken off what the walk had, and as it may only
    // have another name now, its folder is walked again soon and is not fully measured until then.
    const follow = () => {
      const grown = new Map();
      for (const [k, f] of files) {
        const at = f.fd && stat(f.fd, fs.statSync), s = at && key(at) === k ? at : stat(f.file), got = jobs.get(`${f.id} ${f.place}`)?.got, had = got?.big.get(k);
        if (!alive(f.id)) files.delete(k);
        else if (!s || key(s) !== k) { files.delete(k); if (had !== undefined) { got.bytes -= had; got.big.delete(k); } job(f.id, f.place).fresh = true; }
        else {
          const b = s.blocks * 512, more = b - f.bytes; f.bytes = b;
          if (more) job(f.id, f.place).busy = true;
          grown.set(f, real1(s) - f.real); f.real = real1(s);
        }
      }
      credit(grown);
    };
    // The walk whose turn it is: those with an open file or a new entry after a minute, the rest after 15, the one that is
    // latest by that measure first. After each the thread rests for as long as
    // that took, and 10 seconds at least: to start a walk costs the hub's own thread some 10 ms.
    const next = (sessions) => {
      const t = clock(), entries = new Map();
      for (const [name, c] of claims) if (alive(c.id)) entries.set(c.id, [...(entries.get(c.id) ?? []), `${top}/${name}`]);
      // one whose entries are gone, or another's by now, has nothing there any more
      for (const [k, j] of jobs) if (j.place === 'tmp' && !entries.has(j.id)) jobs.delete(k);
      if (walking) { if (t - walking.from > walking.limit + T.LATE_MS) say('the watch: a walk of a temp folder does not end, so none is measured again until it does'); return; }
      if (t < free) return;
      const late = (j) => (t - j.at) / (j.busy || j.fresh ? T.BUSY_MS : T.EVERY_MS);
      const due = [];
      for (const id of sessions.keys()) {
        if (sessionBounds.tempFolder(temp, id)) due.push([job(id, 'temp'), [`${dt}/${id}`]]);
        if (entries.has(id)) due.push([job(id, 'tmp'), entries.get(id)]);
      }
      const first = due.filter(([j]) => late(j) >= 1).sort(([a], [b]) => (late(a) === late(b) ? b.busy - a.busy : late(b) - late(a)));
      for (const [j, paths] of first) {
        if (!paths.some((p) => stat(p))) { Object.assign(j, { at: t, got: null, busy: false }); continue; }
        const was = { busy: j.busy, fresh: j.fresh }, w = walk(paths, j.limit), end = (r) => { walking = null; past += Math.max(w.used?.() ?? 0, r?.used ?? 0); j.at = clock(); free = j.at + Math.max(j.at - t, T.REST_MS); };
        walking = { from: t, limit: j.limit, stop: w.stop, used: w.used };
        Object.assign(j, { busy: false, fresh: false });
        w.done.then((r) => { end(r); j.got = { bytes: r.bytes, big: new Map(r.big), whole: r.whole }; for (const [k, bytes, file] of r.big.sort((a, b) => b[1] - a[1])) if (bytes >= T.BIG && !files.has(k) && files.size < T.FILES / 2) files.set(k, { id: j.id, place: j.place, file, fd: null, bytes, real: bytes, by: new Set(), put: new Map(), stood: new Map() }); if (r.cut) j.limit = Math.min(2 * j.limit, T.WALK_MAX_MS); },
          (e) => { end(); Object.assign(j, { busy: j.busy || was.busy, fresh: j.fresh || was.fresh }); if (!stopped) say(`the watch: a temp folder could not be measured: ${why(e)}`); });
        return;
      }
    };
    // The box's boot takes what is old at the top of the temp folder: this one, all sessions' folders in it, stays new.
    const touch = () => { if (clock() - touched < T.TOUCH_MS) return; touched = clock(); const d = new Date(); fs.promises.lutimes(dt, d, d).catch((e) => { if (e.code !== 'ENOENT') say(`the watch: the temp folder's time could not be set: ${why(e)}`); }); };
    // What session s is over of its temp files: [{ over, used, bound, groups, why }], groups being one job at most: the one that put most
    // there, a tenth of the bound at least, and that has a file there open for writing now. So files that an earlier job left cost no later one its life.
    // at is the look: { table, led }.
    const over = (s, b, { table, led }) => {
      const { job: may, stopAt } = sessionBounds.kinds.find((x) => x.kind === s.kind);
      if (b.off) return [];
      // made once, so that a job that filled both places is one, and is asked to end once
      let groups = null;
      return ['temp', 'tmp'].flatMap((place) => {
        const used = now.get(s.id)?.[place], bound = b[place], need = T.PART * bound, row = { over: place, used, bound, groups: [] };
        if (!(used > (stopAt ?? 1) * bound)) return [];
        if (!may) return [{ ...row, why: 'kind' }];
        if (!groups) { groups = boundsStop.groups(s, led); if (may === 'whole' && groups.length) groups = [{ pids: groups.flatMap((g) => g.pids), leads: new Set(groups.flatMap((g) => [...g.leads])) }]; }
        const puts = (ids) => [...files.values()].filter((f) => f.id === s.id && f.place === place).reduce((n, f) => n + [...new Set(ids)].reduce((m, by) => m + Math.min(f.put.get(by) ?? 0, f.stood.get(by) ?? 0), 0), 0);
        const there = (f) => (place === 'temp' ? f.file.startsWith(`${dt}/${s.id}/`) : !f.own && claims.get(f.file.slice(top.length + 1).split('/')[0])?.id === s.id);
        const [most] = groups.map((g) => ({ g, put: puts([...g.leads, ...g.pids.map(boundsStop.key)]) })).filter((x) => x.put >= need && x.g.pids.some((p) => writes(p).some(there))).sort((x, y) => y.put - x.put);
        return [most ? { ...row, groups: [most.g] } : { ...row, why: puts(s.agents.map((pid) => `${pid} ${table.get(pid)?.start}`)) >= need ? 'agent' : 'old' }];
      });
    };
    // After a stop the files are there still: what runs on is held only to what it puts there from now on.
    const stoppedAt = (id, place) => { for (const f of files.values()) if (f.id === id && f.place === place) { f.put.clear(); f.stood.clear(); } };
    const look = (procs, owners, sessions, roots, used, led = new Map()) => {
      const sums = new Map(), out = new Map(), more = [], t = clock(), began = wall();
      labels = led; did = new Map(); kind.temp = inMemory(dt) ? 'all' : 'disk'; kind.tmp = inMemory(top) ? 'all' : 'disk';
      looks++; touch();
      apart = [dt, ...roots.map((r) => r.root)];
      for (const id of sessions.keys()) seen.set(id, t);
      for (const id of seen.keys()) if (!alive(id)) { seen.delete(id); for (const w of wrote.values()) if (w.other === id) Object.assign(w, { used: null, bytes: 0, need: T.SEEN, other: null }); }
      let i = 0;
      for (const [name, c] of claims) if ((looks + i++) % T.AGAIN === 0) { const s = stat(`${top}/${name}`); if (!s || born(s) !== c.born) claims.delete(name); }
      for (const p of procs) {
        const e = owners.get(p.pid), id = e?.start === p.start ? e.id : null;
        if (!id) continue;
        if (p.cwd?.startsWith(`${top}/`)) claim(p.cwd, id);
        let w = wrote.get(p.pid);
        if (w?.start !== p.start) wrote.set(p.pid, w = { start: p.start, used: null, bytes: 0, need: T.SEEN, other: null, holds: false, all: null, disk: null });
        w.look = looks;
        const now = used ? used(p.pid) : looks;
        // one that has such a file open is asked at each look: a short write costs it less than a tick
        if (now === w.used && !w.holds) continue;
        const io1 = written(p.pid), bytes = io1?.all ?? null;
        // what one had written before it was first asked came since the last look only when it is that young
        if (io1) { if (at !== null) count(id, w.all !== null || p.start >= newest ? label(p) : '?', io1.all - w.all, io1.disk - w.disk); Object.assign(w, io1); }
        if (bytes - w.bytes >= w.need) more.push({ w, p, id, now, bytes }); else w.used = now;
      }
      for (const [pid, w] of wrote) if (w.look !== looks) { wrote.delete(pid); if (open.has(pid)) drop(pid); }
      // Those that wrote most come first; one that is left out is asked again at the next look. Each is asked
      // again after four times as much, 64 MB at most: to list the descriptors of all that write, at every look, is what
      // costs most, and a large file that was found is followed without it.
      more.sort((a, b) => (b.bytes - b.w.bytes) - (a.bytes - a.w.bytes));
      for (const { w, p, id, now, bytes } of more.slice(0, T.SCANS)) { w.used = now; w.bytes = bytes; w.need = Math.min(4 * w.need, T.MOST); scan(p, id, w); }
      // a job none of whose processes is left can't be stopped any more, so a file doesn't keep what it was held for.
      // It is gone when two looks in a row don't have it, as one may miss a process. One that runs has its own key too: what it wrote before it was known to be a job's is under that.
      const live = new Set(procs.flatMap((p) => [label(p), `${p.pid} ${p.start}`])); for (const f of files.values()) for (const by of f.by) if (by !== '?' && !live.has(by) && !ran.has(by)) { f.by.delete(by); f.put.delete(by); f.stood.delete(by); }
      ran = live;
      follow(); next(sessions); at = began;
      for (const p of procs) if (p.start > newest) newest = p.start;
      for (const [k, f] of files) { const j = `${f.id} ${f.place}`; sums.set(j, (sums.get(j) ?? 0) + f.bytes - (jobs.get(j)?.got?.big.get(k) ?? 0)); }
      for (const [k, j] of jobs) if (!alive(j.id)) jobs.delete(k);
      for (const id of sessions.keys()) {
        const o = { part: [] };
        for (const place of ['temp', 'tmp']) {
          const j = jobs.get(`${id} ${place}`), open = sums.get(`${id} ${place}`);
          if (!j?.got && open === undefined) continue;
          o[place] = Math.max(0, (j?.got?.bytes ?? 0) + (open ?? 0));
          if (!j?.got?.whole || j.fresh) o.part.push(place);
        }
        out.set(id, o);
      }
      return (now = out);
    };
    return { look, over, stopped: stoppedAt, stop() { stopped = true; walking?.stop(); for (const pid of open.keys()) drop(pid); }, walked: () => past + (walking?.used?.() ?? 0), known: () => [...files.values()].reduce((n, f) => n + new Set([...f.by, ...f.put.keys(), ...f.stood.keys()]).size, 0) };
  },
};
// The watch: every 2 seconds the machine's hub counts each session's processes, private memory and temp files (session-bounds@1,
// session-jobs@1, boundsTemp), keeps each one's peak of the hour, and stops the job that puts one over its bound (boundsStop, boundsTemp.start's over, boundsTell).
// Beside memory.jsonl it writes, and nothing else does:
//   bounds.jsonl      session-bounds@1's lines: at each hour's end a `peak` a session, its `at` the hour's start; and a
//                     `stop` for a job that was stopped, at most one per bound in 10 minutes. 30 days, but
//                     for a held session's.
//   bounds-look.json  the last look, at most 10 seconds old, replaced whole: { v: 1, at, every (ms between looks), off?,
//                     sessions: [{ session, kind, project?, name?, processes, memory, unproven: { processes, memory },
//                     temp?, tmp?, unmeasured?, share }], hour, peaks, before? }. temp and tmp are bytes, absent while
//                     nothing is known; unmeasured names those that are only a lower bound, and under their bound. share is the most it used of one of its bounds, 1 being all of it. hour and
//                     peaks are the running hour's, so a hub that starts again goes on with them. before is the last
//                     look of the hub before this one, { at, sessions: [{ session, share }] }.
//   bounds-frozen.json and bounds-tell.json: what boundsStop has frozen just now, and what boundsTell has still to tell.
// Names of projects and sessions, counts and sizes: no command line, environment or path is written or logged.
export const boundsWatch = {
  EVERY_MS: 2000, SLOW_EVERY_MS: 5000, SLOW_MS: 50, PACE_MS: 60000, ROOTS_MS: 60000, SAVED_MS: 10000, LINES_MS: 30 * 86400000,
  READ_MS: 1000, READS: 2, STATS: 100, AGAIN: 15, TEXT_MAX: 262144, FIRST_MS: 5000, HELD: 4000, OWED: 10000,
  // /proc/<pid>/stat's text, or null. mark changes when the process runs another program.
  stat(pid, text) {
    const end = text?.lastIndexOf(')') ?? -1;
    if (end < 0) return null;
    const f = text.slice(end + 2).split(' ');
    return { pid, ppid: Number(f[1]), sid: Number(f[3]), start: Number(f[19]), pages: Number(f[21]), used: Number(f[11]) + Number(f[12]), kids: Number(f[8]), ended: f[0] === 'Z' || f[0] === 'X', halted: f[0] === 'T', mark: `${f[19]} ${f[25]} ${f[45]} ${f[47]} ${text.slice(0, end)}` };
  },
  // Gives read(), a table of processes as sessionBounds.owner and sessionJobs.list take it, or null where there is no
  // /proc. Every stat is read first and only then a command line or an environment, as session-jobs@1 asks. What a
  // process runs is remembered until its mark changes; its folder and its shared memory are read again every 15 looks. So is
  // one that has ended, or at once when a new process names it as its parent. The files that can hang (of a process whose
  // memory is locked) are read async, two at most, in the hub's budget of file threads: what doesn't answer in a second is
  // unread at this look, or as it was. spent(f) runs f, which may give a promise, and counts the processor time it took.
  // Each stat stays open between looks, 4,000 at most, which halves its cost: one of a process that has ended reads no more,
  // also when its id is another's by now. read.end() closes them. read.used(pid) is a number that grows when a process used
  // processor time, in ticks, or waited for a child that ended (by the children's page faults), as this last had it.
  reader(proc, { io = fs, share = boxHealthIo, full = boxHealthIoFull } = {}) {
    const W = boundsWatch, out = new Set(), spare = [], open = new Map(), small = Buffer.allocUnsafe(4096);
    let known = new Map(), looks = 0, size = null;
    const from = (fd) => small.toString('utf8', 0, io.readSync(fd, small, 0, small.length, 0));
    const text = (pid, name, keep = false) => {
      let fd = null, got = null;
      try { fd = io.openSync(`${proc}/${pid}/${name}`, 'r'); got = from(fd); } catch {}
      if (keep && got !== null && open.size < W.HELD) open.set(String(pid), fd); else if (fd !== null) io.closeSync(fd);
      return got;
    };
    const drop = (n) => { io.closeSync(open.get(n)); open.delete(n); };
    const stat = (pid) => {
      const n = String(pid);
      if (open.has(n)) { try { return from(open.get(n)); } catch { drop(n); } }
      return text(n, 'stat', true);
    };
    // a row as it was while its text is the same, as most are
    const row = (pid, n = pid) => { const t = stat(n), had = known.get(pid)?.row; if (t !== null && had?.text === t) return had; const p = W.stat(pid, t); if (p) p.text = t; return p; };
    const folder = (pid) => { try { return io.readlinkSync(`${proc}/${pid}/cwd`); } catch { return null; } };
    const slow = (pid, name) => new Promise((done) => {
      io.open(`${proc}/${pid}/${name}`, 'r', (e, fd) => {
        if (e) return done(null);
        const b = spare.pop() ?? Buffer.allocUnsafe(W.TEXT_MAX);
        io.read(fd, b, 0, name === 'cmdline' ? MEMORY_CMDLINE_MAX : b.length, 0, (e2, n) => { const got = e2 ? null : b.toString('utf8', 0, n); spare.push(b); try { io.closeSync(fd); } catch {} done(got); });
      });
    });
    const learn = async (p, x) => {
      const words = await slow(p.pid, 'cmdline'), env = await slow(p.pid, 'environ');
      x.words = words ? memoryWords(words) : null;
      x.env = env === null ? null : sessionBounds.env(env);
      x.cwd = folder(p.pid);
      x.unread = x.words?.length && x.env ? 0 : x.unread + 1;
    };
    const read = async (spent = (f) => f()) => {
      const procs = [], next = new Map(), ask = [];
      let names = null;
      try { names = io.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch { return null; }
      looks++;
      if (open.size) { const there = new Set(names); for (const n of [...open.keys()]) if (!there.has(n)) drop(n); }
      size ??= memoryPageSize(Number(text('self', 'statm')?.split(' ')[1]), process.memoryUsage.rss());
      for (let i = 0; i < names.length; i += W.STATS) {
        if (i) await new Promise((r) => setImmediate(r));
        spent(() => { for (const n of names.slice(i, i + W.STATS)) { const pid = Number(n), had = known.get(pid); const p = had?.ended && (looks + pid) % W.AGAIN ? had.ended : row(pid, n); if (p) procs.push(p); } });
      }
      if (!procs.length) return null;
      spent(() => {
        // The parent of one first seen, as it is by now: it may have become a tmux after its stat was read, or have ended
        // looks ago and its id be another's.
        const at = new Map(procs.map((p, i) => [p.pid, i])), isNew = (p) => known.get(p.pid)?.start !== p.start;
        const parents = new Set(procs.filter(isNew).map((p) => p.ppid));
        for (const pid of parents) {
          const i = at.get(pid), now = i === undefined ? null : row(pid);
          if (!now) continue;
          if (isNew(now)) parents.add(now.ppid);
          procs[i] = now;
        }
        for (const p of procs) {
          const had = known.get(p.pid), old = had?.start === p.start ? had : null, turn = (looks + p.pid) % W.AGAIN === 0;
          const x = old ?? { start: p.start, mark: null, words: null, env: null, cwd: null, memory: null, pages: null, unread: 0 };
          x.row = p;
          next.set(p.pid, x);
          if (p.ended) { Object.assign(x, { words: null, memory: 0, ended: p }); continue; }
          if (x.pages !== p.pages || turn) {
            const [, all, common] = (text(p.pid, 'statm') ?? '').split(' ').map(Number);
            x.memory = Number.isFinite(all - common) ? Math.max(0, all - common) * size : null;
            x.pages = p.pages;
          }
          if (turn) x.cwd = folder(p.pid);
          if (x.mark !== p.mark || (x.unread > 0 && x.unread < 3)) ask.push(p);
          // another program since: what was known is the last one's
          if (x.mark !== null && x.mark !== p.mark) Object.assign(x, { words: null, env: null, unread: 0 });
        }
        // those never read come first
        ask.sort((a, b) => (next.get(a.pid).mark === null ? 0 : 1) - (next.get(b.pid).mark === null ? 0 : 1));
      });
      known = next;
      const until = performance.now() + W.READ_MS;
      const reads = async () => {
        while (ask.length && performance.now() < until) {
          const p = ask[0], x = next.get(p.pid), key = `${proc}/${p.pid}/cmdline`;
          if (out.has(key)) { ask.shift(); continue; }
          const got = out.size < W.READS ? share(key, () => learn(p, x)) : null;
          // the reads that may be out are, the watch's or the hub's, for now; or another reader of the hub has this very
          // file, which is then left for the next look, or one that never answers would keep all the rest from being read
          if (!got) { if (out.size >= W.READS || full()) await new Promise((r) => setTimeout(r, 20)); else ask.shift(); continue; }
          ask.shift(); out.add(key);
          try { await got; x.mark = p.mark; } finally { out.delete(key); }
        }
      };
      let late;
      await spent(() => Promise.race([Promise.all([reads(), reads()]), new Promise((r) => { late = setTimeout(r, W.READ_MS); })]));
      clearTimeout(late);
      return procs.map(({ pid, ppid, sid, start }) => { const { mark, words, env, cwd, memory } = next.get(pid); return { pid, ppid, sid, start, mark, words, env, cwd, memory }; });
    };
    read.used = (pid) => { const r = known.get(pid)?.row; return r && r.used + r.kids; };
    read.end = () => { for (const n of [...open.keys()]) drop(n); };
    return read;
  },
  // The agents of the projects' sessions in procs, and whether one that runs isn't in it: the table is then read again.
  // agentRecord.live is asked with what is under a project's recorded agents alone, all that it can answer from: it goes
  // through all it is given for each of them.
  agents(roots, procs, start) {
    const at = new Map(procs.map((p) => [p.pid, p])), given = [];
    let missing = false, under = null;
    for (const { root } of roots) {
      const run = path.join(root, 'docs', 'devteam', 'run');
      let files = [];
      try { files = fs.readdirSync(agentRecord.dir(run)); } catch { continue; }
      if (!files.length) continue;
      const own = new Set();
      for (const f of files) {
        const [, , pid, t] = agentRecord.name.exec(f) ?? [], p = at.get(Number(pid));
        if (p && String(p.start) === t) own.add(p);
        else if (pid && !p && !missing) missing = start(pid) === Number(t);
      }
      if (!own.size) continue;
      if (!under) { under = new Map(); for (const p of procs) { const u = under.get(p.ppid); if (u) u.push(p); else under.set(p.ppid, [p]); } }
      for (const p of own) for (const c of under.get(p.pid) ?? []) own.add(c);
      given.push(...agentRecord.live(run, [...own]));
    }
    return { given, missing };
  },
  // What session s is over of bounds b: [{ over, used, bound, groups, why }]. groups are the jobs to stop, the largest first
  // until it is under, or all of a check. What is unproven is taken off first (session-jobs@1, 4). why is there when
  // no job is to be stopped. Where the agent is over by itself its jobs are held against the bound without it. led is boundsStop.led's.
  over(s, b, led) {
    const { job, stopAt } = sessionBounds.kinds.find((k) => k.kind === s.kind);
    if (b.off || (s.processes <= b.processes && s.memory <= b.memory)) return [];
    const groups = job ? boundsStop.groups(s, led) : [];
    const taken = new Set(); // what the one bound takes, the other has no need to make up for
    return ['processes', 'memory'].flatMap((over) => {
      const jobs = groups.reduce((n, g) => n + g[over], 0), own = s[over] - s.unproven[over] - jobs, bound = b[over], most = (stopAt ?? 1) * bound, used = own > most ? jobs : own + jobs;
      if (used > most) for (const g of groups.sort((x, y) => y[over] - x[over])) if (g[over] && (job === 'whole' || used - [...taken].reduce((n, x) => n + x[over], 0) > (own > bound && own <= most ? most : bound))) taken.add(g);
      return used > most && taken.size ? [{ over, used, bound, groups: [...taken] }] : s[over] > most ? [{ over, used: s[over], bound, groups: [], why: !job ? 'kind' : own > most ? 'agent' : 'unproven' }] : [];
    });
  },
  // bounds.jsonl's text without what is over 30 days old, but for a session's that is held and not cleared since. Bounds
  // turned off hold no one for now, and end no hold: its lines stay.
  trim(text, now, clears = []) {
    const rows = text.split('\n').flatMap((l) => { let o = null; try { o = JSON.parse(l); } catch {} return memoryIsMap(o) && memoryAtOk(o.at) ? [{ l, o, old: Date.parse(o.at) < now - boundsWatch.LINES_MS }] : []; });
    const stops = new Map();
    for (const l of sessionBounds.read(text).lines) if (l.type === 'stop') stops.set(l.session, [...(stops.get(l.session) ?? []), l]);
    const held = new Set([...stops].filter(([id, own]) => sessionBounds.held({ id, kind: own[0].kind }, { stops: own, clears, now }).held).map(([id]) => id));
    return rows.filter(({ o, old }) => !old || held.has(o.session)).map(({ l }) => `${l}\n`).join('');
  },
  // A file replaced whole: a kill at any moment leaves the old one or the new one.
  async replace(file, text) {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    try { await fs.promises.writeFile(`${file}.tmp`, text); await fs.promises.rename(`${file}.tmp`, file); } catch (e) { await fs.promises.unlink(`${file}.tmp`).catch(() => {}); throw e; }
  },
  // Starts it: { stop }, which is for good. say logs a line once. One look at a time, each a pace after the last one began,
  // or at once when that took longer; what is written never holds up a look. A minute of looks that take over 50 ms of
  // processor time on average makes the pace 5 seconds, and one that doesn't makes it 2 again.
  start(say, scan, { proc = process.env.DEVTEAM_PROC ?? '/proc', dir = path.dirname(memoryFile()), now = Date.now, read = boundsWatch.reader(proc), every = boundsWatch.EVERY_MS, slowEvery = boundsWatch.SLOW_EVERY_MS, machine = machineMemory, paceMs = boundsWatch.PACE_MS, temp, tmp, walk, stop = boundsStop.start(say, { proc, file: path.join(dir, 'bounds-frozen.json') }), tell = boundsTell.start(say, { file: path.join(dir, 'bounds-tell.json') }) } = {}) {
    const W = boundsWatch, file = path.join(dir, 'bounds.jsonl'), lookFile = path.join(dir, 'bounds-look.json');
    const hourOf = (t) => `${new Date(t).toISOString().slice(0, 13)}:00:00Z`;
    let stopped = false, looking = false, timer = null, pace = every, told = false, roots = [], limit = null, rootsAt = -Infinity, asking = null;
    let last = { owners: new Map(), parts: new Map() }, hour = null, peaks = new Map(), saved = -Infinity, saving = false, trimmed = null, before = null, owed = [];
    let disk = Promise.resolve(), cost = 0, minute = { from: performance.now(), sum: 0, n: 0 };
    // stops: the lines of stops; wins: Map(session id → { at, overs }), the 10 minutes from a counted one
    let stops = [], doubt = new Set(), lefts = new Map();
    const wins = new Map(), files = boundsTemp.start(say, { proc, temp, tmp, walk });
    const onDisk = (job) => (disk = disk.then(() => (stopped ? undefined : job())).catch((e) => say(`the watch: ${e?.message ?? String(e)}`)));
    // what else the hub does while a look waits for its reads counts too: a look never seems cheaper than it is.
    // A walk's thread has its own time, which holds up nothing: that is taken off.
    const spent = (f) => {
      const c = process.cpuUsage(), w = files.walked(), add = () => { const u = process.cpuUsage(c); cost += Math.max(0, (u.user + u.system) / 1000 - (files.walked() - w)); };
      let r;
      try { r = f(); } finally { if (typeof r?.then !== 'function') add(); }
      return typeof r?.then === 'function' ? r.finally(add) : r;
    };
    const win = (id, t) => { if (!(Math.abs(t - wins.get(id)?.at) < sessionBounds.ONE_STOP_MS)) wins.set(id, { at: t, overs: new Set() }); return wins.get(id).overs; };
    const text = async (f) => { try { return await fs.promises.readFile(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
    // lines that could not be written are tried again at the next look, the last 10,000 of them
    const append = (lines) => {
      owed = [...owed, ...lines].slice(-W.OWED);
      onDisk(async () => { const now1 = owed; if (now1.length) { await memoryAppend(file, now1.map((l) => JSON.stringify(l)).join('\n')); owed = owed.filter((l) => !now1.includes(l)); } });
    };
    const trim = (t) => { trimmed = t; onDisk(async () => { const was = await text(file); if (was === null) return; const kept = W.trim(was, t, boundsCommand.holds(dir).clears); if (kept !== was) await W.replace(file, kept); }); };
    const know = async () => {
      let scanned = [];
      try { scanned = await scan(); } catch {}
      roots = (await memoryRoots(scanned)).roots;
      limit = machine()?.max ?? null;
    };
    // what a hub before this one stopped, for what belongs to the same 10 minutes and for the count; and the hour it was in:
    // gone on with, or written if it is over and that hub didn't
    const resume = async () => {
      // a file that can't be read is said, and costs neither the hour nor the look
      const written = await text(file).catch((e) => { say(`the watch: ${e?.message ?? String(e)}`); return undefined; }), lines = sessionBounds.read(written ?? null).lines;
      stops = lines.filter((l) => l.type === 'stop' && l.over && !l.dry);
      for (const l of stops) win(l.session, Date.parse(l.at)).add(l.over);
      let o = null;
      try { o = JSON.parse(await text(lookFile)); } catch {}
      if (!memoryIsMap(o) || o.v !== 1 || !memoryAtOk(o.hour) || !Array.isArray(o.peaks)) return;
      if (memoryAtOk(o.at) && Array.isArray(o.sessions)) before = { at: o.at, sessions: o.sessions.filter((s) => typeof s?.session === 'string' && Number.isFinite(s.share)).map(({ session, share }) => ({ session, share })) };
      const was = sessionBounds.read(o.peaks.map((l) => JSON.stringify(l)).join('\n')).lines.filter((l) => l.type === 'peak' && l.at === o.hour && isCount(l.processes) && isCount(l.memory));
      if (o.hour >= hourOf(now())) { hour = o.hour; peaks = new Map(was.map((l) => [l.session, l])); return; }
      if (written === undefined) return;
      const have = new Set(lines.filter((l) => l.type === 'peak' && l.at === o.hour).map((l) => l.session));
      const left = was.filter((l) => !have.has(l.session));
      if (left.length) append(left);
    };
    // sessions of one whole look, or null: a table with a process id twice says nothing, its owners neither
    const judge = async (spent) => {
      for (let n = 0; n < 2; n++) {
        const procs = await read(spent);
        if (!procs) return null;
        const got = spent(() => {
          const { given, missing } = W.agents(roots, procs, (pid) => { try { return W.stat(pid, fs.readFileSync(`${proc}/${pid}/stat`, 'utf8'))?.start; } catch { return null; } });
          if (missing && !n) return null;
          try {
            const owners = sessionBounds.owner(procs, { roots, before: last.owners, agents: given });
            stop.track(procs);
            const l = sessionJobs.list(procs, owners, { before: last.parts });
            return { procs, owners, table: new Map(procs.map((p) => [p.pid, p])), led: boundsStop.led(procs, l, last.led), ...l };
          } catch (e) { if (n) say(`the watch: a look is left out: ${e.message}`); return null; }
        });
        if (got) return got;
      }
      return undefined;
    };
    // Stops what is over, tells whose it is, and gives the lines of it. named is each session's line, with its name when that may be written.
    // Processes and memory come first, as they can't wait; then temp files, whose job is asked to end before it is made to.
    const act = async (got, b, t, named) => {
      const lines = [], rootOf = (s) => [...got.owners.values()].find((e) => e.id === s.id).root, was = doubt, had = lefts; doubt = new Set(); lefts = new Map(); let at = got;
      const again = async () => { const l = await judge((f) => f()); if (l) { last = { ...last, ...l }; at = l; } return l; };
      const round = async (over, ask) => {
        const todo = [...at.sessions.values()].filter((s) => named.has(s.id)).map((s) => [s, over(s)]), groups = new Map();
        for (const [s, rows] of todo) {
          // told when it is so at two looks in a row: a process that is just ending has no command line, and is no job for a moment
          for (const o of rows) if (o.why) { const k = `${s.id} ${o.over}`; doubt.add(k); if (was.has(k)) tell.once(rootOf(s), k, boundsTell.text(named.get(s.id), o)); }
          if (rows.some((o) => o.groups.length)) groups.set(s.id, [...new Set(rows.flatMap((o) => o.groups))]);
        }
        if (!groups.size) return new Set();
        const ended = await stop.run(at, groups, { at: t, stops: owed.filter((l) => l.type === 'stop'), again, ask });
        for (const [s, rows] of todo) {
          const e = ended.get(s.id); if (!e && groups.has(s.id)) { const n = (had.get(s.id) ?? 0) + 1, say1 = (why) => boundsTell.text(named.get(s.id), { ...rows.find((o) => o.groups.length), why }); lefts.set(s.id, n); tell.once(undefined, `${s.id} left`, say1('left')); if (n >= boundsTell.STUCK) tell.once(rootOf(s), `${s.id} stuck`, say1('stuck')); }
          for (const o of e ? rows.filter((x) => x.groups.length) : []) {
            if (ask) files.stopped(s.id, o.over);
            const overs = win(s.id, t), tells = ask || !(overs.has('processes') || overs.has('memory')); if (overs.has(o.over)) continue;
            const l = sessionBounds.line({ type: 'stop', at: new Date(t).toISOString(), session: s.id, kind: s.kind, name: s.name, over: o.over, used: o.used, bound: o.bound, ...e }, { roots });
            overs.add(o.over); lines.push(l); stops = [...stops.filter((x) => Math.abs(t - Date.parse(x.at)) <= 2 * sessionBounds.WITHIN_MS), l];
            const n = sessionBounds.held(s, { stops, now: t }), may = sessionBounds.kinds.find((k) => k.kind === s.kind).held, words = boundsTell.text(l, o, e.processes, { count: n.count, of: may ? n.of : null });
            // the files stay, and so the session stays over: that is told with the stop, and not once more as what nothing was stopped for
            if (tells) tell.add(rootOf(s), words, ask ? `${s.id} ${o.over}` : null);
          }
        }
        return new Set([...groups].filter(([id]) => ended.has(id)).flatMap(([, gs]) => gs.flatMap((g) => [...g.leads])));
      };
      const ended = await round((s) => W.over(s, b, at.led), false);
      // What goes wrong here costs no line of what was stopped just before. A job that was ended just then waits for the
      // next look: it may not be gone yet, with its file open still, and would be taken for one that can't be stopped.
      try { await round((s) => files.over(s, b, at).filter((o) => !o.groups.some((g) => [...g.leads].some((l) => ended.has(l)))), true); } catch (e) { say(`the watch: nothing is stopped for temp files at a look: ${e?.code ?? e?.name ?? 'Error'}`); }
      return lines;
    };
    const look = async (t) => {
      if (performance.now() - rootsAt >= W.ROOTS_MS && !asking) { rootsAt = performance.now(); asking = know().catch((e) => say(`the watch: ${e?.message ?? String(e)}`)).finally(() => { asking = null; }); }
      if (!last.at && asking) {
        let late;
        const known = await Promise.race([asking.then(() => true), new Promise((r) => { late = setTimeout(r, W.FIRST_MS, false); })]);
        clearTimeout(late);
        if (!known) say('the watch: the projects are not known yet, so no session of theirs is counted until they are');
      }
      cost = 0;
      stop.wake();
      const got = await judge(spent);
      if (stopped || got === undefined) return;
      // one listing that failed (no file handle left) is no machine without /proc, also when it is the first
      if (got === null && (last.at || fs.existsSync(path.join(proc, 'self')))) return say('the watch: the processes could not be read at one look');
      if (got === null) { say('the watch: no process can be read here (no /proc), so no session is counted and no bound is enforced'); stopped = true; return; }
      const gap = Math.max(0, t - (last.at ?? t));
      last = { owners: got.owners, parts: got.parts, led: got.led, at: t };
      const b = sessionBounds.bounds(await text(path.join(dir, 'bounds.json')).catch(() => ''), { memory: limit });
      if (stopped) return;
      const held = spent(() => { try { return files.look(got.procs, got.owners, got.sessions, roots, read.used, got.led); } catch (e) { say(`the watch: the temp files are left out of a look: ${e?.code ?? e?.name ?? 'Error'}`); return new Map(); } });
      const iso = new Date(t).toISOString();
      const lines = [];
      // a clock set back goes on with the hour it was in: no hour is written twice
      if (hour === null || hourOf(t) > hour) { lines.push(...peaks.values()); peaks = new Map(); hour = hourOf(t); }
      const sessions = spent(() => [...got.sessions.values()].map((s) => {
        let p = peaks.get(s.id);
        if (!p) peaks.set(s.id, p = sessionBounds.line({ type: 'peak', at: hour, session: s.id, kind: s.kind, name: s.name, processes: 0, memory: 0 }, { roots }));
        p.processes = Math.max(p.processes, s.processes); p.memory = Math.max(p.memory, s.memory);
        const { part = [], ...disk } = held.get(s.id) ?? {}, unmeasured = part.filter((k) => disk[k] <= b[k]);
        for (const [k, v] of Object.entries(disk)) p[k] = Math.max(p[k] ?? 0, v);
        const { session, kind, project, name } = p;
        return { session, kind, project, name, processes: s.processes, memory: s.memory, unproven: s.unproven, ...disk, ...(unmeasured.length ? { unmeasured } : {}), share: Math.max(s.processes / b.processes, s.memory / b.memory, ...Object.entries(disk).map(([k, v]) => v / b[k])) };
      }));
      for (const [k, x] of wins) if (Math.abs(t - x.at) >= sessionBounds.ONE_STOP_MS) wins.delete(k);
      lines.push(...await act(got, b, t, new Map([...got.sessions.keys()].map((id) => [id, peaks.get(id)]))).catch((e) => { say(`the watch: a stop broke off: ${e?.code ?? e?.name}`); return []; }));
      tell.look(roots).catch((e) => say(`the watch: ${e?.code ?? e?.name}`));
      if (lines.length || owed.length) append(lines);
      if (trimmed === null || t - trimmed >= MEMORY_DAY) trim(t);
      // kept on disk when the next look, 3 seconds late, would be too late for it
      if (!saving && (lines.length || t - saved + Math.max(gap, pace) + 3000 > W.SAVED_MS || t < saved)) {
        saving = true;
        const body = JSON.stringify({ v: 1, at: iso, every: pace, ...(b.off ? { off: true } : {}), sessions, hour, peaks: [...peaks.values()], ...(before ? { before } : {}) });
        onDisk(async () => { await W.replace(lookFile, body); saved = t; }).finally(() => { saving = false; });
      }
      minute.sum += cost; minute.n++;
      if (performance.now() - minute.from >= paceMs) {
        const ms = minute.sum / minute.n;
        pace = ms > W.SLOW_MS ? slowEvery : every;
        if (ms > W.SLOW_MS && !told) { told = true; say(`the watch: a look takes ${Math.round(ms)} ms of processor time, over ${W.SLOW_MS}: it looks every ${slowEvery / 1000} seconds while that is so`); }
        minute = { from: performance.now(), sum: 0, n: 0 };
      }
    };
    const go = async () => {
      const began = performance.now();
      looking = true;
      try { await look(now()); } catch (e) { say(`the watch: ${e?.message ?? String(e)}`); }
      looking = false;
      if (stopped) read.end?.();
      else { timer = setTimeout(go, Math.max(0, began + pace - performance.now())); timer.unref?.(); }
    };
    resume().catch((e) => say(`the watch: ${e?.message ?? String(e)}`)).then(() => { if (!stopped) return go(); });
    return { stop() { stopped = true; files.stop(); clearTimeout(timer); if (!looking) read.end?.(); } };
  },
};
// machine memory --bounds [<name>=<value> | <name>=default | off | on …] [--json]: what one session may use on this
// machine (session-bounds@1), what the watch wrote beside it, and the one way to change it. A change is the operator's
// or the owner's, from a shell of their own, and no session's; the watch reads the file again at each look. The holds
// are worked out from the stops and the clears, which a start with --cleared writes (holds, clear).
export const boundsCommand = {
  NAMES: ['processes', 'memory', 'temp', 'tmp'], LATE_MS: 30000,
  FORM: '--bounds takes processes=<a whole number above 0>, memory=<size>, temp=<size> or tmp=<size> (a size is 1MB or more, as 512MB or 16GB), <name>=default, off or on',
  // what the words of a change ask for: { set: Map(key → value, or null for the default) }, or { error }
  parse(words) {
    const set = new Map();
    for (const w of words) {
      const wrong = (why) => ({ error: `${boundsCommand.FORM}; ${why} ${JSON.stringify(w)}` });
      const at = w.indexOf('='), name = at < 0 ? w : w.slice(0, at), value = at < 0 ? null : w.slice(at + 1);
      let key = name, v = null;
      if (value === null && ['off', 'on'].includes(name)) { key = 'off'; v = name === 'off' ? true : null; }
      else if (value === null || !boundsCommand.NAMES.includes(name)) return wrong('not');
      else if (value !== 'default') {
        const size = /^(\d+(?:\.\d+)?)(MB|GB)$/i.exec(value);
        v = name === 'processes' ? (/^\d+$/.test(value) ? Number(value) : 0) : size ? Math.floor(Number(size[1]) * (size[2].toUpperCase() === 'GB' ? MEMORY_GIB : 2 ** 20)) : 0;
        if (!isBytes(v) || v < (name === 'processes' ? 1 : 2 ** 20)) return wrong('not');
      }
      if (set.has(key)) return wrong(`${key === 'off' ? 'off or on' : key} is there twice, the second time as`);
      set.set(key, v);
    }
    return { set };
  },
  // refuses a change from any session: by its role, its other markers, its worktree, or the supervisor's pane
  mayChange() {
    const what = 'memory --bounds', marker = ['DEVTEAM_THREAD', 'DEVTEAM_RECURRING'].find((k) => process.env[k] !== undefined);
    machineSpeaker(what);
    if (marker) die(`machine ${what}: the operator's or the owner's, not from a session (${marker} is set)`);
    // ownerWriter refuses every role, so the operator's is off while it asks: the folder and the pane count for it too
    const role = process.env.DEVTEAM_ROLE;
    if (role === 'operator') delete process.env.DEVTEAM_ROLE;
    ownerWriter('the bounds are changed by the operator, or by the owner in their own terminal');
    if (role === 'operator') process.env.DEVTEAM_ROLE = role;
  },
  // the file with the change made, whole or not at all: null, or why nothing was changed. What the change doesn't name stays.
  write(file, set) {
    if (!fs.existsSync(path.dirname(file))) return `no ${path.dirname(file)}: the hub on ${HUB_PORT} makes it when it first runs here, and until then nothing reads a bound`;
    const locked = () => withLock(file, () => {
      const { text, problem } = boundsCommand.text(file);
      if (problem) return `${file} ${problem}`;
      let o;
      try { o = JSON.parse(text); } catch {}
      if (memoryIsMap(o) && o.v > sessionBounds.v) return `${file} is a newer kit's (v ${o.v}): change it with that one`;
      if (!memoryIsMap(o) || o.v !== sessionBounds.v) o = { v: sessionBounds.v };
      for (const [k, v] of set) if (v === null) delete o[k]; else o[k] = v;
      const tmp = `${file}.${process.pid}.tmp`;
      try { fs.writeFileSync(tmp, `${JSON.stringify(o)}\n`); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); return `${file} can't be written (${e.code})`; }
      return null;
    });
    try { return locked(); } catch (e) { return `${file} can't be locked (${e.code})`; }
  },
  // a file's text, null when there is none; problem says why it can't be read
  text(file) {
    try { return { text: fs.readFileSync(file, 'utf8'), problem: null }; } catch (e) { return { text: null, problem: e.code === 'ENOENT' ? null : `can't be read (${e.code})` }; }
  },
  // Who is held, for whoever asks: { off, stops, clears, problem, of(session, now) }. The stops are bounds.jsonl's, the clears
  // bounds-starts.json's beside it: { v: 1, clears: [{ at, session }] }, written by clear alone. problem says why either can't
  // be read: then nobody can tell who is held, and of holds no one. of leaves `off` to who asks: bounds turned off end no hold.
  holds(dir) {
    const C = boundsCommand, B = sessionBounds, past = C.text(path.join(dir, 'bounds.jsonl')), from = C.text(path.join(dir, 'bounds-starts.json'));
    let o = null;
    try { o = JSON.parse(from.text); } catch {}
    const bad = from.problem ?? (from.text === null || (memoryIsMap(o) && o.v === 1 && (o.clears === undefined || Array.isArray(o.clears))) ? null : 'is damaged, or another kit\'s');
    const stops = B.read(past.text).lines.filter((l) => l.type === 'stop'), clears = bad ? [] : B.list(o?.clears);
    const problem = past.problem ? `the stops file ${past.problem}` : bad ? `the file of cleared holds (${path.join(dir, 'bounds-starts.json')}) ${bad}` : null;
    return { off: B.bounds(C.text(path.join(dir, 'bounds.json')).text).off, stops, clears, problem, of: (s, now) => (problem ? { held: false } : B.held(s, { stops, clears, now })) };
  },
  // Writes that session is cleared: null, or why not. then() writes the act of it, before the clear, so that no clear is without
  // one, and before the lock, as it may wait for the log longer than a lock is kept. That a file can be written here is tried
  // first. A clear goes once it is 31 days old and no stop from before it is left.
  clear(dir, session, at, then) {
    const C = boundsCommand, file = path.join(dir, 'bounds-starts.json'), tmp = `${file}.${process.pid}.tmp`, no = C.holds(dir).problem;
    if (no) return no;
    try {
      fs.writeFileSync(tmp, ''); fs.rmSync(tmp);
      try { then(); } catch (e) { return `the log can't be written (${e.code ?? e.message})`; }
      return withLock(file, () => {
        const { stops, clears, problem } = C.holds(dir);
        if (problem) return problem;
        let o = {};
        try { o = JSON.parse(C.text(file).text) ?? {}; } catch {}
        const old = Date.parse(at) - boundsWatch.LINES_MS - MEMORY_DAY, kept = clears.filter((c) => !(Date.parse(c.at) < old) || stops.some((l) => l.session === c.session && Date.parse(l.at) <= Date.parse(c.at)));
        fs.writeFileSync(tmp, `${JSON.stringify({ ...o, v: 1, clears: [...kept, { at, session }] })}\n`);
        fs.renameSync(tmp, file);
        return null;
      });
    } catch (e) { fs.rmSync(tmp, { force: true }); return `${file} can't be written (${e.code ?? e.message})`; }
  },
  // why a session is held, in few words, and its last stop: what the tick logs of a refused start is its first 200 characters,
  // so the way out comes before the second
  why(h, session, now) {
    const { of } = h.of(session, now), l = h.stops.filter((x) => x.session === session.id && x.over && !x.dry).at(-1), as = (n) => (l.over === 'processes' ? `${n} processes` : `${boundsCommand.size(n)} of ${{ memory: 'memory', temp: 'temp files', tmp: 'files in /tmp' }[l.over]}`);
    return [`held after ${of === 1 ? 'one more stop since it was cleared' : `${sessionBounds.STOPS} stops in 6 hours`}`, `(last ${memoryWhen(l.at)}${l.used === undefined ? '' : `: ${as(l.used)}`})`];
  },
  // all that the command shows, as --json gives it
  view(dir, now) {
    const B = sessionBounds, C = boundsCommand, h = C.holds(dir), own = C.text(path.join(dir, 'bounds.json')), past = C.text(path.join(dir, 'bounds.jsonl')), seen = C.text(path.join(dir, 'bounds-look.json'));
    const machine = { memory: machineMemory()?.max ?? null }, only = (b) => Object.fromEntries(C.NAMES.map((k) => [k, b[k]]));
    const b = B.bounds(own.text, machine), { lines, skipped } = B.read(past.text), stops = lines.filter((l) => l.type === 'stop');
    let look = null;
    try { look = JSON.parse(seen.text); } catch {}
    if (!memoryIsMap(look) || look.v !== 1 || !memoryAtOk(look.at)) { look = null; if (seen.text !== null) seen.problem = 'is damaged, or another kit\'s'; }
    const who = ({ session, kind, project, name }) => ({ session, kind, project, name });
    // the hour that isn't over yet is in the last look alone
    const hour = B.read((Array.isArray(look?.peaks) ? look.peaks : []).map((l) => JSON.stringify(l)).join('\n')).lines, peaks = new Map();
    for (const l of [...lines, ...hour]) {
      // a held session's lines are kept for longer
      if (l.type !== 'peak' || now - Date.parse(l.at) > boundsWatch.LINES_MS) continue;
      const p = peaks.get(l.session) ?? who(l);
      for (const k of C.NAMES) if (isBytes(l[k])) p[k] = Math.max(p[k] ?? 0, l[k]);
      peaks.set(l.session, p);
    }
    const share = (p) => Math.max(...C.NAMES.map((k) => (p[k] ?? 0) / b[k]));
    return {
      v: 1, off: b.off, bounds: only(b), defaults: only(B.bounds(null, machine)), set: b.set.filter((k) => C.NAMES.includes(k)),
      problems: [own.problem ? `the bounds file ${own.problem}: the defaults apply` : b.problem, h.problem, seen.problem && `the watch's last look ${seen.problem}`, skipped ? `${memoryPlural(skipped, 'line')} of the stops file skipped` : null].filter(Boolean),
      stops: past.problem ? null : stops.filter((l) => now - Date.parse(l.at) <= MEMORY_DAY),
      held: h.problem ? null : b.off ? [] : [...new Map(stops.map((l) => [l.session, l])).values()].map((l) => ({ ...who(l), ...h.of({ id: l.session, kind: l.kind }, now) })).filter((x) => x.held),
      peaks: past.problem ? null : [...peaks.values()].sort((x, y) => share(y) - share(x)),
      watch: look ? { at: look.at, every: look.every, looking: Math.abs(now - Date.parse(look.at)) <= C.LATE_MS } : seen.problem ? { at: null } : null,
    };
  },
  size: (b) => (b < MEMORY_GIB ? `${Number((b / 2 ** 20).toFixed(1))} MB` : `${Number((b / MEMORY_GIB).toFixed(2))} GB`),
  lines(v, now) {
    const { NAMES, size } = boundsCommand, as = (k, n) => (k === 'processes' ? String(n) : size(n)), count = (n) => (n === 1 ? '1 process' : `${n} processes`);
    const what = { processes: 'processes', memory: 'memory', temp: 'temp files', tmp: 'files in /tmp' }, who = (l) => `${l.kind} ${l.name ?? l.session}${l.project ? ` of ${l.project}` : ''}`;
    const list = (title, rows, row) => (rows?.length ? [`${title}:`, ...rows.map((r) => `  ${row(r)}`)] : [`${title}: ${rows ? 'none' : 'not known'}`]);
    const stop = (l) => {
      const k = l.over ?? l.mark, over = l.over ? 'its bound' : "the machine's mark";
      return `${memoryWhen(l.at)} ${who(l)}: ${what[k] ?? k}${l.used === undefined ? '' : ` ${as(k, l.used)}`}, over ${over}${l.bound === undefined ? '' : ` of ${as(k, l.bound)}`}; ${l.dry ? 'a job would have been stopped, and nothing was' : 'a job was stopped'}${l.processes === undefined ? '' : ` (${count(l.processes)})`}`;
    };
    const ago = v.watch && Math.round(Math.abs(now - Date.parse(v.watch.at)) / 1000);
    return [
      ...(v.off ? ['BOUNDS ARE OFF: no job is stopped and no session is held, until machine memory --bounds on'] : []),
      ...v.problems,
      'what one session may use:',
      ...NAMES.map((k) => `  ${k} ${as(k, v.bounds[k])} (${v.set.includes(k) ? `set here; the default is ${as(k, v.defaults[k])}` : 'the default'})`),
      ...list('stops in the last day', v.stops, stop),
      ...list('held sessions', v.held, (h) => `${who(h)}: ${h.of === 1 ? 'a stop within 6 hours after it was cleared' : `${sessionBounds.STOPS} stops within 6 hours`}`),
      ...list(`each session's highest peak in the last 30 days${v.peaks && v.watch && !v.watch.at ? ", this hour's not known" : ''}`, v.peaks, (p) => `${who(p)}: ${NAMES.filter((k) => p[k] !== undefined).map((k) => (k === 'processes' ? count(p[k]) : `${what[k]} ${size(p[k])}`)).join(', ')}`),
      !v.watch ? `the watch has not looked here: no hub on ${HUB_PORT} has run on this machine with a kit that has it, or it can't read processes`
        : !v.watch.at ? 'when the watch last looked is not known'
        : v.watch.looking ? `the watch last looked at ${memoryWhen(v.watch.at)}, ${memoryPlural(ago, 'second')} ago`
          : `the watch is not looking: its last look was at ${memoryWhen(v.watch.at)}; no bound counts until the hub on ${HUB_PORT} runs`,
    ];
  },
  run() {
    const C = boundsCommand, dir = path.dirname(memoryFile()), words = argv.slice(1).filter((a) => a !== '--bounds' && a !== '--json').map((a) => a.replace(/^--bounds=/, ''));
    if (words.length) {
      C.mayChange();
      const { set, error } = C.parse(words);
      if (error) die(`${error}; nothing was changed`, 2);
      const why = C.write(path.join(dir, 'bounds.json'), set);
      if (why) die(`${why}; nothing was changed`);
    }
    const now = Date.now(), v = C.view(dir, now);
    if (flags.json) return out(JSON.stringify(v, null, 2));
    if (words.length) out('changed; the watch goes by it from its next look');
    out(C.lines(v, now).join('\n'));
  },
};
// What stops a job for the watch: freezes it from its top down, looks again for what it started meanwhile, and only then
// ends it. Which processes are a job is session-jobs@1's word alone, asked anew at every pass. A stop that makes the session
// held (session-bounds@1, 7) ends its agent too; its pane, worktree and conversation stay, and startGate refuses the next start.
export const boundsStop = {
  PASSES: 5, ASK_MS: 2000,
  key: (p) => `${p.pid} ${p.start}`,
  // Which job each process was in when it was first in one: Map(key → the key of that job's first process). before is what
  // this gave at the look before; a process that is still there keeps its own, but for a job in which an agent stands by now.
  led(procs, { sessions, parts }, before = new Map()) {
    const off = new Set(), met = new Set(); for (let x of parts.values()) if (x.agent) for (; x && !met.has(x); x = parts.get(x.up?.pid)) { met.add(x); off.add(before.get(boundsStop.key(x))); }
    const at = new Map(procs.map((p) => boundsStop.key(p)).filter((k) => before.has(k) && !off.has(before.get(k))).map((k) => [k, before.get(k)]));
    for (const { pids } of [...sessions.values()].flatMap((s) => s.jobs)) { const keys = pids.map(boundsStop.key), one = at.get(keys.find((k) => at.has(k))) ?? keys[0]; for (const k of keys) if (!at.has(k)) at.set(k, one); }
    return at;
  },
  // The jobs of a session as whoever stops them takes them: those that were one job at an earlier look still are. So what a
  // job left behind when a part of it ended goes with it, and counts with it. [{ pids, processes, memory, leads }], a parent before its children.
  groups(s, led) {
    const at = new Map(), all = new Set();
    for (const j of s.jobs) {
      const g = { pids: j.pids, processes: j.processes, memory: j.memory, leads: new Set(j.pids.map((p) => led.get(boundsStop.key(p)))) };
      for (const o of new Set([...g.leads].map((l) => at.get(l)).filter(Boolean))) { // each group that has a label of this one's
        g.pids = [...o.pids, ...g.pids]; g.processes += o.processes; g.memory += o.memory; g.leads = new Set([...o.leads, ...g.leads]); all.delete(o);
      }
      all.add(g); for (const l of g.leads) at.set(l, g);
    }
    return [...all];
  },
  // { track, wake, run }. file holds what is frozen, written before it is; it is there only while something may be.
  // In a test (DEVTEAM_TEST, or a root is named) only what stands under process DEVTEAM_TEST_BOUNDS_ROOT is signalled, or stood
  // there at an earlier look (track): with no root, nothing. Over another /proc than the machine's only the kill that is given is used.
  start(say, { proc = '/proc', file, kill = proc === '/proc' ? (pid, sig) => process.kill(pid, sig) : () => { throw Object.assign(new Error('not here'), { code: 'ESRCH' }); }, env = process.env, askMs = boundsStop.ASK_MS } = {}) {
    const S = boundsStop, { key } = S, root = Number(env.DEVTEAM_TEST_BOUNDS_ROOT) || null, testing = !!(env.DEVTEAM_TEST || env.DEVTEAM_TEST_BOUNDS_ROOT); let seen = new Map(), unread = false, closing = [];
    // null for one that has gone; { blind } where that can't be told (no file handle left), which has no start time and so gets no signal
    const stat = (pid) => { try { return boundsWatch.stat(pid, fs.readFileSync(`${proc}/${pid}/stat`, 'utf8')); } catch (e) { return ['ENOENT', 'ESRCH'].includes(e.code) ? null : { blind: e.code ?? e.name }; } };
    const up = function* (pid, at = stat) { const met = new Set(); for (let p = at(pid); p && p.pid > 1 && !met.has(p.pid); p = at(p.ppid)) { met.add(p.pid); yield p; } };
    const may = (pid, at) => { if (pid <= 1 || pid === process.pid) return false; if (testing) for (const p of up(pid, at)) if (p.ppid === root || seen.get(p.pid) === p.start) return pid !== root; return !testing; };
    const signal = (pid, sig) => { try { kill(pid, sig); return true; } catch (e) { if (e.code !== 'ESRCH') say(`the watch: a process of a job could not be signalled: ${e.code ?? e.name}`); return false; } };
    const track = (procs) => {
      const now = new Map(); if (testing) for (const p of [...procs].sort((a, b) => a.start - b.start || a.pid - b.pid)) if (p.ppid === root || now.get(p.ppid) <= p.start || seen.get(p.pid) === p.start) now.set(p.pid, p.start);
      seen = now;
    };
    const cont = (p) => { const s = stat(p.pid); if (s?.start === p.start && may(p.pid)) signal(p.pid, 'SIGCONT'); return s?.blind; }; // also takes back a SIGSTOP still to come
    const deaf = (why) => { if (why && !unread) say(`the watch: what is frozen can't be read, and is tried again at each look: ${why}`); unread = !!why; };
    const free = (list) => { deaf(list.map(cont).find(Boolean)); if (!unread) try { fs.unlinkSync(file); } catch {} };
    // The agents of sessions that are held now: asked to end, and ended after askMs. One that is still there then is tried again
    // at each look (wake), for as long as it is the same process running the same program. Where that can't be told it waits,
    // and isn't asked any more once its session was cleared, nor while who is held can't be read or bounds are off.
    const is = (p) => { const s = stat(p.pid); return s?.start === p.start && s.mark === p.mark && !s.ended; }, there = (p) => !!stat(p.pid)?.blind || is(p);
    const shut = () => {
      closing = closing.filter(there); if (!closing.length) return;
      const { clears, problem, off } = boundsCommand.holds(path.dirname(file)), now = performance.now();
      closing = closing.filter((p) => p.asked !== undefined || !clears.some((c) => c.session === p.session && Date.parse(c.at) >= p.at));
      for (const p of closing) if ((p.asked === undefined ? !problem && !off : now - p.asked >= askMs) && is(p) && may(p.pid) && signal(p.pid, p.asked === undefined ? 'SIGTERM' : 'SIGKILL')) p.asked ??= now;
    };
    const close = async (agents) => {
      closing.push(...agents); shut();
      for (const end = performance.now() + askMs; agents.some(there) && performance.now() < end;) await new Promise((r) => setTimeout(r, 20));
      shut();
    };
    // whether the stop at `at` makes s held. Its line isn't written yet, nor are those of stops (a full disk)
    const holds = (s, at, stops) => { const h = boundsCommand.holds(path.dirname(file)); return !h.problem && sessionBounds.held(s, { stops: [...h.stops, ...stops, { type: 'stop', session: s.id, at: new Date(at).toISOString(), over: 'processes' }], clears: h.clears, now: at }).held; };
    const wake = () => { // at each look: what a hub that was killed in the middle of a stop had frozen
      shut();
      let text, list = []; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return deaf(e.code === 'ENOENT' ? null : e.code ?? e.name); }
      try { list = sessionBounds.list(JSON.parse(text).frozen).filter((p) => Number.isSafeInteger(p.pid)); } catch {} free(list);
    };
    // Stops groups, Map(session id → [group]), of look, which is judge's; again() gives the next. In its table each has the mark that
    // its command line was read under. ask: they get a SIGTERM first, and askMs to end by themselves. Gives Map(session id → { processes, bytes }), what was ended.
    const run = async (look, groups, { again, ask = false, at = Date.now(), stops = [] }) => {
      const held = new Map(), leads = new Map([...groups].map(([id, gs]) => [id, new Set(gs.flatMap((g) => [...g.leads]))])), ended = new Map(), counted = new Set();
      let next = [...groups].flatMap(([id, gs]) => gs.flatMap((g) => g.pids.map((p) => ({ ...p, id })))), noted = !unread, settled = false;
      // Right before a signal: the way up from each agent, and each one's start time. One with another mark than its command
      // line was read under may be a tmux by now: it is left to the next pass, with all under it. Each is read once for the ways
      // up, or a deep job would cost its depth squared, and once more right before its signal.
      const send = (list, sig) => {
        let lost = false; // one on a way up can't be read: an agent may stand there, so nothing is signalled
        const read = new Map(), at = (pid) => { if (!read.has(pid)) read.set(pid, stat(pid)); lost ||= !!read.get(pid)?.blind; return read.get(pid); }, other = (p, s) => s?.start === p.start && s.mark !== (look.table.get(p.pid)?.mark ?? s.mark);
        const kept = new Set(), left = new Map(list.filter((p) => other(p, at(p.pid))).map((p) => [p.pid, true]));
        const under = (pid) => { const way = []; let is = false; for (const p of up(pid, at)) { if (left.has(p.pid)) { is = left.get(p.pid); break; } const y = look.parts.get(p.pid); if (y?.part === 'job' && other(y, p)) { is = true; break; } way.push(p.pid); } for (const x of way) left.set(x, is); return is; };
        for (const x of look.parts.values()) if (x.agent && at(x.pid)?.start === x.start) for (const p of up(x.pid, at)) kept.add(p.pid);
        return list.filter((p) => {
          const s = stat(p.pid);
          return s?.start === p.start && !s.ended && !other(p, s) && !kept.has(p.pid) && !under(p.pid) && !lost && may(p.pid, at) && signal(p.pid, sig);
        });
      };
      const count = (list, at = look) => { for (const p of list) if (!counted.has(key(p))) { const e = ended.get(p.id) ?? { processes: 0, bytes: 0 }; counted.add(key(p)); ended.set(p.id, { processes: e.processes + 1, bytes: e.bytes + (at.table.get(p.pid)?.memory ?? 0) }); } };
      const theirs = () => [...leads].flatMap(([id, own]) => { const s = look.sessions.get(id); return s ? S.groups(s, look.led).filter((g) => [...g.leads].some((x) => own.has(x))).flatMap((g) => g.pids.map((p) => ({ ...p, id }))) : []; });
      const relook = async () => { const l = await again().catch((e) => { say(`the watch: a look during a stop failed: ${e?.code ?? e?.name}`); }); look = l || look; return !!l; };
      const note = () => { try { fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, frozen: [...held.values(), ...next].map(({ pid, start }) => ({ pid, start })) })); fs.renameSync(`${file}.tmp`, file); return true; } catch (e) { say(`the watch: what is frozen can't be written down, so a job is ended without: ${e.code ?? e.name}`); return false; } };
      try {
        if (ask) { const asked = send(next, 'SIGTERM'), was = look; await new Promise((r) => setTimeout(r, askMs)); count(asked.filter((p) => { const s = stat(p.pid); return !s || s.ended || (s.start && s.start !== p.start); }), was); await relook(); next = theirs(); }
        for (let pass = 1; next.length || !settled; pass++) {
          noted &&= note();
          for (const p of send(next, noted ? 'SIGSTOP' : 'SIGKILL')) { if (noted) held.set(key(p), p); else count([p]); }
          if (pass >= S.PASSES) break;
          const read = await relook(); next = theirs().filter((p) => !held.has(key(p)));
          // a child between its fork and its exec is in no job yet, and a process that waits for a disk isn't frozen yet
          settled = read && !look.procs.some((p) => !p.words?.length && !counted.has(key(p)) && held.has(`${p.ppid} ${look.table.get(p.ppid)?.start}`) && stat(p.pid)?.ended === false) && [...held.values()].every((p) => { const s = stat(p.pid); return !s || s.ended || s.halted || (s.start && s.start !== p.start); });
        }
        // from the bottom up: the end of a parent makes the kernel wake a frozen process group that is left without one
        count(send(theirs().filter((p) => held.has(key(p))).reverse(), 'SIGKILL'));
      } finally { if (held.size || !unread) free([...held].filter(([k]) => !counted.has(k)).map(([, p]) => p)); }
      const over = [...ended.keys()].map((id) => look.sessions.get(id)).filter((s) => s && holds(s, at, stops));
      await close(over.flatMap((s) => s.agents.map((pid) => look.table.get(pid)).filter(Boolean).map(({ pid, start, mark }) => ({ pid, start, mark, session: s.id, at }))));
      return ended;
    };
    return { track, wake, run };
  },
};
// Tells a project's supervisor what the watch stopped, or found over its bound and left alone: one line in its pane, by
// machine tell. What waits is on disk before the first try, and is tried each minute until it is there. No path is kept.
export const boundsTell = {
  EVERY_MS: 60000, AGAIN_MS: 3600000, STUCK: 5, MOST: 200, BYTES: 1900,
  id: (root) => sessionBounds.id('project', root.replace(/\/+$/, ''), ''),
  // s is a line of the session, { session, kind, name? }; o a row of boundsWatch.over; ended how many were ended; n where its stops stand
  text(s, { over, used, bound, why }, ended = null, n = null) {
    const who = `${s.kind} ${s.name ?? s.session}`, what = { memory: 'of memory', temp: `of temp files in dt/${s.session} under the temp folder`, tmp: 'of files in /tmp' }[over], much = `${over === 'processes' ? `${used} processes` : `${boundsCommand.size(used)} ${what}`}, bound ${over === 'processes' ? bound : boundsCommand.size(bound)}`;
    if (ended) return `stopped a job of ${who}: ${much} (${ended} ended). Its files are untouched. Stop ${n.count}${n.of && n.count <= n.of ? ` of ${n.of}` : ''} in 6 hours.`;
    return `${who} is over its bound and nothing was stopped: ${much}. ${{ kind: 'A session of this kind is only reported.', agent: 'It is the agent itself, not a job of its.', unproven: 'What it runs is not known to be a job of its.', old: 'No job that runs now is known to have put them there.', left: 'What it runs could not be stopped at this look.', stuck: 'What it runs could not be stopped at 5 looks in a row.' }[why]}`;
  },
  // machine tell as the operator, with nothing of whatever session started this hub; true once it is in the pane
  send: (root, text) => new Promise((done) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_(HOME|RUN|PROJECT|TICKET|FEATURE|THREAD|RECURRING|OWN_KIT)|TMUX_PANE)$/.test(k)));
    execFile(process.execPath, [ENTRY, 'machine', 'tell', '--', path.basename(root), text], { cwd: os.homedir(), env: { ...env, DEVTEAM_ROLE: 'operator' }, timeout: 60000, killSignal: 'SIGKILL' }, (e) => done(!e));
  }),
  // { add(root, text, key), once(root, key, text), look(roots) }. once tells it once, and again only when key was not reported for an hour;
  // add tells it always, and with a key it counts as the report of that.
  start(say, { file, send = boundsTell.send, clock = () => performance.now() } = {}) {
    const T = boundsTell;
    let waiting = [], over = new Map(), sending = false, tried = -Infinity;
    try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); waiting = sessionBounds.list(o.waiting).filter((w) => typeof w.to === 'string' && typeof w.text === 'string'); over = new Map((Array.isArray(o.over) ? o.over : []).map((k) => [String(k), clock()])); } catch {}
    const save = () => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, waiting, over: [...over.keys()] })); fs.renameSync(`${file}.tmp`, file); } catch (e) { say(`the watch: what is to be told can't be written down: ${e.code ?? e.name}`); } };
    const add = (root, text, key = null) => { if (key) over.set(key, clock()); if (!root) return say(`the watch: ${text}`); waiting = [...waiting, { to: T.id(root), text }].slice(-T.MOST); save(); };
    const once = (root, key, text) => { const isNew = !over.has(key); over.set(key, clock()); if (isNew) add(root, text); };
    const look = async (roots) => {
      for (const [k, t] of over) if (clock() - t >= T.AGAIN_MS) { over.delete(k); save(); }
      if (sending || !waiting.length || clock() - tried < T.EVERY_MS) return;
      sending = true; tried = clock();
      try {
        for (const { root } of roots) {
          const now = [];
          for (const w of waiting.filter((x) => x.to === T.id(root))) { if (now.length && Buffer.byteLength([...now, w].map((x) => x.text).join(' ')) > T.BYTES) break; now.push(w); }
          if (now.length && await send(root, `The machine's hub: ${now.map((w) => w.text).join(' ')}`)) { waiting = waiting.filter((w) => !now.includes(w)); save(); }
        }
      } finally { sending = false; }
    };
    return { add, once, look };
  },
};
/* session-bounds end */
