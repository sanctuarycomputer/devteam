// R12, part: final-4 F1: the owner's settings blocks, and the block init writes (kit-1098 split R12 from test/responder-session.test.mjs; the rest of R12 is in
// test/responder-session-planted.test.mjs and test/responder-session-nested.test.mjs). The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// Run: node --test test/responder-session-blocks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, kit } from './lib/kit.mjs';
import { NO_TMUX, SUP, plantedStart } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The final reviews' attacks (rulings on final-1 and final-1b): the responder is assumed talked into
// writing anything its worktree and shell reach; nothing it plants may run, or be believed, with the
// supervisor's authority at its next start.
test('R12: what the responder plants does not run at its next start', { skip: NO_TMUX }, async (t) => {
  const { F, A, E, stop, fresh, honestStart, settingsRel } = plantedStart(t);

  // final-4: the owner's settings as anything but a plain object never start the kit's defaults
  for (const shape of ['null', '[]', '"x"', '7', '42', 'true', '{}', '{"main_branch": 7}', '{"main_branch": ""}', '{"main_branch": null}', '{"main_branch": ["main"]}', '{"foo": 1}', '{"__proto__": {}}', '{"__proto__": null}', '{"constructor": 1}', '[{"main_branch": "main"}]', '{"project": 7}', '{"gates": "x"}', '{"remediations": "x"}', '{"usage_command": 5}', `{"junk": "${'x'.repeat(6 * 1024 * 1024)}", "project": 7}`, '{"worker_denied_commands": "x"}', '{"worker_denied_commands": [5]}', '{"worker_denied_commands": null}', '{"worker_denied_commands": 42}', '{"worker_denied_commands": [""]}', '{"agent_command": ["claude"]}', '{"agent_command": ""}', '{"responder_command": ["x"]}']) {
    const label = shape.length > 80 ? `${shape.slice(0, 40)}… (${shape.length} bytes)` : shape;
    await t.test(`final-4 F1: a settings block of ${label} refuses and types nothing`, () => {
      fresh();
      fs.rmSync(F.claudeRan, { force: true });
      const sf = path.join(F.old, settingsRel);
      const keep = cliRead(fs.readFileSync, fs, sf);
      fs.writeFileSync(sf, `# Project settings\n\n\`\`\`json devteam\n${shape}\n\`\`\`\n`);
      F.g(['commit', '-qam', `settings: ${label}`], F.old);
      F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
      let r;
      try { r = F.run(F.old, ['responder'], SUP); } finally {
        fs.writeFileSync(sf, keep);
        F.g(['commit', '-qam', 'settings: back'], F.old);
        F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
      }
      assert.notEqual(r.status, 0, 'refused');
      assert.match(r.err, /could not read the owner's settings/);
      assert.ok(!F.windows().includes('responder'), 'no window, so nothing typed');
      assert.ok(!fs.existsSync(A.out) && !fs.existsSync(E.out), 'no command ran');
      assert.ok(!fs.existsSync(F.claudeRan), 'the stand-in claude never ran');
    });
  }
  await t.test("final-4 F1: a block as init writes it for a project on main (no main_branch) starts", () => {
    fresh();
    const sf = path.join(F.old, settingsRel);
    const keep = cliRead(fs.readFileSync, fs, sf);
    const text = keep.toString();
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    // devteam.mjs cmdInit's block, with the owner's responder_command
    const init = { project: 'p', upstream_base: null, upstream_sync: 'adopt', components: {}, gates: {}, responder_command: A.cmd };
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify(init, null, 2)));
    F.g(['commit', '-qam', 'settings: no main_branch'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    try { honestStart(); } finally {
      stop();
      fs.writeFileSync(sf, keep);
      F.g(['commit', '-qam', 'settings: back'], F.old);
      F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    }
  });
});
