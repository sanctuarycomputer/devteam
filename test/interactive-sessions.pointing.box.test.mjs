// IT-2, the session's input box: what is in it that is someone's words, and so holds a turn, and what is the
// harness's own. Read from a capture first, then on a live session's pane. Run with TMUX unset: the fixture has
// its own tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { cliRead } from './lib/cli-source.mjs';
import { here, J, until, heldOf, onFleet, pointingFixture, openThread } from './lib/pointing-fixture.mjs';

// The session's input box as sessionLineTaken reads a capture (the text given, no tmux): the kit's own
// function, read from the kit, on machine.tell's fixture box. Only dim runs are the harness's own: a colour's
// own parameters (38/48/58 with 5;n or 2;r;g;b) never start one, and 0, 22 or a bare reset ends one.
test('IT-2: the session\'s input box, read from a capture: only dim runs are dropped; words in any colour, after a dim span, a paste\'s or a picture\'s chip, or under a rule typed in a draft, hold', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(here, '../docs/devteam/scripts/devteam.mjs'), 'utf8');
  const line = (start) => { const i = src.indexOf(`\n${start}`) + 1; assert.ok(i > 0, start); return src.slice(i, src.indexOf('\n', i)); };
  const k = src.indexOf('\nconst sessionLineTaken = ') + 1;
  const code = [...['const PANE_INPUT =', 'const ANY_RULE =', 'const HINT_LINES_MAX =', 'const unboxed =', 'const plainText ='].map(line), src.slice(k, src.indexOf('\n};\n', k) + 3), ';sessionLineTaken'].join('\n');
  const taken = vm.runInNewContext(code, { execFileSync: () => { throw new Error('no tmux here'); }, TMUX_TIMEOUT_MS: 1 });
  const rule = `\x1b[38;5;244m${'─'.repeat(60)}\x1b[39m`;
  const prompt = '❯\u00a0';
  const box = (inside) => `the agent's last output\n${rule}\n${inside}\n${rule}\n\x1b[38;5;211mstatus\x1b[39m\n`;
  const read = (inside) => taken('%1', box(`${prompt}${inside}`));
  for (const [why, inside] of [
    ['words in a 24-bit colour', '\x1b[38;2;200;100;50mplease ship it\x1b[39m'],
    ['words in a 24-bit colour, reset by 0', '\x1b[38;2;200;100;50mplease ship it\x1b[0m'],
    ['words on a 24-bit background', '\x1b[48;2;1;2;3mplease ship it\x1b[49m'],
    ['words in a 24-bit underline colour', '\x1b[4;58;2;1;2;3mplease ship it\x1b[24;59m'],
    ['words in a 24-bit colour, colon form', '\x1b[38:2::1:2:3mplease ship it\x1b[39m'],
    ['words in 256-colour index 2', '\x1b[38;5;2mplease ship it\x1b[39m'],
    ['words on 256-colour index 2', '\x1b[48;5;2mplease ship it\x1b[49m'],
    ['words in other 256-colour indexes', '\x1b[38;5;22mplease\x1b[39m \x1b[38;5;244mship it\x1b[39m'],
    ['words after one 24-bit-coloured cell', '\x1b[38;2;1;2;3mx\x1b[39m please ship it'],
    ['words after one index-2 cell', '\x1b[38;5;2mx\x1b[39m please ship it'],
    ['words in a 24-bit colour whose blue is 2', '\x1b[38;2;0;0;2mplease ship it\x1b[39m'],
    ['words on a 24-bit background whose blue is 2', '\x1b[48;2;0;0;2mplease ship it\x1b[49m'],
    ['words in a 24-bit underline colour whose blue is 2', '\x1b[4;58;2;0;0;2mplease ship it\x1b[24;59m'],
    ['words in index 2, its selector written 05', '\x1b[38;05;2mplease ship it\x1b[39m'],
    ['words in a 24-bit colour, its selector written 02', '\x1b[38;02;9;9;9mplease ship it\x1b[39m'],
    // a paste's or a picture's chip, whatever its colour: what it stands for is someone's, and an Enter sends it
    ['a dim paste chip alone', '\x1b[2m[Pasted text #1 +12 lines]\x1b[22m'],
    ['a paste chip in a colour', '\x1b[38;5;244m[Pasted text #2]\x1b[39m'],
    ['a dim picture chip alone', '\x1b[2m[Image #1]\x1b[0m'],
    ['a picture chip, plain', '[Image #3]'],
    ['words after a dim run 2;0 opens and shuts', '\x1b[2;0mplease ship it'],
    ['words after a dim span (a chip), ended by 22', '\x1b[2m[a chip]\x1b[22m please also do this'],
    ['words after a dim span, ended by 0', '\x1b[2m[image]\x1b[0m please also do this'],
    ['words after a dim span, ended by a bare reset', '\x1b[2m[image]\x1b[m please also do this'],
    ['words on the row under a dim one', '\x1b[2m[image]\x1b[0m\n  please also do this'],
    ['a rule and a bare mark typed in a draft', 'please delete the branch\n  ' + '─'.repeat(40) + '\n  >'],
    ['the same at the left edge', `please delete the branch\n${rule}\n>`],
  ]) assert.equal(read(inside), true, `held: ${why}`);
  assert.equal(taken('%1', `  draft line\n  ${'─'.repeat(40)}\n  >\n${rule}\nstatus\n`), true, 'held: a rule in a draft taller than the pane');
  for (const [why, inside] of [
    ['an empty box', ''],
    ["machine.tell's dim suggestion", '\x1b[2mcopy the .env.local files\x1b[0m'],
    ['a dim suggestion in a 256 colour', '\x1b[2;38;5;244mTry "fix lint"\x1b[22;39m'],
    ['a dim suggestion in a 24-bit colour', '\x1b[38;2;9;9;9;2mTry "fix lint"\x1b[0m'],
  ]) assert.equal(read(inside), false, `empty: ${why}`);
});

test('IT-2: turns behind what is in the session\'s input box', onFleet, async (t) => {
  const P = pointingFixture(t, 'it2-box');
  const { F, screenOf, ok, typed, tmux, windowOf } = P;
  const T = openThread(P);

  await t.test("its input box read as paneState reads one: a dim suggestion (machine.tell's fixture) is the harness's own, and the turn is typed; a 20-row and a 40-row draft, or a screen with no box the kit can read, hold it, at 2 minutes too, and a kit line (a send, a relay) with it (the reader's other boxes: the test before)", () => {
    const w = windowOf(T);
    const pane = tmux(['display', '-p', '-t', `=${w}`, '#{pane_id}']).stdout.trim();
    const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const draw = (screen) => { fs.writeFileSync(screenOf(T), screen); assert.ok(until(() => !fs.existsSync(screenOf(T)), 10000), 'drawn'); wait(500); };
    // machine.tell's fixture (test/lib/machine-fixture.mjs): Claude Code's box, its prompt ❯ and a non-breaking space
    const rule = `\x1b[38;5;244m${'─'.repeat(60)}\x1b[39m`;
    const prompt = '❯\u00a0';
    const box = (inside) => `the agent's last output\n${rule}\n${inside}\n${rule}\n\x1b[38;5;211mstatus\x1b[39m\n`;
    const { files, backdate } = heldOf(F, w);
    // the dim suggestion in an empty box: the session idle past the silence, the turn typed at once
    draw(box(`\x1b[39m${prompt}\x1b[2mcopy the .env.local files\x1b[0m`));
    assert.match(tmux(['capture-pane', '-p', '-t', pane]).stdout, /❯\s+copy the \.env\.local files/, 'the suggestion drawn');
    wait(11000);
    const said = ok(['thread', 'say', T, '--', 'past the suggestion']);
    assert.ok(until(() => /past the suggestion/.test(typed()), 30000), `typed: ${said} ${typed()}`);
    assert.match(said, /sent to this thread's agent/, said);
    // a kit line for the session's window (a send, as a relay is) while someone's words are in its box: held
    // first, so every flush meets it before the turns held after it, and typed only once the box is empty
    draw(box(`${prompt}someone's draft, not sent`));
    const kitLine = 'a kit line for the session';
    ok(['send', `session-${T}`, kitLine], { DEVTEAM_ROLE: 'supervisor' });
    assert.equal(files().length, 1, `held: ${files().join(', ')} ${typed()}`);
    // someone's tall draft: 20 rows, the box whole on the screen; 40 rows, taller than the 40-row pane, its
    // first rows and the mark scrolled out of view: held either way, at 2 minutes too
    const holds = [];
    for (const rows of [20, 40]) {
      draw(box(`${prompt}${Array.from({ length: rows }, (_, i) => `row ${i + 1} of someone's draft`).join('\n')}`));
      wait(11000);
      const words = `behind ${rows} rows`;
      holds.push(words);
      assert.match(ok(['thread', 'say', T, '--', words]), /held for this thread's agent: someone's words are in its terminal's input box/);
    }
    // rules with no mark where the box starts (a frame the kit can't read as a box): held
    draw(`the agent's last output\n${rule}\nrow 7 of someone's draft\nrow 8 of it\n${rule}\n\x1b[38;5;211mstatus\x1b[39m\n`);
    wait(11000);
    holds.push('behind an unmarked box');
    assert.match(ok(['thread', 'say', T, '--', 'behind an unmarked box']), /held for this thread's agent: someone's words are in its terminal's input box/);
    // a screen with no box at all (an agent at work, its own lines only): held, never read as empty
    draw('working on it\nstill working, no box drawn\n');
    wait(11000);
    holds.push('behind no box');
    assert.match(ok(['thread', 'say', T, '--', 'behind no box']), /held for this thread's agent: someone's words are in its terminal's input box \(or it shows no box the kit can read\)/);
    backdate();
    wait(5000);
    assert.equal(files().length, 5, `all held: ${files().join(', ')}`);
    assert.ok([kitLine, ...holds].every((h) => !typed().includes(h)), `nothing typed: ${typed()}`);
    // an empty box again: the kit line and each held turn typed, alone, in order
    draw(box(prompt));
    assert.ok(until(() => [kitLine, ...holds].every((h) => typed().includes(h)), 60000), `typed: ${typed()}`);
    assert.ok(typed().indexOf(kitLine) < typed().indexOf(holds[0]), `the kit line first: ${typed()}`);
    const mine = typed().split(/\r\n|\r|\n/).filter((l) => holds.some((h) => l.includes(h)));
    assert.deepEqual(mine.map((l) => holds.find((h) => l.includes(h))), holds, J(mine));
    assert.ok(mine.every((l) => l.startsWith(`[devteam thread ${T} turn u-`)), J(mine));
    draw('stand-in agent\n> ');
  });
});
