// The supervisor's browser, as its opened view and the preview help name it (kit-335, spec
// docs/devteam/project/tickets/kit-335-browser-view-label/spec.md, home): /api/view titles the
// browser's preview record "Supervisor's browser", as its Library card (/api/hello's previews row)
// does, and leaves every other record's label as it is; preview start and stop's help lines say they
// also apply to the browser's record. No Chrome: the record is a file, planted as browser start
// writes one, and nothing listens on its port.
// Ports: +2 hub, +3..27 instance base, +62..79 the laptop's relays (DEVTEAM_RELAY_PORTS)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort, freePort } from './lib/kit.mjs';

// A bare project in its own temp base: HOME and tmux's socket folder there, the hub, the port base
// and the relays moved to this file's ports, every other DEVTEAM_* but DEVTEAM_BOX gone.
function fixture(t, name) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `devteam-bvl-${name}-`));
  const tmuxDir = fs.mkdtempSync(path.join(base, 'tmux-'));
  const env = { ...process.env, HOME: base, TMUX_TMPDIR: tmuxDir, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), DEVTEAM_RELAY_PORTS: `${PORTS + 62}-${PORTS + 79}`, CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_RELAY_PORTS', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const stops = [];
  t.after(async () => {
    for (const s of stops.reverse()) await s();
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const root = bareProject(base, name);
  return { base, root, env, later: (f) => stops.push(f) };
}
const dt = (F, args) => spawnSync(process.execPath, [path.join(F.root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: F.root, env: F.env, encoding: 'utf8', timeout: 120000 });

// A preview record as the kit writes one (run/previews/<name>.json), on a port nothing answers.
async function plant(F, name, label, cmd) {
  const dir = path.join(F.root, 'docs/devteam/run/previews');
  fs.mkdirSync(dir, { recursive: true });
  const rec = { v: 1, name, project: 'bvl', session: 'supervisor', label, port: await freePort(), cwd: F.root, at: new Date().toISOString(), expires: new Date(Date.now() + 86400000).toISOString(), run: { cmd, window: null } };
  fs.writeFileSync(path.join(dir, `${name}.json`), `${JSON.stringify(rec, null, 2)}\n`);
}

test("V1: /api/view titles the browser's record \"Supervisor's browser\", as its Library card does; other records keep their label", async (t) => {
  const F = fixture(t, 'view');
  const kitCmd = `${process.execPath} ${path.join(F.root, 'docs/devteam/scripts/devteam.mjs')}`;
  // the browser's record (browserPreviewShaped: label browser, a command ending " browser serve"),
  // a preview of an app, and a planted record labelled browser whose command is not the browser's
  await plant(F, 'bvl-browser', 'browser', `${kitCmd} browser serve`);
  await plant(F, 'bvl-shop', 'Checkout', 'npm run dev');
  await plant(F, 'bvl-fake', 'browser', 'npm run dev');
  const { dash, port } = await dashboardOnFreePort(F.root, F.env);
  F.later(() => dash.stop());
  const at = `http://127.0.0.1:${port}`;
  const hello = await (await fetch(`${at}/api/hello`)).json();
  const card = new Map((hello.previews ?? []).map((r) => [r.name, r.label]));
  const view = async (name) => {
    const r = await fetch(`${at}/api/view?${new URLSearchParams({ kind: 'preview', name })}`);
    assert.equal(r.status, 200, `/api/view for ${name}`);
    return (await r.json()).label;
  };
  assert.equal(await view('bvl-browser'), "Supervisor's browser", "the opened browser view's title");
  assert.equal(card.get('bvl-browser'), "Supervisor's browser", 'its Library card');
  assert.equal(await view('bvl-shop'), 'Checkout', "another preview's title is its label");
  assert.equal(await view('bvl-fake'), 'browser', 'a record labelled browser that is not the browser stays browser');
  for (const n of ['bvl-browser', 'bvl-shop', 'bvl-fake']) assert.equal(await view(n), card.get(n), `${n}: the view's title is its Library card's`);
});

test("V2: preview start and preview stop's help lines say they also apply to the supervisor browser's record", (t) => {
  const F = fixture(t, 'help');
  const r = dt(F, ['help']);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.split('\n');
  const start = lines.filter((l) => /^ {2}preview start <name>/.test(l));
  const stop = lines.filter((l) => /^ {2}preview stop <name>/.test(l));
  assert.equal(start.length, 1, `one preview start line: ${start.join(' | ')}`);
  assert.equal(stop.length, 1, `one preview stop line: ${stop.join(' | ')}`);
  assert.match(start[0], /run a kit-started preview again, on its name and port/, 'preview start keeps what it said');
  assert.match(start[0], /supervisor's browser's record.*browser start/, `preview start names the browser's record: ${start[0]}`);
  assert.match(stop[0], /stops the server if the kit started it/, 'preview stop keeps what it said');
  assert.match(stop[0], /supervisor's browser's record.*browser stop/, `preview stop names the browser's record: ${stop[0]}`);
});
