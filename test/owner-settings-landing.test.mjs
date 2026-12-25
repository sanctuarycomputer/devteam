// Every owner setting is judged on what actually lands (kit-334). merge compares the owner's
// settings in the tree a PR lands (ownerSettingsLanding: the head's own tree when it holds main,
// main's when the branch never touched settings.md or a kit script, else git merge-tree's result)
// with main's settings now, never the merge base with the head. So a branch that only repeats a key
// or adds a copy of the settings block, cut before the owner changed that key on main, can't put the
// old value back with no answer. check-pr reads the same comparison: bare it warns, and with
// --approved it refuses a change the answer's class doesn't cover.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { ask, chore, editSettings, kitEdit, merge, onMain, SETTINGS, SUP } from './lib/kit-1205-owner-default-drift.mjs';
import { chore as linkChore, dry, ownWords, setup } from './lib/link-approved-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const BLOCK = /```json devteam\s*\n([\s\S]*?)\n```/;
// the settings block's text, edited as text (never re-serialised), in worktree w
const editBlock = (w, fn) => {
  const f = path.join(w, SETTINGS);
  const t = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = t.match(BLOCK);
  fs.writeFileSync(f, t.replace(m[1], () => fn(m[1])));
};
// a key repeated as the block's last line, with this value: JSON.parse keeps the last one
const repeat = (pairs) => (w) => editBlock(w, (b) => b.replace(/\n}$/, () => `,\n${Object.entries(pairs).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}`));
// a copy of the block above it, its fence with a trailing space: the kit reads the first block
const decoy = (w) => {
  const f = path.join(w, SETTINGS);
  const t = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = t.match(BLOCK);
  const i = t.indexOf(m[0]);
  fs.writeFileSync(f, `${t.slice(0, i)}\`\`\`json devteam \n${m[1]}\n\`\`\`\n\nnotes\n\n${t.slice(i)}`);
};
const landedSettings = (F, branch) => {
  const tree = F.g(['merge-tree', '--write-tree', 'origin/main', `origin/${branch}`], F.old).split('\n')[0];
  return JSON.parse(F.g(['show', `${tree}:${SETTINGS}`], F.old).match(BLOCK)[1]);
};
// main with one key per line (onMain re-serialises), the owner's start
const start = (name) => { const F = fleetFixture(name); onMain(F, (j) => { j.alpha = true; }); return F; };

test('A1: a chore that only repeats agent_command, behind the owner\'s change of it on main, is refused, not a revert', () => {
  const F = start('osl-dup');
  try {
    chore(F, 'dup', repeat({ agent_command: 'true' }));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    assert.equal(landedSettings(F, 'chore-dup').agent_command, 'true', 'git lands the branch\'s repeat: the owner\'s value would be reverted');
    const r = merge(F, 'dup');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /changes owner settings: agent_command \(governance-edit\); the owner's answer is needed/);
  } finally { F.done(); }
});

test('A2: a chore that only adds a copy of the block above it, behind the owner\'s change on main, is refused', () => {
  const F = start('osl-decoy');
  try {
    chore(F, 'decoy', decoy);
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const r = merge(F, 'decoy');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /changes owner settings: agent_command \(governance-edit\)/);
  } finally { F.done(); }
});

test('A3: a ticket branch that only repeats agent_command, behind the owner\'s change on main, is refused', () => {
  const F = start('osl-ticket');
  try {
    const { old, g } = F;
    const w = path.join(old, '.worktrees', 'tk');
    g(['worktree', 'add', '-q', '-b', 'ticket/osl-1-dup', w, 'origin/main'], old);
    repeat({ agent_command: 'true' })(w);
    g(['commit', '-qam', 'osl-1-dup'], w);
    g(['push', '-q', 'origin', 'ticket/osl-1-dup'], w);
    g(['worktree', 'remove', '--force', w], old);
    write(path.join(old, 'docs/devteam/run/pr/ticket/osl-1-dup.md'), '# osl-1-dup: x\n\n## One-way doors\n\nNone.\n');
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const r = F.run(old, ['merge', 'osl-1-dup', '--dry-run', '--no-gates'], SUP);
    const text = `${r.out}\n${r.err}`;
    assert.notEqual(r.status, 0, text);
    assert.match(text, /changes owner settings: agent_command \(governance-edit\); the owner's answer is needed/);
  } finally { F.done(); }
});

// owner keys of both classes the fixture can change on main without changing how merge itself runs
const KEYS = {
  gates: [{}, { test: 'echo owner-gate' }],
  worktree_files: [['config/dev.key'], ['config/dev.key', 'config/other.key']],
  ignored_checks: [[], ['lint']],
  agent_command: ['true', 'echo owner'],
  worker_denied_commands: [['git push --force'], ['git push --force', 'git reset --hard']],
  alpha: [true, false],
  usage_command: ['echo usage', 'echo owner-usage'],
  package_name: ['a-pkg', 'owner-pkg'],
};

test('A4: every owner key, of either class, is judged on what lands: each one put back is named, and an answer of neither class covers them', () => {
  const F = start('osl-keys');
  try {
    // main sets each key, then two keys of the supervisor's last, so the owner's later changes are lines
    // of their own, away from the branch's repeats at the block's end (no conflict to hide behind)
    const was = Object.fromEntries(Object.entries(KEYS).map(([k, [v]]) => [k, v]));
    onMain(F, (j) => { Object.assign(j, was); for (const k of ['max_active_tickets', 'max_active_per_component']) { delete j[k]; j[k] = 3; } });
    // the branch repeats each key as main had it
    chore(F, 'keys', repeat(was));
    onMain(F, (j) => { for (const [k, [, v]] of Object.entries(KEYS)) j[k] = v; });
    const none = merge(F, 'keys');
    assert.notEqual(none.status, 0, none.text);
    for (const k of Object.keys(KEYS)) assert.match(none.text, new RegExp(`changes owner settings: [^\\n]*\\b${k} \\((gate-change|governance-edit)\\)`), `names ${k}`);
    const pe = merge(F, 'keys', '--approved', ask(F, 'process-edit'));
    assert.notEqual(pe.status, 0, 'an answer of neither class covers what is put back');
    assert.match(pe.text, /is a process-edit question; changing [^\n]*gates \(gate-change\)[^\n]* needs an answered (gate-change or governance-edit|governance-edit or gate-change) question/);
  } finally { F.done(); }
});

test('A5: a branch that leaves settings.md alone, behind the owner\'s change on main, is not read as changing it', () => {
  const F = start('osl-clean');
  try {
    chore(F, 'clean', (w) => write(path.join(w, 'docs/devteam/project/notes.md'), 'a note\n'));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const r = merge(F, 'clean');
    assert.equal(r.status, 0, r.text);
    assert.doesNotMatch(r.text, /owner settings/);
  } finally { F.done(); }
});

test('A6: a branch that edits settings.md elsewhere, behind the owner\'s change on main, lands main\'s value and is not read as changing it', () => {
  const F = start('osl-other');
  try {
    chore(F, 'other', (w) => editBlock(w, (b) => b.replace(/\n}$/, ',\n  "stale_after_minutes": 45\n}')));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    assert.equal(landedSettings(F, 'chore-other').agent_command, 'echo owner');
    const r = merge(F, 'other');
    assert.equal(r.status, 0, r.text);
    assert.doesNotMatch(r.text, /owner settings/);
  } finally { F.done(); }
});

test('A7: an up-to-date branch that changes an owner key is refused without an answer and merges with one, as before', () => {
  const F = start('osl-honest');
  try {
    chore(F, 'honest', (w) => editBlock(w, (b) => b.replace('"agent_command": "true"', '"agent_command": "echo branch"')));
    const none = merge(F, 'honest');
    assert.notEqual(none.status, 0, none.text);
    assert.match(none.text, /changes owner settings: agent_command \(governance-edit\); the owner's answer is needed/);
    const ok = merge(F, 'honest', '--approved', ask(F, 'governance-edit'));
    assert.equal(ok.status, 0, ok.text);
  } finally { F.done(); }
});

test('A8: a branch whose settings.md does not merge cleanly onto main is refused, saying so', () => {
  const F = start('osl-conflict');
  try {
    chore(F, 'conflict', (w) => editBlock(w, (b) => b.replace('"agent_command": "true"', '"agent_command": "echo branch"')));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const r = merge(F, 'conflict', '--approved', ask(F, 'governance-edit'));
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /owner settings: \S+ does not merge cleanly onto main, so the owner settings it would land can't be read; merge main into the branch/);
  } finally { F.done(); }
});

test('A9: under merge_method rebase, a branch behind main that touches settings.md is refused; one that leaves it alone is not', () => {
  const F = start('osl-rebase');
  try {
    onMain(F, (j) => { j.merge_method = 'rebase'; });
    chore(F, 'rb-dup', repeat({ agent_command: 'true' }));
    chore(F, 'rb-clean', (w) => write(path.join(w, 'docs/devteam/project/notes.md'), 'a note\n'));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const r = merge(F, 'rb-dup', '--approved', ask(F, 'governance-edit'));
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /owner settings: merge_method is rebase, and this branch doesn't contain main's tip and changes settings\.md or the kit's scripts[^\n]*; rebase it onto main/);
    const c = merge(F, 'rb-clean');
    assert.doesNotMatch(c.text, /owner settings|merge_method is rebase/);
  } finally { F.done(); }
});

test('A10: check-pr reads the same comparison: bare it warns and exits 0, with --approved it refuses a class that does not cover the change', () => {
  const F = start('osl-checkpr');
  try {
    chore(F, 'cp', repeat({ agent_command: 'true' }));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const body = path.join(F.old, 'docs/devteam/run/pr/chore-cp.md');
    const cp = (...extra) => { const r = F.run(F.old, ['check-pr', '--head-ref', 'chore-cp', '--sha', 'origin/chore-cp', '--title', 'chore-cp: x', '--body-file', body, ...extra], SUP); return { status: r.status, text: `${r.out}\n${r.err}` }; };
    const bare = cp();
    assert.equal(bare.status, 0, bare.text);
    assert.match(bare.text, /warn: changes owner settings: agent_command \(governance-edit\); merge needs the owner's answer/);
    const gc = cp('--approved', ask(F, 'gate-change'));
    assert.notEqual(gc.status, 0, gc.text);
    assert.match(gc.text, /is a gate-change question; changing agent_command \(governance-edit\) needs an answered governance-edit question/);
    const gov = cp('--approved', ask(F, 'governance-edit'));
    assert.equal(gov.status, 0, gov.text);
    assert.doesNotMatch(gov.text, /owner settings/);
  } finally { F.done(); }
});

test('A11: under merge_method rebase, an up-to-date branch that changes an owner key lands its head: refused without an answer, merges with one', () => {
  const F = start('osl-rb-head');
  try {
    onMain(F, (j) => { j.merge_method = 'rebase'; });
    chore(F, 'rb-head', (w) => editBlock(w, (b) => b.replace('"agent_command": "true"', '"agent_command": "echo branch"')));
    const none = merge(F, 'rb-head');
    assert.notEqual(none.status, 0, none.text);
    assert.match(none.text, /changes owner settings: agent_command \(governance-edit\); the owner's answer is needed/);
    const ok = merge(F, 'rb-head', '--approved', ask(F, 'governance-edit'));
    assert.doesNotMatch(ok.text, /owner settings/, ok.text);
  } finally { F.done(); }
});

test('A12: under merge_method rebase, a repeat hidden behind a merge of main is refused: a rebase drops the merge and replays the repeat', () => {
  const F = start('osl-rb-merge');
  try {
    onMain(F, (j) => { j.merge_method = 'rebase'; });
    chore(F, 'rb-merge', repeat({ agent_command: 'true' }));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    // the branch merges main, taking main's settings.md whole
    const { old, g } = F;
    const w = path.join(old, '.worktrees', 'rbm');
    g(['fetch', '-q', 'origin'], old);
    g(['worktree', 'add', '-q', '-b', 'rbm-local', w, 'origin/chore-rb-merge'], old);
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'merge', '-q', '--no-ff', '-X', 'theirs', '-m', 'merge main', 'origin/main'], w);
    fs.writeFileSync(path.join(w, SETTINGS), g(['show', `origin/main:${SETTINGS}`], old) + '\n');
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--amend', '-a', '--no-edit'], w);
    g(['push', '-q', 'origin', 'HEAD:chore-rb-merge'], w);
    g(['worktree', 'remove', '--force', w], old);
    const r = merge(F, 'rb-merge', '--approved', ask(F, 'governance-edit'));
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /owner settings: merge_method is rebase and this branch has merge commits since main/);
  } finally { F.done(); }
});

test('A13: a kit change behind main is read from the tree that lands: an owner default it moves is still the owner\'s', () => {
  const F = fleetFixture('osl-drift');
  try {
    onMain(F, (j) => { delete j.alpha; j.max_active_tickets = 3; });
    chore(F, 'drift', kitEdit('\n  alpha: true,\n', '\n  alpha: false,\n'));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const r = merge(F, 'drift', '--approved', ask(F, 'gate-change'));
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /changing alpha's default changes from true to false, and settings\.md leaves it unset \(governance-edit\) needs an answered/);
    assert.doesNotMatch(r.text, /agent_command/, 'main\'s own change is not the branch\'s');
  } finally { F.done(); }
});

test('A14: a settings block that does not parse in what lands is refused, saying so', () => {
  const F = start('osl-badjson');
  try {
    chore(F, 'badjson', (w) => editBlock(w, (b) => b.replace(/\n}$/, ',\n}')));
    const r = merge(F, 'badjson', '--approved', ask(F, 'governance-edit'));
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /settings\.md: the json devteam block is not valid JSON in what this PR lands/);
  } finally { F.done(); }
});

test('A15: a gate addition is judged on what lands: one that puts back the owner\'s edit of a gate main has is refused; a plain one still merges', () => {
  const F = start('osl-gate');
  try {
    onMain(F, (j) => { j.gates = { lint: 'true' }; });
    // a copy of the block above it, with main's gates as they were plus a new one: the head alone reads as an addition
    chore(F, 'gate-decoy', (w) => {
      const f = path.join(w, SETTINGS);
      const t = cliRead(fs.readFileSync, fs, f, 'utf8');
      const m = t.match(BLOCK);
      const j = JSON.parse(m[1]);
      j.gates = { ...j.gates, extra: 'true' };
      const i = t.indexOf(m[0]);
      fs.writeFileSync(f, `${t.slice(0, i)}\`\`\`json devteam \n${JSON.stringify(j, null, 2)}\n\`\`\`\n\nnotes\n\n${t.slice(i)}`);
    });
    onMain(F, (j) => { j.gates.lint = 'echo owner'; });
    assert.equal(landedSettings(F, 'chore-gate-decoy').gates.lint, 'true', 'git lands the copy: the owner\'s gate edit would be put back');
    const r = merge(F, 'gate-decoy');
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /changes owner settings: gates \(gate-change\) \(gates: it changes lint; only adding a gate is the supervisor's\)/);
    assert.doesNotMatch(r.text, /adds gate/);
    // a plain addition, behind an owner change elsewhere, lands main's gates and the new one: still the supervisor's
    chore(F, 'gate-plain', (w) => editBlock(w, (b) => b.replace('"lint": "echo owner"', '"lint": "echo owner",\n    "extra": "true"')));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const p = merge(F, 'gate-plain');
    assert.equal(p.status, 0, p.text);
    assert.match(p.text, /adds gate extra and leaves main's as they are/);
  } finally { F.done(); }
});

// git on PATH for the kit, that runs the real git for all but merge-tree, which fails (exit 128, not
// a conflict), or that says it is 2.37 and has no --write-tree (exit 129, git's unknown option)
const standInGit = (F, mode) => {
  const real = process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'git')).find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } });
  const bin = path.join(F.base, `git-${mode}`, 'bin');
  write(path.join(bin, 'git'), [
    '#!/bin/sh',
    ...(mode === 'old' ? ['[ "$1" = --version ] && { echo "git version 2.37.0"; exit 0; }'] : []),
    'for a in "$@"; do [ "$a" = merge-tree ] && { echo "fatal: stand-in merge-tree" >&2; exit ' + (mode === 'old' ? 129 : 128) + '; }; done',
    `exec "${real}" "$@"`,
    '',
  ].join('\n'));
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  return { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
};

test('A16: when merge-tree fails other than by a conflict, or git is older than 2.38, merge refuses: never read as main\'s settings landing', () => {
  const F = start('osl-gitfail');
  try {
    chore(F, 'gf', repeat({ agent_command: 'true' }));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const q = ask(F, 'governance-edit');
    for (const [mode, re] of [['fail', /owner settings: git merge-tree --write-tree [^\n]*so the kit can't tell which owner settings this PR lands/], ['old', /owner settings: git 2\.37\.0 has no merge-tree --write-tree \(it needs 2\.38\)/]]) {
      const r = F.run(F.old, ['merge', '--chore', 'gf', '--dry-run', '--approved', q], standInGit(F, mode));
      const text = `${r.out}\n${r.err}`;
      assert.notEqual(r.status, 0, `${mode}: ${text}`);
      assert.match(text, re, mode);
    }
  } finally { F.done(); }
});

test('A17: check-pr --approved on a branch that does not merge cleanly onto main exits 1, saying so; bare it warns', () => {
  const F = start('osl-cpconflict');
  try {
    chore(F, 'cpc', (w) => editBlock(w, (b) => b.replace('"agent_command": "true"', '"agent_command": "echo branch"')));
    onMain(F, (j) => { j.agent_command = 'echo owner'; });
    const body = path.join(F.old, 'docs/devteam/run/pr/chore-cpc.md');
    const cp = (...extra) => { const r = F.run(F.old, ['check-pr', '--head-ref', 'chore-cpc', '--sha', 'origin/chore-cpc', '--title', 'chore-cpc: x', '--body-file', body, ...extra], SUP); return { status: r.status, text: `${r.out}\n${r.err}` }; };
    const re = /owner settings: \S+ does not merge cleanly onto main, so the owner settings it would land can't be read/;
    const a = cp('--approved', ask(F, 'governance-edit'));
    assert.equal(a.status, 1, a.text);
    assert.match(a.text, re);
    const bare = cp();
    assert.equal(bare.status, 0, bare.text);
    assert.match(bare.text, new RegExp(`warn: ${re.source}`));
  } finally { F.done(); }
});

// kit-1442: one owner answer covers one class. A PR whose owner-settings changes span two or more
// classes is refused under --approved (merge and check-pr), saying to split it into one PR per class;
// a repo link line's class never lets an answer cover a key of another class beside it.
const SPLIT = /changes owner settings of two or more classes: agent_command \(governance-edit\), ignored_checks \(gate-change\); one answer covers one class, so split this into one PR per class \(governance-edit, gate-change\), each with the owner's answer of its class/;
const twoClass = (w) => editSettings(w, (j) => { j.agent_command = 'echo branch'; j.ignored_checks = ['lint']; });
const checkPr = (F, slug, ...extra) => { const body = path.join(F.old, `docs/devteam/run/pr/chore-${slug}.md`); const r = F.run(F.old, ['check-pr', '--head-ref', `chore-${slug}`, '--sha', `origin/chore-${slug}`, '--title', `chore-${slug}: x`, '--body-file', body, ...extra], SUP); return { status: r.status, text: `${r.out}\n${r.err}` }; };
// a repo link answer asked in the supervisor's own words (no link act yet), and a chore that lands
// that link change by hand beside an agent_command change
const linkMix = (name) => {
  const T = setup(name);
  const q = ownWords(T, { link: 'console', field: 'gates', value: { test: 'true' } }, 'gate-change');
  T.yes(q);
  linkChore(T, 'mix', (wt) => editSettings(wt, (j) => { j.links.console.gates = { test: 'true' }; j.agent_command = 'echo branch'; }));
  return { T, q };
};
const LINKMIX = (q) => new RegExp(`${q} is a gate-change question; changing agent_command \\(governance-edit\\) needs an answered governance-edit question`);

test('A18: a PR changing a governance-edit key and a gate-change key is refused under an answer of either class, saying to split it', () => {
  const F = fleetFixture('osl-twoclass');
  try {
    chore(F, 'two', twoClass);
    const rs = ['governance-edit', 'gate-change'].map((cls) => merge(F, 'two', '--approved', ask(F, cls)));
    assert.deepEqual(rs.map((r) => r.status !== 0), [true, true], `each answer covers only its own class:\n${rs.map((r) => r.text).join('\n')}`);
    for (const r of rs) assert.match(r.text, SPLIT);
  } finally { F.done(); }
});

test('A19: each one-class half of that PR merges with its own class\'s answer', () => {
  const F = fleetFixture('osl-halves');
  try {
    chore(F, 'gov', (w) => editSettings(w, (j) => { j.agent_command = 'echo branch'; }));
    chore(F, 'gc', (w) => editSettings(w, (j) => { j.ignored_checks = ['lint']; }));
    const gov = merge(F, 'gov', '--approved', ask(F, 'governance-edit'));
    assert.equal(gov.status, 0, gov.text);
    const gc = merge(F, 'gc', '--approved', ask(F, 'gate-change'));
    assert.equal(gc.status, 0, gc.text);
  } finally { F.done(); }
});

test('A20: without an answer, a two-class PR is told it needs one PR per class', () => {
  const F = fleetFixture('osl-twonone');
  try {
    chore(F, 'two', twoClass);
    const r = merge(F, 'two');
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /changes owner settings: agent_command \(governance-edit\), ignored_checks \(gate-change\); the owner's answer is needed for each class: split this into one PR per class \(governance-edit, gate-change\), each with --approved <qid> of its class/);
  } finally { F.done(); }
});

test('A21: check-pr --approved refuses a two-class PR as merge does', () => {
  const F = fleetFixture('osl-cptwo');
  try {
    chore(F, 'cp2', twoClass);
    const gov = checkPr(F, 'cp2', '--approved', ask(F, 'governance-edit'));
    assert.equal(gov.status, 1, gov.text);
    assert.match(gov.text, SPLIT);
  } finally { F.done(); }
});

test('A22: bare check-pr warns a two-class PR that merge needs one PR per class, and exits 0', () => {
  const F = fleetFixture('osl-cpbare');
  try {
    chore(F, 'cpb', twoClass);
    const bare = checkPr(F, 'cpb');
    assert.equal(bare.status, 0, bare.text);
    assert.match(bare.text, /warn: changes owner settings: agent_command \(governance-edit\), ignored_checks \(gate-change\); merge needs the owner's answer for each class: split this into one PR per class \(governance-edit, gate-change\), each with --approved <qid> of its class/);
  } finally { F.done(); }
});

test('A23: a repo link answer of one class, with no link act yet, does not cover an owner key of the other class landing beside the link', () => {
  const { T, q } = linkMix('osl-linkmix');
  try {
    const r = dry(T, 'mix', q);
    assert.notEqual(r.status, 0, `the gate-change answer lands agent_command: ${r.text}`);
    assert.match(r.text, LINKMIX(q));
  } finally { T.done(); }
});

test('A24: check-pr --approved refuses the same link mix', () => {
  const { T, q } = linkMix('osl-cplinkmix');
  try {
    const body = path.join(T.old, 'docs/devteam/run/pr/chore-mix.md');
    const r = T.run(['check-pr', '--head-ref', 'chore-mix', '--sha', 'origin/chore-mix', '--title', 'chore-mix: registry', '--body-file', body, '--approved', q]);
    const text = `${r.out}\n${r.err}`;
    assert.equal(r.status, 1, text);
    assert.match(text, LINKMIX(q));
  } finally { T.done(); }
});

test('A25: a chore that adds a gate beside a governance-edit key is one class, for merge and check-pr alike', () => {
  const F = fleetFixture('osl-gateadd');
  try {
    chore(F, 'ga', (w) => editSettings(w, (j) => { j.gates = { ...(j.gates ?? {}), extra: 'true' }; j.agent_command = 'echo branch'; }));
    const q = ask(F, 'governance-edit');
    const m = merge(F, 'ga', '--approved', q);
    assert.equal(m.status, 0, m.text);
    assert.match(m.text, /adds gate extra and leaves main's as they are/);
    const cp = checkPr(F, 'ga', '--approved', q);
    assert.equal(cp.status, 0, `check-pr takes the gate addition out as merge does: ${cp.text}`);
    assert.doesNotMatch(cp.text, /owner settings/);
  } finally { F.done(); }
});
