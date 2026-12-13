// kit-1209: test/recurring-registry.landing.test.mjs's shared code, for its files (test/recurring-registry.landing.test.mjs, test/recurring-registry.landing.records.test.mjs, test/recurring-registry.landing.record.test.mjs, test/recurring-registry.landing.planted.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: its listed chunks, exported.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { multiFixture, write, json, review } from './kit.mjs';
import { SUP, JOBS, GIT_TIMEOUT } from '../fixtures/recurring-registry/shared.mjs';

// The land path's waits, kept short (final-14 F2): a git the shims hang, or a post-receive that sleeps,
// is killed at LAND_TIMEOUT, which every other git call of the landing still clears by far on a fixture
// repo; POST_SLEEP outlasts it more than twice.
export const LAND_TIMEOUT = '3000';
export const POST_SLEEP = 8;


// A job that never had an answer, as a hook or a moved HEAD would write it.
export const EVIL = '{"evil":{"kind":"check","title":"Evil","what":"x","every":"1h","run":"echo evil"}}';
// The commands that write it at the jobs file of the checkout git runs in, as a commit on HEAD's
// parents (-p … flags in $p), and move HEAD there; $G is the git to run.
export const evilCommit = (p) => `printf '%s\\n' '${EVIL}' > ${JOBS}\n"$G" update-index --add ${JOBS}\nt=$("$G" write-tree)\nc=$("$G" commit-tree ${p} -m 'moved HEAD' "$t")\n"$G" update-ref HEAD "$c"\n`;


// Records in home (links.console.records "home"): a console ticket's records land on home's main
// from home's ticket/<id> (landRecords), ahead of its code. Records never change the jobs (final-11 F1).
export function recordsHome(name) {
  const F = multiFixture(name);
  const links = json(F.okIn(F.old, ['settings'])).links;
  F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links, console: { ...links.console, records: 'home' } } });
  const { old, g } = F;
  const date = (d) => ({ ...process.env, GIT_COMMITTER_DATE: d, GIT_AUTHOR_DATE: d });
  const gd = (args, cwd, d) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: GIT_TIMEOUT, env: date(d) }).trim();
  const text = (r) => ({ status: r.status, text: `${r.out}\n${r.err}` });
  // console's ticket/<id>: the code
  const code = (id) => {
    F.ticket(id);
    const w = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
    write(path.join(w, 'src/main.js'), `${id}\n`);
    g(['add', '-A'], w); g(['commit', '-qm', `${id}: work`], w); g(['push', '-q', 'origin', `ticket/${id}`], w);
    write(path.join(old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
    return g(['rev-parse', 'HEAD'], w);
  };
  // the records on home's ticket/<id> (its worktree rw, already at the history wanted): spec, plan and
  // verification, approved, then a final review naming the code and the records
  const records = (id, rw, codeSha) => {
    const T = path.join(rw, 'docs/devteam/project/tickets', id);
    write(path.join(T, 'spec.md'), '# spec\n'); write(path.join(T, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(T, 'verification.md'), '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n');
    g(['add', '-A'], rw); g(['commit', '-qm', `${id}: records`], rw);
    const rec = g(['rev-parse', 'HEAD'], rw);
    F.okIn(old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    F.okIn(old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    write(path.join(T, 'reviews/final-1.md'), `- Records: ${rec}\n${review('reviewer-b', codeSha)}`);
    g(['add', '-A'], rw); g(['commit', '-qm', `${id}: final review`], rw); g(['push', '-q', '-f', 'origin', `ticket/${id}`], rw);
    return g(['rev-parse', 'HEAD'], rw);
  };
  const mainNow = () => { g(['fetch', '-q', 'origin'], old); return g(['rev-parse', 'origin/main'], old); };
  const jobsAt = (ref) => { try { return JSON.parse(g(['show', `${ref}:${JOBS}`], old)); } catch { return {}; } };
  const done = () => { if (!process.env.DEVTEAM_TEST_KEEP) fs.rmSync(F.base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); };
  return { ...F, gd, text, code, records, mainNow, jobsAt, done };
}

// console's code on its ticket branch, and home's ticket/<id> with the records off home's main
export const recordsReady = (F, id) => {
  const codeSha = F.code(id);
  F.g(['fetch', '-q', 'origin'], F.old);
  const rw = path.join(F.old, '.worktrees', `records-${id}`);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, rw, 'origin/main'], F.old);
  return { codeSha, rw, head: F.records(id, rw, codeSha) };
};
export const RID = 'console-01-a';


// ---- a push killed at the timeout that origin then takes (final-13 F1) ----
// origin's pre-receive outlasts the kit's git timeout (cut to 2 s): the push is killed before
// origin updates the ref, and origin then takes it. The first run says it may have landed; the rerun
// recognises the kit's own landing merge and logs its act once.
export const PRE_SLEEP = 4;
export const PRE_TIMEOUT = '2000';
export const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const slowPreReceive = (origin) => { const hook = path.join(origin, 'hooks', 'pre-receive'); write(hook, `#!/bin/sh\ncat >/dev/null\nexec sleep ${PRE_SLEEP} >/dev/null 2>&1\n`); fs.chmodSync(hook, 0o755); return hook; };
// until the bare origin's branch is no longer at `from` (or 40 s pass); returns where it is
export const refMoves = (origin, branch, from) => {
  const at = () => execFileSync('git', ['rev-parse', `refs/heads/${branch}`], { cwd: origin, encoding: 'utf8', timeout: GIT_TIMEOUT }).trim();
  for (let i = 0; i < 80 && at() === from; i++) nap(500);
  return at();
};
export const MAYBE = /may have landed[^\n]*timed out before origin answered[^\n]*run merge [^\n]*again; it recognises the kit's own/;
// a merge on main with the kit's message and parents that the kit never recorded before a push (final-15 F1)
export const NOT_RECORDED = (tip) => new RegExp(`main's tip ${tip.slice(0, 12)} has the kit's landing message and parents, but it isn't the landing merge the kit recorded for this head before its push: not the kit's own landing; nothing logged`);
// what the kit writes before a landing push (run/landings/<repo>/<branch>@<head>.json), planted
// here to stand for a record the kit made of a merge it then refused to judge again
export const plantLanding = (old, repoName, what, head, merge, onto) => write(path.join(old, 'docs/devteam/run/landings', encodeURIComponent(repoName), `${encodeURIComponent(what)}@${head}.json`), `${JSON.stringify([{ merge, onto, at: new Date().toISOString() }])}\n`);


