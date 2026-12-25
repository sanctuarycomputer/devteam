// Component lines and coverage: G1's goldens, the coverage function, what init writes, the
// registry and component lines, and the components check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { kit, line, write, json, fleetFixture, G1_DIR, g1Outputs, coverageFns, coverageClean, monoFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// g1Outputs runs metrics and dashboard-data 3 minutes on (kit.mjs late, kit-808), and dashboard-data
// counts this week and last from Monday 00:00 UTC. Begun in the last minutes before a Monday, the
// fixture's lines fall in last week while dashboard-data reads in this one, and the golden moves
// (kit-1101). G1 waits until 5 s into that Monday when it is 200 s away or less: the fixture takes
// about 6 s on a CI runner, so 20 s of it is spare, and git's commit dates (whole seconds) are past
// the week's start too.
const G1_HOLD_MS = 200000;
const nextMonday = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + ((8 - d.getUTCDay()) % 7 || 7) * 86400000; };
const g1Hold = (ms) => { const left = nextMonday(ms) - ms; return left <= G1_HOLD_MS ? left + 5000 : 0; };

test("G1's hold: from 200 s before a Monday 00:00 UTC until it has begun, and never otherwise", () => {
  const at = (iso) => g1Hold(Date.parse(iso));
  assert.equal(at('2026-12-06T23:58:30Z'), 95000, '90 s before Monday: to 5 s past it');
  assert.equal(at('2026-12-06T23:56:40Z'), 205000, 'exactly 200 s before');
  assert.equal(at('2026-12-06T23:56:39Z'), 0, '201 s before: no wait');
  assert.equal(at('2026-12-07T00:00:00Z'), 0, 'Monday has begun');
  assert.equal(at('2026-12-05T23:58:30Z'), 0, 'a midnight that starts no week');
  assert.equal(at('2026-12-06T12:00:00Z'), 0, 'Sunday noon');
});

test('G1: a single-repo project with no new settings prints what it printed before', async () => {
  const hold = g1Hold(Date.now());
  if (hold) await new Promise((r) => setTimeout(r, hold));
  const F = fleetFixture('g1');
  try {
    const outs = g1Outputs(F);
    for (const [name, text] of Object.entries(outs)) {
      const file = path.join(G1_DIR, `${name}.txt`);
      if (process.env.DEVTEAM_G1_RECORD) { write(file, text); continue; }
      assert.equal(text, cliRead(fs.readFileSync, fs, file, 'utf8'), `${name} changed for a single-repo project (G1); the golden is ${file}`);
    }
  } finally { F.done(); }
});

test('coverage: every tracked path has exactly one owner', () => {
  const { coverage, prefixOwners } = coverageFns();
  const DEV = ['docs/devteam/**'];
  const plain = (r) => JSON.parse(JSON.stringify(r));
  const paths = ['.github/workflows/ci.yml', '.tool-versions', 'app/.keep', 'app/a b/c.rb', 'app/é.rb', 'app/x.rb', 'lib/deep/.hidden/x', 'vendor/sub', 'link-to-app', 'docs/devteam/project/settings.md', 'docs/devteam/scripts/devteam.mjs'];
  const comps = [{ name: 'api', owns: ['app/**', 'lib/**'] }, { name: 'ops', owns: ['.github/**', '.tool-versions', 'vendor/sub', 'link-to-app'] }];
  // dotfiles, dot-directories, spaces, non-ASCII, a submodule gitlink and a symlink are paths like any other
  assert.deepEqual(plain(coverage(paths, comps, DEV)), { unowned: [], contested: [], empty: [], case_collisions: [] });
  assert.equal(coverageClean(coverage(paths, comps, DEV)), true);
  assert.deepEqual(plain(coverage([...paths, 'scripts/x.sh'], comps, DEV)).unowned, ['scripts/x.sh'], 'a path no line owns');
  assert.deepEqual(plain(coverage(paths, [...comps, { name: 'web', owns: ['app/x.rb'] }], DEV)).contested, [['app/x.rb', ['api', 'web'], [['api', 'app/**'], ['web', 'app/x.rb']]]], 'a path two lines own, and the globs that collide');
  assert.deepEqual(plain(coverage(paths, [...comps, { name: 'web', owns: ['web/**'] }], DEV)).empty, ['web/**'], 'a glob that matches nothing is a typo');
  assert.deepEqual(plain(coverage(paths, [{ name: 'all', owns: ['**'] }], DEV)).contested, [], "the kit's line is set aside before any contest: a glob reaching into it claims nothing there");
  assert.deepEqual(plain(coverage(paths, [...comps, { name: 'docs', owns: ['docs/**'] }], DEV)).empty, ['docs/**'], 'a glob that only reaches the kit owns nothing');
  assert.deepEqual(plain(coverage(paths, [{ name: 'all' }], DEV)), { unowned: [], contested: [], empty: [], case_collisions: [] }, 'a sole component with no owns owns everything devteam does not');
  assert.deepEqual(plain(coverage(paths, [{ name: 'a' }, { name: 'b', owns: ['app/**'] }], DEV)).unowned.length > 0, true, 'the ** default holds only for a sole component');
  assert.deepEqual(plain(coverage(['App.rb', 'app.rb'], [{ name: 'x', owns: ['App.rb', 'app.rb'] }], DEV)).case_collisions, [['App.rb', 'app.rb']], 'paths that differ only by case');
  assert.deepEqual(plain(coverage(['App.rb'], [{ name: 'x', owns: ['app.rb'] }], DEV)).unowned, ['App.rb'], 'matching is case-sensitive');
  // touches containment: the static prefix of a touches entry and who owns it
  assert.deepEqual(plain(prefixOwners('app/models/**', comps, DEV)), ['api']);
  assert.deepEqual(plain(prefixOwners('app', comps, DEV)), ['api'], 'a plain path is the folder and what is in it');
  assert.equal(prefixOwners('**/*.rb', comps, DEV), null, 'no static prefix');
  assert.deepEqual(plain(prefixOwners('docs/devteam/project/x', comps, DEV)), ['devteam']);
  const { ownersOf } = coverageFns();
  assert.deepEqual(plain(ownersOf('app/x.rb', comps, DEV)), ['api']);
  assert.deepEqual(plain(ownersOf('docs/devteam/scripts/devteam.mjs', [{ name: 'all' }], DEV)), ['devteam'], 'the ** default never reaches the kit\'s line');
});

test('coverage: the function reports a clean partition exactly when there is one (property)', () => {
  const { coverage, pathMatches } = coverageFns();
  // mulberry32: a seeded generator, so a failure names the seed that reproduces it
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
  let collided = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed);
    const dirs = ['a', 'a/b', '.c', 'd e', 'é', 'x/.y'];
    // 'f' and 'F' in one folder are a case collision, so some seeds exercise case_collisions
    const paths = [...new Set(Array.from({ length: 2 + Math.floor(r() * 12) }, () => `${pick(r, dirs)}/${pick(r, ['f', 'F', 'g.rb', '.h', 'Ö'])}`))];
    const candidates = [...dirs.map((d) => `${d}/**`), ...paths, '**/*.rb', 'nowhere/**'];
    const comps = Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => ({ name: `c${i}`, owns: Array.from({ length: 1 + Math.floor(r() * 3) }, () => pick(r, candidates)) }));
    const oracle = paths.every((p) => comps.filter((c) => c.owns.some((g) => pathMatches(g, p))).length === 1)
      && comps.every((c) => c.owns.every((g) => paths.some((p) => pathMatches(g, p))))
      && new Set(paths.map((p) => p.toLowerCase())).size === paths.length;
    assert.equal(coverageClean(coverage(paths, comps, [])), oracle, `seed ${seed}: ${JSON.stringify({ paths, comps })}`);
    // and a partition built to be clean always is: each path owned by exactly one exact-path glob
    const parts = comps.map((c) => ({ name: c.name, owns: [] }));
    paths.forEach((p, i) => parts[i % parts.length].owns.push(p));
    const live = parts.filter((c) => c.owns.length);
    const unique = new Set(paths.map((p) => p.toLowerCase())).size === paths.length;
    assert.equal(coverageClean(coverage(paths, live, [])), unique, `seed ${seed}: a built partition`);
    if (!unique) collided++;
  }
  assert.ok(collided > 0, 'some seeds produced a case collision');
});

test('every path init writes is in the devteam line or one of the project files the README names', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-init-paths-'));
  try {
    const r = path.join(base, 'repo');
    fs.mkdirSync(r);
    const gx = (args) => execFileSync('git', args, { cwd: r, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    gx(['init', '-q', '-b', 'main']);
    for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) gx(['config', k, v]);
    // a project that already has its own CLAUDE.md, AGENTS.md and .gitignore, so init appends to each
    write(path.join(r, 'CLAUDE.md'), '# Claude\n\nOur rules.\n');
    write(path.join(r, 'AGENTS.md'), '# Agents\n\nOur agents.\n');
    write(path.join(r, '.gitignore'), 'node_modules/\n');
    fs.cpSync(kit, path.join(r, 'docs', 'devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
    gx(['add', '-A']); gx(['commit', '-qm', 'before init']);
    const env = { ...process.env };
    for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN']) delete env[k];
    execFileSync(process.execPath, [path.join(r, 'docs/devteam/scripts/devteam.mjs'), 'init', '--name', 'x'], { cwd: r, env, encoding: 'utf8' });
    const touched = execFileSync('git', ['status', '--porcelain', '-uall'], { cwd: r, encoding: 'utf8' }).split('\n').filter(Boolean).map((l) => l.slice(3));
    assert.ok(touched.length, 'init wrote something');
    const outside = [...new Set(touched.filter((p) => !p.startsWith('docs/devteam/')))].sort();
    const readme = cliRead(fs.readFileSync, fs, path.join(path.dirname(kit), '..', 'README.md'), 'utf8');
    const named = /`init` writes into these files outside `docs\/devteam\/`, and they stay the project's:([^\n]*)/.exec(readme);
    assert.ok(named, 'the README names the project files init writes into');
    for (const p of outside) assert.ok(named[1].includes(`\`${p}\``), `${p}: init writes it outside the devteam line, so the README names it as the project's`);
    assert.deepEqual(outside, ['.gitignore', '.gitleaks.toml', 'AGENTS.md', 'CLAUDE.md']);
    // and the README's example lines never claim one of them as a component's own kind of file
    assert.doesNotMatch(readme.match(/"ops": \{[^\n]*/)?.[0] ?? '', /AGENTS\.md|devteam\.yml/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('the registry and component lines are validated; labels-only components and no links change nothing', () => {
  const F = monoFixture('registry');
  const { old, ok, run, lines, edit, g } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const v = () => { const r = run(old, ['validate']); return r.out + r.err; };
  try {
    // components written as labels before lines existed (a stack, a path): no new errors
    lines({ api: { stack: 'rails', path: 'api' }, web: { stack: 'next' } });
    assert.doesNotMatch(v(), /component|owns|links/i, 'labels are not lines');
    // unknown kind, reserved ids, http, unknown field, duplicate remotes, home's own remote
    const bad = { bare: { kind: 'repo', title: 'Bare', remote: 'some-folder' }, console: { kind: 'repo', title: 'Console', remote: 'usbclub/console' }, dup: { kind: 'repo', title: 'Dup', remote: 'https://github.com/usbclub/console.git' }, home: { kind: 'url', title: 'x', url: 'https://x.test' }, figma: { kind: 'url', title: 'F', url: 'http://figma.test' }, notes: { kind: 'doc', title: 'D' }, self: { kind: 'repo', title: 'Self', remote: F.org }, extra: { kind: 'url', title: 'E', url: 'https://e.test', colour: 'red' } };
    lines({}, { links: bad });
    const out = v();
    assert.match(out, /links\.notes: unknown kind "doc" \(known: repo, url\)/);
    assert.match(out, /links\.home: "home" is reserved/);
    assert.match(out, /links\.figma: url must start with https:\/\//);
    assert.match(out, /links\.dup: the same remote as links\.console/);
    assert.match(out, /links\.self: the repo that holds the kit \(home\)/);
    assert.match(out, /links\.extra: "colour" is not a field of a url link/);
    assert.match(out, /links\.bare: remote "some-folder" is neither owner\/name nor a URL; a local remote is a path starting \.\/, \.\.\/ or \//);
    lines({}, { links: {} });
    // declared lines: object entries are reserved, negations refused, two owns-less components, a non-home link
    lines({ api: { owns: ['api/**', { link: 'x', glob: 'y' }] }, web: { owns: ['!web/tmp/**', 'web/**'] }, ops: {}, misc: {}, none: { owns: [] }, console: { link: 'console' } });
    const o2 = v();
    assert.match(o2, /components\.api\.owns\[1\]: an object entry is reserved for a later release/);
    assert.match(o2, /components\.web\.owns\[0\]: negation patterns are refused/);
    assert.match(o2, /components ops and misc both have no owns on home/);
    assert.match(o2, /components\.none\.owns: an empty list owns nothing/);
    assert.match(o2, /components\.console: link "console" is not in links/);
    // m1: a ticket whose component is a reserved slug is reported once, with the rename
    lines(F.STD);
    const tj = (component, extra = {}) => JSON.stringify({ title: 'x', feature: 'chores', component, kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['api/**'], done_when: ['the api check passes'], notes: 'n', ...extra });
    // new tickets can't take a reserved name, and the refusal names the list
    assert.match(run(old, ['ticket', 'add', 'home-01-x', '--json', tj('home')], SUP).err, /component "home" is reserved \(reserved: home, devteam\)/);
    ok(old, ['ticket', 'add', 'api-02-y', '--json', tj('api')], SUP);
    assert.match(run(old, ['ticket', 'set', 'api-02-y', '--json', JSON.stringify({ component: 'devteam' })], SUP).err, /component "devteam" is reserved \(reserved: home, devteam\)/);
    // a ticket a project wrote before the names were reserved: one error, and the prescribed fix clears it
    const logDir = path.join(old, 'docs/devteam/run/log');
    const file = path.join(logDir, fs.readdirSync(logDir).find((f) => f.startsWith('supervisor-')));
    const mine = cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((o) => o.type === 'ticket' && o.id === 'api-02-y' && o.op === 'new');
    fs.appendFileSync(file, `${JSON.stringify({ ...mine, id: 'home-01-x', component: 'home', at: new Date().toISOString() })}\n`);
    assert.match(v(), /tickets home-01-x: component "home" is reserved/);
    ok(old, ['ticket', 'add', 'api-03-x', '--json', tj('api')], SUP);
    ok(old, ['ticket', 'set', 'home-01-x', '--json', JSON.stringify({ superseded_by: 'api-03-x' })], SUP);
    assert.doesNotMatch(v(), /is reserved/, 'superseding it, as the message says, clears it');
  } finally { F.done(); }
});

test('owner settings per entry: repo-link fields have classes, url links are the supervisor\'s, and repo links count as on main', () => {
  const F = monoFixture('owner-entries');
  const { old, ok, run, g, edit } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const body = path.join(F.base, 'body.md');
  write(body, '## One-way doors\n\nNone.\n');
  try {
    const repoLink = { kind: 'repo', title: 'Console', remote: 'usbclub/console' };
    edit((j) => { j.links = { console: repoLink, figma: { kind: 'url', title: 'Designs', url: 'https://figma.test/a' } }; });
    g(['commit', '-qam', 'links'], old);
    g(['push', '-q', 'origin', 'main'], old);
    const chore = (slug, fn) => {
      const w = path.join(old, '.worktrees', `chore-${slug}`);
      g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], old);
      edit(fn, w);
      g(['commit', '-qam', slug], w);
      g(['push', '-q', 'origin', `chore-${slug}`], w);
      write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
      const r = run(old, ['merge', '--chore', slug, '--dry-run'], SUP);
      g(['worktree', 'remove', '--force', w], old);
      return r.out + r.err;
    };
    assert.doesNotMatch(chore('figma', (j) => { j.links.figma.title = 'All designs'; j.links.figma.for = ['all']; }), /owner settings/, 'url-link edits are the supervisor\'s');
    assert.match(chore('gates', (j) => { j.links.console.gates = { test: 'npm test' }; }), /changes owner settings: links\.console\.gates \(gate-change\)/);
    assert.match(chore('remote', (j) => { j.links.console.remote = 'usbclub/console2'; }), /links\.console\.remote \(governance-edit\)/);
    assert.match(chore('add', (j) => { j.links.companion = { kind: 'repo', title: 'C', remote: 'usbclub/companion' }; }), /links\.companion \(governance-edit\)/);
    assert.match(chore('flip', (j) => { j.links.console = { kind: 'url', title: 'C', url: 'https://c.test' }; }), /links\.console \(governance-edit\)/, 'a repo→url flip is a repo removal');
    assert.doesNotMatch(chore('path', (j) => { j.links.console.path = '../elsewhere'; }), /owner settings/, 'where the checkout is is never the owner\'s');
    // working-tree flips and removals are ignored; repo links count as on main
    const settings = () => json(ok(old, ['settings']));
    edit((j) => { j.links.console = { kind: 'url', title: 'flip', url: 'https://c.test' }; j.links.added = { kind: 'repo', title: 'A', remote: 'usbclub/added' }; j.links.figma.notes = 'working tree'; j.links.fresh = { kind: 'url', title: 'Fresh', url: 'https://fresh.test' }; });
    const s1 = run(old, ['settings']);
    assert.deepEqual(json(s1.out).links.console, repoLink, 'a url flip of a repo link on main is ignored');
    assert.equal(json(s1.out).links.added, undefined, 'a repo link not on main is dropped');
    assert.equal(json(s1.out).links.figma.notes, 'working tree', 'url links come from the working tree');
    assert.equal(json(s1.out).links.fresh.title, 'Fresh');
    assert.match(s1.err, /settings\.md here changes links\.added, links\.console; owner settings apply as they are on/);
    edit((j) => { delete j.links.console; });
    assert.deepEqual(settings().links.console, repoLink, 'a working-tree removal of a repo link is ignored');
    g(['checkout', '-q', '--', 'docs/devteam/project/settings.md'], old);
    edit((j) => { j.links.figma = { kind: 'repo', title: 'F', remote: 'usbclub/figma' }; });
    assert.equal(settings().links.figma.kind, 'url', 'a url→repo flip in the working tree is ignored');
    g(['checkout', '-q', '--', 'docs/devteam/project/settings.md'], old);
  } finally { F.done(); }
});

test('components check reads a commit\'s tree: dotfiles, gitlinks, symlinks, spaces, unicode; never the index', () => {
  const F = monoFixture('components-check');
  const { old, ok, run, g, lines } = F;
  try {
    assert.match(ok(old, ['components', 'check']), /no component lines declared/, 'labels-only or none: nothing to check');
    assert.equal(ok(old, ['components', 'check', '--count']), '0');
    // a submodule gitlink, a symlink, a dot-directory, a space, a non-ASCII name
    const sub = path.join(F.base, 'sub');
    g(['init', '-q', '-b', 'main', sub], F.base);
    write(path.join(sub, 'x'), 'x\n');
    g(['add', 'x'], sub);
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'x'], sub);
    g(['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'vendor/sub'], old);
    fs.symlinkSync('api', path.join(old, 'api-link'));
    write(path.join(old, 'api/.hidden/deep/x.rb'), 'x\n');
    write(path.join(old, 'api/with space.rb'), 'x\n');
    write(path.join(old, 'api/é.rb'), 'x\n');
    g(['add', '-A'], old);
    g(['commit', '-qm', 'shapes'], old);
    g(['push', '-q', 'origin', 'main'], old);
    lines({ ...F.STD, ops: { owns: [...F.STD.ops.owns, '.gitmodules', 'vendor/sub', 'api-link'] } });
    ok(old, ['components', 'check']);
    assert.equal(ok(old, ['components', 'check', '--count']), '0');
    // a staged, uncommitted file is not in any tree
    write(path.join(old, 'stray.txt'), 'staged only\n');
    g(['add', 'stray.txt'], old);
    ok(old, ['components', 'check']);
    g(['reset', '-q', 'stray.txt'], old);
    fs.rmSync(path.join(old, 'stray.txt'));
    // committed but owned by nobody: unowned, grouped by folder, with a suggested owner
    write(path.join(old, 'api/new/one.rb'), '1\n');
    write(path.join(old, 'scripts/run.sh'), '1\n');
    g(['add', '-A'], old);
    g(['commit', '-qm', 'stray'], old);
    lines({ ...F.STD, api: { owns: ['api/*.rb', 'api/lib/**', 'api/.hidden/**', 'api/app.rb'] }, ops: { owns: [...F.STD.ops.owns, '.gitmodules', 'vendor/sub', 'api-link', 'docs/nowhere/**'] } });
    const r = run(old, ['components', 'check']);
    assert.equal(r.status, 1);
    assert.match(r.out, /unowned: api\/new\/ \(1\): api\/new\/one\.rb; suggested owner: api/);
    assert.match(r.out, /unowned: scripts\/ \(1\): scripts\/run\.sh/);
    assert.match(r.out, /empty: ops owns "docs\/nowhere\/\*\*", which matches nothing/);
    assert.doesNotMatch(r.out, /contested: api\/app\.rb/, 'two globs of one component are still one owner');
    assert.equal(run(old, ['components', 'check', '--count']).out, '3');
    const j = json(run(old, ['components', 'check', '--json']).out);
    assert.deepEqual(j.unowned.sort(), ['api/new/one.rb', 'scripts/run.sh']);
    // each kind of gap carries its own fix; a contest names both globs
    assert.match(r.out, /unowned: scripts\/ \(1\): scripts\/run\.sh.* -> extend a line \(settings components\) in a chore PR, or move the files into one/);
    lines({ ...F.STD, web: { owns: ['web/**', 'api/app.rb'] }, ops: { owns: [...F.STD.ops.owns, '.gitmodules', 'vendor/sub', 'api-link', 'scripts/**'] } });
    assert.match(run(old, ['components', 'check']).out, /contested: api\/app\.rb is owned by api \("api\/\*\*"\) and web \("api\/app\.rb"\) -> narrow one of those globs so one line owns it/);
    // a project line over docs/ coexists with the kit's docs/devteam/**: the kit is set aside first
    write(path.join(old, 'docs/guide.md'), '# guide\n');
    g(['add', '-A'], old); g(['commit', '-qm', 'docs'], old);
    lines({ ...F.STD, ops: { owns: [...F.STD.ops.owns, '.gitmodules', 'vendor/sub', 'api-link', 'scripts/**'] }, docs: { owns: ['docs/**'] } });
    ok(old, ['components', 'check']);
    // --ref reads that commit's tree and that commit's settings
    ok(old, ['components', 'check', '--ref', 'HEAD~5']);
  } finally { F.done(); }
});

// kit-315: index.html's style, markup and renderOoda sections are named regions (devteam-dev PR #189),
// so a ticket can claim index.html#<region>; read by the kit's own parts reader, as validate reads them.
// Only their shape is held here: each ticket that claims a region changes its lines, and adds regions
// of its own, without touching this file.
function partsFns() {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const a = src.indexOf('/* parts start */'), b = src.indexOf('/* parts end */');
  assert.ok(a >= 0 && b > a, 'devteam.mjs has a /* parts */ region');
  return vm.runInContext(`${src.slice(a, b)}\n;({ fileParts })`, vm.createContext({}));
}
const INDEX_REGIONS = [
  'css-base', 'css-shell', 'css-frame', 'css-settings', 'css-common', 'css-efficiency', 'css-progress',
  'css-board', 'css-loop', 'css-inbox', 'css-loop-tabs', 'css-goals-old', 'css-chrome', 'css-planners',
  'css-acts', 'css-peek', 'css-misc', 'css-review', 'css-library', 'css-viewer', 'css-viewer-bar',
  'css-threads', 'css-goals', 'css-overview', 'html-side', 'html-pagebar', 'html-overview', 'html-goals',
  'html-progress', 'html-board', 'html-library', 'html-loop', 'html-trust', 'html-efficiency', 'html-retros',
  'html-health', 'html-sensors', 'html-settings', 'html-review', 'html-drawer', 'html-viewer',
  'html-viewer-bar', 'html-tl', 'html-threads', 'ooda-learning', 'ooda-observe', 'ooda-orient', 'ooda-trust',
  'ooda-decide', 'ooda-act',
];
// kit-987: in the tree the page is the dashboard app (kit-package-apps), and index.html's regions moved with their
// views, so each is read where it is now. A css- region is one region of its view's stylesheet, at column 0 (in
// place of inside <style>). An ooda- region is one region of the Loop's ooda.ts, indented, in renderOoda after
// renderGoals(), in order. An html- region's markup is its view's index.tsx, which the shell mounts (in place of in
// the markup), found there by the region's first element, from its line to that element's closing tag at the same
// indent; html-side and html-pagebar keep their markers, as JSX comments, in the shell (kit-988). html-health held
// no markup at the base, so there is nothing of it to find.
const APP_SRC = path.join(kit, '..', '..', 'apps', 'dashboard', 'src');
const HTML_AT = {
  'html-overview': ['overview', 'overview'], 'html-goals': ['goals', 'goals'], 'html-progress': ['board', 'progress'], 'html-board': ['board', 'board'],
  'html-library': ['library', 'library'], 'html-loop': ['loop', 'loop'], 'html-trust': ['autonomy', 'trust'], 'html-efficiency': ['autonomy', 'efficiency'],
  'html-retros': ['settings', 'retros'], 'html-sensors': ['autonomy', 'monitoring'], 'html-settings': ['settings', 'settings'], 'html-review': ['review', 'review-view'],
  'html-drawer': ['peeks', 'drawer'], 'html-viewer': ['viewer', 'artifact-view'], 'html-viewer-bar': ['viewer', 'av-title'], 'html-tl': ['threads-panel', 'tl'],
  'html-threads': ['threads-panel', 'threads'],
};
const JSX_MARKED = ['html-side', 'html-pagebar'];
// the 1-based lines of the element whose opening tag holds id="<id>": to its closing tag at the opening line's
// indent, or that line alone when the tag closes itself there
function elementLines(lines, id) {
  const from = lines.findIndex((l) => l.includes(`id="${id}"`));
  if (from === -1) return null;
  const m = /^(\s*)<([A-Za-z][\w.]*)/.exec(lines[from]);
  if (!m) return null;
  if (/\/>\s*$/.test(lines[from]) || lines[from].includes(`</${m[2]}>`)) return { from: from + 1, to: from + 1 };
  const to = lines.findIndex((l, i) => i > from && l === `${m[1]}</${m[2]}>`);
  return to === -1 ? null : { from: from + 1, to: to + 1 };
}
test("index.html's regions (kit-315): each is one region, in its form and its place", () => {
  const { fileParts } = partsFns();
  const walk = (dir) => fs.readdirSync(path.join(APP_SRC, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name).split(path.sep).join('/')]));
  const files = walk('').filter((f) => /\.(?:css|tsx?)$/.test(f)).sort();
  const text = new Map(files.map((f) => [f, cliRead(fs.readFileSync, fs, path.join(APP_SRC, f), 'utf8')]));
  const parts = new Map(files.map((f) => [f, fileParts(text.get(f), path.basename(f))]));
  const R = new Map();
  for (const name of INDEX_REGIONS.filter((n) => n.startsWith('css-') || n.startsWith('ooda-'))) {
    const pl = files.flatMap((f) => (parts.get(f).places.get(name) ?? []).map((p) => ({ file: f, ...p })));
    assert.equal(pl.length, 1, `${name}: one region (${pl.map((p) => p.file).join(', ')})`);
    const { file, from, to } = pl[0], L = parts.get(file).lines;
    R.set(name, { file, from, to });
    const mark = name.startsWith('ooda-') ? (w) => `  /* ${name} ${w} */` : (w) => `/* ${name} ${w} */`;
    assert.equal(L[from - 1], mark('start'), `${name}: its start marker, in its form and column`);
    assert.equal(L[to - 1], mark('end'), `${name}: its end marker, in its form and column`);
    if (name.startsWith('css-')) assert.ok(file.endsWith('.css'), `${name}: in a stylesheet (${file})`);
    if (name.startsWith('ooda-')) assert.equal(file, 'views/loop/ooda.ts', `${name}: in the Loop's ooda.ts`);
  }
  // the html- regions: each first element in one file, its view's index.tsx, which the shell imports
  const SHELL = 'views/shell/index.tsx', shell = text.get(SHELL);
  assert.ok(shell, `the shell is ${SHELL}`);
  for (const name of INDEX_REGIONS.filter((n) => n.startsWith('html-') && n !== 'html-health')) {
    if (JSX_MARKED.includes(name)) {
      const L = parts.get(SHELL).lines;
      const from = L.findIndex((l) => l.trim() === `{/* ${name} start */}`) + 1, to = L.findIndex((l) => l.trim() === `{/* ${name} end */}`) + 1;
      assert.ok(from > 0 && to > from, `${name}: its markers, as JSX comments, in the shell`);
      assert.equal(L.filter((l) => l.includes(`${name} start`)).length, 1, `${name}: one region`);
      R.set(name, { file: SHELL, from, to });
      continue;
    }
    const [view, id] = HTML_AT[name] ?? [];
    assert.ok(view, `${name}: where it is now`);
    const holders = files.filter((f) => f.endsWith('.tsx') && !f.endsWith('.specimens.tsx') && text.get(f).includes(`id="${id}"`));
    assert.deepEqual(holders, [`views/${view}/index.tsx`], `${name}: its first element, id="${id}", in its view's markup`);
    assert.match(shell, new RegExp(`^import \\w+ from '\\.\\./${view}';$`, 'm'), `${name}: the shell mounts ${view}`);
    const el = elementLines(parts.get(holders[0]).lines, id);
    assert.ok(el, `${name}: id="${id}" opens an element that closes`);
    R.set(name, { file: holders[0], ...el });
  }
  // the viewer bars sit inside their viewers; no other two of these, in one file, overlap
  const inside = (x, y) => R.get(x).file === R.get(y).file && R.get(y).from < R.get(x).from && R.get(x).to < R.get(y).to;
  assert.ok(inside('css-viewer-bar', 'css-viewer') && inside('html-viewer-bar', 'html-viewer'), 'the viewer bars sit inside their viewers');
  const nested = new Set(['css-viewer-bar|css-viewer', 'html-viewer-bar|html-viewer']);
  const spans = INDEX_REGIONS.filter((n) => R.has(n));
  for (const x of spans) for (const y of spans) {
    if (x >= y || nested.has(`${x}|${y}`) || nested.has(`${y}|${x}`) || R.get(x).file !== R.get(y).file) continue;
    assert.ok(R.get(x).to < R.get(y).from || R.get(y).to < R.get(x).from, `${x} and ${y} don't overlap`);
  }
  assert.ok(R.get('html-side').to < R.get('html-pagebar').from, 'html-side comes before html-pagebar');
  const mainEnd = shell.indexOf('</main>');
  assert.ok(mainEnd > 0 && shell.indexOf('<Review />') > 0 && shell.indexOf('<Review />') < mainEnd, 'html-review (the review view) ends before </main>');
  // renderOoda's sub-regions, after renderGoals(), in order. kit-1007: index.html's renderOoda place ended at its first
  // column-0 </div>, the HTML region reader's limit; ooda.ts is read as TypeScript, so the place is the whole function
  const O = parts.get('views/loop/ooda.ts'), L = O.lines;
  const fn = L.findIndex((l) => /^export function renderOoda\(/.test(l)) + 1;
  assert.ok(fn > 0, 'ooda.ts declares renderOoda');
  const goals = L.findIndex((l, k) => k >= fn && l === '  renderGoals();') + 1;
  assert.ok(goals > 0, 'renderOoda calls renderGoals()');
  const ooda = ['learning', 'observe', 'orient', 'trust', 'decide', 'act'].map((n) => R.get(`ooda-${n}`));
  assert.ok(goals < ooda[0].from, 'the ooda regions follow renderGoals()');
  for (let i = 1; i < ooda.length; i++) assert.ok(ooda[i - 1].to < ooda[i].from, 'the ooda regions in order');
  const own = O.places.get('renderOoda');
  assert.equal(own?.length, 1, 'renderOoda: one place');
  const close = L.findIndex((l, k) => k >= fn && l === '}') + 1;
  assert.ok(close > fn, 'renderOoda closes at column 0');
  assert.ok(own[0].from === fn && own[0].to >= close && ooda.every((r) => own[0].from < r.from && r.to <= own[0].to), `renderOoda's place is the whole function, its sub-regions inside it (${own[0].from}-${own[0].to})`);
});

// kit-315: the measure test's pages, one top-level list per page ticket, spread into PAGES, so
// kit-92/93/96/97/99/171 each edit only their own; its fixtures come through one namespace import, so
// adding one leaves the import alone. What each list holds is its ticket's, so only this shape is held.
// (kit-1131: the lists are in test/lib/measure.mjs, which both halves of the page loop import)
test("dashboard-measure's per-ticket page lists (kit-315)", () => {
  const { fileParts } = partsFns();
  const src = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib', 'measure.mjs'), 'utf8');
  const P = fileParts(src, 'test/lib/measure.mjs');
  const LISTS = ['LIBRARY_PAGES', 'AUTONOMY_PAGES', 'LOOP_PAGES', 'THREAD_PAGES', 'TRUST_SUGG_PAGES', 'ATTACH_PAGES'];
  for (const name of LISTS) assert.ok(P.places.has(name), `${name} is a part of its own`);
  const pages = src.slice(src.indexOf('const PAGES = ['), src.indexOf('\n];', src.indexOf('const PAGES = [')));
  for (const name of LISTS) assert.match(pages, new RegExp(`\\.\\.\\.${name}\\b`), `PAGES spreads ${name}`);
  assert.ok(!src.includes("['library', 'trust', 'sensors', 'health', 'retros', 'loop']"), 'no shared frame row');
  assert.ok(src.includes("import * as lib from './kit.mjs';"), 'test/lib/kit.mjs comes in as a namespace');
  assert.doesNotMatch(src, /import\s*\{[^}]*\}\s*from\s*'\.\/kit\.mjs'/, 'and by no named import');
});
