// browser-profiles' family (kit-1207): the setup, hooks and helpers test/browser-profiles.test.mjs,
// test/browser-profiles.locks.test.mjs and test/browser-profiles.credentials.test.mjs share, moved from the
// first unchanged, and J2's sweep. State that hooks set is exported live (export let), so the tests read it
// by its bare name. The CLI runs async, never through a blocking call: the fixture site lives in this
// process and must keep answering Chrome.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monoFixture, until, sessionOf } from './kit.mjs';
import { startSites } from './sites.mjs';
import { canDrive, chromePath } from './chrome.mjs';
import { validate } from '../fixtures/browser/check.mjs';
import { cliRead } from './cli-source.mjs';

const skip = canDrive ? false : 'needs Chrome and Node 22+';
export let tmp;
const homes = [];
export const newHome = () => { const h = fs.mkdtempSync(path.join(tmp, 'home-')); homes.push(h); return h; };

// Every verb's stdout and stderr, for J2.
export const seen = [];
export let site;
const projects = [];

// A fixture project whose CLI runs as the supervisor with a throwaway HOME (monoFixture sets none).
// There is no own server here, so the allow-list is the fixture site's port alone.
export function project(name, home) {
  const F = monoFixture(name);
  const env = { ...F.env({ DEVTEAM_ROLE: 'supervisor' }), HOME: home, DEVTEAM_TEST: '1', DEVTEAM_TEST_BROWSER_ALLOW: String(site.port) };
  const P = { ...F, name, home, env, key: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}-${crypto.createHash('sha1').update(fs.realpathSync(F.old)).digest('hex').slice(0, 12)}` };
  P.profile = path.join(home, '.devteam', 'browser', P.key);
  P.state = path.join(F.old, 'docs', 'devteam', 'run', 'browser', 'state.json');
  projects.push(P);
  return P;
}

// browser <args> on project P: { status, out, err }. cwd defaults to the project's checkout.
export function cli(P, args, extraEnv = {}, cwd = P.old) {
  return new Promise((resolve, reject) => {
    const env = { ...P.env, ...extraEnv };
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k];
    const child = spawn(process.execPath, [path.join(P.old, 'docs/devteam/scripts/devteam.mjs'), 'browser', ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 90000);
    child.on('error', reject);
    child.on('close', (status) => { clearTimeout(timer); seen.push(out, err); resolve({ status, out: out.trim(), err: err.trim() }); });
  });
}

// The pids of processes whose command line carries a profile under one of this file's HOMEs.
function testBrowserPids() {
  if (!fs.existsSync('/proc')) return [];
  const pids = [];
  for (const d of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    let cmd; try { cmd = cliRead(fs.readFileSync, fs, `/proc/${d}/cmdline`, 'utf8'); } catch { continue; }
    if (homes.some((h) => cmd.includes(`--user-data-dir=${path.join(h, '.devteam', 'browser')}${path.sep}`))) pids.push(Number(d));
  }
  return pids;
}

export let p; // C1 to D5: the credential chain
export let k; // K1 only: its tmux session is the test's own, made before anything runs on it
export let q; // the restart checks (G1b, R1, L1, L2, I4): each opens with stopped(q) and ends with q stopped
// after waits for it: with every test filtered out (--test-name-pattern), node runs after while
// before is still starting the site, which would then keep the process alive.
let setup = Promise.resolve();

// Groups the test made (G1b's leftover Chrome); each test kills its own, and this catches the rest. Only
// these are ever signalled as a group: never one the test didn't create.
const ownGroups = new Set();

// The file's hooks, and its temp folder, start when the file calls this at its top (no work at import).
// With sweep, the one after hook first runs J2's sweep over everything the file's verbs printed (when
// the file isn't skipped and a verb ran), then stops everything whatever the sweep found. Before the
// sweep it reads each project's state.json still there, so a running daemon's control secret is swept.
export function profilesFile({ sweep = false } = {}) {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-browser-pr-'));
  before(() => {
    if (skip) return;
    setup = (async () => {
      site = await startSites();
      p = project('brw-p', newHome());
      k = project('brw-k', newHome());
      q = project('brw-q', newHome());
    })();
    return setup;
  });

  after(async () => {
    if (skip) return;
    try {
      if (sweep && seen.length > 0) {
        for (const P of projects) { try { if (fs.existsSync(P.state)) readState(P); } catch {} }
        noSecretPrinted();
      }
    } finally {
      await setup.catch(() => {});
      for (const G of ownGroups) { try { process.kill(-G, 'SIGKILL'); } catch {} }
      for (const P of projects) await cli(P, ['stop']).catch(() => {});
      for (const pid of testBrowserPids()) { try { process.kill(pid, 'SIGKILL'); } catch {} }
      for (const P of projects) P.done();
      await site?.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
}

// J2's body (the spec's J2) but its checks that sessions were issued and control secrets were read, which
// J2 keeps: only the p chain issues sessions. Everything every verb printed in this file.
export function noSecretPrinted() {
  const all = seen.join('\n');
  site.sessions().forEach((v, i) => assert.ok(!all.includes(v), `session ${i} printed`));
  [...secrets].forEach((v, i) => assert.ok(!all.includes(v), `control secret ${i} printed`));
  for (const [what, v] of [['password', site.password], ['code', site.code]]) assert.ok(!all.includes(v), `the ${what} printed`);
}

// Declared as the tests had them, in their order, and exported here.
export { statusJson, stopped, valid, lines, ok, snap, refOf, has, deadPid, plantState, carries, leftoverOn, startLock, plantStartLock, plantLock, clearStartLocks, signIn, signedIn, notSignedIn };

// Alive as the spec means it: kill(pid, 0) works and the process isn't a zombie.
export function alive(pid) {
  try { process.kill(pid, 0); } catch (err) { if (err.code !== 'EPERM') return false; }
  try { const st = cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8'); return st.slice(st.lastIndexOf(')') + 2)[0] !== 'Z'; } catch { return false; }
}
export const sessionName = (P) => sessionOf(P.old, P.name);
// Every control secret a test reads, for J2.
export const secrets = new Set();
export const readState = (P) => { const s = JSON.parse(cliRead(fs.readFileSync, fs, P.state, 'utf8')); if (s.control_secret) secrets.add(s.control_secret); return s; };
export const previewRec = (P, name) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(P.old, 'docs', 'devteam', 'run', 'previews', `${name}.json`), 'utf8'));
export const cmdline = (pid) => cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
// Starts run one at a time across the file, so two projects' daemons never start together and pick
// the same free view port before either binds it. ms is the start's own.
let starting = Promise.resolve();
export function startCli(P, extra) {
  const run = starting.then(async () => { const t0 = Date.now(); const r = await cli(P, ['start'], extra); return { ...r, ms: Date.now() - t0 }; });
  starting = run.catch(() => {});
  return run;
}
export async function started(P, extra) {
  const r = await startCli(P, extra);
  assert.equal(r.status, 0, `start: ${r.err || r.out}`);
  assert.match(r.out, /browser running \(preview [a-z]+-[a-z]+(-\d+)?, profile /);
  return r;
}
async function statusJson(P) {
  const r = await cli(P, ['status', '--json']);
  assert.equal(r.status, 0, r.err);
  const s = JSON.parse(r.out);
  assert.deepEqual(validate('status', s), []);
  return s;
}
async function stopped(P) {
  const before = fs.existsSync(P.state) ? readState(P) : null;
  const r = await cli(P, ['stop']);
  assert.equal(r.status, 0, r.err);
  if (before) await until(() => !alive(before.chrome_pid) && !alive(before.daemon_pid), 'the stopped browser gone');
}

// A failure names the field, never the value.
const valid = (shape, v) => { const errs = validate(shape, v); assert.equal(errs.length, 0, `${shape} fails the contract at ${errs.map((x) => x.split(' ')[0]).join(', ')}`); };
const lines = (s) => s.split('\n');
async function ok(P, args) {
  const r = await cli(P, args);
  assert.equal(r.status, 0, `${args[0]} exited ${r.status}`);
  return r;
}
const snap = async (P) => (await ok(P, ['snapshot'])).out;
// The ref of a plain snapshot's `e<n> <role> "<name>"` line. A failure names what was looked for,
// never the snapshot.
function refOf(text, role, name) {
  const m = lines(text).map((l) => /^(e\d+) (\S+) (".*?")(?: |$)/.exec(l)).find((x) => x && x[2] === role && JSON.parse(x[3]) === name);
  assert.ok(m, `no ${role} ${JSON.stringify(name)} in the snapshot`);
  return m[1];
}
const has = (text, line) => lines(text).includes(line);

// ----- restarts on q (kit-316): each opens with stopped(q) and ends with q stopped -----

// A pid that is certainly dead: a process that ran and was reaped.
const deadPid = () => spawnSync('true').pid;
// A schema-valid state.json of a dead daemon, naming chrome_pid, in the pipe form (no cdp_port).
function plantState(P, chromePid) {
  const s = { browser: 1, daemon_pid: deadPid(), chrome_pid: chromePid, control_port: 1, control_secret: '0'.repeat(64), guard_port: 1, view_port: 1, preview: 'gone-preview' };
  assert.deepEqual(validate('state', s), []);
  fs.mkdirSync(path.dirname(P.state), { recursive: true });
  fs.writeFileSync(P.state, JSON.stringify(s));
}
const carries = (pid, P) => { try { return cmdline(pid).includes(`--user-data-dir=${P.profile}`); } catch { return false; } };
const killGroup = async (G) => { try { process.kill(-G, 'SIGKILL'); } catch {} ownGroups.delete(G); await until(() => !alive(G), 'the group gone'); };
// What Chrome left loose in this test process's temp folder (its own: test/lib/private-tmp.mjs, or
// test/run.mjs's).
const looseChromeTemp = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('org.chromium.'));
const linkOf = (f) => { try { return fs.readlinkSync(f); } catch { return null; } };
// A leftover Chrome the test starts itself on P's profile, kept off the network, in its own group (the test's):
// { c, own (its own folder), ownTemp, end }. Its TMPDIR is own, a folder of its own in the temp folder, so its
// org.chromium.Chromium.* folders go there, never loose in the temp folder, where a killed Chrome leaves them
// (kit-1023). own is absolute, so the leftover's SingletonSocket link is too and still guards its profile from a
// second Chrome, as a real leftover's does: Chrome reads a relative link from its own working folder. Only if the
// socket's path would pass 107 bytes is TMPDIR own's name, relative to the temp folder, Chrome's working folder.
// ownTemp() waits for the leftover's own link (not one an earlier Chrome left) to name a live socket, and checks
// that socket is in own, and that the link is absolute when it can be. end() kills the group, removes own, and
// returns what of Chrome is newly loose in the temp folder.
function leftoverOn(P) {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'c'));
  // <own>/org.chromium.Chromium.XXXXXX/SingletonSocket
  const fits = Buffer.byteLength(own) + 46 <= 107;
  const link = path.join(P.profile, 'SingletonSocket');
  const was = linkOf(link);
  const loose = new Set(looseChromeTemp());
  const c = spawn(chromePath, ['--headless=new', `--user-data-dir=${P.profile}`, '--proxy-server=127.0.0.1:9', '--disable-background-networking', '--no-first-run', '--no-sandbox', 'about:blank'], { cwd: os.tmpdir(), detached: true, stdio: 'ignore', env: { ...process.env, TMPDIR: fits ? own : path.basename(own) } });
  ownGroups.add(c.pid);
  const ownTemp = async () => {
    const l = await until(() => { const v = linkOf(link); return v && v !== was && fs.existsSync(path.resolve(os.tmpdir(), v)) && v; }, 'the leftover links its SingletonSocket');
    const sock = path.resolve(os.tmpdir(), l);
    assert.ok(sock.startsWith(own + path.sep), `the leftover's temp folder is its own (${own}), not ${path.dirname(sock)}`);
    if (fits) assert.ok(path.isAbsolute(l), `the leftover's SingletonSocket link is absolute, so it guards its profile: ${l}`);
  };
  const end = async () => { await killGroup(c.pid); fs.rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); return looseChromeTemp().filter((n) => !loose.has(n)); };
  return { c, own, ownTemp, end };
}
// The start lock, as browserStartLock makes it: run/browser/start.lock/owner holding a token.
const startLock = (P) => path.join(path.dirname(P.state), 'start.lock');
function plantStartLock(P, token) {
  fs.mkdirSync(startLock(P), { recursive: true });
  fs.writeFileSync(path.join(startLock(P), 'owner'), token);
}
// SingletonLock as Chrome makes it: a symlink to <host>-<pid>.
function plantLock(P, target) {
  const f = path.join(P.profile, 'SingletonLock');
  fs.mkdirSync(P.profile, { recursive: true });
  fs.rmSync(f, { force: true });
  fs.symlinkSync(target, f);
}

// The start locks and their asides under run/browser, made writable and removed.
function clearStartLocks(P) {
  const dir = path.dirname(P.state);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n === 'start.lock' || n.startsWith('start.lock.')); } catch {}
  for (const n of names) {
    try { fs.chmodSync(path.join(dir, n), 0o700); } catch {}
    fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  }
}

// Signs in on the fixture site: /login (username, password, remember if asked, Enter), then the code
// on /2fa and Enter. C1's checks run on the way when asked.
async function signIn(P, { remember = false, c1 = false } = {}) {
  await ok(P, ['open', `${site.origin}/login`]);
  let s = await snap(P);
  const pw = refOf(s, 'textbox', 'Password'), user = refOf(s, 'textbox', 'Username');
  await ok(P, ['type', pw, site.password]);
  if (c1) {
    assert.ok(has(await snap(P), `${pw} textbox "Password" = "•••"`), 'the password field reads •••');
    const j = JSON.parse((await ok(P, ['snapshot', '--json'])).out);
    assert.equal(j.nodes.find((n) => n.ref === pw)?.value, '•••');
  }
  if (remember) await ok(P, ['click', refOf(s, 'checkbox', 'Remember me')]);
  await ok(P, ['type', user, site.username]);
  await ok(P, ['press', 'Enter']);
  s = await snap(P);
  assert.ok(has(s, 'heading "Enter your code" (level 1)'), 'on the 2FA page');
  const code = refOf(s, 'textbox', 'Code');
  await ok(P, ['type', code, site.code]);
  if (c1) assert.ok(lines(await snap(P)).some((l) => l.startsWith(`${code} textbox "Code"`) && l.endsWith('= "•••"')), 'the code field reads •••');
  await ok(P, ['press', 'Enter']);
  assert.ok(has(await snap(P), 'heading "Signed in as owner" (level 1)'), 'signed in');
}
const signedIn = async (P) => { await ok(P, ['open', `${site.origin}/account`]); return has(await snap(P), 'heading "Signed in as owner" (level 1)'); };
const notSignedIn = async (P) => { await ok(P, ['open', `${site.origin}/account`]); return has(await snap(P), 'heading "Not signed in" (level 1)'); };
