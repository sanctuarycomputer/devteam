// A supervisor command that already has --settings is refused, naming the setting, never started
// without the kit's policy: Claude Code reads only the last --settings (kit-1929). recover, the restart
// after a usage limit and the printed by-hand line; a command without one starts as kit-1668 left it.
// Run: node --test test/supervisor-settings-keeps-policy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json, until, write } from './lib/kit.mjs';
import { CLAUDE_RESUME, findings, fixture, MENU, OFF, rateLimit, SID, SKIP, STUB_SHELL, SUP, supervisorPane } from './lib/recovery-fixture.mjs';

const SECRET = 'owner-settings-secret';
const INLINE = `claude --continue --settings '{"env":{"TOKEN":"${SECRET}"}}'`;
// recover in place (--here): the stand-in claude is the one on PATH, and no tmux is needed
const HERE = { DEVTEAM_ROLE: '', DEVTEAM_CSWAP: 'off', DEVTEAM_MACHINE_EPOCH: 'boot2', SHELL: '/bin/sh', PATH: `${path.dirname(STUB_SHELL)}${path.delimiter}${process.env.PATH}` };
const working = (F) => F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: 'working' }] } }]);
const inRun = (F, f) => path.join(fs.realpathSync(F.root), 'docs/devteam/run', f);
const policyOf = (F) => inRun(F, 'agent/supervisor-claude.json');
// the stand-in claude sleeps for an hour: this one returns, so recover --here does
const quickClaude = (F) => { const dir = path.join(F.base, 'quick'); write(path.join(dir, 'claude'), '#!/bin/sh\nprintf \'%s|%s\\n\' "$DEVTEAM_ROLE" "$*" >> .claude-calls\n'); fs.chmodSync(path.join(dir, 'claude'), 0o755); return { ...HERE, PATH: `${dir}${path.delimiter}${process.env.PATH}` }; };
const setAgent = (F, cmd) => {
  const sf = path.join(F.root, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"project":', () => `"agent_command": ${JSON.stringify(cmd)},\n  "project":`));
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'agent'], { cwd: F.root });
};
function assertRefusal(text, setting) {
  assert.ok(text.includes(`${setting} in project/settings.md already has --settings`), `it names ${setting}: ${text}`);
  assert.match(text, /drop it on origin's main branch, where a start reads it, and put what it sets in \.claude\/settings\.local\.json/, 'it says how to fix it');
  assert.ok(!text.includes(SECRET), `it never prints what --settings holds: ${text}`);
}
function assertNothingStarted(F) {
  assert.deepEqual(F.claudeCalls(), [], 'nothing started');
  assert.ok(!fs.existsSync(inRun(F, 'supervisor-up.json')), 'no start claimed');
  assert.ok(!fs.existsSync(policyOf(F)), 'no policy written');
}

for (const [how, cmd] of [['a file', 'claude --continue --settings mine.json'], ['--settings=', 'claude --continue --settings=mine.json'], ['inline JSON', INLINE], ['quoted', 'claude --continue "--settings=mine.json"'], ['nothing after it', 'claude --continue --settings']]) {
  test(`recover: a resume_command with --settings is refused (${how})`, () => {
    const F = fixture('refres', { resume: cmd });
    try {
      working(F);
      fs.writeFileSync(path.join(F.root, 'mine.json'), JSON.stringify({ env: { TOKEN: SECRET } }));
      for (const args of [[], ['--dry-run']]) {
        const r = F.run(['recover', '--force', '--here', ...args], quickClaude(F));
        assert.match(r.stdout, /^NOT started \(/, `${args}: ${r.stdout}${r.stderr}`);
        assert.equal(r.status, 1);
        assertRefusal(r.stdout + r.stderr, 'resume_command');
        assertNothingStarted(F);
      }
    } finally { F.done(); }
  });
}

test('recover --fresh: an agent_command with --settings is refused by its own name', () => {
  const F = fixture('reffresh', { resume: CLAUDE_RESUME });
  try {
    working(F);
    setAgent(F, INLINE.replace(' --continue', ''));
    const r = F.run(['recover', '--force', '--here', '--fresh'], quickClaude(F));
    assert.match(r.stdout, /^NOT started \(/, r.stdout + r.stderr);
    assert.equal(r.status, 1);
    assertRefusal(r.stdout + r.stderr, 'agent_command');
    assertNothingStarted(F);
  } finally { F.done(); }
});

test('the by-hand line: fleet status and the at-limit finding say what to fix, and give no line that starts it', () => {
  const F = fixture('refhand', { resume: INLINE });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, rateLimit()]);
    F.tick(OFF);
    const shown = F.run(['fleet', 'status', '--no-fetch'], { DEVTEAM_ROLE: '' }).stdout.split('\n').find((l) => l.startsWith('recovery ('));
    const { recovery } = json(F.run(['fleet', 'status', '--no-fetch', '--json'], { DEVTEAM_ROLE: '' }).stdout);
    const { suggestion } = findings(F).find((x) => x.kind === 'supervisor-at-limit');
    for (const text of [shown, recovery, suggestion]) {
      assertRefusal(text, 'resume_command');
      assert.doesNotMatch(text, /DEVTEAM_ROLE=supervisor/, 'no line that starts it');
      assert.match(text, /; then, in the main checkout, run node docs\/devteam\/scripts\/devteam\.mjs recover --force --here/, 'then how to start it');
    }
    assert.ok(!fs.existsSync(policyOf(F)), 'a read writes nothing');
  } finally { F.done(); }
});

test('accounts-tick: a supervisor at a usage limit is not restarted, and the tick and the finding say why', { skip: hasTmux ? false : 'no tmux' }, async () => {
  const F = fixture('reflimit', { resume: INLINE });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, rateLimit()]);
    const pane = supervisorPane(F, MENU, { args: SKIP });
    await until(() => pane.shows().includes('Esc to cancel'), 'the menu');
    const env = { DEVTEAM_CSWAP: F.cswap };
    assert.equal(F.tick(env), '', 'the first tick: this project has not seen the account settle');
    const said = F.tick(env);
    assert.match(said, /the supervisor is stopped at a usage limit and was not restarted: /);
    assertRefusal(said, 'resume_command');
    assert.match(F.state().supervisor_limit.refused, /^resume_command in project\/settings\.md already has --settings/);
    assert.ok(pane.shows().includes('Esc to cancel'), 'its pane was not replaced');
    assert.equal(pane.keys(), '', 'nothing typed');
    assert.deepEqual(F.claudeCalls(), [], 'nothing started');
    assert.ok(!fs.existsSync(F.restartsFile) || !/"supervisor"/.test(fs.readFileSync(F.restartsFile, 'utf8')), 'no attempt spent');
    assert.ok(!fs.existsSync(policyOf(F)), 'no policy written');
  } finally { F.done(); }
});

test('a command without --settings starts with the kit\'s policy, and one that isn\'t Claude Code\'s as it is', () => {
  const F = fixture('plain', { resume: `${CLAUDE_RESUME} --setting-sources user,project` });
  try {
    working(F);
    const env = quickClaude(F);
    const dry = F.run(['recover', '--force', '--here', '--dry-run'], env);
    assert.match(dry.stdout, /would resume session /, dry.stdout + dry.stderr);
    assertNothingStarted(F);
    const go = (...args) => { fs.rmSync(inRun(F, 'supervisor-up.json'), { force: true }); const r = F.run(['recover', '--force', '--here', ...args], env); assert.equal(r.status, 0, r.stdout + r.stderr); return F.claudeCalls().at(-1); };
    assert.ok(go().startsWith(`supervisor|--settings ${policyOf(F)} --resume ${SID} --dangerously-skip-permissions --setting-sources user,project `), F.claudeCalls().join('\n'));
    assert.match(fs.readFileSync(policyOf(F), 'utf8'), /stop-ok --supervisor/, 'the policy is written');
    assert.ok(go('--fresh').startsWith(`supervisor|--settings ${policyOf(F)} --dangerously-skip-permissions `), F.claudeCalls().join('\n'));
    setAgent(F, `${path.join(F.base, 'quick', 'claude')} --settings mine.json`);
    assert.ok(go('--fresh').startsWith('supervisor|--settings mine.json '), 'not a claude command: as it is');
  } finally { F.done(); }
});
