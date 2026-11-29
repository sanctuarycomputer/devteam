/* imports start */
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { ARTIFACTS_REL } from '../state.mjs';
import { ARTIFACT_AT } from '../artifacts.mjs';
import { ARTIFACT_FILE_MAX } from '../artifacts.mjs';
import { BRANCH_AT } from '../artifacts.mjs';
import { DASH_NEXT } from './routes.mjs';
import { HUB_PORT } from '../orient.mjs';
import { LINK_ID } from '../links.mjs';
import { PORT_RANGE } from '../orient.mjs';
import { PREVIEW_NAME } from '../previews.mjs';
import { WINDOW_MS } from '../accounts.mjs';
import { artifactProblems } from '../artifacts.mjs';
import { execFile } from 'node:child_process';
import { fingerprint } from '../artifacts.mjs';
import { git } from '../base.mjs';
import { here } from '../state.mjs';
import { imageHub } from '../hub/image.mjs';
import { json } from '../base.mjs';
import { kitDir } from '../state.mjs';
import { mainRef } from '../log.mjs';
import { mainRoot } from '../state.mjs';
import { out } from '../base.mjs';
import { ownKitVersion } from '../hub/health-pool.mjs';
import { packageStatus } from '../package.mjs';
import { portFree } from '../orient.mjs';
import { readPreviews } from '../previews.mjs';
import { redactUrl } from '../links.mjs';
import { settingsAt } from '../settings.mjs';
import { sha256 } from '../lens.mjs';
import { slug } from '../base.mjs';
import { spawn } from 'node:child_process';
import { startHub } from '../presence.mjs';
import { timedOut } from '../box-pins.mjs';
import { treeNow } from '../artifacts.mjs';
/* imports end */
// A dashboard's hub, unless the box image runs the machine's hub on this port (DEVTEAM_IMAGE_HUB):
// then it is left to the image. The image relies on this check (IMAGE_RUNS).
// From R (kit-package@1's hub; kit-967), the hub runs from ~/.devteam/hub/current when that names a
// runnable install: packageStatus reads it verified (its verified.json and pair), of layout 2, with its
// package's docs/devteam/scripts/cli.mjs a file. It runs as `node <that cli.mjs, by the folder's real
// path> hub`, a child in this dashboard's process group, in this dashboard's project (mainRoot), so its
// owner actions run where today's do (the installed script is in no repo, so the guard leaves it be).
// It logs to ~/.devteam/hub-<HUB_PORT>.log, as any `hub` does. packagePrune sees the folder held by
// that command-line word while the child runs. Anything else runs the hub in this process, as before
// R, said in the log. One hub per port: a child starts
// only once nothing answers on HUB_PORT, checked again every DEVTEAM_HUB_RETRY_MS (30 s). While a
// child runs, current is read every DEVTEAM_HUB_POINTER_MS (10 s): a runnable install of the same
// package, newer, replaces it (the old child stopped and waited for first, so the port is free, then
// that install started); anything else is said once per folder and reason, and the child stays. A
// child that exits on its own is started again after the retry wait, from what current then names; one
// that ends within a minute of starting three times running hands the hub to this process. close() (a
// dashboard handing over to a new kit) stops the child and every timer; so does the dashboard's exit.
export function dashboardHub(log) {
  if (imageHub() === HUB_PORT) { log(`hub: left to the image (DEVTEAM_IMAGE_HUB=${HUB_PORT})`); return null; }
  const tree = path.join(os.homedir(), '.devteam', 'hub');
  const ms = (k, d) => { const v = Number(process.env[k]); return Number.isInteger(v) && v > 0 ? v : d; };
  const RETRY = ms('DEVTEAM_HUB_RETRY_MS', 30000), EVERY = ms('DEVTEAM_HUB_POINTER_MS', 10000), STOP = 10000, QUICK = 60000, QUICK_MAX = 3;
  const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
  const said = new Set();
  const sayOnce = (k, m) => { if (!said.has(k)) { said.add(k); log(m); } };
  // the install current names, if the hub can run from it: { folder, dir, record, entry }, else { why }
  const pointed = () => {
    let t;
    try { t = packageStatus({ tree }); } catch (e) { return { why: `${tree} can't be read (${e?.code ?? e?.message ?? e})` }; }
    if (!t.current) return { why: `${tree}/current names no install` };
    const i = t.installs.find((x) => x.folder === t.current);
    if (!i?.verified) return { why: `${tree}/current names ${t.current}, which is not verified` };
    if (i.record.layout !== 2) return { why: `${tree}/current names ${t.current}, which is layout ${i.record.layout}, not 2` };
    let dir;
    try { dir = fs.realpathSync(path.join(tree, t.current)); } catch (e) { return { why: `${t.current} can't be read (${e?.code ?? e?.message ?? e})` }; }
    const entry = path.join(dir, 'node_modules', ...i.record.name.split('/'), 'docs', 'devteam', 'scripts', 'cli.mjs');
    if (!fs.statSync(entry, { throwIfNoEntry: false })?.isFile()) return { why: `${tree}/current names ${t.current}, which has no ${path.relative(dir, entry)}` };
    return { folder: t.current, dir, record: i.record, entry };
  };
  // nothing answers on the hub port (refused): a child may start; anything else waits
  const portFree = () => new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port: HUB_PORT });
    const done = (free) => { s.destroy(); resolve(free); };
    s.setTimeout(2000, () => done(false));
    s.once('connect', () => done(false));
    s.once('error', (e) => done(e?.code === 'ECONNREFUSED'));
  });
  const env = { ...process.env };
  for (const k of ['TMUX_PANE', 'DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_PERSON', 'DEVTEAM_OWN_KIT']) delete env[k];
  const hubLog = path.join(os.homedir(), '.devteam', `hub-${HUB_PORT}.log`);
  let closed = false, inproc = null, child = null, switching = false, timer = null, watch = null, quick = 0;
  const later = (f) => { clearTimeout(timer); timer = setTimeout(f, RETRY); };
  const here = (why) => {
    clearInterval(watch);
    watch = null;
    log(`hub: in this process (${why})`);
    inproc = startHub(log, { kit: ownKitVersion() });
  };
  // the child for install p, once the port is free
  const launch = (p) => portFree().then((free) => {
    if (closed || inproc || child) return;
    if (!free) { sayOnce(`busy\0${p.folder}`, `hub: something answers on ${HUB_PORT}; ${p.folder}'s hub starts once it is free (checked every ${RETRY} ms)`); return later(start); }
    run(p);
  });
  const run = (p) => {
    let proc;
    try { proc = spawn(process.execPath, [p.entry, 'hub'], { cwd: mainRoot, env, stdio: 'ignore' }); } catch (e) { log(`hub: can't start ${p.folder}'s hub (${e?.message ?? e}); trying again in ${RETRY} ms`); return later(start); }
    const me = { proc, ...p, at: Date.now() };
    child = me;
    watch ??= setInterval(follow, EVERY);
    log(`hub: running ${p.record.name}@${p.record.version} from ${p.dir} (pid ${proc.pid})`);
    let gone = false;
    const exited = (why) => {
      if (gone) return;
      gone = true;
      if (child !== me) return;
      child = null;
      if (closed || switching) return;
      quick = Date.now() - me.at < QUICK ? quick + 1 : 0;
      if (quick >= QUICK_MAX) return here(`${p.folder}'s hub ended ${quick} times within ${QUICK / 1000} s of starting, last ${why}; its log is ${hubLog}`);
      log(`hub: ${p.folder}'s hub ended (${why}; its log is ${hubLog}); starting it again in ${RETRY} ms`);
      later(start);
    };
    proc.once('error', (e) => exited(e?.code ?? e?.message ?? String(e)));
    proc.once('exit', (code, sig) => exited(sig ?? `exit ${code}`));
  };
  function start() {
    if (closed || inproc || child) return;
    const p = pointed();
    if (!p.folder) return here(p.why);
    launch(p);
  }
  // a running child follows current: only to a newer runnable install of its own package
  function follow() {
    if (closed || switching || !child) return;
    const p = pointed();
    if (!p.folder) return sayOnce(`why\0${p.why}`, `hub: ${p.why}; staying on ${child.folder}`);
    if (p.folder === child.folder) return;
    if (p.record.name !== child.record.name || !older(child.record.version, p.record.version)) return sayOnce(`old\0${p.folder}`, `hub: ${tree}/current names ${p.folder}, not a newer ${child.record.name} than ${child.folder}; staying on it`);
    switching = true;
    const old = child.proc;
    log(`hub: ${tree}/current moved from ${child.folder} to ${p.folder}; stopping ${child.folder}'s hub to run it`);
    const hard = setTimeout(() => { try { old.kill('SIGKILL'); } catch {} }, STOP);
    const moved = () => { clearTimeout(hard); switching = false; if (child?.proc === old) child = null; quick = 0; if (!closed) launch(p); };
    if (old.exitCode !== null || old.signalCode !== null) return moved();
    old.once('exit', moved);
    try { old.kill('SIGTERM'); } catch {}
  }
  const onExit = () => { try { child?.proc.kill('SIGTERM'); } catch {} };
  process.once('exit', onExit);
  start();
  return {
    close() {
      closed = true;
      clearTimeout(timer);
      clearInterval(watch);
      process.off('exit', onExit);
      inproc?.close();
      inproc = null;
      try { child?.proc.kill('SIGTERM'); } catch {}
      child = null;
    },
  };
}
// ----- the Library's fetch of origin (kit-750): drafts and landings from other machines -----
// While a Library or an artifact viewer asks (want()), the dashboard fetches origin once each FETCH_MS:
// main into refs/remotes/origin/<main> (what mainRef reads), every branch into the kit's own
// refs/devteam-remote/* (--refmap= so git writes no other ref, --prune drops a branch deleted there and
// nowhere else). The timer decides when it fires: with no ask in WINDOW_MS it does nothing and arms
// nothing, so a closed Library leaves no fetch and no timer. One fetch at a time, in its own process
// group (no terminal, no prompt: GIT_TERMINAL_PROMPT=0, empty askpass, ssh in BatchMode unless the
// user set an ssh command), SIGTERM at TIMEOUT_MS so git removes its locks, SIGKILL GRACE_MS later.
// A failure waits BACKOFF_MS and is said (stale); a fetch that moved a ref calls onMoved. resolve()
// reads a fetched branch's artifact folder for the server, async, its check kept by tree id.
export function artifactRemoteRefs({ root, main, onMoved = () => {}, env = process.env } = {}) {
  const ms = (k, d) => { const v = Number(env[k]); return env[k] !== undefined && env[k] !== '' && Number.isInteger(v) && v > 0 ? v : d; };
  const FETCH_MS = ms('DEVTEAM_ARTIFACT_FETCH_MS', 30000);
  const BACKOFF_MS = ms('DEVTEAM_ARTIFACT_FETCH_BACKOFF_MS', 300000);
  const TIMEOUT_MS = ms('DEVTEAM_ARTIFACT_FETCH_TIMEOUT_MS', 20000);
  const WINDOW_MS = Math.max(FETCH_MS, 10000) + 5000;
  const GRACE_MS = 2000;
  const GIT_ENV = { ...env, LC_ALL: 'C' };
  // git, async, with its exit code: 0, git's own, or -1 (it never ran, or was killed)
  const run = (args, encoding = 'utf8') => new Promise((resolve) => {
    try {
      execFile('git', args, { cwd: root, env: GIT_ENV, encoding, maxBuffer: 64 * 1024 * 1024 }, (err, out, errOut) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, out, err: String(errOut ?? '') }));
    } catch (e) { resolve({ code: -1, out: encoding === 'utf8' ? '' : Buffer.alloc(0), err: String(e?.message ?? e) }); }
  });
  const url = git(['config', '--get', 'remote.origin.url'], root);
  const remote = url !== null;
  // the remote's host, for the page's words: scp form, a URL's; a local path or file:// has none
  const host = (() => {
    const s = String(url ?? '').trim();
    const u = /^([a-z][a-z0-9+.-]*):\/\/(?:[^/\s]*@)?(\[[^\]\s]+\]|[^/:?#\s@]+)/i.exec(s);
    if (u) return u[1].toLowerCase() === 'file' ? null : u[2].toLowerCase();
    const scp = /^(?:[^@/\s]+@)?([^:/\s@]+):(?!\/\/)/.exec(s);
    return scp ? scp[1].toLowerCase() : null;
  })();
  // running: a fetch is under way, from the refs read before it to the one after (child is set only
  // while git runs), so a want() between them never arms a second
  let lastWant = -Infinity, timer = null, child = null, running = false, rev = 0;
  let startedAt = null, endedAt = null, lastOk = null, lastError = null;
  const iso = (t) => (t === null ? null : new Date(t).toISOString());
  const due = () => (endedAt === null ? Date.now() : endedAt + (lastOk ? FETCH_MS : BACKOFF_MS));
  const refsNow = async () => { const r = await run(['for-each-ref', '--format=%(refname) %(objectname)', `refs/remotes/origin/${main}`, 'refs/devteam-remote/']); return r.code === 0 ? r.out : null; };
  const fetchOnce = async () => {
    const before = await refsNow();
    startedAt = Date.now();
    const ssh = env.GIT_SSH_COMMAND || git(['config', '--get', 'core.sshCommand'], root) ? {} : { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' };
    const r = await new Promise((resolve) => {
      let errText = '', done = false, timedOut = false, term = null, kill = null;
      // after a timeout the SIGKILL stays armed: what else in the group ignored SIGTERM goes too
      const finish = (v) => { if (done) return; done = true; clearTimeout(term); if (!timedOut) clearTimeout(kill); child = null; resolve(v); };
      try {
        child = spawn('git', ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--prune', '--refmap=', 'origin', `+refs/heads/${main}:refs/remotes/origin/${main}`, '+refs/heads/*:refs/devteam-remote/*'], { cwd: root, env: { ...GIT_ENV, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', ...ssh }, stdio: ['ignore', 'ignore', 'pipe'], detached: true });
      } catch (e) { return finish({ ok: false, error: String(e?.message ?? e) }); }
      const pid = child.pid;
      child.stderr.on('data', (d) => { if (errText.length < 4096) errText += d; });
      child.on('error', (e) => finish({ ok: false, error: String(e?.message ?? e) }));
      // the group leader's close is the answer, or the SIGKILL below
      child.on('close', (code) => finish(code === 0 && !timedOut ? { ok: true } : { ok: false, error: timedOut ? `no answer from origin in ${Math.round(TIMEOUT_MS / 1000)} s` : errText.trim().split('\n').filter(Boolean).pop() || `git fetch exited ${code}` }));
      term = setTimeout(() => {
        timedOut = true;
        try { process.kill(-pid, 'SIGTERM'); } catch {}
        kill = setTimeout(() => { try { process.kill(-pid, 0); process.kill(-pid, 'SIGKILL'); } catch {} kill = null; finish({ ok: false, error: `no answer from origin in ${Math.round(TIMEOUT_MS / 1000)} s` }); }, GRACE_MS);
      }, TIMEOUT_MS);
    });
    endedAt = Date.now();
    lastOk = r.ok;
    lastError = r.ok ? null : redactUrl(r.error).replace(/\s+/g, ' ').trim().slice(0, 300) || 'the fetch failed';
    if (r.ok) { const after = await refsNow(); if (after !== before) { rev += 1; try { onMoved(); } catch {} } }
  };
  const arm = () => {
    if (!remote || timer || running) return;
    timer = setTimeout(fire, Math.max(0, due() - Date.now()));
    timer.unref?.();
  };
  function fire() {
    timer = null;
    if (Date.now() - lastWant > WINDOW_MS) return;
    running = true;
    void fetchOnce().catch(() => {}).finally(() => { running = false; arm(); });
  }
  // a fetched branch's artifact folder, for the server: { missing } | { failed } | { tree, fp, error }
  const trees = new Map();
  const checkTree = async (tree, slug) => {
    const ls = await run(['ls-tree', '-r', '-l', '-z', tree]);
    if (ls.code !== 0) return null;
    const entries = ls.out.split('\0').filter(Boolean).map((l) => {
      const tab = l.indexOf('\t');
      const [mode, type, oid, size] = l.slice(0, tab).trim().split(/\s+/);
      return { path: l.slice(tab + 1), mode, type, oid, size: Number(size) || 0, buf: null, read() { return this.buf; } };
    });
    for (const e of entries) {
      if (e.type !== 'blob' || !['artifact.json', 'index.html'].includes(e.path) || e.size > ARTIFACT_FILE_MAX) continue;
      const b = await run(['cat-file', 'blob', e.oid], 'buffer');
      if (b.code !== 0) return null;
      e.buf = b.out;
    }
    const sub = entries.find((e) => e.type !== 'blob');
    const error = !entries.length ? `${slug}: empty` : sub ? `${slug}/${sub.path}: a submodule isn't served` : artifactProblems(slug, entries).errors[0] ?? null;
    return { fp: fingerprint(entries), error };
  };
  async function resolve(branch, slug) {
    if (!BRANCH_AT.test(branch ?? '') || !LINK_ID.test(slug ?? '')) return { missing: true };
    const r = await run(['ls-tree', `refs/devteam-remote/${branch}`, '--', `${ARTIFACTS_REL}/${slug}`]);
    // a ref that isn't there is nothing there; any other failure is a failure
    if (r.code !== 0) return /not a valid object name/i.test(r.err) ? { missing: true } : { failed: true };
    const tree = treeNow(r.out);
    if (!tree) return { missing: true };
    const key = `${slug}\0${tree}`;
    // kept by tree id, which never changes; at most 500, then begun again
    if (!trees.has(key)) { const c = await checkTree(tree, slug); if (!c) return { failed: true }; if (trees.size >= 500) trees.clear(); trees.set(key, c); }
    return { tree, ...trees.get(key) };
  }
  return {
    want() { lastWant = Date.now(); arm(); },
    status() {
      return { remote, host, started_at: iso(startedAt), fetched_at: iso(endedAt), ok: lastOk, stale: lastOk === false, error: lastError, next_at: remote ? iso(Math.max(due(), Date.now())) : null, rev };
    },
    resolve,
    // at exit: a fetch under way gets SIGTERM, so git removes its own locks; it is its own group and
    // ends by itself without us
    stop() { clearTimeout(timer); timer = null; if (child) try { process.kill(-child.pid, 'SIGTERM'); } catch {} },
  };
}
// apps@1 Serving (kit-984): a page is its route's index.html in the built app at docs/devteam/apps/<app>/,
// sent under the caller's policy with script-src 'self' plus the route's hashes from the build's
// csp-hashes.json, and style-src with 'self' (the browser view's: 'self' alone, on browser.html's own
// policy). The dashboard's style-src (and font-src where it has one) also names the shell's font and
// icon origins (kit-1033), and its script-src jsdelivr for the terminal's xterm.js (kit-1077). No build: a 503 notice under the same policy with no hashes. A build whose hashes can't be
// read, or hold anything but sha256-<44 base64>, is a 500: never a page without its hashes. D.keep (the
// browser view's) holds the first good build for the server's life; with no res, at the server's
// creation, it only tries to read one, and never throws for a missing build.
export function servePage(D, req, res, page, policy, headers = {}) {
  const at = { dashboard: ['dashboard', '/'], hub: ['hub', '/'], browser: ['dashboard', '/browser/'] }[page];
  if (!at) throw new Error(`servePage: no page ${page}`);
  const BROWSER_BASE = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'";
  // policy builder start
  // base with script-src 'self' plus the hashes, style-src with 'self' first ('self' alone for the
  // browser view), each appended if absent; under default-src 'none', font-src 'self' and img-src
  // 'self' data: appended if absent, but never on the browser view; a dashboard route's style-src, and its
  // font-src where it has one, also name the shell's font and icon origins (kit-1033); its script-src, jsdelivr for xterm.js (kit-1077)
  const ORIGINS = { 'style-src': ['https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'], 'font-src': ['https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'], 'script-src': ['https://cdn.jsdelivr.net'] };
  const build = (base, hashes, browser, dashboard = false) => {
    const ds = base.split(';').map((d) => d.trim()).filter(Boolean);
    const has = (n) => ds.some((d) => d.split(/\s+/)[0] === n);
    const script = ['script-src', "'self'", ...hashes.map((h) => `'${h}'`)].join(' ');
    const out = ds.map((d) => {
      const [n, ...v] = d.split(/\s+/);
      if (n === 'script-src') return script;
      if (n === 'style-src') return browser ? "style-src 'self'" : ['style-src', "'self'", ...v.filter((x) => x !== "'self'")].join(' ');
      return d;
    });
    if (!has('script-src')) out.push(script);
    if (!has('style-src')) out.push(browser ? "style-src 'self'" : "style-src 'self' 'unsafe-inline'");
    if (!browser && ds.includes("default-src 'none'")) {
      if (!has('font-src')) out.push("font-src 'self'");
      if (!has('img-src')) out.push("img-src 'self' data:");
    }
    if (dashboard) for (let i = 0; i < out.length; i++) { const [n, ...v] = out[i].split(/\s+/); if (ORIGINS[n]) out[i] = [n, ...v, ...ORIGINS[n].filter((o) => !v.includes(o))].join(' '); }
    return out.join('; ');
  };
  // a route's hashes from a build's csp-hashes.json text, or null when they can't be trusted
  const hashesFor = (text, route) => {
    let j;
    try { j = JSON.parse(text); } catch { return null; }
    const hs = j && j.v === 1 && j.pages && typeof j.pages === 'object' ? j.pages[route] : null;
    return Array.isArray(hs) && hs.every((h) => typeof h === 'string' && /^sha256-[A-Za-z0-9+/]{43}=$/.test(h)) ? hs : null;
  };
  // policy builder end
  const [app, route] = at;
  const dir = path.join(kitDir, 'apps', app);
  const keep = D && 'keep' in D ? D.keep : null;
  // the build: { html, hashes }, 'none' (no index.html), or 'bad'
  const read = () => {
    let html;
    try { html = fs.readFileSync(path.join(dir, ...route.split('/').filter(Boolean), 'index.html')); } catch (e) { return e.code === 'ENOENT' ? 'none' : 'bad'; }
    let text;
    try { text = fs.readFileSync(path.join(dir, 'csp-hashes.json'), 'utf8'); } catch { return 'bad'; }
    const hashes = hashesFor(text, route);
    return hashes ? { html, hashes } : 'bad';
  };
  let got = keep?.[page];
  if (!got) {
    got = read();
    if (keep && typeof got === 'object') keep[page] = got;
  }
  if (!res) return;
  const base = page === 'browser' ? `${BROWSER_BASE}; ${policy}` : policy;
  if (got === 'bad') {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    return res.end('this page could not be read\n');
  }
  if (got === 'none') {
    const body = Buffer.from("<!doctype html><meta charset=\"utf-8\"><title>devteam</title><p>This kit's pages aren't installed. They return at its next sync.</p>");
    res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'content-length': body.length, ...headers, 'content-security-policy': build(base, [], page === 'browser', page === 'dashboard') });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': got.html.length, ...headers, 'content-security-policy': build(base, got.hashes, page === 'browser', page === 'dashboard') });
  return res.end(req.method === 'HEAD' ? undefined : got.html);
}
// apps@1 Serving (kit-984): the x-devteam-page value of a page is the first 16 hex of the sha256 of its
// route's index.html in the built app (a rebuild changes it: its chunk names are hashed into it), or ''
// when it can't be read.
export function pageVersion(page) {
  const at = { dashboard: ['dashboard', '/'], hub: ['hub', '/'], browser: ['dashboard', '/browser/'] }[page];
  if (!at) return '';
  try { return sha256(fs.readFileSync(path.join(kitDir, 'apps', at[0], ...at[1].split('/').filter(Boolean), 'index.html'))).slice(0, 16); } catch { return ''; }
}
// apps@1 Serving (kit-984): the rest of a built app's export, for a request no route took, GET and
// HEAD only (anything else is DASH_NEXT). The dashboard: the review pages' helpers from the build's
// review/ to a GET as before; a reserved first segment (the dashboard's own route prefixes, decoded,
// any case) is DASH_NEXT, so a static file of that name never answers for a route; every other path is
// serveAppFiles on the dashboard build under pageCsp()'s base with the route's hashes. The hub: every
// path, under the hub's / policy (startHub's, built here from PORT_RANGE) with the route's hashes. The
// browser view: only /_next/…, never a page. A route with no good hashes entry is a 500, through
// serveAppFiles; with no build it serves 404s. The dashboard's style-src (and font-src where it has one)
// also names the shell's font and icon origins (kit-1033), and its script-src jsdelivr for the terminal's xterm.js (kit-1077).
export function servePageAsset(req, res, server) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return DASH_NEXT;
  // policy builder start
  // base with script-src 'self' plus the hashes, style-src with 'self' first ('self' alone for the
  // browser view), each appended if absent; under default-src 'none', font-src 'self' and img-src
  // 'self' data: appended if absent, but never on the browser view; a dashboard route's style-src, and its
  // font-src where it has one, also name the shell's font and icon origins (kit-1033); its script-src, jsdelivr for xterm.js (kit-1077)
  const ORIGINS = { 'style-src': ['https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'], 'font-src': ['https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'], 'script-src': ['https://cdn.jsdelivr.net'] };
  const build = (base, hashes, browser, dashboard = false) => {
    const ds = base.split(';').map((d) => d.trim()).filter(Boolean);
    const has = (n) => ds.some((d) => d.split(/\s+/)[0] === n);
    const script = ['script-src', "'self'", ...hashes.map((h) => `'${h}'`)].join(' ');
    const out = ds.map((d) => {
      const [n, ...v] = d.split(/\s+/);
      if (n === 'script-src') return script;
      if (n === 'style-src') return browser ? "style-src 'self'" : ['style-src', "'self'", ...v.filter((x) => x !== "'self'")].join(' ');
      return d;
    });
    if (!has('script-src')) out.push(script);
    if (!has('style-src')) out.push(browser ? "style-src 'self'" : "style-src 'self' 'unsafe-inline'");
    if (!browser && ds.includes("default-src 'none'")) {
      if (!has('font-src')) out.push("font-src 'self'");
      if (!has('img-src')) out.push("img-src 'self' data:");
    }
    if (dashboard) for (let i = 0; i < out.length; i++) { const [n, ...v] = out[i].split(/\s+/); if (ORIGINS[n]) out[i] = [n, ...v, ...ORIGINS[n].filter((o) => !v.includes(o))].join(' '); }
    return out.join('; ');
  };
  // a route's hashes from a build's csp-hashes.json text, or null when they can't be trusted
  const hashesFor = (text, route) => {
    let j;
    try { j = JSON.parse(text); } catch { return null; }
    const hs = j && j.v === 1 && j.pages && typeof j.pages === 'object' ? j.pages[route] : null;
    return Array.isArray(hs) && hs.every((h) => typeof h === 'string' && /^sha256-[A-Za-z0-9+/]{43}=$/.test(h)) ? hs : null;
  };
  // policy builder end
  const p = String(req.url).split('?')[0];
  // a route's policy for the build in dir: base with its hashes, or a throw (serveAppFiles' 500)
  const policyIn = (dir, base, dashboard = false) => (route) => {
    const hashes = hashesFor(fs.readFileSync(path.join(dir, 'csp-hashes.json'), 'utf8'), route);
    if (!hashes) throw new Error(`no hashes for ${route}`);
    return build(base, hashes, false, dashboard);
  };
  if (server === 'dashboard') {
    let u;
    try { u = new URL(req.url, 'http://x').pathname; } catch { return DASH_NEXT; }
    const m = req.method === 'GET' ? /^\/review\/[^/]+\/(devteam-ui\.(?:css|js))$/.exec(u) : null;
    if (m) {
      // read before any header, so a file that is gone is a 500 (as servePage's), never a throw after a 200
      let body;
      try { body = fs.readFileSync(path.join(kitDir, 'apps', 'dashboard', 'review', m[1])); } catch {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        return res.end('this file could not be read\n');
      }
      res.writeHead(200, { 'content-type': m[1].endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      return res.end(body);
    }
    // the first segment as serveAppFiles reads it (decoded once), in any case
    let first;
    try { first = decodeURIComponent(p.split('/')[1] ?? '').toLowerCase(); } catch { return DASH_NEXT; }
    if (['api', 'upload', 'public', 'review', 'view', 'browser', 'artifact', 'public-manifest', 'presence'].includes(first)) return DASH_NEXT;
    const dir = path.join(kitDir, 'apps', 'dashboard');
    return serveAppFiles(dir, '', req, res, policyIn(dir, `frame-src 'self'; frame-ancestors 'self' http://127.0.0.1:${HUB_PORT}`, true));
  }
  if (server === 'hub') {
    const dir = path.join(kitDir, 'apps', 'hub');
    return serveAppFiles(dir, '', req, res, policyIn(dir, `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; manifest-src 'self'; frame-src ${PORT_RANGE.map((x) => `http://127.0.0.1:${x}`).join(' ')}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`));
  }
  if (server === 'browser') {
    if (!p.startsWith('/_next/')) return DASH_NEXT;
    return serveAppFiles(path.join(kitDir, 'apps', 'dashboard'), '', req, res, () => { throw new Error('the browser view serves no page here'); });
  }
  return DASH_NEXT;
}
// A static export served from folder at base, by alpha-build@1's rules and
// test/fixtures/alpha-serving.json. A caller's mistake throws before any request is read: a base
// that is not '' (the root) or '/<name>[/<name>…]' (no trailing slash, no empty, '?' or '#' part),
// or a folder that is not a non-empty string. Then, in order: DASH_NEXT for a method but GET and
// HEAD, or a path (the query cut off, and ignored from here on) that is neither base nor under
// base/; inside it, it always answers. A 404 (text/plain, 'not found') for a request over 2048
// bytes; a segment that does not decode (each is decoded once), an empty segment but the last, '.',
// '..', or a decoded '/', '\' or NUL; a real path (symlinks followed) that is missing or outside the
// folder's real path; a file asked for with a trailing slash; a folder's index.html whose real path
// is missing or outside; anything not a regular file; a type not in the known list. A 301 for base
// itself (to base/) and for a folder without its slash (to the path with one, no query). A folder
// is its index.html. A 200 carries the type, content-length, cache-control: no-store and nosniff,
// and no body to a HEAD. An .html file carries the policy policyFor(<route>) gives, <route> being
// its folder as csp-hashes.json keys a route ('/', '/threads/one/'), so a page that is not a
// route's index.html gets its folder's policy; policyFor is asked only for .html, and a policy that
// is not a non-empty string, or a throw, is a 500. A folder that isn't there serves 404s.
export function serveAppFiles(folder, base, req, res, policyFor) {
  if (typeof base !== 'string' || (base !== '' && !/^\/[^/?#]+(?:\/[^/?#]+)*$/.test(base))) throw new Error(`serveAppFiles: base ${JSON.stringify(base)} is not '' or /<name>`);
  if (typeof folder !== 'string' || !folder) throw new Error('serveAppFiles: no folder');
  const KNOWN = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' };
  if (req.method !== 'GET' && req.method !== 'HEAD') return DASH_NEXT;
  const raw = String(req.url);
  const p = raw.split('?')[0];
  if (p !== base && !p.startsWith(`${base}/`)) return DASH_NEXT;
  const answer = (code, headers, body) => { res.writeHead(code, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }); return res.end(req.method === 'HEAD' ? undefined : body); };
  const none = () => answer(404, { 'content-type': 'text/plain; charset=utf-8' }, 'not found\n');
  if (Buffer.byteLength(raw) > 2048) return none();
  if (p === base) return answer(301, { location: `${base}/` });
  const segs = p.slice(base.length + 1).split('/');
  const parts = [];
  for (const [i, s] of segs.entries()) {
    let d;
    try { d = decodeURIComponent(s); } catch { return none(); }
    if (d === '') { if (i === segs.length - 1) continue; return none(); }
    if (d === '.' || d === '..' || /[/\\\0]/.test(d)) return none();
    parts.push(d);
  }
  let top, real, st;
  try { top = fs.realpathSync(folder); real = fs.realpathSync(path.join(top, ...parts)); st = fs.statSync(real); } catch { return none(); }
  const inside = (f) => f === top || f.startsWith(top + path.sep);
  if (!inside(real)) return none();
  if (!st.isDirectory() && parts.length && p.endsWith('/')) return none();
  if (st.isDirectory()) {
    if (!p.endsWith('/')) return answer(301, { location: `${p}/` });
    try { real = fs.realpathSync(path.join(real, 'index.html')); st = fs.statSync(real); } catch { return none(); }
    if (!inside(real)) return none();
  }
  if (!st.isFile()) return none();
  const ext = path.extname(real).slice(1).toLowerCase();
  const type = Object.hasOwn(KNOWN, ext) ? KNOWN[ext] : null;
  if (!type) return none();
  let body;
  try { body = fs.readFileSync(real); } catch { return none(); }
  const headers = { 'content-type': type, 'content-length': body.length };
  if (ext === 'html') {
    const rel = path.relative(top, path.dirname(real)).split(path.sep).join('/');
    const route = rel ? `/${rel}/` : '/';
    let policy;
    try { policy = policyFor(route); } catch { policy = null; }
    if (typeof policy !== 'string' || !policy) return answer(500, { 'content-type': 'text/plain; charset=utf-8' }, 'no policy for this page\n');
    headers['content-security-policy'] = policy;
  }
  return answer(200, headers, body);
}
// The dashboard's route for a page's own file that no route group took (servePageAsset), GET and
// HEAD only, before dashRoutesOwner, which answers every POST /api/<name> and the 404 for everything
// else. A plain function, not an async dashRoutes* group, so it sits here with the seam, outside the
// dashboardRoutes region; the route loop awaits what it returns all the same.
export function dashRoutesApp(D, req, res, q) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return DASH_NEXT;
  return servePageAsset(req, res, 'dashboard');
}
// alpha@1 (kit-961): the live alpha at /next/ on a project's dashboard and the laptop hub, served from
// the project's own verified install (kit-install@1), by serveAppFiles. alphaState(app, project) is
// what /next/, GET /api/alpha (the dashboard) and GET /alpha.json (the hub) read: { on, verified,
// release, why, folder }. project is false for a hub with no project (cmdHub's): nothing is installed
// for it. Otherwise the install is main's checkout's docs/devteam/.kit/current, as packageStatus reads
// it (a real folder; a current that is a relative symlink or a one-line file naming a real folder
// beside it); verified as packageStatus says (its record and its pair), and its node_modules/<name>/
// must resolve inside the folder, a package.json there (a regular file, at most 1 MiB) naming the
// record's name and version. on is false only when main's settings say alpha: false. release is the
// verified record's version (X.Y.Z, no v), else null. why is the first of 'off', 'no-install' (no
// current), 'unverified' and 'no-pages' (no folder node_modules/<name>/docs/devteam/alpha/<app>/
// whose real path is inside the package's), else null; folder is that real path only when why is
// null. One read per app and project is kept 2 s, so a page's many files cost one git show.
export const alphaState = (() => {
  const kept = new Map();
  const read = (app, project) => {
    let on = true;
    if (project) {
      const main = mainRef();
      const s = main ? settingsAt(main, { orNull: true }) : null;
      on = s?.alpha !== false;
    }
    const out = (why, verified = false, release = null, folder = null) => ({ on, verified, release, why: on ? why : 'off', folder: on && !why ? folder : null });
    if (!project) return out('no-install');
    const tree = path.join(mainRoot, 'docs', 'devteam', '.kit');
    const t = packageStatus({ tree });
    if (!t.current) return out('no-install');
    const one = t.installs.find((i) => i.folder === t.current);
    if (!one?.verified) return out('unverified');
    const r = one.record;
    let pkg;
    try {
      const top = fs.realpathSync(path.join(tree, t.current));
      pkg = fs.realpathSync(path.join(top, 'node_modules', ...r.name.split('/')));
      if (!pkg.startsWith(top + path.sep)) throw new Error('outside');
      const f = path.join(pkg, 'package.json');
      const st = fs.lstatSync(f);
      if (!st.isFile() || st.size > 1048576) throw new Error('not a file');
      const pj = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (pj?.name !== r.name || pj?.version !== r.version) throw new Error('another package');
    } catch { return out('unverified'); }
    let folder = null;
    try {
      const f = fs.realpathSync(path.join(pkg, 'docs', 'devteam', 'alpha', app));
      if (f.startsWith(pkg + path.sep) && fs.statSync(f).isDirectory()) folder = f;
    } catch {}
    return out(folder ? null : 'no-pages', true, r.version, folder);
  };
  return (app, project) => {
    const key = `${app}\0${project ? 1 : 0}`;
    const k = kept.get(key);
    if (k && Date.now() - k.at < 2000) return k.state;
    const state = read(app, project);
    kept.set(key, { at: Date.now(), state });
    return state;
  };
})();
// A /next/ page's policy: the server's own policy for that page with script-src 'self' and the
// page's hashes (no 'unsafe-inline'), style-src 'self' 'unsafe-inline' (no hash: a hash would make
// browsers drop 'unsafe-inline' and the export's style attributes), and font-src 'self'; each in
// place when the policy has it, else added at its end in that order. A policy whose default-src is
// 'none' and has no img-src (the laptop hub's) also gains img-src 'self' data: at its end, so the
// app's own images load (kit-package-apps.md's rule; ruling m-20261127-130542042). Every other
// directive is kept as it is. A hash that is not 'sha256-' and 43 base64 characters and '=' throws.
export function alphaCsp(policy, hashes) {
  for (const h of hashes) if (typeof h !== 'string' || !/^sha256-[A-Za-z0-9+/]{43}=$/.test(h)) throw new Error(`alphaCsp: ${JSON.stringify(h)} is not a sha256 hash`);
  const set = { 'script-src': ['script-src', "'self'", ...hashes.map((h) => `'${h}'`)].join(' '), 'style-src': "style-src 'self' 'unsafe-inline'", 'font-src': "font-src 'self'" };
  const done = new Set();
  const out = policy.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const name = d.split(/\s+/)[0].toLowerCase();
    if (!Object.hasOwn(set, name)) return d;
    done.add(name);
    return set[name];
  });
  for (const name of Object.keys(set)) if (!done.has(name)) out.push(set[name]);
  const names = out.map((d) => d.split(/\s+/)[0].toLowerCase());
  if (out.includes("default-src 'none'") && !names.includes('img-src')) out.push("img-src 'self' data:");
  return out.join('; ');
}
// The page /next/ answers in place of the alpha, a string here and never a file of the install: no
// script, one sentence on why in plain words, and a link back to the stable page at /.
export function alphaWhyPage(why, release) {
  const words = {
    off: 'The alpha is turned off for this project: its alpha setting is false.',
    'no-install': 'There is no install of the alpha here yet: no verified kit release is installed where this page is served.',
    unverified: 'The installed release didn’t pass its checks (integrity and provenance), so none of it is served.',
    'no-pages': `Release ${String(release).replace(/[^0-9.]/g, '')} has no alpha pages yet.`,
  }[why] ?? 'The alpha isn’t available here.';
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The alpha isn’t here</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:32em;margin:3em auto;padding:0 1em}</style></head><body><h1>The alpha isn’t here</h1><p>${words}</p><p><a href="/">Back to the stable page</a></p></body></html>\n`;
}
// /next and everything under it, to a GET or a HEAD, on the dashboard (app 'dashboard') or the
// laptop hub ('hub'); DASH_NEXT for anything else. With alphaState's why set, every such path is
// alphaWhyPage under its own policy (script-src 'none'). Otherwise serveAppFiles serves the folder
// at /next, each page under alphaCsp(policy(), its route's hashes): policy() is the server's own
// policy for the page, asked only for a page. The hashes are csp-hashes.json's in the folder, read
// per page: { v: 1, pages: { <route>: [hash…] } }, a regular file of at most 1 MiB, every list at
// most 256 hashes, each a sha256 source; a route it doesn't list has none. A file that is missing or
// is anything else makes every page a 500 (serveAppFiles' "no policy"), never a looser policy.
export function alphaServe(app, req, res, policy, project) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return DASH_NEXT;
  const p = String(req.url).split('?')[0];
  if (p !== '/next' && !p.startsWith('/next/')) return DASH_NEXT;
  const st = alphaState(app, project);
  if (st.why) {
    const body = Buffer.from(alphaWhyPage(st.why, st.release));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  const hashes = (route) => {
    const f = path.join(st.folder, 'csp-hashes.json');
    const s = fs.lstatSync(f);
    if (!s.isFile() || s.size > 1048576) throw new Error('csp-hashes.json is not a file of at most 1 MiB');
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!j || j.v !== 1 || !j.pages || typeof j.pages !== 'object' || Array.isArray(j.pages)) throw new Error('csp-hashes.json is not { v: 1, pages }');
    for (const list of Object.values(j.pages)) if (!Array.isArray(list) || list.length > 256 || list.some((h) => typeof h !== 'string' || !/^sha256-[A-Za-z0-9+/]{43}=$/.test(h))) throw new Error('csp-hashes.json holds a list that is not sha256 hashes');
    return Object.hasOwn(j.pages, route) ? j.pages[route] : [];
  };
  return serveAppFiles(st.folder, '/next', req, res, (route) => alphaCsp(policy(), hashes(route)));
}
// The dashboard's alpha routes: GET /api/alpha, { on, verified, release, why }; and /next/ by
// alphaServe under the dashboard's own policy, as / has it (pageCsp(stageFrames())). The viewer's
// paths under it, /next/view/artifact/<id> and /next/view/preview/<name>, are the / route's
// index.html (alphaServe asked for /next/), checked and with the policy and referrer-policy that
// /view/artifact/<id> and /view/preview/<name> have today; a bad id or no such preview is a 404.
// A plain function, not an async dashRoutes* group, so it sits here with the seam, outside the
// dashboardRoutes region (as dashRoutesApp); a preview's answer is a promise the route loop awaits.
export function dashRoutesAlpha(D, req, res, q) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return DASH_NEXT;
  const p = String(req.url).split('?')[0];
  if (p === '/api/alpha') {
    if (req.method !== 'GET') return DASH_NEXT;
    const { on, verified, release, why } = alphaState('dashboard', true);
    return D.send(res, 200, 'application/json', JSON.stringify({ on, verified, release, why }));
  }
  if (p !== '/next' && !p.startsWith('/next/')) return DASH_NEXT;
  const { pageCsp, stageFrames, previewStage, send } = D;
  const vw = /^\/next\/view\/artifact\/([^/]+)$/.exec(p);
  const vp = /^\/next\/view\/preview\/([^/]+)$/.exec(p);
  if ((vw || vp) && !alphaState('dashboard', true).why) {
    const root = { method: req.method, url: '/next/' };
    const viewer = (policy) => { res.setHeader('referrer-policy', 'no-referrer'); return alphaServe('dashboard', root, res, policy, true); };
    if (vw) {
      if (!LINK_ID.test(vw[1]) || !ARTIFACT_AT.test(q.u.searchParams.get('at') || 'main')) return send(res, 404, 'text/plain; charset=utf-8', 'not found');
      return viewer(() => pageCsp());
    }
    const rec = PREVIEW_NAME.test(vp[1]) ? readPreviews().find((r) => r.name === vp[1]) : null;
    if (!rec) return send(res, 404, 'text/plain; charset=utf-8', 'not found');
    return previewStage(rec).then(({ origin }) => viewer(() => pageCsp(origin ? [origin] : [])));
  }
  return alphaServe('dashboard', req, res, () => pageCsp(stageFrames()), true);
}
/* cmdDashboard start */
