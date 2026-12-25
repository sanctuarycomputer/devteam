// Fleet drain, and instances on one machine: dashboard ports, the hub, init's checks, the pages parse, a slow data run.
// Ports: +0/+1..25 lib/kit.mjs's; +30/31..55 dashboard ports; +40/41 a slow data run (pinned); +60/61..85 the hub
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { PORTS, kit, freePort, write, json, fleetFixture, bareProject, startDashboard, dashboardOnFreePort, until, statusWithHost } from './lib/kit.mjs';
import { cleanup } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('fleet drain: in-flight work finishes, nothing new starts, and a drained fleet moves with parity', () => {
  const F = fleetFixture('drain');
  const { org, old, neu, run, ok, g, base } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const ID = 'ch-01-small';
  const WRK = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ID };
  try {
    ok(old, ['ticket', 'add', ID, '--json', JSON.stringify({ title: 'small', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['small/**'], done_when: ['the small check passes'], notes: 'turns on small' })], SUP);
    ok(old, ['ticket', 'add', 'ch-02-later', '--json', JSON.stringify({ title: 'later', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['later/**'], done_when: ['the later check passes'], notes: 'turns on later' })], SUP);
    const ww = path.join(old, '.worktrees', ID);
    g(['worktree', 'add', '-q', '-b', `ticket/${ID}`, ww, 'origin/main'], old);
    ok(ww, ['phase', 'build', '--task', 'T1'], WRK);
    assert.match(ok(old, ['fleet', 'drain', '--move', '--reason', 'quiet week'], SUP), /draining the fleet \(f-\d{8}-\d{9}\): 1 goal\(s\) set to drain/);
    assert.equal(json(ok(old, ['messages', '--to', ID, '--json'])).length, 0, 'a drain tells running sessions nothing: they finish');
    const ready = json(ok(old, ['ready', '--json']));
    assert.deepEqual(ready.ready, [], 'nothing new is ready');
    assert.ok(ready.waiting.some((w) => w.id === 'ch-02-later' && w.why === 'goal draining'));
    assert.match(run(old, ['worker', 'ch-02-later'], SUP).err, /its goal is draining: a draining goal finishes what is running and starts nothing new/);
    assert.match(ok(old, ['goal', 'list']), /^upkeep \[draining: quiet week\] Upkeep/m);
    let st = json(ok(old, ['fleet', 'status', '--json'], SUP));
    assert.equal(st.fleet.mode, 'drain');
    assert.ok(st.blockers.some((b) => new RegExp(`${ID}: still running \\(phase build\\): a drain finishes in-flight work`).test(b)));
    // the ticket finishes (merged, as merge would put it on main)
    write(path.join(ww, 'small/a.txt'), 'a\n');
    g(['add', '-A'], ww);
    g(['commit', '-qm', `${ID}: small`], ww);
    g(['push', '-q', 'origin', `ticket/${ID}`], ww);
    g(['merge', '-q', '--no-ff', '-m', `Merge pull request #1 from x/ticket/${ID}`, `ticket/${ID}`], old);
    g(['push', '-q', 'origin', 'main'], old);
    ok(ww, ['phase', 'done'], WRK);
    g(['worktree', 'remove', '--force', ww], old);
    assert.match(ok(old, ['goal', 'list']), /^upkeep \[drained: quiet week\]/m, 'drained once nothing of it runs');
    F.land();
    ok(old, ['handoff', '--supervisor'], SUP, 'Nothing in flight. Next: run Upkeep again.\n');
    st = json(ok(old, ['fleet', 'status', '--json'], SUP));
    assert.deepEqual(st.blockers, []);
    assert.equal(st.ready, true, 'a drained fleet, nothing running, can move');
    const oldParity = st.parity.hash;
    g(['clone', '-q', org, neu], base);
    for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) g(['config', k, v], neu);
    const up = ok(neu, ['fleet', 'undrain'], SUP);
    assert.equal(/parity: ([0-9a-f]{16})/.exec(up)?.[1], oldParity);
    assert.match(up, /undrained the fleet \(f-\d{8}-\d{9}\): Upkeep → run/);
    assert.deepEqual(json(ok(neu, ['ready', '--json'])).ready.map((r) => r.id), ['ch-02-later'], 'work starts again');
  } finally {
    F.done();
  }
});

test('dashboard ports: +1 from the highest instance, not the lowest free; a saved port reused; held ports skipped; pinned outside the block warned', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-ports-'));
  const P = PORTS + 31;
  const env = { ...process.env, DEVTEAM_HUB_PORT: String(PORTS + 30), DEVTEAM_PORT_BASE: String(P) };
  const on = (d, port) => until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), `a dashboard on ${port}`);
  const blocker = net.createServer().listen(P + 1, '127.0.0.1');
  const running = [];
  const start = (r, args) => { const d = startDashboard(r, env, args); running.push(d); return d; };
  try {
    const [A, B, C] = ['alpha', 'beta', 'carol'].map((n) => bareProject(base, n));
    const a = start(A);
    await on(a, P);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(A, 'docs/devteam/run/dashboard-port'), 'utf8').trim(), String(P));
    const b = start(B);
    await on(b, P + 2); // P+1 is held by something that isn't devteam
    await a.stop();
    const c = start(C);
    await on(c, P + 3); // one past the highest instance (beta), though P is the lowest free
    await b.stop();
    const b2 = start(B);
    await on(b2, P + 2); // its saved port, though P is the lowest free and P+4 is one past carol
    const pinned = start(A, ['--port', String(await freePort())]);
    await until(() => new RegExp(`outside ${P}-${P + 24}: the hub won't list it`).test(pinned.out()), 'the warning for a pinned port outside the block');
  } finally {
    for (const d of running) await d.stop();
    blocker.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('the hub: lists every instance on the machine, links to each one, moves when its dashboard stops, and does nothing else', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-hub-'));
  const HUB = PORTS + 60;
  const P = PORTS + 61;
  const env = { ...process.env, DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(P), DEVTEAM_HUB_RETRY_MS: '500' };
  const list = async () => { try { return (await (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).json()).instances; } catch { return null; } };
  const A = bareProject(base, 'alpha');
  const B = bareProject(base, 'beta');
  for (const r of [A, B]) execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm init'], { cwd: r });
  fs.appendFileSync(path.join(B, 'docs/devteam/scripts/devteam.mjs'), '\n// a local change\n');
  const a = startDashboard(A, env);
  let b;
  try {
    await until(() => a.out().includes(`127.0.0.1:${P}`), "alpha's dashboard");
    b = startDashboard(B, env);
    const both = await until(async () => { const l = await list(); return l?.length === 2 && l.every((x) => x.inbox !== null) && l; }, 'both instances listed with counts');
    assert.deepEqual(both.map((x) => [x.name, x.port]), [['alpha', P], ['beta', P + 1]], 'beta took the port after alpha: +1');
    assert.doesNotMatch(both[0].kit, /\+local$/, "alpha runs the kit it committed");
    assert.match(both[1].kit, /\+local$/, "beta's edited kit shows");
    const page = await fetch(`http://127.0.0.1:${HUB}/`);
    // apps@1 Serving (kit-984; kit-986): the hub is its build's index.html, under today's policy with script-src
    // 'self' plus the hash of each of its inline scripts in their order, style-src 'self' added, and the build's
    // own fonts and images; a dashboard is its build's, under its own. The hashes are the test's own, of each page
    const { createHash } = await import('node:crypto');
    const inline = (html) => [...html.matchAll(/<script(?![^>]*\ssrc\s*=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`).join(' ');
    const hubPage = await page.text();
    assert.equal(hubPage, cliRead(fs.readFileSync, fs, path.join(kit, 'apps/hub/index.html'), 'utf8'), 'the hub sends its build, byte for byte');
    const block = Array.from({ length: 25 }, (_, i) => `http://127.0.0.1:${P + i}`).join(' ');
    assert.equal(page.headers.get('content-security-policy'), `default-src 'none'; script-src 'self' ${inline(hubPage)}; style-src 'self' 'unsafe-inline'; connect-src 'self'; manifest-src 'self'; frame-src ${block}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; font-src 'self'; img-src 'self' data:`, 'its own scripts, and it can talk to nothing else');
    const csp = page.headers.get('content-security-policy');
    for (let p = P; p < P + 25; p++) assert.ok(csp.includes(`http://127.0.0.1:${p} `) || csp.includes(`http://127.0.0.1:${p};`), `the hub may frame ${p}`);
    assert.ok(!csp.includes(`http://127.0.0.1:${P + 25}`), 'and nothing outside the block');
    const dash = await fetch(`http://127.0.0.1:${P}/`);
    assert.ok(dash.headers.get('content-security-policy').split('; ').includes(`frame-ancestors 'self' http://127.0.0.1:${HUB}`), 'only the dashboard itself and the hub, at its one address, can frame a dashboard');
    assert.equal(dash.headers.get('content-security-policy'), `frame-src 'self'; frame-ancestors 'self' http://127.0.0.1:${HUB}; script-src 'self' ${inline(await dash.text())} https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net`, "the dashboard's own policy");
    // the page reads the list from its own hub: its own test at the file's end (kit-1012's, ruling m-20261127-192653655)
    // the hub has one address: localhost (which may be ::1, held by something else) is sent to 127.0.0.1
    const viaLocalhost = await new Promise((resolve, reject) => { const r = http.request({ host: '127.0.0.1', port: HUB, path: '/#beta', headers: { host: `localhost:${HUB}` } }, (res) => { res.resume(); resolve([res.statusCode, res.headers.location]); }); r.on('error', reject); r.end(); });
    assert.deepEqual(viaLocalhost, [302, `http://127.0.0.1:${HUB}/#beta`]);
    // the page is a tab bar: in the kit-1012 test at the file's end too (the hub's view, ruling m-20261127-192653655)
    // idle connections stay open longer than any client reuses one (Node 18's fetch: about 4 s)
    assert.match(page.headers.get('keep-alive') ?? '', /timeout=65/, "the hub's");
    assert.match((await fetch(`http://127.0.0.1:${P}/api/hello`)).headers.get('keep-alive') ?? '', /timeout=65/, "and a dashboard's");
    assert.equal(await statusWithHost(HUB, '/instances.json', 'rebound.example'), 403, 'its own Host only');
    assert.equal(await statusWithHost(HUB, '/instances.json', `127.0.0.1:${HUB}`, 'POST'), 405, 'it only lists');
    assert.equal(await statusWithHost(HUB, '/instances.json', `127.0.0.1:${HUB}`, 'GET', { 'sec-fetch-site': 'cross-site' }), 403, "another site's page can't make it probe");
    assert.equal(await statusWithHost(HUB, '/', `127.0.0.1:${HUB}`, 'GET', { 'sec-fetch-site': 'cross-site' }), 200, 'the page itself opens from a link anywhere');
    await a.stop();
    const after = await until(async () => { const l = await list(); return l?.length === 1 && l; }, 'the hub, after alpha stops');
    assert.deepEqual(after.map((x) => x.name), ['beta'], 'whichever dashboard is left serves the hub and lists what is left');
    await b.stop();
    // something that isn't a devteam hub holds the port: the dashboard says so once and stays out of it
    const squatter = http.createServer((req, res) => res.end('hello')).listen(HUB, '127.0.0.1');
    try {
      const c = startDashboard(A, env);
      try {
        await until(() => fs.existsSync(path.join(A, 'docs/devteam/run/dashboard.log')) && /isn't a devteam hub/.test(cliRead(fs.readFileSync, fs, path.join(A, 'docs/devteam/run/dashboard.log'), 'utf8')), 'the dashboard noting the squatter');
      } finally { await c.stop(); }
    } finally { squatter.close(); }
  } finally {
    await a.stop();
    if (b) await b.stop();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('init: from the main checkout only; main is the remote default branch, never the branch you are on; no placeholders the merge refuses', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-init-'));
  const g = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const run = (cwd, args) => spawnSync(process.execPath, [path.join(cwd, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd, encoding: 'utf8' });
  try {
    // a remote whose default branch is trunk, a repo made with git init (no origin/HEAD), on a feature branch
    const org = path.join(base, 'origin.git');
    g(['init', '-q', '--bare', '-b', 'trunk', org], base);
    const r = path.join(base, 'repo');
    fs.mkdirSync(r);
    g(['init', '-q', '-b', 'trunk'], r);
    for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) g(['config', k, v], r);
    g(['remote', 'add', 'origin', org], r);
    fs.writeFileSync(path.join(r, 'README.md'), 'x\n');
    g(['add', '-A'], r);
    g(['commit', '-qm', 'first'], r);
    g(['push', '-q', 'origin', 'trunk'], r);
    g(['checkout', '-q', '-b', 'feature/adopt-devteam'], r);
    fs.cpSync(kit, path.join(r, 'docs', 'devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
    // from a worktree: refused, nothing written anywhere
    g(['add', '-A'], r);
    g(['commit', '-qm', 'kit'], r);
    const w = path.join(base, 'wt');
    g(['worktree', 'add', '-q', '--detach', w, 'HEAD'], r);
    const fromWt = run(w, ['init', '--name', 'demo']);
    assert.notEqual(fromWt.status, 0);
    assert.match(fromWt.stderr, /run init from the main checkout/);
    assert.ok(!fs.existsSync(path.join(r, 'AGENTS.md')) && !fs.existsSync(path.join(w, 'docs/devteam/project')), 'nothing written');
    // from the main checkout
    const ok = run(r, ['init', '--name', 'demo']);
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(cliRead(fs.readFileSync, fs, path.join(r, 'docs/devteam/project/settings.md'), 'utf8'), /"main_branch": "trunk"/, "the remote's default, not feature/adopt-devteam");
    for (const d of ['log', 'tickets']) assert.ok(!fs.existsSync(path.join(r, 'docs/devteam/project', d, '.gitkeep')), `no ${d}/.gitkeep: merge refuses it`);
    // the strategy's template, for the supervisor to draft with the owner; a second init leaves a written one alone
    const strategy = path.join(r, 'docs/devteam/project/strategy.md');
    assert.match(ok.stdout, /docs\/devteam\/project\/strategy\.md/);
    assert.match(cliRead(fs.readFileSync, fs, strategy, 'utf8'), /^# Strategy\n[\s\S]*## How it wins, in order\n/);
    fs.writeFileSync(strategy, '# Strategy\n\nOurs.\n');
    assert.equal(run(r, ['init', '--name', 'demo']).status, 0);
    assert.equal(cliRead(fs.readFileSync, fs, strategy, 'utf8'), '# Strategy\n\nOurs.\n');
    assert.ok(!fs.existsSync(path.join(r, '.github/workflows/devteam.yml')), 'no forge workflow');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('a slow data run: a read with data to fall back on has it at once, marked stale, and the run still lands', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-slow-data-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  // waiting no time at all on a run: every read after the first is the last good data
  const env = { ...process.env, DEVTEAM_DATA_WAIT_MS: '0', DEVTEAM_HUB_PORT: String(PORTS + 40), DEVTEAM_PORT_BASE: String(PORTS + 41), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'slow');
  const ask = (q) => { const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'ask', '--question', q], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  ask('First?');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const read = async () => { const r = await fetch(`http://127.0.0.1:${port}/api/data`); return { stale: r.headers.get('x-devteam-stale') === 'true', asked: (await r.json()).questions.map((q) => q.question) }; };
  assert.deepEqual(await read(), { stale: false, asked: ['First?'] }, 'the first read waits for its run: there is nothing to fall back on');
  ask('Second?');
  assert.deepEqual(await read(), { stale: true, asked: ['First?'] }, 'a read during a run has the last good data, marked stale');
  // the run that read started goes on, and a later read has what it found
  await until(async () => (await read()).asked.includes('Second?'), 'the run landing');
});

test('the dashboard and hub pages parse: one stray quote and nothing shows at all', () => {
  // apps@1 (kit-986): every page both builds export, each inline script and each script it loads from its build
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const app of ['dashboard', 'hub']) {
    const root = path.join(kit, 'apps', app);
    const pages = walk(root).filter((f) => f.endsWith('.html')).map((f) => path.relative(root, f));
    assert.ok(pages.includes('index.html'), `the ${app} build is in place`);
    for (const page of pages) {
      const html = cliRead(fs.readFileSync, fs, path.join(root, page), 'utf8');
      const tags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
      assert.ok(tags.length >= 1, `${app}/${page}`);
      for (const [, attrs, body] of tags) {
        const src = ((m) => m?.[1] ?? m?.[2] ?? m?.[3])(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs));
        assert.ok(!src || /^\/_next\/[^?#]+$/.test(src), `${app}/${page}: a script from its own build only (${src})`);
        new vm.Script(src ? cliRead(fs.readFileSync, fs, path.join(root, ...src.split('/').filter(Boolean)), 'utf8') : body, { filename: `${app}/${page}${src ? ` ${src}` : ''}` });
      }
    }
  }
});

test("the hub's page reads the list from its own hub (kit-1012)", () => {
  // apps@1 (kit-986; ruling m-20261127-192653655): line 115's assertion, out of 'the hub' until the hub port
  // lands (kit-1012's): the hub build's page, or a script it loads from its build, reads /instances.json
  const root = path.join(kit, 'apps', 'hub');
  const page = cliRead(fs.readFileSync, fs, path.join(root, 'index.html'), 'utf8');
  const own = [...page.matchAll(/<script[^>]*\ssrc="(\/_next\/[^"]+)"/g)].map((m) => cliRead(fs.readFileSync, fs, path.join(root, ...m[1].split('/').filter(Boolean)), 'utf8'));
  assert.ok([page, ...own].some((t) => /instances\.json/.test(t)), 'the page reads the list from its own hub');
  // line 125's, out of 'the hub' for the same reason: the hub's view is a tab bar
  assert.match(page, /id="tabs"/, 'the page is a tab bar');
});
