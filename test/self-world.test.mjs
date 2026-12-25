// A Self situates the project in its world before its code (supervisor.md, Monitoring: Situating a
// project in its world, Drafting the Self). self check, chore pr and check-pr hold a draft self.md to
// it: its first ## section is its world, holding an "Enterprise:" line and a "Scale:" line naming
// micro, mid or macro. A Self on main written before the rule still validates. The strategy template
// carries the owner's North stars. Each check is named W1….
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { kit as KIT, write } from './lib/kit.mjs';
import { fixture, SUP } from './lib/next-step-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const P = 'docs/devteam/project';
const SELF = `${P}/self.md`;
const STRAT = `${P}/strategy.md`;
const SRC = cliRead(fs.readFileSync, fs, path.join(KIT, 'scripts', 'devteam.mjs'), 'utf8');
const STRATEGY = '# Strategy\n\nWhat Quillmark is, what it makes and its parts are in [self.md](./self.md); this page says why it exists.\n\n## Why it exists\n\nIndependent researchers lose their notes between tools. Quillmark keeps every note as plain text they own.\n';
const WORLD = '## Its world\n\nQuillmark is a small company that sells a notes app to independent researchers; this code is its whole product.\n\nEnterprise: Quillmark, the company, and its notes app; the code is the app.\n\nScale: mid, one product of one small company.\n';
const CODE = '## What it makes\n\nIt makes plain text notes that sync between devices. Its part is [the app](../../../app/).\n\nIt controls its code and its releases.\n';
const GOOD = `# Self\n\n${WORLD}\n${CODE}`;
const NOT_WORLD = 'its first ## section is not its world: open with a ## section naming the world, situate the project in its world before its code (supervisor.md, Drafting the Self); a Self written before this rule gains its world in its next draft, even a small fix';

function proj(name) {
  const F = fixture(name);
  const { old, g } = F;
  const bin = path.join(F.base, 'bin');
  write(path.join(bin, 'gh'), '#!/bin/sh\nif [ "$1 $2" = "repo view" ]; then echo PRIVATE; exit 0; fi\nexit 1\n');
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const ENV = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const run = (args, cwd = old) => { const r = F.run(cwd, args, ENV); return { status: r.status, out: r.out, text: `${r.out}\n${r.err}` }; };
  const onMain = (changes) => {
    for (const [rel, text] of Object.entries(changes)) write(path.join(old, rel), text);
    g(['add', '-A'], old);
    g(['commit', '-qm', 'main', '--allow-empty'], old);
    g(['push', '-q', 'origin', 'main'], old);
  };
  onMain({ [STRAT]: STRATEGY, 'app/main.js': 'app\n' });
  const check = (text) => { write(path.join(old, SELF), text); return run(['self', 'check']); };
  return { ...F, run, onMain, check, ENV };
}
const withProject = (name, body) => async (t) => {
  const W = proj(name);
  try { await body(W, (title, fn) => t.test(title, fn)); } finally { W.done(); }
};
const errorsOf = (r) => r.out.split('\n').filter((l) => l.startsWith('error: '));

test('W self check holds a draft Self to its world first', withProject('self-world', async (W, t) => {
  await t('W1 a Self whose first ## section is its world, with an Enterprise and a Scale line, passes', () => {
    const r = W.check(GOOD);
    assert.equal(r.status, 0, `W1\n${r.text}`);
    assert.deepEqual(errorsOf(r), [], `W1 no error\n${r.out}`);
  });
  await t('W2 a Self that describes only its code fails: no ## section at all, or code first', () => {
    for (const text of ['# Self\n\nQuillmark is an app for long notes. Its part is [the app](../../../app/).\n', `# Self\n\n${CODE}\n${WORLD}`]) {
      const r = W.check(text);
      assert.equal(r.status, 1, `W2 refused\n${r.text}`);
      assert.deepEqual(errorsOf(r), [`error: self.md: ${NOT_WORLD}`], `W2 one error, the world's\n${r.out}`);
    }
  });
  await t('W3 a world with no Enterprise line, or an empty one, or one only outside the world section, fails', () => {
    for (const text of [
      GOOD.replace(/Enterprise:[^\n]*\n/, ''),
      GOOD.replace(/Enterprise:[^\n]*\n/, 'Enterprise:   \n'),
      GOOD.replace(/Enterprise:[^\n]*\n/, '').replace('It controls its code', 'Enterprise: Quillmark.\n\nIt controls its code'),
      GOOD.replace(/Enterprise:[^\n]*\n/, '```\nEnterprise: Quillmark\n```\n'),
      GOOD.replace(/Enterprise:[^\n]*\n/, '<!-- Enterprise: Quillmark -->\n'),
    ]) {
      const r = W.check(text);
      assert.equal(r.status, 1, `W3 refused\n${text}\n${r.text}`);
      const e = errorsOf(r);
      assert.equal(e.length, 1, `W3 one error\n${r.out}`);
      assert.match(e[0], /^error: self\.md: its world names no enterprise: add a line "Enterprise: /, `W3 the enterprise's error\n${r.out}`);
    }
  });
  await t('W4 a world with no Scale line, or a scale outside micro, mid and macro, fails; both missing, both said', () => {
    for (const text of [GOOD.replace(/Scale:[^\n]*\n/, ''), GOOD.replace('Scale: mid', 'Scale: huge'), GOOD.replace('Scale: mid', 'Scale: '), GOOD.replace('Scale: mid', 'Scale: midsize')]) {
      const r = W.check(text);
      assert.equal(r.status, 1, `W4 refused\n${r.text}`);
      const e = errorsOf(r);
      assert.equal(e.length, 1, `W4 one error\n${r.out}`);
      assert.match(e[0], /^error: self\.md: its world names no scale: add a line "Scale: micro, mid or macro, then where it sits"/, `W4 the scale's error\n${r.out}`);
    }
    const both = errorsOf(W.check(GOOD.replace(/Scale:[^\n]*\n/, '').replace(/Enterprise:[^\n]*\n/, '')));
    assert.equal(both.length, 2, `W4 both said\n${both.join('\n')}`);
  });
  await t('W5 the labels read in any case, in a list item, bold or a quote, and every scale passes; a heading naming the world in other words passes', () => {
    for (const text of [
      GOOD.replace('Scale: mid', 'Scale: Macro'),
      GOOD.replace('Scale: mid', 'Scale: micro'),
      GOOD.replace('Enterprise:', '- **Enterprise:**').replace('Scale:', '- **Scale:**'),
      GOOD.replace('Enterprise:', '> ENTERPRISE :').replace('Scale:', '1. scale:'),
      GOOD.replace('## Its world', '## The world it lives in'),
    ]) {
      const r = W.check(text);
      assert.equal(r.status, 0, `W5 passes\n${text}\n${r.text}`);
    }
  });
  await t('W10 a <placeholder> names nothing, and a scale line naming more than one scale names none (review B-F3)', () => {
    for (const [text, which] of [
      [GOOD.replace(/Enterprise:[^\n]*\n/, "Enterprise: <the enterprise, and the code's place in it>\n"), 'enterprise'],
      [GOOD.replace(/Enterprise:[^\n]*\n/, 'Enterprise: Quillmark, <its product line>\n'), 'enterprise'],
      [GOOD.replace('Scale: mid', 'Scale: micro, mid or macro, then where it sits; mid'), 'scale'],
      [GOOD.replace('Scale: mid', 'Scale: micro|mid|macro'), 'scale'],
      [GOOD.replace('Scale: mid', 'Scale: mid <where it sits>'), 'scale'],
      [GOOD.replace('Scale: mid', 'Scale: mid, growing to macro'), 'scale'],
    ]) {
      const r = W.check(text);
      assert.equal(r.status, 1, `W10 refused\n${text}\n${r.text}`);
      const e = errorsOf(r);
      assert.equal(e.length, 1, `W10 one error\n${r.out}`);
      assert.match(e[0], new RegExp(`^error: self\\.md: its world names no ${which}: `), `W10 the ${which}'s error\n${r.out}`);
    }
  });
  await t('W11 the world is the first section: prose before it fails, naming its line; a comment or blank lines before it pass (review B-F4)', () => {
    const r = W.check(`# Self\n\nQuillmark is an app for long notes, nothing more.\n\n${WORLD}\n${CODE}`);
    assert.equal(r.status, 1, `W11 refused\n${r.text}`);
    assert.deepEqual(errorsOf(r), ['error: self.md: its world is not its first section: line 3 says something before it; move it under the world or after it, situate the project in its world before its code (supervisor.md, Drafting the Self)'], `W11 the line named\n${r.out}`);
    const list = W.check(`# Self\n\n- a list item first\n\n${WORLD}\n${CODE}`);
    assert.equal(list.status, 1, `W11 a list item before it fails too\n${list.text}`);
    for (const text of [`# Self\n\n<!-- drafted 2026-12-04 -->\n\n\n${WORLD}\n${CODE}`, `# Self\n\n\n\n${WORLD}\n${CODE}`]) {
      const ok = W.check(text);
      assert.equal(ok.status, 0, `W11 passes\n${text}\n${ok.text}`);
    }
  });
  await t('W12 a setext world heading, a label wrapped onto the next line and labels in table rows pass; a setext code section first fails (review A)', () => {
    for (const text of [
      GOOD.replace('## Its world\n', 'Its world\n---------\n'),
      GOOD.replace(/Enterprise: ([^\n]*)\n/, 'Enterprise:\n$1\n'),
      GOOD.replace(/Enterprise:[^\n]*\n\nScale:[^\n]*\n/, '| Label | What |\n|---|---|\n| Enterprise | Quillmark, the company, and its app |\n| Scale: | mid, one small company |\n'),
    ]) {
      const r = W.check(text);
      assert.equal(r.status, 0, `W12 passes\n${text}\n${r.text}`);
    }
    const setextCode = W.check(`# Self\n\nWhat it makes\n-------------\n\nIt makes notes. Its part is [the app](../../../app/).\n\n${WORLD}`);
    assert.deepEqual(errorsOf(setextCode), [`error: self.md: ${NOT_WORLD}`], `W12 a setext code section first is not its world\n${setextCode.out}`);
    const blankAfter = W.check(GOOD.replace(/Enterprise: ([^\n]*)\n/, 'Enterprise:\n\n$1\n'));
    assert.match(errorsOf(blankAfter).join('\n'), /names no enterprise/, `W12 a value after a blank line is no value\n${blankAfter.out}`);
  });
  await t('W6 a part error is said alone: the world is judged once the contract holds', () => {
    const r = W.check(GOOD.replace('](../../../app/)', '](../../../gone/)').replace(/Scale:[^\n]*\n/, ''));
    assert.equal(r.status, 1, `W6 refused\n${r.text}`);
    assert.deepEqual(errorsOf(r).map((l) => /points to nothing/.test(l)), [true], `W6 only the part's error\n${r.out}`);
  });
  await t('W7 a Self on main written before the rule still validates and raises no self-drift', () => {
    const old = '# Self\n\nQuillmark is an app for long notes. Its part is [the app](../../../app/).\n';
    W.onMain({ [SELF]: old });
    const v = W.run(['validate']);
    assert.doesNotMatch(v.text, /self\.md/, `W7 validate says nothing of self.md\n${v.text}`);
    const m = JSON.parse(W.run(['metrics', '--json']).out);
    assert.deepEqual(m.findings.filter((f) => f.kind === 'self-drift'), [], 'W7 no self-drift');
  });
  await t('W8 chore pr refuses a draft that describes only its code, and pushes one that situates it', () => {
    const w = path.join(W.old, '.worktrees', 'chore-self');
    const s = W.run(['chore', 'start', 'self']);
    assert.equal(s.status, 0, `W8 chore start\n${s.text}`);
    write(path.join(w, SELF), '# Self\n\nQuillmark is an app for long notes, nothing more. Its part is [the app](../../../app/).\n');
    const r = W.run(['chore', 'pr', 'self', '--title', 'self draft']);
    assert.notEqual(r.status, 0, `W8 refused\n${r.text}`);
    assert.match(r.text, /chore pr: self\.md: its first ## section is not its world/, `W8 why\n${r.text}`);
    assert.equal(W.g(['ls-remote', 'origin', 'refs/heads/chore-self'], W.old), '', 'W8 nothing pushed');
  });
}));

test('W9 the strategy template carries the owner\'s North stars: an outcome for the enterprise, a horizon and a sign of progress, before How it wins', () => {
  const tpl = SRC.match(/const STRATEGY_MD = `([\s\S]*?)`;/)?.[1] ?? '';
  const at = (h) => tpl.indexOf(`\n## ${h}\n`);
  assert.ok(at('Why it exists') > 0 && at('North stars') > at('Why it exists') && at('How it wins, in order') > at('North stars'), 'W9 Why it exists, then North stars, then How it wins');
  const ns = tpl.slice(at('North stars'), at('Who it serves'));
  for (const w of ['owner writes these', 'outcome for the enterprise', 'Horizon:', 'Sign of progress:', 'operating platform']) assert.ok(ns.includes(w), `W9 North stars says "${w}"`);
  assert.match(tpl.slice(at('Why it exists'), at('North stars')), /enterprise or endeavour/, 'W9 Why it exists starts from the enterprise');
});
