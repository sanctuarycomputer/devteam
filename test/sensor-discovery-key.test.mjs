// sensor-discovery-due's "the project has changed" (discoveryKey): the key hashes what discovery reads
// (the git remotes, which of its files exist, app.json's name and website, fly.toml's app, which error
// trackers the dependency files name, and each workflow's deploy hosts), not the files' whole text. A
// dependency's version bump, a new unrelated dependency or a workflow edit that deploys nowhere new
// leaves it as it was; a tracker, a host or a deploy workflow added changes it. A discovery recorded
// under the old whole-file key reads as not changed (only its week counts), so the switch re-raises
// nothing by itself.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { bareProject } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-discovery-key-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function fixture(name) {
  const base = path.join(tmp, name);
  fs.mkdirSync(base);
  const root = bareProject(base, 'app');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') || /^DEVTEAM_(TEST_.*|CGROUP|MEMINFO)$/.test(k)));
  env.HOME = path.join(base, 'home');
  fs.mkdirSync(env.HOME);
  env.DEVTEAM_HUB_PORT = '4992';
  env.DEVTEAM_BOX = 'off';
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: { ...env, DEVTEAM_ROLE: role }, encoding: 'utf8', timeout: 300000 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const write = (f, txt) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), txt); };
  const due = () => {
    const r = dt(['metrics', '--json']);
    assert.equal(r.status, 0, `metrics --json: ${r.stderr}`);
    return JSON.parse(r.stdout).findings.find((f) => f.kind === 'sensor-discovery-due') ?? null;
  };
  const changed = () => /has changed since production was last looked over/.test(due()?.detail ?? '');
  return { root, dt, write, due, changed };
}

const PKG = (deps) => `${JSON.stringify({ name: 'app', version: '1.0.0', dependencies: deps }, null, 2)}\n`;
const WF = (steps) => `name: ci\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n${steps.map((s) => `      - ${s}\n`).join('')}`;

test('a version bump, a new unrelated dependency or a workflow edit leaves the key; a tracker, a host or a deploy workflow changes it', () => {
  const F = fixture('bumps');
  F.write('package.json', PKG({ react: '^18.2.0', '@sentry/node': '^7.0.0' }));
  F.write('Gemfile', "source 'https://rubygems.org'\ngem 'rails', '~> 7.1.0'\n");
  F.write('.github/workflows/ci.yml', WF(['uses: actions/checkout@v4', 'run: npm test']));
  F.write('.github/workflows/deploy.yml', WF(['uses: actions/checkout@v4', 'run: npx vercel deploy --prod']));
  // app.json and fly.toml there from the start, so a change to what they say is not a file appearing
  F.write('app.json', `${JSON.stringify({ name: 'demo', website: 'https://demo.example', description: 'v1' })}\n`);
  F.write('fly.toml', 'app = "demo"\nprimary_region = "ewr"\n');
  const rec = F.dt(['sensor', 'discover', '--record']);
  assert.equal(rec.status, 0, `sensor discover --record: ${rec.stderr}`);
  assert.equal(F.due(), null, 'looked over just now: nothing due');
  // what Dependabot and a routine edit do: none of it is something discovery reads
  F.write('package.json', PKG({ react: '^19.0.0', '@sentry/node': '^8.1.0', lodash: '^4.17.21' }));
  F.write('Gemfile', "source 'https://rubygems.org'\ngem 'rails', '~> 7.2.0'\ngem 'pg', '~> 1.5'\n");
  F.write('.github/workflows/ci.yml', WF(['uses: actions/checkout@v5', 'uses: actions/setup-node@v4', 'run: npm test -- --ci']));
  F.write('.github/workflows/deploy.yml', WF(['uses: actions/checkout@v5', 'run: npm ci', 'run: npx vercel@33 deploy --prod']));
  // and edits to app.json and fly.toml that leave their name, website and app as they were
  F.write('app.json', `${JSON.stringify({ name: 'demo', website: 'https://demo.example', description: 'v2', env: { NODE_ENV: { value: 'production' } } })}\n`);
  F.write('fly.toml', 'app = "demo"\nprimary_region = "iad"\n[http_service]\n  internal_port = 8080\n');
  assert.equal(F.due(), null, 'version bumps, an unrelated dependency and workflow edits re-raise nothing');
  // each of these is something discovery reads: the finding says the project changed
  const cases = [
    ['a tracker in the dependencies', () => F.write('Gemfile', "source 'https://rubygems.org'\ngem 'rails', '~> 7.2.0'\ngem 'pg', '~> 1.5'\ngem 'honeybadger'\n")],
    ['a tracker gone from the dependencies', () => F.write('package.json', PKG({ react: '^19.0.0', lodash: '^4.17.21' }))],
    ['a host file added', () => F.write('render.yaml', 'services: []\n')],
    ["fly.toml's app", () => F.write('fly.toml', 'app = "demo-two"\nprimary_region = "iad"\n[http_service]\n  internal_port = 8080\n')],
    ["app.json's name", () => F.write('app.json', `${JSON.stringify({ name: 'demo-two', website: 'https://demo.example', description: 'v2' })}\n`)],
    ['a deploy workflow added', () => F.write('.github/workflows/ship.yml', WF(['run: flyctl deploy --remote-only']))],
    ['a workflow that now deploys somewhere new', () => F.write('.github/workflows/ci.yml', WF(['uses: actions/checkout@v5', 'run: npx netlify deploy --prod']))],
    ["app.json's website", () => F.write('app.json', `${JSON.stringify({ name: 'demo', website: 'https://www.demo.example', description: 'v2' })}\n`)],
    ['a git remote', () => execFileSync('git', ['remote', 'add', 'heroku', 'https://git.heroku.com/demo-app.git'], { cwd: F.root })],
  ];
  const snap = () => ({
    pkg: cliRead(fs.readFileSync, fs, path.join(F.root, 'package.json'), 'utf8'),
    gem: cliRead(fs.readFileSync, fs, path.join(F.root, 'Gemfile'), 'utf8'),
    ci: cliRead(fs.readFileSync, fs, path.join(F.root, '.github/workflows/ci.yml'), 'utf8'),
    app: cliRead(fs.readFileSync, fs, path.join(F.root, 'app.json'), 'utf8'),
    fly: cliRead(fs.readFileSync, fs, path.join(F.root, 'fly.toml'), 'utf8'),
  });
  const base = snap();
  for (const [what, change] of cases) {
    change();
    assert.ok(F.changed(), `${what}: the project has changed (${JSON.stringify(F.due())})`);
    // undone, the key is the recorded one again
    F.write('package.json', base.pkg);
    F.write('Gemfile', base.gem);
    F.write('.github/workflows/ci.yml', base.ci);
    F.write('app.json', base.app);
    F.write('fly.toml', base.fly);
    for (const f of ['render.yaml', '.github/workflows/ship.yml']) fs.rmSync(path.join(F.root, f), { force: true });
    spawnSync('git', ['remote', 'remove', 'heroku'], { cwd: F.root });
    assert.equal(F.due(), null, `${what}: undone, nothing due`);
  }
});

test('a discovery recorded under the old whole-file key reads as not changed; its week still counts', () => {
  const F = fixture('old-key');
  const rec = F.dt(['sensor', 'discover', '--record']);
  assert.equal(rec.status, 0, `sensor discover --record: ${rec.stderr}`);
  // the line as the old kit wrote it: source_ref the old key, 16 hex digits
  const logDir = path.join(F.root, 'docs/devteam/run/log');
  for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
    const p = path.join(logDir, f);
    const txt = cliRead(fs.readFileSync, fs, p, 'utf8');
    if (txt.includes('"kind":"discovery"')) fs.writeFileSync(p, txt.replace(/("kind":"discovery"[^\n]*"source_ref":")[^"]+"/, '$1' + '0123456789abcdef"').replace(/("source_ref":")[^"]+("[^\n]*"kind":"discovery")/, '$1' + '0123456789abcdef$2'));
  }
  const line = fs.readdirSync(logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).find((o) => o.kind === 'discovery');
  assert.equal(line?.source_ref, '0123456789abcdef', 'the fixture holds an old-form key');
  assert.equal(F.due(), null, 'an old-form key is not read as a change');
  // eight days on, the week says to look again
  const old = new Date(Date.now() - 8 * 86400000).toISOString();
  for (const f of fs.readdirSync(logDir).filter((x) => x.endsWith('.jsonl'))) {
    const p = path.join(logDir, f);
    fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => (l.includes('"kind":"discovery"') ? JSON.stringify({ ...JSON.parse(l), at: old }) : l)).join('\n'));
  }
  assert.match(F.due()?.detail ?? '', /production was last looked over on /, 'a week on, it is due by its age');
});
