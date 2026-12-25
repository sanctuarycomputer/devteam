// kit-1202: what release-workflow's test files share; each importer is its own process and gets its own copy.
import { after } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { KNOWN } from '../release/package-check.mjs';
import { cliRead } from './cli-source.mjs';

const FROM = new URL('../release-workflow.test.mjs', import.meta.url).href;

const REPO = path.resolve(path.dirname(fileURLToPath(FROM)), '..');
const CHECK = path.join(REPO, 'test', 'release', 'package-check.mjs');
const AB = path.join(REPO, 'test', 'fixtures', 'alpha-build');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-release-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const read = (f) => cliRead(fs.readFileSync, fs, f, 'utf8');

// ---- a YAML reader for the subset release.yml is written in ------------------------------------
// Block maps and lists, a list item that is a map, `|` block text, plain and quoted scalars, [] / {} and
// full-line comments. Anything else (anchors, aliases, folded text, flow maps with content, tabs, a
// comment after a value) throws, so the file can't drift into syntax this reads wrongly.
function yaml(text) {
  const lines = text.split('\n');
  if (lines.some((l) => /^\s*\t/.test(l))) throw new Error('yaml: a tab in the indentation');
  const indentOf = (l) => l.length - l.trimStart().length;
  const skip = (i) => { while (i < lines.length && (/^\s*$/.test(lines[i]) || /^\s*#/.test(lines[i]))) i++; return i; };
  const scalar = (s) => {
    s = s.trim();
    if (s === '{}') return {};
    if (s === '[]') return [];
    if (/^'.*'$/.test(s)) return s.slice(1, -1).replaceAll("''", "'");
    if (/^".*"$/.test(s)) return JSON.parse(s);
    if (/^\[.*\]$/.test(s)) return s.slice(1, -1).split(',').map((x) => scalar(x));
    if (/^[&*!>]|^\{| #/.test(s)) throw new Error(`yaml: unsupported scalar ${s}`);
    return s;
  };
  // the value after "key:" (rest), with the block below it when rest is empty or |
  const value = (rest, i, indent) => {
    if (rest === '|' || rest === '|-') {
      const body = [];
      let j = i + 1;
      while (j < lines.length && (/^\s*$/.test(lines[j]) || indentOf(lines[j]) > indent)) body.push(lines[j++]);
      while (body.length && /^\s*$/.test(body[body.length - 1])) body.pop();
      const cut = Math.min(...body.filter((l) => l.trim()).map(indentOf));
      return [body.map((l) => l.slice(cut)).join('\n') + (rest === '|' ? '\n' : ''), j];
    }
    if (rest !== '') return [scalar(rest), i + 1];
    const j = skip(i + 1);
    if (j >= lines.length || indentOf(lines[j]) <= indent) return [null, j];
    return block(j, indentOf(lines[j]));
  };
  const block = (i, indent) => {
    i = skip(i);
    if (lines[i].trimStart().startsWith('- ')) {
      const list = [];
      while (i < lines.length && indentOf(lines[i]) === indent && lines[i].trimStart().startsWith('- ')) {
        const item = lines[i].slice(indent + 2);
        if (/^[\w.-]+:( |$)/.test(item)) {
          lines[i] = `${' '.repeat(indent + 2)}${item}`;
          const [v, j] = block(i, indent + 2);
          list.push(v);
          i = skip(j);
        } else { list.push(scalar(item)); i = skip(i + 1); }
      }
      return [list, i];
    }
    const map = {};
    while (i < lines.length && indentOf(lines[i]) === indent && !lines[i].trimStart().startsWith('- ')) {
      const m = /^([\w.-]+):(?: (.*))?$/.exec(lines[i].trim());
      if (!m) throw new Error(`yaml: can't read line ${i + 1}: ${lines[i]}`);
      if (m[1] in map) throw new Error(`yaml: ${m[1]} twice`);
      const [v, j] = value((m[2] ?? '').trim(), i, indent);
      map[m[1]] = v;
      i = skip(j);
    }
    if (i < lines.length && indentOf(lines[i]) > indent) throw new Error(`yaml: line ${i + 1} is indented under nothing`);
    return [map, i];
  };
  const [doc, end] = block(0, 0);
  if (skip(end) < lines.length) throw new Error(`yaml: unread from line ${end + 1}`);
  return doc;
}

const WF = path.join(REPO, '.github', 'workflows', 'release.yml');
const wfText = () => read(WF);
const wf = () => yaml(wfText());
const runs = (job) => job.steps.map((s) => s.run ?? '').join('\n');

// The check and publish jobs' steps, exactly: any added step, `if`, `continue-on-error` or `env` breaks
// what R3 and W1 hold (a check that can't stop the publish, something run before it, a file swapped in).
const SETUP = [
  { uses: 'actions/setup-node@v5', with: { 'node-version': '24', 'check-latest': 'true', 'package-manager-cache': 'false' } },
  { uses: 'actions/download-artifact@v4', with: { pattern: 'alpha', 'merge-multiple': 'true', path: '${{ runner.temp }}/alpha' } },
];
const SUMMARY = `{ echo '### Packed files'; echo; echo '\`\`\`'; cat "$RUNNER_TEMP/pack/files.txt"; echo '\`\`\`'; } >> "$GITHUB_STEP_SUMMARY"\n`;
const CHECK_STEPS = [
  { uses: 'actions/checkout@v5', with: { 'persist-credentials': 'false' } },
  ...SETUP,
  { name: 'Check the package', shell: 'bash', run: `set -euo pipefail\nnode test/release/package-check.mjs --tag v0.0.0 --tree HEAD --alpha "$RUNNER_TEMP/alpha" --out "$RUNNER_TEMP/pack" --min-npm 11.5.1\n${SUMMARY}` },
];

// ---- R7 to R12: package-check against fixtures ---------------------------------------------------
// A fixture repo: this checkout's package.json, README.md, LICENSE and docs/devteam/ (the working tree's copies of
// the tracked files), plus `apps` (an apps/<app>/package.json each) and `extra` files, committed and
// tagged v1.2.3; `before(repo)` runs just before the commit.
function fixtureRepo(name, { apps = [], extra = {}, before } = {}) {
  const d = scratch(name);
  const repo = path.join(d, 'repo');
  const tracked = execFileSync('git', ['ls-files', '-z', '--', 'package.json', 'README.md', 'LICENSE', 'docs/devteam'], { cwd: REPO, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const f of tracked) { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.copyFileSync(path.join(REPO, f), path.join(repo, f)); }
  for (const a of apps) extra[`apps/${a}/package.json`] = '{ "name": "app", "private": true }\n';
  for (const [f, text] of Object.entries(extra)) { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text); }
  before?.(repo);
  const g = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'pipe' });
  g('init', '-q', '-b', 'main');
  g('add', '-A');
  g('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
  g('-c', 'tag.gpgsign=false', 'tag', 'v1.2.3');
  const home = path.join(d, 'home');
  fs.mkdirSync(home);
  return { d, repo, home };
}
// the alpha-build fixture's out/ folders (all, or `apps`) as the build job stages them, without the
// unknown-type files
function alphaDir(d, { keepUnknown = false, apps = fs.readdirSync(AB) } = {}) {
  const a = path.join(d, 'alpha');
  for (const app of apps) fs.cpSync(path.join(AB, app, 'out'), path.join(a, app), { recursive: true });
  if (!keepUnknown) {
    const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else if (!KNOWN.includes(path.extname(e.name).slice(1))) fs.rmSync(f); } };
    walk(a);
  }
  return a;
}
const env = (home) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(npm_config_|DEVTEAM_)/i.test(k))), HOME: home });
function check(fx, args, { cwd = fx.repo, extraEnv = {}, out = path.join(fx.d, 'out') } = {}) {
  const r = spawnSync(process.execPath, [CHECK, '--tag', 'v1.2.3', '--out', out, ...args], { cwd, env: { ...env(fx.home), ...extraEnv }, encoding: 'utf8', timeout: 120_000 });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

// ---- R13 to R15: the tarball reader, package-check's own guards, and what the tarball may carry ------
// A .tgz built by hand: entries { name, type ('0' a file), body, size (what the header says) }.
function tgz(entries) {
  const blocks = [];
  for (const e of entries) {
    if (e.zero) { blocks.push(Buffer.alloc(512)); continue; }
    const body = Buffer.from(e.body ?? '');
    const h = Buffer.alloc(512);
    h.write(e.name, 0, 100, 'utf8');
    h.write('0000644\0', 100);
    h.write(`${(e.size ?? body.length).toString(8).padStart(11, '0')}\0`, 124);
    h.write(e.type ?? '0', 156);
    h.write('ustar\0', 257);
    h.write('00', 263);
    blocks.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

export { AB, alphaDir, check, CHECK, CHECK_STEPS, env, fixtureRepo, read, REPO, runs, scratch, SETUP, SUMMARY, tgz, wf, wfText };
