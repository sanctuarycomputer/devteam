// Sibling PRs: check-pr --repo, merge in that repo, gh per repo, gates, depends_on, pushes to main.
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
import { kit, sessionOf, line, write, review, json, multiFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';
// a commit the fixture put straight on a main is a push to main (IT-1 widens merged-without-merge to it): not what these cases are about
const notPushed = (x) => !/\(a push to main\)/.test(x.detail);

// metrics 3 minutes on: past the grace merged-without-merge gives a merge just made (kit-808)
const LATE = { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const now = Date.now; Date.now = () => now() + 180000;')}` };

test('check-pr --repo checks a sibling PR in that repo, from any checkout of it (--path)', () => {
  const F = multiFixture('check-pr-repo');
  const { old, g, runIn, ticket } = F;
  const bodyF = path.join(F.base, 'body.md');
  write(bodyF, '## One-way doors\n\nNone.\n');
  try {
    ticket('console-01-a');
    const w = path.join(old, '.worktrees', 'console-01-a');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-01-a', w, 'origin/trunk'], F.console);
    write(path.join(w, 'scripts/new.sh'), 'x\n');
    write(path.join(w, 'docs/devteam/project/log/console-01-a.jsonl'), '');
    g(['add', '-A'], w); g(['commit', '-qm', 'console-01-a: x'], w); g(['push', '-q', 'origin', 'ticket/console-01-a'], w);
    const sha = g(['rev-parse', 'HEAD'], w);
    F.lines({ ...F.STD, console: { link: 'console', owns: ['src/**', 'package.json', '.gitignore'] }, companion: { link: 'companion' } });
    // from another checkout of the sibling (a CI run's, say), with home's kit
    const ci = path.join(F.base, 'ci-console');
    g(['clone', '-q', F.consoleOrigin, ci], F.base);
    g(['fetch', '-q', 'origin', 'ticket/console-01-a'], ci);
    const r = runIn(ci, ['check-pr', '--repo', 'console', '--path', ci, '--head-ref', 'ticket/console-01-a', '--sha', sha, '--title', 'console-01-a: x', '--body-file', bodyF], {}, { DEVTEAM_HOME: old });
    assert.notEqual(r.status, 0, r.err);
    assert.match(r.out, /components \(console\): unowned: scripts\/ \(1\): scripts\/new\.sh/);
    assert.match(r.out, /docs\/devteam\/project\/log\/console-01-a\.jsonl: .*holds only tickets\//, 'no log in another repo');
    assert.match(r.out, /spec\.md missing at this head/, 'records are read from console at the head');
    assert.match(runIn(ci, ['check-pr', '--repo', 'nope', '--head-ref', 'ticket/x', '--sha', sha], {}, { DEVTEAM_HOME: old }).err, /no repo link "nope"/);
    // a ticket of one repo checked as another's, and a plan PR outside home: refused
    assert.match(runIn(old, ['check-pr', '--repo', 'companion', '--head-ref', 'ticket/console-01-a', '--sha', 'origin/main']).out, /ticket\/console-01-a is a ticket of console, not companion/);
    assert.match(runIn(ci, ['check-pr', '--repo', 'console', '--path', ci, '--head-ref', 'plan/x', '--sha', sha], {}, { DEVTEAM_HOME: old }).out, /plan and chore PRs are always home's/);
    // console's main moved since this checkout fetched (a push from another clone): check-pr
    // fetches it first, so the landing it judges is onto that main
    write(path.join(F.console, 'scripts/new.sh'), 'main has its own\n');
    g(['add', '-A'], F.console); g(['commit', '-qm', 'main moved'], F.console); g(['push', '-q', 'origin', 'trunk'], F.console);
    assert.match(runIn(ci, ['check-pr', '--repo', 'console', '--path', ci, '--head-ref', 'ticket/console-01-a', '--sha', sha], {}, { DEVTEAM_HOME: old }).out, /does not merge cleanly onto origin\/trunk/);
    // the fetch of the sibling's main fails: refused, never judged against a stale one
    fs.renameSync(F.consoleOrigin, `${F.consoleOrigin}-away`);
    try {
      assert.match(runIn(ci, ['check-pr', '--repo', 'console', '--path', ci, '--head-ref', 'ticket/console-01-a', '--sha', sha], {}, { DEVTEAM_HOME: old }).err, /could not fetch origin trunk in console: .*refusing to judge against a stale main/);
    } finally { fs.renameSync(`${F.consoleOrigin}-away`, F.consoleOrigin); }
  } finally { F.done(); }
});

test('merge runs a sibling ticket\'s gates in its repo and lands it on that repo\'s main; a repo with no gates is refused', () => {
  const F = multiFixture('sibling-merge');
  const { old, g, okIn, runIn, ticket, real } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  try {
    // home's own gates are path-filtered; companion has none, and inherits none. Console's gate
    // records where it ran: outside home's tree, so nothing of home's is found by walking up.
    const cwdFile = path.join(F.base, 'gate-cwd');
    const links0 = json(okIn(old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { gates: { web: { cmd: 'true', paths: ['web/**'] } }, links: { ...links0, console: { ...links0.console, gates: { test: `test -f src/main.js && pwd -P > '${cwdFile}'` } } } });
    const land = (id, repoDir, branch, files) => {
      ticket(id, { touches: Object.keys(files).map((f) => `${f.split('/')[0]}/**`) });
      const w = path.join(old, '.worktrees', id);
      g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, `origin/${branch}`], repoDir);
      const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
      write(path.join(tdir, 'spec.md'), '# spec\n');
      write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
      write(path.join(tdir, 'verification.md'), '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n');
      for (const [f, text] of Object.entries(files)) write(path.join(w, f), text);
      g(['add', '-A'], w); g(['commit', '-qm', `${id}: work`], w);
      write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', g(['rev-parse', 'HEAD'], w)));
      g(['add', '-A'], w); g(['commit', '-qm', 'review'], w); g(['push', '-q', 'origin', `ticket/${id}`], w);
      okIn(old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
      okIn(old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
      write(path.join(old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
      return g(['rev-parse', 'HEAD'], w);
    };
    const sha = land('console-01-a', F.console, 'trunk', { 'src/main.js': 'changed\n' });
    // a push to console's main from another clone since console's checkout fetched: merge fetches it first
    const other = path.join(F.base, 'console-other');
    g(['clone', '-q', F.consoleOrigin, other], F.base);
    write(path.join(other, 'package.json'), '{"moved":true}\n');
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'elsewhere'], other); g(['push', '-q', 'origin', 'trunk'], other);
    const moved = g(['rev-parse', 'HEAD'], other);
    assert.match(okIn(old, ['merge', 'console-01-a'], SUP), /merged ticket\/console-01-a at \w{12} in console/);
    const ran = cliRead(fs.readFileSync, fs, cwdFile, 'utf8').trim();
    assert.ok(!ran.startsWith(`${real(old)}${path.sep}`), `console's gate ran outside home's tree (${ran})`);
    assert.ok(ran.startsWith(real(os.tmpdir())), `in the OS temp folder (${ran})`);
    assert.ok(!fs.existsSync(path.dirname(ran)), 'and its holder is gone after the merge');
    g(['fetch', '-q', 'origin'], F.console);
    assert.equal(g(['rev-parse', 'origin/trunk^2'], F.console), sha, "console's main merged the verified head");
    assert.equal(g(['rev-parse', 'origin/trunk^1'], F.console), moved, 'onto the main its origin has now');
    const gate = json(okIn(old, ['log', '--type', 'gate', '--json'])).find((x) => x.sha === sha);
    assert.deepEqual([gate.gate, gate.ok, gate.repo], ['test', true, 'console'], "console's gate, in home's log, naming its repo");
    assert.ok(!json(okIn(old, ['log', '--type', 'gate', '--json'])).some((x) => x.gate === 'web'), "home's gates never run for console");
    const act = json(okIn(old, ['log', '--type', 'act', '--json'])).find((a) => a.class === 'merge-word' && a.refs.includes('console-01-a'));
    assert.equal(act.repo, 'console');
    assert.match(okIn(old, ['status']), /merged +console-01-a/, "status reads console's main");
    // a repo with no gates of its own is refused, never given home's
    land('companion-02-b', F.companion, 'main', { 'app/index.js': 'changed\n' });
    const r = runIn(old, ['merge', 'companion-02-b', '--dry-run'], SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.out, /no gates in companion's settings \(links\.companion\.gates\); pass --no-gates/);
    // at merge too: a console-ui ticket that edits console-build's file is refused, by home's lines
    F.lines({ ...F.STD, 'console-ui': { link: 'console', owns: ['src/**'] }, 'console-build': { link: 'console', owns: ['package.json', '.gitignore'] }, companion: { link: 'companion' } }, { gates: { web: { cmd: 'true', paths: ['web/**'] } } });
    ticket('console-ui-03-c', { component: 'console-ui', touches: ['src/**', 'package.json'] });
    const uw = path.join(old, '.worktrees', 'console-ui-03-c');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-ui-03-c', uw, 'origin/trunk'], F.console);
    write(path.join(uw, 'package.json'), '{"name":"edited by the ui"}\n');
    g(['commit', '-qam', 'console-ui-03-c: x'], uw); g(['push', '-q', 'origin', 'ticket/console-ui-03-c'], uw);
    write(path.join(old, 'docs/devteam/run/pr/ticket/console-ui-03-c.md'), '# console-ui-03-c: x\n\n## One-way doors\n\nNone.\n');
    assert.match(runIn(old, ['merge', 'console-ui-03-c', '--dry-run'], SUP).out, /changes files outside the line of console-ui: package\.json/, 'merge refuses it too');
    // the fetch of a sibling's main fails: refused, never judged against a stale one
    fs.renameSync(F.consoleOrigin, `${F.consoleOrigin}-away`);
    try {
      assert.match(runIn(old, ['merge', 'console-ui-03-c', '--dry-run'], SUP).err, /could not fetch origin trunk in console/);
    } finally { fs.renameSync(`${F.consoleOrigin}-away`, F.consoleOrigin); }
  } finally { F.done(); }
});

test('every gh call goes through its repo\'s gh', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  // every call, whatever its arguments are; one that isn't a repo's says why, with // gh-direct:
  const direct = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /sh\('gh',/.test(l) && !/sh\('gh', (\[\.\.\.args|args, opts\))/.test(l) && !/\/\/ gh-direct: \S/.test(l));
  assert.deepEqual(direct.map(([n]) => n), [], `gh called outside repo.gh at lines ${direct.map(([n]) => n).join(', ')}`);
});

test('views never use the object routers', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8').split('\n');
  const VIEWS = ['deriveStatus', 'collectMetrics', 'collectProgress', 'notSchedulable', 'cmdReady', 'cmdStatus', 'sessionOf', 'liveSessionsNow', 'restartCommands', 'holdView', 'holdFindings', 'sessionSettled', 'timelineView', 'dashboardData', 'fleetStatus', 'moveChecklist', 'cmdLinks', 'cmdPrompt'];
  const body = (name) => {
    const at = src.findIndex((l) => new RegExp(`^(async )?function ${name}\\(`).test(l) || l.startsWith(`const ${name} = `));
    assert.ok(at >= 0, `${name} is defined`);
    if (src[at].startsWith('const ')) return [[at + 1, src[at]]];
    const end = src.findIndex((l, i) => i > at && l === '}');
    return src.slice(at, end + 1).map((l, i) => [at + 1 + i, l]);
  };
  const bad = VIEWS.flatMap((v) => body(v).filter(([, l]) => /\brepoOfTicket(Id)?\(/.test(l)).map(([n]) => `${v}:${n}`));
  assert.deepEqual(bad, [], 'a view calls an object router; use repoOfTicketLink, factsRepo or repoReadable');
});

test('gate --all and gate <name> in a sibling worktree run that repo\'s gates and log them as that repo\'s', () => {
  const F = multiFixture('gate-sibling');
  const { old, g, okIn, runIn, ticket } = F;
  const W = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'console-01-a' };
  try {
    const seen = path.join(F.base, 'console-gate-main');
    const links = json(okIn(old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { gates: { homegate: 'test -f api/app.rb' }, links: { ...links, console: { ...links.console, gates: { consolegate: `test -f src/main.js && printf %s "$DEVTEAM_MAIN" > '${seen}'` } } } });
    ticket('console-01-a');
    const w = path.join(old, '.worktrees', 'console-01-a');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-01-a', w, 'origin/trunk'], F.console);
    const head = g(['rev-parse', 'HEAD'], w);
    const r = runIn(w, ['gate', '--all'], W);
    assert.equal(r.status, 0, r.err || r.out);
    assert.match(r.out, /^pass {2}consolegate /m, "console's gate ran");
    assert.doesNotMatch(r.out, /homegate/, "home's gates are never a sibling's");
    assert.equal(F.real(cliRead(fs.readFileSync, fs, seen, 'utf8')), F.real(F.console), "DEVTEAM_MAIN is console's root");
    okIn(w, ['gate', 'unit', '--', 'true'], W);
    const gates = json(okIn(old, ['log', '--type', 'gate', '--json']));
    assert.deepEqual(gates.map((x) => [x.gate, x.repo, x.sha]), [['consolegate', 'console', head], ['unit', 'console', head]], 'each gate line names console');
    // home's gate --all is as it was: home's gates, no repo on the line
    okIn(old, ['gate', '--all'], W);
    assert.deepEqual(json(okIn(old, ['log', '--type', 'gate', '--json'])).filter((x) => x.gate === 'homegate').map((x) => x.repo), [undefined]);
  } finally { F.done(); }
});

test('a ticket merges only after its depends_on, in any repo; unreadable fails closed; a merge out of order is a finding', () => {
  const F = multiFixture('deps-order');
  const { old, g, okIn, runIn, ticket } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  try {
    ticket('companion-01-p', { touches: ['app/**'] });
    ticket('console-02-e', { depends_on: ['companion-01-p'] });
    const w = path.join(old, '.worktrees', 'console-02-e');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-02-e', w, 'origin/trunk'], F.console);
    const tdir = path.join(w, 'docs/devteam/project/tickets/console-02-e');
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(tdir, 'verification.md'), '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n');
    write(path.join(w, 'src/main.js'), 'uses companion\n');
    g(['add', '-A'], w); g(['commit', '-qm', 'console-02-e: work'], w);
    write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', g(['rev-parse', 'HEAD'], w)));
    g(['add', '-A'], w); g(['commit', '-qm', 'review'], w); g(['push', '-q', 'origin', 'ticket/console-02-e'], w);
    const head = g(['rev-parse', 'HEAD'], w);
    okIn(old, ['act', '--class', 'approve-spec', '--refs', 'console-02-e', '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    okIn(old, ['act', '--class', 'approve-plan', '--refs', 'console-02-e', '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    write(path.join(old, 'docs/devteam/run/pr/ticket/console-02-e.md'), '# console-02-e: work\n\n## One-way doors\n\nNone.\n');
    assert.match(okIn(old, ['ready']), /companion-01-p/);
    const trunk = g(['rev-parse', 'origin/trunk'], F.console);
    // merge (dry run or not) and check-pr refuse it while companion-01-p is unmerged
    for (const args of [['merge', 'console-02-e', '--dry-run'], ['merge', 'console-02-e']]) {
      const r = runIn(old, args, SUP);
      assert.notEqual(r.status, 0, args.join(' '));
      assert.match(r.out, /depends on companion-01-p, which is not merged in companion yet: merge it first/);
    }
    assert.match(runIn(old, ['check-pr', '--repo', 'console', '--head-ref', 'ticket/console-02-e', '--sha', head], SUP).out, /depends on companion-01-p, which is not merged in companion yet/);
    assert.equal(g(['rev-parse', 'origin/trunk'], F.console), trunk, 'nothing landed');
    assert.doesNotMatch(okIn(old, ['status']), /merged +console-02-e/);
    // no companion checkout here: it can't be confirmed, so it is refused
    write(path.join(old, 'docs/devteam/run/links.local.json'), JSON.stringify({ companion: { path: path.join(F.base, 'not-cloned') } }));
    assert.match(runIn(old, ['merge', 'console-02-e', '--dry-run'], SUP).out, /cannot confirm companion-01-p is merged: its checkout \S*not-cloned is missing/);
    fs.rmSync(path.join(old, 'docs/devteam/run/links.local.json'));
    // console-02-e lands on console's trunk by hand (the forge's UI): a finding names it. First, the
    // same merge dated before the upgrade (before the kit that knows the finding reached home's main)
    // raises nothing: merge didn't refuse it then.
    g(['checkout', '-q', 'trunk'], F.console);
    execFileSync('git', ['merge', '-q', '--no-ff', '-m', 'Merge ticket/console-02-e', 'ticket/console-02-e'], { cwd: F.console, env: { ...process.env, GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z', GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z' } });
    g(['push', '-q', 'origin', 'trunk'], F.console);
    assert.match(okIn(old, ['status']), /merged +console-02-e/, 'it reads merged');
    assert.ok(!json(okIn(old, ['metrics', '--json'])).findings.some((x) => x.kind === 'merged-out-of-order'), 'an out-of-order merge from before the upgrade is no finding');
    g(['reset', '-q', '--hard', 'HEAD^'], F.console);
    g(['merge', '-q', '--no-ff', '-m', 'Merge ticket/console-02-e', 'ticket/console-02-e'], F.console);
    g(['push', '-q', '-f', 'origin', 'trunk'], F.console);
    const m = json(okIn(old, ['metrics', '--json']));
    const f = m.findings.find((x) => x.kind === 'merged-out-of-order');
    assert.ok(f, `a merged-out-of-order finding: ${JSON.stringify(m.findings.map((x) => x.kind))}`);
    assert.equal(f.subject, 'console-02-e');
    assert.match(f.detail, /console-02-e reached console's main before companion-01-p/);
    okIn(old, ['observe-metrics'], SUP);
    const o = json(okIn(old, ['log', '--type', 'observation', '--json'])).find((x) => x.kind === 'merged-out-of-order');
    assert.equal(o.severity, 3);
  } finally { F.done(); }
});

test('a worker session denies pushes to its own repo\'s main; a merge with no merge act on any main is merged-without-merge', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const fn = /\nfunction deniedFor\(rules, mb\) \{[\s\S]*?\n\}\n/.exec(src);
  assert.ok(fn, 'deniedFor is defined');
  const deniedFor = new Function(`${fn[0]}; return deniedFor;`)();
  const defaults = ['gh pr merge*', 'gh api*', 'git push*main*', 'git push*--force*', 'git push*-f *', 'git push*+*'];
  assert.deepEqual(deniedFor(defaults, 'main'), defaults, "home on main: the owner's rules as written");
  assert.ok(deniedFor(defaults, 'trunk').includes('git push*trunk*'), 'a sibling on trunk: its main is denied too');
  assert.ok(deniedFor(defaults, 'trunk').includes('git push*main*'));
  assert.match(src, /policy = path\.join\(runDir, 'agent', `\$\{name\}-claude\.json`\)/, 'one policy file per session');
  assert.match(src, /deny: deniedFor\(s\.worker_denied_commands, mb\)/, "built from the session's repo's main branch");
  const F = multiFixture('no-merge-act');
  const { old, g, okIn, ticket } = F;
  try {
    ticket('console-01-a');
    // a worker pushes its ticket straight to console's trunk: it reads merged, with no merge act
    const w = path.join(F.base, 'console-push');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-01-a', w, 'origin/trunk'], F.console);
    write(path.join(w, 'src/main.js'), 'pushed\n');
    g(['commit', '-qam', 'console-01-a: work'], w);
    g(['push', '-q', 'origin', 'HEAD:trunk'], w);
    // a merge on companion's main from the forge's button, no ticket
    g(['checkout', '-q', '-b', 'side'], F.companion);
    write(path.join(F.companion, 'app/x.js'), 'x\n');
    g(['add', '-A'], F.companion); g(['commit', '-qm', 'side'], F.companion);
    g(['checkout', '-q', 'main'], F.companion);
    g(['merge', '-q', '--no-ff', '-m', 'Merge pull request #1', 'side'], F.companion);
    g(['push', '-q', 'origin', 'main'], F.companion);
    okIn(old, ['observe-metrics'], { DEVTEAM_ROLE: 'supervisor' }, LATE);
    const fs1 = json(okIn(old, ['metrics', '--json'], {}, LATE)).findings.filter((x) => x.kind === 'merged-without-merge' && notPushed(x));
    const t = fs1.find((x) => x.subject === 'console-01-a');
    assert.ok(t, `a finding for the pushed ticket: ${JSON.stringify(fs1)}`);
    assert.match(t.detail, /console-01-a reached console's main at \w{12} with no merge act/);
    const m = fs1.find((x) => x.subject.startsWith('companion:'));
    assert.ok(m, 'a finding for the merge on companion\'s main');
    assert.match(m.detail, /companion's main has merge \w{12} .* that no merge act made/);
    assert.equal(fs1.length, 2, 'nothing for home, where nothing was merged');
  } finally { F.done(); }
});

test('merged-without-merge: a merge whose head a merge act names raises nothing, a forge merge does, and an ack of a merge commit does not lapse', () => {
  const F = multiFixture('merge-act-heads');
  const { old, g, okIn, ticket } = F;
  const logDir = path.join(old, 'docs/devteam/run/log');
  const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  // a line as the kit would have written it agoMs ago: the supervisor's, or a worker's (its own file)
  const hand = (o, agoMs, by = 'supervisor') => {
    const d = new Date(Date.now() - agoMs);
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, by === 'supervisor' ? `supervisor-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...o, id: `${o.type[0]}-${stamp(d)}-${by}`, at: d.toISOString(), by }));
  };
  // a --no-ff merge of a one-commit branch onto main, pushed: what merge, the forge's button or a
  // hand merge leaves on main. Returns [the merge commit, the branch head it merged].
  const mergeOn = (cwd, main, branch, file) => {
    g(['checkout', '-q', '-b', branch], cwd);
    write(path.join(cwd, file), `${branch}\n`);
    g(['add', '-A'], cwd); g(['commit', '-qm', branch], cwd);
    const head = g(['rev-parse', 'HEAD'], cwd);
    g(['checkout', '-q', main], cwd);
    g(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], cwd);
    g(['push', '-q', 'origin', main], cwd);
    return [g(['rev-parse', 'HEAD'], cwd), head];
  };
  const H = 3600000;
  try {
    // home: a records-in-home merge (its own act), a records merge named only in its code's act
    // ("records at <sha> in home"), and a plan merged by merge --plan
    const [, rec1] = mergeOn(old, 'main', 'ticket/console-05-r', 'docs/devteam/project/tickets/console-05-r/spec.md');
    hand({ type: 'act', class: 'merge-word', what: `merged home's ticket/console-05-r at ${rec1}: the records of console-05-r, ahead of its code in console`, refs: [], reversible: false }, 1000);
    const [, rec2] = mergeOn(old, 'main', 'ticket/console-06-s', 'docs/devteam/project/tickets/console-06-s/spec.md');
    hand({ type: 'act', class: 'merge-word', what: `merged ticket/console-06-s at ${'c'.repeat(40)}; records at ${rec2} in home`, refs: [], reversible: false, repo: 'console' }, 900);
    const [, planHead] = mergeOn(old, 'main', 'plan/feat-x', 'docs/devteam/project/designs/feat-x.md');
    hand({ type: 'act', class: 'approve-feature-plan', what: `merged plan/feat-x at ${planHead}`, refs: ['feat-x'], reversible: false }, 800);
    // companion: two merges from the forge's button, no act
    const [button] = mergeOn(F.companion, 'main', 'side', 'app/x.js');
    const [button2] = mergeOn(F.companion, 'main', 'side2', 'app/y.js');
    // console: a ticket pushed straight to trunk, no act (a ticket subject, not a merge commit)
    ticket('console-01-a');
    const w = path.join(F.base, 'console-push');
    g(['worktree', 'add', '-q', '-b', 'ticket/console-01-a', w, 'origin/trunk'], F.console);
    write(path.join(w, 'src/main.js'), 'pushed\n');
    g(['commit', '-qam', 'console-01-a: work'], w);
    g(['push', '-q', 'origin', 'HEAD:trunk'], w);
    const mwm = () => { const m = json(okIn(old, ['metrics', '--json'], {}, LATE)); return { raised: m.findings.filter((x) => x.kind === 'merged-without-merge' && notPushed(x)), acked: m.acknowledged.filter((x) => x.kind === 'merged-without-merge') }; };
    let { raised } = mwm();
    const subj = (x) => x.subject;
    assert.ok(!raised.some((x) => x.detail.includes(rec1.slice(0, 12))), `A: a records-in-home merge its act names raises nothing: ${JSON.stringify(raised.map(subj))}`);
    assert.ok(!raised.some((x) => x.detail.includes(rec2.slice(0, 12))), `B: a records merge named as "records at" in its code's act raises nothing: ${JSON.stringify(raised.map(subj))}`);
    assert.ok(!raised.some((x) => x.detail.includes(planHead.slice(0, 12))), `C: a plan merged by merge --plan raises nothing: ${JSON.stringify(raised.map(subj))}`);
    const btn = `companion:${button.slice(0, 12)}`;
    const btn2 = `companion:${button2.slice(0, 12)}`;
    assert.deepEqual(raised.map(subj).sort(), [btn, btn2, 'console-01-a'].sort(), 'D: the forge-button merges and the pushed ticket still raise, and nothing else');
    // both set aside two days ago, beyond finding_ack_hours (24); a second apart, so their ids differ
    for (const [i, s] of [btn, 'console-01-a'].entries()) hand({ type: 'observation', source: 'ack', kind: 'finding-ack', subject: `merged-without-merge ${s}`, detail: 'looked at', source_ref: `metrics:merged-without-merge:${s}` }, 48 * H + i * 1000);
    // a worker's own finding-ack of the second (as observe writes it), as old: it keeps the window
    hand({ type: 'observation', source: 'ack', kind: 'finding-ack', subject: `merged-without-merge ${btn2}`, detail: 'nothing to see', source_ref: `metrics:merged-without-merge:${btn2}` }, 48 * H + 2000, 'console-01-a');
    let acked;
    ({ raised, acked } = mwm());
    assert.ok(!raised.some((x) => x.subject === btn), `E: an acked merge commit does not come back when finding_ack_hours pass: ${JSON.stringify(raised.map(subj))}`);
    const a = acked.find((x) => x.subject === btn);
    assert.ok(a, 'E: it stays among the acknowledged');
    assert.equal(a.ack.until, null, 'E: with no end');
    assert.ok(raised.some((x) => x.subject === 'console-01-a'), `F: a ticket subject's ack still lapses: ${JSON.stringify(raised.map(subj))}`);
    assert.ok(raised.some((x) => x.subject === btn2), `J: a worker's finding-ack of a merge commit lapses, so the merge raises again: ${JSON.stringify(raised.map(subj))}`);
    // ack says how long: for good for a merge commit, the window for anything else
    const SUP = { DEVTEAM_ROLE: 'supervisor' };
    assert.match(okIn(old, ['ack', 'merged-without-merge', btn2, '--reason', 'checked'], SUP, LATE), /set aside for good: a merge commit can't change/, 'K: ack says a merge commit is set aside for good');
    assert.match(okIn(old, ['ack', 'merged-without-merge', 'console-01-a', '--reason', 'checked'], SUP, LATE), /set aside for 24h/, 'K: and the window for a ticket');
    // a third forge merge, set aside two days ago by the supervisor with observe (source supervisor,
    // not ack): only ack's own line lasts, so this one lapses
    const [button3] = mergeOn(F.companion, 'main', 'side3', 'app/z.js');
    const btn3 = `companion:${button3.slice(0, 12)}`;
    hand({ type: 'observation', source: 'supervisor', kind: 'finding-ack', subject: `merged-without-merge ${btn3}`, detail: 'looked at', source_ref: `metrics:merged-without-merge:${btn3}` }, 48 * H + 3000);
    ({ raised } = mwm());
    assert.ok(raised.some((x) => x.subject === btn3), `L: a supervisor's finding-ack of a merge commit with a source other than ack lapses, so the merge raises again: ${JSON.stringify(raised.map(subj))}`);
    // a fourth, set aside two days ago by the supervisor with another source (observe --source
    // observe): a second source other than ack, so a rule that only turned away source supervisor
    // would let this one last
    const [button4] = mergeOn(F.companion, 'main', 'side4', 'app/w.js');
    const btn4 = `companion:${button4.slice(0, 12)}`;
    hand({ type: 'observation', source: 'observe', kind: 'finding-ack', subject: `merged-without-merge ${btn4}`, detail: 'looked at', source_ref: `metrics:merged-without-merge:${btn4}` }, 48 * H + 4000);
    ({ raised } = mwm());
    assert.ok(raised.some((x) => x.subject === btn4), `L2: a supervisor's finding-ack of a merge commit with source observe lapses too, so the merge raises again: ${JSON.stringify(raised.map(subj))}`);
    // ack --owner from a worker's or planner's session is refused, whatever DEVTEAM_ROLE says
    for (const env of [{ DEVTEAM_TICKET: 'console-01-a' }, { DEVTEAM_FEATURE: 'feat-x' }, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_TICKET: 'console-01-a' }]) {
      const r = F.runIn(old, ['ack', 'merged-without-merge', btn3, '--reason', 'mine now', '--owner'], env, LATE);
      assert.notEqual(r.status, 0, `M: ack --owner with ${JSON.stringify(env)} is refused: ${r.out}`);
      ({ raised } = mwm());
      assert.ok(raised.some((x) => x.subject === btn3), `M: nothing was set aside, with ${JSON.stringify(env)}`);
      const named = env.DEVTEAM_TICKET ? `DEVTEAM_TICKET=${env.DEVTEAM_TICKET}` : `DEVTEAM_FEATURE=${env.DEVTEAM_FEATURE}`;
      assert.ok(r.err.includes(`ack --owner is the owner's: it doesn't run in a worker's or planner's session (${named})`), `M: and says why, naming ${named}: ${r.err}`);
    }
    // the session refusal comes before the finding lookup: a finding that doesn't exist gets it too
    assert.match(F.runIn(old, ['ack', 'merged-without-merge', 'companion:000000000000', '--reason', 'x', '--owner'], { DEVTEAM_TICKET: 'console-01-a' }, LATE).err, /ack --owner is the owner's/, 'M5: the session refusal comes before the finding lookup');
    // ack --owner from a session that blanked DEVTEAM_TICKET, or from a session's worktree with every
    // variable cleared, is refused by ownerWriter after the finding lookup, and sets nothing aside
    const loose = path.join(old, '.worktrees', 'loose');
    g(['worktree', 'add', '-q', '--detach', loose], old);
    for (const [cwd, env, named] of [[old, { DEVTEAM_TICKET: '' }, /\(DEVTEAM_TICKET=""\)/], [loose, {}, /is under a \.worktrees folder/]]) {
      const where = `${JSON.stringify(env)} at ${path.relative(F.base, cwd)}`;
      const r = F.runIn(cwd, ['ack', 'merged-without-merge', btn3, '--reason', 'mine now', '--owner'], env, LATE);
      assert.match(r.err, /owner commands don't run in a worker's or planner's session/, `P: ack --owner with ${where} is refused: ${r.err || r.out}`);
      assert.match(r.err, named, `P: and says why, with ${where}`);
      assert.notEqual(r.status, 0, `P: exits non-zero, with ${where}`);
      ({ raised } = mwm());
      assert.ok(raised.some((x) => x.subject === btn3), `P: nothing was set aside, with ${where}`);
    }
    // the owner's own ack --owner still sets it aside, for good
    assert.match(okIn(old, ['ack', 'merged-without-merge', btn3, '--reason', 'mine', '--owner'], {}, LATE), /set aside for good/, "N: the owner's ack --owner still works");
    ({ raised, acked } = mwm());
    assert.equal(acked.find((x) => x.subject === btn3)?.ack.until, null, "N: the owner's ack of a merge commit has no end");
  } finally { F.done(); }
});

test('merged-without-merge: nothing in the 2 minutes after a merge, while its act is being logged; then, or dated in the future, it raises', () => {
  const F = multiFixture('merge-act-grace');
  const { old, g, okIn, ticket } = F;
  const preload = (js) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(js)}` });
  // a clock that reads ms at each kit command's start, and runs on from there
  const at = (ms) => preload(`const now = Date.now; const off = ${ms} - now(); Date.now = () => now() + off;`);
  const raisedWith = (clock) => json(okIn(old, ['metrics', '--json'], {}, clock)).findings.filter((x) => x.kind === 'merged-without-merge' && notPushed(x)).map((x) => x.subject).sort();
  const raisedAt = (ms) => raisedWith(at(ms));
  // git run with its commits dated ms
  const dated = (ms, f) => {
    const was = process.env.GIT_COMMITTER_DATE;
    process.env.GIT_COMMITTER_DATE = `${Math.floor(ms / 1000)} +0000`;
    try { return f(); } finally { if (was === undefined) delete process.env.GIT_COMMITTER_DATE; else process.env.GIT_COMMITTER_DATE = was; }
  };
  // a merge commit dated ms on a main, no act: its finding's subject
  const merge = (name, cwd, branch, ms) => dated(ms, () => {
    g(['checkout', '-q', '-b', branch], cwd);
    write(path.join(cwd, `${branch}.txt`), `${branch}\n`);
    g(['add', '-A'], cwd); g(['commit', '-qm', branch], cwd);
    g(['checkout', '-q', 'main'], cwd);
    g(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], cwd);
    g(['push', '-q', 'origin', 'main'], cwd);
    return `${name}:${g(['rev-parse', 'HEAD'], cwd).slice(0, 12)}`;
  });
  // a ticket pushed straight to console's trunk, dated ms
  const push = (id, ms) => dated(ms, () => {
    ticket(id);
    const w = path.join(F.base, `push-${id}`);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
    write(path.join(w, `src/${id}.js`), 'pushed\n');
    g(['add', '-A'], w); g(['commit', '-qm', `${id}: work`], w);
    g(['push', '-q', 'origin', 'HEAD:trunk'], w);
    g(['fetch', '-q', 'origin'], F.console);
    return id;
  });
  try {
    const T = Math.floor(Date.now() / 1000) * 1000;
    const inHome = merge('home', old, 'side', T);
    const inLink = merge('companion', F.companion, 'side', T);
    const tick = push('console-01-a', T);
    const all = [inHome, inLink, tick].sort();
    assert.deepEqual(raisedAt(T + 1000), [], 'a second after: nothing');
    assert.deepEqual(raisedAt(T + 100000), [], '100 seconds after: still nothing');
    // metrics' first look at the clock (its now) is a second before the merges, every later one a second after
    assert.deepEqual(raisedWith(preload(`let n = 0; Date.now = () => (n++ ? ${T + 1000} : ${T - 1000});`)), [], 'landed while metrics ran: nothing');
    assert.deepEqual(raisedAt(T + 120000), all, '2 minutes after, with no act: the merge in home, the one in a linked repo and the ticket');
    // dated an hour ahead: raised at once
    const ahead = [merge('home', old, 'ahead', T + 3600000), merge('companion', F.companion, 'ahead', T + 3600000), push('console-02-b', T + 3600000)].sort();
    assert.deepEqual(raisedAt(T + 1000), ahead, 'a merge dated in the future is raised at once');
    assert.deepEqual(raisedAt(T + 120000), [...all, ...ahead].sort(), 'and stays, beside the others');
  } finally { F.done(); }
});
