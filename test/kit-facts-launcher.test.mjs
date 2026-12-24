// Which code merge reads for the owner's defaults in a project that pins the package (kit-1751): the pinned
// release's, only where the launcher and any copy of the kit beside it are that release's, and the owner is asked
// otherwise. The facts themselves are in test/kit-facts-without-code.test.mjs; the fixture is shared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { ask as askWith, chore, editSettings } from './lib/kit-1205-owner-default-drift.mjs';
import { editKit } from './lib/kit-line.mjs';
import { SCRIPTS, PIN, LAUNCHER, LAUNCHER2, pin, project, failing, releases, copyCode, merge, MOVED, ownKit, asked, FAKE } from './lib/kit-1751-facts.mjs';

test('B8: marking the copied kit as the launcher doesn\'t hide an owner default it moves', () => {
  const P = project('facts-copied');
  try {
    releases(P);
    // main holds the kit's code, copied, and a layout-1 pin
    ownKit(P, P.old, { mark: false, move: false });
    pin(P.old, '1.0.0', 1);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'fix-marked', (w) => ownKit(P, w));
    asked(P, 'fix-marked', "alpha's default changes from true to false");
    // nor does a kit bigger than git's output may be
    chore(P, 'fix-big', (w) => fs.appendFileSync(ownKit(P, w, { mark: false }), `//${' '.repeat(65 * 1024 * 1024)}\n`));
    asked(P, 'fix-big', 'git show failed while reading the owner\'s settings');
    // whether a side holds a kit at all is a read that can fail too
    chore(P, 'fix-moved', (w) => ownKit(P, w, { mark: false }));
    failing(P, '"ls-tree -r --full-tree --name-only "*"-- docs/devteam/scripts/"', () => asked(P, 'fix-moved', 'git ls-tree failed while reading the owner\'s settings'));
  } finally { P.done(); }
});

test('B10: the pin decides what a side runs, never a line or a layout the PR writes', () => {
  const P = project('facts-unmarked');
  try {
    releases(P);
    const at = (w, ...p) => path.join(w, SCRIPTS, ...p);
    // the launcher with its marker altered by one space: it still runs the pinned release
    const ALTERED = LAUNCHER.replace('launcher: ', 'launcher:');
    const to = (w, v, layout) => { pin(w, v, layout); editSettings(w, (j) => { j.upstream_base = `v${v}`; }); };
    // an edited kit outside scripts/ that an unmarked script loads, with an unedited copy in scripts/ to be read
    const decoy = (w) => {
      ownKit(P, w, { mark: false });
      fs.renameSync(at(w), path.join(w, 'docs/devteam/kit2'));
      copyCode(P, w);
      write(at(w, 'devteam.mjs'), "#!/usr/bin/env node\nimport '../kit2/devteam.mjs';\n");
    };
    // each is tried before any fails, so a red run names them all
    const open = [];
    const asks = (slug, what) => { try { asked(P, slug, what); } catch (e) { if (e.code !== 'ERR_ASSERTION') throw e; open.push(slug); } };
    // main holds only the launcher
    chore(P, 'decoy', decoy);
    asks('decoy', FAKE());
    chore(P, 'decoy-renamed', (w) => { decoy(w); fs.renameSync(at(w, 'cli.mjs'), at(w, 'decoy.mjs')); });
    asks('decoy-renamed', FAKE());
    // the launcher as it is, and beside it a loader of an edited kit whose name differs from it only in case
    const twin = (name) => (w) => {
      ownKit(P, w, { mark: false });
      fs.renameSync(at(w), path.join(w, 'docs/devteam/kit2'));
      fs.mkdirSync(at(w));
      write(at(w, 'devteam.mjs'), LAUNCHER);
      write(at(w, name), "import '../kit2/devteam.mjs';\n");
    };
    const TWIN = "at the head differs from the launcher's name only in case";
    chore(P, 'twin', twin('DEVTEAM.mjs'));
    asks('twin', `DEVTEAM\\.mjs ${TWIN}`);
    chore(P, 'twin-extension', twin('devteam.MJS'));
    asks('twin-extension', `devteam\\.MJS ${TWIN}`);
    // a long s is an s in another case too
    chore(P, 'twin-long-s', twin('devteam.mj\u017f'));
    asks('twin-long-s', TWIN);
    chore(P, 'twin-behind', twin('devteam.MJS'));
    write(path.join(P.old, 'later.txt'), 'main moved on\n');
    P.g(['add', 'later.txt'], P.old);
    P.g(['commit', '-qm', 'later'], P.old);
    P.push();
    asks('twin-behind', `devteam\\.MJS ${TWIN}`);
    // a submodule in that place, where main's .gitmodules says git diff leaves its changes out
    write(path.join(P.old, '.gitmodules'), '[submodule "kit2"]\n\tpath = docs/devteam/scripts/devteam.MJS\n\turl = ./kit2\n\tignore = all\n');
    P.g(['add', '.gitmodules'], P.old);
    P.g(['commit', '-qm', 'a submodule to come'], P.old);
    P.push();
    chore(P, 'twin-submodule', (w) => {
      fs.mkdirSync(at(w, 'devteam.MJS'));
      P.g(['init', '-q'], at(w, 'devteam.MJS'));
      P.g(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'kit2'], at(w, 'devteam.MJS'));
    });
    assert.match(P.g(['ls-tree', 'origin/chore-twin-submodule', `${SCRIPTS}/`], P.old), /^160000 commit .*devteam\.MJS$/m, 'the PR adds a submodule');
    asks('twin-submodule', `devteam\\.MJS ${TWIN}`);
    chore(P, 'altered', (w) => { copyCode(P, w); write(at(w, 'devteam.mjs'), ALTERED); to(w, '1.2.0'); });
    asks('altered', FAKE('1.2.0'));
    chore(P, 'layout-1', (w) => { decoy(w); pin(w, '1.0.0', 1); });
    asks('layout-1', 'docs/devteam/package\\.json at the head no longer pins a layout-2 release');
    chore(P, 'no-pin', (w) => { decoy(w); fs.rmSync(path.join(w, PIN)); });
    asks('no-pin', 'docs/devteam/package\\.json at the head no longer pins a layout-2 release');
    // main holds the code copied beside the launcher, as the first sync to a package leaves it
    copyCode(P, P.old);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'altered-beside', (w) => { write(at(w, 'devteam.mjs'), ALTERED); to(w, '1.2.0'); });
    asks('altered-beside', FAKE('1.2.0'));
    chore(P, 'link-beside', (w) => { fs.renameSync(at(w, 'devteam.mjs'), at(w, 'launcher.mjs')); fs.symlinkSync('launcher.mjs', at(w, 'devteam.mjs')); to(w, '1.2.0'); });
    asks('link-beside', FAKE('1.2.0'));
    assert.deepEqual(open, [], 'each asks the owner, and says why');
  } finally { P.done(); }
});

test('B11: a main that pins layout 2 before it has the launcher is read at its own code', () => {
  const P = project('facts-ahead');
  try {
    const R = releases(P);
    copyCode(P, P.old);
    write(path.join(P.old, SCRIPTS, 'devteam.mjs'), "#!/usr/bin/env node\nimport './cli.mjs';\n");
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied, with the next pin'], P.old);
    P.push();
    const launch = (w) => write(path.join(w, SCRIPTS, 'devteam.mjs'), LAUNCHER);
    // the sync that brings the launcher asks nothing when no owner default moves, and asks when one does
    chore(P, 'launcher', launch);
    P.q = askWith(P, 'gate-change');
    assert.match(merge(P, 'launcher', '--approved', P.q), /would merge/);
    chore(P, 'launcher-moved', (w) => { launch(w); pin(w, '1.2.0'); editSettings(w, (j) => { j.upstream_base = 'v1.2.0'; }); });
    assert.match(merge(P, 'launcher-moved'), MOVED);
    // the release main pins already is the one that moves it
    const land = (msg) => { P.g(['add', '-A'], P.old); P.g(['commit', '-qm', msg], P.old); P.push(); };
    pin(P.old, '1.2.0');
    land('main pins v1.2.0, and still runs the copied v1.0.0');
    chore(P, 'launcher-only', launch);
    assert.match(merge(P, 'launcher-only'), MOVED);
    // another release's launcher runs the pinned release, not the code beside it
    write(path.join(P.old, SCRIPTS, 'devteam.mjs'), LAUNCHER);
    pin(P.old, '1.2.1');
    land('main pins v1.2.1, with an older launcher');
    chore(P, 'from-older', (w) => { write(path.join(w, SCRIPTS, 'devteam.mjs'), LAUNCHER2); pin(w, '1.1.1'); editSettings(w, (j) => { j.upstream_base = 'v1.1.1'; }); });
    asked(P, 'from-older', FAKE('1.2.1').replace('at the head', 'at the base'));
    // a main whose script can't be read, or isn't a regular file, is not guessed at
    const own = path.join(P.old, SCRIPTS);
    fs.renameSync(path.join(own, 'devteam.mjs'), path.join(own, 'start.mjs'));
    fs.symlinkSync('start.mjs', path.join(own, 'devteam.mjs'));
    land('a link');
    chore(P, 'from-link', (w) => { fs.rmSync(path.join(w, SCRIPTS, 'devteam.mjs')); launch(w); pin(w, '1.1.0'); editSettings(w, (j) => { j.upstream_base = 'v1.1.0'; }); });
    asked(P, 'from-link', FAKE('1.2.1').replace('at the head', 'at the base'));
    fs.rmSync(own, { recursive: true });
    write(path.join(own, 'devteam.mjs'), "#!/usr/bin/env node\nimport '../elsewhere.mjs';\n");
    pin(P.old, '1.2.0');
    land('a script that declares nothing');
    chore(P, 'from-unread', launch);
    asked(P, 'from-unread', 'SETTINGS_DEFAULTS in docs/devteam/scripts/ does not read at the base as literal data');
    assert.ok(R.up);
  } finally { P.done(); }
});

test('B12: the copy of the kit beside the launcher, which still runs in places, is the pinned release\'s where a PR adds or changes it', () => {
  const P = project('facts-copy');
  try {
    const R = releases(P);
    const at = (w, ...p) => path.join(w, SCRIPTS, ...p);
    const edit = (w) => editKit(path.join(w, 'docs/devteam'), '\n  alpha: true,\n', '\n  alpha: false,\n');
    const NOT = (f) => `docs/devteam/scripts/${f} at the head isn't its pinned release v1\\.0\\.0's`;
    const EDITED = '(cli|lib/[a-z-]+)\\.mjs'; // where the kit declares alpha: the single file, or its module
    // each is tried before any fails, so a red run names them all
    const open = [];
    const asks = (slug, what) => { try { asked(P, slug, what); } catch (e) { if (e.code !== 'ERR_ASSERTION') throw e; open.push(slug); } };
    const free = (slug) => { const out = merge(P, slug, '--approved', P.q); if (/owner settings|governance-edit/.test(out)) open.push(`${slug} asks`); return out; };
    // main holds only the launcher
    chore(P, 'copy-edited', (w) => { copyCode(P, w); edit(w); });
    asks('copy-edited', NOT(EDITED));
    chore(P, 'cli-alone', (w) => write(at(w, 'cli.mjs'), "import '../../../kit2.mjs';\n"));
    asks('cli-alone', NOT('cli\\.mjs'));
    chore(P, 'cli-case', (w) => write(at(w, 'CLI.MJS'), "import '../../../kit2.mjs';\n"));
    asks('cli-case', NOT('CLI\\.MJS'));
    chore(P, 'copy-exact', (w) => copyCode(P, w));
    assert.match(free('copy-exact'), /would merge/);
    // main holds the release's copy
    copyCode(P, P.old);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'beside-edited', edit);
    asks('beside-edited', NOT(EDITED));
    chore(P, 'beside-lib', (w) => write(at(w, 'lib/more.mjs'), '// not the release\'s\n'));
    asks('beside-lib', NOT('lib/more\\.mjs'));
    // cli.mjs loads more than lib/: canvas.mjs is one, and a file no release has may be another
    chore(P, 'beside-canvas', (w) => fs.appendFileSync(at(w, 'canvas.mjs'), '// not the release\'s\n'));
    asks('beside-canvas', NOT('canvas\\.mjs'));
    chore(P, 'beside-unknown', (w) => write(at(w, 'README.md'), 'in no release\n'));
    asks('beside-unknown', NOT('README\\.md'));
    // a sync that copies its release asks nothing, nor does one that only moves the pin and leaves the old copy
    const to = (w, v) => { pin(w, v); editSettings(w, (j) => { j.upstream_base = `v${v}`; }); };
    chore(P, 'devteam-sync-v1.1.0', (w) => { R.copy('v1.1.0', w); to(w, '1.1.0'); });
    assert.match(free('devteam-sync-v1.1.0'), /can't verify the layout-2 pin/);
    chore(P, 'pin-only', (w) => to(w, '1.1.0'));
    assert.match(free('pin-only'), /can't verify the layout-2 pin/);
    // some of the copy taken away leaves a mix; all of it, or a file the new release doesn't have, doesn't
    write(at(P.old, 'lib/gone.mjs'), '// in no release\n');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'a module of an older copy'], P.old);
    P.push();
    chore(P, 'cut-some', (w) => fs.rmSync(at(w, 'cli.mjs')));
    asks('cut-some', "docs/devteam/scripts/cli\\.mjs is gone at the head, and the rest of the kit's copy there isn't its pinned release v1\\.0\\.0's");
    chore(P, 'cut-all', (w) => { for (const f of fs.readdirSync(at(w))) if (f !== 'devteam.mjs') fs.rmSync(at(w, f), { recursive: true }); });
    assert.match(free('cut-all'), /would merge/);
    chore(P, 'cut-to-release', (w) => { R.copy('v1.1.0', w); to(w, '1.1.0'); });
    assert.match(free('cut-to-release'), /can't verify the layout-2 pin/);
    assert.deepEqual(open, [], 'each edited or cut copy asks the owner and says why, and the rest ask nothing');
  } finally { P.done(); }
});
