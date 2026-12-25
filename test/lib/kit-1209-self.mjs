// kit-1209: test/self.test.mjs's shared code, for its files (test/self.test.mjs, test/self.names.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: its listed chunks, exported.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, kit as KIT, write } from './kit.mjs';
import { fixture, SUP } from './next-step-fixture.mjs';
import { cliRead } from './cli-source.mjs';

export const P = 'docs/devteam/project';
export const SELF = `${P}/self.md`;
export const STRAT = `${P}/strategy.md`;
export const world2 = (f) => cliRead(fs.readFileSync, fs, new URL(`../fixtures/world2/${f}`, import.meta.url), 'utf8');
// the plain self.md (self@2) and its strategy; version 1's self.md
export const SELF_MD = world2('self.md');
export const STRATEGY = world2('strategy.md');
// the paths the plain self.md's parts link (cases.json's, its docs/ the fixture's docs/devteam/), and version 1's, as files on main
export const PARTS = Object.fromEntries(JSON.parse(world2('cases.json')).paths.map((p) => [`docs/devteam/${p.slice('docs/'.length)}`, 'x\n']));
export const SRC = cliRead(fs.readFileSync, fs, path.join(KIT, 'scripts', 'devteam.mjs'), 'utf8');

// A fixture project: main holds strategy (null: init's template), self.md (null: none) and the
// parts' files; a gh on PATH answers `gh repo view acme/quillmark` with the visibility set (unknown, or
// any other repo: it fails).
export function proj(name, { strategy = STRATEGY, self = SELF_MD, files = PARTS, visibility = 'unknown' } = {}) {
  const F = fixture(name);
  const { old, g } = F;
  const bin = path.join(F.base, 'bin');
  const visFile = path.join(F.base, 'visibility');
  // while this file exists gh hangs, as a slow or offline gh does
  const slowFile = path.join(F.base, 'slow');
  // origin reads as a GitHub repo (as the kit asks gh about it by name), and git still reaches the bare one
  g(['config', `url.${F.org}.insteadOf`, 'https://github.com/acme/quillmark.git'], old);
  g(['remote', 'set-url', 'origin', 'https://github.com/acme/quillmark.git'], old);
  write(path.join(bin, 'gh'), `#!/bin/sh\nif [ -e '${slowFile}' ]; then exec sleep 30; fi\ncase "$*" in *acme/quillmark*) ;; *) exit 1 ;; esac\nif [ "$1 $2" = "repo view" ] && [ -s '${visFile}' ]; then cat '${visFile}'; exit 0; fi\nexit 1\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const setVisibility = (v) => fs.writeFileSync(visFile, v === 'unknown' ? '' : `${v.toUpperCase()}\n`);
  const setSlow = (on) => (on ? fs.writeFileSync(slowFile, '') : fs.rmSync(slowFile, { force: true }));
  setVisibility(visibility);
  const ENV = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const run = (args, env = ENV) => { const r = F.run(old, args, env); return { status: r.status, out: r.out, err: r.err, text: `${r.out}\n${r.err}` }; };
  const ok = (args) => { const r = run(args); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r.out; };
  const onMain = (changes, msg = 'main') => {
    for (const [rel, text] of Object.entries(changes)) {
      if (text === null) fs.rmSync(path.join(old, rel), { recursive: true, force: true });
      else write(path.join(old, rel), text);
    }
    g(['add', '-A'], old);
    g(['commit', '-qm', msg, '--allow-empty'], old);
    g(['push', '-q', 'origin', 'main'], old);
  };
  onMain({ ...(strategy === null ? {} : { [STRAT]: strategy }), ...(self === null ? {} : { [SELF]: self }), ...files }, 'fixture');
  const blob = (rel) => g(['rev-parse', `origin/main:${rel}`], old);
  // a chore whose worktree change(w) edits; its head, or null when chore pr refused
  const chorePr = (slug, change, more = [], env = ENV) => {
    const w = path.join(old, '.worktrees', `chore-${slug}`);
    if (!fs.existsSync(w)) ok(['chore', 'start', slug]);
    change(w);
    const r = run(['chore', 'pr', slug, '--title', `${slug} draft`, ...more], env);
    return { ...r, w, sha: () => g(['rev-parse', 'HEAD'], w), pushed: () => g(['ls-remote', 'origin', `refs/heads/chore-${slug}`], old) !== '' };
  };
  // any branch (plan/<f>, ticket/<id>, a refactor's chore) carrying changes, pushed, with its PR file
  const branchOf = (branch, change) => {
    const w = path.join(old, '.worktrees', branch.replace('/', '-'));
    g(['worktree', 'add', '-q', '-b', branch, w, 'origin/main'], old);
    change(w);
    g(['add', '-A'], w);
    g(['commit', '-qm', branch], w);
    g(['push', '-q', 'origin', branch], w);
    write(path.join(old, 'docs/devteam/run/pr', `${branch}.md`), `# ${branch.replace('/', '-')}: x\n\n## One-way doors\n\nNone.\n`);
    return g(['rev-parse', 'HEAD'], w);
  };
  const body = path.join(F.base, 'pr-body.md');
  write(body, 'x\n\n## One-way doors\n\nNone.\n');
  const checkPr = (headRef, sha) => run(['check-pr', '--head-ref', headRef, '--sha', sha, '--title', `${headRef}: x`, '--body-file', body]);
  const findings = (kind) => json(ok(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const rmPath = (w, rel) => fs.rmSync(path.join(w, rel), { recursive: true, force: true });
  return { ...F, run, ok, onMain, blob, chorePr, branchOf, checkPr, findings, setVisibility, setSlow, rmPath, ENV };
}

// the live log's lines (none yet: no folder)
export const logLines = (W) => { const d = path.join(W.old, 'docs/devteam/run/log'); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []; };
// Each check is a subtest of its fixture's test, so one red check leaves the next to run (and be
// seen red on its own).
export const withProject = (name, opts, body) => async (t) => {
  const W = proj(name, opts);
  try { await body(W, (title, fn) => t.test(title, fn)); } finally { W.done(); }
};


