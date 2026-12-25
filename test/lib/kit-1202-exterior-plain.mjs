// kit-1202: what exterior-plain's test files share; each importer is its own process and gets its own copy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkExterior as refCheckExterior, headings as refHeadings } from '../fixtures/world2/check.mjs';
import { json, line, write } from './kit.mjs';
import { fixture, SUP } from './next-step-fixture.mjs';
import { cliRead } from './cli-source.mjs';

const FROM = new URL('../exterior-plain.test.mjs', import.meta.url).href;

const P = 'docs/devteam/project';
const SELF = `${P}/self.md`;
const STRAT = `${P}/strategy.md`;
const EXT = `${P}/exterior.md`;
const world2 = (f) => cliRead(fs.readFileSync, fs, new URL(`./fixtures/world2/${f}`, FROM), 'utf8');
const W2 = JSON.parse(world2('cases.json'));
const PKG = JSON.stringify(W2.package);
const PARTS = Object.fromEntries(W2.paths.map((p) => [`docs/devteam/${p.slice('docs/'.length)}`, 'x\n']));
const EXTERIOR = world2('exterior.md');
const CASES = W2.cases.filter((c) => c.doc === 'exterior');
const allowed = { names: `${world2('strategy.md')}\n${Object.keys(W2.package.dependencies).join('\n')}`, words: `${world2('strategy.md')}\n${PKG}` };
// today, and each real date of a text moved by as many days as today is past cases.json's
const TODAY = new Date().toISOString().slice(0, 10);
const DAY = 86400000;
const SHIFT = Math.round((Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${W2.today}T00:00:00Z`)) / DAY);
const realDay = (d) => { const t = new Date(`${d}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d; };
const shifted = (text) => text.replace(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g, (d) => (realDay(d) ? new Date(Date.parse(`${d}T00:00:00Z`) + SHIFT * DAY).toISOString().slice(0, 10) : d));
// The wording a refused heading's line takes: "(a ### heading)" only where text heads an entry with
// it (a level-3 ATX heading), "(a heading)" for any other form or level (kit-933).
const formOf = (text, n) => (refHeadings(text).some((h) => h.level === 3 && h.text === n) ? '(a ### heading)' : '(a heading)');
// what the reference says of a case, as the fixture reads it
const oracle = (c) => refCheckExterior(shifted(world2(c.file)), { today: TODAY, visibility: c.visibility, allowed });

function proj(name, { strategy = world2('strategy.md'), self = world2('self.md'), exterior = null, files = PARTS, visibility = 'public' } = {}) {
  const F = fixture(name);
  const { old, g } = F;
  const bin = path.join(F.base, 'bin');
  const visFile = path.join(F.base, 'visibility');
  g(['config', `url.${F.org}.insteadOf`, 'https://github.com/acme/quillmark.git'], old);
  g(['remote', 'set-url', 'origin', 'https://github.com/acme/quillmark.git'], old);
  const ghLog = path.join(F.base, 'gh.log');
  write(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" >> '${ghLog}'\ncase "$*" in *acme/quillmark*) ;; *) exit 1 ;; esac\nif [ "$1 $2" = "repo view" ] && [ -s '${visFile}' ]; then cat '${visFile}'; exit 0; fi\nexit 1\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const setVisibility = (v) => fs.writeFileSync(visFile, v === 'unknown' ? '' : `${v.toUpperCase()}\n`);
  setVisibility(visibility);
  const ENV = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const run = (args, cwd = old, env = ENV) => { const r = F.run(cwd, args, env); return { status: r.status, out: r.out, err: r.err, text: `${r.out}\n${r.err}` }; };
  const ok = (args, cwd = old) => { const r = run(args, cwd); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r.out; };
  const onMain = (changes, msg = 'main') => {
    for (const [rel, text] of Object.entries(changes)) {
      if (text === null) fs.rmSync(path.join(old, rel), { recursive: true, force: true });
      else write(path.join(old, rel), text);
    }
    g(['add', '-A'], old);
    g(['commit', '-qm', msg, '--allow-empty'], old);
    g(['push', '-q', 'origin', 'main'], old);
    return g(['rev-parse', 'HEAD'], old);
  };
  onMain({ [STRAT]: strategy, ...(self === null ? {} : { [SELF]: self }), ...(exterior === null ? {} : { [EXT]: exterior }), 'package.json': PKG, ...files }, 'fixture');
  const blob = (rel) => g(['rev-parse', `origin/main:${rel}`], old);
  const wts = new Map();
  // a chore branch off main, its files changed by change(w), committed and pushed; its head
  const commitOn = (slug, change, msg = slug) => {
    const w = path.join(old, '.worktrees', `chore-${slug}`);
    if (!wts.has(slug)) { g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], old); wts.set(slug, w); }
    change(w);
    g(['add', '-A'], w);
    g(['commit', '-qm', msg, '--allow-empty'], w);
    g(['push', '-qf', 'origin', `chore-${slug}`], w);
    write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
    return g(['rev-parse', 'HEAD'], w);
  };
  const wtOf = (slug) => path.join(old, '.worktrees', `chore-${slug}`);
  // chore pr on a chore whose worktree change(w) edits (chore start first when new)
  const chorePr = (slug, change, more = []) => {
    const w = wtOf(slug);
    if (!fs.existsSync(w)) ok(['chore', 'start', slug]);
    change(w);
    const r = run(['chore', 'pr', slug, '--title', `${slug} draft`, ...more]);
    return { ...r, w, pushed: () => g(['ls-remote', 'origin', `refs/heads/chore-${slug}`], old) !== '' };
  };
  const body = path.join(F.base, 'pr-body.md');
  write(body, 'x\n\n## One-way doors\n\nNone.\n');
  const checkPr = (headRef, sha) => run(['check-pr', '--head-ref', headRef, '--sha', sha, '--title', `${headRef}: x`, '--body-file', body]);
  // an exterior-change question pinning the draft on chore-<slug>, answered by the owner
  let n = 0, origin = null;
  const askAbout = (slug, answer = 'yes') => {
    origin ??= ok(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test questions came from']).split('\n')[0].trim();
    const q = ok(['ask', '--question', `Approve this exterior (${++n})?`, '--recommendation', 'yes', '--stake', '3', '--urgency', '2', '--new-because', 'the test asks again', '--class', 'exterior-change', '--reasons', 'owner-only', '--links', JSON.stringify([{ title: 'The exterior', path: EXT, ref: `chore-${slug}` }]), '--approves', `chore-${slug}`, '--from', origin]).trim();
    F.ok(old, ['answer', q, answer]);
    return q;
  };
  // merge chore-<slug> into main as merge does (--no-ff), or squashed
  const land = (slug, { squash = false } = {}) => {
    g(['fetch', '-q', 'origin'], old);
    if (squash) { g(['merge', '-q', '--squash', `chore-${slug}`], old); g(['commit', '-qm', `chore-${slug} (squashed)`], old); }
    else g(['merge', '-q', '--no-ff', `chore-${slug}`, '-m', `merge chore-${slug}`], old);
    g(['push', '-q', 'origin', 'main'], old);
  };
  const findings = (kinds, cwd = old) => json(ok(['metrics', '--json'], cwd)).findings.filter((f) => kinds.includes(f.kind));
  const record = (v) => write(path.join(old, 'docs/devteam/run/repo-visibility.json'), JSON.stringify({ visibility: v, at: new Date().toISOString() }));
  const logLines = () => { const d = path.join(old, 'docs/devteam/run/log'); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []; };
  // the gh calls asking the repo's visibility since the log was last cleared
  const visCalls = () => (fs.existsSync(ghLog) ? cliRead(fs.readFileSync, fs, ghLog, 'utf8').split('\n').filter((l) => l.startsWith('repo view')) : []);
  const clearGh = () => fs.rmSync(ghLog, { force: true });
  // a question line written by hand, as the supervisor's log holds one
  // the owner's answer (an owner command: the fixture's own, with no role)
  const answer = (q, a = 'yes') => F.ok(old, ['answer', q, a]);
  const supLine = (o) => fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ at: new Date().toISOString(), by: 'supervisor', ...o }));
  return { ...F, run, ok, onMain, blob, commitOn, wtOf, chorePr, checkPr, askAbout, land, findings, record, logLines, setVisibility, visCalls, clearGh, supLine, answer, ENV };
}
const withProject = (name, opts, body) => async (t) => {
  const W = proj(name, opts);
  try { await body(W, (title, fn) => t.test(title, fn)); } finally { W.done(); }
};
const lines = (text, kind) => [...text.matchAll(new RegExp(`^${kind}: (.*)$`, 'gm'))].map((m) => m[1]);

// kit-1202: P2's check over the cases given (the original's body): each part of P2 runs its slice on its
// own project.
async function p2Cases(W, check, cases) {
  await check('P2 exterior check: errors and refused headings as errors, exit 1 only with one; dated sources, held words and hosts as warnings', () => {
    for (const c of cases) {
      W.setVisibility(c.visibility);
      write(path.join(W.old, EXT), shifted(world2(c.file)));
      const o = oracle(c);
      const r = W.run(['exterior', 'check']);
      const errs = [...r.out.matchAll(/^error: exterior\.md: (.*)$/gm)].map((m) => m[1]);
      const warns = [...r.out.matchAll(/^warn: exterior\.md: (.*)$/gm)].map((m) => m[1]);
      assert.deepEqual(errs.slice(0, o.errors.length), o.errors, `P2 exterior check's errors on ${c.file}\n${r.out}`);
      assert.equal(errs.length, o.errors.length + o.refused.length, `P2 exterior check's error lines on ${c.file}\n${r.out}`);
      o.refused.forEach((n, i) => assert.ok(errs[o.errors.length + i].startsWith(`"${n}" ${formOf(shifted(world2(c.file)), n)} `), `P2 ${c.file} refuses "${n}" as ${formOf(shifted(world2(c.file)), n)}\n${r.out}`));
      assert.deepEqual(warns.slice(0, o.warnings.length), o.warnings, `P2 exterior check's warnings on ${c.file}\n${r.out}`);
      const held = [...o.held.map((w) => `"${w}" (word)`), ...o.hosts.map((h) => `"${h}" (link host)`)];
      assert.deepEqual(warns.slice(o.warnings.length).map((w) => w.replace(/ is in neither.*$/, '')), held, `P2 ${c.file} holds each word and host\n${r.out}`);
      assert.equal(r.status, o.errors.length + o.refused.length ? 1 : 0, `P2 exterior check's exit on ${c.file}\n${r.out}`);
    }
    fs.rmSync(path.join(W.old, EXT));
  });
}

export { allowed, CASES, EXT, EXTERIOR, formOf, lines, oracle, P, p2Cases, SELF, shifted, STRAT, W2, withProject, world2 };
