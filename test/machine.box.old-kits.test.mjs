// machine.box: repos on kits from before the guards (kit-1668), and the pane an older kit noted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, until } from './lib/kit.mjs';
import { agent, box, conversation, machine, prompt, repo, REPO, shown, SID, tmp, tmuxSh } from './lib/machine-fixture.mjs';
import { lines, OLD, skipOld, claudeCalls, upList, listLine, homeSession, windowsIn } from './lib/kit-1211-machine-box.mjs';
import { cliRead } from './lib/cli-source.mjs';

// recover --machine as the box runs it: box-recover's flags, a box's own folder of repos and its list.
const boxCode = path.join(tmp, 'box-code');

const boxRecover = (args = [], env = {}) => machine(['recover', '--machine', '--in', boxCode, '--session', 'home', '--was-up', upList, ...args], { DEVTEAM_ROLE: 'operator', ...env });
// A kit before v0.102.0 would start its supervisor without the kit's guards: recover --machine asks it
// nothing and says what to do (kit-1668).
const NOT = /^NOT started \(its kit would start a supervisor without the kit's guards, its Bash guard and its Stop hook, as every kit before v0\.102\.0 does: update that repo's kit to the latest release \(README, Upgrading a project\), then recover --machine --force --only (\S+), box-recover --force --only \1 on a box\)$/;
const LEFT = /^left stopped \(not running before the restart; its kit has no guards: update it before --force\)$/;

test('a repo on a kit from before the guards is not started from the box\'s list: it says why and what to do, nothing runs, and it stays listed', { skip: !hasTmux || skipOld() }, async () => {
  homeSession();
  // before recover (v0.25 to v0.30), and with recover but no guards (v0.32)
  // v0.25.0 with a worktree file missing here, as before kit-1668: refused all the same
  const listed = [...OLD, 'v0.32.0'].map((tag) => repo(`old-${tag.replace(/\./g, '-')}`, { tag, dir: boxCode, settings: tag === 'v0.25.0' ? { worktree_files: ['config/master.key'] } : {} }));
  for (const r of listed) conversation(r);
  const unlisted = repo('old-unlisted', { tag: 'v0.25.0', dir: boxCode });
  repo('old-kit-only', { tag: 'v0.25.0', dir: boxCode, adopt: false });
  // an entry first listed 4 days ago says nothing any more, though the file is minutes old
  const stale = repo('old-stale', { tag: 'v0.25.0', dir: boxCode });
  fs.writeFileSync(upList, listed.map((r) => listLine(r)).join('') + listLine(stale, 4 * 86400));
  try {
    for (const args of [['--dry-run'], []]) {
      const r = boxRecover(args);
      assert.equal(r.status, 1, `${args}: ${r.stderr}`);
      const said = lines(r);
      for (const x of listed) {
        const n = path.basename(x);
        assert.match(said[n], NOT, `${args} ${n}`);
        assert.equal(NOT.exec(said[n])[1], n, 'its own name in the command');
      }
      assert.match(said['old-unlisted'], LEFT, `${args}: not up before, not forced`);
      assert.match(said['old-stale'], LEFT, `${args}: the stale entry says nothing`);
      assert.equal(said['old-kit-only'], undefined, 'the kit without settings is not adopted');
      assert.deepEqual(windowsIn('home'), ['operator'], `${args}: nothing opened`);
    }
    await new Promise((ok) => setTimeout(ok, 300));
    for (const r of [...listed, unlisted, stale]) assert.equal(claudeCalls(r).length, 0, `no agent ran for ${path.basename(r)}`);
    // the list keeps each one refused, for the next try once its kit is updated; the stale entry goes
    const kept = cliRead(fs.readFileSync, fs, upList, 'utf8');
    for (const r of listed) assert.ok(kept.includes(` ${fs.realpathSync(r)}\n`), `${path.basename(r)} kept: ${kept}`);
    assert.ok(!kept.includes(fs.realpathSync(stale)), kept);
    // --force: refused all the same, the list left alone
    const forced = boxRecover(['--force', '--only', 'old-unlisted']);
    assert.equal(forced.status, 1);
    assert.deepEqual(Object.keys(lines(forced)), ['old-unlisted']);
    assert.match(lines(forced)['old-unlisted'], NOT);
    assert.equal(cliRead(fs.readFileSync, fs, upList, 'utf8'), kept, '--force leaves the list alone');
    assert.equal(claudeCalls(unlisted).length, 0);
    const none = boxRecover(['--only', 'no-such']);
    assert.equal(none.status, 1);
    assert.match(none.stderr, /no adopted repo "no-such"/);
  } finally { tmuxSh(['kill-session', '-t', '=home']); fs.rmSync(upList, { force: true }); }
});

// A kit the guard accepts names the worktree files missing here, as the old kits' restore did before
// kit-1668 (moved here from v0.25.0, which is now refused): the dry run, the run, and the prompt that
// has the supervisor ask the owner for them.
test('a repo on a current kit comes back from the box\'s list naming the worktree files missing here, and its prompt asks the owner for them', { skip: !hasTmux || skipOld() }, async () => {
  homeSession();
  const r = repo('now-secrets', { dir: boxCode, settings: { worktree_files: ['config/master.key'] } });
  conversation(r);
  fs.writeFileSync(upList, listLine(r));
  try {
    const dry = boxRecover(['--dry-run', '--only', 'now-secrets']);
    assert.equal(dry.status, 0, dry.stderr + dry.stdout);
    assert.match(lines(dry)['now-secrets'], new RegExp(`^would resume session ${SID}`));
    assert.match(lines(dry)['now-secrets'], /\(missing here: config\/master\.key\)/);
    const did = boxRecover(['--only', 'now-secrets']);
    assert.equal(did.status, 0, did.stderr + did.stdout);
    assert.match(lines(did)['now-secrets'], new RegExp(`^resumed session ${SID}`));
    assert.match(lines(did)['now-secrets'], /asked to get: config\/master\.key/);
    await until(() => claudeCalls(r).length === 1, 'now-secrets\'s supervisor ran');
    assert.match(cliRead(fs.readFileSync, fs, path.join(r, 'docs/devteam/run/supervisor-prompt.txt'), 'utf8'), /missing: config\/master\.key.*Inbox.*--secrets.*file:<path>/s);
    assert.ok(windowsIn('home').includes('sup-now-secrets'), windowsIn('home').join(' '));
  } finally { tmuxSh(['kill-session', '-t', '=home']); fs.rmSync(upList, { force: true }); }
});

test("a repo on a kit from before recover: status and tell go by the pane its kit noted, bare as that kit writes it", { skip: !hasTmux || skipOld() }, async () => {
  const dir = path.join(tmp, 'box-code-noted');
  const r = repo('noted-old', { tag: 'v0.28.0', dir });
  const noted = path.join(r, 'docs/devteam/run/supervisor-pane');
  fs.mkdirSync(path.dirname(noted), { recursive: true });
  const status = () => machine(['machine', 'status', '--in', dir]);
  // a pane at its root running no agent: up only by the note
  const quiet = agent({ screens: ['x'], cwd: r, window: 'sup-noted-old', command: 'exec sleep 3600' });
  try {
    assert.match(status().stdout, /^noted-old sup=down /m, 'nothing noted, nothing agent-shaped');
    fs.writeFileSync(noted, quiet.pane);
    assert.match(status().stdout, /^noted-old sup=up /m, 'the pane its kit noted');
  } finally { quiet.kill(); }
  // two agents at its root, the one first in tmux's list not the noted one: tell types into the noted one
  const decoy = agent({ screens: [box(prompt)], cwd: r, window: 'a-decoy' });
  const sup = agent({ screens: [box(prompt)], cwd: r, window: 'sup-noted-old' });
  try {
    await shown(decoy.pane, 'status');
    await shown(sup.pane, 'status');
    fs.writeFileSync(noted, sup.pane);
    const x = machine(['machine', 'tell', '--in', dir, '--', 'noted-old', 'hello']);
    assert.equal(x.status, 0, x.stdout + x.stderr);
    assert.match(x.stdout, new RegExp(`^noted-old: told \\(pane ${sup.pane}\\)`, 'm'));
    await until(() => sup.keys().includes('\r'), 'the Enter');
    assert.equal(decoy.keys(), '', 'never the other agent');
    assert.match(status().stdout, new RegExp(`^noted-old sup=up .* pane=${sup.pane} `, 'm'));
  } finally { decoy.kill(); sup.kill(); }
});

test('after the first deploy, a supervisor only an older image\'s ages still named stays stopped', { skip: !hasTmux || skipOld() }, () => {
  const dir = path.join(tmp, 'box-code-fold');
  const kept = repo('fold-kept', { tag: 'v0.25.0', dir });
  const stopped = repo('fold-stopped', { tag: 'v0.25.0', dir });
  for (const r of [kept, stopped]) conversation(r);
  const fold = cliRead(fs.readFileSync, fs, path.join(REPO, 'cloud', 'Dockerfile'), 'utf8').split('\n').find((l) => l.startsWith('if [ -f "$up.boot.at" ]; then'));
  const up = upList.replace(/\.boot$/, '');
  fs.writeFileSync(upList, `${kept}\n`);
  fs.writeFileSync(`${upList}.at`, `${Math.floor(Date.now() / 1000) - 3600} ${kept}\n${Math.floor(Date.now() / 1000) - 7200} ${stopped}\n`);
  try {
    execFileSync('sh', ['-c', `up=${up}\n${fold}`]);
    const said = lines(machine(['recover', '--machine', '--in', dir, '--session', 'home', '--was-up', upList, '--dry-run'], { DEVTEAM_ROLE: 'operator' }));
    assert.match(said['fold-kept'], NOT, 'listed: up before, so refused, not left stopped');
    assert.match(said['fold-stopped'], /^left stopped \(not running before the restart/, 'the owner stopped it since: it stays stopped');
  } finally { fs.rmSync(upList, { force: true }); fs.rmSync(`${upList}.at`, { force: true }); }
});
