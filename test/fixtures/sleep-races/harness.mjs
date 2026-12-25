// kit-1273's shared harness for test/interactive-sessions.sleep-races.test.mjs and
// test/interactive-sessions.sleep-subagents.test.mjs: the real Claude Code screens and records
// (cut from Claude Code 2.1.337 on the box, see this folder), planted session and subagent records,
// and a thread session whose stand-in agent the test drives. Never a real session file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { threadsFixture, write } from '../../lib/kit.mjs';
import { cliRead } from '../../lib/cli-source.mjs';

// every spawn here is bounded: tmux and the like 10 s, a kit command 120 s (killed, never waited on)
const T10 = { timeout: 10000, killSignal: 'SIGKILL' };
const KIT = { timeout: 120000, killSignal: 'SIGKILL' };
const NOWHERE = path.join(path.sep, 'nonexistent-devteam-test-path');
// a kit command as the fixtures' own runners run it (no machine readings), bounded
function kit(dt, cwd, env, args) {
  const r = spawnSync(process.execPath, [dt, ...args], { cwd, env: { DEVTEAM_CGROUP: NOWHERE, DEVTEAM_MEMINFO: NOWHERE, ...env }, encoding: 'utf8', ...KIT });
  return { status: r.status, out: String(r.stdout ?? '').trim(), err: `${String(r.stderr ?? '').trim()}${r.error ? ` (${r.error.message})` : ''}` };
}

const FIX = path.dirname(fileURLToPath(import.meta.url));
export const fixtureText = (n) => cliRead(fs.readFileSync, fs, path.join(FIX, n), 'utf8');
const RUNNING = fixtureText('screen-subagent-running.txt').replace(/\n+$/, '').split('\n');
const IDLE_SCREEN = fixtureText('screen-idle.txt').replace(/\n+$/, '').split('\n');
const until = (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); } };
const linux = process.platform === 'linux';
const slug = (cwd) => cwd.replace(/[^a-zA-Z0-9]/g, '-');
const procStart = (pid) => { const st = cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8'); return st.slice(st.lastIndexOf(')') + 2).split(' ')[19]; };

// A session record as Claude Code writes it (S16), planted for a pid, and its subagent records.
function plantSession(cfg, pid, { cwd = fs.readlinkSync(`/proc/${pid}/cwd`), sessionId = '0b0b0b0b-1111-2222-3333-444444444444', startedAt = Date.now() - 60000, start = procStart(pid) } = {}) {
  write(path.join(cfg, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId, cwd, startedAt, procStart: start, version: '2.1.337', kind: 'interactive', entrypoint: 'cli', status: 'idle' }));
  return path.join(cfg, 'projects', slug(cwd), sessionId, 'subagents');
}
// one subagent: running (its meta with no finished), finished, or stopped (TaskStop's last line,
// between tool calls or during one: stopped-tool)
function plantSubagent(dir, id, how = 'running', mtimeMs = Date.now()) {
  const meta = JSON.parse(fixtureText(how === 'finished' ? 'meta-finished.json' : 'meta-running.json'));
  write(path.join(dir, `agent-${id}.meta.json`), JSON.stringify(meta));
  const first = JSON.stringify({ ...JSON.parse(fixtureText('subagent-first-line.jsonl')), agentId: id });
  const jsonl = path.join(dir, `agent-${id}.jsonl`);
  write(jsonl, `${first}\n${how === 'stopped' ? fixtureText('stopped-last-line.jsonl').trim() : how === 'stopped-tool' ? fixtureText('stopped-tool-use-line.jsonl').trim() : JSON.stringify({ isSidechain: true, agentId: id, type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'reading' }] } })}\n`);
  fs.utimesSync(jsonl, new Date(mtimeMs), new Date(mtimeMs));
}

export { RUNNING, IDLE_SCREEN, until, linux, slug, procStart, plantSession, plantSubagent, kit, T10 };

// A thread session whose agent is the stand-in below, on a threads fixture of its own (t.after cleans up).
export function sessionHarness(t, name) {
  const F = threadsFixture(name);
  t.after(() => { try { spawnSync('tmux', ['kill-server'], { env: F.env({}), ...T10 }); } catch {} F.done(); });
  const cfg = F.env({}).CLAUDE_CONFIG_DIR;
  const ctl = path.join(F.base, 'ctl');
  const bin = path.join(F.base, 'bin');
  fs.mkdirSync(ctl, { recursive: true });
  // The stand-in agent: its launch script ends at once while ctl/crash is there, and waits at its shell
  // (a builtin read on a fifo: no CPU, and the pane reads as a shell) while ctl/hold is there; then it
  // runs ctl/prog (claude.cjs, codex.cjs or opencode.cjs: one program, named as the harness). The
  // program writes its session record as Claude Code does unless ctl/nosessions is there, draws
  // ctl/screen with "> " under it, draws it again whenever ctl/redraw changes, and logs its keys.
  const fifo = path.join(ctl, 'hold.fifo');
  assert.equal(spawnSync('mkfifo', [fifo], T10).status, 0, 'mkfifo');
  const src = `const fs=require('fs');const C=${JSON.stringify(ctl)},CFG=${JSON.stringify(cfg)};
fs.appendFileSync(C+'/args.txt',JSON.stringify(process.argv.slice(1))+'\\n');
if(!fs.existsSync(C+'/nosessions')){const st=fs.readFileSync('/proc/self/stat','utf8');const procStart=st.slice(st.lastIndexOf(')')+2).split(' ')[19];const rec={pid:process.pid,sessionId:require('crypto').randomUUID(),cwd:process.cwd(),startedAt:Date.now(),procStart,version:'2.1.337',kind:'interactive',entrypoint:'cli',status:'idle'};fs.mkdirSync(CFG+'/sessions',{recursive:true});fs.writeFileSync(CFG+'/sessions/'+process.pid+'.json',JSON.stringify(rec));fs.writeFileSync(C+'/current.json.tmp',JSON.stringify(rec));fs.renameSync(C+'/current.json.tmp',C+'/current.json');}
const draw=()=>{let s='stand-in agent';try{s=fs.readFileSync(C+'/screen','utf8').replace(/\\n+$/,'');}catch{}process.stdout.write('\\x1b[2J\\x1b[H'+s.split('\\n').join('\\r\\n')+'\\r\\n> ');};
draw();let seen=0;setInterval(()=>{let m=0;try{m=fs.statSync(C+'/redraw').mtimeMs;}catch{}if(m!==seen){seen=m;if(m)draw();}},300);
process.stdin.on('data',(d)=>{fs.appendFileSync(C+'/keys.txt',String(d));process.stdout.write('> ');});
`;
  for (const n of ['claude', 'codex', 'opencode']) write(path.join(bin, `${n}.cjs`), src);
  write(path.join(bin, 'claude'), `#!/bin/sh\nif [ -e ${JSON.stringify(path.join(ctl, 'crash'))} ]; then exit 3; fi\nif [ -e ${JSON.stringify(path.join(ctl, 'hold'))} ]; then read x < ${JSON.stringify(fifo)}; fi\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(bin)}/$(cat ${JSON.stringify(path.join(ctl, 'prog'))}) "$@"\n`);
  fs.chmodSync(path.join(bin, 'claude'), 0o755);
  write(path.join(ctl, 'prog'), 'claude.cjs');
  const agent = path.join(bin, 'claude');
  const settingsFile = path.join(F.old, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, settingsFile, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  Object.assign(j, { owner_sessions: true, agent_command: agent, resume_command: `${agent} --continue`, session_max_live: 3, session_idle_minutes: 1 });
  fs.writeFileSync(settingsFile, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
  F.g(['add', 'docs/devteam/project/settings.md'], F.old);
  F.g(['commit', '-qm', 'settings'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);

  const sup = { DEVTEAM_ROLE: 'supervisor' };
  const dt = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const run = (a, role = {}) => kit(dt, F.old, F.env(role), a);
  const ok = (a, role = {}) => { const r = run(a, role); assert.equal(r.status, 0, `${a.join(' ')}: ${r.err || r.out}`); return r.out; };
  const runAsync = (a, extra) => new Promise((resolve) => execFile(process.execPath, [dt, ...a], { cwd: F.old, env: { DEVTEAM_CGROUP: NOWHERE, DEVTEAM_MEMINFO: NOWHERE, ...F.env({ ...sup, ...extra }) }, encoding: 'utf8', ...KIT }, (err, out, e) => resolve({ status: err?.code ?? 0, out: String(out).trim(), err: String(e).trim() })));
  const lines = () => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const slept = (T) => lines().filter((l) => l.type === 'act' && l.class === 'worker-slots' && String(l.what).startsWith(`slept session session-${T}: `)).length;
  const launches = (T) => lines().filter((l) => l.type === 'act' && l.class === 'worker-slots' && new RegExp(`^(made|resumed) session session-${T} in `).test(String(l.what))).length;
  const notices = (T) => lines().filter((l) => l.type === 'turn' && l.thread === T && /^This thread's agent (started|woke up)/.test(String(l.text ?? ''))).map((l) => l.text);
  const tmux = (a) => spawnSync('tmux', a, { env: F.env({}), encoding: 'utf8', ...T10 });
  const windowOf = (T) => (tmux(['list-windows', '-a', '-F', '#S:#I #W']).stdout ?? '').split('\n').find((l) => l.endsWith(` session-${T}`))?.split(' ')[0] ?? null;
  const screenOf = (T) => { const w = windowOf(T); return w ? tmux(['capture-pane', '-p', '-t', w]).stdout ?? '' : ''; };
  const quietMs = (T) => { const w = windowOf(T); return w ? Date.now() - Number(tmux(['display-message', '-p', '-t', w, '#{window_activity}']).stdout.trim()) * 1000 : 0; };
  const current = () => { try { return JSON.parse(cliRead(fs.readFileSync, fs, path.join(ctl, 'current.json'), 'utf8')); } catch { return null; } };
  const state = (T) => ok(['session', 'state', '--thread', T]);
  const keys = () => { try { return cliRead(fs.readFileSync, fs, path.join(ctl, 'keys.txt'), 'utf8'); } catch { return ''; } };
  // live at its prompt whatever an earlier case left (an older kit slept it where this one keeps it)
  const live = (T) => { if (!windowOf(T) || state(T) !== 'live') { fs.rmSync(path.join(ctl, 'current.json'), { force: true }); ok(['session', 'resume', '--thread', T], sup); } return up(T); };
  const show = (screen) => { write(path.join(ctl, 'screen'), screen.join('\n')); write(path.join(ctl, 'redraw'), String(Date.now())); };
  // the lines held for its pane: a held line's file, or a claim of one by a live process (the watcher
  // typing it), as run/held keeps them (<key>/<time>.json, <key>.claim-<pid>[-<time>])
  const heldFor = (T) => {
    const d = path.join(F.old, 'docs/devteam/run/held');
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    let names = [];
    try { names = fs.readdirSync(d); } catch { return []; }
    return names.flatMap((k) => {
      const m = /^(.*)\.claim-(\d+)(?:-\d+)?$/.exec(k);
      if (m) return decodeURIComponent(m[1]).endsWith(`:session-${T}`) && alive(Number(m[2])) ? [k] : [];
      if (!decodeURIComponent(k).endsWith(`:session-${T}`)) return [];
      try { return fs.readdirSync(path.join(d, k)).filter((n) => n.endsWith('.json')); } catch { return []; }
    });
  };
  // how long ago the kit last typed a line into its pane, in ms, as lastTypedMs reads it: the pane's
  // run/sent/<key>.json, or a claim of it (<key>.json.claim-…); Infinity when it never did, NaN when
  // it has no window
  const typedAge = (T) => {
    const w = windowOf(T);
    const key = w ? tmux(['display-message', '-p', '-t', w, '#S:#W']).stdout?.trim() : '';
    if (!key) return NaN;
    const dir = path.join(F.old, 'docs/devteam/run/sent');
    const base = `${encodeURIComponent(key)}.json`;
    let at = -Infinity;
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n === base || n.startsWith(`${base}.claim-`)); } catch {}
    for (const n of names) { try { const x = Date.parse(JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, n), 'utf8')).at); if (x > at) at = x; } catch {} }
    return Date.now() - at;
  };
  // settled: no turn still held for it (a turn held while it started is typed after SESSION_SILENCE_MS),
  // and the kit's last line into it over a second old, so a sleep's last-typed read sees nothing new
  const settle = (T) => {
    assert.ok(until(() => heldFor(T).length === 0, 60000), 'nothing held for it');
    assert.ok(until(() => typedAge(T) > 1000, 20000), `the kit's last line into it over a second old: ${typedAge(T)} ms`);
  };
  // up at its prompt, its record written by this launch (its pid alive)
  const up = (T, pidBefore = null) => {
    // current.json read once per look: the stand-in may be rewriting it
    let cur = null;
    assert.ok(until(() => { cur = current(); return !!cur && cur.pid !== pidBefore && /^> ?$/m.test(screenOf(T)); }, 30000), `up: ${screenOf(T)}`);
    settle(T);
    return cur;
  };
  // A sleep with its gap held open: `what` runs (session stop or the tick) until its first look is
  // made, `during` runs, then the gap closes. An older kit with no gap runs straight through; the
  // result's `gapped` says whether the gap was reached.
  const gap = path.join(F.base, 'gap');
  const withGap = async (args, during) => {
    write(gap, '');
    const p = runAsync(args, { DEVTEAM_TEST_SLEEP_GAP_FILE: gap });
    let done = false;
    p.then(() => { done = true; });
    for (let i = 0; i < 150 && !done && !fs.existsSync(`${gap}.at`); i++) await new Promise((r) => setTimeout(r, 200));
    await during();
    fs.rmSync(gap, { force: true });
    const r = await p;
    // gapped: the sleep reached its gap (a case that never did proves nothing)
    const gapped = fs.existsSync(`${gap}.at`);
    fs.rmSync(`${gap}.at`, { force: true });
    return { ...r, gapped };
  };
  // the thread in thread list --waiting (an owner thread its session has: "this thread's agent has it")
  const waitingOn = (T) => ok(['thread', 'list', '--waiting'], sup).split('\n').some((l) => l.startsWith(`${T} `));
  const setSettings = (fn) => {
    const t2 = cliRead(fs.readFileSync, fs, settingsFile, 'utf8');
    const m2 = t2.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j2 = JSON.parse(m2[1]);
    fn(j2);
    fs.writeFileSync(settingsFile, t2.replace(m2[1], () => JSON.stringify(j2, null, 2)));
    F.g(['add', 'docs/devteam/project/settings.md'], F.old);
    F.g(['commit', '-qm', 'settings'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
  };
  return { F, cfg, ctl, fifo, sup, run, ok, slept, launches, notices, tmux, windowOf, screenOf, quietMs, current, state, keys, live, show, heldFor, up, settle, withGap, waitingOn, setSettings, lines };
}
