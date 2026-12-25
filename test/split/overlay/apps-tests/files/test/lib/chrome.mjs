// Real headless Chrome, driven over the DevTools Protocol: real mouse and key events, for what a
// synthetic DOM event can't show (where focus goes, what a space bar scrolls). A machine with no
// Chrome, or a Node with no WebSocket (before 22), skips what needs it.
import { execFile, spawn, spawnSync } from 'node:child_process';
import diagnostics from 'node:diagnostics_channel';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach } from 'node:test';

const found = () => {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (fs.existsSync(mac)) return mac;
  for (const c of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) { const r = spawnSync('sh', ['-c', `command -v ${c}`], { encoding: 'utf8' }); if (r.status === 0) return r.stdout.trim(); }
  return null;
};
export const chromePath = found();
export const canDrive = !!chromePath && typeof WebSocket === 'function';

// 'an alert', 'a confirm': a dialog's type with its article
const an = (w) => `${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}`;
const KEYS = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowLeft: 37, ArrowRight: 39 };
const CODES = { ' ': 'Space' };

// What openChrome starts Chrome with. The second line keeps each browser small on a shared machine:
// at most two renderer processes, no extensions, component updates or background requests, and a
// 256 MB JavaScript heap per renderer.
export const chromeArgs = (profile) => [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
  '--renderer-process-limit=2', '--disable-extensions', '--disable-component-update', '--disable-background-networking', '--js-flags=--max-old-space-size=256',
  'about:blank',
];

// kit-986 (apps@1, APPS-S4): a CSP violation on any page openChrome opens fails the test. A listener in an
// isolated world of every new document of a tab (its frames in the tab's process too, so the page's own
// world gets no global and no listener) hands each trusted securitypolicyviolation to a binding. From then
// on every call on that page fails, unsent, naming each violation; a test that hasn't taken one by its end
// fails then (afterEach, below), and the browser's close() fails on one seen after. A frame refused by its own
// frame-ancestors fires no event, so the Audits domain reports that one. A test that breaks the policy on
// purpose takes them with page.violations(), and only what it took is spared; violations(which) takes only those
// which(v) is true of (kit-1092), so any other stays and fails as before. spare(which) takes each that which(v) is
// true of as it is seen, until the function it returns is called: none of those fails a call, afterEach or close().
export const CSP_WORLD = 'devteam-csp';
export const CSP_BINDING = '__devteamCspViolation';
export const CSP_LISTENER = `addEventListener('securitypolicyviolation', (e) => { if (e.isTrusted) ${CSP_BINDING}(JSON.stringify({ directive: e.effectiveDirective, blocked: e.blockedURI, document: e.documentURI, line: e.lineNumber, sample: e.sample })); }, true);`;
// one violation in words: the directive, what it blocked ('inline' for an inline script or style) and where
export const cspSaid = (v) => `${v.directive} blocked ${v.blocked || '(nothing named)'} at ${v.document}${v.line ? `:${v.line}` : ''}${v.sample ? ` (${JSON.stringify(String(v.sample).slice(0, 40))})` : ''}`;
const cspFailure = (vs) => `CSP violation${vs.length > 1 ? `s (${vs.length})` : ''}: ${vs.map(cspSaid).join('; ')}`;
// Every violation seen while a test runs, of every tab of every browser. One the test hasn't taken by its end
// fails that test here (its own call may have failed on it and been swallowed by a poll, or no call came), named,
// and the test's full name and the violation go to stderr. Then it is taken: the next test, and close(), are
// judged on their own (kit-986, APPS-S4; ruling m-20261127-200831804).
const cspFresh = [];
afterEach((t) => {
  const left = cspFresh.splice(0).filter((x) => !x.taken);
  if (!left.length) return;
  for (const x of left) x.taken = true;
  const said = cspFailure(left.map((x) => x.v));
  process.stderr.write(`devteam harness: ${JSON.stringify(t.fullName ?? t.name)}: ${said}\n`);
  throw new Error(`${said} (seen while this test ran; not taken by its end)`);
});

// A process's state, the third field of /proc/<pid>/stat, in a word
const STATES = { R: 'running', S: 'sleeping', D: 'uninterruptible', T: 'stopped', t: 'traced', Z: 'zombie', X: 'dead', I: 'idle', P: 'parked', W: 'paging', K: 'wakekill' };
// A Chrome process's type, from its command line (Chrome rewrites it into one line: its --type=, and a
// utility's --utility-sub-type=): no --type is the browser itself.
const typeOf = (cmdline) => {
  const type = cmdline.match(/(?:^|[\s\0])--type=([^\s\0]+)/)?.[1];
  if (!type) return 'browser';
  if (type === 'gpu-process') return 'GPU';
  if (type !== 'utility') return type;
  const sub = cmdline.match(/(?:^|[\s\0])--utility-sub-type=([^\s\0]+)/)?.[1] ?? '';
  return { 'network.mojom.NetworkService': 'network', 'storage.mojom.StorageService': 'storage' }[sub] ?? (sub ? `utility ${sub.split('.').pop()}` : 'utility');
};
// /proc/<pid>/stat after the command's name (which may hold spaces and parentheses): its state, and utime + stime
const statOf = (text) => { const f = text.slice(text.lastIndexOf(')') + 2).split(' '); return { state: f[0], ticks: Number(f[11]) + Number(f[12]) }; };

// The machine's processes as [pid, process group] pairs, by one ps (which reads no command line), killed at ms
const listed = (ms) => new Promise((ok, no) => execFile('ps', ['-e', '-o', 'pid=,pgid='], { timeout: ms, killSignal: 'SIGKILL' }, (e, out) => (e ? no(new Error(e.killed ? `ps: no answer in ${ms / 1000} s` : `ps: ${e.message.split('\n')[0]}`)) : ok(out.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number))))));

// The two places every /proc read and ps in this test process takes, whichever call it is for: node's file reads share
// one pool of threads (4 by default), so a read the kernel holds holds one of them until it settles, and two places in
// all leave the pool at least two. A place is given back only when its read settles, never when a caller gives up.
const places = { inFlight: 0, queue: [] };
const take = () => (places.inFlight < 2 ? (places.inFlight++, Promise.resolve()) : new Promise((r) => places.queue.push(r)));
const give = () => { const next = places.queue.shift(); if (next) next(); else places.inFlight--; };

// Every process of the Chrome whose process group is pgid (the group close() signals), each with its type
// (browser, zygote, GPU, network, storage, another utility, each renderer), its state and its CPU over about
// `window` ms. Which processes: one ps of the machine; the rest from each one's /proc/<pid>/stat (twice) and
// cmdline. Every read, the ps counted as one, takes one of the module's two places (above), so across every
// call at once at most two reads are in flight. Each read is waited for `each` ms (the ps, a process to
// start, `2 * each`) and the whole look `total` ms; what was not read by then says so (a call after held
// reads that never settle reads nothing, and says so).
// io ({ proc, list, readFile }) is this machine's unless a test gives its own.
export async function processesOf(pgid, { io = { proc: fs.existsSync('/proc/self/stat'), list: listed, readFile: fs.promises.readFile }, each = 1000, window = 1000, total = 4000 } = {}) {
  if (!io.proc) return 'processes: no /proc here';
  let over = false;
  const read = async (f, ms = each) => {
    await take();
    if (over) { give(); throw new Error('not read in time'); }
    const r = Promise.resolve().then(f);
    r.then(give, give);
    let t;
    try { return await Promise.race([r, new Promise((_, no) => { t = setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms); })]); } finally { clearTimeout(t); }
  };
  const file = (pid, name) => read(() => io.readFile(`/proc/${pid}/${name}`, 'utf8'));
  const rows = new Map(); // pid -> { type, s0, at0, s1, at1, gone }
  let head = null; // what stops the list itself
  const look = (async () => {
    try { for (const [pid, pg] of await read(() => io.list(2 * each), 2 * each)) if (pg === pgid) rows.set(pid, {}); } catch (e) { head = `the list of processes: ${e.message}`; return; }
    const at = (r, k) => async (p) => { const t = Date.now(); const s = statOf(await p); r[k] = s; r[`at${k[1]}`] = t; };
    const each0 = [...rows].map(([pid, r]) => Promise.all([
      file(pid, 'stat').then((x) => at(r, 's0')(x)).catch((e) => { if (e.code === 'ENOENT') r.gone = true; }),
      file(pid, 'cmdline').then((x) => { r.type = typeOf(x); }, (e) => { if (e.code === 'ENOENT') r.gone = true; }),
    ]));
    await Promise.all(each0);
    const firsts = [...rows.values()].filter((r) => r.s0).map((r) => r.at0);
    if (!firsts.length) return;
    await new Promise((ok) => setTimeout(ok, Math.max(0, Math.min(...firsts) + window - Date.now())));
    await Promise.all([...rows].filter(([, r]) => r.s0 && !r.gone).map(([pid, r]) => file(pid, 'stat').then((x) => at(r, 's1')(x)).catch((e) => { if (e.code === 'ENOENT') r.gone = true; })));
  })();
  let cut;
  const ended = await Promise.race([look.then(() => false), new Promise((r) => { cut = setTimeout(() => r(true), total); })]);
  clearTimeout(cut);
  over = true;
  if (head) return `processes: ${head}`;
  const said = [...rows].sort(([a], [b]) => a - b).map(([pid, r]) => {
    const type = r.type ?? 'type unread';
    if (r.gone) return `${type} ${pid} gone`;
    const s = r.s1 ?? r.s0;
    if (!s) return `${type} ${pid} state unread`;
    // a tick is 10 ms (USER_HZ 100)
    const cpu = r.s1 && r.s0 ? `${Math.round((((r.s1.ticks - r.s0.ticks) * 10) / Math.max(1, r.at1 - r.at0)) * 100)}% cpu` : 'cpu unread';
    return `${type} ${pid} ${s.state} ${STATES[s.state] ?? 'unknown'} ${cpu}`;
  });
  if (!rows.size) said.push('none found');
  if (ended) said.push(`cut at ${total / 1000} s`);
  return `processes: ${said.join(', ')}`;
}

// What removes a Chrome's folder if this process dies without removing it (a SIGKILL, or a signal node
// doesn't turn into 'exit'): a shell waiting on a pipe from this process. A line on it is "removed here",
// and it exits. End of file with no line is this process gone: it kills Chrome's process group ($1) and
// removes the folder ($2), trying for 5 s while the group's last processes go.
export const REAPER = 'read -r line && exit 0; [ -n "$2" ] || exit 0; kill -9 "-$1" 2>/dev/null; i=0; while [ "$i" -lt 50 ]; do rm -rf -- "$2" 2>/dev/null; [ -e "$2" ] || exit 0; i=$((i + 1)); sleep 0.1; done';

// Every TCP connection this process has open as a client (kit-1718), so a page finds the one its WebSocket runs
// on, which can be one an earlier fetch made and kept.
const sockets = new Set();
diagnostics.subscribe('net.client.socket', ({ socket }) => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });

// A page connection that closed (kit-1718): every call on that page fails for good with this code, so a wait
// that reads an error as "not yet" ends at once through endIfGone, saying what it waited for and why the
// connection closed.
const PAGE_GONE = 'DEVTEAM_PAGE_GONE';
export const pageGone = (e) => e?.code === PAGE_GONE;
const goneError = (message, cause) => Object.assign(new Error(message, { cause }), { code: PAGE_GONE });
export const endIfGone = (e, what) => { if (pageGone(e)) throw goneError(`${what}: ${e.message}`, e); };
// A test's first load, tried once more when its page connection closes under it, and only then: a timeout or
// a failed assertion fails the test at once, and so does a second close. visit opens its own Chrome and loads
// the page, and nothing else: the test must not have acted on the page yet. Each retry prints one line that
// starts with RETRIED, with the cause, so a search of CI's logs finds them all.
export const RETRIED = 'FIRST LOAD RETRIED (page connection closed)';
export async function firstLoad(t, visit) {
  try { return await visit(); } catch (e) {
    if (!pageGone(e)) throw e;
    t.diagnostic(`${RETRIED}: ${e.message.replace(/\s+/g, ' ')}`);
    return visit();
  }
}

export async function openChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-chrome-'));
  // Its own process group, so its helpers go with it: one left holding the stderr pipe open keeps this
  // test process (and the job) alive after every test has finished.
  // Chrome's own temp folders (org.chromium.Chromium.*) go in t/ inside the profile, removed with it: a
  // killed Chrome leaves them, and loose in the machine's temp folder they piled up by the thousand.
  // Chrome is told TMPDIR=t, relative to its working folder, the profile: a socket's path is capped at
  // 107 bytes, which an absolute one under a long temp folder passes.
  const tmp = path.join(profile, 't');
  fs.mkdirSync(tmp);
  const proc = spawn(chromePath, chromeArgs(profile), { cwd: profile, stdio: ['ignore', 'ignore', 'pipe'], detached: true, env: { ...process.env, TMPDIR: 't' } });
  const signal = (sig) => { try { process.kill(-proc.pid, sig); } catch { try { proc.kill(sig); } catch {} } };
  const reaper = spawn('/bin/sh', ['-c', REAPER, 'devteam-chrome-reaper', String(proc.pid), profile], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  reaper.on('error', () => {});
  reaper.stdin.on('error', () => {});
  reaper.unref();
  reaper.stdin.unref();
  // Chrome's group killed and its folder removed, once: when Chrome exits, at close(), or as this process
  // exits. The reaper stands down only once the folder is gone; otherwise it tries again.
  let removed = false;
  const remove = (retry) => {
    if (removed) return;
    removed = true;
    signal('SIGKILL');
    try { fs.rmSync(profile, { recursive: true, force: true, ...(retry && { maxRetries: 5, retryDelay: 100 }) }); } catch {}
    try { reaper.stdin.end(fs.existsSync(profile) ? '' : 'removed\n'); } catch {}
  };
  const atExit = () => remove(false);
  process.once('exit', atExit);
  proc.once('exit', () => remove(true));
  let err = '';
  const base = await new Promise((resolve, reject) => {
    const failing = setTimeout(() => { signal('SIGKILL'); reject(new Error(`chrome said nothing for 60 s: ${err.slice(0, 400)}`)); }, 60000);
    proc.stderr.on('data', (b) => { err += b; const m = err.match(/DevTools listening on ws:\/\/([^/]+)\//); if (m) { clearTimeout(failing); resolve(`http://${m[1]}`); } });
    proc.on('exit', () => { clearTimeout(failing); reject(new Error(`chrome exited: ${err.slice(0, 400)}`)); });
  });
  // from here nothing about the browser holds this process open, whatever a test does or doesn't close
  proc.unref();
  proc.stderr.unref();
  let closing = null;
  // A timer is pending for as long as close() is: SIGKILL at 3 s, then a 5 s bound on the exit. Chrome
  // and its stderr are unref'd, so without one a Chrome slow to act on SIGTERM would let this process's
  // event loop empty while close() waits for its exit, and node would cancel every test left in the
  // file. If even SIGKILL brings no exit in 5 s, close() ends anyway.
  // kit-986: each page's CSP violations (below), so close() fails on one no test took
  const cspOf = [];
  const close = () => (closing ??= new Promise((r, no) => {
    let last = null;
    const hard = setTimeout(() => { signal('SIGKILL'); last = setTimeout(done, 5000); }, 3000);
    function done() {
      clearTimeout(hard);
      clearTimeout(last);
      signal('SIGKILL'); // whatever helpers outlived it
      process.off('exit', atExit);
      proc.off('exit', done);
      proc.stderr.destroy();
      remove(true);
      // Chrome is gone and its folder with it; a violation no test took fails close() now
      const left = cspOf.flatMap((c) => c.take());
      if (left.length) no(new Error(cspFailure(left)));
      else r();
    }
    // 'exit', not 'close': Chrome's helpers can hold its stderr open after it is gone
    if (proc.exitCode !== null || proc.signalCode !== null) return done();
    proc.once('exit', done);
    signal('SIGTERM');
  }));
  // The JS dialogs open on this browser's tabs, by target id (a page with Page.enable is told of
  // them): one holds its tab, and every tab its renderer runs, until it is answered, and nothing here
  // answers one. Kept after this side's socket to the tab closes (the tab and its dialog stay: a test
  // that gave up on a tab and dropped it, say), until Chrome's list no longer has the tab.
  const dialogs = new Map();
  // What Chrome was doing when a call on tab tid got no answer. Each look at Chrome's own endpoint is
  // raced with a second or two, and all of them with 6 s, so a Chrome that answers nothing still lets
  // the call fail soon; what was seen by then is said, and a look that failed says how.
  const whatChromeDid = async (tid, heard) => {
    const out = [];
    // every process of this Chrome, read from /proc beside the looks at its endpoint (bounded at 4 s, so done
    // by the 6 s cut), said last
    const procs = processesOf(proc.pid);
    const stop = new AbortController();
    let b = null;
    const within = (ms, p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t)); };
    const ago = (at) => `${((Date.now() - at) / 1000).toFixed(1)} s`;
    const looks = (async () => {
      const tab = out.push(`tab ${tid.slice(0, 8)}`) - 1;
      const open = out.length;
      // each dialog still open, said after the tab
      const said = () => out.splice(open, 0, ...[...dialogs].map(([id, d]) => `${an(d.type)} dialog (${JSON.stringify(String(d.message).slice(0, 80))}, at ${d.url}) open on ${id === tid ? 'this tab' : `tab ${id.slice(0, 8)}`} for ${ago(d.at)}`));
      out.push(`last heard on its socket: ${heard.length ? heard.slice(-4).map((h) => `${h.what} ${ago(h.at)} ago`).join(', ') : 'nothing'}`);
      out.push(proc.exitCode !== null || proc.signalCode !== null ? `Chrome exited (${proc.exitCode ?? proc.signalCode})` : 'Chrome running');
      try {
        const list = await within(2000, fetch(`${base}/json/list`, { signal: stop.signal }).then((r) => r.json()));
        const t = list.find((x) => x.id === tid);
        out[tab] += t ? ` at ${t.url}` : ' not listed (closed or crashed)';
        // a dialog whose tab is gone went with it
        const ids = new Set(list.map((x) => x.id));
        for (const id of dialogs.keys()) if (!ids.has(id)) dialogs.delete(id);
        said();
      } catch (e) { out[tab] += ` (Chrome's list of tabs: ${e.message})`; said(); }
      const v = await within(2000, fetch(`${base}/json/version`, { signal: stop.signal }).then((r) => r.json()));
      b = new WebSocket(v.webSocketDebuggerUrl);
      await within(2000, new Promise((ok, no) => { b.onopen = ok; b.onerror = () => no(new Error('could not reach it')); }));
      let n = 0;
      const calls = new Map();
      b.onmessage = (m) => { const o = JSON.parse(m.data); const c = calls.get(o.id); if (!c) return; calls.delete(o.id); if (o.error) c.no(new Error(o.error.message)); else c.ok(o.result); };
      const call = (ms, method, params = {}, sessionId) => within(ms, new Promise((ok, no) => { const id = ++n; calls.set(id, { ok, no }); b.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) })); }));
      // a second session on the same tab (closing the socket below ends it): does the page answer anyone?
      try {
        const { sessionId } = await call(1000, 'Target.attachToTarget', { targetId: tid, flatten: true });
        const t = Date.now();
        out.push(await call(2000, 'Runtime.evaluate', { expression: '1', returnByValue: true }, sessionId).then(() => `its page answers a second session in ${Date.now() - t} ms`, (e) => `its page gives a second session ${e.message}`));
      } catch (e) { out.push(`a second session: ${e.message}`); }
    })().catch((e) => { out.push(`Chrome's endpoint: ${e.message}`); });
    let cut;
    await Promise.race([looks, new Promise((r) => { cut = setTimeout(() => r(out.push('diagnosis cut at 6 s')), 6000); })]);
    clearTimeout(cut);
    // what was said by now is the diagnosis: a look cut at 6 s and still running adds nothing after it
    const said = out.splice(0);
    stop.abort();
    try { b?.close(); } catch {}
    said.push(await procs.catch((e) => `processes: ${e.message}`));
    return said.join('; ');
  };
  // Why tab tid's connection closed, in at most about 4 s. Chrome's exit: the browser died or shut down (node
  // hears of it some tens of ms after the socket closes, and a Chrome told to stop drops its tabs half a second
  // before it goes, so the exit is waited for, 2 s). Chrome still running without the tab: the tab closed. Chrome running with the tab still listed 1 s on (a closed tab is listed a moment longer): the
  // connection alone went, and which side hung up, said before this, tells Node's client failing it from Chrome.
  const whyClosed = async (tid) => {
    const exited = () => proc.exitCode !== null || proc.signalCode !== null;
    const said = () => `Chrome exited: ${proc.exitCode ?? proc.signalCode}`;
    const last = () => { const s = err.slice(err.indexOf('DevTools listening')).split('\n').slice(1).join(' | ').trim(); return s ? `; Chrome's stderr, last: ${JSON.stringify(s.slice(-400))}` : ''; };
    const exit = () => (exited() ? null : new Promise((r) => { const cut = setTimeout(r, 2000); proc.once('exit', () => { clearTimeout(cut); r(); }); }));
    if (!exited()) {
      try {
        const by = Date.now() + 1000;
        for (;;) {
          const list = await (await fetch(`${base}/json/list`, { signal: AbortSignal.timeout(1000) })).json();
          if (!list.some((x) => x.id === tid)) { await exit(); if (!exited()) return `Chrome running, the tab not listed${last()}`; break; }
          if (Date.now() > by) return `Chrome running, the tab still listed${last()}`;
          await new Promise((r) => setTimeout(r, 50));
        }
      } catch (e) {
        await exit();
        if (!exited()) return `Chrome not seen to exit in 2 s, its list of tabs: ${e.cause?.code ?? e.message}${last()}`;
      }
    }
    return `${said()}${last()}`;
  };
  const newPage = async () => {
    const target = await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
    // The connection's own TCP socket, to tell which side hangs up: a WebSocket that closes with 1006 says
    // neither that nor why. Node 24 names the socket's port as it opens; a Node that doesn't (22) is read only
    // when one socket was made meanwhile, and otherwise the side is said to be unknown.
    const before = new Set(sockets);
    let local = null;
    const onOpen = (m) => { if (m.websocket === ws) local = m.address?.port ?? null; };
    diagnostics.subscribe('undici:websocket:open', onOpen);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    try { await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('could not reach the page')); }); } finally {
      diagnostics.unsubscribe('undici:websocket:open', onOpen);
    }
    const toChrome = [...sockets].filter((s) => s.remotePort === Number(new URL(target.webSocketDebuggerUrl).port));
    const made = toChrome.filter((s) => !before.has(s));
    const tcp = local ? toChrome.find((s) => s.localPort === local) : made.length === 1 ? made[0] : null;
    let hungUp = tcp ? "hung up by Node's client" : 'hung up by an unknown side';
    tcp?.once('end', () => { hungUp = "hung up by Chrome's side"; });
    // (Node 22's client, failing the connection itself, gives the socket an error of its own, UND_ERR_…: no lost connection)
    tcp?.once('error', (e) => { if (!String(e.code).startsWith('UND_ERR_')) hungUp = `connection lost: ${e.code ?? e.message}`; });
    let seq = 0;
    const waiting = new Map();
    // each call's method by its id until answered (one answered after its call gave up is "late"), and
    // the last six things the socket brought, for what a call with no answer says
    const names = new Map();
    const heard = [];
    // the page's script worlds by origin (Runtime.enable sends them), for evIn: a frame of another origin is out of its parent's reach
    const worlds = new Map();
    // the tab's CSP violations as the listener (or Audits) reported them, each marked once taken
    const csp = (() => {
      const all = [];
      const spared = [];
      return {
        seen: (payload) => { let v; try { v = JSON.parse(payload); } catch { v = { directive: 'unknown', blocked: String(payload).slice(0, 200), document: 'unknown' }; } const x = { v, taken: spared.some((which) => which(v)) }; all.push(x); cspFresh.push(x); },
        spare: (which) => { spared.push(which); return () => { const i = spared.indexOf(which); if (i >= 0) spared.splice(i, 1); }; },
        pending: () => all.filter((x) => !x.taken).map((x) => x.v),
        take: (which = () => true) => all.filter((x) => !x.taken && which(x.v)).map((x) => { x.taken = true; return x.v; }),
      };
    })();
    cspOf.push(csp);
    ws.onmessage = (m) => { const o = JSON.parse(m.data);
      heard.push({ what: o.method === 'Page.javascriptDialogOpening' ? `${an(o.params.type)} dialog` : o.method ?? `the answer to ${names.get(o.id) ?? o.id}${waiting.has(o.id) ? '' : ' (late)'}`, at: Date.now() });
      if (heard.length > 6) heard.shift();
      names.delete(o.id);
      if (o.method === 'Runtime.executionContextCreated' && o.params.context.auxData?.isDefault) worlds.set(o.params.context.id, o.params.context.origin);
      else if (o.method === 'Runtime.executionContextDestroyed') worlds.delete(o.params.executionContextId);
      else if (o.method === 'Runtime.executionContextsCleared') worlds.clear();
      else if (o.method === 'Page.javascriptDialogOpening') dialogs.set(target.id, { ...o.params, at: Date.now() });
      else if (o.method === 'Page.javascriptDialogClosed') dialogs.delete(target.id);
      else if (o.method === 'Runtime.bindingCalled' && o.params.name === CSP_BINDING) csp.seen(o.params.payload);
      // frame-ancestors: a frame refused by its own policy fires no event in any document the listener is in; the
      // Audits domain names it (the refused frame's URL as what was blocked). Only that directive, so none is said twice
      else if (o.method === 'Audits.issueAdded' && o.params.issue?.code === 'ContentSecurityPolicyIssue') {
        const d = o.params.issue.details?.contentSecurityPolicyIssueDetails;
        if (d?.violatedDirective === 'frame-ancestors' && !d.isReportOnly) csp.seen(JSON.stringify({ directive: 'frame-ancestors', blocked: d.blockedURL, document: 'a frame of the tab' }));
      }
      const w = waiting.get(o.id); if (!w) return; waiting.delete(o.id);
      // a Page.close Chrome refused closes nothing: a drop after it is no close the test asked for (kit-1718)
      if (o.error && w.method === 'Page.close') asked = false;
      if (o.error) w.reject(new Error(`${w.method}: ${o.error.message}`)); else w.resolve(o.result); };
    // A page that stops answering fails the call: an await nobody will ever settle hangs the run.
    // the page's socket gone (Chrome died or closed it): every call still waiting fails, saying so
    let ended = null; // how it closed, once it has
    let byTest = false; // and whether the test had asked for it by then
    let asked = false; // the test closed it: Page.close sent (and not refused), or this side's close()
    // Why it closed is looked up once, and only for a call that needs it: a page nothing calls again costs no
    // look, and a close the test asked for needs none.
    let why = null;
    const fail = (method, reject) => (why ??= byTest ? Promise.resolve('closed by the test') : whyClosed(target.id).catch((x) => `why is unknown: ${x.message}`)).then((w) => reject(goneError(`${method}: ${ended}; ${w})`)));
    ws.onclose = (e) => {
      byTest = asked || !!closing;
      ended = `Chrome's page connection closed (code ${e.code}${e.reason ? `, ${e.reason}` : ''}, ${hungUp}`;
      for (const [id, w] of waiting) { waiting.delete(id); fail(w.method, w.reject); }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      if (ended) return void fail(method, reject);
      // a CSP violation the test has not taken fails this call, unsent, naming each
      const v = csp.pending();
      if (v.length) return reject(new Error(`${method}: ${cspFailure(v)}`));
      if (method === 'Page.close') asked = true;
      const id = ++seq;
      names.set(id, method);
      // no answer in 30 s: the call fails once (never sent again), saying what Chrome was doing
      const timer = setTimeout(() => { waiting.delete(id); whatChromeDid(target.id, heard).catch((e) => `what Chrome was doing is unknown: ${e.message}`).then((why) => reject(new Error(`${method}: no answer from Chrome in 30 s; ${why}`))); }, 30000);
      timer.unref();
      const settled = (f) => (v) => { clearTimeout(timer); f(v); };
      waiting.set(id, { resolve: settled(resolve), reject: settled(reject), method });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };
    // ev, in the newest page of that origin (a frame under a page of another one)
    const evIn = async (origin, expression) => {
      // a violation the test has not taken fails this too, before any lookup: a frame the policy blocked has no
      // world of its origin, so the lookup alone would say only "no page of … yet"
      const v = csp.pending();
      if (v.length) throw new Error(`evIn ${origin}: ${cspFailure(v)}`);
      // newest first, and one that is really at that origin: a frame's first, empty document has a world of its own
      for (const id of [...worlds].filter(([, o]) => o === origin).map(([i]) => i).reverse()) {
        const at = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true, contextId: id }).catch(() => null);
        if (!String(at?.result?.value).startsWith(origin)) continue;
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, contextId: id });
        if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
        return r.result.value;
      }
      throw new Error(`no page of ${origin} yet`);
    };
    const key = async (k, modifiers = 0) => {
      const printable = k.length === 1;
      const common = { key: k, code: CODES[k] ?? (printable ? `Key${k.toUpperCase()}` : k), modifiers, windowsVirtualKeyCode: KEYS[k] ?? k.toUpperCase().charCodeAt(0) };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...common, ...(printable ? { text: k } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...common });
    };
    const type = async (text) => { for (const c of text) await key(c); };
    // A click in the middle of whatever the selector finds, brought into view first, and aimed only once its box
    // is the same two frames running: a press aimed while its target slides (a panel opening) lands where the
    // target was, and is lost (kit-1599: 19 of 80 on CI). It waits on the box itself, never a set delay, for at
    // most REST_MS, then fails naming the selector. A press meant to land mid-motion aims once: at() and clickAt().
    const click = async (selector) => {
      // the page's own refusal alone (ev's error carries the whole expression); any other error (a closed page) as it came
      const at = await ev(stillAt(selector)).catch((e) => { const m = /\)\(\): Error: (click: [^\n]*)/.exec(e.message); throw m ? new Error(m[1]) : e; });
      const xy = { x: at.x, y: at.y };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...xy });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...xy, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...xy, button: 'left', clickCount: 1 });
    };
    // A key held down or let go (Shift: modifiers 8), the middle of what a selector finds, and the
    // mouse there with modifiers: a Shift+click is a press and release with modifiers 8.
    const hold = (k, down) => send('Input.dispatchKeyEvent', { type: down ? 'rawKeyDown' : 'keyUp', key: k, code: `${k}Left`, windowsVirtualKeyCode: { Shift: 16, Alt: 18, Control: 17 }[k], modifiers: down ? { Shift: 8, Alt: 1, Control: 2 }[k] : 0 });
    const at = (selector) => ev(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const move = (x, y, modifiers = 0) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
    const clickAt = async (x, y, modifiers = 0) => {
      await move(x, y, modifiers);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, modifiers, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, modifiers, button: 'left', buttons: 0, clickCount: 1 });
    };
    // every document this tab opens from here on reports its violations (before any of its own scripts run);
    // Chrome sends a binding's calls only to a client with the Runtime domain on, and runs a script on new
    // documents only for one with the Page domain on (a JS dialog holds its tab with it on or off)
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Audits.enable');
    await send('Runtime.addBinding', { name: CSP_BINDING, executionContextName: CSP_WORLD });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CSP_LISTENER, worldName: CSP_WORLD });
    // what a call with no answer says the socket last heard is the test's own: these five answers are not
    heard.length = 0;
    // violations(which): those seen and not yet taken (of them, only those which(v) is true of), which no call or
    // close() then fails on: for a test that makes the page break its policy on purpose and checks what it refused.
    // spare(which): each violation which(v) is true of taken as it comes, until the returned function is called
    // the page's own timers and frames, kept before any of its scripts runs, for click's wait: a page that replaces
    // or spies on setTimeout or requestAnimationFrame (apps-design-system's poll watch) sees none of the wait's (kit-1666 final-1 F1).
    // Chrome runs a script on new documents only for a client with the Page domain on, so it is on first: without it the
    // clock is kept on the first about:blank alone, and after a navigation the wait uses the page's timers (kit-1900)
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK, runImmediately: true });
    // newPage's own setup is nothing the test did: what the page last heard starts after it (chrome-no-answer)
    heard.length = 0;
    return { send, ev, evIn, key, type, click, hold, at, move, clickAt, violations: (which) => csp.take(which), spare: (which) => csp.spare(which), close: () => { asked = true; ws.close(); } };
  };
  // pid: the leader of Chrome's process group; proc, its ChildProcess, for a test of close() itself; tmp, its own temp folder (TMPDIR), removed by close()
  return { newPage, close, pid: proc.pid, proc, tmp };
}

// How long click() waits for its target to hold still, and the page expression it waits with (it returns the
// middle and how many looks it took). The target is brought into view; then each look reads its box, waits two
// frames, and reads again, finding the selector afresh at each read (a list redrawn meanwhile is aimed at anew).
// A look holds when the two reads agree, no animation that can move it was still to start at either (a slide just
// begun reads at its start place until it starts: kit-1666's probe; a spinner's never counts), and the middle is on screen (a press off it reaches nothing).
// A tab behind another draws no frames, so there a frame is a 16 ms timer; and a frame that never comes (the tab
// sent behind mid-wait) gives way after a second, so the wait ends by REST_MS. The timers and frames are the page's
// own as they were before its scripts ran (CLOCK, kept by newPage on every document its tab opens), never what the page has put in their place.
export const REST_MS = 5000;
export const CLOCK = `Object.getOwnPropertyDescriptor(window, '__devteamClock') || Object.defineProperty(window, '__devteamClock', { value: Object.freeze({ setTimeout: window.setTimeout, requestAnimationFrame: window.requestAnimationFrame }) });`;
export const stillAt = (selector) => `(async () => {
  const sel = ${JSON.stringify(selector)};
  const e = document.querySelector(sel);
  if (!e) throw new Error('click: nothing matches ' + sel);
  e.scrollIntoView({ block: 'center' });
  const C = window.__devteamClock || window;
  const frame = () => new Promise((r) => { if (document.hidden) C.setTimeout.call(window, r, 16); else { C.requestAnimationFrame.call(window, r); C.setTimeout.call(window, r, 1000); } });
  const box = () => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; };
  // an animation still to start that can move the target's box: on it or an ancestor (not a pseudo-element), finite
  // (never a spinner's), and of its place or size (ruling m-20261217-022142276)
  const PLACE = /^(transform|translate|rotate|scale|inset|left|right|top|bottom|width|height|min|max|margin|padding|flex|grid|position)/i;
  const props = (a) => a.transitionProperty ? [a.transitionProperty] : (a.effect?.getKeyframes?.() ?? []).flatMap((k) => Object.keys(k));
  const moves = (a, el) => { const t = a.effect?.target; return !!el && t instanceof Element && !a.effect.pseudoElement && t.contains(el) && a.effect.getComputedTiming().iterations !== Infinity && props(a).some((k) => PLACE.test(k)); };
  const pending = () => { const el = document.querySelector(sel); return document.getAnimations().some((a) => a.pending && moves(a, el)); };
  const said = (b) => b ? b.map(Math.round).join() : 'nothing';
  const end = performance.now() + ${REST_MS};
  let was = box(), wasPending = pending(), looks = 0, why = '';
  for (;;) {
    await frame(); await frame();
    const now = box(), nowPending = pending(); looks++;
    const x = now && now[0] + now[2] / 2, y = now && now[1] + now[3] / 2;
    if (!now || !was || now.join() !== was.join()) why = 'its box went from ' + said(was) + ' to ' + said(now);
    else if (wasPending || nowPending) why = 'an animation was still to start';
    else if (!(x >= 0 && y >= 0 && x < innerWidth && y < innerHeight)) why = 'its middle ' + Math.round(x) + ',' + Math.round(y) + ' was off screen (' + innerWidth + 'x' + innerHeight + ')';
    else return { x, y, looks };
    if (performance.now() > end) throw new Error('click: ' + sel + ' did not hold still on screen for two frames in ${REST_MS} ms (' + looks + ' looks; last, ' + why + ')');
    was = now; wasPending = nowPending;
  }
})()`;

// A test's teardown, run last-registered first, each step on its own: a folder's removal registered
// first runs after every stop, and one step that throws skips none of the others (node runs t.after
// hooks in the order they were registered, and stops at the first that throws). The first error is
// thrown once every step has run. const later = cleanup(t); later(() => dash.stop());
export function cleanup(t) {
  const fns = [];
  t.after(async () => {
    let first = null;
    for (const f of fns.reverse()) { try { await f(); } catch (e) { first ??= e; } }
    if (first) throw first;
  });
  return (f) => { fns.push(f); };
}
