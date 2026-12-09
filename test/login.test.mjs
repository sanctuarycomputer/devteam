// devteam login, logout and whoami --hub (kit-76): a computer signs in to a hub through hub-grant@1,
// run against the contract's fake (test/lib/hub-grant-fake.mjs) with a scratch HOME. The browser is a
// stub on PATH (xdg-open and open) that records the link it is given and plays the browser: it follows
// the authorize link to the redirect, as allowing it would. The fake sits behind a small server of the
// test's own that keeps every token the fake hands out and records the process list at each token or
// revoke request, so the test can look for a token anywhere it must not be.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync, execFileSync, execFile } from 'node:child_process';
import * as require_stream from 'node:stream';
import { bareProject, kit } from './lib/kit.mjs';
import { startHubGrantFake } from './lib/hub-grant-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HOST = 'box.example.dev';
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-login-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const root = bareProject(base, 'proj');
const script = path.join(root, 'docs/devteam/scripts/devteam.mjs');
const home = path.join(base, 'home');
fs.mkdirSync(home);
const hubFile = path.join(home, '.devteam', 'hubs', `${HOST}.json`);
const stored = () => JSON.parse(cliRead(fs.readFileSync, fs, hubFile, 'utf8'));
const hash = (s) => crypto.createHash('sha256').update(s).digest('base64url');

// the browser stub: records its argv, then (by LOGIN_STUB_MODE) asks for a page that isn't the
// callback, then follows the authorize link to the redirect, with its state or iss changed if told
const stubDir = path.join(base, 'bin');
const stubLog = path.join(base, 'opened.jsonl');
const stubAfter = path.join(base, 'after.txt');
const stubWide = path.join(base, 'wide.json');
const stubJunk = path.join(base, 'junk.txt');
fs.mkdirSync(stubDir);
const STUB = `#!${process.execPath}
const fs = require('fs');
fs.appendFileSync(process.env.LOGIN_STUB_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');
(async () => {
  const mode = process.env.LOGIN_STUB_MODE || 'allow';
  if (mode === 'none') return;
  if (process.env.LOGIN_STUB_WIDE) {
    const net = require('net');
    const os = require('os');
    const port = Number(new URL(new URL(process.argv[process.argv.length - 1]).searchParams.get('redirect_uri')).port);
    const addrs = Object.values(os.networkInterfaces()).flat().filter((a) => a && (a.family === 'IPv4' || a.family === 4) && !a.internal).map((a) => a.address);
    const tries = await Promise.all(addrs.map((h) => new Promise((done) => {
      const c = net.connect(port, h);
      c.setTimeout(2000, () => { c.destroy(); done('timeout'); });
      c.on('connect', () => { c.destroy(); done('open'); });
      c.on('error', () => done('refused'));
    })));
    fs.writeFileSync(process.env.LOGIN_STUB_WIDE, JSON.stringify(tries));
  }
  const r = await fetch(process.argv[process.argv.length - 1], { redirect: 'manual' });
  const to = new URL(r.headers.get('location'));
  if (process.env.LOGIN_STUB_JUNK) {
    // a request-target no URL parser takes, sent raw; the first line of the answer is kept
    const net = require('net');
    const line = await new Promise((done) => {
      let got = '';
      const c = net.connect(Number(to.port), '127.0.0.1', () => c.write('GET http://[x/callback HTTP/1.1\\r\\nHost: 127.0.0.1\\r\\n\\r\\n'));
      c.setTimeout(3000, () => { c.destroy(); done(got.split('\\r\\n')[0] || 'timeout'); });
      c.on('data', (d) => { got += d; });
      c.on('close', () => done(got.split('\\r\\n')[0] || 'closed'));
      c.on('error', () => done('error'));
    });
    fs.writeFileSync(process.env.LOGIN_STUB_JUNK, line);
  }
  await fetch(to.origin + '/favicon.ico').catch(() => {});
  if (mode === 'state') to.searchParams.set('state', 'not-this-one');
  if (mode === 'iss') to.searchParams.set('iss', 'http://127.0.0.1:1');
  await fetch(to.toString()).catch(() => {});
  const again = await fetch(to.toString()).then((x) => String(x.status), () => 'refused');
  if (process.env.LOGIN_STUB_AFTER) fs.writeFileSync(process.env.LOGIN_STUB_AFTER, again);
})();
`;
for (const n of ['xdg-open', 'open']) { fs.writeFileSync(path.join(stubDir, n), STUB); fs.chmodSync(path.join(stubDir, n), 0o755); }
const opened = () => (fs.existsSync(stubLog) ? cliRead(fs.readFileSync, fs, stubLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

// the fake, behind the test's own server
let fake;
let front;
let origin;
const issued = new Set();
const psLists = [];
let psPolled = 0;
// a list holding a token is kept for L10 to report; the rest are only counted (a token on a child's
// command line was issued before the child started, so it is already in issued)
const psPoll = (alive) => execFile('ps', ['-ww', '-eo', 'args'], { encoding: 'utf8', maxBuffer: 1 << 26 }, (e, out) => {
  if (out) { psPolled += 1; if ([...issued].some((t) => out.includes(t))) psLists.push(out); }
  if (alive()) setTimeout(() => psPoll(alive), 50);
});
const seen = [];
const front0 = { delayMs: 0, echo: false, failMcp: false, dropPerson: false, dropCode: false };
let frontMode = { ...front0 };
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); });
before(async () => {
  front = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url.split('?')[0]}`);
    if (/^\/auth\/grant\/(token|revoke)/.test(req.url)) psLists.push(spawnSync('ps', ['-ww', '-eo', 'args'], { encoding: 'utf8' }).stdout ?? '');
    const end = res.end.bind(res);
    res.end = (body, ...rest) => {
      try {
        const j = JSON.parse(String(body));
        for (const k of ['access_token', 'refresh_token']) if (typeof j[k] === 'string') issued.add(j[k]);
        if (frontMode.dropPerson && j.person) { delete j.person; body = JSON.stringify(j); }
      } catch {}
      return end(body, ...rest);
    };
    const isToken = req.method === 'POST' && req.url.startsWith('/auth/grant/token');
    if (isToken && (frontMode.echo || frontMode.failMcp || frontMode.dropCode)) {
      readBody(req).then((body) => {
        const f = new URLSearchParams(body);
        // the code trade's answer lost on the way: the connection is cut, no answer at all
        if (frontMode.dropCode && f.get('grant_type') === 'authorization_code') return req.socket.destroy();
        // a hub (or a proxy before it) that quotes the request back in its words
        if (frontMode.echo) { res.writeHead(400, { 'content-type': 'application/json' }); return end(JSON.stringify({ error: 'invalid_grant', error_description: `refused refresh_token=${f.get('refresh_token')} code=${f.get('code')}` })); }
        if (f.get('grant_type') === 'refresh_token' && f.get('resource') === `${origin}/mcp`) { res.writeHead(400, { 'content-type': 'application/json' }); return end(JSON.stringify({ error: 'invalid_request', error_description: 'not now' })); }
        // otherwise the fake, with the body read here put back
        const { Readable } = require_stream;
        const again = Object.assign(Readable.from([Buffer.from(body)]), { method: req.method, url: req.url, headers: req.headers, rawHeaders: req.rawHeaders });
        fake.handle(again, res);
      });
      return;
    }
    if (isToken && frontMode.delayMs) { setTimeout(() => fake.handle(req, res), frontMode.delayMs); return; }
    fake.handle(req, res);
  });
  await new Promise((r) => front.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${front.address().port}`;
  fake = await startHubGrantFake({ origin, clock: 'manual', start: Date.now(), people: [{ id: 'p-owner', name: 'Owner', role: 'owner', level: 'full' }, { id: 'p-view', name: 'Viewer', role: 'member', level: 'view' }] });
});
after(async () => { await fake?.close(); await new Promise((r) => (front ? front.close(r) : r())); });

const outputs = [];
const env = (extra = {}) => {
  const e = { ...process.env, HOME: home, PATH: `${stubDir}${path.delimiter}${process.env.PATH}`, DEVTEAM_TEST: '1', DEVTEAM_TEST_HUB_ORIGIN: origin, DEVTEAM_TEST_HOSTNAME: 'test-laptop', LOGIN_STUB_LOG: stubLog, LOGIN_STUB_AFTER: stubAfter, ...extra };
  for (const [k, v] of Object.entries(e)) if (v === undefined) delete e[k];
  return e;
};
// the kit, run without blocking this process (the fake answers it from here)
function run(args, { extra = {}, cwd = root, onOut } = {}) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [script, ...args], { cwd, env: env(extra), stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    c.stdout.on('data', (d) => { stdout += d; onOut?.(stdout, c); });
    c.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => c.kill('SIGKILL'), 30000);
    let running = true;
    psPoll(() => running);
    c.on('close', (status) => { running = false; clearTimeout(timer); outputs.push(stdout, stderr); resolve({ status, stdout, stderr }); });
  });
}
const reset = () => { frontMode = { ...front0 }; for (const f of [stubLog, stubAfter, stubWide, stubJunk]) fs.rmSync(f, { force: true }); fs.rmSync(path.dirname(hubFile), { recursive: true, force: true }); };
// a file the detached browser stub writes, waited for (5 s at most)
const waitFile = async (f, ms = 5000) => { const end = Date.now() + ms; while (!fs.existsSync(f) && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); return fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8') : '(the stub wrote nothing)'; };
const portFree = (port) => new Promise((resolve) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); resolve(false); }); s.on('error', () => resolve(true)); });

test('L1: login opens the authorize link with PKCE S256, state, both resources, the scopes and the label, listens once on loopback, and keeps the sign-in at mode 600 in a folder of mode 700', async () => {
  reset();
  // the browser stub first sends the callback port a request whose target can't be parsed
  const r = await run(['login', HOST], { extra: { LOGIN_STUB_JUNK: stubJunk } });
  // the link first: a link the fake refuses still shows here what was wrong with it
  const links = opened();
  assert.equal(links.length, 1, 'the browser was opened once');
  const u = new URL(links[0].at(-1));
  assert.equal(`${u.origin}${u.pathname}`, `${origin}/auth/grant/authorize`);
  const q = u.searchParams;
  assert.equal(q.get('response_type'), 'code');
  assert.equal(q.get('client_id'), 'devteam');
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.match(q.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.ok((q.get('state') ?? '').length >= 16, 'a state of its own');
  assert.deepEqual(q.getAll('resource'), [`${origin}/`, `${origin}/mcp`]);
  assert.equal(q.get('scope'), 'hub:read threads:write mcp');
  assert.equal(q.get('label'), 'test-laptop', 'the hostname is the label');
  const redirect = new URL(q.get('redirect_uri'));
  assert.equal(redirect.hostname, '127.0.0.1');
  assert.equal(redirect.pathname, '/callback');
  assert.equal(r.status, 0, `login returned (${r.status}): ${r.stderr}`);
  assert.notEqual(await waitFile(stubAfter), '200', 'a second answer, sent at once after the first, is not taken');
  assert.ok(await portFree(Number(redirect.port)), 'nothing listens on the loopback port once the answer came');
  assert.ok(seen.includes('POST /auth/grant/token'), 'the code was traded');
  const st = fs.statSync(hubFile);
  assert.equal(st.mode & 0o777, 0o600, 'the file is mode 600');
  assert.equal(fs.statSync(path.dirname(hubFile)).mode & 0o777, 0o700, 'its folder is mode 700');
  const s = stored();
  assert.equal(s.host, HOST);
  assert.equal(s.label, 'test-laptop');
  assert.deepEqual(s.person, { id: 'p-owner', name: 'Owner' });
  assert.deepEqual(s.scopes, ['hub:read', 'threads:write', 'mcp']);
  assert.deepEqual(Object.keys(s.tokens).sort(), ['/', '/mcp']);
  assert.ok(fake.markFor(s.tokens['/'].access_token), "the hub's token is live at the fake");
  assert.ok(fake.markFor(s.tokens['/mcp'].access_token), "the MCP server's token is live at the fake");
  assert.equal(fake.grants().at(-1).refresh_hash, hash(s.refresh_token), 'the stored refresh token is the grant\'s current one');
  assert.match(r.stdout, /Signed in to box\.example\.dev as Owner/);
  assert.match(await waitFile(stubJunk), /^HTTP\/1\.1 404 /, 'a request that is not the callback, even one that cannot be parsed, is 404');
});

test('L2: --label sets the label; --bridge and --owner-act add those scopes and no other flag changes them', async () => {
  const scopesOf = async (args) => {
    reset();
    const r = await run(['login', HOST, ...args]);
    assert.equal(r.status, 0, r.stderr);
    const q = new URL(opened()[0].at(-1)).searchParams;
    return { scope: q.get('scope'), label: q.get('label') };
  };
  assert.deepEqual(await scopesOf(['--label', 'Work Mac']), { scope: 'hub:read threads:write mcp', label: 'Work Mac' });
  const free = await new Promise((r) => { const v = net.createServer(); v.listen(0, '127.0.0.1', () => { const { port } = v.address(); v.close(() => r(port)); }); });
  assert.equal((await scopesOf(['--port', String(free), '--label', 'other'])).scope, 'hub:read threads:write mcp');
  assert.equal((await scopesOf(['--bridge'])).scope, 'hub:read threads:write mcp bridge');
  assert.equal((await scopesOf(['--owner-act'])).scope, 'hub:read threads:write mcp owner:act');
  assert.equal((await scopesOf(['--bridge', '--owner-act'])).scope, 'hub:read threads:write mcp bridge owner:act');
  assert.deepEqual(stored().scopes, ['hub:read', 'threads:write', 'mcp', 'bridge', 'owner:act']);
  // a View person: threads:write is left out at the hub, and the kit says so
  reset();
  fake.actAs('p-view');
  try {
    const v = await run(['login', HOST]);
    assert.equal(v.status, 0, v.stderr);
    assert.deepEqual(stored().scopes, ['hub:read', 'mcp'], 'a View person\'s sign-in holds hub:read and mcp, without threads:write');
    assert.match(v.stdout, /Not included \(not yours to allow\): threads:write\./);
  } finally {
    fake.actAs('p-owner');
  }
});

test('L3: --paste prints the link, opens no browser, and reads the redirect address from stdin', async () => {
  reset();
  let sent = false;
  const r = await run(['login', HOST, '--paste'], {
    onOut: (so, c) => {
      const m = /(http:\/\/127\.0\.0\.1:\d+\/auth\/grant\/authorize\?\S+)/.exec(so);
      if (!m || sent) return;
      sent = true;
      fetch(m[1], { redirect: 'manual' }).then((a) => c.stdin.end(`${a.headers.get('location')}\n`));
    },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(sent, 'the link was printed');
  assert.equal(opened().length, 0, 'no browser was opened');
  assert.equal(fs.statSync(hubFile).mode & 0o777, 0o600);
  assert.ok(fake.markFor(stored().tokens['/'].access_token));
});

test('L4: a wrong state or iss, or a port already in use, fails with words and writes no file', async () => {
  for (const [mode, words] of [['state', /state isn't this sign-in's/], ['iss', /names another issuer/]]) {
    reset();
    const before = fake.grants().length;
    const r = await run(['login', HOST], { extra: { LOGIN_STUB_MODE: mode } });
    assert.equal(r.status, 1, `${mode}: refused`);
    assert.match(r.stderr, words);
    assert.match(r.stderr, /nothing was saved/);
    assert.equal(fs.existsSync(hubFile), false, `${mode}: no file`);
    assert.equal(fake.grants().length, before, `${mode}: the code was never traded`);
  }
  reset();
  const busy = net.createServer();
  await new Promise((r) => busy.listen(0, '127.0.0.1', r));
  const port = busy.address().port;
  const r = await run(['login', HOST, '--port', String(port)]);
  busy.close();
  assert.equal(r.status, 1);
  assert.match(r.stderr, new RegExp(`port ${port} on 127\\.0\\.0\\.1 is in use`));
  assert.equal(opened().length, 0, 'no browser was opened');
  assert.equal(fs.existsSync(hubFile), false);
});

test('L5: after the access tokens expire, whoami --hub renews them first and keeps the rotated refresh token; it prints host, person and what the sign-in can do', async () => {
  reset();
  assert.equal((await run(['login', HOST])).status, 0);
  const was = stored();
  fake.advance(3601 * 1000);
  assert.equal(fake.markFor(was.tokens['/'].access_token), null, 'the old token is dead at the fake');
  const s0 = stored();
  for (const t of Object.values(s0.tokens)) t.expires_at = Date.now() - 1000;
  fs.writeFileSync(hubFile, JSON.stringify(s0), { mode: 0o600 });
  const r = await run(['whoami', '--hub']);
  assert.equal(r.status, 0, r.stderr);
  const s = stored();
  assert.notEqual(s.refresh_token, was.refresh_token, 'the refresh token was rotated');
  assert.equal(fake.grants().at(-1).refresh_hash, hash(s.refresh_token), 'and the rotated one is the one kept');
  assert.ok(fake.markFor(s.tokens['/'].access_token), "the hub's token was renewed");
  assert.ok(fake.markFor(s.tokens['/mcp'].access_token), "the MCP server's token was renewed");
  assert.match(r.stdout, /^box\.example\.dev: signed in as Owner \(p-owner\), labelled "test-laptop"$/m);
  assert.match(r.stdout, /it can read your hub; post to your threads as you, marked with this computer; reach your hub's MCP server/);
  const again = await run(['whoami', '--hub', HOST]);
  assert.equal(again.status, 0);
  assert.equal(stored().refresh_token, s.refresh_token, 'a live token is not renewed');
});

test('L6: logout revokes at the fake, which then refuses the refresh token, and deletes the file; whoami --hub then says not signed in', async () => {
  reset();
  assert.equal((await run(['login', HOST])).status, 0);
  const refresh = stored().refresh_token;
  const r = await run(['logout', HOST]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(hubFile), false, 'the file is deleted');
  assert.equal(fake.grants().at(-1).ended?.reason, 'revoked');
  const t = await fetch(`${origin}/auth/grant/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: 'devteam', resource: `${origin}/` }) });
  assert.equal((await t.json()).error, 'invalid_grant', 'the fake refuses the refresh token');
  const w = await run(['whoami', '--hub', HOST]);
  assert.equal(w.status, 1);
  assert.match(w.stdout, /not signed in to box\.example\.dev/);
  const none = await run(['whoami', '--hub']);
  assert.equal(none.status, 1, 'not signed in to any hub exits 1');
  assert.match(none.stdout, /not signed in to any hub/);
});

test('L7: a sign-in the hub ended fails with words at its next renewal', async () => {
  reset();
  assert.equal((await run(['login', HOST])).status, 0);
  const g = fake.grants().at(-1);
  const rv = await fetch(`${origin}/auth/grant/revoke`, { method: 'POST', headers: { 'content-type': 'application/json', origin, 'x-hub-grant-fake-person': 'p-owner' }, body: JSON.stringify({ id: g.id }) });
  assert.equal(rv.status, 200);
  const s = stored();
  for (const t of Object.values(s.tokens)) t.expires_at = 0;
  fs.writeFileSync(hubFile, JSON.stringify(s), { mode: 0o600 });
  const r = await run(['whoami', '--hub']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /has ended; run devteam login box\.example\.dev/);
});

test('L8: the label is checked before the browser opens, from --label or the hostname, with the rule in words and the hint to pass --label', async () => {
  const cases = [
    [['--label', 'a'.repeat(41)], {}, /it is 41 bytes, over 40/],
    [['--label', 'my\u0007laptop'], {}, /control, format or separator character/],
    [[], { DEVTEAM_TEST_HOSTNAME: 'ip-172-31-255-255.eu-west-2.compute.internal' }, /this computer's name, "ip-172-31-255-255\.eu-west-2\.compute\.internal", can't be its label on the hub: it is 44 bytes, over 40/],
  ];
  assert.equal(Buffer.byteLength('ip-172-31-255-255.eu-west-2.compute.internal'), 44);
  for (const [args, extra, words] of cases) {
    reset();
    const n = seen.length;
    const r = await run(['login', HOST, ...args], { extra });
    assert.equal(r.status, 1, String(args));
    assert.match(r.stderr, words);
    assert.match(r.stderr, /1 to 40 bytes of UTF-8/);
    assert.match(r.stderr, /Pass --label <name>/);
    assert.equal(opened().length, 0, 'no browser was opened');
    assert.equal(seen.length, n, 'the hub was not asked anything');
  }
  // a 42-byte hostname, as ip-…compute.internal can be
  reset();
  const name42 = 'ip-10-0-0-1.ap-southeast-1.compute.internal'.slice(0, 42);
  assert.equal(Buffer.byteLength(name42), 42);
  const r = await run(['login', HOST], { extra: { DEVTEAM_TEST_HOSTNAME: name42 } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /it is 42 bytes, over 40.*Pass --label <name> to choose one/s);
  assert.equal(opened().length, 0);
});

test('L9: login, logout and whoami --hub run in a git repo devteam has not adopted; whoami and status still refuse there', async () => {
  // the commands that run outside an adopted repo are machineWide's, and login, logout and whoami --hub
  // are not among them (read as test/machine.box-pins.changed.test.mjs reads them)
  const wide = cliRead(fs.readFileSync, fs, script, 'utf8').split('\n').find((l) => /^\s*const machineWide = /.test(l));
  assert.ok(wide, 'the machineWide line');
  const commands = [...new Set([...[...wide.matchAll(/\[([^\]]*)\]\.includes\(command\)/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])), ...[...wide.matchAll(/command === '([^']+)'/g)].map((m) => m[1])])];
  assert.deepEqual(commands.sort(), ['box-pins', 'hub', 'machine', 'operator-thread', 'recover']);
  const bare = path.join(base, 'unadopted');
  fs.mkdirSync(bare);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: bare });
  fs.cpSync(kit, path.join(bare, 'docs', 'devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  const kitThere = path.join(bare, 'docs/devteam/scripts/devteam.mjs');
  const at = (args) => new Promise((resolve) => {
    const c = spawn(process.execPath, [kitThere, ...args], { cwd: bare, env: env(), stdio: ['ignore', 'pipe', 'pipe'] });
    let so = '';
    let se = '';
    c.stdout.on('data', (d) => { so += d; });
    c.stderr.on('data', (d) => { se += d; });
    let running = true;
    psPoll(() => running);
    c.on('close', (status) => { running = false; outputs.push(so, se); resolve({ status, stdout: so, stderr: se }); });
  });
  reset();
  const login = await at(['login', HOST]);
  assert.equal(login.status, 0, login.stderr);
  assert.ok(fs.existsSync(hubFile));
  const who = await at(['whoami', '--hub']);
  assert.equal(who.status, 0, who.stderr);
  assert.match(who.stdout, /signed in as Owner/);
  const out = await at(['logout']);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(fs.existsSync(hubFile), false);
  for (const args of [['whoami'], ['status']]) {
    const r = await at(args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /settings\.md here/);
  }
});


const expireAll = () => { const s = stored(); for (const t of Object.values(s.tokens)) t.expires_at = 0; fs.writeFileSync(hubFile, JSON.stringify(s), { mode: 0o600 }); };

test('L11: renewals take turns under the lock: two at once rotate once per audience and the grant lives; a dead owner\'s lock is broken, a live one is waited on', async () => {
  reset();
  assert.equal((await run(['login', HOST])).status, 0);
  expireAll();
  frontMode.delayMs = 1000;
  const n = seen.filter((x) => x === 'POST /auth/grant/token').length;
  const [a, b] = await Promise.all([run(['whoami', '--hub']), run(['whoami', '--hub'])]);
  frontMode.delayMs = 0;
  assert.equal(fake.grants().at(-1).ended, null, 'the grant was not ended (no refresh token used twice)');
  assert.equal(seen.filter((x) => x === 'POST /auth/grant/token').length - n, 2, 'one renewal per audience, by one of the two');
  assert.equal(a.status, 0, a.stdout + a.stderr);
  assert.equal(b.status, 0, b.stdout + b.stderr);
  const lock = `${hubFile}.lock`;
  // a lock whose owner is a process of this machine that is gone
  const gone = spawnSync(process.execPath, ['-e', ''], { encoding: 'utf8' }).pid;
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'owner'), JSON.stringify({ pid: gone, host: os.hostname(), token: 'old', at: Date.now() }));
  expireAll();
  const r = await run(['whoami', '--hub'], { extra: { DEVTEAM_TEST_HUB_LOCK_WAIT_MS: '3000' } });
  assert.equal(r.status, 0, `a dead owner's lock is broken: ${r.stdout}${r.stderr}`);
  assert.equal(fs.existsSync(lock), false);
  // a lock whose owner is alive (this test's process) is waited on, and left as it is, even taken 11
  // minutes ago (a laptop asleep mid-renewal): this machine's owner is judged by its pid alone
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'owner'), JSON.stringify({ pid: process.pid, host: os.hostname(), token: 'live', at: Date.now() - 11 * 60000 }));
  expireAll();
  const w = await run(['whoami', '--hub'], { extra: { DEVTEAM_TEST_HUB_LOCK_WAIT_MS: '1500' } });
  assert.equal(w.status, 1, 'a live lock is not taken');
  assert.match(w.stdout, /another devteam is using the sign-in to box\.example\.dev/);
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(lock, 'owner'), 'utf8')).token, 'live', "the waiter left the owner's lock alone");
  fs.rmSync(lock, { recursive: true, force: true });
  // a dead owner's lock that another breaker is breaking (a fresh <lock>.break): waited on to the
  // deadline like a live one, with the sleep between looks, not spun on until the breaker goes stale
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'owner'), JSON.stringify({ pid: gone, host: os.hostname(), token: 'old', at: Date.now() }));
  fs.mkdirSync(`${lock}.break`);
  expireAll();
  const t0 = Date.now();
  const k = await run(['whoami', '--hub'], { extra: { DEVTEAM_TEST_HUB_LOCK_WAIT_MS: '1500' } });
  const took = Date.now() - t0;
  fs.rmSync(`${lock}.break`, { recursive: true, force: true });
  fs.rmSync(lock, { recursive: true, force: true });
  assert.equal(k.status, 1, `a lock being broken by another is waited on: ${k.stdout}${k.stderr}`);
  assert.match(k.stdout, /another devteam is using the sign-in to box\.example\.dev/);
  assert.ok(took < 6000, `the waiter gave up at its deadline (${took} ms), not when the breaker went stale`);
});

test('L12: words from the hub that quote a token are scrubbed before they are shown', async () => {
  reset();
  assert.equal((await run(['login', HOST])).status, 0);
  const refresh = stored().refresh_token;
  expireAll();
  frontMode.echo = true;
  const r = await run(['whoami', '--hub']);
  frontMode.echo = false;
  assert.equal(r.status, 1);
  assert.match(r.stdout, /refused refresh_token=\[secret\]/, 'the hub\'s words are shown, scrubbed');
  assert.ok(!(r.stdout + r.stderr).includes(refresh), 'the token the hub quoted is not shown');
});

test('L13: a sign-in written by another version is left as it is; a damaged one gets words and hides no other host', async () => {
  reset();
  fs.mkdirSync(path.dirname(hubFile), { recursive: true, mode: 0o700 });
  const v2 = `${JSON.stringify({ v: 2, host: HOST, person: { id: 'p-owner', name: 'Owner' }, refresh_token: 'r'.repeat(43), tokens: { '/': { access_token: 'a'.repeat(43), expires_at: 0, scope: 'hub:read' } } })}\n`;
  fs.writeFileSync(hubFile, v2, { mode: 0o600 });
  const n = seen.length;
  const r = await run(['whoami', '--hub']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /was written by another devteam \(v2\)/);
  assert.equal(cliRead(fs.readFileSync, fs, hubFile, 'utf8'), v2, 'the file is byte for byte as it was');
  assert.equal(seen.length, n, 'nothing was sent to the hub');
  // a v1 file missing a field whoami --hub reads (scopes) gets the words, and every other host is still reported
  reset();
  assert.equal((await run(['login', 'box.example.dev:8443', '--label', 'port'])).status, 0);
  const live = Date.now() + 3600000;
  fs.writeFileSync(hubFile, `${JSON.stringify({ v: 1, host: HOST, client_id: 'devteam', label: 'hand-made', person: { id: 'p-owner', name: 'Owner' }, refresh_token: 'r'.repeat(43), tokens: { '/': { access_token: 'a'.repeat(43), expires_at: live, scope: 'hub:read' }, '/mcp': { access_token: 'b'.repeat(43), expires_at: live, scope: 'mcp' } }, created_at: new Date().toISOString() })}\n`, { mode: 0o600 });
  const w = await run(['whoami', '--hub']);
  assert.equal(w.status, 1, w.stdout + w.stderr);
  assert.match(w.stdout, /^box\.example\.dev: .*isn't a sign-in this kit wrote: run devteam login box\.example\.dev again$/m);
  assert.match(w.stdout, /^box\.example\.dev:8443: signed in as Owner/m, 'the other host is still reported');
  assert.doesNotMatch(w.stdout + w.stderr, /TypeError|Cannot read properties/);
});

test('L14: a host with a port is kept in a file Windows can name; https\'s :443 is dropped; a stopped write\'s leftover goes at the next write', async () => {
  reset();
  const dir = path.dirname(hubFile);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const left = path.join(dir, `${HOST}.json.1234.abcdef.tmp`);
  fs.writeFileSync(left, 'a stopped write', { mode: 0o600 });
  const old = new Date(Date.now() - 5 * 60000);
  fs.utimesSync(left, old, old);
  const r = await run(['login', 'box.example.dev:8443', '--label', 'port']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(path.join(dir, 'box.example.dev_8443.json')), true, 'the port is written _8443');
  assert.equal(fs.readdirSync(dir).some((f) => f.includes(':')), false, 'no file name holds a colon');
  assert.equal(fs.existsSync(left), false, 'the leftover temporary file is gone');
  const w = await run(['whoami', '--hub', 'box.example.dev:8443']);
  assert.equal(w.status, 0, w.stdout + w.stderr);
  assert.match(w.stdout, /^box\.example\.dev:8443: signed in as Owner/m);
  const d = await run(['login', 'https://Box.Example.dev:443/', '--label', 'default-port']);
  assert.equal(d.status, 0, d.stderr);
  assert.equal(stored().host, HOST, 'https://Box.Example.dev:443/ is box.example.dev');
});

test('L15: when the second token is refused, login ends the sign-in it made at the hub and saves nothing', async () => {
  reset();
  frontMode.failMcp = true;
  const r = await run(['login', HOST]);
  frontMode.failMcp = false;
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the sign-in it made was ended at the hub\. Nothing was saved/);
  assert.equal(fake.grants().at(-1).ended?.reason, 'revoked', 'the grant it made is ended');
  assert.equal(fs.existsSync(hubFile), false);
  // the code trade's answer never comes back: the hub may have made a grant, with no token here to end it
  reset();
  frontMode.dropCode = true;
  const u = await run(['login', HOST]);
  frontMode.dropCode = false;
  assert.equal(u.status, 1, u.stdout + u.stderr);
  assert.match(u.stderr, /couldn't reach .*nothing was saved/);
  assert.match(u.stderr, /People page has one labelled "test-laptop"/);
  assert.equal(fs.existsSync(hubFile), false);
});

test('L16: a second login replaces the first and ends it at the hub; a file this kit can\'t read is replaced with words; a token answer of the wrong shape ends the grant it made', async () => {
  reset();
  const n = fake.grants().length;
  assert.equal((await run(['login', HOST, '--label', 'first'])).status, 0);
  const r = await run(['login', HOST, '--label', 'second']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /wasn't confirmed ended/);
  const g = fake.grants();
  assert.equal(g[n].ended?.reason, 'revoked', 'the first sign-in is ended at the hub');
  assert.equal(g[n + 1].ended, null, 'the second lives');
  assert.equal(stored().label, 'second');
  // a file this kit can't read: replaced, and the person told its sign-in may be live
  fs.writeFileSync(hubFile, `${JSON.stringify({ v: 2, host: HOST })}\n`, { mode: 0o600 });
  const u = await run(['login', HOST, '--label', 'third']);
  assert.equal(u.status, 0, u.stderr);
  assert.match(u.stdout, /The file this replaced was one this devteam couldn't read .* revoke it on your People page/);
  assert.equal(stored().v, 1);
  // the code's answer is a 200 without person: refused, and the grant it made is ended
  reset();
  frontMode.dropPerson = true;
  const b = await run(['login', HOST]);
  frontMode.dropPerson = false;
  assert.equal(b.status, 1);
  assert.match(b.stderr, /didn't finish the sign-in .*the sign-in it made was ended at the hub\. Nothing was saved/);
  assert.equal(fake.grants().at(-1).ended?.reason, 'revoked', 'the grant the refused answer made is ended');
  assert.equal(fs.existsSync(hubFile), false);
  // the file can't be saved (its name is a folder): the grant made is ended at the hub, with words
  reset();
  fs.mkdirSync(hubFile, { recursive: true });
  fs.chmodSync(path.dirname(hubFile), 0o700);
  const c = await run(['login', HOST]);
  fs.rmSync(hubFile, { recursive: true, force: true });
  assert.equal(c.status, 1, c.stdout + c.stderr);
  assert.match(c.stderr, /couldn't save .*the sign-in it made was ended at the hub/);
  assert.equal(fake.grants().at(-1).ended?.reason, 'revoked', 'the grant it couldn\'t save is ended');
});

const wideAddr = Object.values(os.networkInterfaces()).flat().some((a) => a && (a.family === 'IPv4' || a.family === 4) && !a.internal);
test('L17: the answer is listened for on loopback only: the port refuses this machine\'s other addresses', { skip: wideAddr ? false : 'this machine has no non-loopback IPv4 address to try the port from' }, async () => {
  reset();
  const r = await run(['login', HOST], { extra: { LOGIN_STUB_WIDE: stubWide } });
  assert.equal(r.status, 0, r.stderr);
  const tries = JSON.parse(await waitFile(stubWide));
  assert.ok(tries.length > 0, 'the stub tried an address');
  assert.deepEqual(tries.filter((x) => x !== 'refused'), [], 'the port is reached only on 127.0.0.1');
});

test('L10: no token appears in any output, the log or an error, or on any command line', () => {
  assert.ok(issued.size >= 10, `the fake handed out tokens (${issued.size})`);
  assert.ok(psLists.length >= 5, 'process lists were taken at token and revoke requests');
  assert.ok(psPolled >= 50, `process lists were taken every 50 ms while the kit ran (${psPolled})`);
  const runDir = path.join(root, 'docs/devteam/run');
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else files.push(f); } };
  if (fs.existsSync(runDir)) walk(runDir);
  // HOME's .devteam, but the store itself (hubs/, which holds the tokens by design), and the unadopted repo's run/
  const devteamHome = path.join(home, '.devteam');
  if (fs.existsSync(devteamHome)) for (const e of fs.readdirSync(devteamHome)) if (e !== 'hubs') { const f = path.join(devteamHome, e); if (fs.statSync(f).isDirectory()) walk(f); else files.push(f); }
  const bareRun = path.join(base, 'unadopted', 'docs', 'devteam', 'run');
  if (fs.existsSync(bareRun)) walk(bareRun);
  const logged = files.map((f) => cliRead(fs.readFileSync, fs, f, 'utf8')).join('\n');
  const texts = [['an output', outputs.join('\n')], ['the log', logged], ['a command line', psLists.join('\n')]];
  for (const t of issued) {
    for (const [what, text] of texts) assert.ok(!text.includes(t), `a token appears in ${what}`);
  }
});
