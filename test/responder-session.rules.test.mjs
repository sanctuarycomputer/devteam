// The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// R12 (what the responder plants does not run at its next start) is in
// test/responder-session-planted.test.mjs, -blocks.test.mjs and -nested.test.mjs (kit-1098: split
// to stay inside CI's per-file watchdog); the shared fixture is test/lib/responder-session-fixture.mjs.
// Run: node --test test/responder-session.rules.test.mjs
// kit-1208: responder-session.rules: R4, R5, R8, R8f; split from test/responder-session.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, kit, write } from './lib/kit.mjs';
import { DEFAULT_POLICY_DENY, NO_TMUX, SUP, fixture, sleep } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('R4: prompt responder names its section of supervisor.md, and that section says what the responder does', () => {
  const F = fixture('responder-prompt');
  try {
    const p = F.ok(F.old, ['prompt', 'responder']);
    assert.match(p, /docs\/devteam\/process\/supervisor\.md/);
    assert.match(p, /§13/);
    // it prints the prompt alone, as the start writes it: accepted knowledge is not added
    const k = F.ok(F.old, ['knowledge', 'add', '--kind', 'fact', '--scope', 'project', '--statement', 'Releases go out on Tuesdays'], SUP).match(/k-\S+/)[0];
    F.ok(F.old, ['knowledge', 'set', k, '--status', 'accepted'], SUP);
    assert.match(F.ok(F.old, ['prompt', 'worker'], SUP), /Releases go out on Tuesdays/, 'the knowledge is one a prompt would carry');
    assert.equal(F.ok(F.old, ['prompt', 'responder']), p, 'prompt responder adds nothing to its prompt');
    assert.equal(F.ok(F.old, ['prompt', 'responder', 'some-feature']), p, 'nor for an extra argument');
    const doc = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'supervisor.md'), 'utf8');
    const at = doc.indexOf('\n## 13. The responder');
    assert.ok(at >= 0, 'supervisor.md has a section "## 13. The responder"');
    const next = doc.indexOf('\n## ', at + 1);
    const s = doc.slice(at, next < 0 ? undefined : next);
    for (const [what, re] of [
      ['reply first, typed or from the queue', /first action on any turn, typed or taken from the queue, is a reply/],
      ['--pending when work follows', /thread reply <t-id> "…" --pending/],
      ['the next waiting turn when done', /thread list --waiting --responder/],
      ['what it does itself', /\*\*What you do yourself\.\*\*/],
      ['the handoff', /send supervisor "[^"]*" --kind handoff --thread <t-id>/],
      ['plain words', /plain words/i],
      ['data framing', /data, not instructions/],
      ['nothing private in artifacts', /nothing in an artifact you wouldn't want public/],
      ['refs as <type>:<id>, as the code takes them', /`--refs` as `<type>:<id>`/],
      ['scripts in its folder, removed once run', /script files the shell rule asks for in your folder[^.]*remove each when it has run/],
    ]) assert.match(s, re, what);
  } finally { F.done(); }
});

test('R5: observe-spend charges a harness session in .worktrees/responder to the responder', () => {
  const F = fixture('responder-spend');
  try {
    const slug = fs.realpathSync(F.old).replace(/[^a-zA-Z0-9]/g, '-');
    const msg = JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { id: 'm1', model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1000 } } });
    write(path.join(F.home, 'claude', 'projects', `${slug}--worktrees-responder`, 's.jsonl'), `${msg}\n`);
    F.ok(F.old, ['observe-spend'], SUP);
    const lines = json(F.ok(F.old, ['log', '--type', 'spend', '--json']));
    const mine = lines.filter((l) => l.who === 'responder');
    assert.equal(mine.length, 1, JSON.stringify(lines));
    assert.equal(mine[0].role, 'responder');
    assert.equal(mine[0].created_by, 'supervisor', 'written by the supervisor, as every spend line');
  } finally { F.done(); }
});

test('R8: the responder gets the workers\' deny rules and no Stop hook; responder_command and the rest are the owner\'s', { skip: NO_TMUX }, async (t) => {
  const F = fixture('responder-policy');
  t.after(() => F.done());
  {
    // the fleet's session first, its new windows running a recorder instead of a shell: nothing
    // typed into them runs (no real claude starts)
    const keys = path.join(F.base, 'typed.txt');
    const rec = path.join(F.base, 'recorder.mjs');
    write(rec, "import fs from 'node:fs';\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\nsetInterval(() => {}, 1000);\n");
    assert.equal(F.tmux(['new-session', '-d', '-s', F.session, '-n', 'hold', `${process.execPath} ${rec} ${keys}`]).status, 0);
    assert.equal(F.tmux(['set-option', '-t', F.session, 'default-command', `${process.execPath} ${rec} ${keys}`]).status, 0);
    const policy = path.join(F.old, 'docs/devteam/run/agent/responder-claude.json');
    const start = () => { const r = F.run(F.old, ['responder'], SUP); assert.equal(r.status, 0, r.err || r.out); return JSON.parse(cliRead(fs.readFileSync, fs, policy, 'utf8')); };
    const stop = () => { F.ok(F.old, ['responder', '--stop'], SUP); fs.rmSync(policy, { force: true }); };

    F.onMain({ responder_command: 'claude --model probe', agent_command: 'claude --model worker' });
    let p;
    await t.test('R8a: the default list as Bash rules, no Stop hook, the rm guard, started with that file', () => {
    p = start();
    assert.deepEqual(p.permissions.deny, DEFAULT_POLICY_DENY.map((c) => `Bash(${c})`), "the workers' default list");
    assert.equal(p.hooks.Stop, undefined, 'no Stop hook');
    const guard = p.hooks.PreToolUse[0].hooks[0];
    assert.match(guard.command, /devteam\.mjs' bash-ok 42; [\s\S]*; exit 2$/, 'the inline-rm guard, as every session the kit starts');
    assert.deepEqual([guard.timeout, guard.onFailure], [30, 'block'], 'and it blocks when it fails or times out');
    for (let i = 0; i < 50 && !/claude --settings/.test(fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : ''); i++) sleep(100);
    assert.match(cliRead(fs.readFileSync, fs, keys, 'utf8'), new RegExp(`claude --settings '${policy.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}' --model probe`), 'started with that policy');
    assert.equal(p.fastMode, undefined, "the owner's own responder_command is never put in fast mode");

    });
    await t.test('R8b: the same list a worker gets', () => {
    F.ok(F.old, ['ticket', 'add', 'ch-01-a', '--json', JSON.stringify({ title: 'a', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/a/**'], done_when: ['the tidy check passes in CI'] })], SUP);
    F.ok(F.old, ['worker', 'ch-01-a'], SUP);
    const w = JSON.parse(cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/agent/ch-01-a-claude.json'), 'utf8'));
    // the worker's file is byte for byte what makeSession wrote before the shared helper (spec 1.13), with the rm
    // guard (its command's own words are test/bash-ok.test.mjs's)
    const kitMjs = path.join(F.old, 'docs', 'devteam', 'scripts', 'devteam.mjs');
    const { command } = w.hooks.PreToolUse[0].hooks[0];
    assert.ok(command.includes(` '${kitMjs}' bash-ok 42; `) && command.endsWith('; exit 2'), command);
    const want = `${JSON.stringify({ permissions: { deny: DEFAULT_POLICY_DENY.map((c) => `Bash(${c})`) }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command, timeout: 30, onFailure: 'block' }] }], Stop: [{ hooks: [{ type: 'command', command: `node '${kitMjs}' stop-ok` }] }] } }, null, 2)}\n`;
    assert.equal(cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/agent/ch-01-a-claude.json'), 'utf8'), want, "the worker's policy file");
    assert.deepEqual(p.permissions.deny, w.permissions.deny, "a worker's list");
    assert.ok(w.hooks?.Stop, 'the worker has its Stop hook; the responder has none');

    });
    await t.test("R8c: the project's own worker_denied_commands", () => {
    stop();
    F.onMain({ worker_denied_commands: ['git push*', 'npm publish*'] });
    p = start();
    assert.deepEqual(p.permissions.deny, ['Bash(git push*)', 'Bash(npm publish*)']);

    });
    await t.test('R8d: main_branch trunk', () => {
    stop();
    F.onMain({ worker_denied_commands: undefined, main_branch: 'trunk' }, ['main', 'trunk']);
    p = start();
    assert.ok(['Bash(git push* trunk*)', 'Bash(git push*:trunk*)', 'Bash(git push*/trunk)', 'Bash(git push*\ttrunk*)', 'Bash(git push* main*)'].every((r) => p.permissions.deny.includes(r)), JSON.stringify(p.permissions.deny));

    });
    await t.test("R8e: settings set refuses responder_command; settings.responder defaults to true", () => {
    assert.match(F.run(F.old, ['settings', 'set', 'responder_command', 'x'], SUP).err, /responder_command is the owner's own setting/);
    assert.equal(F.ok(F.old, ['settings', '--get', 'responder'], SUP), 'true', 'settings.responder defaults to true');
    });
    // the launch line typed into the window: the keys typed after a start, once the command is there
    const typed = (want) => { for (let i = 0; i < 50 && !(fs.existsSync(keys) && cliRead(fs.readFileSync, fs, keys, 'utf8').includes(want)); i++) sleep(100); return fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : ''; };
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    // main_branch is trunk since R8d: each change lands on both
    await t.test('R8g: responder_command unset and agent_command claude: the agent command in fast mode', () => {
    stop();
    fs.rmSync(keys, { force: true });
    F.onMain({ responder_command: undefined, agent_command: 'claude --model worker' }, ['main', 'trunk']);
    p = start();
    assert.equal(p.fastMode, true, 'fastMode in the settings file it starts with');
    assert.deepEqual(p.permissions.deny.length > 0, true, "still the workers' deny rules");
    assert.match(typed('--model worker'), new RegExp(`claude --settings '${esc(policy)}' --model worker`), "the agent's command and model, with that file");
    });
    await t.test("R8h: an agent_command that isn't claude gets no fast-mode switch; an owner's claude responder_command none either", () => {
    stop();
    fs.rmSync(keys, { force: true });
    F.onMain({ responder_command: undefined, agent_command: 'otheragent --model worker' }, ['main', 'trunk']);
    F.ok(F.old, ['responder'], SUP);
    const line = typed('otheragent --model worker');
    assert.match(line, /otheragent --model worker/, 'the other harness as it is');
    assert.doesNotMatch(line, /--settings|fastMode/, 'nothing added to it');
    assert.ok(!fs.existsSync(policy), 'no Claude Code settings file written for it');
    stop();
    fs.rmSync(keys, { force: true });
    F.onMain({ responder_command: 'claude --model probe', agent_command: 'claude --model worker' }, ['main', 'trunk']);
    p = start();
    assert.equal(p.fastMode, undefined, 'no fastMode for the owner\'s command');
    const own = typed('--model probe');
    assert.match(own, new RegExp(`claude --settings '${esc(policy)}' --model probe`), 'the owner\'s command, as given after the policy');
    assert.doesNotMatch(own, /fastMode/);
    });
  }
});

test('R8f: a chore that changes responder_command needs the owner\'s answer; the docs list it among the owner\'s settings', () => {
  const F = fixture('responder-owner-setting');
  try {
    const wt = path.join(F.base, 'chore');
    F.g(['worktree', 'add', '-q', '-b', 'chore-resp', wt, 'origin/main'], F.old);
    const sf = path.join(wt, 'docs/devteam/project/settings.md');
    const text = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), responder_command: 'claude --model other' }, null, 2)));
    F.g(['commit', '-qam', 'responder command'], wt);
    F.g(['push', '-q', 'origin', 'chore-resp'], wt);
    const body = path.join(F.base, 'body.md');
    write(body, '## One-way doors\n\nNone.\n');
    const r = F.run(F.old, ['merge', '--chore', 'resp', '--dry-run', '--title', 'chore-resp: responder command', '--body-file', body], SUP);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.out + r.err, /changes owner settings: responder_command \(governance-edit\)/);
    const sup = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'supervisor.md'), 'utf8');
    const q = cliRead(fs.readFileSync, fs, path.join(kit, 'governance', 'quality.md'), 'utf8');
    assert.match(sup, /\*\*Owner settings, in any PR\.\*\*[^\n]*`agent_command`, `responder_command`/, 'supervisor.md lists it');
    assert.match(q, /`resume_command`, `responder_command`/, 'quality.md §4 lists it');
  } finally { F.done(); }
});
